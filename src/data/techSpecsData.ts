export interface ToolItem {
  name: string;
  version: string;
  layer: 'Frontend UI' | 'Backend & Ingestion' | 'Build & Tooling' | 'Pre-Installed (Inactive)';
  status: 'Active' | 'Inactive';
  purpose: string;
  whereUsed: string;
}

export interface ApiEndpointItem {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  group: 'System & Upload' | 'Workspace & Jobs' | 'Analytics Modules' | 'Export';
  purpose: string;
  params: string;
  costPerUse: string;
}

export interface ExternalServiceItem {
  name: string;
  provider: string;
  status: 'Active' | 'Installed / Unused';
  purpose: string;
  pricingModel: string;
  costPerUse: string;
}

export interface FormulaItem {
  name: string;
  expression: string;
  notes: string;
}

export interface ModuleFormulaGroup {
  index: string;
  module: string;
  endpoint: string;
  sourceFile: string;
  summary: string;
  formulas: FormulaItem[];
}

export const TOOLS_CATALOG: ToolItem[] = [
  {
    name: 'React & React DOM',
    version: '^19.0.1',
    layer: 'Frontend UI',
    status: 'Active',
    purpose: 'Declarative SPA component architecture, hooks-driven state management, and scoped filter synchronization across all 14 workspace views (Import + 13 analytics & stock transfer modules).',
    whereUsed: 'src/App.tsx, src/components/*',
  },
  {
    name: 'Tailwind CSS & @tailwindcss/vite',
    version: '^4.3.3',
    layer: 'Frontend UI',
    status: 'Active',
    purpose: 'Utility-first layout and design token system (warm paper #F6F5F0 palette, tabular numerals, responsive sidebar/drawer, print-clean tables).',
    whereUsed: 'src/index.css, vite.config.ts',
  },
  {
    name: 'Recharts',
    version: '^3.11.3',
    layer: 'Frontend UI',
    status: 'Active',
    purpose: 'Composable SVG charting library rendering daily sales trends, Pareto concentration curves, category share bars, 50-day/6-month forecast bands, recommendation scorecards, cover-days ladders, store stock-risk bars, and timing charts.',
    whereUsed: 'ProductInfo, ProductSales, Contribution, Concentration, Comparison, Timing, Prediction, Recommendation, CoverDays, StockTransfer modules',
  },
  {
    name: 'Lucide React',
    version: '^0.546.0',
    layer: 'Frontend UI',
    status: 'Active',
    purpose: 'Consistent stroke-aligned SVG iconography strictly for interactive affordances (navigation, filters, uploads, alerts, Excel/PPT exports).',
    whereUsed: 'src/App.tsx, src/components/*',
  },
  {
    name: 'Google Fonts (Plus Jakarta Sans, DM Sans, JetBrains Mono)',
    version: 'CSS2 Webfonts',
    layer: 'Frontend UI',
    status: 'Active',
    purpose: 'Display headings (Plus Jakarta Sans), dense UI body prose (DM Sans), and tabular numeric/formula alignment (JetBrains Mono).',
    whereUsed: 'index.html, src/index.css',
  },
  {
    name: 'Express',
    version: '^4.21.2',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'HTTP REST server on port 3000 handling 36 API routes (including Opening & Closing Stock streaming endpoints), raw binary chunk streams, JSON responses, static production bundles, and Vite dev middleware.',
    whereUsed: 'server.ts',
  },
  {
    name: 'Multer & @types/multer',
    version: '^2.5.0',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Disk-backed multipart/form-data upload middleware supporting up to 12 simultaneous .csv/.xlsx files (used directly for files <= 4 MB; larger files up to 300 MB stream via 4 MB binary chunks).',
    whereUsed: 'server.ts (/api/upload, /api/stock/upload)',
  },
  {
    name: 'csv-parse',
    version: '^7.0.3',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Streaming RFC-4180 CSV parser configured with 256 KB read buffers, BOM stripping, relaxed quotes, and empty-line skipping for 50–300 MB PIO and Opening & Closing Stock files without RAM spikes.',
    whereUsed: 'server/ingest.ts, server/stockStore.ts',
  },
  {
    name: 'ExcelJS',
    version: '^4.4.0',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Dual-purpose Excel engine: (1) streaming WorkbookReader for low-memory .xlsx ingestion of PIO and Stock reports and (2) formatted .xlsx workbook generation with frozen headers, auto-width columns, and formula-injection escaping across 30 exportable lists.',
    whereUsed: 'server/ingest.ts, server/stockStore.ts, server/exportXlsx.ts',
  },
  {
    name: 'PptxGenJS',
    version: '^4.0.1',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Server-side PowerPoint (.pptx) generator compiling the complete architecture, frontend/backend tech stack, API cost directory, and all 14 module formula sheets into a downloadable widescreen slide deck.',
    whereUsed: 'server/exportPptx.ts (/api/export/tech-specs-pptx)',
  },
  {
    name: 'Node.js Built-in Runtime (crypto, fs, os, path)',
    version: 'Node 22 LTS',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Streaming SHA-256 duplicate detection, cryptographic UUIDs for jobs/sessions, OS temp-directory storage with path-traversal guards, and non-blocking event-loop yields.',
    whereUsed: 'server.ts, server/ingest.ts, server/stockStore.ts, server/sampleData.ts',
  },
  {
    name: 'In-Memory Columnar & Indexed Analytics Store',
    version: 'Custom Engine',
    layer: 'Backend & Ingestion',
    status: 'Active',
    purpose: 'Zero-database analytical engine maintaining pre-aggregated Map indexes (Store, Product, Product×Store, Daily, Timing, Bundle) plus Uint32Array dictionary-encoded baskets and single-day Opening & Closing Stock transfer planner.',
    whereUsed: 'server/store.ts, server/stockStore.ts, server/schema.ts',
  },
  {
    name: 'Vite & @vitejs/plugin-react',
    version: '^8.3.0 / ^6.1.1',
    layer: 'Build & Tooling',
    status: 'Active',
    purpose: 'ESM development server middleware mounted inside Express and production frontend bundler.',
    whereUsed: 'vite.config.ts, server.ts',
  },
  {
    name: 'TypeScript',
    version: '^7.0.2',
    layer: 'Build & Tooling',
    status: 'Active',
    purpose: 'End-to-end strict static typing across shared DTO contracts (src/types/pio.ts), React components, and Express backend modules.',
    whereUsed: 'tsconfig.json, src/*, server/*',
  },
  {
    name: 'tsx & esbuild',
    version: '^4.21.0 / ^0.25.0',
    layer: 'Build & Tooling',
    status: 'Active',
    purpose: 'Direct TypeScript execution of server.ts in development (npm run dev) and fast bundling/transpilation.',
    whereUsed: 'package.json scripts',
  },
  {
    name: '@google/genai',
    version: '^2.4.0',
    layer: 'Pre-Installed (Inactive)',
    status: 'Inactive',
    purpose: 'Google Gemini TypeScript SDK present in package.json template. Not imported or invoked by any route or UI feature in PIO Analyser.',
    whereUsed: 'Not active in runtime code',
  },
  {
    name: 'motion',
    version: '^12.23.24',
    layer: 'Pre-Installed (Inactive)',
    status: 'Inactive',
    purpose: 'Animation library present in package.json template. UI transitions currently rely on lightweight CSS transitions.',
    whereUsed: 'Not active in runtime code',
  },
  {
    name: 'dotenv',
    version: '^17.2.3',
    layer: 'Pre-Installed (Inactive)',
    status: 'Inactive',
    purpose: 'Environment variable loader available for external service keys if configured later.',
    whereUsed: 'Not active in runtime code',
  },
];

