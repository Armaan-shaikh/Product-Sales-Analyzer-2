import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync as SqliteDatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
import type { DataIssueSample, StockSnapshotMeta, UploadedFileSummary } from '../src/types/pio.ts';
import type { StockRecord, WideStockSnapshot } from './stockStore.ts';
import type {
  BundleAgg,
  CompactBasketOrder,
  DailyAgg,
  DailyPSIndex,
  DatasetSlice,
  DiscountTypeAgg,
  IssueBucket,
  PaymentModeAgg,
  ProductMeta,
  ProductStoreAgg,
  StoreMeta,
  TimingAgg,
} from './store.ts';

export interface DatabaseStatusInfo {
  sqliteAvailable: boolean;
  disabledReason: string | null;
  dbPath: string;
  fileSizeBytes: number;
  savedSalesFiles: number;
  hasSavedStock: boolean;
  salesInboxDir: string;
  salesInboxFiles: Array<{ fileName: string; fileSizeBytes: number }>;
}

const APP_ROOT = process.env.PIO_DATA_DIR
  ? path.resolve(process.env.PIO_DATA_DIR)
  : path.resolve(import.meta.dirname, '..');
const RUNTIME_DIR = path.join(APP_ROOT, 'runtime');
const DB_PATH = path.join(RUNTIME_DIR, 'pio-analyser.db');
const SALES_INBOX_DIR = path.join(APP_ROOT, 'sales-inbox');

function ensureDirs(): void {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  fs.mkdirSync(SALES_INBOX_DIR, { recursive: true });
}

function packBinaryBundle(headerObj: unknown, buffers: Uint8Array[]): Buffer {
  const headerBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
  let totalSize = 4 + headerBuf.length;
  for (const b of buffers) {
    totalSize += 4 + b.byteLength;
  }

  const raw = Buffer.allocUnsafe(totalSize);
  let offset = 0;
  raw.writeUInt32LE(headerBuf.length, offset);
  offset += 4;
  headerBuf.copy(raw, offset);
  offset += headerBuf.length;

  for (const b of buffers) {
    raw.writeUInt32LE(b.byteLength, offset);
    offset += 4;
    if (b.byteLength > 0) {
      raw.set(b, offset);
      offset += b.byteLength;
    }
  }

  return zlib.gzipSync(raw, { level: 1 });
}

function unpackBinaryBundle<T>(gzBuf: Buffer | Uint8Array): { header: T; buffers: ArrayBuffer[] } {
  const raw = zlib.gunzipSync(gzBuf);
  let offset = 0;
  const headerLen = raw.readUInt32LE(offset);
  offset += 4;
  const headerJson = raw.subarray(offset, offset + headerLen).toString('utf8');
  offset += headerLen;
  const header = JSON.parse(headerJson) as T;

  const buffers: ArrayBuffer[] = [];
  while (offset + 4 <= raw.length) {
    const byteLen = raw.readUInt32LE(offset);
    offset += 4;
    // Copy into an aligned ArrayBuffer so TypedArray constructors never hit offset alignment issues
    const copy = new Uint8Array(byteLen);
    if (byteLen > 0) {
      copy.set(raw.subarray(offset, offset + byteLen));
      offset += byteLen;
    }
    buffers.push(copy.buffer);
  }

  return { header, buffers };
}

