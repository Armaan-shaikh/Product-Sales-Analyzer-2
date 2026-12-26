import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'csv-parse';
import ExcelJS from 'exceljs';
import type { DataIssueSample, IngestJob, UploadedFileSummary } from '../src/types/pio.ts';
import {
  type CanonicalField,
  getWeekdayInfo,
  isClosedStoreName,
  isRefVoidOrderId,
  matchHeaders,
  parseNumber,
  parseOrderDate,
  parseOrderHour,
} from './schema.ts';
import { persistenceDb } from './persistenceDb.ts';
import {
  analyticsStore,
  type BundleAgg,
  type CompactBasketOrder,
  type DailyAgg,
  type DailyPSIndex,
  type DatasetSlice,
  type DiscountTypeAgg,
  ISSUE_CATALOG,
  type IssueBucket,
  type PaymentModeAgg,
  type ProductMeta,
  type ProductStoreAgg,
  type StoreMeta,
  type TimingAgg,
} from './store.ts';

export const UPLOAD_DIR = path.resolve(os.tmpdir(), 'pio-analyser-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export interface RawPioRow {
  storeCode: string;
  storeName: string;
  region: string;
  orderId: string;
  productId: string;
  orderDate: string;
  orderHour: number | null;
  productName: string;
  size: string;
  category: string;
  brand: string;
  subCategory: string;
  division?: string;
  barcode: string;
  hsn: string;
  quantity: number;
  unit: string;
  grossSale: number;
  mrp: number;
  voidFlag: number;
  voidQty: number;
  voidAmount: number;
  voidDate: string;
  discount: number;
  discountType: string;
  discountRemarks: string;
  paymentMode: string;
  bundleId: string;
  bundleName: string;
}

export class SliceBuilder {
  private fileName: string;
  private stores = new Map<string, StoreMeta>();
  private products = new Map<string, ProductMeta>();
  private productStoreStats = new Map<string, ProductStoreAgg>();
  private dailyStoreStats = new Map<string, DailyAgg>();
  private productDailyStats = new Map<
    string,
    Map<string, { revenue: number; qty: number; orders: number }>
  >();
  private timingStats = new Map<string, TimingAgg>();
  private discountTypeStats = new Map<string, DiscountTypeAgg>();
  private paymentModeStats = new Map<string, PaymentModeAgg>();
  private bundleStats = new Map<string, BundleAgg>();

  private orderTracker = new Map<
    string,
    {
      storeKey: string;
      region: string;
      date: string;
      weekdayIndex: number | null;
      hour: number | null;
      revenue: number;
      products: Set<string>;
      bundles: Set<string>;
    }
  >();

  private psStoreDict: string[] = [];
  private psRegionDict: string[] = [];
  private psStoreToIdx = new Map<string, number>();
  private psProductDict: string[] = [];
  private psProdToIdx = new Map<string, number>();
  private psDateDict: string[] = [];
  private psDateToIdx = new Map<string, number>();
  private psDaily = new Map<
    string,
    {
      storeIdx: number;
      prodIdx: number;
      dateIdx: number;
      qty: number;
      revenue: number;
      discount: number;
      voidAmt: number;
      orders: number;
      voidLines: number;
      lines: number;
    }
  >();

  private issueCounts = new Map<string, IssueBucket>();
  private issueCountsByDate = new Map<string, Map<string, IssueBucket>>();
  private issueSamples: DataIssueSample[] = [];
  private sampleCountPerCode = new Map<string, number>();
  private highDiscountRows: Array<{ discountPct: number; revenue: number; sample: DataIssueSample }> = [];

  private rowCount = 0;
  private minDate = '';
  private maxDate = '';
  private totalRevenue = 0;

  constructor(fileName: string) {
    this.fileName = fileName;
  }

  private getPsStoreIdx(storeKey: string, region: string): number {
    let idx = this.psStoreToIdx.get(storeKey);
    if (idx === undefined) {
      idx = this.psStoreDict.length;
      this.psStoreDict.push(storeKey);
      this.psRegionDict.push(region);
      this.psStoreToIdx.set(storeKey, idx);
    }
    return idx;
  }

  private getPsProdIdx(productId: string): number {
    let idx = this.psProdToIdx.get(productId);
    if (idx === undefined) {
      idx = this.psProductDict.length;
      this.psProductDict.push(productId);
      this.psProdToIdx.set(productId, idx);
    }
    return idx;
  }

  private getPsDateIdx(date: string): number {
    if (!date) return -1;
    let idx = this.psDateToIdx.get(date);
    if (idx === undefined) {
      idx = this.psDateDict.length;
      this.psDateDict.push(date);
      this.psDateToIdx.set(date, idx);
    }
    return idx;
  }

