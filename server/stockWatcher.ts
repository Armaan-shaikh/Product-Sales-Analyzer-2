import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR } from './ingest.ts';
import { stockJobManager } from './stockStore.ts';

const ALLOWED_EXTS = new Set(['.csv', '.xlsx']);
const POLL_INTERVAL_MS = 3000;

async function detectStockExtension(filePath: string, fileName: string): Promise<'.csv' | '.xlsx' | null> {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.csv' || ext === '.xlsx') {
    return ext;
  }
  // QueueBuster often downloads Excel files as extensionless UUIDs (e.g. 031f8feb-...)
  if (ext !== '') {
    return null;
  }
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(512);
    const { bytesRead } = await fh.read(buf, 0, 512, 0);
    if (bytesRead >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      return '.xlsx';
    }
    const sample = buf.subarray(0, bytesRead).toString('utf8');
    if (bytesRead > 0 && !sample.includes('\u0000') && sample.includes(',')) {
      return '.csv';
    }
    return null;
  } finally {
    await fh.close();
  }
}

export interface StockWatcherStatus {
  watchDir: string;
  active: boolean;
  lastFileName: string | null;
  lastIngestedAt: string | null;
  lastJobId: string | null;
  lastError: string | null;
}

interface PendingFileState {
  size: number;
  mtimeMs: number;
}

class StockFolderWatcher {
  readonly watchDir: string;
  private timer: NodeJS.Timeout | null = null;
  private scanning = false;
  private readonly pendingByPath = new Map<string, PendingFileState>();
  private readonly ingestedSignatureByPath = new Map<string, string>();
  private lastFileName: string | null = null;
  private lastIngestedAt: string | null = null;
  private lastJobId: string | null = null;
  private lastError: string | null = null;

  constructor(watchDir: string) {
    this.watchDir = watchDir;
  }

  start(): void {
    fs.mkdirSync(this.watchDir, { recursive: true });
    if (this.timer) return;
    void this.scanOnce();
    this.timer = setInterval(() => {
      void this.scanOnce();
    }, POLL_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus(): StockWatcherStatus {
    return {
      watchDir: this.watchDir,
      active: Boolean(this.timer),
      lastFileName: this.lastFileName,
      lastIngestedAt: this.lastIngestedAt,
      lastJobId: this.lastJobId,
      lastError: this.lastError,
    };
  }

  async ingestFileNow(filePath: string, originalName?: string): Promise<string> {
    const stat = await fs.promises.stat(filePath);
    const sig = `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
    this.ingestedSignatureByPath.set(filePath, sig);
    this.pendingByPath.delete(filePath);

    const rawFileName = originalName || path.basename(filePath);
    const detectedExt = await detectStockExtension(filePath, rawFileName);
    if (!detectedExt) {
      const ext = path.extname(rawFileName).toLowerCase();
      throw new Error(`Unsupported stock file format "${ext || 'unknown'}". Expected .csv or .xlsx.`);
    }
    const fileName = path.extname(rawFileName).toLowerCase() === detectedExt
      ? rawFileName
      : `${rawFileName}${detectedExt}`;

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const tempCopyPath = path.join(UPLOAD_DIR, `${crypto.randomUUID()}${detectedExt}`);
    await fs.promises.copyFile(filePath, tempCopyPath);

    const reportDate = new Date().toISOString().slice(0, 10);
    const job = stockJobManager.enqueueFileJob(tempCopyPath, fileName, stat.size, reportDate);

    this.lastFileName = fileName;
    this.lastIngestedAt = new Date().toISOString();
    this.lastJobId = job.jobId;
    this.lastError = null;
    return job.jobId;
  }

  private async scanOnce(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      if (!fs.existsSync(this.watchDir)) return;
      const entries = await fs.promises.readdir(this.watchDir, { withFileTypes: true });
      const candidates: Array<{ fullPath: string; name: string; size: number; mtimeMs: number }> = [];

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const name = entry.name;
        if (
          name.startsWith('~$') ||
          name.startsWith('.') ||
          name.endsWith('.crdownload') ||
          name.endsWith('.part') ||
          name.endsWith('.tmp')
        ) {
          continue;
        }
        const fullPath = path.join(this.watchDir, name);
        const ext = path.extname(name).toLowerCase();
        if (ext && !ALLOWED_EXTS.has(ext)) continue;

        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(fullPath);
        } catch {
          continue;
        }
        if (stat.size <= 0) continue;

        if (!ext) {
          const detected = await detectStockExtension(fullPath, name).catch(() => null);
          if (!detected) continue;
        }
        candidates.push({ fullPath, name, size: stat.size, mtimeMs: stat.mtimeMs });
      }

      // Process newest file first so if multiple files exist, the latest snapshot wins
      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

      for (const item of candidates) {
        const sig = `${item.size}:${Math.trunc(item.mtimeMs)}`;
        if (this.ingestedSignatureByPath.get(item.fullPath) === sig) {
          continue;
        }

        const prev = this.pendingByPath.get(item.fullPath);
        if (!prev || prev.size !== item.size || prev.mtimeMs !== item.mtimeMs) {
          this.pendingByPath.set(item.fullPath, { size: item.size, mtimeMs: item.mtimeMs });
          continue;
        }

        // File size & mtime stayed stable across two poll intervals — safe to ingest
        await this.ingestFileNow(item.fullPath, item.name);
        break;
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Stock watch folder scan failed.';
    } finally {
      this.scanning = false;
    }
  }
}

export const stockWatcher = new StockFolderWatcher(path.resolve(process.cwd(), 'stock-inbox'));
