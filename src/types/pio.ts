export type ModuleId =
  | 'import'
  | 'overall-review'
  | 'product-info'
  | 'product-sales'
  | 'product-contribution'
  | 'product-concentration'
  | 'product-comparison'
  | 'top-of-store'
  | 'timing-analysis'
  | 'data-checks'
  | 'prediction'
  | 'recommendation'
  | 'cover-days'
  | 'stock-transfer'
  | 'view-on-map';

export interface SchemaValidationResult {
  matchedColumns: string[];
  missingRequired: string[];
  missingOptional: string[];
  extraColumns: string[];
  matchesBaseline: boolean;
  baselineMismatchDetails: string[];
  columnMapping: Record<string, string>;
}

export interface UploadedFileSummary {
  fileId: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  uploadedAt: string;
  rowCount: number;
  orderCount: number;
  storeCount: number;
  productCount: number;
  regions: string[];
  dateRange: { min: string; max: string } | null;
  totalRevenue: number;
  isDuplicate: boolean;
  duplicateReason: string | null;
  schemaValidation: SchemaValidationResult;
  isSample?: boolean;
}

export type JobStatus =
  | 'queued'
  | 'validating'
  | 'parsing'
  | 'aggregating'
  | 'completed'
  | 'failed';

export interface IngestJob {
  jobId: string;
  fileName: string;
  fileSizeBytes: number;
  status: JobStatus;
  progressPct: number;
  rowsProcessed: number;
  message: string;
  error?: string;
  fileSummary?: UploadedFileSummary;
  createdAt: string;
  completedAt?: string;
}

export interface StoreOption {
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
  revenue: number;
  orders: number;
}

export interface WorkspaceOverview {
  hasData: boolean;
  canEdit?: boolean;
  files: UploadedFileSummary[];
  regions: string[];
  stores: StoreOption[];
  categories: string[];
  subCategories: string[];
  divisions: string[];
  ignoredCategories: string[];
  brands: string[];
  units: string[];
  dateRange: { min: string; max: string } | null;
  fullDateRange?: { min: string; max: string } | null;
  observedDays: number;
  categorySubCategories: Record<string, string[]>;
  subCategoryDivisions: Record<string, string[]>;
  totals: {
    rows: number;
    orders: number;
    stores: number;
    products: number;
    revenue: number;
    quantity: number;
    discount: number;
    voidAmount: number;
    voidCount: number;
    bundleRevenue: number;
  };
  regionSummaries: Array<{
    region: string;
    stores: number;
    products: number;
    orders: number;
    revenue: number;
    quantity: number;
    discount: number;
    voidAmount: number;
  }>;
}

export interface ProductListItem {
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  division: string;
  brand: string;
  unit: string;
  size: string;
  barcode: string;
  hsn: string;
  avgMrp: number;
  totalQuantity: number;
  totalRevenue: number;
  totalDiscount: number;
  discountRatePct: number;
  voidCount: number;
  voidAmount: number;
  orderCount: number;
  storeCount: number;
  avgPricePerUnit: number;
  revenueSharePct: number;
  rankByRevenue: number;
}

export interface ProductDetailResponse {
  product: ProductListItem;
  overallPercentile: number;
  totalCatalogProducts: number;
  totalActiveStores: number;
  storeCoveragePct: number;
  topStore: {
    storeKey: string;
    storeCode: string;
    storeName: string;
    region: string;
    revenue: number;
    quantity: number;
    orders: number;
    discount: number;
  } | null;
  leastStore: {
    storeKey: string;
    storeCode: string;
    storeName: string;
    region: string;
    revenue: number;
    quantity: number;
    orders: number;
    discount: number;
  } | null;
  storeBreakdown: Array<{
    storeKey: string;
    storeCode: string;
    storeName: string;
    region: string;
    revenue: number;
    quantity: number;
    orders: number;
    discount: number;
    voidAmount: number;
    sharePct: number;
  }>;
  regionBreakdown: Array<{
    region: string;
    revenue: number;
    quantity: number;
    orders: number;
    stores: number;
    sharePct: number;
  }>;
  dailyTrend: Array<{
    date: string;
    revenue: number;
    quantity: number;
    orders: number;
  }>;
}

