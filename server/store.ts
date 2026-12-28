import type {
  ConcentrationResponse,
  ContributionResponse,
  CoverDaysProductItem,
  CoverDaysRequirementResponse,
  DataChecksResponse,
  DataIssueCategorySummary,
  DataIssueSample,
  DataIssueSeverity,
  ForecastConfidenceLabel,
  ForecastTrendLabel,
  OverallReviewCategoryItem,
  OverallReviewDivisionSummary,
  OverallReviewMonthlyPoint,
  OverallReviewProductItem,
  OverallReviewResponse,
  OverallReviewStoreItem,
  PredictionResponse,
  ProductComparisonResponse,
  ProductDetailResponse,
  ProductListItem,
  ProductRegionAllocationItem,
  ProductSalesResponse,
  ProductStoreAllocationItem,
  ProductStoreForecastItem,
  RecommendationResponse,
  StoreDivision,
  StoreLifecycleStatus,
  StoreOption,
  StoreRecommendationItem,
  TimingAnalysisResponse,
  TopOfStoreResponse,
  UploadedFileSummary,
  WorkspaceOverview,
} from '../src/types/pio.ts';
import { getWeekdayInfo, isClosedStoreName } from './schema.ts';
import { persistenceDb } from './persistenceDb.ts';
import {
  isDefaultIgnoredCategory,
  matchesMultiValue,
  multiCacheKey,
  shouldIncludeCategory,
  toMultiList,
} from '../src/lib/filters.ts';

export interface StoreMeta {
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
  revenue: number;
  quantity: number;
  discount: number;
  voidAmount: number;
  voidCount: number;
  orders: number;
  lineCount: number;
}

export interface ProductMeta {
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
  namesSeen: Set<string>;
  categoriesSeen: Set<string>;
  unitsSeen: Set<string>;
  barcodesSeen: Set<string>;
  mrpsSeen: Set<number>;
  occurrences: number;
}

export interface ProductStoreAgg {
  storeKey: string;
  region: string;
  productId: string;
  qty: number;
  revenue: number;
  discount: number;
  discountedLines: number;
  mrpLineExpected: number;
  voidQty: number;
  voidAmt: number;
  voidLines: number;
  orderCount: number;
  lineCount: number;
  dayMask: number;
  bucketRev: [number, number, number, number, number];
}

export interface DailyAgg {
  storeKey: string;
  region: string;
  date: string;
  revenue: number;
  qty: number;
  orders: number;
  discount: number;
  voidAmount: number;
  voidCount: number;
  lineCount: number;
}

export interface TimingAgg {
  storeKey: string;
  region: string;
  date: string;
  weekdayIndex: number;
  hour: number;
  revenue: number;
  qty: number;
  orders: number;
}

export interface DiscountTypeAgg {
  storeKey: string;
  region: string;
  type: string;
  lines: number;
  discountAmt: number;
  grossSales: number;
}

export interface PaymentModeAgg {
  storeKey: string;
  region: string;
  mode: string;
  lines: number;
  revenue: number;
}

export interface BundleAgg {
  storeKey: string;
  region: string;
  date: string;
  bundleName: string;
  lines: number;
  orders: number;
  qty: number;
  revenue: number;
  discount: number;
  components: Map<string, { name: string; count: number; revenue: number }>;
}

export interface CompactBasketOrder {
  storeIdx: number;
  dateIdx: number;
  revenue: number;
  itemIndices: Uint32Array;
}

export interface DailyPSIndex {
  length: number;
  storeDict: string[];
  regionDict: string[];
  productDict: string[];
  dateDict: string[];
  storeIdx: Uint32Array;
  prodIdx: Uint32Array;
  dateIdx: Int32Array;
  qty: Float64Array;
  revenue: Float64Array;
  discount: Float64Array;
  voidAmt: Float64Array;
  orders: Uint32Array;
  voidLines: Uint32Array;
  lines: Uint32Array;
}

export interface IssueBucket {
  count: number;
  affectedRevenue: number;
}

export interface DatasetSlice {
  summary: UploadedFileSummary;
  normalizedHeaders: string[];
  stores: Map<string, StoreMeta>;
  products: Map<string, ProductMeta>;
  productStoreStats: Map<string, ProductStoreAgg>;
  dailyPS: DailyPSIndex;
  dailyStoreStats: Map<string, DailyAgg>;
  productDailyStats: Map<string, Map<string, { revenue: number; qty: number; orders: number }>>; // productId -> (region\x1fdate -> stats)
  timingStats: Map<string, TimingAgg>;
  discountTypeStats: Map<string, DiscountTypeAgg>;
  paymentModeStats: Map<string, PaymentModeAgg>;
  bundleStats: Map<string, BundleAgg>;
  basketProductDict: string[];
  basketStoreDict: Array<{ storeKey: string; region: string }>;
  basketDateDict: string[];
  basketOrders: CompactBasketOrder[];
  dataIssues: {
    totalRows: number;
    counts: Map<string, IssueBucket>;
    countsByDate: Map<string, Map<string, IssueBucket>>;
    samples: DataIssueSample[];
    highDiscountRows: Array<{
      discountPct: number;
      revenue: number;
      sample: DataIssueSample;
    }>;
  };
}

export const ISSUE_CATALOG: Record<
  string,
  { label: string; description: string; severity: DataIssueSeverity }
> = {
  MISSING_PRODUCT_ID: {
    label: 'Missing Product Code',
    description: 'Rows where the product ID is blank.',
    severity: 'critical',
  },
  MISSING_PRODUCT_NAME: {
    label: 'Missing Product Name',
    description: 'Rows where the product name is missing.',
    severity: 'critical',
  },
  MISSING_BARCODE: {
    label: 'Missing Barcode',
    description: 'Items that have no barcode saved.',
    severity: 'warning',
  },
  SCIENTIFIC_BARCODE: {
    label: 'Broken Excel Barcode',
    description: 'Barcodes turned into scientific numbers by Excel (like 8.30611E+12).',
    severity: 'warning',
  },
  MULTI_BARCODE: {
    label: 'Multiple Barcodes Together',
    description: 'Cells with more than one barcode separated by commas.',
    severity: 'info',
  },
  MISSING_CATEGORY: {
    label: 'Missing Category or Sub-Category',
    description: 'Items that do not have a category or sub-category.',
    severity: 'warning',
  },
  MISSING_UNIT_OR_SIZE: {
    label: 'Missing Unit (Kg / Piece)',
    description: 'Rows missing whether the item is sold by Kg, Piece, Gram, etc.',
    severity: 'warning',
  },
  INVALID_QUANTITY: {
    label: 'Zero or Negative Quantity',
    description: 'Sales lines with 0 or minus quantity that are not marked as cancelled.',
    severity: 'critical',
  },
  INVALID_PRICE: {
    label: 'Wrong Price or MRP',
    description: 'Rows with missing MRP, minus sale amount, or sale higher than MRP.',
    severity: 'critical',
  },
  UNUSUAL_VOID: {
    label: 'Cancelled / Returned Line',
    description: 'Bill lines marked as cancelled or returned.',
    severity: 'info',
  },
  EXCESSIVE_DISCOUNT: {
    label: 'Very High Discount',
    description: 'Bill lines with discount above your set limit or higher than the sale.',
    severity: 'warning',
  },
  NEGATIVE_DISCOUNT: {
    label: 'Minus Discount Value',
    description: 'Non-void bill lines where the discount amount is negative (excludes REF void bills).',
    severity: 'critical',
  },
  BUNDLE_MISMATCH: {
    label: 'Incomplete Combo / Pack Info',
    description: 'Rows with a pack ID but no pack name, or a pack name without an ID.',
    severity: 'info',
  },
  INCONSISTENT_METADATA: {
    label: 'Conflicting Product Info',
    description: 'Same product ID listed with different names, categories, units, or prices.',
    severity: 'warning',
  },
};

export interface ScopeFilter {
  region?: string | string[];
  store?: string | string[];
  category?: string | string[];
  subCategory?: string | string[];
  division?: string | string[];
  includeIgnored?: boolean;
  startDate?: string;
  endDate?: string;
}

interface NormalizedScopeFilter {
  region?: string;
  store?: string;
  regions: string[];
  stores: string[];
  categories: string[];
  subCategories: string[];
  divisions: string[];
  includeIgnored: boolean;
  startDate?: string;
  endDate?: string;
  hasDateFilter: boolean;
  hasCategoryFilter: boolean;
}

function cleanIsoDate(d?: string): string | undefined {
  if (!d) return undefined;
  const t = d.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : undefined;
}

function resolveDivision(meta?: { division?: string; brand?: string }): string {
  const raw = (meta?.division || '').trim();
  if (raw) return raw;
  const br = (meta?.brand || '').trim();
  if (br && br !== 'Unbranded') return br;
  return 'General';
}

function normalizeScopeFilter(filter: ScopeFilter): NormalizedScopeFilter {
  const regions = toMultiList(filter.region);
  const stores = toMultiList(filter.store);
  const categories = toMultiList(filter.category);
  const subCategories = toMultiList(filter.subCategory);
  const divisions = toMultiList(filter.division);
  const includeIgnored = Boolean(filter.includeIgnored);
  let startDate = cleanIsoDate(filter.startDate);
  let endDate = cleanIsoDate(filter.endDate);
  if (startDate && endDate && startDate > endDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }
  return {
    region: regions.length === 1 ? regions[0] : undefined,
    store: stores.length === 1 ? stores[0] : undefined,
    regions,
    stores,
    categories,
    subCategories,
    divisions,
    includeIgnored,
    startDate,
    endDate,
    hasDateFilter: Boolean(startDate || endDate),
    hasCategoryFilter: categories.length > 0 || subCategories.length > 0 || divisions.length > 0,
  };
}

function matchesDate(date: string, startDate?: string, endDate?: string): boolean {
  if (!startDate && !endDate) return true;
  if (!date) return false;
  if (startDate && date < startDate) return false;
  if (endDate && date > endDate) return false;
  return true;
}

function matchesScope(region: string, storeKey: string, filter: ScopeFilter | NormalizedScopeFilter): boolean {
  if ('regions' in filter) {
    if (filter.regions.length > 0 && !filter.regions.includes(region)) return false;
    if (filter.stores.length > 0 && !filter.stores.includes(storeKey)) return false;
    return true;
  }
  const regs = toMultiList(filter.region);
  if (regs.length > 0 && !regs.includes(region)) return false;
  const sts = toMultiList(filter.store);
  if (sts.length > 0 && !sts.includes(storeKey)) return false;
  return true;
}

function matchesProductMeta(
  meta: { category?: string; subCategory?: string; division?: string; brand?: string } | undefined,
  norm: NormalizedScopeFilter,
): boolean {
  const cat = meta?.category || 'Uncategorized';
  const sub = meta?.subCategory || 'Uncategorized';
  const div = resolveDivision(meta);
  if (!shouldIncludeCategory(cat, norm.categories, norm.includeIgnored)) return false;
  if (!matchesMultiValue(sub, norm.subCategories)) return false;
  if (!matchesMultiValue(div, norm.divisions)) return false;
  return true;
}