  private recordIssue(
    code: string,
    rowNumber: number,
    row: RawPioRow,
    detail: string,
    observedValue: string,
    affectedRevenue = 0,
  ) {
    const bucket = this.issueCounts.get(code) || { count: 0, affectedRevenue: 0 };
    bucket.count += 1;
    bucket.affectedRevenue += affectedRevenue;
    this.issueCounts.set(code, bucket);

    const dateKey = row.orderDate || '__NO_DATE__';
    let dateMap = this.issueCountsByDate.get(dateKey);
    if (!dateMap) {
      dateMap = new Map();
      this.issueCountsByDate.set(dateKey, dateMap);
    }
    const dateBucket = dateMap.get(code) || { count: 0, affectedRevenue: 0 };
    dateBucket.count += 1;
    dateBucket.affectedRevenue += affectedRevenue;
    dateMap.set(code, dateBucket);

    const region = row.region || 'Unspecified Region';
    const storeCode = row.storeCode || 'NA';
    const storeName = row.storeName || 'Unknown Store';
    const storeKey = `${region}||${storeCode}||${storeName}`;

    const seen = this.sampleCountPerCode.get(code) || 0;
    if (seen < 2500) {
      this.sampleCountPerCode.set(code, seen + 1);
      this.issueSamples.push({
        issueCode: code,
        severity: ISSUE_CATALOG[code]?.severity || 'info',
        fileName: this.fileName,
        rowNumber,
        region,
        storeName,
        storeKey,
        orderDate: row.orderDate || '',
        orderId: row.orderId,
        productId: row.productId || '(blank)',
        productName: row.productName || '(blank)',
        category: row.category || 'Uncategorized',
        subCategory: row.subCategory || 'Uncategorized',
        detail,
        observedValue,
      });
    }
  }