export const API_ENDPOINTS: ApiEndpointItem[] = [
  {
    method: 'GET',
    path: '/api/health',
    group: 'System & Upload',
    purpose: 'Returns server readiness, max per-file size limit (300 MB), and chunk size (4 MB).',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/upload',
    group: 'System & Upload',
    purpose: 'Multipart upload via Multer (up to 12 files, used by client for files <= 4 MB). Enqueues async parsing jobs (HTTP 202).',
    params: 'FormData: files[] (.csv, .xlsx)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/upload/init',
    group: 'System & Upload',
    purpose: 'Starts a chunked binary upload session for files > 4 MB (up to 300 MB) to stay safely under reverse-proxy body limits.',
    params: 'JSON: fileName, totalSizeBytes',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/upload/chunk',
    group: 'System & Upload',
    purpose: 'Appends one sequential binary chunk (application/octet-stream, max 10 MB) to the session temp file.',
    params: 'Headers: x-upload-id, x-chunk-index; Body: binary',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/upload/complete',
    group: 'System & Upload',
    purpose: 'Closes chunked transfer and launches background streaming CSV/XLSX ingestion job (HTTP 202).',
    params: 'JSON: uploadId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/upload/abort',
    group: 'System & Upload',
    purpose: 'Aborts an incomplete chunk session and deletes temporary bytes from disk.',
    params: 'JSON: uploadId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/sample',
    group: 'Workspace & Jobs',
    purpose: 'Generates and indexes the built-in 4-region sample dataset (104 stores, 71 SKUs across Bangalore, Chennai/Coimbatore, Hyderabad, North).',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/jobs',
    group: 'Workspace & Jobs',
    purpose: 'Returns the 20 most recent ingestion jobs (polled every 350 ms by client while any job is running).',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/jobs/:jobId',
    group: 'Workspace & Jobs',
    purpose: 'Returns granular progress percentage, stage, and row count for a single ingestion job.',
    params: 'Path: jobId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/overview',
    group: 'Workspace & Jobs',
    purpose: 'Returns workspace totals, date span, available filter facets (regions, stores, categories, brands, units), and regional summaries.',
    params: 'Query: region, store',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'DELETE',
    path: '/api/files/:fileId',
    group: 'Workspace & Jobs',
    purpose: 'Removes a specific loaded regional file slice from in-memory indexes.',
    params: 'Path: fileId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/reset',
    group: 'Workspace & Jobs',
    purpose: 'Clears all loaded dataset slices and frees workspace memory.',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/products',
    group: 'Analytics Modules',
    purpose: 'Returns filtered, searched, and sorted product catalog list for Product Info and product pickers.',
    params: 'Query: region, store, category, subCategory, brand, unit, search, sortBy, limit',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/products/:productId',
    group: 'Analytics Modules',
    purpose: 'Returns single-SKU deep dive: percentile rank, store coverage %, top/least stores, region breakdown, and daily sales trend.',
    params: 'Path: productId; Query: region, store',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/sales',
    group: 'Analytics Modules',
    purpose: 'Returns ranked product sales table, daily sales/order time series, and regional AOV comparison.',
    params: 'Query: region, store, category, sortBy, limit',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/contribution',
    group: 'Analytics Modules',
    purpose: 'Returns revenue and quantity contribution shares by category, sub-category, and individual SKU with running cumulative curve.',
    params: 'Query: region, store, viewMode (revenue | quantity)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/concentration',
    group: 'Analytics Modules',
    purpose: 'Returns HHI score, Top-N dependency cohorts (10/20/30/50/100), 50%/80%/90% Pareto thresholds, sampled Pareto curve, and category concentration.',
    params: 'Query: region, store',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/comparison',
    group: 'Analytics Modules',
    purpose: 'Runs unit-aware side-by-side comparison for up to 6 SKUs or compares 1 SKU across up to 40 regions/stores.',
    params: 'Query: mode (products | locations), productIds, locationDimension, region, store',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/top-of-store',
    group: 'Analytics Modules',
    purpose: 'Returns Top-N best-selling and Bottom-N slowest active SKUs for a scoped store or region.',
    params: 'Query: region, store, topN (10–50), bottomN (5–25), metric (revenue | quantity | orders)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/basket',
    group: 'Analytics Modules',
    purpose: 'Performs order-grouped market basket mining (Support, Confidence, Lift) and explicit Bundle Name component reporting.',
    params: 'Query: region, store, minCoOccurrences (1–500)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/timing',
    group: 'Analytics Modules',
    purpose: 'Returns intra-month date trends, weekday averages, 24-hour distribution, 7×24 weekday-hour heatmap, and peak markers.',
    params: 'Query: region, store',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/data-checks',
    group: 'Analytics Modules',
    purpose: 'Evaluates 14 automated data-hygiene rules, cross-file metadata conflicts, Clean Row Rate %, and flagged row samples.',
    params: 'Query: region, store, discountThresholdPct (1–95), flagScientificBarcodes',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/prediction',
    group: 'Analytics Modules',
    purpose: 'Forecasts per-store product sales and quantity for the next 50 days and 6 months with confidence intervals and plain-English What/Why/When/How/What-Will narratives.',
    params: 'Query: region, store, productId, limit (10–500)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/recommendation',
    group: 'Analytics Modules',
    purpose: 'Generates By-Store assortment advice (buy more, introduce regional winners, drop/reduce) and By-Product regional/store stock rebalancing plans with data-backed reasoning.',
    params: 'Query: mode (store | product), region, store, productId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/cover-days',
    group: 'Analytics Modules',
    purpose: 'Calculates required stock quantity per product and store for 30 cover days (or any custom 1–365 day target) with momentum adjustment, variability safety buffer, and horizon ladder.',
    params: 'Query: region, store, productId, coverDays (1–365, default 30), limit',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/stock/upload',
    group: 'System & Upload',
    purpose: 'Uploads a single-day Opening & Closing Stock report (<= 4 MB direct multipart) with user-selected reportDate and starts streaming parser job.',
    params: 'FormData: file (.csv, .xlsx), reportDate (YYYY-MM-DD)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/stock/upload/complete',
    group: 'System & Upload',
    purpose: 'Completes a 4 MB chunked binary upload (for 100–300 MB Opening & Closing Stock files) with user-selected reportDate and queues async streaming ingestion.',
    params: 'JSON: uploadId, reportDate (YYYY-MM-DD)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'POST',
    path: '/api/stock/sample',
    group: 'Workspace & Jobs',
    purpose: 'Generates a realistic single-day Opening & Closing Stock snapshot matching loaded PIO stores & products plus regional warehouses.',
    params: 'JSON: reportDate (optional YYYY-MM-DD)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/stock/jobs',
    group: 'Workspace & Jobs',
    purpose: 'Returns Opening & Closing Stock ingestion job list with progress percentage and row counts.',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/stock/jobs/:jobId',
    group: 'Workspace & Jobs',
    purpose: 'Polls streaming parse progress for a single Opening & Closing Stock ingestion job.',
    params: 'Path: jobId',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'PATCH',
    path: '/api/stock/date',
    group: 'Workspace & Jobs',
    purpose: 'Updates the user-declared Report Date (YYYY-MM-DD) on the active Opening & Closing Stock snapshot without re-uploading.',
    params: 'JSON: reportDate (YYYY-MM-DD)',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'DELETE',
    path: '/api/stock',
    group: 'Workspace & Jobs',
    purpose: 'Clears the active Opening & Closing Stock snapshot from server memory.',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/stock/analysis',
    group: 'Analytics Modules',
    purpose: 'Cross-checks single-day store closing stock against PIO cover days, flags urgent immediate-transfer SKUs in red, and computes Donor → Store internal transfer orders.',
    params: 'Query: region, store, coverDays (1–365), urgentDays (1–90), status, search, limit',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/analytics/data-checks/export',
    group: 'Export',
    purpose: 'Streams a formula-injection-sanitized CSV download (pio-data-checks.csv) of flagged quality audit records.',
    params: 'Query: region, store, discountThresholdPct, flagScientificBarcodes',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/export/xlsx',
    group: 'Export',
    purpose: 'Builds and streams a styled Excel (.xlsx) workbook via ExcelJS matching the user’s active filters for any of 30 ExportListId tables.',
    params: 'Query: list (30 valid IDs) + module-specific scope/filter/sort parameters',
    costPerUse: '$0.00 (Local)',
  },
  {
    method: 'GET',
    path: '/api/export/tech-specs-pptx',
    group: 'Export',
    purpose: 'Generates and downloads a complete PowerPoint (.pptx) deck documenting the entire app architecture, tools, APIs, costs, and all 14 module formulas.',
    params: 'None',
    costPerUse: '$0.00 (Local)',
  },
];