export interface ProductSalesResponse {
  items: ProductListItem[];
  totalMatched: number;
  dailyTrend: Array<{
    date: string;
    revenue: number;
    quantity: number;
    orders: number;
  }>;
  regionComparison: Array<{
    region: string;
    revenue: number;
    quantity: number;
    orders: number;
    avgOrderValue: number;
  }>;
}

export interface ContributionResponse {
  totalRevenue: number;
  totalQuantity: number;
  totalOrders: number;
  scopeLabel: string;
  byCategory: Array<{
    name: string;
    revenue: number;
    quantity: number;
    orders: number;
    productCount: number;
    revenueSharePct: number;
    quantitySharePct: number;
    ordersSharePct: number;
  }>;
  bySubCategory: Array<{
    name: string;
    category: string;
    revenue: number;
    quantity: number;
    orders: number;
    revenueSharePct: number;
    quantitySharePct: number;
    ordersSharePct: number;
  }>;
  byProduct: Array<{
    productId: string;
    name: string;
    category: string;
    subCategory: string;
    unit: string;
    revenue: number;
    quantity: number;
    orders: number;
    revenueSharePct: number;
    quantitySharePct: number;
    ordersSharePct: number;
    cumulativeRevenuePct: number;
  }>;
  subCategoryDrilldown: Array<{
    category: string;
    subCategory: string;
    revenue: number;
    quantity: number;
    orders: number;
    productCount: number;
    revenueShareOfCategoryPct: number;
    revenueShareOverallPct: number;
    quantityShareOverallPct: number;
    ordersShareOverallPct: number;
    products: Array<{
      productId: string;
      name: string;
      division: string;
      unit: string;
      revenue: number;
      quantity: number;
      orders: number;
      shareWithinSubCategoryPct: number;
      qtyShareWithinSubCategoryPct: number;
      ordersShareWithinSubCategoryPct: number;
      shareWithinCategoryPct: number;
      overallSharePct: number;
    }>;
  }>;
}

export interface ConcentrationRankedProduct {
  rank: number;
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  orders: number;
  quantity: number;
  revenue: number;
  revenueSharePct: number;
  cumulativeRevenuePct: number;
}

export interface ConcentrationResponse {
  totalProducts: number;
  totalRevenue: number;
  totalQuantity: number;
  hhiIndex: number;
  hhiLabel: 'Low Concentration' | 'Moderate Concentration' | 'High Concentration';
  productsFor50Pct: number;
  productsFor80Pct: number;
  productsFor90Pct: number;
  topBuckets: Array<{
    label: string;
    count: number;
    revenue: number;
    revenueSharePct: number;
    quantitySharePct: number;
  }>;
  paretoCurve: Array<{
    rank: number;
    productPct: number;
    cumulativeRevenuePct: number;
    cumulativeQuantityPct: number;
    productName: string;
  }>;
  categoryConcentration: Array<{
    category: string;
    totalProducts: number;
    top5SharePct: number;
    top10SharePct: number;
    revenue: number;
  }>;
  rankedProducts: ConcentrationRankedProduct[];
  selectedCategories?: string[];
  overallComparison?: {
    totalProducts: number;
    totalRevenue: number;
    totalQuantity: number;
    hhiIndex: number;
    hhiLabel: 'Low Concentration' | 'Moderate Concentration' | 'High Concentration';
    productsFor50Pct: number;
    productsFor80Pct: number;
    productsFor90Pct: number;
    topBuckets: Array<{
      label: string;
      count: number;
      revenue: number;
      revenueSharePct: number;
      quantitySharePct: number;
    }>;
    paretoCurve: Array<{
      rank: number;
      productPct: number;
      cumulativeRevenuePct: number;
      cumulativeQuantityPct: number;
      productName: string;
    }>;
  } | null;
}

