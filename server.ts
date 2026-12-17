import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { ExportListId } from './src/types/pio.ts';
import { buildTechSpecsPptxBuffer } from './server/exportPptx.ts';
import { buildListWorkbookBuffer } from './server/exportXlsx.ts';
import { jobManager, UPLOAD_DIR } from './server/ingest.ts';
import { enqueueSampleDatasetJob } from './server/sampleData.ts';
import { stockJobManager, stockStore } from './server/stockStore.ts';
import { analyticsStore } from './server/store.ts';

const PORT = 3000;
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
  'basket-bundles',
  'basket-pairs',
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
]);

const STOCK_EXPORT_LISTS = new Set<string>([
  'stock-alerts',
  'stock-store-risk',
  'stock-transfer-plan',
  'stock-full-snapshot',
  'stock-dead-stock',
]);

function qStr(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim() !== '' ? val.trim() : undefined;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, maxFileSizeBytes: MAX_FILE_SIZE_BYTES, chunkSizeBytes: CHUNK_SIZE_BYTES });
  });

  app.get('/api/overview', (req, res) => {
    const region = qStr(req.query.region);
    const store = qStr(req.query.store);
    const startDate = qDate(req.query.startDate);
    const endDate = qDate(req.query.endDate);
    res.json(analyticsStore.getOverview({ region, store, startDate, endDate }));
  });

  // --- Standard Multipart Upload (for small files <= 4 MB or direct API callers) ---
  app.post('/api/upload', (req, res) => {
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
  app.post('/api/upload/init', async (req, res) => {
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

  app.post('/api/upload/complete', async (req, res) => {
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

  app.post('/api/upload/abort', async (req, res) => {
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
  app.post('/api/sample', (_req, res) => {
    const job = enqueueSampleDatasetJob();
    res.status(202).json({ job });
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

  app.delete('/api/files/:fileId', (req, res) => {
    const removed = analyticsStore.removeFile(req.params.fileId);
    if (!removed) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.json({ removed: true });
  });

  app.post('/api/reset', (_req, res) => {
    analyticsStore.reset();
    stockStore.reset();
    res.json({ reset: true });
  });

  // --- Opening & Closing Stock Upload, Date Management, & Cover-Days Transfer Analysis ---
  app.post('/api/stock/upload', (req, res) => {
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

  app.post('/api/stock/upload/complete', async (req, res) => {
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

  app.post('/api/stock/sample', (req, res) => {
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

  app.patch('/api/stock/date', (req, res) => {
    const reportDate = qStr(req.body?.reportDate);
    if (!reportDate || !/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
      res.status(400).json({ error: 'Invalid reportDate. Expected YYYY-MM-DD.' });
      return;
    }
    const snapshot = stockStore.updateReportDate(reportDate);
    if (!snapshot) {
      res.status(404).json({ error: 'No Opening & Closing Stock report loaded.' });
      return;
    }
    res.json({ snapshot });
  });

  app.delete('/api/stock', (_req, res) => {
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
        status: qStr(req.query.status),
        search: qStr(req.query.search),
        limit: qNum(req.query.limit, 500, 25, 5000),
      }),
    );
  });

  // --- Exact Single-List XLSX Export (Matches User's Active Selection & Filters) ---
  app.get('/api/export/xlsx', async (req, res) => {
    const listRaw = qStr(req.query.list);
    if (!listRaw || !VALID_EXPORT_LISTS.has(listRaw)) {
      res.status(400).json({ error: 'Invalid or missing list export type.' });
      return;
    }

    const isStockList = STOCK_EXPORT_LISTS.has(listRaw);
    if (isStockList && !stockStore.hasSnapshot()) {
      res.status(400).json({ error: 'No Opening & Closing Stock report available to export.' });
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
      .filter(Boolean)
      .slice(0, 6);

    try {
      const { buffer, fileName } = await buildListWorkbookBuffer({
        list: listId,
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
        subCategory: qStr(req.query.subCategory),
        brand: qStr(req.query.brand),
        unit: qStr(req.query.unit),
        search: qStr(req.query.search),
        sortBy: qStr(req.query.sortBy),
        limit: qNum(req.query.limit, 100, 10, 20000),
        viewMode,
        tier,
        forecastDays: qNum(req.query.forecastDays, 30, 1, 365),
        productId: qStr(req.query.productId),
        productIds,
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

  // --- Technical Architecture, Tools, APIs & Formulas PowerPoint (.pptx) Export ---
  app.get('/api/export/tech-specs-pptx', async (_req, res) => {
    try {
      const { buffer, fileName } = await buildTechSpecsPptxBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to generate PowerPoint presentation.' });
    }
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
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
        subCategory: qStr(req.query.subCategory),
        brand: qStr(req.query.brand),
        unit: qStr(req.query.unit),
        search: qStr(req.query.search),
        sortBy,
        limit: qNum(req.query.limit, 250, 10, 1000),
      }),
    );
  });

  app.get('/api/products/:productId', (req, res) => {
    const detail = analyticsStore.getProductDetail(req.params.productId, {
      region: qStr(req.query.region),
      store: qStr(req.query.store),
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
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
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
          region: qStr(req.query.region),
          store: qStr(req.query.store),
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
        region: qStr(req.query.region),
        store: qStr(req.query.store),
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
      .filter(Boolean)
      .slice(0, 6);

    res.json(
      analyticsStore.getComparison({
        mode,
        productIds,
        locationDimension,
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
      }),
    );
  });

  app.get('/api/analytics/top-of-store', (req, res) => {
    const metricRaw = qStr(req.query.metric);
    const metric = metricRaw === 'quantity' || metricRaw === 'orders' ? metricRaw : 'revenue';
    res.json(
      analyticsStore.getTopOfStore({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
        subCategory: qStr(req.query.subCategory),
        topN: qNum(req.query.topN, 25, 10, 100),
        bottomN: qNum(req.query.bottomN, 15, 5, 25),
        metric,
      }),
    );
  });

  app.get('/api/analytics/prediction', (req, res) => {
    res.json(
      analyticsStore.getPrediction({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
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
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        productId: qStr(req.query.productId),
      }),
    );
  });

  app.get('/api/analytics/cover-days', (req, res) => {
    res.json(
      analyticsStore.getCoverDaysRequirement({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        productId: qStr(req.query.productId),
        coverDays: qNum(req.query.coverDays, 30, 1, 365),
        limit: qNum(req.query.limit, 300, 10, 1000),
      }),
    );
  });

  app.get('/api/analytics/basket', (req, res) => {
    res.json(
      analyticsStore.getBasketAnalysis(
        {
          region: qStr(req.query.region),
          store: qStr(req.query.store),
          startDate: qDate(req.query.startDate),
          endDate: qDate(req.query.endDate),
        },
        qNum(req.query.minCoOccurrences, 2, 1, 500),
      ),
    );
  });

  app.get('/api/analytics/timing', (req, res) => {
    res.json(
      analyticsStore.getTimingAnalysis({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
      }),
    );
  });

  app.get('/api/analytics/data-checks', (req, res) => {
    res.json(
      analyticsStore.getDataChecks({
        region: qStr(req.query.region),
        store: qStr(req.query.store),
        startDate: qDate(req.query.startDate),
        endDate: qDate(req.query.endDate),
        category: qStr(req.query.category),
        subCategory: qStr(req.query.subCategory),
        issueCode: qStr(req.query.issueCode),
        discountThresholdPct: qNum(req.query.discountThresholdPct, 25, 1, 95),
        flagScientificBarcodes: qStr(req.query.flagScientificBarcodes) !== 'false',
      }),
    );
  });

  app.get('/api/analytics/data-checks/export', (req, res) => {
    const data = analyticsStore.getDataChecks({
      region: qStr(req.query.region),
      store: qStr(req.query.store),
      startDate: qDate(req.query.startDate),
      endDate: qDate(req.query.endDate),
      category: qStr(req.query.category),
      subCategory: qStr(req.query.subCategory),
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

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PIO Analyser server running on http://0.0.0.0:${PORT}`);
  });
  // Allow long-running streaming uploads and Excel generation without premature socket timeout
  server.requestTimeout = 0;
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
}

void startServer();