export const EXTERNAL_SERVICES: ExternalServiceItem[] = [
  {
    name: 'Google Fonts CSS2 & WOFF2 CDN',
    provider: 'Google Fonts',
    status: 'Active',
    purpose: 'Delivers Plus Jakarta Sans, DM Sans, and JetBrains Mono font files to the browser on initial page load.',
    pricingModel: 'Free open-source font delivery, no API key or quota billing',
    costPerUse: '$0.00 / request',
  },
  {
    name: 'Gemini API (@google/genai)',
    provider: 'Google AI / Vertex',
    status: 'Installed / Unused',
    purpose: 'SDK is bundled in package.json from the workspace template, but PIO Analyser performs 100% deterministic TypeScript analytics with zero LLM requests.',
    pricingModel: 'Metered per input/output token only if an AI endpoint is wired',
    costPerUse: '$0.00 (0 calls made)',
  },
  {
    name: 'External Databases / Paid Third-Party SaaS APIs',
    provider: 'None',
    status: 'Installed / Unused',
    purpose: 'No external SQL/NoSQL cloud database, payment gateway, geocoding, or telemetry APIs are called. All uploaded data stays in local server memory during the session.',
    pricingModel: 'Standard Node.js host compute only (no per-API-call fee)',
    costPerUse: '$0.00 / call',
  },
];