  addRow(row: RawPioRow, rowNumber: number) {
    if (isClosedStoreName(row.storeName)) {
      return;
    }

    this.rowCount += 1;

    const region = row.region || 'Unspecified Region';
    const storeCode = row.storeCode || 'NA';
    const storeName = row.storeName || 'Unknown Store';
    const storeKey = `${region}||${storeCode}||${storeName}`;
    const productId = row.productId || `MISSING_${rowNumber}`;
    const productName = row.productName || 'Unnamed Product';
    const orderId = row.orderId || `ROW_${rowNumber}`;
    const date = row.orderDate || '';

    const absVoidAmt = Math.abs(row.voidAmount);
    const absVoidQty = Math.abs(row.voidQty);
    const isRefVoid = isRefVoidOrderId(orderId);
    const isVoid = row.voidFlag > 0 || absVoidQty > 0 || absVoidAmt > 0 || Boolean(row.voidDate);
    const voidAmt = absVoidAmt > 0 ? absVoidAmt : isVoid ? Math.max(0, row.grossSale) : 0;

    // Normalize Bundle ID (-1 and 0 mean non-bundle in PIO exports)
    const rawBundleId = row.bundleId.trim();
    const hasPositiveBundleId = rawBundleId !== '' && rawBundleId !== '-1' && rawBundleId !== '0';
    const cleanBundleName = row.bundleName.trim();
    const effectiveBundleName = cleanBundleName || (hasPositiveBundleId ? `Bundle #${rawBundleId}` : '');

    // --- Data quality checks ---
    if (!row.productId) {
      this.recordIssue('MISSING_PRODUCT_ID', rowNumber, row, 'Product ID is blank', '(empty)', row.grossSale);
    }
    if (!row.productName) {
      this.recordIssue('MISSING_PRODUCT_NAME', rowNumber, row, 'Product name is blank', '(empty)', row.grossSale);
    }
    if (!row.barcode) {
      this.recordIssue('MISSING_BARCODE', rowNumber, row, 'Barcode missing for product line', '(empty)', row.grossSale);
    } else if (/^\d+(\.\d+)?[eE]\+\d+$/.test(row.barcode.trim())) {
      this.recordIssue(
        'SCIENTIFIC_BARCODE',
        rowNumber,
        row,
        'Barcode exported in scientific notation (precision lost)',
        row.barcode,
        row.grossSale,
      );
    } else if (row.barcode.includes(',')) {
      this.recordIssue(
        'MULTI_BARCODE',
        rowNumber,
        row,
        'Multiple barcodes concatenated in one cell',
        row.barcode.slice(0, 60),
        0,
      );
    }
    if (!row.category || !row.subCategory) {
      this.recordIssue(
        'MISSING_CATEGORY',
        rowNumber,
        row,
        !row.category ? 'Category is blank' : 'Sub Category is blank',
        `${row.category || '(none)'} / ${row.subCategory || '(none)'}`,
        row.grossSale,
      );
    }
    if (!row.unit) {
      this.recordIssue('MISSING_UNIT_OR_SIZE', rowNumber, row, 'Unit is missing', '(empty)', row.grossSale);
    }
    if (!isVoid && row.quantity <= 0) {
      this.recordIssue(
        'INVALID_QUANTITY',
        rowNumber,
        row,
        'Non-void line has zero or negative Quantity Ordered',
        String(row.quantity),
        row.grossSale,
      );
    }
    if (
      row.mrp <= 0 ||
      row.grossSale < 0 ||
      (row.mrp > 0 && row.quantity > 0 && row.grossSale > row.mrp * row.quantity * 1.05 + 1)
    ) {
      this.recordIssue(
        'INVALID_PRICE',
        rowNumber,
        row,
        row.mrp <= 0
          ? 'MRP is missing or <= 0'
          : row.grossSale < 0
            ? 'Gross Sale is negative'
            : 'Gross Sale exceeds MRP × Quantity Ordered by >5%',
        `Sale=${row.grossSale.toFixed(2)}, MRP=${row.mrp.toFixed(2)}, Qty=${row.quantity}`,
        row.grossSale,
      );
    }
    if (isVoid) {
      const detail =
        absVoidQty > row.quantity && row.quantity > 0
          ? 'Void Quantity exceeds Quantity Ordered'
          : row.voidDate && absVoidAmt === 0 && absVoidQty === 0
            ? 'Void Date populated with zero Void Amount and Void Quantity'
            : 'Void recorded on order line';
      this.recordIssue(
        'UNUSUAL_VOID',
        rowNumber,
        row,
        detail,
        `VoidAmt=${voidAmt.toFixed(2)}, VoidQty=${absVoidQty || row.voidFlag}`,
        voidAmt,
      );
    }

    if (row.discount < 0 && !isVoid && !isRefVoid) {
      this.recordIssue(
        'NEGATIVE_DISCOUNT',
        rowNumber,
        row,
        'Negative Discount Total Value recorded',
        String(row.discount),
        Math.abs(row.discount),
      );
    }

    if ((hasPositiveBundleId && !cleanBundleName) || (!hasPositiveBundleId && cleanBundleName && rawBundleId !== '')) {
      this.recordIssue(
        'BUNDLE_MISMATCH',
        rowNumber,
        row,
        hasPositiveBundleId
          ? 'Bundle ID > 0 without Bundle Name'
          : 'Bundle Name present while Bundle ID is -1/0',
        `BundleID=${rawBundleId || '(blank)'}, Name=${cleanBundleName || '(blank)'}`,
        row.grossSale,
      );
    }

    const posDiscount = Math.max(0, row.discount);
    const grossBeforeDisc = row.grossSale + posDiscount;
    if (posDiscount > 0 && grossBeforeDisc > 0) {
      const discPct = (posDiscount / grossBeforeDisc) * 100;
      if (discPct >= 15 || posDiscount > row.grossSale) {
        if (this.highDiscountRows.length < 4000) {
          this.highDiscountRows.push({
            discountPct: discPct,
            revenue: row.grossSale,
            sample: {
              issueCode: 'EXCESSIVE_DISCOUNT',
              severity: 'warning',
              fileName: this.fileName,
              rowNumber,
              region,
              storeName,
              storeKey,
              orderDate: date,
              orderId,
              productId,
              productName,
              category: row.category || 'Uncategorized',
              subCategory: row.subCategory || 'Uncategorized',
              detail:
                posDiscount > row.grossSale
                  ? 'Discount amount is higher than the sale amount'
                  : `High discount (${discPct.toFixed(1)}%)${row.discountRemarks ? ` · ${row.discountRemarks}` : ''}`,
              observedValue: `Disc=${posDiscount.toFixed(2)} (${discPct.toFixed(1)}%)`,
            },
          });
        }
      }
    }

    // --- Store aggregate ---
    let st = this.stores.get(storeKey);
    if (!st) {
      st = {
        storeKey,
        storeCode,
        storeName,
        region,
        revenue: 0,
        quantity: 0,
        discount: 0,
        voidAmount: 0,
        voidCount: 0,
        orders: 0,
        lineCount: 0,
      };
      this.stores.set(storeKey, st);
    }
    st.revenue += row.grossSale;
    st.quantity += row.quantity;
    st.discount += posDiscount;
    st.voidAmount += voidAmt;
    if (isVoid) st.voidCount += 1;
    st.lineCount += 1;
    this.totalRevenue += row.grossSale;

    // --- Product metadata ---
    let pm = this.products.get(productId);
    if (!pm) {
      pm = {
        productId,
        name: productName,
        category: row.category || 'Uncategorized',
        subCategory: row.subCategory || 'Uncategorized',
        division: row.division || '',
        brand: row.brand || 'Unbranded',
        unit: row.unit || 'Unit',
        size: row.size || '',
        barcode: row.barcode || '',
        hsn: row.hsn || '',
        mrpSum: 0,
        mrpCount: 0,
        namesSeen: new Set(),
        categoriesSeen: new Set(),
        unitsSeen: new Set(),
        barcodesSeen: new Set(),
        mrpsSeen: new Set(),
        occurrences: 0,
      };
      this.products.set(productId, pm);
    }
    pm.occurrences += 1;
    if (row.mrp > 0) {
      pm.mrpSum += row.mrp;
      pm.mrpCount += 1;
      if (pm.mrpsSeen.size < 10) pm.mrpsSeen.add(Math.round(row.mrp * 100) / 100);
    }
    if (row.productName && pm.namesSeen.size < 6) pm.namesSeen.add(row.productName);
    if (row.category && pm.categoriesSeen.size < 6) pm.categoriesSeen.add(row.category);
    if (row.unit && pm.unitsSeen.size < 6) pm.unitsSeen.add(row.unit);
    if (row.barcode && pm.barcodesSeen.size < 6) pm.barcodesSeen.add(row.barcode);

    // --- Product × Store aggregate ---
    const psKey = `${storeKey}\x1f${productId}`;
    let ps = this.productStoreStats.get(psKey);
    if (!ps) {
      ps = {
        storeKey,
        region,
        productId,
        qty: 0,
        revenue: 0,
        discount: 0,
        discountedLines: 0,
        mrpLineExpected: 0,
        voidQty: 0,
        voidAmt: 0,
        voidLines: 0,
        orderCount: 0,
        lineCount: 0,
        dayMask: 0,
        bucketRev: [0, 0, 0, 0, 0],
      };
      this.productStoreStats.set(psKey, ps);
    }
    ps.qty += row.quantity;
    ps.revenue += row.grossSale;
    ps.discount += posDiscount;
    if (posDiscount > 0) ps.discountedLines += 1;
    if (row.mrp > 0 && row.quantity > 0) ps.mrpLineExpected += row.mrp * row.quantity;
    if (isVoid) {
      ps.voidLines += 1;
      ps.voidQty += absVoidQty > 0 ? absVoidQty : row.quantity;
      ps.voidAmt += voidAmt;
    }
    ps.lineCount += 1;
    if (date.length >= 10) {
      const dom = Number(date.slice(8, 10));
      if (dom >= 1 && dom <= 31) {
        ps.dayMask |= 1 << (dom - 1);
        const bucketIdx = Math.min(4, Math.floor((dom - 1) / 6));
        ps.bucketRev[bucketIdx] += row.grossSale;
      }
    }

    // --- Daily Product × Store aggregate ---
    const psStoreIdx = this.getPsStoreIdx(storeKey, region);
    const psProdIdx = this.getPsProdIdx(productId);
    const psDateIdx = this.getPsDateIdx(date);
    const psdKey = `${psStoreIdx}|${psProdIdx}|${psDateIdx}`;
    let psd = this.psDaily.get(psdKey);
    if (!psd) {
      psd = {
        storeIdx: psStoreIdx,
        prodIdx: psProdIdx,
        dateIdx: psDateIdx,
        qty: 0,
        revenue: 0,
        discount: 0,
        voidAmt: 0,
        orders: 0,
        voidLines: 0,
        lines: 0,
      };
      this.psDaily.set(psdKey, psd);
    }
    psd.qty += row.quantity;
    psd.revenue += row.grossSale;
    psd.discount += posDiscount;
    if (isVoid) {
      psd.voidLines += 1;
      psd.voidAmt += voidAmt;
    }
    psd.lines += 1;

    // --- Date & Timing ---
    let weekdayIndex: number | null = null;
    if (date) {
      if (!this.minDate || date < this.minDate) this.minDate = date;
      if (!this.maxDate || date > this.maxDate) this.maxDate = date;
      weekdayIndex = getWeekdayInfo(date).index;

      const dsKey = `${storeKey}\x1f${date}`;
      let ds = this.dailyStoreStats.get(dsKey);
      if (!ds) {
        ds = {
          storeKey,
          region,
          date,
          revenue: 0,
          qty: 0,
          orders: 0,
          discount: 0,
          voidAmount: 0,
          voidCount: 0,
          lineCount: 0,
        };
        this.dailyStoreStats.set(dsKey, ds);
      }
      ds.revenue += row.grossSale;
      ds.qty += row.quantity;
      ds.discount += posDiscount;
      ds.voidAmount += voidAmt;
      if (isVoid) ds.voidCount += 1;
      ds.lineCount += 1;

      // Nested O(1) productDailyStats: productId -> (region\x1fdate -> stats)
      let prodDateMap = this.productDailyStats.get(productId);
      if (!prodDateMap) {
        prodDateMap = new Map();
        this.productDailyStats.set(productId, prodDateMap);
      }
      const rdKey = `${region}\x1f${date}`;
      let pd = prodDateMap.get(rdKey);
      if (!pd) {
        pd = { revenue: 0, qty: 0, orders: 0 };
        prodDateMap.set(rdKey, pd);
      }
      pd.revenue += row.grossSale;
      pd.qty += row.quantity;

      if (row.orderHour !== null) {
        const tmKey = `${storeKey}\x1f${date}\x1f${row.orderHour}`;
        let tm = this.timingStats.get(tmKey);
        if (!tm) {
          tm = {
            storeKey,
            region,
            date,
            weekdayIndex,
            hour: row.orderHour,
            revenue: 0,
            qty: 0,
            orders: 0,
          };
          this.timingStats.set(tmKey, tm);
        }
        tm.revenue += row.grossSale;
        tm.qty += row.quantity;
      }
    }

    // --- Discount Names / Types ---
    if (posDiscount > 0 || row.discountType) {
      const dType = row.discountType || 'Standard Discount';
      const dtKey = `${storeKey}\x1f${dType}`;
      let dt = this.discountTypeStats.get(dtKey);
      if (!dt) {
        dt = { storeKey, region, type: dType, lines: 0, discountAmt: 0, grossSales: 0 };
        this.discountTypeStats.set(dtKey, dt);
      }
      dt.lines += 1;
      dt.discountAmt += posDiscount;
      dt.grossSales += row.grossSale;
    }

    // --- Payment Mode ---
    if (row.paymentMode) {
      const pmKey = `${storeKey}\x1f${row.paymentMode}`;
      let pay = this.paymentModeStats.get(pmKey);
      if (!pay) {
        pay = { storeKey, region, mode: row.paymentMode, lines: 0, revenue: 0 };
        this.paymentModeStats.set(pmKey, pay);
      }
      pay.lines += 1;
      pay.revenue += row.grossSale;
    }

    // --- Bundle tracking ---
    if (effectiveBundleName) {
      const bKey = `${storeKey}\x1f${date}\x1f${effectiveBundleName}`;
      let b = this.bundleStats.get(bKey);
      if (!b) {
        b = {
          storeKey,
          region,
          date,
          bundleName: effectiveBundleName,
          lines: 0,
          orders: 0,
          qty: 0,
          revenue: 0,
          discount: 0,
          components: new Map(),
        };
        this.bundleStats.set(bKey, b);
      }
      b.lines += 1;
      b.qty += row.quantity;
      b.revenue += row.grossSale;
      b.discount += posDiscount;
      const comp = b.components.get(productId);
      if (comp) {
        comp.count += 1;
        comp.revenue += row.grossSale;
      } else {
        b.components.set(productId, { name: productName, count: 1, revenue: row.grossSale });
      }
    }

    // --- Order grouping ---
    const fullOrderKey = `${storeKey}\x1f${orderId}`;
    let ord = this.orderTracker.get(fullOrderKey);
    if (!ord) {
      ord = {
        storeKey,
        region,
        date,
        weekdayIndex,
        hour: row.orderHour,
        revenue: 0,
        products: new Set(),
        bundles: new Set(),
      };
      this.orderTracker.set(fullOrderKey, ord);
    }
    ord.revenue += row.grossSale;
    ord.products.add(productId);
    if (effectiveBundleName) ord.bundles.add(effectiveBundleName);
  }

