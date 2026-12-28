import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { ExportListId } from './src/types/pio.ts';
import { buildListWorkbookBuffer } from './server/exportXlsx.ts';
import { cloudflareTunnel, type CloudflareTunnelStatus } from './server/cloudflareTunnel.ts';
import { quebusterSync } from './server/quebusterSync.ts';
import { stockWatcher } from './server/stockWatcher.ts';
import { computeFileSha256, jobManager, UPLOAD_DIR } from './server/ingest.ts';
import { persistenceDb } from './server/persistenceDb.ts';
import { enqueueSampleDatasetJob } from './server/sampleData.ts';
import { haversineKm, mapStore } from './server/mapStore.ts';
import { stockJobManager, stockStore } from './server/stockStore.ts';
import { analyticsStore } from './server/store.ts';
import { parseMultiParam } from './src/lib/filters.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_EXTS = new Set(['.csv', '.xlsx']);
const MAX_FILE_SIZE_BYTES = 300 * 1024 * 1024; // 300 MB per regional file (easily handles 50MB+ files)
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks safely stay below 32 MB proxy limits

interface ChunkUploadSession {
  uploadId: string;
  originalName: string;
  tempFilePath: string;
  expectedSizeBytes: number;
  receivedBytes: number;
  nextChunkIndex: number;
  createdAt: number;
}

const chunkSessions = new Map<string, ChunkUploadSession>();

// Periodically clean up abandoned partial uploads older than 30 minutes
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of chunkSessions.entries()) {
    if (session.createdAt < cutoff) {
      chunkSessions.delete(id);
      fs.promises.unlink(session.tempFilePath).catch(() => {});
    }
  }
}, 5 * 60 * 1000).unref();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.dat';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 12,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      cb(new Error('Unsupported file format. Please upload .csv or .xlsx files.'));
      return;
    }
    cb(null, true);
  },
});

const VALID_EXPORT_LISTS = new Set<string>([
  'overall-review',
  'loaded-datasets',
  'product-catalog',
  'product-store-breakdown',
  'product-daily-trend',
  'ranked-product-sales',
  'sales-daily-trend',
  'sales-by-region',
  'contribution-products',
  'contribution-categories',
  'contribution-subcategories',
  'concentration-buckets',
  'concentration-pareto',
  'concentration-categories',
  'concentration-tier',
  'comparison-products',
  'comparison-locations',
  'top-of-store-top',
  'top-of-store-bottom',
  'timing-by-date',
  'timing-by-weekday',
  'timing-by-hour',
  'timing-heatmap',
  'data-checks-inconsistent',
  'data-checks-flagged',
  'prediction-chart',
  'prediction-products',
  'recommendation-store-priority',
  'recommendation-store-buy',
  'recommendation-store-drop',
  'recommendation-product-regions',
  'recommendation-product-stores',
  'cover-days-ladder',
  'cover-days-requirement',
  'stock-alerts',
  'stock-store-risk',
  'stock-transfer-plan',
  'stock-full-snapshot',
  'stock-dead-stock',
  'stock-reviewed',
]);

const STOCK_EXPORT_LISTS = new Set<string>([
  'stock-alerts',
  'stock-store-risk',
  'stock-transfer-plan',
  'stock-full-snapshot',
  'stock-dead-stock',
  'stock-reviewed',
]);

function qStr(val: unknown): string | undefined {
  if (Array.isArray(val)) {
    const first = val.find((v) => typeof v === 'string' && v.trim() !== '');
    return typeof first === 'string' ? first.trim() : undefined;
  }
  return typeof val === 'string' && val.trim() !== '' ? val.trim() : undefined;
}

function qMulti(val: unknown): string[] | undefined {
  const list = parseMultiParam(val);
  return list.length > 0 ? list : undefined;
}

function qBool(val: unknown): boolean {
  const s = qStr(val);
  return s === 'true' || s === '1';
}

function qDate(val: unknown): string | undefined {
  const s = qStr(val);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}

function qNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function csvCell(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function isLanIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return false;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

interface ShareInfo {
  port: number;
  hostUrl: string;
  lanUrls: string[];
  cloudflare: CloudflareTunnelStatus;
}

function getLanUrls(port: number): string[] {
  const ifaces = os.networkInterfaces();
  const lanIpSet = new Set<string>();

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    const lowerName = name.toLowerCase();
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (
        isLanIp(entry.address) &&
        !lowerName.includes('vethernet') &&
        !lowerName.includes('wsl') &&
        !lowerName.includes('docker') &&
        !lowerName.includes('vmware') &&
        !lowerName.includes('virtualbox') &&
        !lowerName.includes('tailscale')
      ) {
        lanIpSet.add(entry.address);
      }
    }
  }

  return Array.from(lanIpSet).map((ip) => `http://${ip}:${port}`);
}

function getShareInfo(port: number): ShareInfo {
  return {
    port,
    hostUrl: `http://localhost:${port}`,
    lanUrls: getLanUrls(port),
    cloudflare: cloudflareTunnel.getStatus(),
  };
}

function extractHostname(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  return raw.split(',')[0].trim().replace(/:\d+$/, '').toLowerCase();
}

const DEV_PREVIEW_HOST = (() => {
  if (process.env.NODE_ENV === 'production' || !process.env.K_SERVICE || !process.env.APP_URL) {
    return null;
  }
  try {
    const hostname = new URL(process.env.APP_URL).hostname.toLowerCase();
    return hostname.startsWith('ais-dev-') ? hostname : null;
  } catch {
    return null;
  }
})();