export const MODULE_FORMULAS: ModuleFormulaGroup[] = [
  {
    index: '01',
    module: 'Import Data & Schema Normalization',
    endpoint: 'POST /api/upload, /api/upload/init|chunk|complete',
    sourceFile: 'server/ingest.ts · server/schema.ts',
    summary: 'Streams .csv and .xlsx files row-by-row, maps up to 34 canonical PIO columns via regex + fallback pass, validates baseline headers, and constructs compact in-memory indexes.',
    formulas: [
      {
        name: 'Composite Keys (Scope & Order Grouping)',
        expression: 'StoreKey = Region + "||" + StoreCode + "||" + StoreName\nOrderKey = StoreKey + "\\x1f" + OrderID\nProductStoreKey = StoreKey + "\\x1f" + ProductID',
        notes: 'Prevents order or store ID collisions across different regions or outlets.',
      },
      {
        name: 'Duplicate File Signature',
        expression: 'Fingerprint = SHA-256(fileReadStream)\nIsDuplicate = (SHA-256 matches loaded file) OR (lowercase(fileName) matches loaded file)',
        notes: 'Computed incrementally via Node crypto stream before row indexing begins.',
      },
      {
        name: 'Void Line Detection & Effective Void Amount',
        expression: 'isVoid = (voidFlag > 0) OR (|voidQty| > 0) OR (|voidAmount| > 0) OR (voidDate != "")\nvoidAmt = |voidAmount| if |voidAmount| > 0, else max(0, grossSale) if isVoid, else 0',
        notes: 'Captures voided rows consistently even when ERP exports populate only a void flag or void date.',
      },
      {
        name: 'Discount Sanitization & Expected MRP Value',
        expression: 'posDiscount = max(0, discount)\nmrpLineExpected = Σ(mrp × quantity)  [for rows where mrp > 0 and quantity > 0]',
        notes: 'Negative discounts are excluded from positive promo totals and flagged separately in Data Checks.',
      },
      {
        name: 'Excel Serial Date & Fractional Time Parsing',
        expression: 'ISO_Date = UTCDate(round((serial - 25569) × 86,400 × 1000))  [for 20000 < serial < 80000]\nHour_24 = clamp(floor((serialTime mod 1) × 24), 0, 23)\nWeekdayIndex = (Date.getUTCDay() + 6) mod 7  [0 = Mon ... 6 = Sun]',
        notes: 'Also parses YYYY-MM-DD, DD-MMM-YY, DD/MM/YYYY, and 12h AM/PM timestamps with LRU-bounded caches.',
      },
      {
        name: 'Bundle Identification Normalization',
        expression: 'hasPositiveBundleId = bundleId ∉ {"", "-1", "0"}\neffectiveBundleName = trim(bundleName) || (hasPositiveBundleId ? "Bundle #" + bundleId : "")',
        notes: 'Treats ERP sentinel values -1 and 0 as non-bundle regular items.',
      },
    ],
  },
  {
    index: '02',
    module: 'Product Info (Catalog & SKU Deep Dive)',
    endpoint: 'GET /api/products · GET /api/products/:productId',
    sourceFile: 'server/store.ts (getMergedProducts, getProductDetail)',
    summary: 'Aggregates multi-region product metadata and calculates unit economics, catalog percentile ranking, and outlet reach for any selected SKU.',
    formulas: [
      {
        name: 'Average MRP (Catalog List Price)',
        expression: 'AvgMRP = (Σ mrp_i for mrp_i > 0) / count(mrp_i > 0)',
        notes: 'Averaged across all observed rows with a positive MRP.',
      },
      {
        name: 'Realized Average Price per Unit',
        expression: 'AvgPricePerUnit = TotalRevenue / TotalQuantity   (0 if TotalQuantity <= 0)',
        notes: 'Measures actual realized selling rate per Kilogram or Piece after discounts.',
      },
      {
        name: 'Product Discount Rate %',
        expression: 'DiscountRate% = (TotalDiscount / (TotalRevenue + TotalDiscount)) × 100',
        notes: 'Uses GrossBeforeDiscount = TotalRevenue + TotalDiscount as denominator.',
      },
      {
        name: 'Product Sales Share %',
        expression: 'RevenueShare% = (ProductRevenue / ScopeTotalRevenue) × 100',
        notes: 'Scoped to the currently selected Region and Store filter.',
      },
      {
        name: 'Catalog Revenue Percentile',
        expression: 'Percentile = ((TotalCatalogProducts - RankByRevenue) / (TotalCatalogProducts - 1)) × 100',
        notes: 'Returns 100% when TotalCatalogProducts <= 1; RankByRevenue = 1 is highest-grossing SKU.',
      },
      {
        name: 'Store Coverage % & Location Share %',
        expression: 'StoreCoverage% = (ProductActiveStores / ScopeActiveStores) × 100\nStoreOrRegionShare% = (EntityProductRevenue / ProductTotalRevenue) × 100',
        notes: 'Identifies distribution gaps (low coverage SKUs) and anchor outlets (Top vs. Least Store).',
      },
    ],
  },
  {
    index: '03',
    module: 'Product Sales (Rankings & Regional Trends)',
    endpoint: 'GET /api/analytics/sales',
    sourceFile: 'server/store.ts (getProductSales)',
    summary: 'Ranks SKUs by Revenue, Quantity, or Orders alongside daily sales velocity and regional Average Order Value (AOV) benchmarks.',
    formulas: [
      {
        name: 'Ranked Product Performance',
        expression: 'Sort descending by active metric ∈ {TotalRevenue, TotalQuantity, OrderCount}\nUI Limit: 10–500 (default 100) · XLSX Export Limit: up to 20,000',
        notes: 'Supports optional Category narrowing inside the active Region/Store scope.',
      },
      {
        name: 'Daily Time-Series Rollup',
        expression: 'DailyRevenue(d) = Σ grossSale   |   DailyQty(d) = Σ quantity   |   DailyOrders(d) = Σ distinctOrders',
        notes: 'Aggregated per ISO calendar date across all matching stores.',
      },
      {
        name: 'Regional Average Order Value (AOV)',
        expression: 'RegionAOV = RegionTotalRevenue / RegionTotalOrders   (0 if RegionTotalOrders == 0)',
        notes: 'Compares basket monetization across all loaded regions.',
      },
    ],
  },
  {
    index: '04',
    module: 'Product Contribution (Hierarchy & Cumulative Share)',
    endpoint: 'GET /api/analytics/contribution',
    sourceFile: 'server/store.ts (getContribution)',
    summary: 'Decomposes total sales and unit volume across Category, Sub-Category, and individual Product levels with running cumulative contribution.',
    formulas: [
      {
        name: 'Category & Sub-Category Revenue Share %',
        expression: 'RevenueShare%(g) = (Σ_{p ∈ g} Revenue_p / ScopeTotalRevenue) × 100',
        notes: 'Sub-categories are keyed as Category + "\\x1f" + SubCategory to avoid cross-department collisions.',
      },
      {
        name: 'Category & Sub-Category Quantity Share %',
        expression: 'QuantityShare%(g) = (Σ_{p ∈ g} Quantity_p / ScopeTotalQuantity) × 100',
        notes: 'Active when user switches viewMode to Quantity.',
      },
      {
        name: 'Cumulative Contribution Curve %',
        expression: 'Cumulative%(k) = min(100, Σ_{i=1..k} ActiveShare%_i)',
        notes: 'Computed after sorting products descending by Revenue (revenue mode) or Quantity (quantity mode).',
      },
    ],
  },
  {
    index: '05',
    module: 'Product Concentration (Pareto & HHI Risk)',
    endpoint: 'GET /api/analytics/concentration',
    sourceFile: 'server/store.ts (getConcentration)',
    summary: 'Quantifies catalog revenue dependency using the Herfindahl–Hirschman Index, Top-N cohort shares, Pareto thresholds, and intra-category concentration.',
    formulas: [
      {
        name: 'Herfindahl–Hirschman Index (HHI)',
        expression: 'HHI = Σ_{i=1..N} ( (Revenue_i / TotalRevenue) × 100 )²   [range: 0 to 10,000]',
        notes: 'Classification: HHI < 250 = Low Concentration · 250 <= HHI < 1,000 = Moderate · HHI >= 1,000 = High Concentration.',
      },
      {
        name: 'Pareto SKU Thresholds (50% / 80% / 90%)',
        expression: 'ProductsForT% = min { k : CumulativeRevenue%(k) >= T }   for T ∈ {50, 80, 90}',
        notes: 'Counts exact number of top-ranked SKUs needed to generate 50%, 80% (Pareto), and 90% of scope sales.',
      },
      {
        name: 'Top-N Cohort Dependency Buckets',
        expression: 'TopN_RevShare% = (Σ_{i=1..min(N, total)} Revenue_i / TotalRevenue) × 100   for N ∈ {10, 20, 30, 50, 100}',
        notes: 'Parallel calculation performed for Quantity Share % in each bucket.',
      },
      {
        name: 'Pareto Curve Coordinates & Sampling',
        expression: 'Catalog%(k) = (k / TotalProducts) × 100\nSampled at ranks 1..20, every stride = max(1, floor(N / 60)), and final rank N',
        notes: 'Preserves sharp head-of-curve fidelity while keeping chart point counts responsive.',
      },
      {
        name: 'Category-Level Top-5 & Top-10 Concentration',
        expression: 'CatTopKShare% = (Σ_{i=1..K} TopProductRev_in_Category / CategoryTotalRevenue) × 100   for K ∈ {5, 10}',
        notes: 'Reveals categories overly dependent on a few hero SKUs.',
      },
    ],
  },
  {
    index: '06',
    module: 'Product Assessment Comparison (Unit-Aware Benchmarking)',
    endpoint: 'GET /api/analytics/comparison',
    sourceFile: 'server/store.ts (getComparison)',
    summary: 'Compares up to 6 products side-by-side or benchmarks 1 product across up to 40 regions/stores while guarding against Kilogram vs. Piece unit distortion.',
    formulas: [
      {
        name: 'Order Reach % (Basket Penetration)',
        expression: 'OrderReach% = (ProductOrders / ScopeTotalOrders) × 100\nLocation Mode: (ProductOrders_loc / TotalOrders_loc) × 100',
        notes: 'Unit-invariant adoption metric showing what percentage of all customer bills included the SKU.',
      },
      {
        name: 'MRP Realization %',
        expression: 'MrpRealization% = (AvgPricePerUnit / AvgMRP) × 100   (100% if AvgMRP == 0)',
        notes: 'Values below 100% reflect discounting/markdowns; values above 100% flag potential pricing/MRP anomalies.',
      },
      {
        name: 'Void Rate %',
        expression: 'VoidRate% = (VoidAmount / (ProductRevenue + VoidAmount)) × 100',
        notes: 'Measures value lost to cancellations/voids relative to attempted gross sales.',
      },
      {
        name: 'Revenue per Active Store',
        expression: 'RevPerStore = ProductRevenue / ProductActiveStoreCount',
        notes: 'Normalizes sales productivity for SKUs with unequal store distribution.',
      },
      {
        name: 'Mixed-Unit Guard Rule',
        expression: 'Trigger Warning if |{ lowercase(unit_i) for i in selectedProducts }| > 1',
        notes: 'Alerts analysts to compare Price/Unit, Revenue, Order Reach %, and Discount Rate % instead of raw Quantity.',
      },
    ],
  },
  {
    index: '07',
    module: 'Top of Each Store (Leaders & Slow Movers)',
    endpoint: 'GET /api/analytics/top-of-store',
    sourceFile: 'server/store.ts (getTopOfStore)',
    summary: 'Isolates store-level or region-level top performers and slowest active movers under Revenue, Quantity, or Order Count sorting.',
    formulas: [
      {
        name: 'Top-N Store Leaders',
        expression: 'TopProducts = sortDesc(ScopeProducts, metric).slice(0, clamp(topN, 10, 50))',
        notes: 'Default topN = 25 (configurable in Analysis Preferences).',
      },
      {
        name: 'Bottom-N Slowest Active Movers',
        expression: 'ActivePool = filter(ScopeProducts, totalRevenue > 0 OR totalQuantity > 0)\nBottomProducts = reverse(ActivePool.slice(-clamp(bottomN, 5, 25)))',
        notes: 'Excludes zero-activity rows and reverses slice so the slowest positive-moving SKU appears first.',
      },
    ],
  },
  {
    index: '08',
    module: 'Product Bundles & Basket Analysis',
    endpoint: 'GET /api/analytics/basket',
    sourceFile: 'server/store.ts (getBasketAnalysis)',
    summary: 'Reconstructs multi-item bills from Order IDs to compute association rules (Support, Confidence, Lift) alongside explicit Gift Hamper / Bundle performance.',
    formulas: [
      {
        name: 'Average Items per Order & Average Basket Value',
        expression: 'AvgItemsPerOrder = (Σ distinctSKUsInOrder) / TotalOrdersAnalyzed\nAvgBasketValue = (Σ OrderRevenue) / TotalOrdersAnalyzed',
        notes: 'Counts distinct Product IDs per order using compact Uint32Array index sets.',
      },
      {
        name: 'Co-Purchase Pair Generation',
        expression: 'For every order with n >= 2 distinct items: generate unordered pairs (A, B) where A < B\nItem loop capped at min(n, 35) per bill · Output filtered by Count(A ∩ B) >= minCoOccurrences (top 60)',
        notes: '35-item cap prevents quadratic blowup on bulk wholesale invoices while keeping retail baskets exact.',
      },
      {
        name: 'Support %',
        expression: 'Support(A, B)% = (OrdersContaining(A ∩ B) / TotalOrdersAnalyzed) × 100',
        notes: 'Share of all analyzed bills containing both Product A and Product B.',
      },
      {
        name: 'Directional Confidence (A → B and B → A)',
        expression: 'Confidence(A → B)% = (Count(A ∩ B) / Count(A)) × 100\nConfidence(B → A)% = (Count(A ∩ B) / Count(B)) × 100',
        notes: 'Conditional probability of buying the companion item given the anchor item is in the basket.',
      },
      {
        name: 'Association Lift Ratio',
        expression: 'Lift(A, B) = Confidence(A → B) / P(B) = (Count(A ∩ B) × TotalOrders) / (Count(A) × Count(B))',
        notes: 'Lift > 1.0 indicates positive co-purchase affinity; Lift = 1.0 indicates statistical independence.',
      },
      {
        name: 'Explicit Bundle Share of Sales %',
        expression: 'BundleRevenueShare% = (BundleRevenue / TotalOrderRevenue) × 100',
        notes: 'Tracks ERP Bundle Name rows (e.g., Gift Hampers) and surfaces top 8 component SKUs by revenue.',
      },
    ],
  },
  {
    index: '09',
    module: 'Timing Analysis (Intra-Month Patterns)',
    endpoint: 'GET /api/analytics/timing',
    sourceFile: 'server/store.ts (getTimingAnalysis)',
    summary: 'Exposes operational revenue and order volume peaks by calendar date, weekday average, 24-hour clock, and 7×24 weekday-by-hour heatmap.',
    formulas: [
      {
        name: 'Daily Average Order Value',
        expression: 'DailyAOV(d) = DailyRevenue(d) / DailyOrders(d)   (0 if DailyOrders == 0)',
        notes: 'Computed for each distinct calendar date observed in the dataset.',
      },
      {
        name: 'Weekday Average Daily Revenue',
        expression: 'AvgDailyRevenue(w) = TotalRevenue(w) / max(1, |DistinctDatesObserved(w)|)',
        notes: 'Normalizes weekday totals when a month contains 5 Saturdays vs. 4 Tuesdays.',
      },
      {
        name: 'Hourly & 7×24 Heatmap Aggregation',
        expression: 'HourBin(h) = Σ(Revenue, Qty, Orders) for h ∈ [0..23]\nHeatmapCell(w, h) = Σ(Revenue, Orders) for w ∈ [Mon..Sun], h ∈ [0..23]',
        notes: 'Single-month operational pattern scope; surfaces peak demand windows per store or region.',
      },
      {
        name: 'Peak Detection',
        expression: 'PeakDate = argmax_d(Revenue) · PeakWeekday = argmax_w(Revenue) · PeakHour = argmax_h(Revenue)',
        notes: 'Highlights top revenue day, weekday, and hour directly in KPI cards.',
      },
    ],
  },
  {
    index: '10',
    module: 'Product Data Checks (14-Rule Audit Engine)',
    endpoint: 'GET /api/analytics/data-checks · /export',
    sourceFile: 'server/ingest.ts · server/store.ts · server/exportXlsx.ts',
    summary: 'Audits every ingested line item and cross-file SKU catalog for completeness, pricing integrity, barcode corruption, outlier discounting, and spreadsheet export safety.',
    formulas: [
      {
        name: 'Clean Row Rate %',
        expression: 'CleanRowRate% = max(0, ((TotalRowsAudited - min(TotalRowsAudited, CriticalCount + WarningCount)) / TotalRowsAudited) × 100)',
        notes: 'Info-level notices (Multi-Barcode, Unusual Void, Bundle Mismatch) do not penalize the Clean Row Rate.',
      },
      {
        name: 'Critical Validation Rules (5 Checks)',
        expression: 'MISSING_PRODUCT_ID: productId == ""\nMISSING_PRODUCT_NAME: productName == ""\nINVALID_QUANTITY: !isVoid AND quantity <= 0\nINVALID_PRICE: mrp <= 0 OR grossSale < 0 OR grossSale > (mrp × quantity × 1.05 + 1)\nNEGATIVE_DISCOUNT: !isVoid AND !isRefOrder(orderId) AND discount < 0',
        notes: '5% + 1 currency unit tolerance on Gross Sale vs. MRP × Quantity avoids rounding false positives.',
      },
      {
        name: 'Warning Rules & Dynamic Discount Outlier Threshold (6 Checks)',
        expression: 'MISSING_BARCODE: barcode == ""  |  SCIENTIFIC_BARCODE: /^\\d+(\\.\\d+)?[eE]\\+\\d+$/\nMISSING_CATEGORY: !category OR !subCategory  |  MISSING_UNIT_OR_SIZE: unit == ""\nEXCESSIVE_DISCOUNT: (posDiscount / (grossSale + posDiscount)) × 100 >= thresholdPct OR posDiscount > grossSale',
        notes: 'thresholdPct is dynamically adjustable in Settings (15%–60%, default 25%); Scientific Barcode check is toggleable.',
      },
      {
        name: 'Cross-File Product Metadata Consistency',
        expression: 'INCONSISTENT_METADATA triggered per ProductID if:\n  |NamesSeen| > 1  OR  |CategoriesSeen| > 1  OR  |UnitsSeen| > 1\n  OR  (maxMRP - minMRP) / minMRP > 0.15  (> 15% MRP variance)',
        notes: 'Evaluated across all loaded regional files simultaneously to catch ERP master-data drift.',
      },
      {
        name: 'Informational Rules (3 Checks) & Export Injection Guard',
        expression: 'MULTI_BARCODE: barcode.includes(",")  |  UNUSUAL_VOID: isVoid == true\nBUNDLE_MISMATCH: (BundleID > 0 && !BundleName) OR (BundleID ∈ {-1,0} && BundleName != "")\nCSV/XLSX Sanitizer: prefix "\'" if string matches /^[=+\\-@\\t\\r]/',
        notes: 'Prevents CSV/Excel formula injection when downloading audited records or analytical reports.',
      },
    ],
  },
  {
    index: '11',
    module: 'Prediction (Custom 1–365 Day Store-Product Forecast)',
    endpoint: 'GET /api/analytics/prediction?forecastDays=30',
    sourceFile: 'server/store.ts (getPrediction) · server/ingest.ts',
    summary: 'Zero-cost local Holt damped-trend time-series engine combining 5-bucket intra-month OLS momentum, normalized store weekday seasonality, and uncertainty bands across any chosen 1–365 day window (7d–90d presets or typed custom days) with plain-English What/Why/When/How/What-Next explanations.',
    formulas: [
      {
        name: '5-Bucket OLS Momentum Slope',
        expression: 'Buckets B_0..B_4 = 6-day intra-month SKU revenue buckets\nOLS_Slope = Σ(t_i - t̄)(B_i - B̄) / Σ(t_i - t̄)²\nMomentum% = clamp(((4 × OLS_Slope) / B̄) × 100, -28%, +35%)',
        notes: 'Clamped to prevent short-term spikes or stockouts from causing runaway extrapolations.',
      },
      {
        name: 'Store Weekday Seasonality Index',
        expression: 'W(d) = clamp(AvgDailyStoreRev(weekday(d)) / OverallDailyStoreAvg, 0.72, 1.35)',
        notes: 'Captures weekend vs. weekday shopping rhythms unique to each selected store.',
      },
      {
        name: 'Holt Damped-Trend Daily Forecast (h = 1..forecastDays, up to 365 days)',
        expression: 'DampFactor(h) = Σ_{k=1..h} φ^k   with φ = 0.96/day\nDailyForecast(h) = max(0, DailyBaseline × (1 + DailySlope × DampFactor(h))) × W(weekday(h))',
        notes: 'Sums h = 1..forecastDays (e.g. 7d, 15d, 30d, 45d, 60d, 90d, or any custom day count up to 365).',
      },
      {
        name: 'Confidence Score & Low/High Uncertainty Band',
        expression: 'Confidence% = clamp(45 + 25×(ActiveDays/ObservedDays) + 18×min(1, Orders/25) + 8×Consistency, 45, 92)\nHalfWidth(h) = (0.14 + (1 - Confidence/100)×0.32) × (1 + 0.35 × sqrt(h / 180))',
        notes: 'Band widens smoothly over longer forecast windows and tightens for steady daily staples.',
      },
      {
        name: 'Deterministic Plain-English 5-Part Explanation',
        expression: 'Templates populated locally from observed metrics: What (baseline & share), Why (momentum & bill reach), When (best day & reorder lead), How (local trend + weekday pattern), What Next (selected forecastDays range)',
        notes: '100% deterministic TypeScript templates — $0.00 API cost and zero external LLM dependency.',
      },
    ],
  },
  {
    index: '12',
    module: 'Recommendation (Store Assortment & Network Allocation)',
    endpoint: 'GET /api/analytics/recommendation',
    sourceFile: 'server/store.ts (getRecommendation)',
    summary: 'Dual-mode prescriptive engine: By Store recommends what to buy more, introduce from regional winners, or drop/reduce; By Product identifies which regions and stores should stock more vs. less.',
    formulas: [
      {
        name: 'By-Store 100-Point Priority Score',
        expression: 'Score = 35×VelocityPercentile + 25×(0.6×OrderReachNorm + 0.4×ActiveDayRatio) + 20×MomentumNorm + 20×MarginHealth\nMarginHealth = clamp(1 - (DiscountRate%/100)×1.6 - (VoidRate%/100)×2.5, 0, 1)',
        notes: 'High scores (>= 62) map to Buy More (+30%) or Protect Core Stock; low scores (<= 34) map to Reduce Order (-40%) or Consider Dropping.',
      },
      {
        name: 'Missing Regional Bestsellers (Introduce Opportunities)',
        expression: 'Candidate SKUs = Top regional SKUs selling in >= 2 sibling stores with StoreSales == 0 in selected store',
        notes: 'Ranks assortment gaps by sibling-store average sales so store managers see proven local demand.',
      },
      {
        name: 'By-Product Regional & Store Demand Index',
        expression: 'DemandIndex(loc) = (SKU_Revenue(loc) / LocationTotalRevenue(loc)) / NetworkAvgShare%\nNetworkAvgShare% = (ProductNetworkRevenue / AllNetworkRevenue) × 100',
        notes: 'Normalizes for store size so a small store punching above its weight (Index >= 1.15×) gets recognized accurately.',
      },
      {
        name: 'Allocation Action Thresholds (More vs. Less)',
        expression: 'DemandIndex >= 1.20× (or >= 1.05× & Momentum > +6%)  →  Allocate/Stock More (+20% to +35%)\nUnserved high-traffic store (StoreRev >= regional median & SKU == 0)  →  Launch Here\nDemandIndex <= 0.72× (or <= 0.85× & Momentum < -5%)  →  Allocate/Stock Less (-25% to -45%)',
        notes: 'Every single recommendation attaches a data-cited plain-English reason explaining the exact driver.',
      },
    ],
  },
  {
    index: '13',
    module: 'Cover Days Requirement (Store-Product Stock Planning)',
    endpoint: 'GET /api/analytics/cover-days',
    sourceFile: 'server/store.ts (getCoverDaysRequirement)',
    summary: 'Computes exact inventory quantity needed to cover 30 days (default) or any custom target horizon (1–365 days) for each product in a store based on observed daily run rate, momentum, and variability safety buffer.',
    formulas: [
      {
        name: 'Daily Average Run Rate & Base Cover Quantity',
        expression: 'DailyAvgQty = ObservedQuantity / max(1, ObservedTradingDays)\nBaseRequiredQty(D) = DailyAvgQty × D   [default D = 30 days, selectable 1–365]',
        notes: 'Uses true calendar trading days observed in the store so intermittent items are not overestimated.',
      },
      {
        name: 'Performance-Adjusted Requirement',
        expression: 'TrendFactor = clamp(1 + (Momentum% / 100) × 0.45, 0.75, 1.30)\nPerformanceRequiredQty(D) = DailyAvgQty × TrendFactor × D',
        notes: 'Scales required quantity moderately up for growing items and moderately down for softening items.',
      },
      {
        name: 'Variability Safety Buffer & Recommended Order Qty',
        expression: 'SafetyBuffer% = round(clamp(8 + (1 - ActiveDays/ObservedDays)×14 + (Momentum% > 10 ? 5 : 0), 8, 28))\nRecommendedOrderQty(D) = unitRound(PerformanceRequiredQty × (1 + SafetyBuffer%/100))',
        notes: 'Rounds up to whole integers for count units (Piece/Pack/Box) and keeps 2 decimals for weight/volume units (kg/L).',
      },
      {
        name: 'Net Replenishment & Current Days of Cover',
        expression: 'CurrentCoverDays = OnHandQty / (DailyAvgQty × TrendFactor)\nNetQtyToOrder = max(0, RecommendedOrderQty(D) - OnHandQty)',
        notes: 'Computed instantaneously in the browser when a planner enters current on-hand store inventory.',
      },
    ],
  },
  {
    index: '14',
    module: 'Opening & Closing Stock & Internal Transfer Engine',
    endpoint: 'POST /api/stock/upload|complete · GET /api/stock/analysis',
    sourceFile: 'server/stockStore.ts',
    summary: 'Streams 100–300 MB single-day Opening & Closing Stock files (24 ERP columns, user-declared report date), cross-checks closing stock against multi-month PIO cover days, flags urgent immediate-transfer SKUs in red, and builds Donor → Store internal transfer orders.',
    formulas: [
      {
        name: 'Store & Product Cross-Join Key',
        expression: 'Match inventorySourceID == PIO.StoreCode (exact) → fallback norm(inventorySourceName) == norm(PIO.StoreName)\nJoin demand on (StoreKey, productID); unmatched WAREHOUSE/DC sources stay in Donor Pool',
        notes: 'Also catches active PIO-sold store×product pairs missing from the stock sheet as 0 closing stock.',
      },
      {
        name: 'Effective Closing Stock & Remaining Cover Days',
        expression: 'EffectiveClosing = max(0, stockClosing)   [negative stock preserved in UI, treated as 0d cover]\nAdjustedDailyQty = (ObservedQty / StoreObservedDays) × TrendFactor\nCurrentCoverDays = EffectiveClosing / AdjustedDailyQty',
        notes: 'Handles negative ERP closing balances (e.g. -3, -6) safely without negative cover-day math.',
      },
      {
        name: 'Red Immediate-Transfer & Status Classification',
        expression: 'IMMEDIATE_TRANSFER (RED): AdjustedDailyQty > 0 AND (stockClosing <= 0 OR CurrentCoverDays <= UrgentDays [default 7d])\nNEEDS_ATTENTION (AMBER): UrgentDays < CurrentCoverDays < 0.6 × CoverDays\nOVERSTOCK_DONOR (TEAL): Warehouse stock > 0 OR CurrentCoverDays > 1.5 × CoverDays (Surplus = EffectiveClosing - TargetCoverQty)',
        notes: 'Idle store stock with 0 PIO sales (NO_SALES_STOCK) is also eligible to donate surplus units.',
      },
      {
        name: 'Greedy Donor → Store Transfer Allocation',
        expression: 'Sort needing stores by (IMMEDIATE first, lowest CurrentCoverDays, highest ShortageCost)\nDonor Priority Score = 4×IsWarehouse + 2×SameRegion → allocate min(RemainingNeed, DonorRemainingSurplus)',
        notes: 'Never drops any donor store below its own TargetCoverQty; unfillable shortages are flagged for Vendor PO.',
      },
    ],
  },
];