function toBytes(arr: ArrayBufferView): Uint8Array {
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

interface SerializedProductMeta {
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  division?: string;
  brand: string;
  unit: string;
  size: string;
  barcode: string;
  hsn: string;
  mrpSum: number;
  mrpCount: number;
  namesSeen: string[];
  categoriesSeen: string[];
  unitsSeen: string[];
  barcodesSeen: string[];
  mrpsSeen: number[];
  occurrences: number;
}

interface SerializedBundleAgg {
  storeKey: string;
  region: string;
  date: string;
  bundleName: string;
  lines: number;
  orders: number;
  qty: number;
  revenue: number;
  discount: number;
  components: Array<[string, { name: string; count: number; revenue: number }]>;
}

interface SerializedSliceMeta {
  summary: UploadedFileSummary;
  normalizedHeaders: string[];
  stores: Array<[string, StoreMeta]>;
  products: Array<[string, SerializedProductMeta]>;
  dailyStoreStats: Array<[string, DailyAgg]>;
  discountTypeStats: Array<[string, DiscountTypeAgg]>;
  paymentModeStats: Array<[string, PaymentModeAgg]>;
  bundleStats: Array<[string, SerializedBundleAgg]>;
  dataIssues: {
    totalRows: number;
    counts: Array<[string, IssueBucket]>;
    countsByDate: Array<[string, Array<[string, IssueBucket]>]>;
    samples: DataIssueSample[];
    highDiscountRows: Array<{
      discountPct: number;
      revenue: number;
      sample: DataIssueSample;
    }>;
  };
}

interface SerializedPSAgg {
  productStoreStats: Array<[string, ProductStoreAgg]>;
  productDailyStats: Array<[string, Array<[string, { revenue: number; qty: number; orders: number }]>]>;
  timingStats: Array<[string, TimingAgg]>;
}

interface DailyPSHeader {
  length: number;
  storeDict: string[];
  regionDict: string[];
  productDict: string[];
  dateDict: string[];
}

interface BasketHeader {
  count: number;
  basketProductDict: string[];
  basketStoreDict: Array<{ storeKey: string; region: string }>;
  basketDateDict: string[];
}

interface WideStockHeader {
  storeColumns: WideStockSnapshot['storeColumns'];
  products: Array<Omit<WideStockSnapshot['products'][number], 'quantities'>>;
  stride: number;
}

function serializeMetaSection(slice: DatasetSlice): Buffer {
  const products: Array<[string, SerializedProductMeta]> = [];
  for (const [k, p] of slice.products.entries()) {
    products.push([
      k,
      {
        productId: p.productId,
        name: p.name,
        category: p.category,
        subCategory: p.subCategory,
        division: p.division || '',
        brand: p.brand,
        unit: p.unit,
        size: p.size,
        barcode: p.barcode,
        hsn: p.hsn,
        mrpSum: p.mrpSum,
        mrpCount: p.mrpCount,
        namesSeen: Array.from(p.namesSeen),
        categoriesSeen: Array.from(p.categoriesSeen),
        unitsSeen: Array.from(p.unitsSeen),
        barcodesSeen: Array.from(p.barcodesSeen),
        mrpsSeen: Array.from(p.mrpsSeen),
        occurrences: p.occurrences,
      },
    ]);
  }

  const bundleStats: Array<[string, SerializedBundleAgg]> = [];
  for (const [k, b] of slice.bundleStats.entries()) {
    bundleStats.push([
      k,
      {
        storeKey: b.storeKey,
        region: b.region,
        date: b.date,
        bundleName: b.bundleName,
        lines: b.lines,
        orders: b.orders,
        qty: b.qty,
        revenue: b.revenue,
        discount: b.discount,
        components: Array.from(b.components.entries()),
      },
    ]);
  }

  const countsByDate: Array<[string, Array<[string, IssueBucket]>]> = [];
  for (const [dateKey, inner] of slice.dataIssues.countsByDate.entries()) {
    countsByDate.push([dateKey, Array.from(inner.entries())]);
  }

  const payload: SerializedSliceMeta = {
    summary: slice.summary,
    normalizedHeaders: slice.normalizedHeaders,
    stores: Array.from(slice.stores.entries()),
    products,
    dailyStoreStats: Array.from(slice.dailyStoreStats.entries()),
    discountTypeStats: Array.from(slice.discountTypeStats.entries()),
    paymentModeStats: Array.from(slice.paymentModeStats.entries()),
    bundleStats,
    dataIssues: {
      totalRows: slice.dataIssues.totalRows,
      counts: Array.from(slice.dataIssues.counts.entries()),
      countsByDate,
      samples: slice.dataIssues.samples,
      highDiscountRows: slice.dataIssues.highDiscountRows,
    },
  };

  return zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 1 });
}

function deserializeMetaSection(gzBuf: Buffer | Uint8Array): SerializedSliceMeta {
  const json = zlib.gunzipSync(gzBuf).toString('utf8');
  return JSON.parse(json) as SerializedSliceMeta;
}