function isoToEpochDay(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  if (!y || !m || !d) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function popcount32(n: number): number {
  let x = n >>> 0;
  let c = 0;
  while (x) {
    x &= x - 1;
    c += 1;
  }
  return c;
}

function countMaskBits(words: number[]): number {
  let total = 0;
  for (let i = 0; i < words.length; i++) {
    if (words[i]) total += popcount32(words[i]);
  }
  return total;
}

function markDateBit(words: number[], bitIdx: number): void {
  const w = bitIdx >>> 5;
  while (words.length <= w) words.push(0);
  words[w] |= 1 << (bitIdx & 31);
}

function buildDpsMasks(
  dps: DailyPSIndex,
  norm: NormalizedScopeFilter,
): { dateAllowed: Uint8Array; storeAllowed: Uint8Array } {
  const dateAllowed = new Uint8Array(dps.dateDict.length);
  for (let i = 0; i < dps.dateDict.length; i++) {
    dateAllowed[i] = matchesDate(dps.dateDict[i], norm.startDate, norm.endDate) ? 1 : 0;
  }
  const storeAllowed = new Uint8Array(dps.storeDict.length);
  for (let i = 0; i < dps.storeDict.length; i++) {
    storeAllowed[i] = matchesScope(dps.regionDict[i], dps.storeDict[i], norm) ? 1 : 0;
  }
  return { dateAllowed, storeAllowed };
}

type MergedProductsResult = {
  items: ProductListItem[];
  totalRevenue: number;
  totalQuantity: number;
  totalOrders: number;
  activeStores: number;
};

class AnalyticsStore {
  private slices = new Map<string, DatasetSlice>();
  private dataVersion = 0;
  private mergedProductsCache = new Map<string, MergedProductsResult>();
  private demandIndexCache = new Map<
    string,
    ReturnType<AnalyticsStore['computeStoreProductDemandIndex']>
  >();

  getDataVersion(): number {
    return this.dataVersion;
  }

  getBaselineHeaders(): string[] | null {
    const first = this.slices.values().next().value as DatasetSlice | undefined;
    return first ? first.normalizedHeaders : null;
  }

  findDuplicate(sha256: string, fileName: string): { isDuplicate: boolean; reason: string | null } {
    for (const slice of this.slices.values()) {
      if (slice.summary.sha256 === sha256) {
        return {
          isDuplicate: true,
          reason: `Exact content duplicate of already loaded file "${slice.summary.fileName}"`,
        };
      }
      if (slice.summary.fileName.toLowerCase() === fileName.toLowerCase()) {
        return {
          isDuplicate: true,
          reason: `Same filename as already loaded file "${slice.summary.fileName}"`,
        };
      }
    }
    return { isDuplicate: false, reason: null };
  }

  addSlice(slice: DatasetSlice, options?: { skipPersist?: boolean }): void {
    this.slices.set(slice.summary.fileId, slice);
    this.dataVersion += 1;
    this.mergedProductsCache.clear();
    this.demandIndexCache.clear();
    if (!options?.skipPersist) {
      persistenceDb.saveSalesSlice(slice);
    }
  }

  hasFileHash(sha256: string): boolean {
    for (const s of this.slices.values()) {
      if (s.summary.sha256 === sha256) return true;
    }
    return false;
  }

  hydrateFromDatabase(): { files: number; rows: number } {
    const slices = persistenceDb.loadAllSalesSlices();
    let rows = 0;
    for (const s of slices) {
      this.addSlice(s, { skipPersist: true });
      rows += s.summary.rowCount;
    }
    return { files: slices.length, rows };
  }

  removeFile(fileId: string): boolean {
    const deleted = this.slices.delete(fileId);
    if (deleted) {
      this.dataVersion += 1;
      this.mergedProductsCache.clear();
      this.demandIndexCache.clear();
      persistenceDb.deleteSalesSlice(fileId);
    }
    return deleted;
  }

  reset(): void {
    this.slices.clear();
    this.dataVersion += 1;
    this.mergedProductsCache.clear();
    this.demandIndexCache.clear();
    persistenceDb.clearSalesSlices();
  }

  hasData(): boolean {
    return this.slices.size > 0;
  }

  getFiles(): UploadedFileSummary[] {
    return Array.from(this.slices.values()).map((s) => s.summary);
  }

  getOverview(filter: ScopeFilter = {}): WorkspaceOverview {
    const norm = normalizeScopeFilter(filter);
    const files = this.getFiles();
    if (files.length === 0) {
      return {
        hasData: false,
        files: [],
        regions: [],
        stores: [],
        categories: [],
        subCategories: [],
        divisions: [],
        ignoredCategories: [],
        brands: [],
        units: [],
        dateRange: null,
        fullDateRange: null,
        observedDays: 0,
        categorySubCategories: {},
        subCategoryDivisions: {},
        totals: {
          rows: 0,
          orders: 0,
          stores: 0,
          products: 0,
          revenue: 0,
          quantity: 0,
          discount: 0,
          voidAmount: 0,
          voidCount: 0,
          bundleRevenue: 0,
        },
        regionSummaries: [],
      };
    }

    const allRegions = new Set<string>();
    const allStoresMap = new Map<string, StoreOption>();
    const categoriesSet = new Set<string>();
    const subCategoriesSet = new Set<string>();
    const divisionsSet = new Set<string>();
    const ignoredCategoriesSet = new Set<string>();
    const brandsSet = new Set<string>();
    const unitsSet = new Set<string>();

    const regionAgg = new Map<
      string,
      {
        stores: Set<string>;
        products: Set<string>;
        orders: number;
        revenue: number;
        quantity: number;
        discount: number;
        voidAmount: number;
      }
    >();

    let fullMinDate = '';
    let fullMaxDate = '';
    let minDate = '';
    let maxDate = '';

    const scopedStores = new Set<string>();
    const scopedProducts = new Set<string>();
    let totalRows = 0;
    let totalOrders = 0;
    let totalRevenue = 0;
    let totalQty = 0;
    let totalDiscount = 0;
    let totalVoidAmount = 0;
    let totalVoidCount = 0;
    let totalBundleRevenue = 0;

    const catSubSet = new Map<string, Set<string>>();
    const subDivSet = new Map<string, Set<string>>();
    const observedDates = new Set<string>();

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        allRegions.add(st.region);
        const existing = allStoresMap.get(st.storeKey);
        const revDelta = norm.hasDateFilter ? 0 : st.revenue;
        const ordDelta = norm.hasDateFilter ? 0 : st.orders;
        if (existing) {
          existing.revenue += revDelta;
          existing.orders += ordDelta;
        } else {
          allStoresMap.set(st.storeKey, {
            storeKey: st.storeKey,
            storeCode: st.storeCode,
            storeName: st.storeName,
            region: st.region,
            revenue: revDelta,
            orders: ordDelta,
          });
        }

        let rAgg = regionAgg.get(st.region);
        if (!rAgg) {
          rAgg = {
            stores: new Set(),
            products: new Set(),
            orders: 0,
            revenue: 0,
            quantity: 0,
            discount: 0,
            voidAmount: 0,
          };
          regionAgg.set(st.region, rAgg);
        }
        if (!norm.hasDateFilter) {
          rAgg.stores.add(st.storeKey);
          if (matchesScope(st.region, st.storeKey, norm)) {
            scopedStores.add(st.storeKey);
            totalRows += st.lineCount;
            totalVoidCount += st.voidCount;
          }
        }
      }

      for (const p of slice.products.values()) {
        const div = resolveDivision(p);
        if (p.category) {
          categoriesSet.add(p.category);
          if (isDefaultIgnoredCategory(p.category)) {
            ignoredCategoriesSet.add(p.category);
          }
          if (p.subCategory) {
            let subs = catSubSet.get(p.category);
            if (!subs) {
              subs = new Set();
              catSubSet.set(p.category, subs);
            }
            subs.add(p.subCategory);
          }
        }
        if (p.subCategory) {
          subCategoriesSet.add(p.subCategory);
          let divs = subDivSet.get(p.subCategory);
          if (!divs) {
            divs = new Set();
            subDivSet.set(p.subCategory, divs);
          }
          divs.add(div);
        }
        if (div) divisionsSet.add(div);
        if (p.brand) brandsSet.add(p.brand);
        if (p.unit) unitsSet.add(p.unit);
      }

      if (!norm.hasDateFilter) {
        for (const ps of slice.productStoreStats.values()) {
          const pMeta = slice.products.get(ps.productId);
          if (!matchesProductMeta(pMeta, norm)) continue;
          const rAgg = regionAgg.get(ps.region);
          if (rAgg) {
            rAgg.products.add(ps.productId);
            rAgg.revenue += ps.revenue;
            rAgg.quantity += ps.qty;
            rAgg.discount += ps.discount;
            rAgg.voidAmount += ps.voidAmt;
            rAgg.orders += ps.orderCount;
          }
          if (matchesScope(ps.region, ps.storeKey, norm)) {
            scopedProducts.add(ps.productId);
            totalRevenue += ps.revenue;
            totalQty += ps.qty;
            totalDiscount += ps.discount;
            totalVoidAmount += ps.voidAmt;
            totalOrders += ps.orderCount;
          }
        }
      } else {
        const dps = slice.dailyPS;
        const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
        for (let i = 0; i < dps.length; i++) {
          const dIdx = dps.dateIdx[i];
          if (dIdx < 0 || !dateAllowed[dIdx]) continue;
          const sIdx = dps.storeIdx[i];
          const pid = dps.productDict[dps.prodIdx[i]];
          const pMeta = slice.products.get(pid);
          if (!matchesProductMeta(pMeta, norm)) continue;
          const reg = dps.regionDict[sIdx];
          const rAgg = regionAgg.get(reg);
          if (rAgg) {
            rAgg.products.add(pid);
            rAgg.revenue += dps.revenue[i];
            rAgg.quantity += dps.qty[i];
            rAgg.discount += dps.discount[i];
            rAgg.voidAmount += dps.voidAmt[i];
            rAgg.orders += dps.orders[i];
          }
          if (storeAllowed[sIdx]) {
            scopedProducts.add(pid);
            totalRevenue += dps.revenue[i];
            totalQty += dps.qty[i];
            totalDiscount += dps.discount[i];
            totalVoidAmount += dps.voidAmt[i];
            totalOrders += dps.orders[i];
          }
        }
      }

      for (const b of slice.bundleStats.values()) {
        if (!matchesDate(b.date, norm.startDate, norm.endDate)) continue;
        if (matchesScope(b.region, b.storeKey, norm)) {
          totalBundleRevenue += b.revenue;
        }
      }

      for (const d of slice.dailyStoreStats.values()) {
        if (!fullMinDate || d.date < fullMinDate) fullMinDate = d.date;
        if (!fullMaxDate || d.date > fullMaxDate) fullMaxDate = d.date;

        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;

        if (norm.hasDateFilter) {
          const existingStore = allStoresMap.get(d.storeKey);
          if (existingStore) {
            existingStore.revenue += d.revenue;
            existingStore.orders += d.orders;
          }
          const rAgg = regionAgg.get(d.region);
          if (rAgg) {
            rAgg.stores.add(d.storeKey);
          }
          if (matchesScope(d.region, d.storeKey, norm)) {
            scopedStores.add(d.storeKey);
            totalRows += d.lineCount;
            totalVoidCount += d.voidCount;
          }
        }

        if (!matchesScope(d.region, d.storeKey, norm)) continue;
        observedDates.add(d.date);
        if (!minDate || d.date < minDate) minDate = d.date;
        if (!maxDate || d.date > maxDate) maxDate = d.date;
      }
    }

    const stores = Array.from(allStoresMap.values()).sort((a, b) =>
      a.region === b.region
        ? a.storeName.localeCompare(b.storeName)
        : a.region.localeCompare(b.region),
    );

    const categorySubCategories: Record<string, string[]> = {};
    for (const [cat, subs] of catSubSet.entries()) {
      categorySubCategories[cat] = Array.from(subs).sort();
    }
    const subCategoryDivisions: Record<string, string[]> = {};
    for (const [sub, divs] of subDivSet.entries()) {
      subCategoryDivisions[sub] = Array.from(divs).sort();
    }

    const regionSummaries = Array.from(regionAgg.entries())
      .map(([region, r]) => ({
        region,
        stores: r.stores.size,
        products: r.products.size,
        orders: r.orders,
        revenue: r.revenue,
        quantity: r.quantity,
        discount: r.discount,
        voidAmount: r.voidAmount,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      hasData: true,
      files,
      regions: Array.from(allRegions).sort(),
      stores,
      categories: Array.from(categoriesSet).sort(),
      subCategories: Array.from(subCategoriesSet).sort(),
      divisions: Array.from(divisionsSet).sort(),
      ignoredCategories: Array.from(ignoredCategoriesSet).sort(),
      brands: Array.from(brandsSet).sort(),
      units: Array.from(unitsSet).sort(),
      dateRange: minDate ? { min: minDate, max: maxDate } : null,
      fullDateRange: fullMinDate ? { min: fullMinDate, max: fullMaxDate } : null,
      observedDays: observedDates.size,
      categorySubCategories,
      subCategoryDivisions,
      totals: {
        rows: totalRows,
        orders: totalOrders,
        stores: scopedStores.size,
        products: scopedProducts.size,
        revenue: totalRevenue,
        quantity: totalQty,
        discount: totalDiscount,
        voidAmount: totalVoidAmount,
        voidCount: totalVoidCount,
        bundleRevenue: totalBundleRevenue,
      },
      regionSummaries,
    };
  }

  private getMergedProducts(filter: ScopeFilter): MergedProductsResult {
    const norm = normalizeScopeFilter(filter);
    const cacheKey = `${this.dataVersion}|${multiCacheKey(norm.regions)}|${multiCacheKey(norm.stores)}|${multiCacheKey(norm.categories)}|${multiCacheKey(norm.subCategories)}|${multiCacheKey(norm.divisions)}|${norm.includeIgnored ? '1' : '0'}|${norm.startDate || ''}|${norm.endDate || ''}`;
    const cached = this.mergedProductsCache.get(cacheKey);
    if (cached) return cached;

    const prodMeta = new Map<
      string,
      {
        name: string;
        category: string;
        subCategory: string;
        division: string;
        brand: string;
        unit: string;
        size: string;
        barcode: string;
        hsn: string;
        mrpSum: number;
        mrpCount: number;
      }
    >();

    const prodAgg = new Map<
      string,
      {
        qty: number;
        revenue: number;
        discount: number;
        voidCount: number;
        voidAmount: number;
        orderCount: number;
        stores: Set<string>;
      }
    >();

    const activeStoreSet = new Set<string>();
    let totalOrders = 0;

    for (const slice of this.slices.values()) {
      if (!norm.hasDateFilter) {
        for (const st of slice.stores.values()) {
          if (matchesScope(st.region, st.storeKey, norm)) {
            activeStoreSet.add(st.storeKey);
            totalOrders += st.orders;
          }
        }
      } else {
        for (const d of slice.dailyStoreStats.values()) {
          if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
          if (matchesScope(d.region, d.storeKey, norm)) {
            activeStoreSet.add(d.storeKey);
            totalOrders += d.orders;
          }
        }
      }

      for (const [pid, meta] of slice.products.entries()) {
        const ex = prodMeta.get(pid);
        if (!ex) {
          prodMeta.set(pid, {
            name: meta.name,
            category: meta.category,
            subCategory: meta.subCategory,
            division: resolveDivision(meta),
            brand: meta.brand,
            unit: meta.unit,
            size: meta.size,
            barcode: meta.barcode,
            hsn: meta.hsn,
            mrpSum: meta.mrpSum,
            mrpCount: meta.mrpCount,
          });
        } else {
          ex.mrpSum += meta.mrpSum;
          ex.mrpCount += meta.mrpCount;
          if (!ex.category && meta.category) ex.category = meta.category;
          if (!ex.subCategory && meta.subCategory) ex.subCategory = meta.subCategory;
          if ((!ex.division || ex.division === 'General') && meta.division) {
            ex.division = resolveDivision(meta);
          }
          if (!ex.brand && meta.brand) ex.brand = meta.brand;
          if (!ex.unit && meta.unit) ex.unit = meta.unit;
          if (!ex.size && meta.size) ex.size = meta.size;
          if (!ex.barcode && meta.barcode) ex.barcode = meta.barcode;
          if (!ex.hsn && meta.hsn) ex.hsn = meta.hsn;
        }
      }

      if (!norm.hasDateFilter) {
        for (const ps of slice.productStoreStats.values()) {
          if (!matchesScope(ps.region, ps.storeKey, norm)) continue;
          const m = prodMeta.get(ps.productId) || slice.products.get(ps.productId);
          if (!matchesProductMeta(m, norm)) continue;
          let agg = prodAgg.get(ps.productId);
          if (!agg) {
            agg = {
              qty: 0,
              revenue: 0,
              discount: 0,
              voidCount: 0,
              voidAmount: 0,
              orderCount: 0,
              stores: new Set(),
            };
            prodAgg.set(ps.productId, agg);
          }
          agg.qty += ps.qty;
          agg.revenue += ps.revenue;
          agg.discount += ps.discount;
          agg.voidCount += ps.voidLines;
          agg.voidAmount += ps.voidAmt;
          agg.orderCount += ps.orderCount;
          agg.stores.add(ps.storeKey);
        }
      } else {
        const dps = slice.dailyPS;
        const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
        for (let i = 0; i < dps.length; i++) {
          const dIdx = dps.dateIdx[i];
          if (dIdx < 0 || !dateAllowed[dIdx]) continue;
          const sIdx = dps.storeIdx[i];
          if (!storeAllowed[sIdx]) continue;
          const productId = dps.productDict[dps.prodIdx[i]];
          const m = prodMeta.get(productId) || slice.products.get(productId);
          if (!matchesProductMeta(m, norm)) continue;
          let agg = prodAgg.get(productId);
          if (!agg) {
            agg = {
              qty: 0,
              revenue: 0,
              discount: 0,
              voidCount: 0,
              voidAmount: 0,
              orderCount: 0,
              stores: new Set(),
            };
            prodAgg.set(productId, agg);
          }
          agg.qty += dps.qty[i];
          agg.revenue += dps.revenue[i];
          agg.discount += dps.discount[i];
          agg.voidCount += dps.voidLines[i];
          agg.voidAmount += dps.voidAmt[i];
          agg.orderCount += dps.orders[i];
          agg.stores.add(dps.storeDict[sIdx]);
        }
      }
    }

    let totalRevenue = 0;
    let totalQuantity = 0;
    for (const agg of prodAgg.values()) {
      totalRevenue += agg.revenue;
      totalQuantity += agg.qty;
    }

    const items: ProductListItem[] = [];
    for (const [productId, agg] of prodAgg.entries()) {
      const m = prodMeta.get(productId);
      const grossBeforeDisc = agg.revenue + agg.discount;
      items.push({
        productId,
        name: m?.name || productId,
        category: m?.category || 'Uncategorized',
        subCategory: m?.subCategory || 'Uncategorized',
        division: m?.division || resolveDivision(m),
        brand: m?.brand || 'Unbranded',
        unit: m?.unit || 'Unit',
        size: m?.size || '—',
        barcode: m?.barcode || '—',
        hsn: m?.hsn || '—',
        avgMrp: m && m.mrpCount > 0 ? m.mrpSum / m.mrpCount : 0,
        totalQuantity: agg.qty,
        totalRevenue: agg.revenue,
        totalDiscount: agg.discount,
        discountRatePct: grossBeforeDisc > 0 ? (agg.discount / grossBeforeDisc) * 100 : 0,
        voidCount: agg.voidCount,
        voidAmount: agg.voidAmount,
        orderCount: agg.orderCount,
        storeCount: agg.stores.size,
        avgPricePerUnit: agg.qty > 0 ? agg.revenue / agg.qty : 0,
        revenueSharePct: totalRevenue > 0 ? (agg.revenue / totalRevenue) * 100 : 0,
        rankByRevenue: 0,
      });
    }

    items.sort((a, b) => b.totalRevenue - a.totalRevenue);
    items.forEach((item, idx) => {
      item.rankByRevenue = idx + 1;
    });

    const res: MergedProductsResult = {
      items,
      totalRevenue,
      totalQuantity,
      totalOrders,
      activeStores: activeStoreSet.size,
    };
    if (this.mergedProductsCache.size >= 16) {
      const oldestKey = this.mergedProductsCache.keys().next().value;
      if (oldestKey !== undefined) this.mergedProductsCache.delete(oldestKey);
    }
    this.mergedProductsCache.set(cacheKey, res);
    return res;
  }

  getProductsList(params: {
    region?: string | string[];
    store?: string | string[];
    startDate?: string;
    endDate?: string;
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    brand?: string | string[];
    unit?: string | string[];
    search?: string;
    sortBy?: 'revenue' | 'quantity' | 'orders' | 'discount' | 'name';
    limit?: number;
  }): { items: ProductListItem[]; totalMatched: number } {
    const brands = toMultiList(params.brand);
    const units = toMultiList(params.unit);
    const { items } = this.getMergedProducts({
      region: params.region,
      store: params.store,
      startDate: params.startDate,
      endDate: params.endDate,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
    });
    const q = (params.search || '').trim().toLowerCase();

    let filtered = items.filter((p) => {
      if (!matchesMultiValue(p.brand, brands)) return false;
      if (!matchesMultiValue(p.unit, units)) return false;
      if (q) {
        const hay = `${p.productId} ${p.name} ${p.category} ${p.subCategory} ${p.division} ${p.brand} ${p.barcode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortBy = params.sortBy || 'revenue';
    filtered = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'quantity':
          return b.totalQuantity - a.totalQuantity;
        case 'orders':
          return b.orderCount - a.orderCount;
        case 'discount':
          return b.totalDiscount - a.totalDiscount;
        case 'name':
          return a.name.localeCompare(b.name);
        case 'revenue':
        default:
          return b.totalRevenue - a.totalRevenue;
      }
    });

    const limit = Math.min(Math.max(params.limit || 200, 10), 20000);
    return {
      items: filtered.slice(0, limit),
      totalMatched: filtered.length,
    };
  }

  getProductDetail(productId: string, filter: ScopeFilter = {}): ProductDetailResponse | null {
    const norm = normalizeScopeFilter(filter);
    const { items, activeStores } = this.getMergedProducts(norm);
    const product = items.find((p) => p.productId === productId);
    if (!product) return null;

    const storeMetaLookup = new Map<string, StoreMeta>();
    const storeMap = new Map<
      string,
      {
        storeKey: string;
        storeCode: string;
        storeName: string;
        region: string;
        revenue: number;
        quantity: number;
        orders: number;
        discount: number;
        voidAmount: number;
      }
    >();
    const regionMap = new Map<
      string,
      { region: string; revenue: number; quantity: number; orders: number; stores: Set<string> }
    >();
    const dailyMap = new Map<string, { revenue: number; quantity: number; orders: number }>();

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        storeMetaLookup.set(st.storeKey, st);
      }

      const dps = slice.dailyPS;
      const targetProdIdx = dps.productDict.indexOf(productId);
      if (targetProdIdx >= 0) {
        const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
        for (let i = 0; i < dps.length; i++) {
          if (dps.prodIdx[i] !== targetProdIdx) continue;
          const dIdx = dps.dateIdx[i];
          if (dIdx < 0) {
            if (norm.hasDateFilter) continue;
          } else if (!dateAllowed[dIdx]) {
            continue;
          }
          const sIdx = dps.storeIdx[i];
          if (!storeAllowed[sIdx]) continue;

          const storeKey = dps.storeDict[sIdx];
          const regName = dps.regionDict[sIdx];
          const stInfo = storeMetaLookup.get(storeKey);
          const rev = dps.revenue[i];
          const qty = dps.qty[i];
          const ord = dps.orders[i];
          const disc = dps.discount[i];
          const vAmt = dps.voidAmt[i];

          let entry = storeMap.get(storeKey);
          if (!entry) {
            entry = {
              storeKey,
              storeCode: stInfo?.storeCode || '',
              storeName: stInfo?.storeName || storeKey,
              region: regName,
              revenue: 0,
              quantity: 0,
              orders: 0,
              discount: 0,
              voidAmount: 0,
            };
            storeMap.set(storeKey, entry);
          }
          entry.revenue += rev;
          entry.quantity += qty;
          entry.orders += ord;
          entry.discount += disc;
          entry.voidAmount += vAmt;

          let reg = regionMap.get(regName);
          if (!reg) {
            reg = { region: regName, revenue: 0, quantity: 0, orders: 0, stores: new Set() };
            regionMap.set(regName, reg);
          }
          reg.revenue += rev;
          reg.quantity += qty;
          reg.orders += ord;
          reg.stores.add(storeKey);

          if (dIdx >= 0) {
            const dt = dps.dateDict[dIdx];
            const ex = dailyMap.get(dt);
            if (ex) {
              ex.revenue += rev;
              ex.quantity += qty;
              ex.orders += ord;
            } else {
              dailyMap.set(dt, { revenue: rev, quantity: qty, orders: ord });
            }
          }
        }
      }
    }

    const storeBreakdown = Array.from(storeMap.values())
      .map((s) => ({
        ...s,
        sharePct: product.totalRevenue > 0 ? (s.revenue / product.totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const topStore = storeBreakdown.length > 0 ? storeBreakdown[0] : null;
    const leastStore =
      storeBreakdown.length > 0 ? storeBreakdown[storeBreakdown.length - 1] : null;

    const regionBreakdown = Array.from(regionMap.values())
      .map((r) => ({
        region: r.region,
        revenue: r.revenue,
        quantity: r.quantity,
        orders: r.orders,
        stores: r.stores.size,
        sharePct: product.totalRevenue > 0 ? (r.revenue / product.totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, d]) => ({ date, ...d }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const overallPercentile =
      items.length > 1
        ? ((items.length - product.rankByRevenue) / (items.length - 1)) * 100
        : 100;

    return {
      product,
      overallPercentile,
      totalCatalogProducts: items.length,
      totalActiveStores: activeStores,
      storeCoveragePct: activeStores > 0 ? (storeBreakdown.length / activeStores) * 100 : 0,
      topStore,
      leastStore,
      storeBreakdown,
      regionBreakdown,
      dailyTrend,
    };
  }

  getProductSales(params: {
    region?: string | string[];
    store?: string | string[];
    startDate?: string;
    endDate?: string;
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    brand?: string | string[];
    unit?: string | string[];
    includeIgnored?: boolean;
    sortBy?: 'revenue' | 'quantity' | 'orders';
    limit?: number;
  }): ProductSalesResponse {
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      startDate: params.startDate,
      endDate: params.endDate,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
    });
    const list = this.getProductsList({
      region: params.region,
      store: params.store,
      startDate: norm.startDate,
      endDate: norm.endDate,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      brand: params.brand,
      unit: params.unit,
      includeIgnored: params.includeIgnored,
      sortBy: params.sortBy || 'revenue',
      limit: params.limit || 100,
    });

    const dailyMap = new Map<string, { revenue: number; quantity: number; orders: number }>();
    const regionMap = new Map<string, { revenue: number; quantity: number; orders: number }>();

    for (const slice of this.slices.values()) {
      const dps = slice.dailyPS;
      const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }
        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const regName = dps.regionDict[sIdx];
        const pid = dps.productDict[dps.prodIdx[i]];
        const pMeta = slice.products.get(pid);
        if (!matchesProductMeta(pMeta, norm)) continue;

        if (norm.stores.length === 0 || norm.stores.includes(storeKey)) {
          const rEx = regionMap.get(regName);
          if (rEx) {
            rEx.revenue += dps.revenue[i];
            rEx.quantity += dps.qty[i];
            rEx.orders += dps.orders[i];
          } else {
            regionMap.set(regName, {
              revenue: dps.revenue[i],
              quantity: dps.qty[i],
              orders: dps.orders[i],
            });
          }
        }

        if (!storeAllowed[sIdx]) continue;
        if (dIdx >= 0) {
          const iso = dps.dateDict[dIdx];
          const ex = dailyMap.get(iso);
          if (ex) {
            ex.revenue += dps.revenue[i];
            ex.quantity += dps.qty[i];
            ex.orders += dps.orders[i];
          } else {
            dailyMap.set(iso, {
              revenue: dps.revenue[i],
              quantity: dps.qty[i],
              orders: dps.orders[i],
            });
          }
        }
      }
    }

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, d]) => ({ date, ...d }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const regionComparison = Array.from(regionMap.entries())
      .map(([region, r]) => ({
        region,
        revenue: r.revenue,
        quantity: r.quantity,
        orders: r.orders,
        avgOrderValue: r.orders > 0 ? r.revenue / r.orders : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      items: list.items,
      totalMatched: list.totalMatched,
      dailyTrend,
      regionComparison,
    };
  }

  getContribution(
    filter: ScopeFilter = {},
    options?: { productLimit?: number; sortBy?: 'revenue' | 'quantity' | 'orders' },
  ): ContributionResponse {
    const norm = normalizeScopeFilter(filter);
    const { items, totalRevenue, totalQuantity, totalOrders } = this.getMergedProducts(filter);
    const sortBy =
      options?.sortBy === 'quantity' || options?.sortBy === 'orders' ? options.sortBy : 'revenue';
    const productLimit = Math.min(Math.max(options?.productLimit || 150, 10), 20000);

    const catMap = new Map<
      string,
      { revenue: number; quantity: number; orders: number; products: number }
    >();
    const subMap = new Map<
      string,
      { category: string; subCategory: string; revenue: number; quantity: number; orders: number; items: ProductListItem[] }
    >();

    for (const p of items) {
      const cat = catMap.get(p.category) || { revenue: 0, quantity: 0, orders: 0, products: 0 };
      cat.revenue += p.totalRevenue;
      cat.quantity += p.totalQuantity;
      cat.orders += p.orderCount;
      cat.products += 1;
      catMap.set(p.category, cat);

      const subKey = `${p.category}\x1f${p.subCategory}`;
      const sub = subMap.get(subKey) || {
        category: p.category,
        subCategory: p.subCategory,
        revenue: 0,
        quantity: 0,
        orders: 0,
        items: [],
      };
      sub.revenue += p.totalRevenue;
      sub.quantity += p.totalQuantity;
      sub.orders += p.orderCount;
      sub.items.push(p);
      subMap.set(subKey, sub);
    }

    const totalProductOrders = items.reduce((acc, p) => acc + p.orderCount, 0);
    const billsDenominator = totalProductOrders > 0 ? totalProductOrders : totalOrders;

    const byCategory = Array.from(catMap.entries())
      .map(([name, c]) => ({
        name,
        revenue: c.revenue,
        quantity: c.quantity,
        orders: c.orders,
        productCount: c.products,
        revenueSharePct: totalRevenue > 0 ? (c.revenue / totalRevenue) * 100 : 0,
        quantitySharePct: totalQuantity > 0 ? (c.quantity / totalQuantity) * 100 : 0,
        ordersSharePct: billsDenominator > 0 ? (c.orders / billsDenominator) * 100 : 0,
      }))
      .sort((a, b) => {
        if (sortBy === 'quantity') return b.quantity - a.quantity;
        if (sortBy === 'orders') return b.orders - a.orders;
        return b.revenue - a.revenue;
      });

    const bySubCategoryAll = Array.from(subMap.values()).sort((a, b) => {
      if (sortBy === 'quantity') return b.quantity - a.quantity;
      if (sortBy === 'orders') return b.orders - a.orders;
      return b.revenue - a.revenue;
    });

    const bySubCategory = bySubCategoryAll
      .slice(0, options?.productLimit ? 500 : 40)
      .map((s) => ({
        name: s.subCategory || 'Uncategorized',
        category: s.category,
        revenue: s.revenue,
        quantity: s.quantity,
        orders: s.orders,
        revenueSharePct: totalRevenue > 0 ? (s.revenue / totalRevenue) * 100 : 0,
        quantitySharePct: totalQuantity > 0 ? (s.quantity / totalQuantity) * 100 : 0,
        ordersSharePct: billsDenominator > 0 ? (s.orders / billsDenominator) * 100 : 0,
      }));

    // Double-down Category -> Sub-Category -> Products drilldown
    const subCategoryDrilldown = bySubCategoryAll.map((s) => {
      const catTotals = catMap.get(s.category);
      const catRev = catTotals?.revenue || 0;
      const sortedSubProds = [...s.items].sort((a, b) => {
        if (sortBy === 'quantity') return b.totalQuantity - a.totalQuantity;
        if (sortBy === 'orders') return b.orderCount - a.orderCount;
        return b.totalRevenue - a.totalRevenue;
      });
      return {
        category: s.category,
        subCategory: s.subCategory || 'Uncategorized',
        revenue: s.revenue,
        quantity: s.quantity,
        orders: s.orders,
        productCount: sortedSubProds.length,
        revenueShareOfCategoryPct: catRev > 0 ? (s.revenue / catRev) * 100 : 0,
        revenueShareOverallPct: totalRevenue > 0 ? (s.revenue / totalRevenue) * 100 : 0,
        quantityShareOverallPct: totalQuantity > 0 ? (s.quantity / totalQuantity) * 100 : 0,
        ordersShareOverallPct: billsDenominator > 0 ? (s.orders / billsDenominator) * 100 : 0,
        products: sortedSubProds.map((p) => ({
          productId: p.productId,
          name: p.name,
          division: p.division,
          unit: p.unit,
          revenue: p.totalRevenue,
          quantity: p.totalQuantity,
          orders: p.orderCount,
          shareWithinSubCategoryPct: s.revenue > 0 ? (p.totalRevenue / s.revenue) * 100 : 0,
          qtyShareWithinSubCategoryPct: s.quantity > 0 ? (p.totalQuantity / s.quantity) * 100 : 0,
          ordersShareWithinSubCategoryPct: s.orders > 0 ? (p.orderCount / s.orders) * 100 : 0,
          shareWithinCategoryPct: catRev > 0 ? (p.totalRevenue / catRev) * 100 : 0,
          overallSharePct: totalRevenue > 0 ? (p.totalRevenue / totalRevenue) * 100 : 0,
        })),
      };
    });

    const sortedItems =
      sortBy === 'quantity'
        ? [...items].sort((a, b) => b.totalQuantity - a.totalQuantity)
        : sortBy === 'orders'
          ? [...items].sort((a, b) => b.orderCount - a.orderCount)
          : items;

    let cumulative = 0;
    const byProduct = sortedItems.slice(0, productLimit).map((p) => {
      const revShare = totalRevenue > 0 ? (p.totalRevenue / totalRevenue) * 100 : 0;
      const qtyShare = totalQuantity > 0 ? (p.totalQuantity / totalQuantity) * 100 : 0;
      const ordShare = billsDenominator > 0 ? (p.orderCount / billsDenominator) * 100 : 0;
      cumulative += sortBy === 'quantity' ? qtyShare : sortBy === 'orders' ? ordShare : revShare;
      return {
        productId: p.productId,
        name: p.name,
        category: p.category,
        subCategory: p.subCategory,
        unit: p.unit,
        revenue: p.totalRevenue,
        quantity: p.totalQuantity,
        orders: p.orderCount,
        revenueSharePct: revShare,
        quantitySharePct: qtyShare,
        ordersSharePct: ordShare,
        cumulativeRevenuePct: Math.min(100, cumulative),
      };
    });

    const scopeParts: string[] = [];
    if (norm.stores.length === 1) scopeParts.push(`Store: ${norm.stores[0].split('||').slice(1).join(' ')}`);
    else if (norm.stores.length > 1) scopeParts.push(`${norm.stores.length} Stores`);
    else if (norm.regions.length === 1) scopeParts.push(`Region: ${norm.regions[0]}`);
    else if (norm.regions.length > 1) scopeParts.push(`${norm.regions.length} Regions`);
    else scopeParts.push('All Regions');
    if (norm.categories.length === 1) scopeParts.push(norm.categories[0]);
    else if (norm.categories.length > 1) scopeParts.push(`${norm.categories.length} Categories`);

    return {
      totalRevenue,
      totalQuantity,
      totalOrders,
      scopeLabel: scopeParts.join(' · '),
      byCategory,
      bySubCategory,
      byProduct,
      subCategoryDrilldown,
    };
  }

  getConcentration(filter: ScopeFilter = {}): ConcentrationResponse {
    const norm = normalizeScopeFilter(filter);
    const computeStats = (merged: MergedProductsResult) => {
      const { items, totalRevenue, totalQuantity } = merged;
      const totalProducts = items.length;
      let hhiIndex = 0;
      let cumRev = 0;
      let cumQty = 0;
      let productsFor50Pct = 0;
      let productsFor80Pct = 0;
      let productsFor90Pct = 0;

      const bucketSizes = [10, 20, 30, 50, 100];
      const bucketAcc = new Map<number, { rev: number; qty: number }>();
      bucketSizes.forEach((b) => bucketAcc.set(b, { rev: 0, qty: 0 }));

      const curvePoints: ConcentrationResponse['paretoCurve'] = [];
      const rankedProducts: ConcentrationResponse['rankedProducts'] = [];
      const stride = Math.max(1, Math.floor(totalProducts / 60));

      items.forEach((item, idx) => {
        const rank = idx + 1;
        const share = totalRevenue > 0 ? item.totalRevenue / totalRevenue : 0;
        hhiIndex += (share * 100) ** 2;
        cumRev += item.totalRevenue;
        cumQty += item.totalQuantity;

        const cumRevPct = totalRevenue > 0 ? (cumRev / totalRevenue) * 100 : 0;
        const cumQtyPct = totalQuantity > 0 ? (cumQty / totalQuantity) * 100 : 0;

        if (!productsFor50Pct && cumRevPct >= 50) productsFor50Pct = rank;
        if (!productsFor80Pct && cumRevPct >= 80) productsFor80Pct = rank;
        if (!productsFor90Pct && cumRevPct >= 90) productsFor90Pct = rank;

        for (const b of bucketSizes) {
          if (rank <= b) {
            const acc = bucketAcc.get(b)!;
            acc.rev += item.totalRevenue;
            acc.qty += item.totalQuantity;
          }
        }

        rankedProducts.push({
          rank,
          productId: item.productId,
          name: item.name,
          category: item.category,
          subCategory: item.subCategory,
          brand: item.brand,
          unit: item.unit,
          orders: item.orderCount,
          quantity: item.totalQuantity,
          revenue: item.totalRevenue,
          revenueSharePct: share * 100,
          cumulativeRevenuePct: Math.min(100, cumRevPct),
        });

        if (rank <= 20 || rank % stride === 0 || rank === totalProducts) {
          curvePoints.push({
            rank,
            productPct: totalProducts > 0 ? (rank / totalProducts) * 100 : 0,
            cumulativeRevenuePct: Math.min(100, cumRevPct),
            cumulativeQuantityPct: Math.min(100, cumQtyPct),
            productName: item.name,
          });
        }
      });

      const topBuckets = bucketSizes.map((b) => {
        const acc = bucketAcc.get(b)!;
        const actualCount = Math.min(b, totalProducts);
        return {
          label: `Top ${b} Products`,
          count: actualCount,
          revenue: acc.rev,
          revenueSharePct: totalRevenue > 0 ? (acc.rev / totalRevenue) * 100 : 0,
          quantitySharePct: totalQuantity > 0 ? (acc.qty / totalQuantity) * 100 : 0,
        };
      });

      const hhiLabel: ConcentrationResponse['hhiLabel'] =
        hhiIndex < 250
          ? 'Low Concentration'
          : hhiIndex < 1000
            ? 'Moderate Concentration'
            : 'High Concentration';

      return {
        totalProducts,
        totalRevenue,
        totalQuantity,
        hhiIndex,
        hhiLabel,
        productsFor50Pct,
        productsFor80Pct,
        productsFor90Pct,
        topBuckets,
        paretoCurve: curvePoints,
        rankedProducts,
      };
    };

    const focusedMerged = this.getMergedProducts(filter);
    const focused = computeStats(focusedMerged);

    // Overall categories comparison in the same Region/Store/Date scope
    const overallMerged = norm.hasCategoryFilter
      ? this.getMergedProducts({
          region: filter.region,
          store: filter.store,
          startDate: filter.startDate,
          endDate: filter.endDate,
          includeIgnored: filter.includeIgnored,
        })
      : focusedMerged;

    const overallStats = norm.hasCategoryFilter ? computeStats(overallMerged) : null;

    // Category-level concentration uses overall scope so user always sees how selected category compares
    const catGroups = new Map<string, ProductListItem[]>();
    for (const item of overallMerged.items) {
      const arr = catGroups.get(item.category) || [];
      arr.push(item);
      catGroups.set(item.category, arr);
    }

    const categoryConcentration = Array.from(catGroups.entries())
      .map(([category, prods]) => {
        const sorted = [...prods].sort((a, b) => b.totalRevenue - a.totalRevenue);
        const catRev = sorted.reduce((acc, p) => acc + p.totalRevenue, 0);
        const top5 = sorted.slice(0, 5).reduce((acc, p) => acc + p.totalRevenue, 0);
        const top10 = sorted.slice(0, 10).reduce((acc, p) => acc + p.totalRevenue, 0);
        return {
          category,
          totalProducts: sorted.length,
          top5SharePct: catRev > 0 ? (top5 / catRev) * 100 : 0,
          top10SharePct: catRev > 0 ? (top10 / catRev) * 100 : 0,
          revenue: catRev,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    return {
      ...focused,
      categoryConcentration,
      selectedCategories: norm.categories,
      overallComparison: overallStats
        ? {
            totalProducts: overallStats.totalProducts,
            totalRevenue: overallStats.totalRevenue,
            totalQuantity: overallStats.totalQuantity,
            hhiIndex: overallStats.hhiIndex,
            hhiLabel: overallStats.hhiLabel,
            productsFor50Pct: overallStats.productsFor50Pct,
            productsFor80Pct: overallStats.productsFor80Pct,
            productsFor90Pct: overallStats.productsFor90Pct,
            topBuckets: overallStats.topBuckets,
            paretoCurve: overallStats.paretoCurve,
          }
        : null,
    };
  }

  getComparison(params: {
    mode: 'products' | 'locations';
    productIds: string[];
    selectAll?: boolean;
    locationDimension?: 'region' | 'store';
    region?: string | string[];
    store?: string | string[];
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    startDate?: string;
    endDate?: string;
  }): ProductComparisonResponse {
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    const { items, totalOrders } = this.getMergedProducts(norm);
    const selectedIds =
      params.productIds.length > 0
        ? params.productIds
        : params.selectAll
          ? items.map((p) => p.productId)
          : items.slice(0, 4).map((p) => p.productId);

    const itemById = new Map(items.map((p) => [p.productId, p]));
    const selected = selectedIds
      .map((id) => itemById.get(id))
      .filter((p): p is ProductListItem => Boolean(p));

    const products = selected.map((p) => {
      const mrpRealizationPct = p.avgMrp > 0 ? (p.avgPricePerUnit / p.avgMrp) * 100 : 100;
      const voidRatePct = p.totalRevenue + p.voidAmount > 0 ? (p.voidAmount / (p.totalRevenue + p.voidAmount)) * 100 : 0;
      return {
        productId: p.productId,
        name: p.name,
        category: p.category,
        subCategory: p.subCategory,
        division: p.division,
        brand: p.brand,
        unit: p.unit,
        size: p.size,
        avgMrp: p.avgMrp,
        revenue: p.totalRevenue,
        quantity: p.totalQuantity,
        orders: p.orderCount,
        orderReachPct: totalOrders > 0 ? (p.orderCount / totalOrders) * 100 : 0,
        avgPricePerUnit: p.avgPricePerUnit,
        mrpRealizationPct,
        discount: p.totalDiscount,
        discountRatePct: p.discountRatePct,
        voidCount: p.voidCount,
        voidAmount: p.voidAmount,
        voidRatePct,
        storeCount: p.storeCount,
        revenuePerStore: p.storeCount > 0 ? p.totalRevenue / p.storeCount : 0,
      };
    });

    const distinctUnits = new Set(products.map((p) => p.unit.toLowerCase()));
    const unitWarning =
      distinctUnits.size > 1
        ? `These products use different units (${Array.from(distinctUnits).join(', ')}). Compare Price per Unit, Sales Value, % of Bills, and Discount % instead of raw Quantity.`
        : null;

    let locationBreakdown: ProductComparisonResponse['locationBreakdown'];

    if (params.mode === 'locations' && selected.length > 0) {
      const targetId = selected[0].productId;
      const dim = params.locationDimension || 'region';
      const locOrders = new Map<string, number>();
      const locAgg = new Map<
        string,
        {
          location: string;
          subLabel: string;
          revenue: number;
          quantity: number;
          orders: number;
          discount: number;
          voidCount: number;
          voidAmount: number;
        }
      >();
      const storeLookup = new Map<string, StoreMeta>();

      for (const slice of this.slices.values()) {
        for (const st of slice.stores.values()) {
          storeLookup.set(st.storeKey, st);
          if (!norm.hasDateFilter) {
            if (dim === 'store' && norm.region && st.region !== norm.region) {
              continue;
            }
            const key = dim === 'region' ? st.region : st.storeKey;
            locOrders.set(key, (locOrders.get(key) || 0) + st.orders);
          }
        }

        if (!norm.hasDateFilter) {
          for (const ps of slice.productStoreStats.values()) {
            if (ps.productId !== targetId) continue;
            if (dim === 'store' && norm.region && ps.region !== norm.region) {
              continue;
            }
            const key = dim === 'region' ? ps.region : ps.storeKey;
            const st = storeLookup.get(ps.storeKey);
            let entry = locAgg.get(key);
            if (!entry) {
              entry = {
                location: dim === 'region' ? ps.region : st?.storeName || ps.storeKey,
                subLabel: dim === 'region' ? 'Region' : `${st?.storeCode || ''} · ${ps.region}`,
                revenue: 0,
                quantity: 0,
                orders: 0,
                discount: 0,
                voidCount: 0,
                voidAmount: 0,
              };
              locAgg.set(key, entry);
            }
            entry.revenue += ps.revenue;
            entry.quantity += ps.qty;
            entry.orders += ps.orderCount;
            entry.discount += ps.discount;
            entry.voidCount += ps.voidLines;
            entry.voidAmount += ps.voidAmt;
          }
        } else {
          for (const d of slice.dailyStoreStats.values()) {
            if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
            if (dim === 'store' && norm.region && d.region !== norm.region) continue;
            const key = dim === 'region' ? d.region : d.storeKey;
            locOrders.set(key, (locOrders.get(key) || 0) + d.orders);
          }

          const dps = slice.dailyPS;
          const targetProdIdx = dps.productDict.indexOf(targetId);
          if (targetProdIdx >= 0) {
            const { dateAllowed } = buildDpsMasks(dps, norm);
            for (let i = 0; i < dps.length; i++) {
              if (dps.prodIdx[i] !== targetProdIdx) continue;
              const dIdx = dps.dateIdx[i];
              if (dIdx < 0 || !dateAllowed[dIdx]) continue;
              const sIdx = dps.storeIdx[i];
              const reg = dps.regionDict[sIdx];
              const storeKey = dps.storeDict[sIdx];
              if (dim === 'store' && norm.region && reg !== norm.region) continue;

              const key = dim === 'region' ? reg : storeKey;
              const st = storeLookup.get(storeKey);
              let entry = locAgg.get(key);
              if (!entry) {
                entry = {
                  location: dim === 'region' ? reg : st?.storeName || storeKey,
                  subLabel: dim === 'region' ? 'Region' : `${st?.storeCode || ''} · ${reg}`,
                  revenue: 0,
                  quantity: 0,
                  orders: 0,
                  discount: 0,
                  voidCount: 0,
                  voidAmount: 0,
                };
                locAgg.set(key, entry);
              }
              entry.revenue += dps.revenue[i];
              entry.quantity += dps.qty[i];
              entry.orders += dps.orders[i];
              entry.discount += dps.discount[i];
              entry.voidCount += dps.voidLines[i];
              entry.voidAmount += dps.voidAmt[i];
            }
          }
        }
      }

      locationBreakdown = Array.from(locAgg.entries())
        .map(([key, v]) => {
          const totalLocOrders = locOrders.get(key) || 1;
          const gross = v.revenue + v.discount;
          return {
            location: v.location,
            subLabel: v.subLabel,
            revenue: v.revenue,
            quantity: v.quantity,
            orders: v.orders,
            orderReachPct: (v.orders / totalLocOrders) * 100,
            avgPricePerUnit: v.quantity > 0 ? v.revenue / v.quantity : 0,
            discount: v.discount,
            discountRatePct: gross > 0 ? (v.discount / gross) * 100 : 0,
            voidCount: v.voidCount,
            voidAmount: v.voidAmount,
            voidRatePct: v.revenue + v.voidAmount > 0 ? (v.voidAmount / (v.revenue + v.voidAmount)) * 100 : 0,
          };
        })
        .sort((a, b) => b.revenue - a.revenue);
    }

    return {
      mode: params.mode,
      products,
      locationBreakdown,
      unitWarning,
    };
  }

  getTopOfStore(params: {
    region?: string | string[];
    store?: string | string[];
    startDate?: string;
    endDate?: string;
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    topN?: number;
    bottomN?: number;
    metric?: 'revenue' | 'quantity' | 'orders';
  }): TopOfStoreResponse {
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      startDate: params.startDate,
      endDate: params.endDate,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
    });
    const { items } = this.getMergedProducts(norm);
    const filtered = items;
    const filteredRevenue = filtered.reduce((acc, p) => acc + p.totalRevenue, 0);
    const metric = params.metric || 'revenue';
    const topN = Math.min(Math.max(params.topN || 25, 10), 100);
    const bottomN = Math.min(Math.max(params.bottomN || 15, 5), 25);

    const sorted = [...filtered].sort((a, b) => {
      if (metric === 'quantity') return b.totalQuantity - a.totalQuantity;
      if (metric === 'orders') return b.orderCount - a.orderCount;
      return b.totalRevenue - a.totalRevenue;
    });

    const topProducts = sorted.slice(0, topN);
    const positiveBottomPool = sorted.filter((p) => p.totalRevenue > 0 || p.totalQuantity > 0);
    const bottomProducts = positiveBottomPool.slice(-bottomN).reverse();

    const scopeLabel =
      norm.stores.length === 1
        ? `Store: ${norm.stores[0].split('||').slice(1).join(' ')}`
        : norm.stores.length > 1
          ? `${norm.stores.length} Selected Stores`
          : norm.regions.length === 1
            ? `Region: ${norm.regions[0]}`
            : norm.regions.length > 1
              ? `${norm.regions.length} Selected Regions`
              : 'All Regions';

    return {
      scopeLabel,
      totalProductsInScope: filtered.length,
      totalRevenueInScope: filteredRevenue,
      topProducts,
      bottomProducts,
    };
  }

  getPrediction(params: {
    region?: string | string[];
    store?: string | string[];
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    startDate?: string;
    endDate?: string;
    productId?: string;
    forecastDays?: number;
    limit?: number;
  }): PredictionResponse {
    const forecastDays = Math.round(Math.min(365, Math.max(1, params.forecastDays ?? 30)));
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    const limit = Math.min(Math.max(params.limit || 200, 10), 5000);

    const computeBucketMomentumPct = (buckets: [number, number, number, number, number]): number => {
      // OLS normalized slope across non-zero chronological buckets
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 5; i++) {
        if (buckets[i] > 0) pts.push({ x: i, y: buckets[i] });
      }
      if (pts.length < 2) return 0;
      const meanX = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const meanY = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      if (meanY <= 0) return 0;
      let num = 0;
      let den = 0;
      for (const p of pts) {
        num += (p.x - meanX) * (p.y - meanY);
        den += (p.x - meanX) ** 2;
      }
      if (den === 0) return 0;
      const slopePerBucket = num / den;
      // Full-period change ratio (4 bucket steps) clamped smoothly to [-28%, +35%]
      const rawPct = ((slopePerBucket * 4) / meanY) * 100;
      return Math.max(-28, Math.min(35, rawPct));
    };

    const addDaysUtc = (isoDate: string, deltaDays: number): Date => {
      const parts = isoDate.split('-').map(Number);
      const base =
        parts.length === 3 && !parts.some(Number.isNaN)
          ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
          : new Date();
      base.setUTCDate(base.getUTCDate() + deltaDays);
      return base;
    };

    const toIso = (d: Date): string => d.toISOString().slice(0, 10);
    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const formatShortUtc = (d: Date): string => `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
    const formatHrLabel = (h: number): string => {
      if (h === 0) return '12 AM';
      if (h < 12) return `${h} AM`;
      if (h === 12) return '12 PM';
      return `${h - 12} PM`;
    };
    const fmtMoney = (val: number): string => {
      const abs = Math.abs(val);
      if (abs >= 1e7) return `${(val / 1e7).toFixed(2)} Cr`;
      if (abs >= 1e5) return `${(val / 1e5).toFixed(2)} L`;
      if (abs >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
      return Math.round(val).toLocaleString('en-IN');
    };

    // 1. Gather store metadata & resolve target store / scope
    const storeMap = new Map<string, StoreMeta>();
    const prodMeta = new Map<string, ProductMeta>();
    const storeDates = new Map<string, Set<string>>();
    const scopeDailyMap = new Map<string, { revenue: number; qty: number; orders: number }>();
    const weekdayRev = [0, 0, 0, 0, 0, 0, 0];
    const weekdayDateSets = Array.from({ length: 7 }, () => new Set<string>());
    const hourRev = new Array<number>(24).fill(0);

    const isSingleStore = Boolean(norm.store);

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        const ex = storeMap.get(st.storeKey);
        if (ex) {
          if (!norm.hasDateFilter) {
            ex.revenue += st.revenue;
            ex.quantity += st.quantity;
            ex.orders += st.orders;
            ex.discount += st.discount;
            ex.voidAmount += st.voidAmount;
            ex.lineCount += st.lineCount;
          }
        } else {
          storeMap.set(st.storeKey, norm.hasDateFilter ? {
            ...st,
            revenue: 0,
            quantity: 0,
            orders: 0,
            discount: 0,
            voidAmount: 0,
            voidCount: 0,
            lineCount: 0,
          } : { ...st });
        }
      }
      for (const [pid, meta] of slice.products.entries()) {
        if (!prodMeta.has(pid)) prodMeta.set(pid, meta);
      }
    }

    const targetStoreMeta = isSingleStore ? storeMap.get(norm.store!) : undefined;
    const selectedStoreKey = targetStoreMeta ? targetStoreMeta.storeKey : 'ALL';
    const selectedStoreName = targetStoreMeta
      ? `${targetStoreMeta.storeName} (${targetStoreMeta.storeCode})`
      : norm.region
        ? `All Stores in ${norm.region}`
        : 'All Loaded Stores';
    const selectedRegion = targetStoreMeta
      ? targetStoreMeta.region
      : norm.region
        ? norm.region
        : 'ALL';

    const globalDates = new Set<string>();

    // Pass 1: collect trading dates & weekday/hour timing patterns within [startDate, endDate]
    for (const slice of this.slices.values()) {
      for (const d of slice.dailyStoreStats.values()) {
        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        if (norm.hasDateFilter) {
          const st = storeMap.get(d.storeKey);
          if (st) {
            st.revenue += d.revenue;
            st.quantity += d.qty;
            st.orders += d.orders;
            st.discount += d.discount;
            st.voidAmount += d.voidAmount;
            st.voidCount += d.voidCount;
            st.lineCount += d.lineCount;
          }
        }
        if (!matchesScope(d.region, d.storeKey, norm)) continue;
        globalDates.add(d.date);
        let sDates = storeDates.get(d.storeKey);
        if (!sDates) {
          sDates = new Set();
          storeDates.set(d.storeKey, sDates);
        }
        sDates.add(d.date);
        const ex = scopeDailyMap.get(d.date);
        if (ex) {
          ex.revenue += d.revenue;
          ex.qty += d.qty;
          ex.orders += d.orders;
        } else {
          scopeDailyMap.set(d.date, { revenue: d.revenue, qty: d.qty, orders: d.orders });
        }
        const wd = getWeekdayInfo(d.date);
        weekdayDateSets[wd.index].add(d.date);
      }

      for (const t of slice.timingStats.values()) {
        if (!matchesDate(t.date, norm.startDate, norm.endDate)) continue;
        if (!matchesScope(t.region, t.storeKey, norm)) continue;
        weekdayRev[t.weekdayIndex] += t.revenue;
        hourRev[t.hour] += t.revenue;
      }
    }

    const sortedDates = Array.from(globalDates).sort();
    const observedDays = Math.max(1, sortedDates.length);
    const minDate = sortedDates[0] || '';
    const maxDate = sortedDates[sortedDates.length - 1] || new Date().toISOString().slice(0, 10);
    const minEpoch = minDate ? isoToEpochDay(minDate) : 0;
    const maxEpoch = sortedDates.length > 0 ? isoToEpochDay(sortedDates[sortedDates.length - 1]) : 0;
    const spanDays = Math.max(1, maxEpoch - minEpoch + 1);
    const globalDateToIdx = new Map<string, number>();
    sortedDates.forEach((dt, idx) => globalDateToIdx.set(dt, idx));

    interface MergedPS {
      storeKey: string;
      storeName: string;
      storeCode: string;
      region: string;
      productId: string;
      revenue: number;
      qty: number;
      orders: number;
      discount: number;
      voidAmt: number;
      dateWords: number[];
      dailyValues: Map<number, { rev: number; qty: number }>;
      bucketRev: [number, number, number, number, number];
    }

    const mergedPS = new Map<string, MergedPS>();
    const networkProductRevPerStore = new Map<string, { rev: number; stores: Set<string> }>();

    // Pass 2: aggregate date-filtered dailyPS with exact chronological buckets and active selling days
    for (const slice of this.slices.values()) {
      const dps = slice.dailyPS;
      const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
      const bucketIdxByDIdx = new Int8Array(dps.dateDict.length);
      const globalIdxByDIdx = new Int32Array(dps.dateDict.length);
      for (let di = 0; di < dps.dateDict.length; di++) {
        const iso = dps.dateDict[di];
        if (!dateAllowed[di]) {
          bucketIdxByDIdx[di] = -1;
          globalIdxByDIdx[di] = -1;
        } else {
          const dayOffset = Math.max(0, isoToEpochDay(iso) - minEpoch);
          bucketIdxByDIdx[di] = Math.min(4, Math.floor((dayOffset * 5) / spanDays));
          globalIdxByDIdx[di] = globalDateToIdx.get(iso) ?? -1;
        }
      }

      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }

        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const regName = dps.regionDict[sIdx];
        const productId = dps.productDict[dps.prodIdx[i]];
        const pMeta = prodMeta.get(productId) || slice.products.get(productId);
        if (!matchesProductMeta(pMeta, norm)) continue;
        const rev = dps.revenue[i];

        let net = networkProductRevPerStore.get(productId);
        if (!net) {
          net = { rev: 0, stores: new Set() };
          networkProductRevPerStore.set(productId, net);
        }
        net.rev += rev;
        net.stores.add(storeKey);

        if (!storeAllowed[sIdx]) continue;
        const key = isSingleStore ? `${storeKey}\x1f${productId}` : `ALL\x1f${productId}`;
        const stInfo = storeMap.get(storeKey);
        let acc = mergedPS.get(key);
        if (!acc) {
          acc = {
            storeKey: isSingleStore ? storeKey : 'ALL',
            storeName: isSingleStore ? stInfo?.storeName || storeKey : selectedStoreName,
            storeCode: isSingleStore ? stInfo?.storeCode || '' : 'ALL',
            region: isSingleStore ? regName : selectedRegion,
            productId,
            revenue: 0,
            qty: 0,
            orders: 0,
            discount: 0,
            voidAmt: 0,
            dateWords: [],
            dailyValues: new Map(),
            bucketRev: [0, 0, 0, 0, 0],
          };
          mergedPS.set(key, acc);
        }
        acc.revenue += rev;
        acc.qty += dps.qty[i];
        acc.orders += dps.orders[i];
        acc.discount += dps.discount[i];
        acc.voidAmt += dps.voidAmt[i];
        if (dIdx >= 0) {
          const gIdx = globalIdxByDIdx[dIdx];
          if (gIdx >= 0) {
            markDateBit(acc.dateWords, gIdx);
            const dv = acc.dailyValues.get(gIdx);
            if (dv) {
              dv.rev += rev;
              dv.qty += dps.qty[i];
            } else {
              acc.dailyValues.set(gIdx, { rev, qty: dps.qty[i] });
            }
          }
          const b = bucketIdxByDIdx[dIdx];
          if (b >= 0) acc.bucketRev[b] += rev;
        }
      }
    }

    // Normalized weekday seasonality multipliers (mean = 1.0, bounded [0.72, 1.35])
    const avgDailyByWd = weekdayRev.map((rev, i) => rev / Math.max(1, weekdayDateSets[i].size));
    const overallWdMean = avgDailyByWd.reduce((a, b) => a + b, 0) / 7;
    const weekdayMult = avgDailyByWd.map((v) =>
      overallWdMean > 0 ? Math.max(0.72, Math.min(1.35, v / overallWdMean)) : 1,
    );

    // Find peak weekday & peak hour for plain-English "When" explanation
    let peakWdIdx = 0;
    let secondWdIdx = 1;
    const wdSorted = weekdayMult.map((m, i) => ({ i, m })).sort((a, b) => b.m - a.m);
    peakWdIdx = wdSorted[0]?.i ?? 5;
    secondWdIdx = wdSorted[1]?.i ?? 6;

    let peakHrIdx = 18;
    let maxHrVal = -1;
    for (let h = 0; h < 24; h++) {
      if (hourRev[h] > maxHrVal) {
        maxHrVal = hourRev[h];
        peakHrIdx = h;
      }
    }

    // Helper: Holt damped trend projection for a single MergedPS record
    const PHI = 0.96; // daily damping factor so 6-month trend converges realistically
    const forecastDayMultiplier = (dailyDrift: number, dayOffset: number): number => {
      // Geometric sum of damped drift: (phi * (1 - phi^t)) / (1 - phi)
      const dampedSteps = (PHI * (1 - Math.pow(PHI, dayOffset))) / (1 - PHI);
      const mult = 1 + dailyDrift * dampedSteps;
      return Math.max(0.45, Math.min(1.65, mult));
    };

    const items: ProductStoreForecastItem[] = [];
    const breakdownMap = new Map<
      string,
      {
        coveragePoints: number;
        orderPoints: number;
        stabilityPenaltyPoints: number;
        rawScore: number;
        runRateDeltaPct: number;
        band50Pct: number;
        bandCustomPct: number;
      }
    >();
    for (const rec of mergedPS.values()) {
      const meta = prodMeta.get(rec.productId);
      const activeSellingDays = Math.max(1, countMaskBits(rec.dateWords));
      const dailyBaseRev = rec.revenue / observedDays;
      const dailyBaseQty = rec.qty / observedDays;
      const dailyBaseOrders = rec.orders / observedDays;
      const momentumPct = computeBucketMomentumPct(rec.bucketRev);

      // Convert full-month momentum% into a conservative daily drift rate
      const dailyDrift = (momentumPct / 100) / Math.max(20, observedDays);

      // Confidence score (45% - 92%) based on selling-day coverage, order volume, and bucket stability
      const coverageRatio = Math.min(1, activeSellingDays / observedDays);
      const orderSignal = Math.min(1, Math.log10(Math.max(1, rec.orders) + 1) / 2.2);
      const nonZeroBuckets = rec.bucketRev.filter((v) => v > 0);
      let cvPenalty = 0;
      if (nonZeroBuckets.length >= 2) {
        const bMean = nonZeroBuckets.reduce((a, b) => a + b, 0) / nonZeroBuckets.length;
        const bStd = Math.sqrt(
          nonZeroBuckets.reduce((a, v) => a + (v - bMean) ** 2, 0) / nonZeroBuckets.length,
        );
        cvPenalty = bMean > 0 ? Math.min(0.28, (bStd / bMean) * 0.25) : 0;
      }
      const confidencePct = Math.round(
        Math.max(45, Math.min(92, 42 + coverageRatio * 28 + orderSignal * 26 - cvPenalty * 40)),
      );
      const confidenceLabel: ForecastConfidenceLabel =
        confidencePct >= 76 ? 'High' : confidencePct >= 60 ? 'Moderate' : 'Directional';

      // Spread factor for prediction interval (±10% for High, up to ±26% for Directional)
      const band50Pct = Math.max(0.09, Math.min(0.26, (100 - confidencePct) / 170));
      const bandCustomPct = Math.min(0.35, Math.max(0.08, band50Pct * Math.sqrt(forecastDays / 50)));
      const band6mPct = Math.min(0.35, band50Pct * 1.45);

      let fCustomRev = 0;
      let fCustomQty = 0;
      let fCustomOrders = 0;
      for (let d = 1; d <= forecastDays; d++) {
        const dt = addDaysUtc(maxDate, d);
        const wdIdx = (dt.getUTCDay() + 6) % 7;
        const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
        fCustomRev += dailyBaseRev * factor;
        fCustomQty += dailyBaseQty * factor;
        fCustomOrders += dailyBaseOrders * factor;
      }

      let f50Rev = 0;
      let f50Qty = 0;
      let f50Orders = 0;
      for (let d = 1; d <= 50; d++) {
        const dt = addDaysUtc(maxDate, d);
        const wdIdx = (dt.getUTCDay() + 6) % 7;
        const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
        f50Rev += dailyBaseRev * factor;
        f50Qty += dailyBaseQty * factor;
        f50Orders += dailyBaseOrders * factor;
      }

      let f6mRev = 0;
      let f6mQty = 0;
      let f6mOrders = 0;
      for (let d = 1; d <= 180; d++) {
        const dt = addDaysUtc(maxDate, d);
        const wdIdx = (dt.getUTCDay() + 6) % 7;
        const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
        f6mRev += dailyBaseRev * factor;
        f6mQty += dailyBaseQty * factor;
        f6mOrders += dailyBaseOrders * factor;
      }

      const avgDailyForecast = fCustomRev / Math.max(1, forecastDays);
      const runRateDeltaPct =
        dailyBaseRev > 0 ? ((avgDailyForecast - dailyBaseRev) / dailyBaseRev) * 100 : 0;
      const trend: ForecastTrendLabel =
        runRateDeltaPct >= 4.5 ? 'Growing' : runRateDeltaPct <= -4.5 ? 'Softening' : 'Stable';

      const coveragePts = coverageRatio * 28;
      const orderPts = orderSignal * 26;
      const penaltyPts = cvPenalty * 40;
      const rawScore = 42 + coveragePts + orderPts - penaltyPts;

      breakdownMap.set(`${rec.storeKey}\x1f${rec.productId}`, {
        coveragePoints: Number(coveragePts.toFixed(1)),
        orderPoints: Number(orderPts.toFixed(1)),
        stabilityPenaltyPoints: Number(penaltyPts.toFixed(1)),
        rawScore: Number(rawScore.toFixed(1)),
        runRateDeltaPct: Number(runRateDeltaPct.toFixed(1)),
        band50Pct: Number((band50Pct * 100).toFixed(1)),
        bandCustomPct: Number((bandCustomPct * 100).toFixed(1)),
      });

      // Compute actual observed daily Min / Avg / Max for both Sales Value and Quantity
      let obsMinRev = 0;
      let obsMaxRev = 0;
      let obsMinQty = 0;
      let obsMaxQty = 0;
      if (rec.dailyValues.size > 0) {
        obsMinRev = Infinity;
        obsMaxRev = -Infinity;
        obsMinQty = Infinity;
        obsMaxQty = -Infinity;
        for (const dv of rec.dailyValues.values()) {
          if (dv.rev < obsMinRev) obsMinRev = dv.rev;
          if (dv.rev > obsMaxRev) obsMaxRev = dv.rev;
          if (dv.qty < obsMinQty) obsMinQty = dv.qty;
          if (dv.qty > obsMaxQty) obsMaxQty = dv.qty;
        }
        if (!Number.isFinite(obsMinRev)) obsMinRev = 0;
        if (!Number.isFinite(obsMaxRev)) obsMaxRev = 0;
        if (!Number.isFinite(obsMinQty)) obsMinQty = 0;
        if (!Number.isFinite(obsMaxQty)) obsMaxQty = 0;
      }

      items.push({
        productId: rec.productId,
        productName: meta?.name || rec.productId,
        category: meta?.category || 'Uncategorized',
        subCategory: meta?.subCategory || 'Uncategorized',
        brand: meta?.brand || 'Unbranded',
        unit: meta?.unit || 'Unit',
        storeKey: rec.storeKey,
        storeName: rec.storeName,
        storeCode: rec.storeCode,
        region: rec.region,
        observedDays,
        activeSellingDays,
        observedRevenue: rec.revenue,
        observedQuantity: rec.qty,
        observedOrders: rec.orders,
        avgPricePerUnit: rec.qty > 0 ? rec.revenue / rec.qty : 0,
        dailyBaselineRevenue: dailyBaseRev,
        dailyBaselineQuantity: dailyBaseQty,
        observedMinDailyRevenue: Math.max(0, obsMinRev),
        observedAvgDailyRevenue: dailyBaseRev,
        observedMaxDailyRevenue: Math.max(0, obsMaxRev),
        observedMinDailyQuantity: Math.max(0, obsMinQty),
        observedAvgDailyQuantity: dailyBaseQty,
        observedMaxDailyQuantity: Math.max(0, obsMaxQty),
        momentumPct,
        forecastDays,
        forecastRevenue: fCustomRev,
        forecastRevenueLow: fCustomRev * (1 - bandCustomPct),
        forecastRevenueHigh: fCustomRev * (1 + bandCustomPct),
        forecastQuantity: fCustomQty,
        forecastQuantityLow: fCustomQty * (1 - bandCustomPct),
        forecastQuantityHigh: fCustomQty * (1 + bandCustomPct),
        forecastOrders: Math.round(fCustomOrders),
        forecast50dRevenue: f50Rev,
        forecast50dRevenueLow: f50Rev * (1 - band50Pct),
        forecast50dRevenueHigh: f50Rev * (1 + band50Pct),
        forecast50dQuantity: f50Qty,
        forecast50dOrders: Math.round(f50Orders),
        forecast6mRevenue: f6mRev,
        forecast6mRevenueLow: f6mRev * (1 - band6mPct),
        forecast6mRevenueHigh: f6mRev * (1 + band6mPct),
        forecast6mQuantity: f6mQty,
        forecast6mOrders: Math.round(f6mOrders),
        trend,
        confidenceLabel,
        confidencePct,
      });
    }

    items.sort((a, b) => b.forecastRevenue - a.forecastRevenue);

    let growingCount = 0;
    let stableCount = 0;
    let softeningCount = 0;
    let totalForecastRevenue = 0;
    let totalForecastQuantity = 0;
    let totalForecastOrders = 0;
    let total50dRevenue = 0;
    let total6mRevenue = 0;
    let confSum = 0;
    for (const it of items) {
      if (it.trend === 'Growing') growingCount += 1;
      else if (it.trend === 'Softening') softeningCount += 1;
      else stableCount += 1;
      totalForecastRevenue += it.forecastRevenue;
      totalForecastQuantity += it.forecastQuantity;
      totalForecastOrders += it.forecastOrders;
      total50dRevenue += it.forecast50dRevenue;
      total6mRevenue += it.forecast6mRevenue;
      confSum += it.confidencePct;
    }

    const selectedProduct =
      (params.productId ? items.find((p) => p.productId === params.productId) : items[0]) || null;

    // Build custom-day forecast chart series + legacy 50-day/6-month series for compatibility
    const seriesForecastDays: PredictionResponse['seriesForecastDays'] = [];
    const series50Days: PredictionResponse['series50Days'] = [];
    const series6Months: PredictionResponse['series6Months'] = [];
    let explanation: PredictionResponse['explanation'] = null;

    if (selectedProduct) {
      const dailyDrift = (selectedProduct.momentumPct / 100) / Math.max(20, observedDays);
      const band50Pct = Math.max(0.09, Math.min(0.26, (100 - selectedProduct.confidencePct) / 170));
      const bandCustomPct = Math.min(0.35, Math.max(0.08, band50Pct * Math.sqrt(forecastDays / 50)));
      const band6mPct = Math.min(0.35, band50Pct * 1.45);

      const prodDailyRaw = new Map<string, { rev: number; qty: number }>();
      for (const slice of this.slices.values()) {
        const dps = slice.dailyPS;
        const targetProdIdx = dps.productDict.indexOf(selectedProduct.productId);
        if (targetProdIdx < 0) continue;
        const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
        for (let i = 0; i < dps.length; i++) {
          if (dps.prodIdx[i] !== targetProdIdx) continue;
          const dIdx = dps.dateIdx[i];
          if (dIdx < 0 || !dateAllowed[dIdx]) continue;
          if (!storeAllowed[dps.storeIdx[i]]) continue;
          const dt = dps.dateDict[dIdx];
          const ex = prodDailyRaw.get(dt);
          if (ex) {
            ex.rev += dps.revenue[i];
            ex.qty += dps.qty[i];
          } else {
            prodDailyRaw.set(dt, { rev: dps.revenue[i], qty: dps.qty[i] });
          }
        }
      }

      const histDates = sortedDates.slice(-21);
      for (const dt of histDates) {
        const dObj = addDaysUtc(dt, 0);
        const raw = prodDailyRaw.get(dt);
        const hRev = raw ? raw.rev : 0;
        const hQty = raw ? raw.qty : 0;
        const point = {
          date: dt,
          label: formatShortUtc(dObj),
          phase: 'historical' as const,
          historicalRevenue: Number(hRev.toFixed(2)),
          forecastRevenue: null,
          lowRevenue: null,
          highRevenue: null,
          historicalQuantity: Number(hQty.toFixed(3)),
          forecastQuantity: null,
          lowQuantity: null,
          highQuantity: null,
        };
        seriesForecastDays.push(point);
        series50Days.push(point);
      }

      for (let d = 1; d <= forecastDays; d++) {
        const dtObj = addDaysUtc(maxDate, d);
        const wdIdx = (dtObj.getUTCDay() + 6) % 7;
        const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
        const fRev = selectedProduct.dailyBaselineRevenue * factor;
        const fQty = selectedProduct.dailyBaselineQuantity * factor;
        const progressiveBand = bandCustomPct * (0.65 + 0.35 * (d / forecastDays));
        seriesForecastDays.push({
          date: toIso(dtObj),
          label: formatShortUtc(dtObj),
          phase: 'forecast',
          historicalRevenue: null,
          forecastRevenue: Number(fRev.toFixed(2)),
          lowRevenue: Number((fRev * (1 - progressiveBand)).toFixed(2)),
          highRevenue: Number((fRev * (1 + progressiveBand)).toFixed(2)),
          historicalQuantity: null,
          forecastQuantity: Number(fQty.toFixed(3)),
          lowQuantity: Number((fQty * (1 - progressiveBand)).toFixed(3)),
          highQuantity: Number((fQty * (1 + progressiveBand)).toFixed(3)),
        });
      }

      for (let d = 1; d <= 50; d++) {
        const dtObj = addDaysUtc(maxDate, d);
        const wdIdx = (dtObj.getUTCDay() + 6) % 7;
        const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
        const fRev = selectedProduct.dailyBaselineRevenue * factor;
        const fQty = selectedProduct.dailyBaselineQuantity * factor;
        const progressiveBand = band50Pct * (0.65 + 0.35 * (d / 50));
        series50Days.push({
          date: toIso(dtObj),
          label: formatShortUtc(dtObj),
          phase: 'forecast',
          historicalRevenue: null,
          forecastRevenue: Number(fRev.toFixed(2)),
          lowRevenue: Number((fRev * (1 - progressiveBand)).toFixed(2)),
          highRevenue: Number((fRev * (1 + progressiveBand)).toFixed(2)),
          historicalQuantity: null,
          forecastQuantity: Number(fQty.toFixed(3)),
          lowQuantity: Number((fQty * (1 - progressiveBand)).toFixed(3)),
          highQuantity: Number((fQty * (1 + progressiveBand)).toFixed(3)),
        });
      }

      const normalized30dRev = selectedProduct.dailyBaselineRevenue * 30;
      const normalized30dQty = selectedProduct.dailyBaselineQuantity * 30;
      const normalized30dOrders = Math.round((selectedProduct.observedOrders / observedDays) * 30);

      series6Months.push({
        monthKey: 'observed',
        label: 'Past 30-day avg',
        phase: 'observed',
        revenue: Number(normalized30dRev.toFixed(2)),
        revenueLow: Number(normalized30dRev.toFixed(2)),
        revenueHigh: Number(normalized30dRev.toFixed(2)),
        quantity: Number(normalized30dQty.toFixed(2)),
        quantityLow: Number(normalized30dQty.toFixed(2)),
        quantityHigh: Number(normalized30dQty.toFixed(2)),
        orders: normalized30dOrders,
      });

      const baseDailyOrders = selectedProduct.observedOrders / observedDays;
      for (let m = 0; m < 6; m++) {
        const startDay = m * 30 + 1;
        const endDay = (m + 1) * 30;
        const midDate = addDaysUtc(maxDate, startDay + 14);
        const monthLabel = `${MONTH_NAMES[midDate.getUTCMonth()]} ${midDate.getUTCFullYear()}`;
        const monthKey = `${midDate.getUTCFullYear()}-${String(midDate.getUTCMonth() + 1).padStart(2, '0')}`;
        let mRev = 0;
        let mQty = 0;
        let mOrd = 0;
        for (let d = startDay; d <= endDay; d++) {
          const dtObj = addDaysUtc(maxDate, d);
          const wdIdx = (dtObj.getUTCDay() + 6) % 7;
          const factor = forecastDayMultiplier(dailyDrift, d) * weekdayMult[wdIdx];
          mRev += selectedProduct.dailyBaselineRevenue * factor;
          mQty += selectedProduct.dailyBaselineQuantity * factor;
          mOrd += baseDailyOrders * factor;
        }
        const mBand = band6mPct * (0.65 + 0.35 * ((m + 1) / 6));
        series6Months.push({
          monthKey,
          label: monthLabel,
          phase: 'forecast',
          revenue: Number(mRev.toFixed(2)),
          revenueLow: Number((mRev * (1 - mBand)).toFixed(2)),
          revenueHigh: Number((mRev * (1 + mBand)).toFixed(2)),
          quantity: Number(mQty.toFixed(2)),
          quantityLow: Number((mQty * (1 - mBand)).toFixed(2)),
          quantityHigh: Number((mQty * (1 + mBand)).toFixed(2)),
          orders: Math.round(mOrd),
        });
      }

      // Simple, everyday English 5-part explanation
      const netStats = networkProductRevPerStore.get(selectedProduct.productId);
      const netAvgPerStore =
        netStats && netStats.stores.size > 0 ? netStats.rev / netStats.stores.size : 0;
      const storeVsNetworkText =
        isSingleStore && netAvgPerStore > 0
          ? selectedProduct.observedRevenue >= netAvgPerStore * 1.15
            ? `This store sells ${(selectedProduct.observedRevenue / netAvgPerStore).toFixed(1)}× more of this item than an average store.`
            : selectedProduct.observedRevenue <= netAvgPerStore * 0.85
              ? `This store sells about ${Math.round((selectedProduct.observedRevenue / netAvgPerStore) * 100)}% of what an average store sells.`
              : `This store sells about the same amount as an average store.`
          : `In total, customers bought this item on ${selectedProduct.observedOrders.toLocaleString('en-IN')} bills.`;

      const momentumWord =
        selectedProduct.trend === 'Growing'
          ? `going up (${selectedProduct.momentumPct >= 0 ? '+' : ''}${selectedProduct.momentumPct.toFixed(1)}% stronger recently than at the start)`
          : selectedProduct.trend === 'Softening'
            ? `slowing down (${selectedProduct.momentumPct.toFixed(1)}% lower recently than at the start)`
            : `steady (${selectedProduct.momentumPct >= 0 ? '+' : ''}${selectedProduct.momentumPct.toFixed(1)}% change across the days)`;

      const unitWord = selectedProduct.unit.toLowerCase();
      const weeklyQty = selectedProduct.dailyBaselineQuantity * 7;
      const weeklyRev = selectedProduct.dailyBaselineRevenue * 7;
      const peakWdName = WEEKDAY_NAMES[peakWdIdx] || 'Saturday';
      const secondWdName = WEEKDAY_NAMES[secondWdIdx] || 'Sunday';
      const peakHourText = `${formatHrLabel(peakHrIdx)}–${formatHrLabel((peakHrIdx + 1) % 24)}`;

      explanation = {
        what: `"${selectedProduct.productName}" at ${selectedStoreName} sells around ${selectedProduct.dailyBaselineQuantity.toFixed(2)} ${unitWord} per day (about ${weeklyQty.toFixed(1)} ${unitWord}, or ${fmtMoney(weeklyRev)} every week). Over ${observedDays} days of data, it appeared on ${selectedProduct.observedOrders.toLocaleString('en-IN')} bills at about ${fmtMoney(selectedProduct.avgPricePerUnit)} per ${unitWord}.`,
        why: `Sales are ${momentumWord}. Customers bought it on ${selectedProduct.activeSellingDays} out of ${observedDays} days (${Math.round((selectedProduct.activeSellingDays / observedDays) * 100)}% of days), so this estimate is ${selectedProduct.confidenceLabel.toLowerCase()} reliability (${selectedProduct.confidencePct}%). ${storeVsNetworkText}`,
        when: `Most customers buy this item on ${peakWdName} and ${secondWdName}, with the busiest counter rush around ${peakHourText}. Order fresh stock 2–3 days before ${peakWdName} so shelves stay full for the weekend.`,
        how: `We start from your store's real daily sales average, adjust for which days of the week are busy or quiet, and gently follow whether sales have been rising or slowing down recently — without letting a single unusual day throw off the numbers.`,
        whatWill: `In the next ${forecastDays} days, "${selectedProduct.productName}" should sell roughly ${selectedProduct.forecastQuantity.toFixed(1)} ${unitWord} across about ${selectedProduct.forecastOrders.toLocaleString('en-IN')} bills, bringing in around ${fmtMoney(selectedProduct.forecastRevenue)} (likely between ${fmtMoney(selectedProduct.forecastRevenueLow)} and ${fmtMoney(selectedProduct.forecastRevenueHigh)}).`,
      };
    }

    const selectedBreakdown = selectedProduct
      ? breakdownMap.get(`${selectedProduct.storeKey}\x1f${selectedProduct.productId}`)
      : undefined;
    const quietWdEntry = wdSorted[wdSorted.length - 1];

    const analysisBreakdown: PredictionResponse['analysisBreakdown'] =
      selectedProduct && selectedBreakdown
        ? {
            reliability: {
              basePoints: 42,
              coveragePoints: selectedBreakdown.coveragePoints,
              orderPoints: selectedBreakdown.orderPoints,
              stabilityPenaltyPoints: selectedBreakdown.stabilityPenaltyPoints,
              rawScore: selectedBreakdown.rawScore,
              finalPct: selectedProduct.confidencePct,
              scaleMin: 45,
              scaleMax: 92,
              thresholds: {
                highMin: 76,
                moderateMin: 60,
              },
            },
            momentum: {
              rawMomentumPct: Number(selectedProduct.momentumPct.toFixed(1)),
              scaleMinPct: -28,
              scaleMaxPct: 35,
              runRateDeltaPct: selectedBreakdown.runRateDeltaPct,
              directionThresholdPct: 4.5,
              dampingFactor: PHI,
              multiplierMin: 0.45,
              multiplierMax: 1.65,
            },
            rangeBand: {
              base50dBandPct: selectedBreakdown.band50Pct,
              base50dMinPct: 9,
              base50dMaxPct: 26,
              activeDaysBandPct: selectedBreakdown.bandCustomPct,
              activeDaysMinPct: 8,
              activeDaysMaxPct: 35,
            },
            weekdayPattern: {
              peakDay: WEEKDAY_NAMES[peakWdIdx] || 'Saturday',
              peakMultiplier: Number((weekdayMult[peakWdIdx] ?? 1).toFixed(2)),
              quietDay: WEEKDAY_NAMES[quietWdEntry?.i ?? 0] || 'Monday',
              quietMultiplier: Number((quietWdEntry?.m ?? 1).toFixed(2)),
              capMin: 0.72,
              capMax: 1.35,
            },
          }
        : null;

    return {
      scopeLabel: selectedStoreName,
      forecastDays,
      selectedStoreKey,
      selectedStoreName,
      selectedRegion,
      observedDateRange: minDate ? { min: minDate, max: maxDate, days: observedDays } : null,
      summary: {
        totalProductsForecasted: items.length,
        growingCount,
        stableCount,
        softeningCount,
        totalForecastRevenue,
        totalForecastQuantity,
        totalForecastOrders,
        total50dRevenue,
        total6mRevenue,
        avgConfidencePct: items.length > 0 ? Math.round(confSum / items.length) : 0,
      },
      products: items.slice(0, limit),
      selectedProduct,
      seriesForecastDays,
      series50Days,
      series6Months,
      explanation,
      analysisBreakdown,
    };
  }

  getRecommendation(params: {
    mode: 'store' | 'product';
    region?: string | string[];
    store?: string | string[];
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    startDate?: string;
    endDate?: string;
    productId?: string;
  }): RecommendationResponse {
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
      startDate: params.startDate,
      endDate: params.endDate,
    });

    const computeMomentum = (buckets: [number, number, number, number, number]): number => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 5; i++) {
        if (buckets[i] > 0) pts.push({ x: i, y: buckets[i] });
      }
      if (pts.length < 2) return 0;
      const meanX = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const meanY = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      if (meanY <= 0) return 0;
      let num = 0;
      let den = 0;
      for (const p of pts) {
        num += (p.x - meanX) * (p.y - meanY);
        den += (p.x - meanX) ** 2;
      }
      if (den === 0) return 0;
      return Math.max(-28, Math.min(35, ((num / den) * 4 / meanY) * 100));
    };

    // Merge global stores, products, daily dates, and product-store facts
    const storeMap = new Map<string, StoreMeta>();
    const prodMeta = new Map<string, ProductMeta>();
    const storeDatesMap = new Map<string, Set<string>>();
    const allDates = new Set<string>();

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        const ex = storeMap.get(st.storeKey);
        if (ex) {
          if (!norm.hasDateFilter) {
            ex.revenue += st.revenue;
            ex.quantity += st.quantity;
            ex.orders += st.orders;
            ex.discount += st.discount;
            ex.voidAmount += st.voidAmount;
            ex.lineCount += st.lineCount;
          }
        } else {
          storeMap.set(st.storeKey, norm.hasDateFilter ? {
            ...st,
            revenue: 0,
            quantity: 0,
            orders: 0,
            discount: 0,
            voidAmount: 0,
            voidCount: 0,
            lineCount: 0,
          } : { ...st });
        }
      }
      for (const [pid, meta] of slice.products.entries()) {
        if (!prodMeta.has(pid)) prodMeta.set(pid, meta);
      }
      for (const d of slice.dailyStoreStats.values()) {
        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        allDates.add(d.date);
        let set = storeDatesMap.get(d.storeKey);
        if (!set) {
          set = new Set();
          storeDatesMap.set(d.storeKey, set);
        }
        set.add(d.date);
        if (norm.hasDateFilter) {
          const st = storeMap.get(d.storeKey);
          if (st) {
            st.revenue += d.revenue;
            st.quantity += d.qty;
            st.orders += d.orders;
            st.discount += d.discount;
            st.voidAmount += d.voidAmount;
            st.voidCount += d.voidCount;
            st.lineCount += d.lineCount;
          }
        }
      }
    }

    const sortedAllDates = Array.from(allDates).sort();
    const minEpoch = sortedAllDates.length > 0 ? isoToEpochDay(sortedAllDates[0]) : 0;
    const maxEpoch = sortedAllDates.length > 0 ? isoToEpochDay(sortedAllDates[sortedAllDates.length - 1]) : 0;
    const spanDays = Math.max(1, maxEpoch - minEpoch + 1);
    const globalDateToIdx = new Map<string, number>();
    sortedAllDates.forEach((dt, idx) => globalDateToIdx.set(dt, idx));

    interface PSFact {
      storeKey: string;
      region: string;
      productId: string;
      qty: number;
      revenue: number;
      orders: number;
      discount: number;
      voidAmt: number;
      dateWords: number[];
      bucketRev: [number, number, number, number, number];
    }
    const psFacts = new Map<string, PSFact>();

    for (const slice of this.slices.values()) {
      const dps = slice.dailyPS;
      const dateAllowed = new Uint8Array(dps.dateDict.length);
      const bucketIdxByDIdx = new Int8Array(dps.dateDict.length);
      const globalIdxByDIdx = new Int32Array(dps.dateDict.length);
      for (let di = 0; di < dps.dateDict.length; di++) {
        const iso = dps.dateDict[di];
        const ok = matchesDate(iso, norm.startDate, norm.endDate);
        dateAllowed[di] = ok ? 1 : 0;
        if (!ok) {
          bucketIdxByDIdx[di] = -1;
          globalIdxByDIdx[di] = -1;
        } else {
          const dayOffset = Math.max(0, isoToEpochDay(iso) - minEpoch);
          bucketIdxByDIdx[di] = Math.min(4, Math.floor((dayOffset * 5) / spanDays));
          globalIdxByDIdx[di] = globalDateToIdx.get(iso) ?? -1;
        }
      }

      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }
        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const regName = dps.regionDict[sIdx];
        const productId = dps.productDict[dps.prodIdx[i]];
        const pMeta = prodMeta.get(productId) || slice.products.get(productId);
        if (!matchesProductMeta(pMeta, norm)) continue;
        const k = `${storeKey}\x1f${productId}`;
        let f = psFacts.get(k);
        if (!f) {
          f = {
            storeKey,
            region: regName,
            productId,
            qty: 0,
            revenue: 0,
            orders: 0,
            discount: 0,
            voidAmt: 0,
            dateWords: [],
            bucketRev: [0, 0, 0, 0, 0],
          };
          psFacts.set(k, f);
        }
        const rev = dps.revenue[i];
        f.qty += dps.qty[i];
        f.revenue += rev;
        f.orders += dps.orders[i];
        f.discount += dps.discount[i];
        f.voidAmt += dps.voidAmt[i];
        if (dIdx >= 0) {
          const gIdx = globalIdxByDIdx[dIdx];
          if (gIdx >= 0) markDateBit(f.dateWords, gIdx);
          const b = bucketIdxByDIdx[dIdx];
          if (b >= 0) f.bucketRev[b] += rev;
        }
      }
    }

    // ---------------------------------------------------------------------
    // MODE A: STORE ASSORTMENT ADVISOR ("By Store" / Multi-Store / All Stores)
    // ---------------------------------------------------------------------
    if (params.mode === 'store') {
      const candidateStores = Array.from(storeMap.values())
        .filter((s) => norm.regions.length === 0 || norm.regions.includes(s.region))
        .sort((a, b) => b.revenue - a.revenue);

      const isSingleStore = norm.stores.length === 1 && storeMap.has(norm.stores[0]);
      const selectedStoresList = isSingleStore
        ? [storeMap.get(norm.stores[0])!]
        : norm.stores.length > 1
          ? candidateStores.filter((s) => norm.stores.includes(s.storeKey))
          : candidateStores;

      if (selectedStoresList.length === 0) {
        return { mode: 'store' };
      }

      const selectedStoreKeySet = new Set(selectedStoresList.map((s) => s.storeKey));
      const regionLabel =
        norm.regions.length === 1
          ? norm.regions[0]
          : norm.regions.length > 1
            ? `${norm.regions.length} Regions`
            : 'All Regions';

      const targetStore: StoreMeta = isSingleStore
        ? selectedStoresList[0]
        : {
            storeKey: norm.stores.length > 1 ? 'MULTI' : 'ALL',
            storeCode: `${selectedStoresList.length} Stores`,
            storeName:
              norm.stores.length > 1
                ? `${selectedStoresList.length} Selected Stores`
                : norm.regions.length === 1
                  ? `All Stores in ${norm.regions[0]}`
                  : norm.regions.length > 1
                    ? `All Stores (${norm.regions.length} Regions)`
                    : 'All Stores & Regions',
            region: regionLabel,
            revenue: selectedStoresList.reduce((acc, s) => acc + s.revenue, 0),
            quantity: selectedStoresList.reduce((acc, s) => acc + s.quantity, 0),
            discount: selectedStoresList.reduce((acc, s) => acc + s.discount, 0),
            voidAmount: selectedStoresList.reduce((acc, s) => acc + s.voidAmount, 0),
            voidCount: selectedStoresList.reduce((acc, s) => acc + s.voidCount, 0),
            orders: selectedStoresList.reduce((acc, s) => acc + s.orders, 0),
            lineCount: selectedStoresList.reduce((acc, s) => acc + s.lineCount, 0),
          };

      const observedDays = Math.max(
        1,
        isSingleStore
          ? storeDatesMap.get(targetStore.storeKey)?.size || allDates.size || 1
          : allDates.size || 1,
      );

      // Compute regional average revenue per active store for every product in scope
      const regionProdStats = new Map<
        string,
        { rev: number; qty: number; orders: number; stores: number }
      >();
      const aggByProduct = new Map<string, PSFact>();

      for (const f of psFacts.values()) {
        if (norm.regions.length === 0 || norm.regions.includes(f.region)) {
          const rp = regionProdStats.get(f.productId) || { rev: 0, qty: 0, orders: 0, stores: 0 };
          rp.rev += f.revenue;
          rp.qty += f.qty;
          rp.orders += f.orders;
          rp.stores += 1;
          regionProdStats.set(f.productId, rp);
        }
        if (selectedStoreKeySet.has(f.storeKey)) {
          let ex = aggByProduct.get(f.productId);
          if (!ex) {
            ex = {
              storeKey: targetStore.storeKey,
              region: targetStore.region,
              productId: f.productId,
              qty: 0,
              revenue: 0,
              orders: 0,
              discount: 0,
              voidAmt: 0,
              dateWords: [],
              bucketRev: [0, 0, 0, 0, 0],
            };
            aggByProduct.set(f.productId, ex);
          }
          ex.qty += f.qty;
          ex.revenue += f.revenue;
          ex.orders += f.orders;
          ex.discount += f.discount;
          ex.voidAmt += f.voidAmt;
          for (let wi = 0; wi < f.dateWords.length; wi++) {
            while (ex.dateWords.length <= wi) ex.dateWords.push(0);
            ex.dateWords[wi] |= f.dateWords[wi];
          }
          for (let bi = 0; bi < 5; bi++) ex.bucketRev[bi] += f.bucketRev[bi];
        }
      }

      const storeProducts = Array.from(aggByProduct.values()).sort((a, b) => b.revenue - a.revenue);
      const totalStoreProds = storeProducts.length;
      const storeProdSet = new Set(storeProducts.map((p) => p.productId));

      // Score each product in this store (0-100)
      const scored: StoreRecommendationItem[] = storeProducts.map((f, idx) => {
        const meta = prodMeta.get(f.productId);
        const revSharePct = targetStore.revenue > 0 ? (f.revenue / targetStore.revenue) * 100 : 0;
        const orderReachPct = targetStore.orders > 0 ? (f.orders / targetStore.orders) * 100 : 0;
        const activeDays = Math.max(1, countMaskBits(f.dateWords));
        const consistencyRatio = Math.min(1, activeDays / observedDays);
        const momentumPct = computeMomentum(f.bucketRev);
        const grossBeforeDisc = f.revenue + f.discount;
        const discountRatePct = grossBeforeDisc > 0 ? (f.discount / grossBeforeDisc) * 100 : 0;
        const voidRatePct =
          f.revenue + f.voidAmt > 0 ? (f.voidAmt / (f.revenue + f.voidAmt)) * 100 : 0;

        const rp = regionProdStats.get(f.productId);
        const regionalAvgRevenue = rp && rp.stores > 0 ? rp.rev / rp.stores : f.revenue;

        // 1. Velocity / Revenue Rank Score (0..35)
        const rankPercentile =
          totalStoreProds > 1 ? (totalStoreProds - 1 - idx) / (totalStoreProds - 1) : 1;
        const velocityScore = rankPercentile * 35;

        // 2. Customer Frequency & Daily Consistency Score (0..25)
        const reachNorm = Math.min(1, orderReachPct / 8); // 8%+ basket reach = full credit
        const demandScore = (reachNorm * 0.55 + consistencyRatio * 0.45) * 25;

        // 3. Momentum Score (0..20)
        const momentumNorm = Math.max(0, Math.min(1, (momentumPct + 20) / 45));
        const momentumScore = momentumNorm * 20;

        // 4. Margin & Hygiene Health Score (0..20)
        const marginPenalty = Math.min(1, discountRatePct / 30) * 12 + Math.min(1, voidRatePct / 15) * 8;
        const healthScore = Math.max(0, 20 - marginPenalty);

        const priorityScore = Math.round(velocityScore + demandScore + momentumScore + healthScore);

        return {
          productId: f.productId,
          productName: meta?.name || f.productId,
          category: meta?.category || 'Uncategorized',
          subCategory: meta?.subCategory || 'Uncategorized',
          brand: meta?.brand || 'Unbranded',
          unit: meta?.unit || 'Unit',
          action: 'Protect Core Stock',
          priorityScore,
          storeRevenue: f.revenue,
          storeQuantity: f.qty,
          storeOrders: f.orders,
          storeRevenueSharePct: revSharePct,
          orderReachPct,
          activeDays,
          observedDays,
          momentumPct,
          discountRatePct,
          voidRatePct,
          regionalAvgRevenue,
          reason: '',
        };
      });

      const byScoreDesc = [...scored].sort((a, b) => b.priorityScore - a.priorityScore);
      const topLimit = Math.min(25, Math.max(8, Math.ceil(totalStoreProds * 0.3)));
      const prioritizeBuyMore: StoreRecommendationItem[] = byScoreDesc
        .slice(0, topLimit)
        .map((item, idx) => {
          const isFastGrower = item.momentumPct >= 5 || item.orderReachPct >= 4 || idx < 8;
          const action = isFastGrower ? 'Buy More (+30%)' : 'Protect Core Stock';
          const reasons: string[] = [];
          reasons.push(
            `Brings in ${item.storeRevenueSharePct.toFixed(2)}% of this store's sales across ${item.storeOrders.toLocaleString('en-IN')} bills (${item.orderReachPct.toFixed(1)}% of all bills)`,
          );
          if (item.activeDays >= observedDays * 0.7) {
            reasons.push(`sold regularly on ${item.activeDays} out of ${item.observedDays} days`);
          }
          if (item.momentumPct >= 4) {
            reasons.push(`sales grew +${item.momentumPct.toFixed(1)}% recently`);
          } else if (item.regionalAvgRevenue > 0 && item.storeRevenue > item.regionalAvgRevenue * 1.15) {
            reasons.push(
              `sells ${((item.storeRevenue / item.regionalAvgRevenue - 1) * 100).toFixed(0)}% more than the average ${targetStore.region} store`,
            );
          }
          if (item.discountRatePct <= 6 && item.voidRatePct <= 2) {
            reasons.push('sells at full price with very few returns');
          }
          return {
            ...item,
            action,
            reason: `${reasons.join('; ')}. Keep enough stock so this popular item never runs out.`,
          };
        });

      const topIds = new Set(prioritizeBuyMore.map((p) => p.productId));
      const dropCandidatesPool = [...scored]
        .filter((p) => !topIds.has(p.productId))
        .sort((a, b) => a.priorityScore - b.priorityScore);
      const dropLimit = Math.min(25, Math.max(8, Math.ceil(totalStoreProds * 0.25)));

      const dropOrReduce: StoreRecommendationItem[] = dropCandidatesPool
        .slice(0, dropLimit)
        .map((item) => {
          const severeDrop =
            item.storeOrders <= 4 ||
            item.storeRevenueSharePct < 0.15 ||
            item.priorityScore < 35 ||
            item.voidRatePct >= 8;
          const action = severeDrop ? 'Consider Dropping' : 'Reduce Order (-40%)';
          const reasons: string[] = [];
          reasons.push(
            `Only ${item.storeOrders.toLocaleString('en-IN')} bills (${item.orderReachPct.toFixed(2)}% of bills), making up just ${item.storeRevenueSharePct.toFixed(2)}% of store sales`,
          );
          if (item.activeDays <= Math.max(3, Math.round(observedDays * 0.25))) {
            reasons.push(`rarely sold (only ${item.activeDays} out of ${item.observedDays} days)`);
          }
          if (item.momentumPct <= -5) {
            reasons.push(`sales dropped ${item.momentumPct.toFixed(1)}%`);
          }
          if (item.discountRatePct >= 15) {
            reasons.push(`needed ${item.discountRatePct.toFixed(1)}% discounts to sell`);
          }
          if (item.voidRatePct >= 5) {
            reasons.push(`had ${item.voidRatePct.toFixed(1)}% returns or cancelled bills`);
          }
          return {
            ...item,
            action,
            reason: `${reasons.join('; ')}. ${severeDrop ? 'Free up shelf space and cash for faster-selling items.' : 'Order less next time so stock does not sit around.'}`,
          };
        });

      // Missing regional winners not currently sold at this store
      const regionStoreCount = candidateStores.length;
      const introduceOpportunities: StoreRecommendationItem[] = Array.from(regionProdStats.entries())
        .filter(([pid, rp]) => !storeProdSet.has(pid) && rp.stores >= Math.max(2, Math.floor(regionStoreCount * 0.25)))
        .sort((a, b) => b[1].rev - a[1].rev)
        .slice(0, 10)
        .map(([pid, rp]) => {
          const meta = prodMeta.get(pid);
          const avgRev = rp.stores > 0 ? rp.rev / rp.stores : 0;
          return {
            productId: pid,
            productName: meta?.name || pid,
            category: meta?.category || 'Uncategorized',
            subCategory: meta?.subCategory || 'Uncategorized',
            brand: meta?.brand || 'Unbranded',
            unit: meta?.unit || 'Unit',
            action: 'Introduce to Store',
            priorityScore: 78,
            storeRevenue: 0,
            storeQuantity: 0,
            storeOrders: 0,
            storeRevenueSharePct: 0,
            orderReachPct: 0,
            activeDays: 0,
            observedDays,
            momentumPct: 0,
            discountRatePct: 0,
            voidRatePct: 0,
            regionalAvgRevenue: avgRev,
            reason: `Not sold at ${targetStore.storeName} yet, even though it sells well in ${rp.stores} nearby ${targetStore.region} stores (${rp.orders.toLocaleString('en-IN')} bills). Good item to test here.`,
          };
        });

      return {
        mode: 'store',
        storeView: {
          storeKey: targetStore.storeKey,
          storeName: targetStore.storeName,
          storeCode: targetStore.storeCode,
          region: targetStore.region,
          storeTotalRevenue: targetStore.revenue,
          storeTotalOrders: targetStore.orders,
          totalProductsInStore: totalStoreProds,
          observedDays,
          prioritizeBuyMore,
          introduceOpportunities,
          dropOrReduce,
        },
      };
    }

    // ---------------------------------------------------------------------
    // MODE B: PRODUCT DISTRIBUTION ADVISOR ("By Product")
    // ---------------------------------------------------------------------
    // Pick target product (selected productId or top revenue product overall)
    const prodTotals = new Map<string, { rev: number; qty: number; orders: number; stores: number }>();
    for (const f of psFacts.values()) {
      const ex = prodTotals.get(f.productId) || { rev: 0, qty: 0, orders: 0, stores: 0 };
      ex.rev += f.revenue;
      ex.qty += f.qty;
      ex.orders += f.orders;
      ex.stores += 1;
      prodTotals.set(f.productId, ex);
    }

    const sortedProds = Array.from(prodTotals.entries()).sort((a, b) => b[1].rev - a[1].rev);
    const targetProductId =
      (params.productId && prodTotals.has(params.productId) ? params.productId : sortedProds[0]?.[0]) ||
      '';

    if (!targetProductId) {
      return { mode: 'product' };
    }

    const meta = prodMeta.get(targetProductId);
    const netTotals = prodTotals.get(targetProductId)!;
    const totalNetworkRevenue = Array.from(storeMap.values()).reduce((a, s) => a + s.revenue, 0);
    const networkAvgSharePct =
      totalNetworkRevenue > 0 ? (netTotals.rev / totalNetworkRevenue) * 100 : 0;

    // Region-level totals & SKU aggregates
    const regionTotals = new Map<string, { rev: number; orders: number; totalStores: number }>();
    for (const st of storeMap.values()) {
      const rt = regionTotals.get(st.region) || { rev: 0, orders: 0, totalStores: 0 };
      rt.rev += st.revenue;
      rt.orders += st.orders;
      rt.totalStores += 1;
      regionTotals.set(st.region, rt);
    }

    const regionSkuAgg = new Map<
      string,
      {
        rev: number;
        qty: number;
        orders: number;
        activeStores: number;
        bucketRev: [number, number, number, number, number];
      }
    >();
    const storeSkuFact = new Map<string, PSFact>();

    for (const f of psFacts.values()) {
      if (f.productId !== targetProductId) continue;
      storeSkuFact.set(f.storeKey, f);
      let rs = regionSkuAgg.get(f.region);
      if (!rs) {
        rs = { rev: 0, qty: 0, orders: 0, activeStores: 0, bucketRev: [0, 0, 0, 0, 0] };
        regionSkuAgg.set(f.region, rs);
      }
      rs.rev += f.revenue;
      rs.qty += f.qty;
      rs.orders += f.orders;
      rs.activeStores += 1;
      for (let b = 0; b < 5; b++) rs.bucketRev[b] += f.bucketRev[b];
    }

    const regions: ProductRegionAllocationItem[] = Array.from(regionTotals.entries())
      .map(([regionName, rt]) => {
        const rs = regionSkuAgg.get(regionName) || {
          rev: 0,
          qty: 0,
          orders: 0,
          activeStores: 0,
          bucketRev: [0, 0, 0, 0, 0] as [number, number, number, number, number],
        };
        const revShareOfRegionPct = rt.rev > 0 ? (rs.rev / rt.rev) * 100 : 0;
        const demandIndex =
          networkAvgSharePct > 0 ? revShareOfRegionPct / networkAvgSharePct : 0;
        const orderReachPct = rt.orders > 0 ? (rs.orders / rt.orders) * 100 : 0;
        const coveragePct = rt.totalStores > 0 ? (rs.activeStores / rt.totalStores) * 100 : 0;
        const momentumPct = computeMomentum(rs.bucketRev);

        let action: ProductRegionAllocationItem['action'] = 'Maintain';
        let suggestedChange = 'Keep Same';
        let reason = '';

        if (demandIndex >= 1.12 || (demandIndex >= 1.0 && momentumPct >= 5)) {
          action = 'Allocate More';
          suggestedChange = demandIndex >= 1.3 ? '+25% to +35% Stock' : '+15% to +25% Stock';
          reason = `Sells ${demandIndex.toFixed(2)}× stronger than average here (${revShareOfRegionPct.toFixed(2)}% of region sales, ${orderReachPct.toFixed(1)}% of bills across ${rs.activeStores}/${rt.totalStores} stores). Send more stock to this region first.`;
        } else if (demandIndex <= 0.82 || rs.activeStores === 0) {
          action = 'Allocate Less';
          suggestedChange = rs.rev === 0 ? 'Keep Minimal / Test Only' : '-20% to -35% Stock';
          reason =
            rs.rev === 0
              ? `Zero sales across all ${rt.totalStores} stores in ${regionName}. Only send small test stock.`
              : `Sells slower here (${demandIndex.toFixed(2)}× average, ${revShareOfRegionPct.toFixed(2)}% of region sales, ${orderReachPct.toFixed(1)}% of bills). Move extra stock to stronger regions.`;
        } else {
          action = 'Maintain';
          suggestedChange = 'Keep Steady (+/-5%)';
          reason = `Steady demand (${demandIndex.toFixed(2)}× average, stocked in ${coveragePct.toFixed(0)}% of stores). Keep normal supply going.`;
        }

        return {
          region: regionName,
          action,
          demandIndex,
          revenue: rs.rev,
          quantity: rs.qty,
          orders: rs.orders,
          revenueShareOfRegionPct: revShareOfRegionPct,
          orderReachPct,
          activeStores: rs.activeStores,
          totalStoresInRegion: rt.totalStores,
          coveragePct,
          momentumPct,
          suggestedChange,
          reason,
        };
      })
      .sort((a, b) => b.demandIndex - a.demandIndex);

    // Store-level allocation across all stores (or filtered region if provided)
    const regionActionMap = new Map(regions.map((r) => [r.region, r.action]));
    const scopedStores = Array.from(storeMap.values()).filter(
      (s) => !params.region || params.region === 'ALL' || s.region === params.region,
    );
    const avgStoreTotalRevenue =
      scopedStores.length > 0
        ? scopedStores.reduce((a, s) => a + s.revenue, 0) / scopedStores.length
        : 0;

    const allStoreAllocations: ProductStoreAllocationItem[] = scopedStores.map((st) => {
      const f = storeSkuFact.get(st.storeKey);
      const rev = f?.revenue || 0;
      const qty = f?.qty || 0;
      const orders = f?.orders || 0;
      const skuShareOfStorePct = st.revenue > 0 ? (rev / st.revenue) * 100 : 0;
      const demandIndex =
        networkAvgSharePct > 0 ? skuShareOfStorePct / networkAvgSharePct : 0;
      const orderReachPct = st.orders > 0 ? (orders / st.orders) * 100 : 0;
      const momentumPct = f ? computeMomentum(f.bucketRev) : 0;
      const gross = rev + (f?.discount || 0);
      const discountRatePct = gross > 0 ? ((f?.discount || 0) / gross) * 100 : 0;
      const voidRatePct = rev + (f?.voidAmt || 0) > 0 ? ((f?.voidAmt || 0) / (rev + (f?.voidAmt || 0))) * 100 : 0;

      if (!f) {
        const strongRegion = regionActionMap.get(st.region) !== 'Allocate Less';
        const isHighTraffic = st.revenue >= avgStoreTotalRevenue * 0.9;
        if (strongRegion && isHighTraffic) {
          return {
            storeKey: st.storeKey,
            storeCode: st.storeCode,
            storeName: st.storeName,
            region: st.region,
            action: 'Launch Here',
            demandIndex: 0,
            revenue: 0,
            quantity: 0,
            orders: 0,
            skuShareOfStorePct: 0,
            orderReachPct: 0,
            storeTotalRevenue: st.revenue,
            momentumPct: 0,
            discountRatePct: 0,
            voidRatePct: 0,
            suggestedChange: 'Try Starter Stock',
            reason: `Busy store in ${st.region} that has not sold this item yet — good store to try stocking it.`,
          };
        }
        return {
          storeKey: st.storeKey,
          storeCode: st.storeCode,
          storeName: st.storeName,
          region: st.region,
          action: 'Stock Less',
          demandIndex: 0,
          revenue: 0,
          quantity: 0,
          orders: 0,
          skuShareOfStorePct: 0,
          orderReachPct: 0,
          storeTotalRevenue: st.revenue,
          momentumPct: 0,
          discountRatePct: 0,
          voidRatePct: 0,
          suggestedChange: 'Hold Back Stock',
          reason: `No sales at this store yet; send stock to busier stores first.`,
        };
      }

      if (demandIndex >= 1.15 || (demandIndex >= 0.95 && momentumPct >= 6)) {
        const boost = demandIndex >= 1.45 ? '+30% to +40%' : '+15% to +25%';
        return {
          storeKey: st.storeKey,
          storeCode: st.storeCode,
          storeName: st.storeName,
          region: st.region,
          action: 'Stock More',
          demandIndex,
          revenue: rev,
          quantity: qty,
          orders,
          skuShareOfStorePct,
          orderReachPct,
          storeTotalRevenue: st.revenue,
          momentumPct,
          discountRatePct,
          voidRatePct,
          suggestedChange: `Send ${boost} More`,
          reason: `Sells ${demandIndex.toFixed(2)}× better than average here (${skuShareOfStorePct.toFixed(2)}% of store sales, ${orderReachPct.toFixed(1)}% of bills)${momentumPct >= 4 ? ` and grew +${momentumPct.toFixed(1)}% recently` : ''}. Send more stock here.`,
        };
      }

      if (demandIndex <= 0.7 || (demandIndex <= 0.85 && (momentumPct <= -6 || discountRatePct >= 18))) {
        const cut = demandIndex <= 0.45 ? '-35% to -50%' : '-20% to -30%';
        return {
          storeKey: st.storeKey,
          storeCode: st.storeCode,
          storeName: st.storeName,
          region: st.region,
          action: 'Stock Less',
          demandIndex,
          revenue: rev,
          quantity: qty,
          orders,
          skuShareOfStorePct,
          orderReachPct,
          storeTotalRevenue: st.revenue,
          momentumPct,
          discountRatePct,
          voidRatePct,
          suggestedChange: `Send ${cut} Less`,
          reason: `Slow demand here (${demandIndex.toFixed(2)}× average, ${orders} bills, ${skuShareOfStorePct.toFixed(2)}% of store sales)${discountRatePct >= 15 ? ` with ${discountRatePct.toFixed(1)}% discounts` : ''}. Cut stock here and move it to stronger stores.`,
        };
      }

      return {
        storeKey: st.storeKey,
        storeCode: st.storeCode,
        storeName: st.storeName,
        region: st.region,
        action: 'Maintain',
        demandIndex,
        revenue: rev,
        quantity: qty,
        orders,
        skuShareOfStorePct,
        orderReachPct,
        storeTotalRevenue: st.revenue,
        momentumPct,
        discountRatePct,
        voidRatePct,
        suggestedChange: 'Keep Same',
        reason: `Normal steady sales (${demandIndex.toFixed(2)}× average, ${orderReachPct.toFixed(1)}% of bills). Keep current stock level.`,
      };
    });

    const storesMore = allStoreAllocations
      .filter((s) => s.action === 'Stock More' || s.action === 'Launch Here')
      .sort((a, b) => {
        if (a.action === 'Stock More' && b.action !== 'Stock More') return -1;
        if (b.action === 'Stock More' && a.action !== 'Stock More') return 1;
        return b.demandIndex !== a.demandIndex
          ? b.demandIndex - a.demandIndex
          : b.storeTotalRevenue - a.storeTotalRevenue;
      })
      .slice(0, 30);

    const storesLess = allStoreAllocations
      .filter((s) => s.action === 'Stock Less')
      .sort((a, b) => {
        // Active weak performers first (so user sees where stock is currently trapped), then zero-sales low-traffic stores
        if (a.revenue > 0 && b.revenue === 0) return -1;
        if (b.revenue > 0 && a.revenue === 0) return 1;
        return a.demandIndex - b.demandIndex;
      })
      .slice(0, 30);

    return {
      mode: 'product',
      productView: {
        productId: targetProductId,
        productName: meta?.name || targetProductId,
        category: meta?.category || 'Uncategorized',
        subCategory: meta?.subCategory || 'Uncategorized',
        brand: meta?.brand || 'Unbranded',
        unit: meta?.unit || 'Unit',
        networkRevenue: netTotals.rev,
        networkQuantity: netTotals.qty,
        networkOrders: netTotals.orders,
        networkAvgSharePct,
        activeStores: netTotals.stores,
        totalStores: storeMap.size,
        regions,
        storesMore,
        storesLess,
      },
    };
  }

  getTimingAnalysis(filter: ScopeFilter = {}): TimingAnalysisResponse {
    const norm = normalizeScopeFilter(filter);
    const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dateMap = new Map<string, { revenue: number; quantity: number; orders: number }>();
    const weekdayDateCounts = new Map<number, Set<string>>();
    const weekdayMap = new Map<number, { revenue: number; quantity: number; orders: number }>();
    const hourMap = new Map<number, { revenue: number; quantity: number; orders: number }>();
    const heatmapMap = new Map<string, { revenue: number; orders: number }>();

    for (let w = 0; w < 7; w++) {
      weekdayMap.set(w, { revenue: 0, quantity: 0, orders: 0 });
      weekdayDateCounts.set(w, new Set());
    }
    for (let h = 0; h < 24; h++) {
      hourMap.set(h, { revenue: 0, quantity: 0, orders: 0 });
    }

    for (const slice of this.slices.values()) {
      for (const d of slice.dailyStoreStats.values()) {
        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        if (!matchesScope(d.region, d.storeKey, norm)) continue;
        const ex = dateMap.get(d.date);
        if (ex) {
          ex.revenue += d.revenue;
          ex.quantity += d.qty;
          ex.orders += d.orders;
        } else {
          dateMap.set(d.date, { revenue: d.revenue, quantity: d.qty, orders: d.orders });
        }
        const wd = getWeekdayInfo(d.date);
        weekdayDateCounts.get(wd.index)?.add(d.date);
      }

      for (const t of slice.timingStats.values()) {
        if (!matchesDate(t.date, norm.startDate, norm.endDate)) continue;
        if (!matchesScope(t.region, t.storeKey, norm)) continue;
        const wd = weekdayMap.get(t.weekdayIndex);
        if (wd) {
          wd.revenue += t.revenue;
          wd.quantity += t.qty;
          wd.orders += t.orders;
        }
        const hr = hourMap.get(t.hour);
        if (hr) {
          hr.revenue += t.revenue;
          hr.quantity += t.qty;
          hr.orders += t.orders;
        }
        const hk = `${t.weekdayIndex}\x1f${t.hour}`;
        const hm = heatmapMap.get(hk);
        if (hm) {
          hm.revenue += t.revenue;
          hm.orders += t.orders;
        } else {
          heatmapMap.set(hk, { revenue: t.revenue, orders: t.orders });
        }
      }
    }

    const byDate = Array.from(dateMap.entries())
      .map(([date, d]) => ({
        date,
        weekday: getWeekdayInfo(date).label,
        revenue: d.revenue,
        quantity: d.quantity,
        orders: d.orders,
        avgOrderValue: d.orders > 0 ? d.revenue / d.orders : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const byWeekday = Array.from(weekdayMap.entries()).map(([weekdayIndex, v]) => {
      const daysObserved = Math.max(1, weekdayDateCounts.get(weekdayIndex)?.size || 1);
      return {
        weekdayIndex,
        weekday: WEEKDAYS[weekdayIndex],
        revenue: v.revenue,
        quantity: v.quantity,
        orders: v.orders,
        avgDailyRevenue: v.revenue / daysObserved,
      };
    });

    const formatHour = (h: number) => {
      if (h === 0) return '12 AM';
      if (h < 12) return `${h} AM`;
      if (h === 12) return '12 PM';
      return `${h - 12} PM`;
    };

    const byHour = Array.from(hourMap.entries()).map(([hour, v]) => ({
      hour,
      label: formatHour(hour),
      revenue: v.revenue,
      quantity: v.quantity,
      orders: v.orders,
    }));

    const heatmap: TimingAnalysisResponse['heatmap'] = [];
    for (let w = 0; w < 7; w++) {
      for (let h = 0; h < 24; h++) {
        const v = heatmapMap.get(`${w}\x1f${h}`);
        heatmap.push({
          weekdayIndex: w,
          weekday: WEEKDAYS[w],
          hour: h,
          revenue: v?.revenue || 0,
          orders: v?.orders || 0,
        });
      }
    }

    const peakDate =
      byDate.length > 0
        ? [...byDate].sort((a, b) => b.revenue - a.revenue)[0]
        : null;
    const peakWeekday =
      byWeekday.some((w) => w.revenue > 0)
        ? [...byWeekday].sort((a, b) => b.revenue - a.revenue)[0]
        : null;
    const peakHour =
      byHour.some((h) => h.revenue > 0)
        ? [...byHour].sort((a, b) => b.revenue - a.revenue)[0]
        : null;

    return {
      dateRange:
        byDate.length > 0
          ? { min: byDate[0].date, max: byDate[byDate.length - 1].date }
          : null,
      peakDate: peakDate
        ? { date: peakDate.date, revenue: peakDate.revenue, orders: peakDate.orders }
        : null,
      peakWeekday: peakWeekday
        ? { weekday: peakWeekday.weekday, revenue: peakWeekday.revenue, orders: peakWeekday.orders }
        : null,
      peakHour: peakHour
        ? { hour: peakHour.hour, label: peakHour.label, revenue: peakHour.revenue, orders: peakHour.orders }
        : null,
      byDate,
      byWeekday,
      byHour,
      heatmap,
    };
  }

  getDataChecks(params: {
    region?: string | string[];
    store?: string | string[];
    startDate?: string;
    endDate?: string;
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    issueCode?: string;
    discountThresholdPct?: number;
    flagScientificBarcodes?: boolean;
  }): DataChecksResponse {
    const discountThresholdPct = Math.min(Math.max(params.discountThresholdPct ?? 25, 1), 95);
    const flagScientificBarcodes = params.flagScientificBarcodes ?? true;
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    const catList = toMultiList(params.category);
    const subCatList = toMultiList(params.subCategory);
    const catFilter = catList.length === 1 ? catList[0] : null;
    const subCatFilter = subCatList.length === 1 ? subCatList[0] : null;
    const requestedIssueCode =
      params.issueCode && params.issueCode !== 'ALL' ? params.issueCode : null;

    let totalRowsAudited = 0;
    const counts = new Map<string, IssueBucket>();
    const samples: DataIssueSample[] = [];
    const scopedProductIds = new Set<string>();

    // Aggregate cross-file product metadata consistency
    const mergedProdConsistency = new Map<
      string,
      {
        productName: string;
        category: string;
        subCategory: string;
        names: Set<string>;
        categories: Set<string>;
        units: Set<string>;
        barcodes: Set<string>;
        mrps: Set<number>;
        occurrences: number;
      }
    >();

    const isGlobalScope = !norm.region && !norm.store;
    const hasCatFilter = Boolean(catFilter || subCatFilter);

    for (const slice of this.slices.values()) {
      if (!norm.hasDateFilter) {
        for (const st of slice.stores.values()) {
          if (matchesScope(st.region, st.storeKey, norm)) {
            totalRowsAudited += st.lineCount;
          }
        }
      } else {
        for (const d of slice.dailyStoreStats.values()) {
          if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
          if (matchesScope(d.region, d.storeKey, norm)) {
            totalRowsAudited += d.lineCount;
          }
        }
      }

      if (!isGlobalScope || norm.hasDateFilter) {
        const dps = slice.dailyPS;
        const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
        for (let i = 0; i < dps.length; i++) {
          const dIdx = dps.dateIdx[i];
          if (dIdx < 0) {
            if (norm.hasDateFilter) continue;
          } else if (!dateAllowed[dIdx]) {
            continue;
          }
          if (!storeAllowed[dps.storeIdx[i]]) continue;
          scopedProductIds.add(dps.productDict[dps.prodIdx[i]]);
        }
      }

      if (isGlobalScope && !hasCatFilter) {
        if (!norm.hasDateFilter) {
          for (const [code, bucket] of slice.dataIssues.counts.entries()) {
            if (code === 'SCIENTIFIC_BARCODE' && !flagScientificBarcodes) continue;
            if (code === 'EXCESSIVE_DISCOUNT') continue;
            const ex = counts.get(code) || { count: 0, affectedRevenue: 0 };
            ex.count += bucket.count;
            ex.affectedRevenue += bucket.affectedRevenue;
            counts.set(code, ex);
          }
        } else {
          for (const [dateKey, bucketMap] of slice.dataIssues.countsByDate.entries()) {
            if (dateKey === '__NO_DATE__' || !matchesDate(dateKey, norm.startDate, norm.endDate)) {
              continue;
            }
            for (const [code, bucket] of bucketMap.entries()) {
              if (code === 'SCIENTIFIC_BARCODE' && !flagScientificBarcodes) continue;
              if (code === 'EXCESSIVE_DISCOUNT') continue;
              const ex = counts.get(code) || { count: 0, affectedRevenue: 0 };
              ex.count += bucket.count;
              ex.affectedRevenue += bucket.affectedRevenue;
              counts.set(code, ex);
            }
          }
        }
      }

      const maxSampleLimit = requestedIssueCode ? 2500 : 1200;

      for (const s of slice.dataIssues.samples) {
        if (s.issueCode === 'SCIENTIFIC_BARCODE' && !flagScientificBarcodes) continue;
        if (s.issueCode === 'EXCESSIVE_DISCOUNT') continue;
        if (norm.hasDateFilter && !matchesDate(s.orderDate || '', norm.startDate, norm.endDate))
          continue;
        if (norm.region && s.region !== norm.region) continue;
        if (
          norm.store &&
          !(s.storeKey && s.storeKey === norm.store) &&
          !norm.store.endsWith(`||${s.storeName}`)
        ) {
          continue;
        }
        if (catFilter && (s.category || 'Uncategorized') !== catFilter) continue;
        if (subCatFilter && (s.subCategory || 'Uncategorized') !== subCatFilter) continue;

        if (!isGlobalScope || hasCatFilter) {
          const ex = counts.get(s.issueCode) || { count: 0, affectedRevenue: 0 };
          ex.count += 1;
          counts.set(s.issueCode, ex);
        }
        if (
          (!requestedIssueCode || s.issueCode === requestedIssueCode) &&
          samples.length < maxSampleLimit
        ) {
          samples.push(s);
        }
      }

      for (const hd of slice.dataIssues.highDiscountRows) {
        if (hd.discountPct < discountThresholdPct) continue;
        if (
          norm.hasDateFilter &&
          !matchesDate(hd.sample.orderDate || '', norm.startDate, norm.endDate)
        ) {
          continue;
        }
        if (norm.region && hd.sample.region !== norm.region) continue;
        if (
          norm.store &&
          !(hd.sample.storeKey && hd.sample.storeKey === norm.store) &&
          !norm.store.endsWith(`||${hd.sample.storeName}`)
        ) {
          continue;
        }
        if (catFilter && (hd.sample.category || 'Uncategorized') !== catFilter) continue;
        if (subCatFilter && (hd.sample.subCategory || 'Uncategorized') !== subCatFilter) continue;

        const ex = counts.get('EXCESSIVE_DISCOUNT') || { count: 0, affectedRevenue: 0 };
        ex.count += 1;
        ex.affectedRevenue += hd.revenue;
        counts.set('EXCESSIVE_DISCOUNT', ex);
        if (
          (!requestedIssueCode || requestedIssueCode === 'EXCESSIVE_DISCOUNT') &&
          samples.length < maxSampleLimit
        ) {
          samples.push(hd.sample);
        }
      }

      for (const [pid, meta] of slice.products.entries()) {
        if ((!isGlobalScope || norm.hasDateFilter) && !scopedProductIds.has(pid)) continue;
        if (catFilter && (meta.category || 'Uncategorized') !== catFilter) continue;
        if (subCatFilter && (meta.subCategory || 'Uncategorized') !== subCatFilter) continue;

        let entry = mergedProdConsistency.get(pid);
        if (!entry) {
          entry = {
            productName: meta.name || pid,
            category: meta.category || 'Uncategorized',
            subCategory: meta.subCategory || 'Uncategorized',
            names: new Set(),
            categories: new Set(),
            units: new Set(),
            barcodes: new Set(),
            mrps: new Set(),
            occurrences: 0,
          };
          mergedProdConsistency.set(pid, entry);
        }
        meta.namesSeen.forEach((v) => entry!.names.add(v));
        meta.categoriesSeen.forEach((v) => entry!.categories.add(v));
        meta.unitsSeen.forEach((v) => entry!.units.add(v));
        meta.barcodesSeen.forEach((v) => entry!.barcodes.add(v));
        meta.mrpsSeen.forEach((v) => entry!.mrps.add(v));
        entry.occurrences += meta.occurrences;
      }
    }

    const inconsistentProducts: DataChecksResponse['inconsistentProducts'] = [];
    for (const [productId, c] of mergedProdConsistency.entries()) {
      if (c.names.size > 1) {
        inconsistentProducts.push({
          productId,
          productName: c.productName,
          category: c.category,
          subCategory: c.subCategory,
          issueType: 'Different Product Names',
          values: Array.from(c.names).slice(0, 4),
          occurrences: c.occurrences,
        });
      }
      if (c.categories.size > 1) {
        inconsistentProducts.push({
          productId,
          productName: c.productName,
          category: c.category,
          subCategory: c.subCategory,
          issueType: 'Different Categories',
          values: Array.from(c.categories).slice(0, 4),
          occurrences: c.occurrences,
        });
      }
      if (c.units.size > 1) {
        inconsistentProducts.push({
          productId,
          productName: c.productName,
          category: c.category,
          subCategory: c.subCategory,
          issueType: 'Different Units (Kg/Piece)',
          values: Array.from(c.units).slice(0, 4),
          occurrences: c.occurrences,
        });
      }
      if (c.mrps.size > 1) {
        const vals = Array.from(c.mrps).sort((a, b) => a - b);
        const minM = vals[0];
        const maxM = vals[vals.length - 1];
        if (minM > 0 && (maxM - minM) / minM > 0.15) {
          inconsistentProducts.push({
            productId,
            productName: c.productName,
            category: c.category,
            subCategory: c.subCategory,
            issueType: 'MRP Change (>15%)',
            values: vals.slice(0, 4).map((v) => v.toFixed(2)),
            occurrences: c.occurrences,
          });
        }
      }
    }

    if (inconsistentProducts.length > 0) {
      counts.set('INCONSISTENT_METADATA', {
        count: inconsistentProducts.length,
        affectedRevenue: 0,
      });
    }

    const categories: DataIssueCategorySummary[] = Object.entries(ISSUE_CATALOG)
      .map(([issueCode, meta]) => {
        const b = counts.get(issueCode);
        return {
          issueCode,
          label: meta.label,
          description: meta.description,
          severity: meta.severity,
          count: b?.count || 0,
          affectedRevenue: b?.affectedRevenue || 0,
        };
      })
      .sort((a, b) => b.count - a.count);

    let criticalCount = 0;
    let warningCount = 0;
    let infoCount = 0;
    let totalIssuesFound = 0;
    for (const c of categories) {
      totalIssuesFound += c.count;
      if (c.severity === 'critical') criticalCount += c.count;
      else if (c.severity === 'warning') warningCount += c.count;
      else infoCount += c.count;
    }

    const cleanRowRatePct =
      totalRowsAudited > 0
        ? Math.max(
            0,
            ((totalRowsAudited - Math.min(totalRowsAudited, criticalCount + warningCount)) /
              totalRowsAudited) *
              100,
          )
        : 100;

    return {
      totalRowsAudited,
      totalIssuesFound,
      criticalCount,
      warningCount,
      infoCount,
      cleanRowRatePct,
      discountThresholdPct,
      categories,
      inconsistentProducts: inconsistentProducts.slice(0, 1000),
      samples,
    };
  }

  getCoverDaysRequirement(params: {
    region?: string | string[];
    store?: string | string[];
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    startDate?: string;
    endDate?: string;
    productId?: string;
    coverDays?: number;
    limit?: number;
  }): CoverDaysRequirementResponse {
    const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
    const norm = normalizeScopeFilter({
      region: params.region,
      store: params.store,
      category: params.category,
      subCategory: params.subCategory,
      division: params.division,
      includeIgnored: params.includeIgnored,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    const limit = Math.min(1000, Math.max(10, params.limit ?? 300));

    const computeBucketMomentumPct = (buckets: [number, number, number, number, number]): number => {
      const nonZero = buckets.filter((v) => v > 0);
      if (nonZero.length < 2) return 0;
      const meanY = buckets.reduce((a, b) => a + b, 0) / 5;
      if (meanY <= 0) return 0;
      let num = 0;
      for (let i = 0; i < 5; i++) {
        num += (i - 2) * (buckets[i] - meanY);
      }
      const slopePerBucket = num / 10;
      const rawPct = ((slopePerBucket * 4) / meanY) * 100;
      return Math.max(-28, Math.min(35, rawPct));
    };

    const storeMap = new Map<string, StoreMeta>();
    const prodMeta = new Map<string, ProductMeta>();
    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        if (!storeMap.has(st.storeKey)) {
          storeMap.set(st.storeKey, { ...st });
        }
      }
      for (const [pid, meta] of slice.products.entries()) {
        if (!prodMeta.has(pid)) prodMeta.set(pid, meta);
      }
    }

    const isSingleStore = Boolean(norm.store);
    const targetStoreMeta = isSingleStore ? storeMap.get(norm.store!) : undefined;
    const selectedStoreKey = isSingleStore && targetStoreMeta ? targetStoreMeta.storeKey : 'ALL';
    const selectedStoreName =
      isSingleStore && targetStoreMeta
        ? `${targetStoreMeta.storeName}${targetStoreMeta.storeCode ? ` (${targetStoreMeta.storeCode})` : ''}`
        : norm.region
          ? `All ${norm.region} Stores`
          : 'All Stores (Network)';
    const selectedRegion =
      isSingleStore && targetStoreMeta
        ? targetStoreMeta.region
        : norm.region
          ? norm.region
          : 'ALL';

    const scopedDates = new Set<string>();
    for (const slice of this.slices.values()) {
      for (const d of slice.dailyStoreStats.values()) {
        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        if (!matchesScope(d.region, d.storeKey, norm)) continue;
        scopedDates.add(d.date);
      }
    }

    const sortedDates = Array.from(scopedDates).sort();
    const observedDays = Math.max(1, sortedDates.length);
    const minDate = sortedDates[0] || '';
    const maxDate = sortedDates[sortedDates.length - 1] || '';
    const minEpoch = minDate ? isoToEpochDay(minDate) : 0;
    const maxEpoch = maxDate ? isoToEpochDay(maxDate) : 0;
    const spanDays = Math.max(1, maxEpoch - minEpoch + 1);
    const globalDateToIdx = new Map<string, number>();
    sortedDates.forEach((dt, idx) => globalDateToIdx.set(dt, idx));

    interface MergedPS {
      storeKey: string;
      storeName: string;
      storeCode: string;
      region: string;
      productId: string;
      revenue: number;
      qty: number;
      orders: number;
      dateWords: number[];
      bucketRev: [number, number, number, number, number];
    }

    const mergedPS = new Map<string, MergedPS>();

    for (const slice of this.slices.values()) {
      const dps = slice.dailyPS;
      const { dateAllowed, storeAllowed } = buildDpsMasks(dps, norm);
      const bucketIdxByDIdx = new Int8Array(dps.dateDict.length);
      const globalIdxByDIdx = new Int32Array(dps.dateDict.length);
      for (let di = 0; di < dps.dateDict.length; di++) {
        const iso = dps.dateDict[di];
        if (!dateAllowed[di]) {
          bucketIdxByDIdx[di] = -1;
          globalIdxByDIdx[di] = -1;
        } else {
          const dayOffset = Math.max(0, isoToEpochDay(iso) - minEpoch);
          bucketIdxByDIdx[di] = Math.min(4, Math.floor((dayOffset * 5) / spanDays));
          globalIdxByDIdx[di] = globalDateToIdx.get(iso) ?? -1;
        }
      }

      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }
        const sIdx = dps.storeIdx[i];
        if (!storeAllowed[sIdx]) continue;
        const storeKey = dps.storeDict[sIdx];
        const regName = dps.regionDict[sIdx];
        const productId = dps.productDict[dps.prodIdx[i]];
        const key = isSingleStore ? `${storeKey}\x1f${productId}` : `ALL\x1f${productId}`;
        const stInfo = storeMap.get(storeKey);
        let acc = mergedPS.get(key);
        if (!acc) {
          acc = {
            storeKey: isSingleStore ? storeKey : 'ALL',
            storeName: isSingleStore ? stInfo?.storeName || storeKey : selectedStoreName,
            storeCode: isSingleStore ? stInfo?.storeCode || '' : 'ALL',
            region: isSingleStore ? regName : selectedRegion,
            productId,
            revenue: 0,
            qty: 0,
            orders: 0,
            dateWords: [],
            bucketRev: [0, 0, 0, 0, 0],
          };
          mergedPS.set(key, acc);
        }
        const rev = dps.revenue[i];
        acc.revenue += rev;
        acc.qty += dps.qty[i];
        acc.orders += dps.orders[i];
        if (dIdx >= 0) {
          const gIdx = globalIdxByDIdx[dIdx];
          if (gIdx >= 0) markDateBit(acc.dateWords, gIdx);
          const b = bucketIdxByDIdx[dIdx];
          if (b >= 0) acc.bucketRev[b] += rev;
        }
      }
    }

    const isWeightOrVolumeUnit = (unit: string): boolean => {
      const u = unit.toLowerCase();
      return (
        u.includes('kilo') ||
        u === 'kg' ||
        u.includes('gram') ||
        u === 'gm' ||
        u === 'g' ||
        u.includes('lit') ||
        u === 'ml' ||
        u === 'l'
      );
    };

    const roundOrderQty = (raw: number, unit: string): number => {
      if (raw <= 0) return 0;
      if (isWeightOrVolumeUnit(unit)) {
        return Number(raw.toFixed(2));
      }
      return Math.ceil(raw);
    };

    const formatQtyInline = (val: number, unit: string): string => {
      const u = unit.toLowerCase();
      const shortU = u === 'kilogram' ? 'kg' : u === 'piece' ? 'pcs' : unit || 'units';
      const decimals = isWeightOrVolumeUnit(unit) ? 2 : val % 1 === 0 ? 0 : 1;
      return `${val.toFixed(decimals)} ${shortU}`;
    };

    const items: CoverDaysProductItem[] = [];
    for (const rec of mergedPS.values()) {
      if (rec.qty <= 0 && rec.revenue <= 0) continue;
      const meta = prodMeta.get(rec.productId);
      const unit = meta?.unit || 'Unit';
      const productName = meta?.name || rec.productId;
      const activeSellingDays = Math.max(1, Math.min(observedDays, countMaskBits(rec.dateWords) || 1));
      const dailyAvgQty = rec.qty / observedDays;
      const activeDayAvgQty = rec.qty / activeSellingDays;
      const avgPricePerUnit = rec.qty > 0 ? rec.revenue / rec.qty : 0;

      const momentumPct = computeBucketMomentumPct(rec.bucketRev);
      const trendFactor = Math.max(0.75, Math.min(1.3, 1 + (momentumPct / 100) * 0.45));
      const trend: ForecastTrendLabel =
        momentumPct >= 5 ? 'Growing' : momentumPct <= -5 ? 'Softening' : 'Stable';

      const baseRequiredQty = dailyAvgQty * coverDays;
      const performanceRequiredQty = dailyAvgQty * trendFactor * coverDays;

      // Variability safety buffer: steady daily items ~8-11%, intermittent/fast-growing items up to 28%
      const activeRatio = Math.min(1, activeSellingDays / Math.max(1, observedDays));
      const safetyBufferPct = Math.round(
        Math.max(8, Math.min(28, 8 + (1 - activeRatio) * 14 + (momentumPct > 10 ? 5 : 0))),
      );
      const safetyBufferQty = performanceRequiredQty * (safetyBufferPct / 100);
      const recommendedOrderQty = roundOrderQty(performanceRequiredQty + safetyBufferQty, unit);

      const baseStockValue = baseRequiredQty * avgPricePerUnit;
      const estimatedStockValue = recommendedOrderQty * avgPricePerUnit;

      const paceLabel =
        trend === 'Growing'
          ? `going up (+${momentumPct.toFixed(1)}%)`
          : trend === 'Softening'
            ? `slowing down (${momentumPct.toFixed(1)}%)`
            : `steady (${momentumPct >= 0 ? '+' : ''}${momentumPct.toFixed(1)}%)`;

      const replenishmentNote = `Sold ${formatQtyInline(rec.qty, unit)} in ${observedDays} days (active on ${activeSellingDays} days, about ${formatQtyInline(dailyAvgQty, unit)}/day) at ${rec.storeName}. Sales are ${paceLabel}, so ${coverDays}-day normal need is ${formatQtyInline(baseRequiredQty, unit)}, adjusted to ${formatQtyInline(performanceRequiredQty, unit)}. With a ${safetyBufferPct}% safety buffer (${formatQtyInline(safetyBufferQty, unit)}) for ups and downs, you need ${formatQtyInline(recommendedOrderQty, unit)} for ${coverDays} days.`;

      items.push({
        productId: rec.productId,
        productName,
        category: meta?.category || 'Uncategorized',
        subCategory: meta?.subCategory || 'Uncategorized',
        brand: meta?.brand || 'Unbranded',
        unit,
        storeKey: rec.storeKey,
        storeName: rec.storeName,
        storeCode: rec.storeCode,
        region: rec.region,
        observedDays,
        activeSellingDays,
        observedQuantity: rec.qty,
        observedRevenue: rec.revenue,
        observedOrders: rec.orders,
        avgPricePerUnit,
        dailyAvgQty,
        activeDayAvgQty,
        momentumPct,
        trendFactor,
        trend,
        baseRequiredQty,
        performanceRequiredQty,
        safetyBufferPct,
        safetyBufferQty,
        recommendedOrderQty,
        baseStockValue,
        estimatedStockValue,
        replenishmentNote,
      });
    }

    items.sort((a, b) => b.estimatedStockValue - a.estimatedStockValue);

    let totalBaseQty = 0;
    let totalRecommendedQty = 0;
    let totalEstimatedValue = 0;
    let growingCount = 0;
    let stableCount = 0;
    let softeningCount = 0;
    for (const it of items) {
      totalBaseQty += it.baseRequiredQty;
      totalRecommendedQty += it.recommendedOrderQty;
      totalEstimatedValue += it.estimatedStockValue;
      if (it.trend === 'Growing') growingCount += 1;
      else if (it.trend === 'Softening') softeningCount += 1;
      else stableCount += 1;
    }

    const selectedProduct =
      (params.productId ? items.find((p) => p.productId === params.productId) : items[0]) || null;

    // Build cover-days ladder comparing 7d, 15d, 30d, 45d, 60d, 90d + custom coverDays
    const horizonLadder: CoverDaysRequirementResponse['horizonLadder'] = [];
    if (selectedProduct) {
      const milestoneSet = new Set<number>([7, 15, 30, 45, 60, 90, coverDays]);
      const sortedMilestones = Array.from(milestoneSet).sort((a, b) => a - b);
      for (const d of sortedMilestones) {
        const bQty = selectedProduct.dailyAvgQty * d;
        const pQty = selectedProduct.dailyAvgQty * selectedProduct.trendFactor * d;
        const sQty = pQty * (selectedProduct.safetyBufferPct / 100);
        const totQty = roundOrderQty(pQty + sQty, selectedProduct.unit);
        horizonLadder.push({
          days: d,
          label: `${d}d`,
          isSelected: d === coverDays,
          baseQty: Number(bQty.toFixed(2)),
          performanceQty: Number(pQty.toFixed(2)),
          safetyBufferQty: Number(sQty.toFixed(2)),
          totalRequiredQty: totQty,
          estimatedValue: Number((totQty * selectedProduct.avgPricePerUnit).toFixed(2)),
        });
      }
    }

    return {
      coverDays,
      scopeLabel: selectedStoreName,
      selectedStoreKey,
      selectedStoreName,
      selectedRegion,
      observedDateRange: minDate ? { min: minDate, max: maxDate, days: observedDays } : null,
      summary: {
        totalProducts: items.length,
        totalBaseQty,
        totalRecommendedQty,
        totalEstimatedValue,
        growingCount,
        stableCount,
        softeningCount,
      },
      products: items.slice(0, limit),
      selectedProduct,
      horizonLadder,
    };
  }

  getStoreProductDemandIndex(filter: { startDate?: string; endDate?: string } = {}) {
    const norm = normalizeScopeFilter(filter);
    const cacheKey = `${this.dataVersion}|${norm.startDate || ''}|${norm.endDate || ''}`;
    const cached = this.demandIndexCache.get(cacheKey);
    if (cached) return cached;
    const value = this.computeStoreProductDemandIndex(norm);
    if (this.demandIndexCache.size >= 6) {
      const oldestKey = this.demandIndexCache.keys().next().value;
      if (oldestKey !== undefined) this.demandIndexCache.delete(oldestKey);
    }
    this.demandIndexCache.set(cacheKey, value);
    return value;
  }

  private computeStoreProductDemandIndex(norm: NormalizedScopeFilter): {
    hasData: boolean;
    pioDateRange: { min: string; max: string; days: number } | null;
    stores: Map<string, StoreMeta>;
    storeObservedDays: Map<string, number>;
    products: Map<string, ProductMeta>;
    demand: Map<
      string,
      {
        storeKey: string;
        storeCode: string;
        storeName: string;
        region: string;
        productId: string;
        observedDays: number;
        activeDays: number;
        observedQty: number;
        observedRevenue: number;
        observedOrders: number;
        dailyAvgQty: number;
        momentumPct: number;
        trendFactor: number;
        trend: ForecastTrendLabel;
        safetyBufferPct: number;
        avgPricePerUnit: number;
      }
    >;
  } {
    const stores = new Map<string, StoreMeta>();
    const products = new Map<string, ProductMeta>();
    const storeDates = new Map<string, Set<string>>();
    const allDates = new Set<string>();

    const computeBucketMomentumPct = (buckets: [number, number, number, number, number]): number => {
      const nonZero = buckets.filter((v) => v > 0);
      if (nonZero.length < 2) return 0;
      const meanY = buckets.reduce((a, b) => a + b, 0) / 5;
      if (meanY <= 0) return 0;
      let num = 0;
      for (let i = 0; i < 5; i++) {
        num += (i - 2) * (buckets[i] - meanY);
      }
      const slopePerBucket = num / 10;
      const rawPct = ((slopePerBucket * 4) / meanY) * 100;
      return Math.max(-28, Math.min(35, rawPct));
    };

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        const ex = stores.get(st.storeKey);
        if (ex) {
          if (!norm.hasDateFilter) {
            ex.revenue += st.revenue;
            ex.quantity += st.quantity;
            ex.orders += st.orders;
            ex.discount += st.discount;
            ex.voidAmount += st.voidAmount;
            ex.voidCount += st.voidCount;
            ex.lineCount += st.lineCount;
          }
        } else {
          stores.set(st.storeKey, norm.hasDateFilter ? {
            ...st,
            revenue: 0,
            quantity: 0,
            orders: 0,
            discount: 0,
            voidAmount: 0,
            voidCount: 0,
            lineCount: 0,
          } : { ...st });
        }
      }
      for (const [pid, meta] of slice.products.entries()) {
        if (!products.has(pid)) products.set(pid, meta);
      }
      for (const d of slice.dailyStoreStats.values()) {
        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        allDates.add(d.date);
        let sSet = storeDates.get(d.storeKey);
        if (!sSet) {
          sSet = new Set();
          storeDates.set(d.storeKey, sSet);
        }
        sSet.add(d.date);
        if (norm.hasDateFilter) {
          const ex = stores.get(d.storeKey);
          if (ex) {
            ex.revenue += d.revenue;
            ex.quantity += d.qty;
            ex.orders += d.orders;
            ex.discount += d.discount;
            ex.voidAmount += d.voidAmount;
            ex.voidCount += d.voidCount;
            ex.lineCount += d.lineCount;
          }
        }
      }
    }

    const sortedDates = Array.from(allDates).sort();
    const globalObservedDays = Math.max(1, sortedDates.length);
    const minEpoch = sortedDates.length > 0 ? isoToEpochDay(sortedDates[0]) : 0;
    const maxEpoch = sortedDates.length > 0 ? isoToEpochDay(sortedDates[sortedDates.length - 1]) : 0;
    const spanDays = Math.max(1, maxEpoch - minEpoch + 1);
    const globalDateToIdx = new Map<string, number>();
    sortedDates.forEach((dt, idx) => globalDateToIdx.set(dt, idx));

    const storeObservedDays = new Map<string, number>();
    for (const [sk, set] of storeDates.entries()) {
      storeObservedDays.set(sk, Math.max(1, set.size));
    }

    interface MergedPS {
      storeKey: string;
      region: string;
      productId: string;
      revenue: number;
      qty: number;
      orders: number;
      dateWords: number[];
      bucketRev: [number, number, number, number, number];
    }

    const merged = new Map<string, MergedPS>();

    for (const slice of this.slices.values()) {
      const dps = slice.dailyPS;
      const dateAllowed = new Uint8Array(dps.dateDict.length);
      const bucketIdxByDIdx = new Int8Array(dps.dateDict.length);
      const globalIdxByDIdx = new Int32Array(dps.dateDict.length);
      for (let di = 0; di < dps.dateDict.length; di++) {
        const iso = dps.dateDict[di];
        const ok = matchesDate(iso, norm.startDate, norm.endDate);
        dateAllowed[di] = ok ? 1 : 0;
        if (!ok) {
          bucketIdxByDIdx[di] = -1;
          globalIdxByDIdx[di] = -1;
        } else {
          const dayOffset = Math.max(0, isoToEpochDay(iso) - minEpoch);
          bucketIdxByDIdx[di] = Math.min(4, Math.floor((dayOffset * 5) / spanDays));
          globalIdxByDIdx[di] = globalDateToIdx.get(iso) ?? -1;
        }
      }

      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }
        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const region = dps.regionDict[sIdx];
        const productId = dps.productDict[dps.prodIdx[i]];
        const key = `${storeKey}\x1f${productId}`;
        let acc = merged.get(key);
        if (!acc) {
          acc = {
            storeKey,
            region,
            productId,
            revenue: 0,
            qty: 0,
            orders: 0,
            dateWords: [],
            bucketRev: [0, 0, 0, 0, 0],
          };
          merged.set(key, acc);
        }
        const rev = dps.revenue[i];
        acc.revenue += rev;
        acc.qty += dps.qty[i];
        acc.orders += dps.orders[i];
        if (dIdx >= 0) {
          const gIdx = globalIdxByDIdx[dIdx];
          if (gIdx >= 0) markDateBit(acc.dateWords, gIdx);
          const b = bucketIdxByDIdx[dIdx];
          if (b >= 0) acc.bucketRev[b] += rev;
        }
      }
    }

    const demand = new Map<
      string,
      {
        storeKey: string;
        storeCode: string;
        storeName: string;
        region: string;
        productId: string;
        observedDays: number;
        activeDays: number;
        observedQty: number;
        observedRevenue: number;
        observedOrders: number;
        dailyAvgQty: number;
        momentumPct: number;
        trendFactor: number;
        trend: ForecastTrendLabel;
        safetyBufferPct: number;
        avgPricePerUnit: number;
      }
    >();

    for (const [key, rec] of merged.entries()) {
      if (rec.qty <= 0 && rec.revenue <= 0) continue;
      const stMeta = stores.get(rec.storeKey);
      const obsDays = storeObservedDays.get(rec.storeKey) ?? globalObservedDays;
      const activeDays = Math.max(1, Math.min(obsDays, countMaskBits(rec.dateWords) || 1));
      const dailyAvgQty = rec.qty / obsDays;
      const momentumPct = computeBucketMomentumPct(rec.bucketRev);
      const trendFactor = Math.max(0.75, Math.min(1.3, 1 + (momentumPct / 100) * 0.45));
      const trend: ForecastTrendLabel =
        momentumPct >= 5 ? 'Growing' : momentumPct <= -5 ? 'Softening' : 'Stable';
      const activeRatio = Math.min(1, activeDays / Math.max(1, obsDays));
      const safetyBufferPct = Math.round(
        Math.max(8, Math.min(28, 8 + (1 - activeRatio) * 14 + (momentumPct > 10 ? 5 : 0))),
      );

      demand.set(key, {
        storeKey: rec.storeKey,
        storeCode: stMeta?.storeCode || '',
        storeName: stMeta?.storeName || rec.storeKey,
        region: rec.region,
        productId: rec.productId,
        observedDays: obsDays,
        activeDays,
        observedQty: rec.qty,
        observedRevenue: rec.revenue,
        observedOrders: rec.orders,
        dailyAvgQty,
        momentumPct,
        trendFactor,
        trend,
        safetyBufferPct,
        avgPricePerUnit: rec.qty > 0 ? rec.revenue / rec.qty : 0,
      });
    }

    return {
      hasData: this.slices.size > 0,
      pioDateRange:
        sortedDates.length > 0
          ? {
              min: sortedDates[0],
              max: sortedDates[sortedDates.length - 1],
              days: sortedDates.length,
            }
          : null,
      stores,
      storeObservedDays,
      products,
      demand,
    };
  }

  getAllStoreRefs(): Array<{
    storeKey: string;
    storeCode: string;
    storeName: string;
    region: string;
  }> {
    const map = new Map<
      string,
      { storeKey: string; storeCode: string; storeName: string; region: string }
    >();
    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        if (!map.has(st.storeKey)) {
          map.set(st.storeKey, {
            storeKey: st.storeKey,
            storeCode: st.storeCode,
            storeName: st.storeName,
            region: st.region,
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.region.localeCompare(b.region) || a.storeName.localeCompare(b.storeName),
    );
  }

  getMapRawStats(params: {
    region?: string | string[];
    store?: string | string[];
    startDate?: string;
    endDate?: string;
    category?: string | string[];
    subCategory?: string | string[];
    division?: string | string[];
    includeIgnored?: boolean;
    productId?: string;
  }): {
    hasData: boolean;
    dateRange: { min: string; max: string } | null;
    categories: string[];
    subCategories: string[];
    products: Array<{
      productId: string;
      name: string;
      category: string;
      subCategory: string;
      revenue: number;
    }>;
    productName: string | null;
    productUnit: string | null;
    isItemFiltered: boolean;
    stores: Array<{
      storeKey: string;
      storeCode: string;
      storeName: string;
      region: string;
      revenue: number;
      orders: number;
      quantity: number;
    }>;
  } {
    const norm = normalizeScopeFilter(params);
    const prodFilter = params.productId && params.productId !== 'ALL' ? params.productId : '';
    const isItemFiltered = Boolean(norm.hasCategoryFilter || prodFilter || !norm.includeIgnored);

    if (this.slices.size === 0) {
      return {
        hasData: false,
        dateRange: null,
        categories: [],
        subCategories: [],
        products: [],
        productName: null,
        productUnit: null,
        isItemFiltered,
        stores: [],
      };
    }

    const categoriesSet = new Set<string>();
    const subCategoriesSet = new Set<string>();
    const storeMetaMap = new Map<
      string,
      { storeKey: string; storeCode: string; storeName: string; region: string }
    >();
    const prodMetaMap = new Map<
      string,
      { productId: string; name: string; category: string; subCategory: string; unit: string; revenue: number }
    >();
    const storeAgg = new Map<string, { revenue: number; orders: number; quantity: number }>();

    let minDate = '';
    let maxDate = '';

    for (const slice of this.slices.values()) {
      for (const st of slice.stores.values()) {
        if (!matchesScope(st.region, st.storeKey, norm)) continue;
        if (!storeMetaMap.has(st.storeKey)) {
          storeMetaMap.set(st.storeKey, {
            storeKey: st.storeKey,
            storeCode: st.storeCode,
            storeName: st.storeName,
            region: st.region,
          });
        }
        if (!storeAgg.has(st.storeKey)) {
          storeAgg.set(st.storeKey, { revenue: 0, orders: 0, quantity: 0 });
        }
      }

      for (const p of slice.products.values()) {
        if (p.category) categoriesSet.add(p.category);
        if (norm.categories.length === 0 || norm.categories.includes(p.category)) {
          if (p.subCategory) subCategoriesSet.add(p.subCategory);
        }
        const existingP = prodMetaMap.get(p.productId);
        if (!existingP) {
          prodMetaMap.set(p.productId, {
            productId: p.productId,
            name: p.name,
            category: p.category,
            subCategory: p.subCategory,
            unit: p.unit || '',
            revenue: 0,
          });
        }
      }

      const dps = slice.dailyPS;
      const dateAllowed = new Uint8Array(dps.dateDict.length);
      for (let d = 0; d < dps.dateDict.length; d++) {
        dateAllowed[d] = matchesDate(dps.dateDict[d], norm.startDate, norm.endDate) ? 1 : 0;
      }

      for (let i = 0; i < dps.length; i++) {
        const dIdx = dps.dateIdx[i];
        if (dIdx >= 0 && !dateAllowed[dIdx]) continue;
        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const region = dps.regionDict[sIdx];
        if (!matchesScope(region, storeKey, norm)) continue;

        const productId = dps.productDict[dps.prodIdx[i]];
        const pMeta = slice.products.get(productId);
        const pOk = matchesProductMeta(pMeta, norm);

        if (pOk) {
          const pm = prodMetaMap.get(productId);
          if (pm) pm.revenue += dps.revenue[i];
        }

        const prodOk = !prodFilter || productId === prodFilter;
        if (!pOk || !prodOk) continue;

        if (dIdx >= 0) {
          const dt = dps.dateDict[dIdx];
          if (dt && (!minDate || dt < minDate)) minDate = dt;
          if (dt && (!maxDate || dt > maxDate)) maxDate = dt;
        }

        let acc = storeAgg.get(storeKey);
        if (!acc) {
          acc = { revenue: 0, orders: 0, quantity: 0 };
          storeAgg.set(storeKey, acc);
        }
        acc.revenue += dps.revenue[i];
        acc.orders += dps.orders[i];
        acc.quantity += dps.qty[i];
      }
    }

    const stores = Array.from(storeMetaMap.values()).map((meta) => {
      const agg = storeAgg.get(meta.storeKey) || { revenue: 0, orders: 0, quantity: 0 };
      return {
        storeKey: meta.storeKey,
        storeCode: meta.storeCode,
        storeName: meta.storeName,
        region: meta.region,
        revenue: Number(agg.revenue.toFixed(2)),
        orders: agg.orders,
        quantity: Number(agg.quantity.toFixed(3)),
      };
    });

    stores.sort((a, b) => b.revenue - a.revenue);

    const products = Array.from(prodMetaMap.values())
      .filter((p) => matchesProductMeta(p, norm))
      .map(({ unit: _u, ...rest }) => ({ ...rest, revenue: Number(rest.revenue.toFixed(2)) }))
      .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));

    const matchedProd = prodFilter ? prodMetaMap.get(prodFilter) : undefined;

    return {
      hasData: true,
      dateRange: minDate && maxDate ? { min: minDate, max: maxDate } : null,
      categories: Array.from(categoriesSet).sort((a, b) => a.localeCompare(b)),
      subCategories: Array.from(subCategoriesSet).sort((a, b) => a.localeCompare(b)),
      products,
      productName: matchedProd?.name || null,
      productUnit: matchedProd?.unit || null,
      isItemFiltered: Boolean(norm.hasCategoryFilter || prodFilter),
      stores,
    };
  }

  getOverallReview(filter: ScopeFilter = {}): OverallReviewResponse {
    const GRADE_A_MIN = 3_500_000;     // > ₹35L avg monthly sales
    const GRADE_B_MIN = 2_000_000;     // > ₹20L avg monthly sales
    const MATURE_STORE_MIN_DAYS = 180; // >= 6 months of data ranked first
    const NEW_STORE_MAX_DAYS = 60;     // < 2 months of data
    const CLOSED_GAP_DAYS = 14;        // stopped having data 14+ days before dataset end
    const EXTRAORDINARY_MIN_ACTIVE_DAYS = 10;

    // Overall Review always uses the complete Gross Sales column (all categories included)
    // so Total Sales matches the uploaded file total without silent exclusions.
    const norm = normalizeScopeFilter({ ...filter, includeIgnored: true });
    const emptyRes: OverallReviewResponse = {
      hasData: false,
      dateRange: null,
      fullDateRange: null,
      observedDays: 0,
      periodMonths: 0,
      datasetSpanDays: 0,
      includesAllCategories: true,
      grossSaleColumns: [],
      ignoredCategoriesSales: 0,
      ignoredCategoriesList: [],
      lifecycleNote: null,
      thresholds: {
        divisionAMinMonthly: GRADE_A_MIN,
        divisionBMinMonthly: GRADE_B_MIN,
        matureStoreMinDays: MATURE_STORE_MIN_DAYS,
        newStoreMaxDays: NEW_STORE_MAX_DAYS,
        closedGapDays: CLOSED_GAP_DAYS,
        extraordinaryNewStoreMinDaily: Math.round(GRADE_A_MIN / 30),
      },
      kpis: {
        totalSales: 0,
        avgDailySales: 0,
        avgMonthlySales: 0,
        totalOrders: 0,
        avgBillValue: 0,
        totalStores: 0,
        activeStores: 0,
        matureStoreCount: 0,
        newStoreCount: 0,
        closedStoreCount: 0,
        discountRatePct: 0,
        voidRatePct: 0,
        topStore: null,
        lowestActiveStore: null,
      },
      dailyTrend: [],
      monthlyTrend: [],
      divisions: [],
      newStores: [],
      closedStores: [],
      leaderboard: [],
      categories: [],
    };

    if (this.slices.size === 0) return emptyRes;

    // Pass 1: Track full-dataset timeline for accurate New / Mature / Closed lifecycle detection
    // (never distorted when the user filters the date picker to a short period like 30 days)
    let fullMinDate = '';
    let fullMaxDate = '';
    let periodMinDate = '';
    let periodMaxDate = '';

    const storeMetaMap = new Map<
      string,
      { storeKey: string; storeCode: string; storeName: string; region: string }
    >();
    const lifetimeStoreMap = new Map<
      string,
      {
        firstSaleDate: string;
        lastSaleDate: string;
        activeDates: Set<string>;
        revenue: number;
      }
    >();
    const periodStoreMap = new Map<
      string,
      {
        revenue: number;
        quantity: number;
        discount: number;
        voidAmount: number;
        orders: number;
        activeDates: Set<string>;
      }
    >();
    const dailyMap = new Map<
      string,
      { revenue: number; orders: number; activeStores: Set<string> }
    >();
    const monthlyMap = new Map<
      string,
      {
        revenue: number;
        orders: number;
        activeStores: Set<string>;
        activeDates: Set<string>;
      }
    >();
    const catMap = new Map<
      string,
      {
        category: string;
        revenue: number;
        quantity: number;
        products: Set<string>;
        subCategories: Map<
          string,
          { subCategory: string; revenue: number; quantity: number; products: Set<string> }
        >;
        productStats: Map<
          string,
          {
            productId: string;
            name: string;
            category: string;
            subCategory: string;
            unit: string;
            revenue: number;
            quantity: number;
            orders: number;
            stores: Set<string>;
          }
        >;
      }
    >();

    const periodObservedDates = new Set<string>();
    const grossSaleColSet = new Set<string>();
    const ignoredCategoriesSet = new Set<string>();
    let ignoredCategoriesSales = 0;
    let totalSales = 0;
    let totalOrders = 0;
    let totalDiscount = 0;
    let totalVoidAmount = 0;

    for (const slice of this.slices.values()) {
      const mappedGrossCol = slice.summary.schemaValidation?.columnMapping?.grossSale;
      if (mappedGrossCol) grossSaleColSet.add(mappedGrossCol);
      for (const st of slice.stores.values()) {
        if (!matchesScope(st.region, st.storeKey, norm)) continue;
        if (!storeMetaMap.has(st.storeKey)) {
          storeMetaMap.set(st.storeKey, {
            storeKey: st.storeKey,
            storeCode: st.storeCode,
            storeName: st.storeName,
            region: st.region,
          });
        }
        if (!lifetimeStoreMap.has(st.storeKey)) {
          lifetimeStoreMap.set(st.storeKey, {
            firstSaleDate: '',
            lastSaleDate: '',
            activeDates: new Set(),
            revenue: 0,
          });
        }
        if (!periodStoreMap.has(st.storeKey)) {
          periodStoreMap.set(st.storeKey, {
            revenue: 0,
            quantity: 0,
            discount: 0,
            voidAmount: 0,
            orders: 0,
            activeDates: new Set(),
          });
        }
      }

      // True bill counts (no multi-line product double counting) + full dataset date bounds
      for (const d of slice.dailyStoreStats.values()) {
        if (!d.date) continue;
        if (!fullMinDate || d.date < fullMinDate) fullMinDate = d.date;
        if (!fullMaxDate || d.date > fullMaxDate) fullMaxDate = d.date;

        if (!matchesScope(d.region, d.storeKey, norm)) continue;
        if (d.revenue !== 0 || d.orders > 0) {
          let life = lifetimeStoreMap.get(d.storeKey);
          if (!life) {
            life = { firstSaleDate: '', lastSaleDate: '', activeDates: new Set(), revenue: 0 };
            lifetimeStoreMap.set(d.storeKey, life);
          }
          if (!life.firstSaleDate || d.date < life.firstSaleDate) life.firstSaleDate = d.date;
          if (!life.lastSaleDate || d.date > life.lastSaleDate) life.lastSaleDate = d.date;
          if (d.revenue > 0 || d.orders > 0) life.activeDates.add(d.date);
        }

        if (!matchesDate(d.date, norm.startDate, norm.endDate)) continue;
        if (!periodMinDate || d.date < periodMinDate) periodMinDate = d.date;
        if (!periodMaxDate || d.date > periodMaxDate) periodMaxDate = d.date;

        if (d.orders > 0) {
          totalOrders += d.orders;
          const ps = periodStoreMap.get(d.storeKey);
          if (ps) ps.orders += d.orders;
          let dm = dailyMap.get(d.date);
          if (!dm) {
            dm = { revenue: 0, orders: 0, activeStores: new Set() };
            dailyMap.set(d.date, dm);
          }
          dm.orders += d.orders;

          const monthKey = d.date.slice(0, 7);
          let mm = monthlyMap.get(monthKey);
          if (!mm) {
            mm = { revenue: 0, orders: 0, activeStores: new Set(), activeDates: new Set() };
            monthlyMap.set(monthKey, mm);
          }
          mm.orders += d.orders;
        }
      }

      // Complete Gross Sales across ALL categories (including Non-chargeable, Gift hamper, Bags & luggage's)
      const dps = slice.dailyPS;
      const dateAllowed = new Uint8Array(dps.dateDict.length);
      for (let d = 0; d < dps.dateDict.length; d++) {
        const dt = dps.dateDict[d];
        if (dt && (!fullMinDate || dt < fullMinDate)) fullMinDate = dt;
        if (dt && (!fullMaxDate || dt > fullMaxDate)) fullMaxDate = dt;
        dateAllowed[d] = matchesDate(dt, norm.startDate, norm.endDate) ? 1 : 0;
      }

      for (let i = 0; i < dps.length; i++) {
        const sIdx = dps.storeIdx[i];
        const storeKey = dps.storeDict[sIdx];
        const region = dps.regionDict[sIdx];
        if (!matchesScope(region, storeKey, norm)) continue;

        const productId = dps.productDict[dps.prodIdx[i]];
        const pMeta = slice.products.get(productId);
        // Only apply explicit subCategory/division/category filters if provided (never default-ignore)
        if (norm.hasCategoryFilter && !matchesProductMeta(pMeta, norm)) continue;

        const dIdx = dps.dateIdx[i];
        const dt = dIdx >= 0 ? dps.dateDict[dIdx] : '';
        const rev = dps.revenue[i];
        const qty = dps.qty[i];
        const disc = dps.discount[i];
        const voidAmt = dps.voidAmt[i];
        const ords = dps.orders[i];

        // Accumulate lifetime complete Gross Sales for store history & closed-store averages
        let life = lifetimeStoreMap.get(storeKey);
        if (!life) {
          life = { firstSaleDate: '', lastSaleDate: '', activeDates: new Set(), revenue: 0 };
          lifetimeStoreMap.set(storeKey, life);
        }
        life.revenue += rev;
        if (dt && rev > 0) {
          if (!life.firstSaleDate || dt < life.firstSaleDate) life.firstSaleDate = dt;
          if (!life.lastSaleDate || dt > life.lastSaleDate) life.lastSaleDate = dt;
          life.activeDates.add(dt);
        }

        if (dIdx < 0) {
          if (norm.hasDateFilter) continue;
        } else if (!dateAllowed[dIdx]) {
          continue;
        }
        if (dt) {
          if (!periodMinDate || dt < periodMinDate) periodMinDate = dt;
          if (!periodMaxDate || dt > periodMaxDate) periodMaxDate = dt;
          if (rev > 0) periodObservedDates.add(dt);
        }

        totalSales += rev;
        totalDiscount += disc;
        totalVoidAmount += voidAmt;

        let ps = periodStoreMap.get(storeKey);
        if (!ps) {
          ps = { revenue: 0, quantity: 0, discount: 0, voidAmount: 0, orders: 0, activeDates: new Set() };
          periodStoreMap.set(storeKey, ps);
        }
        ps.revenue += rev;
        ps.quantity += qty;
        ps.discount += disc;
        ps.voidAmount += voidAmt;
        if (dt && rev > 0) ps.activeDates.add(dt);

        if (dt) {
          let dm = dailyMap.get(dt);
          if (!dm) {
            dm = { revenue: 0, orders: 0, activeStores: new Set() };
            dailyMap.set(dt, dm);
          }
          dm.revenue += rev;
          if (rev > 0) dm.activeStores.add(storeKey);

          const monthKey = dt.slice(0, 7);
          let mm = monthlyMap.get(monthKey);
          if (!mm) {
            mm = { revenue: 0, orders: 0, activeStores: new Set(), activeDates: new Set() };
            monthlyMap.set(monthKey, mm);
          }
          mm.revenue += rev;
          if (rev > 0) {
            mm.activeStores.add(storeKey);
            mm.activeDates.add(dt);
          }
        }

        const catName = pMeta?.category || 'Uncategorized';
        if (isDefaultIgnoredCategory(catName)) {
          ignoredCategoriesSales += rev;
          ignoredCategoriesSet.add(catName);
        }
        const subName = pMeta?.subCategory || 'General';
        let cEntry = catMap.get(catName);
        if (!cEntry) {
          cEntry = {
            category: catName,
            revenue: 0,
            quantity: 0,
            products: new Set(),
            subCategories: new Map(),
            productStats: new Map(),
          };
          catMap.set(catName, cEntry);
        }
        cEntry.revenue += rev;
        cEntry.quantity += qty;
        cEntry.products.add(productId);

        let scEntry = cEntry.subCategories.get(subName);
        if (!scEntry) {
          scEntry = { subCategory: subName, revenue: 0, quantity: 0, products: new Set() };
          cEntry.subCategories.set(subName, scEntry);
        }
        scEntry.revenue += rev;
        scEntry.quantity += qty;
        scEntry.products.add(productId);

        let pEntry = cEntry.productStats.get(productId);
        if (!pEntry) {
          pEntry = {
            productId,
            name: pMeta?.name || productId,
            category: catName,
            subCategory: subName,
            unit: pMeta?.unit || '',
            revenue: 0,
            quantity: 0,
            orders: 0,
            stores: new Set(),
          };
          cEntry.productStats.set(productId, pEntry);
        }
        pEntry.revenue += rev;
        pEntry.quantity += qty;
        pEntry.orders += ords;
        if (rev > 0) pEntry.stores.add(storeKey);
      }
    }

    const fullMinDay = fullMinDate ? isoToEpochDay(fullMinDate) : 0;
    const fullMaxDay = fullMaxDate ? isoToEpochDay(fullMaxDate) : 0;
    const datasetSpanDays =
      fullMinDate && fullMaxDate ? Math.max(1, fullMaxDay - fullMinDay + 1) : 0;

    const observedDays =
      periodObservedDates.size > 0
        ? periodObservedDates.size
        : periodMinDate && periodMaxDate
          ? Math.max(1, isoToEpochDay(periodMaxDate) - isoToEpochDay(periodMinDate) + 1)
          : 1;
    const periodMonths = Number((observedDays / 30).toFixed(2));

    const lifecycleNote =
      datasetSpanDays > 0 && datasetSpanDays < NEW_STORE_MAX_DAYS
        ? `Uploaded data spans ${datasetSpanDays} days (< 60 days). New stores are highlighted only if they started at least 7 days after ${fullMinDate}. Upload 6+ months of history for full tenure ranking.`
        : datasetSpanDays >= NEW_STORE_MAX_DAYS && datasetSpanDays < MATURE_STORE_MIN_DAYS
          ? `Uploaded data spans ${datasetSpanDays} days (< 6 months). Stores open from the first month are treated as established for ranking.`
          : null;

    // Pass 2a: Build raw store rows and detect lifecycle & 6+ month maturity
    const rawStores: OverallReviewStoreItem[] = [];
    const matureGradeADailyRates: number[] = [];

    for (const [storeKey, meta] of storeMetaMap.entries()) {
      const ps = periodStoreMap.get(storeKey) || {
        revenue: 0,
        quantity: 0,
        discount: 0,
        voidAmount: 0,
        orders: 0,
        activeDates: new Set<string>(),
      };
      const life = lifetimeStoreMap.get(storeKey) || {
        firstSaleDate: '',
        lastSaleDate: '',
        activeDates: new Set<string>(),
        revenue: 0,
      };

      const firstDay = life.firstSaleDate ? isoToEpochDay(life.firstSaleDate) : fullMinDay;
      const lastDay = life.lastSaleDate ? isoToEpochDay(life.lastSaleDate) : fullMinDay;
      const lifespanDays =
        life.firstSaleDate && life.lastSaleDate ? Math.max(1, lastDay - firstDay + 1) : 0;
      const daysSinceLastSale =
        life.lastSaleDate && fullMaxDate ? Math.max(0, fullMaxDay - lastDay) : 0;
      const daysFromFirstToEnd =
        life.firstSaleDate && fullMaxDate ? Math.max(1, fullMaxDay - firstDay + 1) : 0;

      const closedByName = isClosedStoreName(meta.storeName);
      const isClosed =
        closedByName ||
        (Boolean(life.lastSaleDate) &&
          datasetSpanDays >= 21 &&
          daysSinceLastSale >= CLOSED_GAP_DAYS);
      const isNew =
        !isClosed &&
        Boolean(life.firstSaleDate) &&
        (datasetSpanDays >= NEW_STORE_MAX_DAYS
          ? daysFromFirstToEnd < NEW_STORE_MAX_DAYS
          : firstDay - fullMinDay >= 7);
      const isMature =
        !isClosed &&
        !isNew &&
        Boolean(life.firstSaleDate) &&
        (datasetSpanDays >= MATURE_STORE_MIN_DAYS
          ? daysFromFirstToEnd >= MATURE_STORE_MIN_DAYS
          : firstDay - fullMinDay < 30);

      const status: StoreLifecycleStatus = isClosed ? 'Closed' : isNew ? 'New' : 'Active';

      const activeDays = ps.activeDates.size;
      const avgDailySales = activeDays > 0 ? ps.revenue / activeDays : 0;
      const avgMonthlySales = avgDailySales * 30;

      const lifetimeActiveDays = life.activeDates.size;
      const lifetimeAvgDailySales =
        lifetimeActiveDays > 0 ? life.revenue / lifetimeActiveDays : 0;
      const lifetimeAvgMonthlySales = lifetimeAvgDailySales * 30;

      const division: StoreDivision =
        avgMonthlySales > GRADE_A_MIN
          ? 'A'
          : avgMonthlySales > GRADE_B_MIN
            ? 'B'
            : 'C';

      if (isMature && avgMonthlySales > GRADE_A_MIN && ps.revenue > 0) {
        matureGradeADailyRates.push(avgDailySales);
      }

      const discountBase = ps.revenue + ps.discount;
      const voidBase = ps.revenue + ps.voidAmount;

      rawStores.push({
        rank: 0,
        storeKey: meta.storeKey,
        storeCode: meta.storeCode,
        storeName: meta.storeName,
        region: meta.region,
        division,
        status,
        isMature,
        isExtraordinaryNew: false,
        daysOfHistory: daysFromFirstToEnd,
        monthsOfHistory: Number((daysFromFirstToEnd / 30).toFixed(1)),
        totalSales: Number(ps.revenue.toFixed(2)),
        avgDailySales: Number(avgDailySales.toFixed(2)),
        avgMonthlySales: Number(avgMonthlySales.toFixed(2)),
        orders: ps.orders,
        avgBillValue: ps.orders > 0 ? Number((ps.revenue / ps.orders).toFixed(2)) : 0,
        quantity: Number(ps.quantity.toFixed(3)),
        discount: Number(ps.discount.toFixed(2)),
        discountRatePct: discountBase > 0 ? Number(((ps.discount / discountBase) * 100).toFixed(2)) : 0,
        voidAmount: Number(ps.voidAmount.toFixed(2)),
        voidRatePct: voidBase > 0 ? Number(((ps.voidAmount / voidBase) * 100).toFixed(2)) : 0,
        sharePct: totalSales > 0 ? Number(((ps.revenue / totalSales) * 100).toFixed(2)) : 0,
        activeDays,
        firstSaleDate: life.firstSaleDate,
        lastSaleDate: life.lastSaleDate,
        lifespanDays,
        daysSinceLastSale,
        lifetimeActiveDays,
        lifetimeSales: Number(life.revenue.toFixed(2)),
        lifetimeAvgDailySales: Number(lifetimeAvgDailySales.toFixed(2)),
        lifetimeAvgMonthlySales: Number(lifetimeAvgMonthlySales.toFixed(2)),
      });
    }

    // Pass 2b: Apply New Store extraordinary-performance grading rule
    // - Do NOT put New Stores into top ranking Grade A directly.
    // - Benchmark against mature (6+ month) Grade A median daily run-rate (or ₹35L/30 floor).
    // - If a new store performs extraordinarily for the days it has run (>= 10 active days,
    //   above ₹35L/mo run-rate, and matching/exceeding the benchmark), place it in Grade A.
    // - Otherwise, place New Stores in Grade B.
    const sortedMatureRates = [...matureGradeADailyRates].sort((a, b) => a - b);
    const matureGradeAMedianDaily =
      sortedMatureRates.length > 0
        ? sortedMatureRates.length % 2 === 1
          ? sortedMatureRates[Math.floor(sortedMatureRates.length / 2)]
          : (sortedMatureRates[sortedMatureRates.length / 2 - 1] +
              sortedMatureRates[sortedMatureRates.length / 2]) /
            2
        : 0;
    const baseGradeADaily = GRADE_A_MIN / 30;
    const extraordinaryNewStoreMinDaily =
      matureGradeAMedianDaily > 0
        ? Math.max(baseGradeADaily, matureGradeAMedianDaily * 0.85)
        : baseGradeADaily * 1.15;

    for (const s of rawStores) {
      if (s.status === 'New') {
        const effActiveDays = s.activeDays > 0 ? s.activeDays : s.lifetimeActiveDays;
        const effAvgDaily = s.activeDays > 0 ? s.avgDailySales : s.lifetimeAvgDailySales;
        const effAvgMonthly = s.activeDays > 0 ? s.avgMonthlySales : s.lifetimeAvgMonthlySales;
        const isExtraordinary =
          effActiveDays >= EXTRAORDINARY_MIN_ACTIVE_DAYS &&
          effAvgMonthly > GRADE_A_MIN &&
          effAvgDaily >= extraordinaryNewStoreMinDaily;
        s.isExtraordinaryNew = isExtraordinary;
        s.division = isExtraordinary ? 'A' : 'B';
      }
    }

    // Rank order:
    //  0: Mature stores (6+ months, active) -> sorted by TOTAL SALES descending
    //  1: Developing stores (2–6 months, active) -> sorted by TOTAL SALES descending
    //  2: New stores (< 2 months) -> Extraordinary Grade A first, then Grade B, by avg daily & total sales
    //  3: Closed stores -> sorted by TOTAL SALES desc, then lifetime avg daily
    const rankBucket = (s: OverallReviewStoreItem): number => {
      if (s.status === 'Closed') return 3;
      if (s.status === 'New') return 2;
      return s.isMature ? 0 : 1;
    };

    const leaderboard = [...rawStores].sort((a, b) => {
      const ba = rankBucket(a);
      const bb = rankBucket(b);
      if (ba !== bb) return ba - bb;
      if (ba === 2) {
        if (a.isExtraordinaryNew !== b.isExtraordinaryNew) {
          return a.isExtraordinaryNew ? -1 : 1;
        }
        return b.avgDailySales - a.avgDailySales || b.totalSales - a.totalSales;
      }
      if (ba === 3) {
        return b.totalSales - a.totalSales || b.lifetimeAvgDailySales - a.lifetimeAvgDailySales;
      }
      return b.totalSales - a.totalSales || b.avgMonthlySales - a.avgMonthlySales;
    });
    leaderboard.forEach((st, idx) => {
      st.rank = idx + 1;
    });

    // Period selling stores sorted purely by TOTAL SALES for Top Performing Store KPI
    const periodSellingStores = leaderboard.filter((s) => s.totalSales > 0);
    const sellingByTotalSales = [...periodSellingStores].sort(
      (a, b) => b.totalSales - a.totalSales || b.avgDailySales - a.avgDailySales,
    );
    const totalSellingCount = periodSellingStores.length;

    const buildGrade = (
      division: StoreDivision,
      label: string,
      thresholdLabel: string,
    ): OverallReviewDivisionSummary => {
      // Mature 6+ month stores ALWAYS appear first inside each Grade, ranked by Total Sales
      const stores = periodSellingStores
        .filter((s) => s.division === division)
        .sort((a, b) => {
          const ba = rankBucket(a);
          const bb = rankBucket(b);
          if (ba !== bb) return ba - bb;
          return b.totalSales - a.totalSales || b.avgDailySales - a.avgDailySales;
        });
      const divSales = stores.reduce((acc, s) => acc + s.totalSales, 0);
      const divAvgMonthly =
        stores.length > 0
          ? stores.reduce((acc, s) => acc + s.avgMonthlySales, 0) / stores.length
          : 0;
      const divAvgDaily =
        stores.length > 0
          ? stores.reduce((acc, s) => acc + s.avgDailySales, 0) / stores.length
          : 0;
      return {
        division,
        label,
        thresholdLabel,
        storeCount: stores.length,
        matureCount: stores.filter((s) => s.isMature).length,
        newCount: stores.filter((s) => s.status === 'New').length,
        shareOfStoresPct:
          totalSellingCount > 0 ? Number(((stores.length / totalSellingCount) * 100).toFixed(1)) : 0,
        totalSales: Number(divSales.toFixed(2)),
        shareOfSalesPct:
          totalSales > 0 ? Number(((divSales / totalSales) * 100).toFixed(1)) : 0,
        avgMonthlySales: Number(divAvgMonthly.toFixed(2)),
        avgDailySales: Number(divAvgDaily.toFixed(2)),
        stores,
      };
    };

    const divisions: OverallReviewDivisionSummary[] = [
      buildGrade('A', 'Grade A', 'Above ₹35L/mo (6+ mo ranked first)'),
      buildGrade('B', 'Grade B', '₹20L–₹35L/mo & ramping new stores'),
      buildGrade('C', 'Grade C', 'Up to ₹20L/mo (established stores)'),
    ];

    const newStores = leaderboard
      .filter((s) => s.status === 'New')
      .sort(
        (a, b) =>
          (b.isExtraordinaryNew ? 1 : 0) - (a.isExtraordinaryNew ? 1 : 0) ||
          b.totalSales - a.totalSales ||
          b.avgDailySales - a.avgDailySales,
      );

    const closedStores = leaderboard
      .filter((s) => s.status === 'Closed')
      .sort((a, b) => b.lifetimeSales - a.lifetimeSales || b.lifetimeAvgDailySales - a.lifetimeAvgDailySales);

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, v]) => ({
        date,
        revenue: Number(v.revenue.toFixed(2)),
        orders: v.orders,
        activeStores: v.activeStores.size,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyTrend: OverallReviewMonthlyPoint[] = Array.from(monthlyMap.entries())
      .map(([month, v]) => {
        const parts = month.split('-');
        const yr = parts[0] || '';
        const moIdx = Math.max(0, Math.min(11, Number(parts[1] || '1') - 1));
        const activeDays = v.activeDates.size || 1;
        return {
          month,
          label: `${MONTH_NAMES[moIdx]} ${yr}`,
          revenue: Number(v.revenue.toFixed(2)),
          orders: v.orders,
          activeStores: v.activeStores.size,
          activeDays: v.activeDates.size,
          avgDailyRevenue: Number((v.revenue / activeDays).toFixed(2)),
        };
      })
      .sort((a, b) => a.month.localeCompare(b.month));

    // Category → Sub-Category → Top/Bottom Products
    const categories: OverallReviewCategoryItem[] = Array.from(catMap.values())
      .map((c) => {
        const catDailyAvg = c.revenue / observedDays;
        const catMonthlyAvg = catDailyAvg * 30;
        const subCategories = Array.from(c.subCategories.values())
          .map((sc) => {
            const scDailyAvg = sc.revenue / observedDays;
            return {
              subCategory: sc.subCategory,
              totalSales: Number(sc.revenue.toFixed(2)),
              dailyAvgSales: Number(scDailyAvg.toFixed(2)),
              monthlyAvgSales: Number((scDailyAvg * 30).toFixed(2)),
              quantity: Number(sc.quantity.toFixed(2)),
              productCount: sc.products.size,
              shareInCategoryPct:
                c.revenue > 0 ? Number(((sc.revenue / c.revenue) * 100).toFixed(1)) : 0,
              shareOverallPct:
                totalSales > 0 ? Number(((sc.revenue / totalSales) * 100).toFixed(1)) : 0,
            };
          })
          .sort((a, b) => b.totalSales - a.totalSales);

        const allProds: OverallReviewProductItem[] = Array.from(c.productStats.values())
          .filter((p) => p.revenue > 0)
          .map((p) => {
            const pDailyAvg = p.revenue / observedDays;
            return {
              productId: p.productId,
              name: p.name,
              category: p.category,
              subCategory: p.subCategory,
              unit: p.unit,
              totalSales: Number(p.revenue.toFixed(2)),
              dailyAvgSales: Number(pDailyAvg.toFixed(2)),
              monthlyAvgSales: Number((pDailyAvg * 30).toFixed(2)),
              quantity: Number(p.quantity.toFixed(2)),
              orders: p.orders,
              shareInCategoryPct:
                c.revenue > 0 ? Number(((p.revenue / c.revenue) * 100).toFixed(1)) : 0,
              storeCount: p.stores.size,
            };
          })
          .sort((a, b) => b.totalSales - a.totalSales);

        const topProducts = allProds.slice(0, 5);
        const topIdSet = new Set(topProducts.map((p) => p.productId));
        const bottomProducts =
          allProds.length > 5
            ? [...allProds.filter((p) => !topIdSet.has(p.productId))].reverse().slice(0, 5)
            : allProds.length > 1
              ? [...allProds].reverse().slice(0, Math.min(3, allProds.length))
              : [];

        return {
          category: c.category,
          totalSales: Number(c.revenue.toFixed(2)),
          dailyAvgSales: Number(catDailyAvg.toFixed(2)),
          monthlyAvgSales: Number(catMonthlyAvg.toFixed(2)),
          quantity: Number(c.quantity.toFixed(2)),
          productCount: c.products.size,
          shareOverallPct:
            totalSales > 0 ? Number(((c.revenue / totalSales) * 100).toFixed(1)) : 0,
          subCategories,
          topProducts,
          bottomProducts,
        };
      })
      .sort((a, b) => b.totalSales - a.totalSales);

    const avgDailySales = totalSales / observedDays;
    const avgMonthlySales = avgDailySales * 30;
    const discountBase = totalSales + totalDiscount;
    const voidBase = totalSales + totalVoidAmount;

    return {
      hasData: true,
      dateRange: periodMinDate && periodMaxDate ? { min: periodMinDate, max: periodMaxDate } : null,
      fullDateRange: fullMinDate && fullMaxDate ? { min: fullMinDate, max: fullMaxDate } : null,
      observedDays,
      periodMonths,
      datasetSpanDays,
      includesAllCategories: true,
      grossSaleColumns: Array.from(grossSaleColSet),
      ignoredCategoriesSales: Number(ignoredCategoriesSales.toFixed(2)),
      ignoredCategoriesList: Array.from(ignoredCategoriesSet).sort(),
      lifecycleNote,
      thresholds: {
        divisionAMinMonthly: GRADE_A_MIN,
        divisionBMinMonthly: GRADE_B_MIN,
        matureStoreMinDays: MATURE_STORE_MIN_DAYS,
        newStoreMaxDays: NEW_STORE_MAX_DAYS,
        closedGapDays: CLOSED_GAP_DAYS,
        extraordinaryNewStoreMinDaily: Number(extraordinaryNewStoreMinDaily.toFixed(2)),
      },
      kpis: {
        totalSales: Number(totalSales.toFixed(2)),
        avgDailySales: Number(avgDailySales.toFixed(2)),
        avgMonthlySales: Number(avgMonthlySales.toFixed(2)),
        totalOrders,
        avgBillValue: totalOrders > 0 ? Number((totalSales / totalOrders).toFixed(2)) : 0,
        totalStores: leaderboard.length,
        activeStores: leaderboard.filter((s) => s.status !== 'Closed' && s.totalSales > 0).length,
        matureStoreCount: leaderboard.filter((s) => s.isMature && s.totalSales > 0).length,
        newStoreCount: newStores.length,
        closedStoreCount: closedStores.length,
        discountRatePct:
          discountBase > 0 ? Number(((totalDiscount / discountBase) * 100).toFixed(2)) : 0,
        voidRatePct: voidBase > 0 ? Number(((totalVoidAmount / voidBase) * 100).toFixed(2)) : 0,
        topStore: sellingByTotalSales[0] || null,
        lowestActiveStore:
          sellingByTotalSales.length > 1
            ? sellingByTotalSales[sellingByTotalSales.length - 1]
            : null,
      },
      dailyTrend,
      monthlyTrend,
      divisions,
      newStores,
      closedStores,
      leaderboard,
      categories,
    };
  }
}

export const analyticsStore = new AnalyticsStore();