export interface ProductComparisonResponse {
  mode: 'products' | 'locations';
  products: Array<{
    productId: string;
    name: string;
    category: string;
    subCategory: string;
    division: string;
    brand: string;
    unit: string;
    size: string;
    avgMrp: number;
    revenue: number;
    quantity: number;
    orders: number;
    orderReachPct: number;
    avgPricePerUnit: number;
    mrpRealizationPct: number;
    discount: number;
    discountRatePct: number;
    voidCount: number;
    voidAmount: number;
    voidRatePct: number;
    storeCount: number;
    revenuePerStore: number;
  }>;
  locationBreakdown?: Array<{
    location: string;
    subLabel: string;
    revenue: number;
    quantity: number;
    orders: number;
    orderReachPct: number;
    avgPricePerUnit: number;
    discount: number;
    discountRatePct: number;
    voidCount: number;
    voidAmount: number;
    voidRatePct: number;
  }>;
  unitWarning: string | null;
}

export interface TopOfStoreResponse {
  scopeLabel: string;
  totalProductsInScope: number;
  totalRevenueInScope: number;
  topProducts: ProductListItem[];
  bottomProducts: ProductListItem[];
}

export type ForecastTrendLabel = 'Growing' | 'Stable' | 'Softening';
export type ForecastConfidenceLabel = 'High' | 'Moderate' | 'Directional';

export interface ProductStoreForecastItem {
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  storeKey: string;
  storeName: string;
  storeCode: string;
  region: string;
  observedDays: number;
  activeSellingDays: number;
  observedRevenue: number;
  observedQuantity: number;
  observedOrders: number;
  avgPricePerUnit: number;
  dailyBaselineRevenue: number;
  dailyBaselineQuantity: number;
  observedMinDailyRevenue: number;
  observedAvgDailyRevenue: number;
  observedMaxDailyRevenue: number;
  observedMinDailyQuantity: number;
  observedAvgDailyQuantity: number;
  observedMaxDailyQuantity: number;
  momentumPct: number;
  forecastDays: number;
  forecastRevenue: number;
  forecastRevenueLow: number;
  forecastRevenueHigh: number;
  forecastQuantity: number;
  forecastQuantityLow: number;
  forecastQuantityHigh: number;
  forecastOrders: number;
  forecast50dRevenue: number;
  forecast50dRevenueLow: number;
  forecast50dRevenueHigh: number;
  forecast50dQuantity: number;
  forecast50dOrders: number;
  forecast6mRevenue: number;
  forecast6mRevenueLow: number;
  forecast6mRevenueHigh: number;
  forecast6mQuantity: number;
  forecast6mOrders: number;
  trend: ForecastTrendLabel;
  confidenceLabel: ForecastConfidenceLabel;
  confidencePct: number;
}

export interface PredictionExplanation {
  what: string;
  why: string;
  when: string;
  how: string;
  whatWill: string;
}

export interface PredictionResponse {
  scopeLabel: string;
  forecastDays: number;
  selectedStoreKey: string;
  selectedStoreName: string;
  selectedRegion: string;
  observedDateRange: { min: string; max: string; days: number } | null;
  summary: {
    totalProductsForecasted: number;
    growingCount: number;
    stableCount: number;
    softeningCount: number;
    totalForecastRevenue: number;
    totalForecastQuantity: number;
    totalForecastOrders: number;
    total50dRevenue: number;
    total6mRevenue: number;
    avgConfidencePct: number;
  };
  products: ProductStoreForecastItem[];
  selectedProduct: ProductStoreForecastItem | null;
  seriesForecastDays: Array<{
    date: string;
    label: string;
    phase: 'historical' | 'forecast';
    historicalRevenue: number | null;
    forecastRevenue: number | null;
    lowRevenue: number | null;
    highRevenue: number | null;
    historicalQuantity: number | null;
    forecastQuantity: number | null;
    lowQuantity: number | null;
    highQuantity: number | null;
  }>;
  series50Days: Array<{
    date: string;
    label: string;
    phase: 'historical' | 'forecast';
    historicalRevenue: number | null;
    forecastRevenue: number | null;
    lowRevenue: number | null;
    highRevenue: number | null;
    historicalQuantity: number | null;
    forecastQuantity: number | null;
    lowQuantity: number | null;
    highQuantity: number | null;
  }>;
  analysisBreakdown?: {
    reliability: {
      basePoints: number;
      coveragePoints: number;
      orderPoints: number;
      stabilityPenaltyPoints: number;
      rawScore: number;
      finalPct: number;
      scaleMin: number;
      scaleMax: number;
      thresholds: {
        highMin: number;
        moderateMin: number;
      };
    };
    momentum: {
      rawMomentumPct: number;
      scaleMinPct: number;
      scaleMaxPct: number;
      runRateDeltaPct: number;
      directionThresholdPct: number;
      dampingFactor: number;
      multiplierMin: number;
      multiplierMax: number;
    };
    rangeBand: {
      base50dBandPct: number;
      base50dMinPct: number;
      base50dMaxPct: number;
      activeDaysBandPct: number;
      activeDaysMinPct: number;
      activeDaysMaxPct: number;
    };
    weekdayPattern: {
      peakDay: string;
      peakMultiplier: number;
      quietDay: string;
      quietMultiplier: number;
      capMin: number;
      capMax: number;
    };
  } | null;
  series6Months: Array<{
    monthKey: string;
    label: string;
    phase: 'observed' | 'forecast';
    revenue: number;
    revenueLow: number;
    revenueHigh: number;
    quantity: number;
    quantityLow: number;
    quantityHigh: number;
    orders: number;
  }>;
  explanation: PredictionExplanation | null;
}