function serializePSAggSection(slice: DatasetSlice): Buffer {
  const productDailyStats: SerializedPSAgg['productDailyStats'] = [];
  for (const [pid, inner] of slice.productDailyStats.entries()) {
    productDailyStats.push([pid, Array.from(inner.entries())]);
  }

  const payload: SerializedPSAgg = {
    productStoreStats: Array.from(slice.productStoreStats.entries()),
    productDailyStats,
    timingStats: Array.from(slice.timingStats.entries()),
  };

  return zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 1 });
}

function deserializePSAggSection(gzBuf: Buffer | Uint8Array): SerializedPSAgg {
  const json = zlib.gunzipSync(gzBuf).toString('utf8');
  return JSON.parse(json) as SerializedPSAgg;
}

function serializeDailyPS(idx: DailyPSIndex): Buffer {
  const header: DailyPSHeader = {
    length: idx.length,
    storeDict: idx.storeDict,
    regionDict: idx.regionDict,
    productDict: idx.productDict,
    dateDict: idx.dateDict,
  };

  return packBinaryBundle(header, [
    toBytes(idx.storeIdx),
    toBytes(idx.prodIdx),
    toBytes(idx.dateIdx),
    toBytes(idx.qty),
    toBytes(idx.revenue),
    toBytes(idx.discount),
    toBytes(idx.voidAmt),
    toBytes(idx.orders),
    toBytes(idx.voidLines),
    toBytes(idx.lines),
  ]);
}

function deserializeDailyPS(gzBuf: Buffer | Uint8Array): DailyPSIndex {
  const { header, buffers } = unpackBinaryBundle<DailyPSHeader>(gzBuf);
  return {
    length: header.length,
    storeDict: header.storeDict,
    regionDict: header.regionDict,
    productDict: header.productDict,
    dateDict: header.dateDict,
    storeIdx: new Uint32Array(buffers[0] || new ArrayBuffer(0)),
    prodIdx: new Uint32Array(buffers[1] || new ArrayBuffer(0)),
    dateIdx: new Int32Array(buffers[2] || new ArrayBuffer(0)),
    qty: new Float64Array(buffers[3] || new ArrayBuffer(0)),
    revenue: new Float64Array(buffers[4] || new ArrayBuffer(0)),
    discount: new Float64Array(buffers[5] || new ArrayBuffer(0)),
    voidAmt: new Float64Array(buffers[6] || new ArrayBuffer(0)),
    orders: new Uint32Array(buffers[7] || new ArrayBuffer(0)),
    voidLines: new Uint32Array(buffers[8] || new ArrayBuffer(0)),
    lines: new Uint32Array(buffers[9] || new ArrayBuffer(0)),
  };
}

function serializeBaskets(slice: DatasetSlice): Buffer {
  const orders = slice.basketOrders;
  const count = orders.length;
  const storeIdx = new Uint32Array(count);
  const dateIdx = new Int32Array(count);
  const revenue = new Float64Array(count);
  const itemCounts = new Uint32Array(count);

  let flatLen = 0;
  for (let i = 0; i < count; i++) {
    const o = orders[i];
    storeIdx[i] = o.storeIdx;
    dateIdx[i] = o.dateIdx;
    revenue[i] = o.revenue;
    itemCounts[i] = o.itemIndices.length;
    flatLen += o.itemIndices.length;
  }

  const flatItems = new Uint32Array(flatLen);
  let pos = 0;
  for (let i = 0; i < count; i++) {
    const arr = orders[i].itemIndices;
    flatItems.set(arr, pos);
    pos += arr.length;
  }

  const header: BasketHeader = {
    count,
    basketProductDict: slice.basketProductDict,
    basketStoreDict: slice.basketStoreDict,
    basketDateDict: slice.basketDateDict,
  };

  return packBinaryBundle(header, [
    toBytes(storeIdx),
    toBytes(dateIdx),
    toBytes(revenue),
    toBytes(itemCounts),
    toBytes(flatItems),
  ]);
}