export const EXPORT_LIST_IDS: Array<{ id: string; module: string; description: string }> = [
  { id: 'loaded-datasets', module: 'Import Data', description: 'Loaded regional files with row/order/store/product counts and validation flags' },
  { id: 'product-catalog', module: 'Product Info', description: 'Filtered & sorted full product catalog (up to 20,000 SKUs)' },
  { id: 'product-store-breakdown', module: 'Product Info', description: 'Per-store revenue, quantity, orders, discount & share % for selected SKU' },
  { id: 'ranked-product-sales', module: 'Product Sales', description: 'Ranked product performance table matching active sort & category filter' },
  { id: 'contribution-products', module: 'Contribution', description: 'Individual SKU revenue/quantity shares and running cumulative %' },
  { id: 'contribution-categories', module: 'Contribution', description: 'Category-level SKU count, sales, quantity & share %' },
  { id: 'contribution-subcategories', module: 'Contribution', description: 'Sub-category contribution breakdown (up to 500 sub-categories)' },
  { id: 'concentration-buckets', module: 'Concentration', description: 'HHI, 50%/80%/90% SKU thresholds & Top-10/20/30/50/100 cohort dependency' },
  { id: 'concentration-pareto', module: 'Concentration', description: 'Sampled Pareto curve coordinates (Catalog % vs Cumulative Sales/Qty %)' },
  { id: 'concentration-categories', module: 'Concentration', description: 'Category-level Top-5 and Top-10 SKU concentration shares' },
  { id: 'comparison-products', module: 'Comparison', description: 'Side-by-side matrix for up to 6 selected products across all normalized KPIs' },
  { id: 'comparison-locations', module: 'Comparison', description: 'Single-product benchmark across up to 40 regions or stores' },
  { id: 'top-of-store-top', module: 'Top of Store', description: 'Top-N (10–50) leaders for active store/region by chosen metric' },
  { id: 'top-of-store-bottom', module: 'Top of Store', description: 'Bottom-N (5–25) slowest active positive-moving SKUs' },
  { id: 'basket-bundles', module: 'Basket & Bundles', description: 'Explicit bundle performance with top 8 component SKUs per bundle' },
  { id: 'basket-pairs', module: 'Basket & Bundles', description: 'Frequently bought together pairs with Support, Confidence & Lift' },
  { id: 'timing-by-date', module: 'Timing Analysis', description: 'Daily gross sales, quantity, orders & AOV by calendar date' },
  { id: 'timing-by-weekday', module: 'Timing Analysis', description: 'Weekday totals & normalized average daily revenue (Mon–Sun)' },
  { id: 'timing-by-hour', module: 'Timing Analysis', description: '24-hour distribution of revenue, quantity & order volume' },
  { id: 'data-checks-inconsistent', module: 'Data Checks', description: 'Cross-file product IDs with conflicting names, categories, units, or >15% MRP variance' },
  { id: 'data-checks-flagged', module: 'Data Checks', description: 'Row-level audit records filtered by active issue code & discount threshold' },
  { id: 'prediction-products', module: 'Prediction', description: 'Per-store 50-day and 6-month sales/quantity forecasts, Low–High bounds & confidence %' },
  { id: 'recommendation-store-buy', module: 'Recommendation', description: 'Store-level Buy More priorities & missing regional bestsellers with reasoning' },
  { id: 'recommendation-store-drop', module: 'Recommendation', description: 'Store-level Drop or Reduce stock candidates with score & plain-English rationale' },
  { id: 'recommendation-product-regions', module: 'Recommendation', description: 'Product-level regional allocation plan with Demand Index & store coverage' },
  { id: 'recommendation-product-stores', module: 'Recommendation', description: 'Product-level stores to Stock More / Launch Here vs. Stock Less with reasoning' },
  { id: 'cover-days-requirement', module: 'Cover Days', description: 'Per-store product cover-days stock sheet (base qty, safety buffer, recommended order qty & value)' },
  { id: 'stock-alerts', module: 'Opening & Closing Stock', description: 'Red Immediate-Transfer and Needs-Attention store-SKU rows with closing stock, cover days & recommended donor' },
  { id: 'stock-transfer-plan', module: 'Opening & Closing Stock', description: 'Ready-to-dispatch From Donor Store/WH → To Needing Store internal transfer order plan with before/after cover days' },
  { id: 'stock-full-snapshot', module: 'Opening & Closing Stock', description: 'Complete Opening & Closing Stock audit sheet across all evaluated stores, warehouses, and products' },
];