export interface StoreRecommendationItem {
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  action: 'Buy More (+30%)' | 'Protect Core Stock' | 'Introduce to Store' | 'Consider Dropping' | 'Reduce Order (-40%)';
  priorityScore: number;
  storeRevenue: number;
  storeQuantity: number;
  storeOrders: number;
  storeRevenueSharePct: number;
  orderReachPct: number;
  activeDays: number;
  observedDays: number;
  momentumPct: number;
  discountRatePct: number;
  voidRatePct: number;
  regionalAvgRevenue: number;
  reason: string;
}

export interface ProductRegionAllocationItem {
  region: string;
  action: 'Allocate More' | 'Maintain' | 'Allocate Less';
  demandIndex: number;
  revenue: number;
  quantity: number;
  orders: number;
  revenueShareOfRegionPct: number;
  orderReachPct: number;
  activeStores: number;
  totalStoresInRegion: number;
  coveragePct: number;
  momentumPct: number;
  suggestedChange: string;
  reason: string;
}

export interface ProductStoreAllocationItem {
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
  action: 'Stock More' | 'Launch Here' | 'Maintain' | 'Stock Less';
  demandIndex: number;
  revenue: number;
  quantity: number;
  orders: number;
  skuShareOfStorePct: number;
  orderReachPct: number;
  storeTotalRevenue: number;
  momentumPct: number;
  discountRatePct: number;
  voidRatePct: number;
  suggestedChange: string;
  reason: string;
}

export interface RecommendationResponse {
  mode: 'store' | 'product';
  storeView?: {
    storeKey: string;
    storeName: string;
    storeCode: string;
    region: string;
    storeTotalRevenue: number;
    storeTotalOrders: number;
    totalProductsInStore: number;
    observedDays: number;
    prioritizeBuyMore: StoreRecommendationItem[];
    introduceOpportunities: StoreRecommendationItem[];
    dropOrReduce: StoreRecommendationItem[];
  };
  productView?: {
    productId: string;
    productName: string;
    category: string;
    subCategory: string;
    brand: string;
    unit: string;
    networkRevenue: number;
    networkQuantity: number;
    networkOrders: number;
    networkAvgSharePct: number;
    activeStores: number;
    totalStores: number;
    regions: ProductRegionAllocationItem[];
    storesMore: ProductStoreAllocationItem[];
    storesLess: ProductStoreAllocationItem[];
  };
}

export interface CoverDaysProductItem {
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  storeKey: string;
  storeName: string;
  storeCode: string;
  region: string;
  observedDays: number;
  activeSellingDays: number;
  observedQuantity: number;
  observedRevenue: number;
  observedOrders: number;
  avgPricePerUnit: number;
  dailyAvgQty: number;
  activeDayAvgQty: number;
  momentumPct: number;
  trendFactor: number;
  trend: ForecastTrendLabel;
  baseRequiredQty: number;
  performanceRequiredQty: number;
  safetyBufferPct: number;
  safetyBufferQty: number;
  recommendedOrderQty: number;
  baseStockValue: number;
  estimatedStockValue: number;
  replenishmentNote: string;
}