function deserializeBaskets(gzBuf: Buffer | Uint8Array): {
  basketProductDict: string[];
  basketStoreDict: Array<{ storeKey: string; region: string }>;
  basketDateDict: string[];
  basketOrders: CompactBasketOrder[];
} {
  const { header, buffers } = unpackBinaryBundle<BasketHeader>(gzBuf);
  const storeIdx = new Uint32Array(buffers[0] || new ArrayBuffer(0));
  const dateIdx = new Int32Array(buffers[1] || new ArrayBuffer(0));
  const revenue = new Float64Array(buffers[2] || new ArrayBuffer(0));
  const itemCounts = new Uint32Array(buffers[3] || new ArrayBuffer(0));
  const flatItems = new Uint32Array(buffers[4] || new ArrayBuffer(0));

  const basketOrders: CompactBasketOrder[] = new Array(header.count);
  let pos = 0;
  for (let i = 0; i < header.count; i++) {
    const len = itemCounts[i];
    basketOrders[i] = {
      storeIdx: storeIdx[i],
      dateIdx: dateIdx[i],
      revenue: revenue[i],
      itemIndices: flatItems.slice(pos, pos + len),
    };
    pos += len;
  }

  return {
    basketProductDict: header.basketProductDict,
    basketStoreDict: header.basketStoreDict,
    basketDateDict: header.basketDateDict,
    basketOrders,
  };
}

function serializeWideStock(wide: WideStockSnapshot): Buffer {
  const stride = wide.storeColumns.length;
  const flatQty = new Float64Array(wide.products.length * stride);
  const prodMeta: WideStockHeader['products'] = wide.products.map((p, idx) => {
    flatQty.set(p.quantities.subarray(0, stride), idx * stride);
    return {
      productId: p.productId,
      variantId: p.variantId,
      productName: p.productName,
      size: p.size,
      barcode: p.barcode,
      sku: p.sku,
      unit: p.unit,
      category: p.category,
      brand: p.brand,
      subCategory: p.subCategory,
      systemCostPrice: p.systemCostPrice,
      defaultMrp: p.defaultMrp,
    };
  });

  const header: WideStockHeader = {
    storeColumns: wide.storeColumns,
    products: prodMeta,
    stride,
  };

  return packBinaryBundle(header, [toBytes(flatQty)]);
}

function deserializeWideStock(gzBuf: Buffer | Uint8Array): WideStockSnapshot {
  const { header, buffers } = unpackBinaryBundle<WideStockHeader>(gzBuf);
  const flatQty = new Float64Array(buffers[0] || new ArrayBuffer(0));
  const stride = header.stride;
  const products = header.products.map((p, idx) => ({
    ...p,
    quantities: flatQty.slice(idx * stride, (idx + 1) * stride),
  }));

  return {
    storeColumns: header.storeColumns,
    products,
  };
}

class PersistenceDatabase {
  private db: SqliteDatabaseSync | null = null;
  private sqliteCtor: (new (location: string) => SqliteDatabaseSync) | null = null;
  private initPromise: Promise<void> | null = null;
  private disabled = false;
  private disabledReason: string | null = null;

  getSalesInboxDir(): string {
    ensureDirs();
    return SALES_INBOX_DIR;
  }