function isHostRequest(req: express.Request): boolean {
  // Always treat tunnel identity headers (Cloudflare, Tailscale) as remote view-only clients.
  if (
    req.headers['cf-connecting-ip'] ||
    req.headers['tailscale-user-login'] ||
    req.headers['tailscale-user-name']
  ) {
    return false;
  }

  const remoteAddr = req.socket.remoteAddress || '';
  const isLoopback =
    remoteAddr === '127.0.0.1' ||
    remoteAddr === '::1' ||
    remoteAddr === '::ffff:127.0.0.1';
  const hasForwardingHeaders = Boolean(
    req.headers['x-forwarded-for'] ||
      req.headers['x-forwarded-host'] ||
      req.headers['x-real-ip'] ||
      req.headers['forwarded'],
  );

  // Direct local host access (e.g. http://localhost:3000 on the Windows host PC).
  if (isLoopback && !hasForwardingHeaders) return true;

  // Allow host mode in the AI Studio dev preview (proxied via Cloud Run with ais-dev-* host).
  // Shared preview links (ais-pre-*), local production hosting (NODE_ENV=production), LAN IPs,
  // and local tunnels remain strictly view-only.
  if (DEV_PREVIEW_HOST) {
    const forwardedHost = extractHostname(req.headers['x-forwarded-host']);
    const hostHeader = extractHostname(req.headers.host);
    const effectiveHost = forwardedHost || hostHeader;
    if (effectiveHost === DEV_PREVIEW_HOST && (!forwardedHost || !hostHeader || forwardedHost === hostHeader || hostHeader === 'localhost' || hostHeader === '127.0.0.1')) {
      return true;
    }
  }

  return false;
}

const requireHost: express.RequestHandler = (req, res, next) => {
  if (!isHostRequest(req)) {
    res.status(403).json({
      error: 'View-only mode: only the host computer can upload, modify, or reset data.',
    });
    return;
  }
  next();
};