export interface CoverDaysRequirementResponse {
  coverDays: number;
  scopeLabel: string;
  selectedStoreKey: string;
  selectedStoreName: string;
  selectedRegion: string;
  observedDateRange: { min: string; max: string; days: number } | null;
  summary: {
    totalProducts: number;
    totalBaseQty: number;
    totalRecommendedQty: number;
    totalEstimatedValue: number;
    growingCount: number;
    stableCount: number;
    softeningCount: number;
  };
  products: CoverDaysProductItem[];
  selectedProduct: CoverDaysProductItem | null;
  horizonLadder: Array<{
    days: number;
    label: string;
    isSelected: boolean;
    baseQty: number;
    performanceQty: number;
    safetyBufferQty: number;
    totalRequiredQty: number;
    estimatedValue: number;
  }>;
}

export type StockAlertStatus =
  | 'IMMEDIATE_TRANSFER'
  | 'NEEDS_ATTENTION'
  | 'HEALTHY'
  | 'OVERSTOCK_DONOR'
  | 'NO_SALES_STOCK';

export interface MatchedStoreColumnMapping {
  stockColumn: string;
  salesStoreKey: string;
  salesStoreName: string;
  salesStoreCode: string;
  region: string;
  matchType: 'code' | 'exact-name' | 'fuzzy-name';
}

export interface StockSnapshotMeta {
  snapshotId: string;
  reportDate: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  format?: 'stock-level' | 'opening-closing';
  rowCount: number;
  storeCount: number;
  warehouseCount: number;
  productCount: number;
  matchedStoreCount: number;
  matchedProductCount: number;
  totalFileStoreColumns?: number;
  ignoredStoreColumns?: number;
  matchedStoreMappings?: MatchedStoreColumnMapping[];
  totalOpeningCost: number;
  totalClosingCost: number;
  negativeStockRows: number;
  zeroStockRows: number;
  isSample?: boolean;
}

export interface StockIngestJob {
  jobId: string;
  fileName: string;
  fileSizeBytes: number;
  reportDate: string;
  status: JobStatus;
  stageMessage: string;
  progressPct: number;
  rowsProcessed: number;
  error?: string;
  snapshot?: StockSnapshotMeta;
  createdAt: string;
  completedAt?: string;
}

export interface StockCoverRow {
  rowKey: string;
  storeKey: string;
  storeId: string;
  storeName: string;
  sourceType: string;
  region: string;
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  barcode: string;
  isActive: boolean;
  stockOpening: number;
  stockOpeningCost: number;
  invoicedStock: number;
  netStockMovement: number;
  netStockValue: number;
  stockClosing: number;
  stockClosingCost: number;
  avgCostPrice: number;
  itr: number;
  dsi: number;
  avgStockLevel: number;
  observedDays: number;
  observedQty: number;
  observedRevenue: number;
  dailyAvgQty: number;
  adjustedDailyQty: number;
  momentumPct: number;
  trend: ForecastTrendLabel;
  safetyBufferPct: number;
  targetCoverQty: number;
  currentCoverDays: number | null;
  shortageQty: number;
  surplusQty: number;
  shortageCost: number;
  status: StockAlertStatus;
  bestDonorStoreName: string | null;
  bestDonorRegion: string | null;
  bestDonorAvailableQty: number;
  suggestedTransferQty: number;
  actionLabel: string;
  reason: string;
}

export interface InternalTransferSuggestion {
  transferId: string;
  priority: 'Immediate' | 'Replenish';
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  unit: string;
  fromStoreId: string;
  fromStoreName: string;
  fromSourceType: string;
  fromRegion: string;
  toStoreKey: string;
  toStoreId: string;
  toStoreName: string;
  toRegion: string;
  sameRegion: boolean;
  donorClosingStock: number;
  donorCoverDaysBefore: number | null;
  donorCoverDaysAfter: number | null;
  recipientClosingStock: number;
  recipientCoverDaysBefore: number;
  recipientCoverDaysAfter: number;
  recipientShortageQty: number;
  transferQty: number;
  unitCost: number;
  transferValue: number;
  distanceKm?: number | null;
  reason: string;
}