  finalize(meta: {
    fileId: string;
    fileSizeBytes: number;
    sha256: string;
    isDuplicate: boolean;
    duplicateReason: string | null;
    schemaValidation: UploadedFileSummary['schemaValidation'];
    normalizedHeaders: string[];
    isSample?: boolean;
  }): DatasetSlice {
    const basketProductDict: string[] = [];
    const prodToIdx = new Map<string, number>();
    const basketStoreDict: Array<{ storeKey: string; region: string }> = [];
    const storeToIdx = new Map<string, number>();
    const basketDateDict: string[] = [];
    const dateToIdx = new Map<string, number>();
    const basketOrders: CompactBasketOrder[] = [];

    for (const ord of this.orderTracker.values()) {
      const st = this.stores.get(ord.storeKey);
      if (st) st.orders += 1;

      if (ord.date) {
        const ds = this.dailyStoreStats.get(`${ord.storeKey}\x1f${ord.date}`);
        if (ds) ds.orders += 1;
      }
      if (ord.date && ord.hour !== null) {
        const tm = this.timingStats.get(`${ord.storeKey}\x1f${ord.date}\x1f${ord.hour}`);
        if (tm) tm.orders += 1;
      }
      for (const bName of ord.bundles) {
        const b = this.bundleStats.get(`${ord.storeKey}\x1f${ord.date}\x1f${bName}`);
        if (b) b.orders += 1;
      }

      let storeIdx = storeToIdx.get(ord.storeKey);
      if (storeIdx === undefined) {
        storeIdx = basketStoreDict.length;
        basketStoreDict.push({ storeKey: ord.storeKey, region: ord.region });
        storeToIdx.set(ord.storeKey, storeIdx);
      }

      let bDateIdx = -1;
      if (ord.date) {
        const existingDateIdx = dateToIdx.get(ord.date);
        if (existingDateIdx === undefined) {
          bDateIdx = basketDateDict.length;
          basketDateDict.push(ord.date);
          dateToIdx.set(ord.date, bDateIdx);
        } else {
          bDateIdx = existingDateIdx;
        }
      }

      const ordPsStoreIdx = this.psStoreToIdx.get(ord.storeKey);
      const ordPsDateIdx = ord.date ? (this.psDateToIdx.get(ord.date) ?? -1) : -1;

      const itemIndices = new Uint32Array(ord.products.size);
      let pos = 0;
      for (const pid of ord.products) {
        const ps = this.productStoreStats.get(`${ord.storeKey}\x1f${pid}`);
        if (ps) ps.orderCount += 1;

        if (ordPsStoreIdx !== undefined) {
          const ordPsProdIdx = this.psProdToIdx.get(pid);
          if (ordPsProdIdx !== undefined) {
            const psd = this.psDaily.get(`${ordPsStoreIdx}|${ordPsProdIdx}|${ordPsDateIdx}`);
            if (psd) psd.orders += 1;
          }
        }

        if (ord.date) {
          const pd = this.productDailyStats.get(pid)?.get(`${ord.region}\x1f${ord.date}`);
          if (pd) pd.orders += 1;
        }

        let idx = prodToIdx.get(pid);
        if (idx === undefined) {
          idx = basketProductDict.length;
          basketProductDict.push(pid);
          prodToIdx.set(pid, idx);
        }
        itemIndices[pos++] = idx;
      }

      basketOrders.push({
        storeIdx,
        dateIdx: bDateIdx,
        revenue: ord.revenue,
        itemIndices,
      });
    }

    const psLen = this.psDaily.size;
    const dailyPS: DailyPSIndex = {
      length: psLen,
      storeDict: this.psStoreDict,
      regionDict: this.psRegionDict,
      productDict: this.psProductDict,
      dateDict: this.psDateDict,
      storeIdx: new Uint32Array(psLen),
      prodIdx: new Uint32Array(psLen),
      dateIdx: new Int32Array(psLen),
      qty: new Float64Array(psLen),
      revenue: new Float64Array(psLen),
      discount: new Float64Array(psLen),
      voidAmt: new Float64Array(psLen),
      orders: new Uint32Array(psLen),
      voidLines: new Uint32Array(psLen),
      lines: new Uint32Array(psLen),
    };
    let psWritePos = 0;
    for (const row of this.psDaily.values()) {
      dailyPS.storeIdx[psWritePos] = row.storeIdx;
      dailyPS.prodIdx[psWritePos] = row.prodIdx;
      dailyPS.dateIdx[psWritePos] = row.dateIdx;
      dailyPS.qty[psWritePos] = row.qty;
      dailyPS.revenue[psWritePos] = row.revenue;
      dailyPS.discount[psWritePos] = row.discount;
      dailyPS.voidAmt[psWritePos] = row.voidAmt;
      dailyPS.orders[psWritePos] = row.orders;
      dailyPS.voidLines[psWritePos] = row.voidLines;
      dailyPS.lines[psWritePos] = row.lines;
      psWritePos += 1;
    }
    this.psDaily.clear();

    const regions = Array.from(new Set(Array.from(this.stores.values()).map((s) => s.region))).sort();

    const summary: UploadedFileSummary = {
      fileId: meta.fileId,
      fileName: this.fileName,
      fileSizeBytes: meta.fileSizeBytes,
      sha256: meta.sha256,
      uploadedAt: new Date().toISOString(),
      rowCount: this.rowCount,
      orderCount: this.orderTracker.size,
      storeCount: this.stores.size,
      productCount: this.products.size,
      regions,
      dateRange: this.minDate ? { min: this.minDate, max: this.maxDate } : null,
      totalRevenue: this.totalRevenue,
      isDuplicate: meta.isDuplicate,
      duplicateReason: meta.duplicateReason,
      schemaValidation: meta.schemaValidation,
      isSample: meta.isSample,
    };

    this.orderTracker.clear();

    return {
      summary,
      normalizedHeaders: meta.normalizedHeaders,
      stores: this.stores,
      products: this.products,
      productStoreStats: this.productStoreStats,
      dailyPS,
      dailyStoreStats: this.dailyStoreStats,
      productDailyStats: this.productDailyStats,
      timingStats: this.timingStats,
      discountTypeStats: this.discountTypeStats,
      paymentModeStats: this.paymentModeStats,
      bundleStats: this.bundleStats,
      basketProductDict,
      basketStoreDict,
      basketDateDict,
      basketOrders,
      dataIssues: {
        totalRows: this.rowCount,
        counts: this.issueCounts,
        countsByDate: this.issueCountsByDate,
        samples: this.issueSamples,
        highDiscountRows: this.highDiscountRows,
      },
    };
  }
}