async function startServer() {
  stockWatcher.start();
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      canEdit: isHostRequest(req),
      maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      chunkSizeBytes: CHUNK_SIZE_BYTES,
    });
  });

  app.get('/api/share-info', requireHost, (_req, res) => {
    res.json(getShareInfo(PORT));
  });

  app.post('/api/share/cloudflare/start', requireHost, (_req, res) => {
    res.json({
      ...getShareInfo(PORT),
      cloudflare: cloudflareTunnel.start(PORT),
    });
  });

  app.post('/api/share/cloudflare/stop', requireHost, (_req, res) => {
    res.json({
      ...getShareInfo(PORT),
      cloudflare: cloudflareTunnel.stop(),
    });
  });

  // --- QueueBuster Hourly Browser Sync & Stock Watch Folder (Host Only) ---
  app.get('/api/quebuster/status', requireHost, (_req, res) => {
    res.json({
      ...quebusterSync.getStatus(),
      watcher: stockWatcher.getStatus(),
    });
  });

  app.post('/api/quebuster/config', requireHost, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const status = quebusterSync.updateConfig({
      reportUrl: typeof body.reportUrl === 'string' ? body.reportUrl : undefined,
      exportSelector: typeof body.exportSelector === 'string' ? body.exportSelector : undefined,
      intervalMinutes:
        body.intervalMinutes !== undefined ? Number(body.intervalMinutes) : undefined,
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : undefined,
      headless: body.headless !== undefined ? Boolean(body.headless) : undefined,
    });
    res.json({
      ...status,
      watcher: stockWatcher.getStatus(),
    });
  });

  app.post('/api/quebuster/login/open', requireHost, async (req, res) => {
    try {
      const targetUrl = typeof req.body?.reportUrl === 'string' ? req.body.reportUrl : undefined;
      const status = await quebusterSync.openLoginBrowser(targetUrl);
      res.json({
        ...status,
        watcher: stockWatcher.getStatus(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to open QueueBuster login browser.',
      });
    }
  });

  app.post('/api/quebuster/login/close', requireHost, async (_req, res) => {
    const status = await quebusterSync.closeLoginBrowser();
    res.json({
      ...status,
      watcher: stockWatcher.getStatus(),
    });
  });

  app.post('/api/quebuster/sync', requireHost, (_req, res) => {
    try {
      const status = quebusterSync.triggerSync();
      res.status(202).json({
        ...status,
        watcher: stockWatcher.getStatus(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start QueueBuster sync.',
      });
    }
  });

  app.get('/api/quebuster/error-screenshot', requireHost, (_req, res) => {
    const shotPath = quebusterSync.getErrorScreenshotPath();
    if (!shotPath) {
      res.status(404).json({ error: 'No error screenshot available.' });
      return;
    }
    res.sendFile(shotPath);
  });

  app.get('/api/overview', (req, res) => {
    const region = qMulti(req.query.region);
    const store = qMulti(req.query.store);
    const category = qMulti(req.query.category);
    const subCategory = qMulti(req.query.subCategory);
    const division = qMulti(req.query.division);
    const includeIgnored = qBool(req.query.includeIgnored);
    const startDate = qDate(req.query.startDate);
    const endDate = qDate(req.query.endDate);
    res.json({
      ...analyticsStore.getOverview({
        region,
        store,
        category,
        subCategory,
        division,
        includeIgnored,
        startDate,
        endDate,
      }),
      canEdit: isHostRequest(req),
    });
  });

  // --- Standard Multipart Upload (for small files <= 4 MB or direct API callers) ---
  app.post('/api/upload', requireHost, (req, res) => {
    upload.array('files', 12)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Upload failed' });
        return;
      }
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        res.status(400).json({ error: 'No files uploaded.' });
        return;
      }

      const jobs = files.map((file) =>
        jobManager.enqueueFileJob(file.path, file.originalname, file.size),
      );

      res.status(202).json({ jobs });
    });
  });

  // --- Chunked Binary Upload Pipeline (handles 50 MB - 300 MB files reliably past proxy limits) ---
  app.post('/api/upload/init', requireHost, async (req, res) => {
    const fileName = qStr(req.body?.fileName);
    const totalSizeBytes = Number(req.body?.totalSizeBytes);

    if (!fileName) {
      res.status(400).json({ error: 'Missing fileName.' });
      return;
    }
    const ext = path.extname(fileName).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      res.status(400).json({ error: 'Unsupported file format. Please upload .csv or .xlsx files.' });
      return;
    }
    if (!Number.isFinite(totalSizeBytes) || totalSizeBytes <= 0 || totalSizeBytes > MAX_FILE_SIZE_BYTES) {
      res.status(400).json({
        error: `File size must be between 1 byte and ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`,
      });
      return;
    }

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const uploadId = crypto.randomUUID();
    const tempFilePath = path.resolve(UPLOAD_DIR, `${uploadId}${ext}`);
    if (!tempFilePath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }

    try {
      await fs.promises.writeFile(tempFilePath, Buffer.alloc(0));
      chunkSessions.set(uploadId, {
        uploadId,
        originalName: path.basename(fileName),
        tempFilePath,
        expectedSizeBytes: totalSizeBytes,
        receivedBytes: 0,
        nextChunkIndex: 0,
        createdAt: Date.now(),
      });
      res.status(201).json({
        uploadId,
        chunkSizeBytes: CHUNK_SIZE_BYTES,
        maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      });
    } catch {
      res.status(500).json({ error: 'Failed to initialize upload session.' });
    }
  });

  app.post(
    '/api/upload/chunk',
    requireHost,
    express.raw({ type: 'application/octet-stream', limit: '10mb' }),
    async (req, res) => {
      const uploadId = qStr(req.header('x-upload-id'));
      const chunkIndex = Number(req.header('x-chunk-index'));

      if (!uploadId) {
        res.status(400).json({ error: 'Missing upload session header.' });
        return;
      }

      const session = chunkSessions.get(uploadId);
      if (!session) {
        res.status(404).json({ error: 'Upload session not found or expired.' });
        return;
      }

      if (!Number.isInteger(chunkIndex) || chunkIndex !== session.nextChunkIndex) {
        res.status(409).json({
          error: `Out-of-order chunk received (expected ${session.nextChunkIndex}).`,
        });
        return;
      }

      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (chunkBuf.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }

      if (session.receivedBytes + chunkBuf.length > MAX_FILE_SIZE_BYTES) {
        chunkSessions.delete(uploadId);
        await fs.promises.unlink(session.tempFilePath).catch(() => {});
        res.status(413).json({ error: 'Uploaded file exceeds maximum allowed size.' });
        return;
      }

      if (!session.tempFilePath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload file path.' });
        return;
      }

      try {
        await fs.promises.appendFile(session.tempFilePath, chunkBuf);
        session.receivedBytes += chunkBuf.length;
        session.nextChunkIndex += 1;
        res.json({
          uploadId,
          chunkIndex,
          receivedBytes: session.receivedBytes,
        });
      } catch {
        res.status(500).json({ error: 'Failed to write file chunk.' });
      }
    },
  );

  app.post('/api/upload/complete', requireHost, async (req, res) => {
    const uploadId = qStr(req.body?.uploadId);
    if (!uploadId) {
      res.status(400).json({ error: 'Missing uploadId.' });
      return;
    }

    const session = chunkSessions.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }

    chunkSessions.delete(uploadId);

    if (session.receivedBytes === 0) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
      res.status(400).json({ error: 'No data received for upload.' });
      return;
    }

    const job = jobManager.enqueueFileJob(
      session.tempFilePath,
      session.originalName,
      session.receivedBytes,
    );
    res.status(202).json({ job });
  });

  app.post('/api/upload/abort', requireHost, async (req, res) => {
    const uploadId = qStr(req.body?.uploadId);
    if (uploadId) {
      const session = chunkSessions.get(uploadId);
      if (session) {
        chunkSessions.delete(uploadId);
        await fs.promises.unlink(session.tempFilePath).catch(() => {});
      }
    }
    res.json({ aborted: true });
  });

  // --- Sample Dataset & Job Polling ---
  app.post('/api/sample', requireHost, (_req, res) => {
    const job = enqueueSampleDatasetJob();
    res.status(202).json({ job });
  });

  // --- Persistent Local SQLite Database Status & sales-inbox Folder Builder ---
  app.get('/api/database/status', (_req, res) => {
    res.json(persistenceDb.getStatus());
  });

  app.post('/api/database/import-inbox', requireHost, async (_req, res) => {
    const files = persistenceDb.listSalesInboxFiles();
    const jobs = [];
    const skippedFiles: string[] = [];

    for (const f of files) {
      try {
        const sha = await computeFileSha256(f.fullPath);
        if (analyticsStore.hasFileHash(sha)) {
          skippedFiles.push(f.fileName);
          continue;
        }
      } catch {
        // Proceed to let ingest report any file read issue
      }
      jobs.push(jobManager.enqueueLocalFileJob(f.fullPath, f.fileName, f.fileSizeBytes));
    }

    res.status(202).json({
      queuedCount: jobs.length,
      skippedFiles,
      jobs,
      status: persistenceDb.getStatus(),
    });
  });

  app.get('/api/jobs', (_req, res) => {
    res.json({ jobs: jobManager.getAllJobs() });
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = jobManager.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json({ job });
  });

  app.delete('/api/files/:fileId', requireHost, (req, res) => {
    const removed = analyticsStore.removeFile(req.params.fileId);
    if (!removed) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.json({ removed: true });
  });

  app.post('/api/reset', requireHost, (_req, res) => {
    analyticsStore.reset();
    stockStore.reset();
    res.json({ reset: true });
  });

  // --- Opening & Closing Stock Upload, Date Management, & Cover-Days Transfer Analysis ---
  app.post('/api/stock/upload', requireHost, (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Stock upload failed' });
        return;
      }
      const file = req.file as Express.Multer.File | undefined;
      if (!file) {
        res.status(400).json({ error: 'No stock file uploaded.' });
        return;
      }
      const reportDate = qStr(req.body?.reportDate) || new Date().toISOString().slice(0, 10);
      const job = stockJobManager.enqueueFileJob(
        file.path,
        file.originalname,
        file.size,
        reportDate,
      );
      res.status(202).json({ job });
    });
  });

  app.post('/api/stock/upload/complete', requireHost, async (req, res) => {
    const uploadId = qStr(req.body?.uploadId);
    const reportDate = qStr(req.body?.reportDate) || new Date().toISOString().slice(0, 10);
    if (!uploadId) {
      res.status(400).json({ error: 'Missing uploadId.' });
      return;
    }

    const session = chunkSessions.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }

    chunkSessions.delete(uploadId);

    if (session.receivedBytes === 0) {
      await fs.promises.unlink(session.tempFilePath).catch(() => {});
      res.status(400).json({ error: 'No data received for upload.' });
      return;
    }

    const job = stockJobManager.enqueueFileJob(
      session.tempFilePath,
      session.originalName,
      session.receivedBytes,
      reportDate,
    );
    res.status(202).json({ job });
  });

  app.post('/api/stock/sample', requireHost, (req, res) => {
    const reportDate = qStr(req.body?.reportDate);
    const job = stockJobManager.enqueueSampleSnapshotJob(reportDate);
    res.status(202).json({ job });
  });

  app.get('/api/stock/jobs', (_req, res) => {
    res.json({ jobs: stockJobManager.getAllJobs() });
  });

  app.get('/api/stock/jobs/:jobId', (req, res) => {
    const job = stockJobManager.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Stock job not found' });
      return;
    }
    res.json({ job });
  });

  app.patch('/api/stock/date', requireHost, (req, res) => {
    const reportDate = qStr(req.body?.reportDate);
    if (!reportDate || !/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
      res.status(400).json({ error: 'Invalid reportDate. Expected YYYY-MM-DD.' });
      return;
    }
    const snapshot = stockStore.updateReportDate(reportDate);
    if (!snapshot) {
      res.status(404).json({ error: 'No Stock Management report loaded.' });
      return;
    }
    res.json({ snapshot });
  });

  app.delete('/api/stock', requireHost, (_req, res) => {
    stockStore.reset();
    res.json({ cleared: true });
  });

  app.get('/api/stock/analysis', (req, res) => {
    res.json(
      stockStore.getAnalysis({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
        subCategory: qStr(req.query.subCategory),
        coverDays: qNum(req.query.coverDays, 30, 1, 365),
        urgentDays: qNum(req.query.urgentDays, 7, 1, 90),
        maxDistanceKm: qNum(req.query.maxDistanceKm, 50, 1, 2000),
        status: qStr(req.query.status),
        search: qStr(req.query.search),
        limit: qNum(req.query.limit, 500, 25, 5000),
      }),
    );
  });

  // --- Reviewed Stock Management (Mandatory Remark, Host-Protected) ---
  app.post('/api/stock/review', requireHost, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const remark = typeof body.remark === 'string' ? body.remark : '';
    const reviewKey = typeof body.reviewKey === 'string' ? body.reviewKey : undefined;
    const storeKey = typeof body.storeKey === 'string' ? body.storeKey : undefined;
    const productId = typeof body.productId === 'string' ? body.productId : undefined;
    const rawFb =
      body.fallback && typeof body.fallback === 'object'
        ? (body.fallback as Record<string, unknown>)
        : undefined;

    const strOpt = (v: unknown, maxLen = 240): string | undefined =>
      typeof v === 'string' ? v.trim().slice(0, maxLen) : undefined;
    const numOpt = (v: unknown): number | undefined => {
      if (v === null || v === undefined || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const statusOpt = (v: unknown): 'IMMEDIATE_TRANSFER' | 'NEEDS_ATTENTION' | undefined =>
      v === 'IMMEDIATE_TRANSFER' || v === 'NEEDS_ATTENTION' ? v : undefined;

    const fallback = rawFb
      ? {
          rowKey: strOpt(rawFb.rowKey, 300),
          storeKey: strOpt(rawFb.storeKey, 200),
          storeId: strOpt(rawFb.storeId, 120),
          storeName: strOpt(rawFb.storeName, 200),
          sourceType: strOpt(rawFb.sourceType, 80),
          region: strOpt(rawFb.region, 120),
          productId: strOpt(rawFb.productId, 120),
          productName: strOpt(rawFb.productName, 300),
          category: strOpt(rawFb.category, 160),
          subCategory: strOpt(rawFb.subCategory, 160),
          unit: strOpt(rawFb.unit, 60),
          barcode: strOpt(rawFb.barcode, 120),
          originalStatus: statusOpt(rawFb.originalStatus),
          stockOpening: numOpt(rawFb.stockOpening),
          stockClosing: numOpt(rawFb.stockClosing),
          currentCoverDays: rawFb.currentCoverDays === null ? null : numOpt(rawFb.currentCoverDays),
          targetCoverQty: numOpt(rawFb.targetCoverQty),
          shortageQty: numOpt(rawFb.shortageQty),
          surplusQty: numOpt(rawFb.surplusQty),
          shortageCost: numOpt(rawFb.shortageCost),
          actionLabel: strOpt(rawFb.actionLabel, 240),
        }
      : undefined;

    const result = stockStore.markReviewed({
      reviewKey,
      storeKey,
      productId,
      remark,
      fallback,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json({ item: result.item });
  });

  app.patch('/api/stock/review', requireHost, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const reviewKey = typeof body.reviewKey === 'string' ? body.reviewKey : '';
    const remark = typeof body.remark === 'string' ? body.remark : '';
    if (!reviewKey.trim()) {
      res.status(400).json({ error: 'Missing reviewKey.' });
      return;
    }
    const result = stockStore.updateReviewRemark(reviewKey, remark);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json({ item: result.item });
  });

  app.delete('/api/stock/review', requireHost, (req, res) => {
    const bodyKey =
      req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).reviewKey === 'string'
        ? ((req.body as Record<string, unknown>).reviewKey as string)
        : '';
    const queryKey = typeof req.query.reviewKey === 'string' ? req.query.reviewKey : '';
    const reviewKey = (bodyKey || queryKey).trim();
    if (!reviewKey) {
      res.status(400).json({ error: 'Missing reviewKey.' });
      return;
    }
    const removed = stockStore.unmarkReviewed(reviewKey);
    if (!removed) {
      res.status(404).json({ error: 'Reviewed stock entry not found.' });
      return;
    }
    res.json({ removed: true });
  });

  app.delete('/api/stock/reviews', requireHost, (_req, res) => {
    const clearedCount = stockStore.clearAllReviews();
    res.json({ clearedCount });
  });

  // --- Exact Single-List XLSX Export (Matches User's Active Selection & Filters) ---
  app.get('/api/export/xlsx', async (req, res) => {
    const listRaw = qStr(req.query.list);
    if (!listRaw || !VALID_EXPORT_LISTS.has(listRaw)) {
      res.status(400).json({ error: 'Invalid or missing list export type.' });
      return;
    }

    const isStockList = STOCK_EXPORT_LISTS.has(listRaw);
    if (isStockList && listRaw !== 'stock-reviewed' && !stockStore.hasSnapshot()) {
      res.status(400).json({ error: 'No Stock Management report available to export.' });
      return;
    }
    if (!isStockList && !analyticsStore.hasData()) {
      res.status(400).json({ error: 'No analyzed data available to export.' });
      return;
    }

    const listId = listRaw as ExportListId;
    const mode = qStr(req.query.mode) === 'locations' ? 'locations' : 'products';
    const locationDimension = qStr(req.query.locationDimension) === 'store' ? 'store' : 'region';
    const metricRaw = qStr(req.query.metric);
    const metric = metricRaw === 'quantity' || metricRaw === 'orders' ? metricRaw : 'revenue';
    const viewModeRaw = qStr(req.query.viewMode);
    const viewMode =
      viewModeRaw === 'quantity' || viewModeRaw === 'orders' ? viewModeRaw : 'revenue';
    const tierRaw = qStr(req.query.tier);
    const tier =
      tierRaw === '50' || tierRaw === '80' || tierRaw === '90' || tierRaw === 'tail' || tierRaw === 'all'
        ? tierRaw
        : undefined;
    const rawIds = qStr(req.query.productIds) || '';
    const productIds = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const { buffer, fileName } = await buildListWorkbookBuffer({
        list: listId,
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        brand: qMulti(req.query.brand),
        unit: qMulti(req.query.unit),
        search: qStr(req.query.search),
        sortBy: qStr(req.query.sortBy),
        limit: qNum(req.query.limit, 100, 10, 20000),
        viewMode,
        tier,
        forecastDays: qNum(req.query.forecastDays, 30, 1, 365),
        productId: qStr(req.query.productId),
        productIds,
        selectAll: qBool(req.query.selectAll),
        mode,
        locationDimension,
        topN: qNum(req.query.topN, 25, 10, 100),
        bottomN: qNum(req.query.bottomN, 15, 5, 25),
        metric,
        minCoOccurrences: qNum(req.query.minCoOccurrences, 3, 1, 500),
        discountThresholdPct: qNum(req.query.discountThresholdPct, 25, 1, 95),
        flagScientificBarcodes: qStr(req.query.flagScientificBarcodes) !== 'false',
        issueCode: qStr(req.query.issueCode),
        coverDays: qNum(req.query.coverDays, 30, 1, 365),
        urgentDays: qNum(req.query.urgentDays, 7, 1, 90),
        maxDistanceKm: qNum(req.query.maxDistanceKm, 50, 1, 2000),
        status: qStr(req.query.status),
      });

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate Excel list export.' });
    }
  });

  // --- View on Map: Store Coordinates Upload & Regional/Store Revenue Analytics (Free OSM/CARTO) ---
  app.get('/api/map/locations', (_req, res) => {
    res.json(mapStore.getSummary());
  });

  app.get('/api/map/template', (_req, res) => {
    const csv = mapStore.buildTemplateCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="store-coordinates-template.csv"');
    res.send(csv);
  });

  app.post('/api/map/upload', requireHost, (req, res) => {
    upload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Coordinate file upload failed.' });
        return;
      }
      const file = req.file as Express.Multer.File | undefined;
      if (!file) {
        res.status(400).json({ error: 'No coordinate file uploaded.' });
        return;
      }
      try {
        const result = await mapStore.ingestFile(file.path, file.originalname);
        await fs.promises.unlink(file.path).catch(() => {});
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }
        stockStore.notifyMapLocationsChanged();
        res.json({ summary: result.summary });
      } catch {
        await fs.promises.unlink(file.path).catch(() => {});
        res.status(500).json({ error: 'Failed to process store coordinates file.' });
      }
    });
  });

  app.delete('/api/map/locations', requireHost, (_req, res) => {
    mapStore.reset();
    stockStore.notifyMapLocationsChanged();
    res.json({ cleared: true });
  });

  app.get('/api/map/analytics', (req, res) => {
    const region = qMulti(req.query.region);
    const store = qMulti(req.query.store);
    const startDate = qDate(req.query.startDate);
    const endDate = qDate(req.query.endDate);
    const category = qMulti(req.query.category);
    const subCategory = qMulti(req.query.subCategory);
    const division = qMulti(req.query.division);
    const includeIgnored = qBool(req.query.includeIgnored);
    const productId = qStr(req.query.productId) || 'ALL';

    const locationsSummary = mapStore.getSummary();
    const raw = analyticsStore.getMapRawStats({
      region,
      store,
      startDate,
      endDate,
      category,
      subCategory,
      division,
      includeIgnored,
      productId,
    });

    const totalRevenue = raw.stores.reduce((sum, s) => sum + s.revenue, 0);
    const totalOrders = raw.stores.reduce((sum, s) => sum + s.orders, 0);
    const totalQuantity = raw.stores.reduce((sum, s) => sum + s.quantity, 0);

    const regionAcc = new Map<
      string,
      {
        region: string;
        storeCount: number;
        mappedStoreCount: number;
        points: Array<{ lat: number; lng: number }>;
        revenue: number;
        orders: number;
        quantity: number;
      }
    >();

    const stores = raw.stores.map((s) => {
      const coord = mapStore.getCoordsForStoreKey(s.storeKey);
      const hasCoords = Boolean(coord);

      let r = regionAcc.get(s.region);
      if (!r) {
        r = {
          region: s.region,
          storeCount: 0,
          mappedStoreCount: 0,
          points: [],
          revenue: 0,
          orders: 0,
          quantity: 0,
        };
        regionAcc.set(s.region, r);
      }
      r.storeCount += 1;
      r.revenue += s.revenue;
      r.orders += s.orders;
      r.quantity += s.quantity;
      if (coord) {
        r.mappedStoreCount += 1;
        r.points.push({ lat: coord.latitude, lng: coord.longitude });
      }

      return {
        ...s,
        latitude: coord ? coord.latitude : null,
        longitude: coord ? coord.longitude : null,
        hasCoords,
        sharePct: totalRevenue > 0 ? Number(((s.revenue / totalRevenue) * 100).toFixed(2)) : 0,
      };
    });

    const computeRobustCentroid = (
      pts: Array<{ lat: number; lng: number }>,
    ): { lat: number; lng: number } | null => {
      if (pts.length === 0) return null;
      if (pts.length === 1) return pts[0];
      if (pts.length === 2) {
        return {
          lat: (pts[0].lat + pts[1].lat) / 2,
          lng: (pts[0].lng + pts[1].lng) / 2,
        };
      }
      const sortedLats = pts.map((p) => p.lat).sort((a, b) => a - b);
      const sortedLngs = pts.map((p) => p.lng).sort((a, b) => a - b);
      const mid = Math.floor(pts.length / 2);
      const medLat =
        pts.length % 2 === 0 ? (sortedLats[mid - 1] + sortedLats[mid]) / 2 : sortedLats[mid];
      const medLng =
        pts.length % 2 === 0 ? (sortedLngs[mid - 1] + sortedLngs[mid]) / 2 : sortedLngs[mid];

      // Filter out far-away outlier coordinates so the region pin lands right on the core store cluster
      const withDist = pts
        .map((p) => ({ p, d: haversineKm(medLat, medLng, p.lat, p.lng) }))
        .sort((a, b) => a.d - b.d);
      const p75Dist = withDist[Math.min(withDist.length - 1, Math.floor(withDist.length * 0.75))].d;
      const cutoffKm = Math.max(120, p75Dist * 2.5);
      const inliers = withDist.filter((x) => x.d <= cutoffKm).map((x) => x.p);
      if (inliers.length === 0) return { lat: medLat, lng: medLng };

      const latSum = inliers.reduce((s, p) => s + p.lat, 0);
      const lngSum = inliers.reduce((s, p) => s + p.lng, 0);
      return { lat: latSum / inliers.length, lng: lngSum / inliers.length };
    };

    const regions = Array.from(regionAcc.values())
      .map((r) => {
        const center = computeRobustCentroid(r.points);
        return {
          region: r.region,
          storeCount: r.storeCount,
          mappedStoreCount: r.mappedStoreCount,
          latitude: center ? Number(center.lat.toFixed(6)) : null,
          longitude: center ? Number(center.lng.toFixed(6)) : null,
          revenue: Number(r.revenue.toFixed(2)),
          orders: r.orders,
          quantity: Number(r.quantity.toFixed(3)),
          sharePct: totalRevenue > 0 ? Number(((r.revenue / totalRevenue) * 100).toFixed(2)) : 0,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const mappedStores = stores.filter((s) => s.hasCoords).length;

    res.json({
      hasData: raw.hasData,
      hasLocations: locationsSummary.hasLocations,
      locationsSummary,
      dateRange: raw.dateRange,
      filtersApplied: {
        region,
        store,
        category,
        subCategory,
        productId,
        productName: raw.productName,
        productUnit: raw.productUnit,
        isItemFiltered: raw.isItemFiltered,
      },
      categories: raw.categories,
      subCategories: raw.subCategories,
      products: raw.products.slice(0, 1500),
      totals: {
        revenue: Number(totalRevenue.toFixed(2)),
        orders: totalOrders,
        quantity: Number(totalQuantity.toFixed(3)),
        stores: stores.length,
        mappedStores,
        regions: regions.length,
      },
      regions,
      stores,
    });
  });

  // --- Analytics Endpoints ---
  app.get('/api/products', (req, res) => {
    const sortRaw = qStr(req.query.sortBy);
    const sortBy =
      sortRaw === 'quantity' || sortRaw === 'orders' || sortRaw === 'discount' || sortRaw === 'name'
        ? sortRaw
        : 'revenue';

    res.json(
      analyticsStore.getProductsList({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        brand: qMulti(req.query.brand),
        unit: qMulti(req.query.unit),
        search: qStr(req.query.search),
        sortBy,
        limit: qNum(req.query.limit, 250, 10, 1000),
      }),
    );
  });

  app.get('/api/products/:productId', (req, res) => {
    const detail = analyticsStore.getProductDetail(req.params.productId, {
      region: qMulti(req.query.region),
      store: qMulti(req.query.store),
      includeIgnored: true,
      startDate: qDate(req.query.startDate),
      endDate: qDate(req.query.endDate),
    });
    if (!detail) {
      res.status(404).json({ error: 'Product not found in selected scope' });
      return;
    }
    res.json(detail);
  });

  app.get('/api/analytics/sales', (req, res) => {
    const sortRaw = qStr(req.query.sortBy);
    const sortBy = sortRaw === 'quantity' || sortRaw === 'orders' ? sortRaw : 'revenue';
    res.json(
      analyticsStore.getProductSales({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        brand: qMulti(req.query.brand),
        unit: qMulti(req.query.unit),
        includeIgnored: qBool(req.query.includeIgnored),
        sortBy,
        limit: qNum(req.query.limit, 100, 10, 500),
      }),
    );
  });

  app.get('/api/analytics/contribution', (req, res) => {
    const viewModeRaw = qStr(req.query.viewMode);
    const sortBy =
      viewModeRaw === 'quantity' || viewModeRaw === 'orders' ? viewModeRaw : 'revenue';
    res.json(
      analyticsStore.getContribution(
        {
          region: qMulti(req.query.region),
          store: qMulti(req.query.store),
          category: qMulti(req.query.category),
          subCategory: qMulti(req.query.subCategory),
          division: qMulti(req.query.division),
          includeIgnored: qBool(req.query.includeIgnored),
          startDate: qDate(req.query.startDate),
          endDate: qDate(req.query.endDate),
        },
        { sortBy },
      ),
    );
  });

  app.get('/api/analytics/concentration', (req, res) => {
    res.json(
      analyticsStore.getConcentration({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
      }),
    );
  });

  app.get('/api/analytics/comparison', (req, res) => {
    const mode = qStr(req.query.mode) === 'locations' ? 'locations' : 'products';
    const locationDimension = qStr(req.query.locationDimension) === 'store' ? 'store' : 'region';
    const rawIds = qStr(req.query.productIds) || '';
    const productIds = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    res.json(
      analyticsStore.getComparison({
        mode,
        productIds,
        selectAll: qBool(req.query.selectAll),
        locationDimension,
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
      }),
    );
  });

  app.post('/api/analytics/comparison', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mode = body.mode === 'locations' ? 'locations' : 'products';
    const locationDimension = body.locationDimension === 'store' ? 'store' : 'region';
    const productIds = Array.isArray(body.productIds)
      ? body.productIds.map((id) => String(id).trim()).filter(Boolean)
      : [];

    const asMulti = (v: unknown): string | string[] | undefined => {
      if (Array.isArray(v)) {
        const cleaned = v.map((x) => String(x).trim()).filter(Boolean);
        return cleaned.length > 0 ? cleaned : undefined;
      }
      if (typeof v === 'string' && v.trim()) return v.trim();
      return undefined;
    };

    res.json(
      analyticsStore.getComparison({
        mode,
        productIds,
        selectAll: body.selectAll === true,
        locationDimension,
        region: asMulti(body.region),
        store: asMulti(body.store),
        category: asMulti(body.category),
        subCategory: asMulti(body.subCategory),
        division: asMulti(body.division),
        includeIgnored: body.includeIgnored === true,
        startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
        endDate: typeof body.endDate === 'string' ? body.endDate : undefined,
      }),
    );
  });

  app.get('/api/analytics/top-of-store', (req, res) => {
    const metricRaw = qStr(req.query.metric);
    const metric = metricRaw === 'quantity' || metricRaw === 'orders' ? metricRaw : 'revenue';
    res.json(
      analyticsStore.getTopOfStore({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        topN: qNum(req.query.topN, 25, 10, 100),
        bottomN: qNum(req.query.bottomN, 15, 5, 25),
        metric,
      }),
    );
  });

  app.get('/api/analytics/overall-review', (req, res) => {
    res.json(
      analyticsStore.getOverallReview({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        includeIgnored: qBool(req.query.includeIgnored),
      }),
    );
  });

  app.get('/api/analytics/prediction', (req, res) => {
    res.json(
      analyticsStore.getPrediction({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        productId: qStr(req.query.productId),
        forecastDays: qNum(req.query.forecastDays, 30, 1, 365),
        limit: qNum(req.query.limit, 150, 10, 500),
      }),
    );
  });

  app.get('/api/analytics/recommendation', (req, res) => {
    const mode = qStr(req.query.mode) === 'product' ? 'product' : 'store';
    res.json(
      analyticsStore.getRecommendation({
        mode,
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        productId: qStr(req.query.productId),
      }),
    );
  });

  app.get('/api/analytics/cover-days', (req, res) => {
    res.json(
      analyticsStore.getCoverDaysRequirement({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        productId: qStr(req.query.productId),
        coverDays: qNum(req.query.coverDays, 30, 1, 365),
        limit: qNum(req.query.limit, 300, 10, 1000),
      }),
    );
  });

  app.get('/api/analytics/timing', (req, res) => {
    res.json(
      analyticsStore.getTimingAnalysis({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        includeIgnored: qBool(req.query.includeIgnored),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
      }),
    );
  });

  app.get('/api/analytics/data-checks', (req, res) => {
    res.json(
      analyticsStore.getDataChecks({
        region: qMulti(req.query.region),
        store: qMulti(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qMulti(req.query.category),
        subCategory: qMulti(req.query.subCategory),
        division: qMulti(req.query.division),
        includeIgnored: qBool(req.query.includeIgnored),
        issueCode: qStr(req.query.issueCode),
        discountThresholdPct: qNum(req.query.discountThresholdPct, 25, 1, 95),
        flagScientificBarcodes: qStr(req.query.flagScientificBarcodes) !== 'false',
      }),
    );
  });

  app.get('/api/analytics/data-checks/export', (req, res) => {
    const data = analyticsStore.getDataChecks({
      region: qMulti(req.query.region),
      store: qMulti(req.query.store),
      startDate: qDate(req.query.startDate),
      endDate: qDate(req.query.endDate),
      category: qMulti(req.query.category),
      subCategory: qMulti(req.query.subCategory),
      division: qMulti(req.query.division),
      includeIgnored: qBool(req.query.includeIgnored),
      issueCode: qStr(req.query.issueCode),
      discountThresholdPct: qNum(req.query.discountThresholdPct, 25, 1, 95),
      flagScientificBarcodes: qStr(req.query.flagScientificBarcodes) !== 'false',
    });

    const header = [
      'Issue Code',
      'Severity',
      'File Name',
      'Row Number',
      'Region',
      'Store Name',
      'Order ID',
      'Product ID',
      'Product Name',
      'Detail',
      'Observed Value',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const s of data.samples) {
      lines.push(
        [
          s.issueCode,
          s.severity,
          s.fileName,
          s.rowNumber,
          s.region,
          s.storeName,
          s.orderId,
          s.productId,
          s.productName,
          s.detail,
          s.observedValue,
        ]
          .map(csvCell)
          .join(','),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pio-data-checks.csv"');
    res.send(lines.join('\n'));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found. Restart the PIO Analyser server if you recently updated the app.',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await persistenceDb.init();
  const tHydrate = Date.now();
  const salesHydrated = analyticsStore.hydrateFromDatabase();
  const stockHydrated = stockStore.hydrateFromDatabase();
  if (salesHydrated.files > 0 || stockHydrated.hasStock) {
    console.log(
      `[PIO DB] Restored ${salesHydrated.files} sales dataset(s) (${salesHydrated.rows.toLocaleString()} rows)${
        stockHydrated.hasStock ? ` + stock snapshot "${stockHydrated.fileName}"` : ''
      } from SQLite in ${((Date.now() - tHydrate) / 1000).toFixed(2)}s`,
    );
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PIO Analyser Host Admin (upload enabled): http://localhost:${PORT}`);
    const info = getShareInfo(PORT);
    for (const lanUrl of info.lanUrls) {
      console.log(`Same-Wi-Fi Viewer URL (view-only):     ${lanUrl}`);
    }
    console.log(`Stock Watch Folder (auto-ingest):    ${stockWatcher.watchDir}`);
    console.log('Remote Mobile/Web Link:                Click "Share View" in the app to start a Cloudflare HTTPS link.');
  });
  // Allow long-running streaming uploads and Excel generation without premature socket timeout
  server.requestTimeout = 0;
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
}

void startServer();