export interface StockStoreSummary {
  storeKey: string;
  storeId: string;
  storeName: string;
  sourceType: string;
  region: string;
  totalSkus: number;
  immediateTransferCount: number;
  needsAttentionCount: number;
  healthyCount: number;
  overstockCount: number;
  negativeStockCount: number;
  totalClosingCost: number;
  totalShortageCost: number;
  totalSurplusCost: number;
}

export type DeadStockClassification =
  | 'ZERO_OPENING_AND_CLOSING'
  | 'NEGATIVE_ONLY_NO_STOCK';

export interface DeadStockProduct {
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  brand: string;
  unit: string;
  barcode: string;
  isActive: boolean;
  storeCount: number;
  regions: string[];
  totalOpeningQty: number;
  totalClosingQty: number;
  warehouseClosingQty: number;
  totalOpeningCost: number;
  totalClosingCost: number;
  avgCostPrice: number;
  pioObservedQty: number;
  pioObservedRevenue: number;
  pioActiveStores: number;
  classification: DeadStockClassification;
}

export interface ReviewedStockItem {
  reviewKey: string;
  rowKey: string;
  storeKey: string;
  storeId: string;
  storeName: string;
  sourceType: string;
  region: string;
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  unit: string;
  barcode: string;
  originalStatus: StockAlertStatus;
  stockOpening: number;
  stockClosing: number;
  currentCoverDays: number | null;
  targetCoverQty: number;
  shortageQty: number;
  surplusQty: number;
  shortageCost: number;
  actionLabel: string;
  remark: string;
  reviewedAt: string;
  updatedAt: string;
  inCurrentSnapshot: boolean;
}

export interface StockTransferResponse {
  hasSnapshot: boolean;
  hasPioData: boolean;
  pioDateRange: { min: string; max: string; days: number } | null;
  snapshot: StockSnapshotMeta | null;
  coverDays: number;
  urgentDays: number;
  summary: {
    totalEvaluatedRows: number;
    immediateTransferCount: number;
    needsAttentionCount: number;
    healthyCount: number;
    overstockCount: number;
    noSalesStockCount: number;
    negativeStockCount: number;
    zeroStockWithDemandCount: number;
    deadStockCount: number;
    reviewedCount: number;
    totalClosingCost: number;
    totalShortageCost: number;
    totalTransferableValue: number;
    suggestedTransferCount: number;
    vendorPoRequiredCount: number;
  };
  categories: string[];
  subCategories: string[];
  storeSummaries: StockStoreSummary[];
  items: StockCoverRow[];
  totalFilteredItems: number;
  transferPlan: InternalTransferSuggestion[];
  deadStock: DeadStockProduct[];
  totalDeadStockCount: number;
  reviewedItems: ReviewedStockItem[];
  mapProximity?: {
    hasLocations: boolean;
    matchedStores: number;
    maxDistanceKm: number;
    nearbyTransfersCount: number;
    filteredOutFarCount: number;
  };
}

export interface TimingAnalysisResponse {
  dateRange: { min: string; max: string } | null;
  peakDate: { date: string; revenue: number; orders: number } | null;
  peakWeekday: { weekday: string; revenue: number; orders: number } | null;
  peakHour: { hour: number; label: string; revenue: number; orders: number } | null;
  byDate: Array<{
    date: string;
    weekday: string;
    revenue: number;
    quantity: number;
    orders: number;
    avgOrderValue: number;
  }>;
  byWeekday: Array<{
    weekdayIndex: number;
    weekday: string;
    revenue: number;
    quantity: number;
    orders: number;
    avgDailyRevenue: number;
  }>;
  byHour: Array<{
    hour: number;
    label: string;
    revenue: number;
    quantity: number;
    orders: number;
  }>;
  heatmap: Array<{
    weekdayIndex: number;
    weekday: string;
    hour: number;
    revenue: number;
    orders: number;
  }>;
}

export type DataIssueSeverity = 'critical' | 'warning' | 'info';

export interface DataIssueCategorySummary {
  issueCode: string;
  label: string;
  description: string;
  severity: DataIssueSeverity;
  count: number;
  affectedRevenue: number;
}