function cellToString(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    if ('text' in (v as Record<string, unknown>)) {
      return String((v as Record<string, unknown>).text ?? '').trim();
    }
    if ('result' in (v as Record<string, unknown>)) {
      return String((v as Record<string, unknown>).result ?? '').trim();
    }
  }
  return String(v).trim();
}

function cellRaw(v: unknown): unknown {
  if (v && typeof v === 'object' && 'result' in (v as Record<string, unknown>)) {
    return (v as Record<string, unknown>).result;
  }
  return v;
}

// Hoist all 34 column indices once per file for tight inner-loop streaming throughput
function createRowExtractor(
  headerIndex: Partial<Record<CanonicalField, number>>,
  fallbackRegion: string,
): (values: unknown[]) => RawPioRow {
  const iStoreCode = headerIndex.storeCode ?? -1;
  const iStoreName = headerIndex.storeName ?? -1;
  const iRegion = headerIndex.region ?? -1;
  const iOrderId = headerIndex.orderId ?? -1;
  const iInvoice = headerIndex.invoiceNumber ?? -1;
  const iProductId = headerIndex.productId ?? -1;
  const iOrderDate = headerIndex.orderDate ?? -1;
  const iOrderTime = headerIndex.orderTime ?? -1;
  const iProductName = headerIndex.productName ?? -1;
  const iSize = headerIndex.size ?? -1;
  const iCategory = headerIndex.category ?? -1;
  const iBrand = headerIndex.brand ?? -1;
  const iSubCategory = headerIndex.subCategory ?? -1;
  const iDivision = headerIndex.division ?? -1;
  const iBarcode = headerIndex.barcode ?? -1;
  const iHsn = headerIndex.hsn ?? -1;
  const iQty = headerIndex.quantity ?? -1;
  const iUnit = headerIndex.unit ?? -1;
  const iGrossSale = headerIndex.grossSale ?? -1;
  const iMrp = headerIndex.mrp ?? -1;
  const iVoidFlag = headerIndex.voidFlag ?? -1;
  const iVoidQty = headerIndex.voidQty ?? -1;
  const iVoidAmt = headerIndex.voidAmount ?? -1;
  const iVoidDate = headerIndex.voidDate ?? -1;
  const iDiscount = headerIndex.discount ?? -1;
  const iDiscountType = headerIndex.discountType ?? -1;
  const iDiscountRemarks = headerIndex.discountRemarks ?? -1;
  const iPayment = headerIndex.paymentMode ?? -1;
  const iBundleId = headerIndex.bundleId ?? -1;
  const iBundleName = headerIndex.bundleName ?? -1;

  return (values: unknown[]): RawPioRow => {
    const orderId =
      (iOrderId >= 0 ? cellToString(values[iOrderId]) : '') ||
      (iInvoice >= 0 ? cellToString(values[iInvoice]) : '');
    const region = (iRegion >= 0 ? cellToString(values[iRegion]) : '') || fallbackRegion;

    return {
      storeCode: iStoreCode >= 0 ? cellToString(values[iStoreCode]) : '',
      storeName: iStoreName >= 0 ? cellToString(values[iStoreName]) : '',
      region,
      orderId,
      productId: iProductId >= 0 ? cellToString(values[iProductId]) : '',
      orderDate: iOrderDate >= 0 ? parseOrderDate(cellRaw(values[iOrderDate])) : '',
      orderHour: iOrderTime >= 0 ? parseOrderHour(cellRaw(values[iOrderTime])) : null,
      productName: iProductName >= 0 ? cellToString(values[iProductName]) : '',
      size: iSize >= 0 ? cellToString(values[iSize]) : '',
      category: iCategory >= 0 ? cellToString(values[iCategory]) : '',
      brand: iBrand >= 0 ? cellToString(values[iBrand]) : '',
      subCategory: iSubCategory >= 0 ? cellToString(values[iSubCategory]) : '',
      division: iDivision >= 0 ? cellToString(values[iDivision]) : '',
      barcode: iBarcode >= 0 ? cellToString(values[iBarcode]) : '',
      hsn: iHsn >= 0 ? cellToString(values[iHsn]) : '',
      quantity: iQty >= 0 ? parseNumber(cellRaw(values[iQty])) : 0,
      unit: iUnit >= 0 ? cellToString(values[iUnit]) : '',
      grossSale: iGrossSale >= 0 ? parseNumber(cellRaw(values[iGrossSale])) : 0,
      mrp: iMrp >= 0 ? parseNumber(cellRaw(values[iMrp])) : 0,
      voidFlag: iVoidFlag >= 0 ? parseNumber(cellRaw(values[iVoidFlag])) : 0,
      voidQty: iVoidQty >= 0 ? parseNumber(cellRaw(values[iVoidQty])) : 0,
      voidAmount: iVoidAmt >= 0 ? parseNumber(cellRaw(values[iVoidAmt])) : 0,
      voidDate: iVoidDate >= 0 ? cellToString(values[iVoidDate]) : '',
      discount: iDiscount >= 0 ? parseNumber(cellRaw(values[iDiscount])) : 0,
      discountType: iDiscountType >= 0 ? cellToString(values[iDiscountType]) : '',
      discountRemarks: iDiscountRemarks >= 0 ? cellToString(values[iDiscountRemarks]) : '',
      paymentMode: iPayment >= 0 ? cellToString(values[iPayment]) : '',
      bundleId: iBundleId >= 0 ? cellToString(values[iBundleId]) : '',
      bundleName: iBundleName >= 0 ? cellToString(values[iBundleName]) : '',
    };
  };
}

function inferRegionFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes('bangalore') || lower.includes('bengaluru') || lower.includes('blr')) {
    return 'Bangalore';
  }
  if (lower.includes('chennai') || lower.includes('coimbatore')) {
    return 'Chennai / Coimbatore';
  }
  if (lower.includes('hyderabad') || lower.includes('hyd')) {
    return 'Hyderabad';
  }
  if (lower.includes('lucknow')) return 'Lucknow';
  if (lower.includes('delhi') || lower.includes('ncr')) return 'Delhi NCR';
  if (lower.includes('north')) return 'North';
  return 'General Region';
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

class JobManager {
  private jobs = new Map<string, IngestJob>();
  private queue: Array<{
    job: IngestJob;
    filePath: string;
    originalName: string;
    fileSizeBytes: number;
    preserveSourceFile: boolean;
  }> = [];
  private active = false;

  createJob(fileName: string, fileSizeBytes: number): IngestJob {
    const job: IngestJob = {
      jobId: crypto.randomUUID(),
      fileName,
      fileSizeBytes,
      status: 'queued',
      progressPct: 0,
      rowsProcessed: 0,
      message: 'Queued for background processing',
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.jobId, job);
    return job;
  }

  getJob(jobId: string): IngestJob | undefined {
    return this.jobs.get(jobId);
  }