  async init(): Promise<void> {
    if (this.sqliteCtor || this.disabled) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const mod = await import('node:sqlite');
        if (!mod || typeof mod.DatabaseSync !== 'function') {
          throw new Error('Built-in node:sqlite module did not expose DatabaseSync.');
        }
        this.sqliteCtor = mod.DatabaseSync;
        this.getDb();
      } catch (err) {
        this.disabled = true;
        const detail = err instanceof Error ? err.message : String(err);
        this.disabledReason = `Built-in SQLite unavailable on Node ${process.version} (${detail}). Run Start PIO Analyser.bat (Node 24) to enable persistent storage.`;
        console.warn(`[PIO DB] ${this.disabledReason}`);
      }
    })();

    return this.initPromise;
  }

  private getDb(): SqliteDatabaseSync | null {
    if (this.disabled) return null;
    if (this.db) return this.db;
    if (!this.sqliteCtor) {
      return null;
    }
    try {
      ensureDirs();
      const db = new this.sqliteCtor(DB_PATH);
      db.exec('PRAGMA busy_timeout = 5000;');
      try {
        db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
      } catch {
        // Fallback for network/OneDrive-synced folders on Windows where WAL -shm mmap fails
        try {
          db.exec('PRAGMA journal_mode = DELETE;');
        } catch {
          // Ignore pragma fallback failure
        }
      }
      db.exec(`
        PRAGMA temp_store = MEMORY;

        CREATE TABLE IF NOT EXISTS sales_slices (
          file_id TEXT PRIMARY KEY,
          file_name TEXT NOT NULL,
          file_hash TEXT NOT NULL,
          file_size_bytes INTEGER NOT NULL,
          row_count INTEGER NOT NULL,
          order_count INTEGER NOT NULL,
          store_count INTEGER NOT NULL,
          product_count INTEGER NOT NULL,
          total_revenue REAL NOT NULL,
          min_date TEXT NOT NULL,
          max_date TEXT NOT NULL,
          uploaded_at TEXT NOT NULL,
          is_sample INTEGER NOT NULL DEFAULT 0,
          meta_gz BLOB NOT NULL,
          ps_agg_gz BLOB NOT NULL,
          daily_ps_gz BLOB NOT NULL,
          basket_gz BLOB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stock_snapshots (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          snapshot_id TEXT NOT NULL,
          report_date TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_size_bytes INTEGER NOT NULL,
          format TEXT NOT NULL,
          is_sample INTEGER NOT NULL DEFAULT 0,
          meta_json TEXT NOT NULL,
          payload_gz BLOB NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      this.db = db;
      return db;
    } catch (err) {
      this.disabled = true;
      this.disabledReason = err instanceof Error ? err.message : String(err);
      console.error('[PIO DB] Failed to initialize SQLite persistence:', err);
      return null;
    }
  }

  saveSalesSlice(slice: DatasetSlice): void {
    const db = this.getDb();
    if (!db) return;
    try {
      const metaGz = serializeMetaSection(slice);
      const psAggGz = serializePSAggSection(slice);
      const dailyPsGz = serializeDailyPS(slice.dailyPS);
      const basketGz = serializeBaskets(slice);

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO sales_slices (
          file_id, file_name, file_hash, file_size_bytes,
          row_count, order_count, store_count, product_count,
          total_revenue, min_date, max_date, uploaded_at, is_sample,
          meta_gz, ps_agg_gz, daily_ps_gz, basket_gz
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        slice.summary.fileId,
        slice.summary.fileName,
        slice.summary.sha256,
        slice.summary.fileSizeBytes,
        slice.summary.rowCount,
        slice.summary.orderCount,
        slice.summary.storeCount,
        slice.summary.productCount,
        slice.summary.totalRevenue,
        slice.summary.dateRange?.min || '',
        slice.summary.dateRange?.max || '',
        slice.summary.uploadedAt,
        slice.summary.isSample ? 1 : 0,
        metaGz,
        psAggGz,
        dailyPsGz,
        basketGz,
      );
    } catch (err) {
      console.error(`[PIO DB] Failed saving dataset "${slice.summary.fileName}" to SQLite:`, err);
    }
  }

  deleteSalesSlice(fileId: string): void {
    const db = this.getDb();
    if (!db) return;
    try {
      db.prepare('DELETE FROM sales_slices WHERE file_id = ?').run(fileId);
    } catch (err) {
      console.error(`[PIO DB] Failed deleting dataset ${fileId} from SQLite:`, err);
    }
  }

  clearSalesSlices(): void {
    const db = this.getDb();
    if (!db) return;
    try {
      db.exec('DELETE FROM sales_slices');
    } catch (err) {
      console.error('[PIO DB] Failed clearing sales_slices table:', err);
    }
  }

  loadAllSalesSlices(): DatasetSlice[] {
    const db = this.getDb();
    if (!db) return [];
    try {
      const rows = db
        .prepare(
          'SELECT file_id, meta_gz, ps_agg_gz, daily_ps_gz, basket_gz FROM sales_slices ORDER BY uploaded_at ASC, rowid ASC',
        )
        .all() as Array<{
        file_id: string;
        meta_gz: Buffer;
        ps_agg_gz: Buffer;
        daily_ps_gz: Buffer;
        basket_gz: Buffer;
      }>;

      const slices: DatasetSlice[] = [];
      for (const row of rows) {
        try {
          const meta = deserializeMetaSection(row.meta_gz);
          const psAgg = deserializePSAggSection(row.ps_agg_gz);
          const dailyPS = deserializeDailyPS(row.daily_ps_gz);
          const baskets = deserializeBaskets(row.basket_gz);

          const products = new Map<string, ProductMeta>();
          for (const [k, p] of meta.products) {
            products.set(k, {
              ...p,
              division: p.division || '',
              namesSeen: new Set(p.namesSeen),
              categoriesSeen: new Set(p.categoriesSeen),
              unitsSeen: new Set(p.unitsSeen),
              barcodesSeen: new Set(p.barcodesSeen),
              mrpsSeen: new Set(p.mrpsSeen),
            });
          }

          const bundleStats = new Map<string, BundleAgg>();
          for (const [k, b] of meta.bundleStats) {
            bundleStats.set(k, {
              ...b,
              components: new Map(b.components),
            });
          }

          const productDailyStats = new Map<
            string,
            Map<string, { revenue: number; qty: number; orders: number }>
          >();
          for (const [pid, innerEntries] of psAgg.productDailyStats) {
            productDailyStats.set(pid, new Map(innerEntries));
          }

          const countsByDate = new Map<string, Map<string, IssueBucket>>();
          for (const [dateKey, innerEntries] of meta.dataIssues.countsByDate) {
            countsByDate.set(dateKey, new Map(innerEntries));
          }

          slices.push({
            summary: meta.summary,
            normalizedHeaders: meta.normalizedHeaders,
            stores: new Map(meta.stores),
            products,
            productStoreStats: new Map(psAgg.productStoreStats),
            dailyPS,
            dailyStoreStats: new Map(meta.dailyStoreStats),
            productDailyStats,
            timingStats: new Map(psAgg.timingStats),
            discountTypeStats: new Map(meta.discountTypeStats),
            paymentModeStats: new Map(meta.paymentModeStats),
            bundleStats,
            basketProductDict: baskets.basketProductDict,
            basketStoreDict: baskets.basketStoreDict,
            basketDateDict: baskets.basketDateDict,
            basketOrders: baskets.basketOrders,
            dataIssues: {
              totalRows: meta.dataIssues.totalRows,
              counts: new Map(meta.dataIssues.counts),
              countsByDate,
              samples: meta.dataIssues.samples,
              highDiscountRows: meta.dataIssues.highDiscountRows,
            },
          });
        } catch (err) {
          console.error(`[PIO DB] Skipping corrupted slice row ${row.file_id}:`, err);
        }
      }

      return slices;
    } catch (err) {
      console.error('[PIO DB] Failed reading sales_slices from SQLite:', err);
      return [];
    }
  }

  saveWideStockSnapshot(wide: WideStockSnapshot, meta: StockSnapshotMeta): void {
    const db = this.getDb();
    if (!db) return;
    try {
      const payloadGz = serializeWideStock(wide);
      db.prepare(`
        INSERT OR REPLACE INTO stock_snapshots (
          id, snapshot_id, report_date, file_name, file_size_bytes,
          format, is_sample, meta_json, payload_gz, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        meta.snapshotId,
        meta.reportDate,
        meta.fileName,
        meta.fileSizeBytes,
        'wide',
        meta.isSample ? 1 : 0,
        JSON.stringify(meta),
        payloadGz,
        new Date().toISOString(),
      );
    } catch (err) {
      console.error('[PIO DB] Failed saving wide stock snapshot to SQLite:', err);
    }
  }

  saveRecordStockSnapshot(records: Map<string, StockRecord>, meta: StockSnapshotMeta): void {
    const db = this.getDb();
    if (!db) return;
    try {
      const payloadGz = zlib.gzipSync(
        Buffer.from(JSON.stringify(Array.from(records.entries())), 'utf8'),
        { level: 1 },
      );
      db.prepare(`
        INSERT OR REPLACE INTO stock_snapshots (
          id, snapshot_id, report_date, file_name, file_size_bytes,
          format, is_sample, meta_json, payload_gz, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        meta.snapshotId,
        meta.reportDate,
        meta.fileName,
        meta.fileSizeBytes,
        'records',
        meta.isSample ? 1 : 0,
        JSON.stringify(meta),
        payloadGz,
        new Date().toISOString(),
      );
    } catch (err) {
      console.error('[PIO DB] Failed saving record stock snapshot to SQLite:', err);
    }
  }

  updateStockReportDate(meta: StockSnapshotMeta): void {
    const db = this.getDb();
    if (!db) return;
    try {
      db.prepare(`
        UPDATE stock_snapshots
        SET report_date = ?, meta_json = ?, updated_at = ?
        WHERE id = 1
      `).run(meta.reportDate, JSON.stringify(meta), new Date().toISOString());
    } catch (err) {
      console.error('[PIO DB] Failed updating stock report_date in SQLite:', err);
    }
  }

  clearStockSnapshot(): void {
    const db = this.getDb();
    if (!db) return;
    try {
      db.exec('DELETE FROM stock_snapshots');
    } catch (err) {
      console.error('[PIO DB] Failed clearing stock_snapshots from SQLite:', err);
    }
  }

  loadStockSnapshot():
    | { format: 'wide'; wide: WideStockSnapshot; meta: StockSnapshotMeta }
    | { format: 'records'; records: Map<string, StockRecord>; meta: StockSnapshotMeta }
    | null {
    const db = this.getDb();
    if (!db) return null;
    try {
      const row = db
        .prepare('SELECT format, meta_json, payload_gz FROM stock_snapshots WHERE id = 1')
        .get() as { format: string; meta_json: string; payload_gz: Buffer } | undefined;
      if (!row) return null;

      const meta = JSON.parse(row.meta_json) as StockSnapshotMeta;
      if (row.format === 'wide') {
        const wide = deserializeWideStock(row.payload_gz);
        return { format: 'wide', wide, meta };
      }

      const entries = JSON.parse(zlib.gunzipSync(row.payload_gz).toString('utf8')) as Array<
        [string, StockRecord]
      >;
      return { format: 'records', records: new Map(entries), meta };
    } catch (err) {
      console.error('[PIO DB] Failed loading stock snapshot from SQLite:', err);
      return null;
    }
  }

  getStatus(): DatabaseStatusInfo {
    ensureDirs();
    const db = this.getDb();
    let fileSizeBytes = 0;
    try {
      if (fs.existsSync(DB_PATH)) {
        fileSizeBytes += fs.statSync(DB_PATH).size;
      }
      if (fs.existsSync(`${DB_PATH}-wal`)) {
        fileSizeBytes += fs.statSync(`${DB_PATH}-wal`).size;
      }
    } catch {
      // ignore stat errors
    }

    let savedSalesFiles = 0;
    let hasSavedStock = false;
    if (db) {
      try {
        const c1 = db.prepare('SELECT COUNT(*) AS cnt FROM sales_slices').get() as { cnt: number };
        savedSalesFiles = Number(c1?.cnt || 0);
        const c2 = db.prepare('SELECT COUNT(*) AS cnt FROM stock_snapshots WHERE id = 1').get() as {
          cnt: number;
        };
        hasSavedStock = Number(c2?.cnt || 0) > 0;
      } catch {
        // ignore query errors
      }
    }

    const salesInboxFiles = this.listSalesInboxFiles().map((f) => ({
      fileName: f.fileName,
      fileSizeBytes: f.fileSizeBytes,
    }));

    return {
      sqliteAvailable: !this.disabled && db !== null,
      disabledReason: this.disabledReason,
      dbPath: DB_PATH,
      fileSizeBytes,
      savedSalesFiles,
      hasSavedStock,
      salesInboxDir: SALES_INBOX_DIR,
      salesInboxFiles,
    };
  }

  listSalesInboxFiles(): Array<{ fullPath: string; fileName: string; fileSizeBytes: number }> {
    ensureDirs();
    try {
      const entries = fs.readdirSync(SALES_INBOX_DIR, { withFileTypes: true });
      const results: Array<{ fullPath: string; fileName: string; fileSizeBytes: number }> = [];
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (ext !== '.csv' && ext !== '.xlsx') continue;
        if (entry.name.startsWith('~$')) continue;
        const fullPath = path.join(SALES_INBOX_DIR, entry.name);
        const st = fs.statSync(fullPath);
        results.push({
          fullPath,
          fileName: entry.name,
          fileSizeBytes: st.size,
        });
      }
      results.sort((a, b) => a.fileName.localeCompare(b.fileName));
      return results;
    } catch {
      return [];
    }
  }
}

export const persistenceDb = new PersistenceDatabase();