export interface DataIssueSample {
  issueCode: string;
  severity: DataIssueSeverity;
  fileName: string;
  rowNumber: number;
  region: string;
  storeName: string;
  storeKey?: string;
  orderDate?: string;
  orderId: string;
  productId: string;
  productName: string;
  category: string;
  subCategory: string;
  detail: string;
  observedValue: string;
}

export interface DataChecksResponse {
  totalRowsAudited: number;
  totalIssuesFound: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  cleanRowRatePct: number;
  discountThresholdPct: number;
  categories: DataIssueCategorySummary[];
  inconsistentProducts: Array<{
    productId: string;
    productName: string;
    category: string;
    subCategory: string;
    issueType: string;
    values: string[];
    occurrences: number;
  }>;
  samples: DataIssueSample[];
}

export type AppThemeId = 'paper' | 'ocean' | 'dark' | 'glass';

export interface AnalysisSettings {
  currencySymbol: string;
  defaultTopN: number;
  defaultBottomN: number;
  discountOutlierThresholdPct: number;
  flagScientificBarcodes: boolean;
  theme: AppThemeId;
  defaultRegion: string;
  defaultStore: string;
  defaultCategory: string;
  defaultSubCategory: string;
}

export type ExportListId =
  | 'overall-review'
  | 'loaded-datasets'
  | 'product-catalog'
  | 'product-store-breakdown'
  | 'product-daily-trend'
  | 'ranked-product-sales'
  | 'sales-daily-trend'
  | 'sales-by-region'
  | 'contribution-products'
  | 'contribution-categories'
  | 'contribution-subcategories'
  | 'concentration-buckets'
  | 'concentration-pareto'
  | 'concentration-categories'
  | 'concentration-tier'
  | 'comparison-products'
  | 'comparison-locations'
  | 'top-of-store-top'
  | 'top-of-store-bottom'
  | 'timing-by-date'
  | 'timing-by-weekday'
  | 'timing-by-hour'
  | 'timing-heatmap'
  | 'data-checks-inconsistent'
  | 'data-checks-flagged'
  | 'prediction-chart'
  | 'prediction-products'
  | 'recommendation-store-priority'
  | 'recommendation-store-buy'
  | 'recommendation-store-drop'
  | 'recommendation-product-regions'
  | 'recommendation-product-stores'
  | 'cover-days-ladder'
  | 'cover-days-requirement'
  | 'stock-alerts'
  | 'stock-store-risk'
  | 'stock-transfer-plan'
  | 'stock-full-snapshot'
  | 'stock-dead-stock'
  | 'stock-reviewed';

export interface StoreLocationRecord {
  id: string;
  storeCode: string;
  storeName: string;
  region: string;
  latitude: number;
  longitude: number;
}

export interface MapLocationsSummary {
  hasLocations: boolean;
  fileName: string | null;
  uploadedAt: string | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  matchedSalesStoreCount: number;
  totalSalesStoreCount: number;
  missingSalesStores: Array<{
    storeKey: string;
    storeCode: string;
    storeName: string;
    region: string;
  }>;
  unmatchedUploadRows: StoreLocationRecord[];
}

export interface MapRegionPoint {
  region: string;
  storeCount: number;
  mappedStoreCount: number;
  latitude: number | null;
  longitude: number | null;
  revenue: number;
  orders: number;
  quantity: number;
  sharePct: number;
}

export interface MapStorePoint {
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
  hasCoords: boolean;
  revenue: number;
  orders: number;
  quantity: number;
  sharePct: number;
}

export interface MapProductOption {
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  revenue: number;
}

export interface MapAnalyticsResponse {
  hasData: boolean;
  hasLocations: boolean;
  locationsSummary: MapLocationsSummary;
  dateRange: { min: string; max: string } | null;
  filtersApplied: {
    region: string;
    store: string;
    category: string;
    subCategory: string;
    productId: string;
    productName: string | null;
    productUnit?: string | null;
    isItemFiltered: boolean;
  };
  categories: string[];
  subCategories: string[];
  products: MapProductOption[];
  totals: {
    revenue: number;
    orders: number;
    quantity: number;
    stores: number;
    mappedStores: number;
    regions: number;
  };
  regions: MapRegionPoint[];
  stores: MapStorePoint[];
}