  getAllJobs(): IngestJob[] {
    return Array.from(this.jobs.values()).slice(-20).reverse();
  }

  enqueueFileJob(tempFilePath: string, originalName: string, fileSizeBytes: number): IngestJob {
    const job = this.createJob(originalName, fileSizeBytes);
    this.queue.push({
      job,
      filePath: tempFilePath,
      originalName,
      fileSizeBytes,
      preserveSourceFile: false,
    });
    this.drain();
    return job;
  }

  enqueueLocalFileJob(
    localFilePath: string,
    originalName: string,
    fileSizeBytes: number,
  ): IngestJob {
    const job = this.createJob(originalName, fileSizeBytes);
    this.queue.push({
      job,
      filePath: localFilePath,
      originalName,
      fileSizeBytes,
      preserveSourceFile: true,
    });
    this.drain();
    return job;
  }

  private drain(): void {
    if (this.active) return;
    const next = this.queue.shift();
    if (!next) return;
    this.active = true;
    setImmediate(() => {
      void this.processUploadedFile(
        next.job,
        next.filePath,
        next.originalName,
        next.fileSizeBytes,
        next.preserveSourceFile,
      ).finally(() => {
        this.active = false;
        this.drain();
      });
    });
  }

  private async processUploadedFile(
    job: IngestJob,
    sourceFilePath: string,
    originalName: string,
    fileSizeBytes: number,
    preserveSourceFile: boolean,
  ) {
    const resolvedPath = path.resolve(sourceFilePath);
    const salesInboxDir = persistenceDb.getSalesInboxDir();
    const inTempUploads = resolvedPath.startsWith(UPLOAD_DIR + path.sep);
    const inSalesInbox = preserveSourceFile && resolvedPath.startsWith(salesInboxDir + path.sep);

    if (!inTempUploads && !inSalesInbox) {
      job.status = 'failed';
      job.error = 'Invalid file path.';
      job.message = 'Rejected unsafe upload path';
      return;
    }

    try {
      job.status = 'validating';
      job.progressPct = 5;
      job.message = 'Computing file signature and checking duplicates...';

      const sha256 = await computeFileSha256(resolvedPath);
      const dupCheck = analyticsStore.findDuplicate(sha256, originalName);
      const ext = path.extname(originalName).toLowerCase();
      const fallbackRegion = inferRegionFromFileName(originalName);
      const baselineHeaders = analyticsStore.getBaselineHeaders();

      const builder = new SliceBuilder(originalName);
      let extract: ((values: unknown[]) => RawPioRow) | null = null;
      let normalizedHeaders: string[] = [];
      let schemaValidation: UploadedFileSummary['schemaValidation'] | null = null;

      job.status = 'parsing';
      job.progressPct = 10;
      job.message = `Streaming ${ext === '.xlsx' ? 'Excel workbook' : 'CSV'} rows...`;

      if (ext === '.xlsx') {
        const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader(resolvedPath, {
          sharedStrings: 'cache',
          hyperlinks: 'ignore',
          styles: 'ignore',
          worksheets: 'emit',
        });

        let rowNum = 0;
        let processedSheet = false;

        for await (const worksheetReader of workbookReader) {
          if (processedSheet) break;
          processedSheet = true;

          for await (const row of worksheetReader) {
            rowNum += 1;
            const rawValues = Array.isArray(row.values) ? row.values.slice(1) : [];

            if (rowNum === 1) {
              const matched = matchHeaders(
                rawValues.map((v) => String(v ?? '')),
                baselineHeaders,
              );
              normalizedHeaders = matched.normalizedHeaders;
              schemaValidation = matched.validation;

              if (schemaValidation.missingRequired.length > 0) {
                throw new Error(
                  `Missing required PIO columns: ${schemaValidation.missingRequired.join(', ')}`,
                );
              }
              extract = createRowExtractor(matched.headerIndex, fallbackRegion);
              continue;
            }

            if (!extract || rawValues.every((v) => v == null || String(v).trim() === '')) continue;
            builder.addRow(extract(rawValues), rowNum);
            job.rowsProcessed = rowNum - 1;

            if (rowNum % 5000 === 0) {
              job.progressPct = Math.min(88, 12 + Math.round((rowNum / 150000) * 76));
              job.message = `Processed ${job.rowsProcessed.toLocaleString()} Excel rows...`;
              await yieldEventLoop();
            }
          }
        }
      } else {
        let bytesRead = 0;
        let rowNum = 0;

        const fileStream = fs.createReadStream(resolvedPath, { highWaterMark: 256 * 1024 });
        fileStream.on('data', (chunk: Buffer | string) => {
          bytesRead += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
        });

        const parser = fileStream.pipe(
          parse({
            relax_column_count: true,
            relax_quotes: true,
            skip_empty_lines: true,
            bom: true,
          }),
        );

        for await (const record of parser) {
          rowNum += 1;
          const rawValues = Array.isArray(record) ? record : [];

          if (rowNum === 1) {
            const matched = matchHeaders(
              rawValues.map((v) => String(v ?? '')),
              baselineHeaders,
            );
            normalizedHeaders = matched.normalizedHeaders;
            schemaValidation = matched.validation;

            if (schemaValidation.missingRequired.length > 0) {
              throw new Error(
                `Missing required PIO columns: ${schemaValidation.missingRequired.join(', ')}`,
              );
            }
            extract = createRowExtractor(matched.headerIndex, fallbackRegion);
            continue;
          }

          if (!extract) continue;
          builder.addRow(extract(rawValues), rowNum);
          job.rowsProcessed = rowNum - 1;

          if (rowNum % 5000 === 0) {
            const pct =
              fileSizeBytes > 0
                ? Math.min(88, 10 + Math.round((bytesRead / fileSizeBytes) * 78))
                : 50;
            job.progressPct = pct;
            job.message = `Processed ${job.rowsProcessed.toLocaleString()} CSV rows...`;
            await yieldEventLoop();
          }
        }
      }

      if (!schemaValidation) {
        throw new Error('Uploaded file appears to be empty or has no header row.');
      }

      job.status = 'aggregating';
      job.progressPct = 92;
      job.message = 'Grouping orders for basket analysis and finalizing indexes...';
      await yieldEventLoop();

      const slice = builder.finalize({
        fileId: crypto.randomUUID(),
        fileSizeBytes,
        sha256,
        isDuplicate: dupCheck.isDuplicate,
        duplicateReason: dupCheck.reason,
        schemaValidation,
        normalizedHeaders,
      });

      analyticsStore.addSlice(slice);

      job.status = 'completed';
      job.progressPct = 100;
      job.fileSummary = slice.summary;
      job.completedAt = new Date().toISOString();
      job.message = dupCheck.isDuplicate
        ? `Loaded ${slice.summary.rowCount.toLocaleString()} rows (duplicate upload flagged)`
        : `Successfully indexed ${slice.summary.rowCount.toLocaleString()} rows across ${slice.summary.storeCount} stores`;
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Failed to parse uploaded dataset.';
      job.message = job.error;
      job.completedAt = new Date().toISOString();
    } finally {
      if (!preserveSourceFile) {
        try {
          await fs.promises.unlink(resolvedPath);
        } catch {
          // Ignore cleanup errors if already unlinked
        }
      }
    }
  }
}

export const jobManager = new JobManager();