export type StoreDivision = 'A' | 'B' | 'C';
export type StoreLifecycleStatus = 'Active' | 'New' | 'Closed';

export interface OverallReviewStoreItem {
  rank: number;
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
  division: StoreDivision;
  status: StoreLifecycleStatus;
  isMature: boolean;
  isExtraordinaryNew: boolean;
  daysOfHistory: number;
  monthsOfHistory: number;
  totalSales: number;
  avgDailySales: number;
  avgMonthlySales: number;
  orders: number;
  avgBillValue: number;
  quantity: number;
  discount: number;
  discountRatePct: number;
  voidAmount: number;
  voidRatePct: number;
  sharePct: number;
  activeDays: number;
  firstSaleDate: string;
  lastSaleDate: string;
  lifespanDays: number;
  daysSinceLastSale: number;
  lifetimeActiveDays: number;
  lifetimeSales: number;
  lifetimeAvgDailySales: number;
  lifetimeAvgMonthlySales: number;
}

export interface OverallReviewDivisionSummary {
  division: StoreDivision;
  label: string;
  thresholdLabel: string;
  storeCount: number;
  matureCount: number;
  newCount: number;
  shareOfStoresPct: number;
  totalSales: number;
  shareOfSalesPct: number;
  avgMonthlySales: number;
  avgDailySales: number;
  stores: OverallReviewStoreItem[];
}

export interface OverallReviewProductItem {
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  unit: string;
  totalSales: number;
  dailyAvgSales: number;
  monthlyAvgSales: number;
  quantity: number;
  orders: number;
  shareInCategoryPct: number;
  storeCount: number;
}

export interface OverallReviewSubCategoryItem {
  subCategory: string;
  totalSales: number;
  dailyAvgSales: number;
  monthlyAvgSales: number;
  quantity: number;
  productCount: number;
  shareInCategoryPct: number;
  shareOverallPct: number;
}

export interface OverallReviewCategoryItem {
  category: string;
  totalSales: number;
  dailyAvgSales: number;
  monthlyAvgSales: number;
  quantity: number;
  productCount: number;
  shareOverallPct: number;
  subCategories: OverallReviewSubCategoryItem[];
  topProducts: OverallReviewProductItem[];
  bottomProducts: OverallReviewProductItem[];
}

export interface OverallReviewDailyPoint {
  date: string;
  revenue: number;
  orders: number;
  activeStores: number;
}

export interface OverallReviewMonthlyPoint {
  month: string;
  label: string;
  revenue: number;
  orders: number;
  activeStores: number;
  activeDays: number;
  avgDailyRevenue: number;
}

export interface OverallReviewResponse {
  hasData: boolean;
  dateRange: { min: string; max: string } | null;
  fullDateRange: { min: string; max: string } | null;
  observedDays: number;
  periodMonths: number;
  datasetSpanDays: number;
  includesAllCategories: boolean;
  grossSaleColumns: string[];
  ignoredCategoriesSales: number;
  ignoredCategoriesList: string[];
  lifecycleNote: string | null;
  thresholds: {
    divisionAMinMonthly: number;
    divisionBMinMonthly: number;
    matureStoreMinDays: number;
    newStoreMaxDays: number;
    closedGapDays: number;
    extraordinaryNewStoreMinDaily: number;
  };
  kpis: {
    totalSales: number;
    avgDailySales: number;
    avgMonthlySales: number;
    totalOrders: number;
    avgBillValue: number;
    totalStores: number;
    activeStores: number;
    matureStoreCount: number;
    newStoreCount: number;
    closedStoreCount: number;
    discountRatePct: number;
    voidRatePct: number;
    topStore: OverallReviewStoreItem | null;
    lowestActiveStore: OverallReviewStoreItem | null;
  };
  dailyTrend: OverallReviewDailyPoint[];
  monthlyTrend: OverallReviewMonthlyPoint[];
  divisions: OverallReviewDivisionSummary[];
  newStores: OverallReviewStoreItem[];
  closedStores: OverallReviewStoreItem[];
  leaderboard: OverallReviewStoreItem[];
  categories: OverallReviewCategoryItem[];
}

