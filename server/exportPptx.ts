import PptxGenJS from 'pptxgenjs';
import {
  API_ENDPOINTS,
  EXPORT_LIST_IDS,
  EXTERNAL_SERVICES,
  MODULE_FORMULAS,
  TOOLS_CATALOG,
} from '../src/data/techSpecsData.ts';

// Safe CJS/ESM constructor resolution for pptxgenjs
const PptxConstructor: typeof PptxGenJS =
  (PptxGenJS as unknown as { default?: typeof PptxGenJS }).default ?? PptxGenJS;

const C = {
  paper: 'F6F5F0',
  surface: 'FFFFFF',
  subtle: 'FAF9F5',
  band: 'EFECE5',
  ink: '1C1C1A',
  muted: '5E5C56',
  border: 'DDD9CE',
  borderStrong: 'C6C1B5',
  teal: '0F766E',
  amber: 'B45309',
  crimson: 'B91C1C',
};

const FONT_HEAD = 'Calibri';
const FONT_BODY = 'Calibri';
const FONT_MONO = 'Consolas';

const TOTAL_SLIDES = 10 + MODULE_FORMULAS.length + 1; // 22 slides total

function addChrome(
  slide: PptxGenJS.Slide,
  title: string,
  section: string,
  slideNumber: number,
  subtitle?: string,
) {
  slide.background = { color: C.paper };

  // Top subtle bar
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.08,
    fill: { color: C.ink },
    line: { color: C.ink, width: 0 },
  });

  // Section kicker & page indicator
  slide.addText(section, {
    x: 0.55,
    y: 0.24,
    w: 9.5,
    h: 0.25,
    fontFace: FONT_BODY,
    fontSize: 10,
    bold: true,
    color: C.teal,
    margin: 0,
  });

  slide.addText(`PIO ANALYSER · Technical Reference`, {
    x: 9.8,
    y: 0.24,
    w: 2.98,
    h: 0.25,
    fontFace: FONT_BODY,
    fontSize: 9,
    color: C.muted,
    align: 'right',
    margin: 0,
  });

  // Main slide title
  slide.addText(title, {
    x: 0.55,
    y: 0.5,
    w: 12.23,
    h: 0.45,
    fontFace: FONT_HEAD,
    fontSize: 21,
    bold: true,
    color: C.ink,
    margin: 0,
  });

  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.55,
      y: 0.96,
      w: 12.23,
      h: 0.3,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.muted,
      margin: 0,
    });
  }

  // Hairline divider under header
  slide.addShape('line', {
    x: 0.55,
    y: subtitle ? 1.3 : 1.02,
    w: 12.23,
    h: 0,
    line: { color: C.borderStrong, width: 0.75 },
  });

  // Footer hairline & slide number
  slide.addShape('line', {
    x: 0.55,
    y: 7.08,
    w: 12.23,
    h: 0,
    line: { color: C.border, width: 0.75 },
  });

  slide.addText('PIO Analyser — Architecture, Tools, API Cost Inventory & Module Formulas', {
    x: 0.55,
    y: 7.14,
    w: 9.5,
    h: 0.24,
    fontFace: FONT_BODY,
    fontSize: 8.5,
    color: C.muted,
    margin: 0,
  });

  slide.addText(`${slideNumber} / ${TOTAL_SLIDES}`, {
    x: 11.4,
    y: 7.14,
    w: 1.38,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 8.5,
    color: C.muted,
    align: 'right',
    margin: 0,
  });
}

function headerCell(text: string, align: 'left' | 'right' | 'center' = 'left'): PptxGenJS.TableCell {
  return {
    text,
    options: {
      bold: true,
      color: C.paper,
      fill: { color: C.ink },
      fontFace: FONT_BODY,
      fontSize: 9,
      align,
      valign: 'middle',
      margin: [4, 6, 4, 6],
    },
  };
}

function bodyCell(
  text: string,
  opts?: {
    mono?: boolean;
    bold?: boolean;
    color?: string;
    fill?: string;
    align?: 'left' | 'right' | 'center';
    fontSize?: number;
  },
): PptxGenJS.TableCell {
  return {
    text,
    options: {
      fontFace: opts?.mono ? FONT_MONO : FONT_BODY,
      fontSize: opts?.fontSize ?? 8.5,
      bold: opts?.bold ?? false,
      color: opts?.color ?? C.ink,
      fill: { color: opts?.fill ?? C.surface },
      align: opts?.align ?? 'left',
      valign: 'top',
      margin: [4, 6, 4, 6],
    },
  };
}

export async function buildTechSpecsPptxBuffer(): Promise<{
  buffer: Buffer;
  fileName: string;
}> {
  const pptx = new PptxConstructor();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'PIO Analyser';
  pptx.company = 'PIO Analyser';
  pptx.subject = 'Complete Technical Architecture, Tech Stack, API Cost Directory & Module Formulas';
  pptx.title = 'PIO Analyser — Tech Stack, APIs & Analysis Formulas';

  const generatedDate = new Date().toISOString().slice(0, 10);
  const totalFormulas = MODULE_FORMULAS.reduce((acc, m) => acc + m.formulas.length, 0);
  const activeToolsCount = TOOLS_CATALOG.filter((t) => t.status === 'Active').length;
  const inactiveToolsCount = TOOLS_CATALOG.filter((t) => t.status === 'Inactive').length;

  let slideNum = 1;

  // =========================================================================
  // SLIDE 1: COVER SLIDE
  // =========================================================================
  {
    const slide = pptx.addSlide();
    slide.background = { color: C.paper };

    // Left dark vertical editorial band
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: 0.42,
      h: 7.5,
      fill: { color: C.ink },
      line: { color: C.ink, width: 0 },
    });

    // PIO Emblem Box
    slide.addShape('roundRect', {
      x: 0.95,
      y: 0.9,
      w: 1.1,
      h: 0.56,
      rectRadius: 0.08,
      fill: { color: C.surface },
      line: { color: C.ink, width: 1.5 },
    });
    slide.addText('PIO', {
      x: 0.95,
      y: 0.9,
      w: 1.1,
      h: 0.56,
      fontFace: FONT_HEAD,
      fontSize: 16,
      bold: true,
      color: C.ink,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });

    slide.addText('PRODUCT-IN-ORDERS SALES ANALYTICS PLATFORM', {
      x: 2.25,
      y: 1.03,
      w: 9.5,
      h: 0.3,
      fontFace: FONT_BODY,
      fontSize: 11,
      bold: true,
      color: C.teal,
      margin: 0,
    });

    slide.addText('PIO Analyser\nTechnical Architecture, Tools,\nAPIs, Costs & Module Formulas', {
      x: 0.95,
      y: 1.75,
      w: 11.4,
      h: 2.2,
      fontFace: FONT_HEAD,
      fontSize: 34,
      bold: true,
      color: C.ink,
      lineSpacingMultiple: 1.15,
      margin: 0,
    });

    slide.addText(
      `Complete engineering specification covering frontend and backend technologies, streaming CSV/XLSX ingestion, all ${API_ENDPOINTS.length} REST endpoints with per-call cost breakdown, ${EXPORT_LIST_IDS.length} Excel export lists, and every mathematical formula across all ${MODULE_FORMULAS.length} analytical modules.`,
      {
        x: 0.95,
        y: 4.1,
        w: 10.6,
        h: 0.85,
        fontFace: FONT_BODY,
        fontSize: 13,
        color: C.muted,
        lineSpacingMultiple: 1.3,
        margin: 0,
      },
    );

    // 4-metric executive summary strip
    const kpis = [
      {
        label: 'Technologies & Packages',
        value: `${TOOLS_CATALOG.length}`,
        sub: `${activeToolsCount} active · ${inactiveToolsCount} unused template`,
      },
      {
        label: 'Backend REST APIs',
        value: `${API_ENDPOINTS.length}`,
        sub: 'Self-hosted Express 4 on port 3000',
      },
      {
        label: 'Metered API Cost / Use',
        value: '$0.00',
        sub: '0 external paid or LLM API calls',
      },
      {
        label: 'Analytical Formulas',
        value: `${totalFormulas}`,
        sub: `Across all ${MODULE_FORMULAS.length} modules + 14 audit checks`,
      },
    ];

    kpis.forEach((k, idx) => {
      const bx = 0.95 + idx * 2.94;
      slide.addShape('roundRect', {
        x: bx,
        y: 5.25,
        w: 2.74,
        h: 1.35,
        rectRadius: 0.08,
        fill: { color: C.surface },
        line: { color: C.borderStrong, width: 1 },
      });
      slide.addText(k.label, {
        x: bx + 0.16,
        y: 5.38,
        w: 2.42,
        h: 0.25,
        fontFace: FONT_BODY,
        fontSize: 9.5,
        color: C.muted,
        margin: 0,
      });
      slide.addText(k.value, {
        x: bx + 0.16,
        y: 5.66,
        w: 2.42,
        h: 0.45,
        fontFace: FONT_MONO,
        fontSize: 22,
        bold: true,
        color: idx === 2 ? C.teal : C.ink,
        margin: 0,
      });
      slide.addText(k.sub, {
        x: bx + 0.16,
        y: 6.18,
        w: 2.42,
        h: 0.3,
        fontFace: FONT_BODY,
        fontSize: 8.5,
        color: C.muted,
        margin: 0,
      });
    });

    slide.addText(`Generated ${generatedDate} · Full-Stack TypeScript (React 19 + Vite 8 + Express 4 + Node 22)`, {
      x: 0.95,
      y: 6.9,
      w: 11.4,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 9,
      color: C.muted,
      margin: 0,
    });
  }

  // =========================================================================
  // SLIDE 2: FULL-STACK ARCHITECTURE & REQUEST LIFECYCLE
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    addChrome(
      slide,
      'Full-Stack System Architecture & Data Flow',
      '01 · Architecture Overview',
      slideNum,
      'Single-server TypeScript monorepo serving the React 19 SPA and deterministic Node.js/Express analytics engine on port 3000.',
    );

    const layers = [
      {
        title: 'Frontend SPA Layer (Browser)',
        accent: C.teal,
        items: [
          'React 19.0 + TypeScript 7 SPA bundled with Vite 8',
          'Tailwind CSS 4 warm-paper editorial design system (#F6F5F0)',
          `${MODULE_FORMULAS.length} workspace views (Import + 11 analytics modules) + Region & Store filters`,
          'Recharts 3.11 interactive SVG charts (Pareto, Bar, Line, Area, Forecast Bands)',
          'Smart Upload Client: <= 4 MB via Multer FormData; > 4 MB sliced into 4 MB binary chunks',
          '350 ms job poller (/api/jobs) for real-time ingestion progress',
        ],
      },
      {
        title: 'Backend API Layer (Express 4 · Port 3000)',
        accent: C.amber,
        items: [
          `server.ts hosts ${API_ENDPOINTS.length} REST endpoints + Vite dev middleware (or static dist/ in prod)`,
          'Multer disk storage (<= 12 files, max 300 MB/file) + chunked raw octet-stream endpoints',
          'Async JobManager queues non-blocking background parsing via setImmediate',
          'Input clamping & validation on all numeric, scope, and export query params',
          'ExcelJS (.xlsx), PptxGenJS (.pptx), and sanitized CSV export pipelines',
          'Socket tuning: requestTimeout = 0, keepAlive = 120s for large streams',
        ],
      },
      {
        title: 'Analytics & Storage Engine (In-Memory RAM)',
        accent: C.ink,
        items: [
          'Zero external database — session-scoped DatasetSlice map per uploaded file',
          'csv-parse (256 KB stream buffer) + ExcelJS WorkbookReader streaming parser',
          'SHA-256 content fingerprinting + 34-column canonical header mapper',
          'Pre-aggregated Map indexes enable sub-50ms scoped analytics queries',
          'Compact Uint32Array basket dictionary minimizes RAM for 100k+ orders',
          '14-rule automated audit engine evaluates every row during ingestion',
        ],
      },
    ];

    layers.forEach((col, idx) => {
      const cx = 0.55 + idx * 4.16;
      slide.addShape('roundRect', {
        x: cx,
        y: 1.5,
        w: 3.92,
        h: 3.75,
        rectRadius: 0.08,
        fill: { color: C.surface },
        line: { color: C.borderStrong, width: 1 },
      });
      slide.addShape('rect', {
        x: cx,
        y: 1.5,
        w: 3.92,
        h: 0.44,
        fill: { color: col.accent },
        line: { color: col.accent, width: 0 },
      });
      slide.addText(col.title, {
        x: cx + 0.14,
        y: 1.55,
        w: 3.64,
        h: 0.34,
        fontFace: FONT_HEAD,
        fontSize: 11.5,
        bold: true,
        color: C.paper,
        valign: 'middle',
        margin: 0,
      });

      const bullets = col.items.map((text) => ({
        text,
        options: { bullet: { code: '2022' }, paraSpaceAfter: 6 },
      }));
      slide.addText(bullets, {
        x: cx + 0.16,
        y: 2.06,
        w: 3.6,
        h: 3.08,
        fontFace: FONT_BODY,
        fontSize: 9.8,
        color: C.ink,
        valign: 'top',
        margin: 0,
      });
    });

    // End-to-End Pipeline Flow Box at bottom
    slide.addShape('roundRect', {
      x: 0.55,
      y: 5.45,
      w: 12.23,
      h: 1.42,
      rectRadius: 0.08,
      fill: { color: C.subtle },
      line: { color: C.borderStrong, width: 1 },
    });
    slide.addText('End-to-End Data Processing Pipeline', {
      x: 0.75,
      y: 5.56,
      w: 11.8,
      h: 0.28,
      fontFace: FONT_HEAD,
      fontSize: 11,
      bold: true,
      color: C.ink,
      margin: 0,
    });

    const steps = [
      '1. Upload\nCSV/XLSX (<=300 MB)\n4 MB Binary Chunks',
      '2. Validate\nSHA-256 Dedupe\n34-Col Header Match',
      '3. Stream Parse\n256 KB Buffer\nYield / 5,000 Rows',
      '4. Index & Audit\n9 Map Indexes +\n14 Quality Rules',
      '5. Query & Export\nScoped REST JSON +\nXLSX / CSV / PPTX',
    ];
    steps.forEach((st, idx) => {
      const sx = 0.75 + idx * 2.4;
      slide.addShape('roundRect', {
        x: sx,
        y: 5.9,
        w: 2.22,
        h: 0.84,
        rectRadius: 0.06,
        fill: { color: C.surface },
        line: { color: C.border, width: 1 },
      });
      slide.addText(st, {
        x: sx + 0.08,
        y: 5.94,
        w: 2.06,
        h: 0.76,
        fontFace: FONT_BODY,
        fontSize: 8.8,
        color: C.ink,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 3: 34-COLUMN PIO SCHEMA & IN-MEMORY INDEX STRUCTURES
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    addChrome(
      slide,
      '34-Column PIO Data Schema & In-Memory Indexes',
      '01 · Architecture Overview',
      slideNum,
      'Flexible regex header matcher (server/schema.ts) normalizes regional ERP exports into pre-aggregated analytical structures.',
    );

    // Left: Schema box
    slide.addShape('roundRect', {
      x: 0.55,
      y: 1.48,
      w: 5.85,
      h: 5.4,
      rectRadius: 0.08,
      fill: { color: C.surface },
      line: { color: C.borderStrong, width: 1 },
    });
    slide.addText('Supported PIO Columns (6 Required + 28 Enriched)', {
      x: 0.75,
      y: 1.62,
      w: 5.45,
      h: 0.3,
      fontFace: FONT_HEAD,
      fontSize: 12,
      bold: true,
      color: C.ink,
      margin: 0,
    });

    slide.addText('Required Canonical Columns (6)', {
      x: 0.75,
      y: 2.0,
      w: 5.45,
      h: 0.24,
      fontFace: FONT_BODY,
      fontSize: 9.5,
      bold: true,
      color: C.crimson,
      margin: 0,
    });
    slide.addText(
      'Store Name · Order ID (falls back to Invoice Number) · Product ID · Product (Name) · Quantity Ordered · Gross Sale',
      {
        x: 0.75,
        y: 2.26,
        w: 5.45,
        h: 0.55,
        fontFace: FONT_MONO,
        fontSize: 9,
        color: C.ink,
        fill: { color: C.subtle },
        margin: 6,
      },
    );

    slide.addText('Supported Enriched Columns (28 Optional)', {
      x: 0.75,
      y: 2.95,
      w: 5.45,
      h: 0.24,
      fontFace: FONT_BODY,
      fontSize: 9.5,
      bold: true,
      color: C.teal,
      margin: 0,
    });
    slide.addText(
      'Store ID, Region (auto-inferred from filename if absent), Reference Order ID, Invoice Number, Order Sub ID, Order Date, Order Time, Size, Category, Brand, Sub Category, Barcode, Batch Variant ID, HSN / SAC Code, Unit, Void Amount, MRP, Void Quantity, Void Date, Void Time, Void Flag, Manufacturer ID, Discount Total Value, Discount Remarks, Discount IDs, Discount Names, Payment Mode, Bundle ID, Bundle Name',
      {
        x: 0.75,
        y: 3.22,
        w: 5.45,
        h: 1.85,
        fontFace: FONT_MONO,
        fontSize: 8.5,
        color: C.ink,
        fill: { color: C.subtle },
        margin: 6,
      },
    );

    slide.addText('Multi-File Baseline Validation', {
      x: 0.75,
      y: 5.2,
      w: 5.45,
      h: 0.24,
      fontFace: FONT_BODY,
      fontSize: 9.5,
      bold: true,
      color: C.ink,
      margin: 0,
    });
    slide.addText(
      'Every subsequent regional upload is compared case-insensitively against the first loaded file’s normalized headers. Missing or extra columns are surfaced in Import Data without blocking valid parsing, and truncated ERP headers trigger a secondary prefix fallback pass.',
      {
        x: 0.75,
        y: 5.46,
        w: 5.45,
        h: 1.25,
        fontFace: FONT_BODY,
        fontSize: 9.5,
        color: C.muted,
        margin: 0,
      },
    );

    // Right: Indexes table
    const indexRows: PptxGenJS.TableRow[] = [
      [headerCell('In-Memory Index'), headerCell('Key Structure'), headerCell('Analytical Purpose')],
      [
        bodyCell('stores', { mono: true, bold: true }),
        bodyCell('Region||Code||Name', { mono: true, fontSize: 8 }),
        bodyCell('Outlet totals: revenue, qty, orders, discount, voids, lines'),
      ],
      [
        bodyCell('products', { mono: true, bold: true }),
        bodyCell('ProductID', { mono: true, fontSize: 8 }),
        bodyCell('Catalog metadata, MRP accumulator & cross-row conflict sets'),
      ],
      [
        bodyCell('productStoreStats', { mono: true, bold: true }),
        bodyCell('StoreKey + ProductID', { mono: true, fontSize: 8 }),
        bodyCell('Core fact table powering Sales, Contribution, Pareto, Comparison, Top-of-Store'),
      ],
      [
        bodyCell('dailyStoreStats', { mono: true, bold: true }),
        bodyCell('StoreKey + ISO_Date', { mono: true, fontSize: 8 }),
        bodyCell('Daily revenue, quantity & order time series per store'),
      ],
      [
        bodyCell('productDailyStats', { mono: true, bold: true }),
        bodyCell('ProductID -> Region+Date', { mono: true, fontSize: 8 }),
        bodyCell('O(1) single-SKU daily sales trend lookup in Product Info'),
      ],
      [
        bodyCell('timingStats', { mono: true, bold: true }),
        bodyCell('StoreKey + Weekday + Hr', { mono: true, fontSize: 8 }),
        bodyCell('Weekday averages, 24-hour curve & 7×24 operational heatmap'),
      ],
      [
        bodyCell('discountTypeStats & paymentModeStats', { mono: true, bold: true }),
        bodyCell('StoreKey + Type / Mode', { mono: true, fontSize: 8 }),
        bodyCell('Promo campaign leakage & tender revenue share split'),
      ],
      [
        bodyCell('bundleStats', { mono: true, bold: true }),
        bodyCell('StoreKey + BundleName', { mono: true, fontSize: 8 }),
        bodyCell('Explicit Gift Hamper / Bundle totals & top component SKUs'),
      ],
      [
        bodyCell('basketOrders', { mono: true, bold: true }),
        bodyCell('Compact Uint32Array[]', { mono: true, fontSize: 8 }),
        bodyCell('Dictionary-encoded multi-item bills for Support/Confidence/Lift mining'),
      ],
    ];

    slide.addTable(indexRows, {
      x: 6.6,
      y: 1.48,
      w: 6.18,
      colW: [1.7, 1.75, 2.73],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 4, 5, 6: TECH STACK & TOOLS (3 CLEAN SLIDES)
  // =========================================================================
  const techSlideGroups: Array<{
    title: string;
    subtitle: string;
    layers: Array<(typeof TOOLS_CATALOG)[number]['layer']>;
  }> = [
    {
      title: 'Tech Stack (1/3): Frontend UI & Visualization',
      subtitle: 'Browser-side libraries powering the interactive 11-module workspace, charts, and typography.',
      layers: ['Frontend UI'],
    },
    {
      title: 'Tech Stack (2/3): Backend Server, Ingestion & Export',
      subtitle: 'Node.js & Express libraries handling chunked uploads, streaming CSV/XLSX parsing, analytics, and file exports.',
      layers: ['Backend & Ingestion'],
    },
    {
      title: 'Tech Stack (3/3): Build Tooling & Pre-Installed Packages',
      subtitle: 'Development/bundling toolchain plus transparent audit of unused template dependencies in package.json.',
      layers: ['Build & Tooling', 'Pre-Installed (Inactive)'],
    },
  ];

  for (const group of techSlideGroups) {
    slideNum += 1;
    const slide = pptx.addSlide();
    addChrome(slide, group.title, '02 · Tools & Technology Stack', slideNum, group.subtitle);

    const items = TOOLS_CATALOG.filter((t) => group.layers.includes(t.layer));
    const rows: PptxGenJS.TableRow[] = [
      [
        headerCell('Tool / Package'),
        headerCell('Version'),
        headerCell('Status'),
        headerCell('Purpose in PIO Analyser'),
        headerCell('Where Used'),
      ],
      ...items.map((t, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(`${t.name}\n(${t.layer})`, { bold: true, fill: bg, fontSize: 8.5 }),
          bodyCell(t.version, { mono: true, fill: bg, fontSize: 8.5 }),
          bodyCell(t.status, {
            bold: true,
            color: t.status === 'Active' ? C.teal : C.amber,
            fill: bg,
            fontSize: 8.5,
          }),
          bodyCell(t.purpose, { fill: bg, fontSize: 8.5 }),
          bodyCell(t.whereUsed, { mono: true, color: C.muted, fill: bg, fontSize: 8 }),
        ];
      }),
    ];

    slide.addTable(rows, {
      x: 0.55,
      y: 1.5,
      w: 12.23,
      colW: [2.45, 1.25, 0.95, 5.18, 2.4],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 7: API COST ECONOMICS & EXTERNAL SERVICES
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    addChrome(
      slide,
      'API Cost Per Use & External Services Audit',
      '03 · API Directory & Cost Analysis',
      slideNum,
      '100% of analytical computation executes deterministically in local Express TypeScript routes with zero metered API charges.',
    );

    const summaryCards = [
      {
        title: 'Internal Backend REST APIs',
        metric: `${API_ENDPOINTS.length} Endpoints`,
        cost: '$0.00 / call',
        desc: 'Served directly by Express 4 on port 3000 inside the application container.',
        color: C.teal,
      },
      {
        title: 'External Paid / AI API Calls',
        metric: '0 Active Calls',
        cost: '$0.00 / use',
        desc: 'No LLM prompts, paid geo/enrichment APIs, or metered cloud database queries.',
        color: C.teal,
      },
      {
        title: 'Operating Cost Model',
        metric: 'Compute Only',
        cost: 'Fixed Host RAM/CPU',
        desc: 'Only standard Node.js runtime hosting applies regardless of row or query volume.',
        color: C.ink,
      },
    ];

    summaryCards.forEach((card, idx) => {
      const cx = 0.55 + idx * 4.16;
      slide.addShape('roundRect', {
        x: cx,
        y: 1.5,
        w: 3.92,
        h: 1.55,
        rectRadius: 0.08,
        fill: { color: C.surface },
        line: { color: C.borderStrong, width: 1 },
      });
      slide.addText(card.title, {
        x: cx + 0.16,
        y: 1.62,
        w: 3.6,
        h: 0.24,
        fontFace: FONT_BODY,
        fontSize: 9.5,
        color: C.muted,
        margin: 0,
      });
      slide.addText(`${card.metric} · ${card.cost}`, {
        x: cx + 0.16,
        y: 1.9,
        w: 3.6,
        h: 0.4,
        fontFace: FONT_MONO,
        fontSize: 14,
        bold: true,
        color: card.color,
        margin: 0,
      });
      slide.addText(card.desc, {
        x: cx + 0.16,
        y: 2.38,
        w: 3.6,
        h: 0.55,
        fontFace: FONT_BODY,
        fontSize: 9,
        color: C.muted,
        margin: 0,
      });
    });

    slide.addText('External Services & Third-Party SDK Status', {
      x: 0.55,
      y: 3.28,
      w: 12.23,
      h: 0.3,
      fontFace: FONT_HEAD,
      fontSize: 12.5,
      bold: true,
      color: C.ink,
      margin: 0,
    });

    const extRows: PptxGenJS.TableRow[] = [
      [
        headerCell('External Service / SDK'),
        headerCell('Provider'),
        headerCell('Status'),
        headerCell('Purpose & Runtime Behavior'),
        headerCell('Pricing Model'),
        headerCell('Cost / Use', 'right'),
      ],
      ...EXTERNAL_SERVICES.map((svc, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(svc.name, { bold: true, fill: bg, fontSize: 9 }),
          bodyCell(svc.provider, { fill: bg, fontSize: 9 }),
          bodyCell(svc.status, {
            bold: true,
            color: svc.status === 'Active' ? C.teal : C.muted,
            fill: bg,
            fontSize: 9,
          }),
          bodyCell(svc.purpose, { fill: bg, fontSize: 9 }),
          bodyCell(svc.pricingModel, { fill: bg, fontSize: 8.8 }),
          bodyCell(svc.costPerUse, {
            mono: true,
            bold: true,
            color: C.teal,
            fill: bg,
            align: 'right',
            fontSize: 9,
          }),
        ];
      }),
    ];

    slide.addTable(extRows, {
      x: 0.55,
      y: 3.65,
      w: 12.23,
      colW: [2.25, 1.3, 1.3, 3.63, 2.35, 1.4],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 8: BACKEND REST APIs (PART 1 — SYSTEM, UPLOAD & WORKSPACE)
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    const groupApis = API_ENDPOINTS.filter(
      (a) => a.group === 'System & Upload' || a.group === 'Workspace & Jobs',
    );
    addChrome(
      slide,
      `Backend REST API Catalog (1/3): Upload, Jobs & Workspace (${groupApis.length} Routes)`,
      '03 · API Directory & Cost Analysis',
      slideNum,
      'Handles health checks, direct & 4 MB chunked binary file uploads, sample data seeding, job polling, and memory cleanup.',
    );

    const rows: PptxGenJS.TableRow[] = [
      [
        headerCell('Method'),
        headerCell('Endpoint Path'),
        headerCell('Inputs / Parameters'),
        headerCell('Purpose'),
        headerCell('Cost / Use', 'right'),
      ],
      ...groupApis.map((api, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        const mColor =
          api.method === 'GET' ? C.teal : api.method === 'POST' ? C.amber : C.crimson;
        return [
          bodyCell(api.method, { mono: true, bold: true, color: mColor, fill: bg, fontSize: 8 }),
          bodyCell(api.path, { mono: true, bold: true, fill: bg, fontSize: 8 }),
          bodyCell(api.params, { mono: true, color: C.muted, fill: bg, fontSize: 7.5 }),
          bodyCell(api.purpose, { fill: bg, fontSize: 8 }),
          bodyCell(api.costPerUse, {
            mono: true,
            color: C.teal,
            fill: bg,
            align: 'right',
            fontSize: 8,
          }),
        ];
      }),
    ];

    slide.addTable(rows, {
      x: 0.55,
      y: 1.45,
      w: 12.23,
      colW: [0.8, 2.35, 2.75, 5.13, 1.2],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 9: BACKEND REST APIs (PART 2 — ANALYTICS MODULES)
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    const analyticsApis = API_ENDPOINTS.filter((a) => a.group === 'Analytics Modules');
    addChrome(
      slide,
      `Backend REST API Catalog (2/3): Analytics Modules (${analyticsApis.length} Routes)`,
      '03 · API Directory & Cost Analysis',
      slideNum,
      'Scoped analytical query routes computing deterministic metrics across products, stores, baskets, timing, and data quality.',
    );

    const rows: PptxGenJS.TableRow[] = [
      [
        headerCell('Method'),
        headerCell('Endpoint Path'),
        headerCell('Query / Path Params'),
        headerCell('Purpose'),
        headerCell('Cost / Use', 'right'),
      ],
      ...analyticsApis.map((api, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(api.method, { mono: true, bold: true, color: C.teal, fill: bg, fontSize: 8 }),
          bodyCell(api.path, { mono: true, bold: true, fill: bg, fontSize: 8 }),
          bodyCell(api.params, { mono: true, color: C.muted, fill: bg, fontSize: 7.5 }),
          bodyCell(api.purpose, { fill: bg, fontSize: 8 }),
          bodyCell(api.costPerUse, {
            mono: true,
            color: C.teal,
            fill: bg,
            align: 'right',
            fontSize: 8,
          }),
        ];
      }),
    ];

    slide.addTable(rows, {
      x: 0.55,
      y: 1.45,
      w: 12.23,
      colW: [0.8, 2.55, 2.9, 4.78, 1.2],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 10: BACKEND REST APIs (PART 3 — EXPORT ROUTES & 24 XLSX LISTS)
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    const exportApis = API_ENDPOINTS.filter((a) => a.group === 'Export');
    addChrome(
      slide,
      `Backend REST API Catalog (3/3): Exports & All ${EXPORT_LIST_IDS.length} Excel Export Lists`,
      '03 · API Directory & Cost Analysis',
      slideNum,
      'Styled .xlsx workbooks (ExcelJS), sanitized .csv audit logs, and widescreen .pptx technical documentation.',
    );

    const exportRows: PptxGenJS.TableRow[] = [
      [
        headerCell('Method'),
        headerCell('Endpoint Path'),
        headerCell('Parameters'),
        headerCell('Purpose'),
        headerCell('Cost / Use', 'right'),
      ],
      ...exportApis.map((api, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(api.method, { mono: true, bold: true, color: C.teal, fill: bg, fontSize: 8 }),
          bodyCell(api.path, { mono: true, bold: true, fill: bg, fontSize: 8 }),
          bodyCell(api.params, { mono: true, color: C.muted, fill: bg, fontSize: 7.5 }),
          bodyCell(api.purpose, { fill: bg, fontSize: 8 }),
          bodyCell(api.costPerUse, {
            mono: true,
            color: C.teal,
            fill: bg,
            align: 'right',
            fontSize: 8,
          }),
        ];
      }),
    ];

    slide.addTable(exportRows, {
      x: 0.55,
      y: 1.44,
      w: 12.23,
      colW: [0.75, 2.6, 2.75, 4.93, 1.2],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });

    slide.addText(
      `All ${EXPORT_LIST_IDS.length} Supported Excel ExportListId Targets (GET /api/export/xlsx?list=...)`,
      {
        x: 0.55,
        y: 3.12,
        w: 12.23,
        h: 0.26,
        fontFace: FONT_HEAD,
        fontSize: 10.5,
        bold: true,
        color: C.ink,
        margin: 0,
      },
    );

    const splitIdx = Math.ceil(EXPORT_LIST_IDS.length / 2);
    const leftHalf = EXPORT_LIST_IDS.slice(0, splitIdx);
    const rightHalf = EXPORT_LIST_IDS.slice(splitIdx);

    const buildListTable = (items: typeof EXPORT_LIST_IDS): PptxGenJS.TableRow[] => [
      [headerCell('list ID'), headerCell('Module'), headerCell('Exported Dataset')],
      ...items.map((item, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(item.id, { mono: true, bold: true, fill: bg, fontSize: 7.2 }),
          bodyCell(item.module, { color: C.teal, fill: bg, fontSize: 7.2 }),
          bodyCell(item.description, { color: C.muted, fill: bg, fontSize: 7.2 }),
        ];
      }),
    ];

    slide.addTable(buildListTable(leftHalf), {
      x: 0.55,
      y: 3.5,
      w: 5.98,
      colW: [1.88, 1.15, 2.95],
      border: { type: 'solid', color: C.border, pt: 0.5 },
      autoPage: false,
    });

    slide.addTable(buildListTable(rightHalf), {
      x: 6.8,
      y: 3.5,
      w: 5.98,
      colW: [1.88, 1.15, 2.95],
      border: { type: 'solid', color: C.border, pt: 0.5 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDES 11–21: ALL 11 MODULES — ONE DEDICATED FORMULA SLIDE EACH
  // =========================================================================
  for (const mod of MODULE_FORMULAS) {
    slideNum += 1;
    const slide = pptx.addSlide();
    addChrome(
      slide,
      `Module ${mod.index}: ${mod.module}`,
      `04 · Analysis Formulas (${mod.index} of ${MODULE_FORMULAS.length})`,
      slideNum,
      mod.summary,
    );

    // Metadata strip (endpoint & source file)
    slide.addShape('roundRect', {
      x: 0.55,
      y: 1.44,
      w: 12.23,
      h: 0.42,
      rectRadius: 0.06,
      fill: { color: C.band },
      line: { color: C.border, width: 0.75 },
    });
    slide.addText(`API Endpoint: ${mod.endpoint}`, {
      x: 0.72,
      y: 1.5,
      w: 6.8,
      h: 0.3,
      fontFace: FONT_MONO,
      fontSize: 8.8,
      bold: true,
      color: C.ink,
      valign: 'middle',
      margin: 0,
    });
    slide.addText(`Source: ${mod.sourceFile}`, {
      x: 7.6,
      y: 1.5,
      w: 5.02,
      h: 0.3,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      color: C.muted,
      align: 'right',
      valign: 'middle',
      margin: 0,
    });

    const dense = mod.formulas.length >= 6;
    const fSize = dense ? 7.8 : 8.5;
    const exprSize = dense ? 7.6 : 8.2;

    const formulaRows: PptxGenJS.TableRow[] = [
      [
        headerCell('Metric / Rule'),
        headerCell('Exact Formula / Computation Logic'),
        headerCell('Implementation Notes & Guards'),
      ],
      ...mod.formulas.map((f, idx) => {
        const bg = idx % 2 === 0 ? C.surface : C.subtle;
        return [
          bodyCell(f.name, { bold: true, fill: bg, fontSize: fSize }),
          bodyCell(f.expression, { mono: true, color: C.ink, fill: bg, fontSize: exprSize }),
          bodyCell(f.notes, { color: C.muted, fill: bg, fontSize: fSize }),
        ];
      }),
    ];

    slide.addTable(formulaRows, {
      x: 0.55,
      y: 2.0,
      w: 12.23,
      colW: [2.5, 5.95, 3.78],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      autoPage: false,
    });
  }

  // =========================================================================
  // SLIDE 22: SECURITY, PERFORMANCE & BUILT-IN SAMPLE DATASET SPECS
  // =========================================================================
  slideNum += 1;
  {
    const slide = pptx.addSlide();
    addChrome(
      slide,
      'Security Hardening, Performance Limits & Sample Dataset',
      '05 · Operations & Guardrails',
      slideNum,
      'Engineering safeguards built into ingestion, query execution, spreadsheet exports, and memory management.',
    );

    const panels = [
      {
        title: 'Security & Data Hygiene Safeguards',
        accent: C.crimson,
        rows: [
          ['CSV / XLSX Formula Injection Guard', 'Text cells starting with =, +, -, @, \\t, or \\r are prefixed with a single quote (\') before writing.'],
          ['Path Traversal Prevention', 'All uploaded temp files are resolved and verified against UPLOAD_DIR + path.sep before read/write/unlink.'],
          ['Strict File Extension & Size Gates', 'Only .csv and .xlsx extensions allowed; hard server cap of 300 MB per file and 10 MB per binary chunk.'],
          ['Zero Secret / Credential Exposure', 'No external API keys required; all analytics execute locally on server-side session memory.'],
          ['Automatic Temp File Cleanup', 'Temp uploads are unlinked in finally{} after parsing; abandoned chunk sessions auto-expire after 30 minutes.'],
        ],
      },
      {
        title: 'Performance Tuning & Built-In Sample Dataset',
        accent: C.teal,
        rows: [
          ['Streaming Ingestion Throughput', '256 KB CSV read buffer + ExcelJS streaming WorkbookReader with setImmediate() yield every 5,000 rows.'],
          ['Chunked Proxy Bypass', 'Client automatically splits files > 4 MB into 4 MB sequential octet-stream chunks to stay beneath 32 MB proxy limits.'],
          ['Memory-Compact Baskets', 'Order items stored as Uint32Array dictionary indices; co-purchase pair loops capped at 35 items per order.'],
          ['Long-Running Socket Config', 'Express server disables requestTimeout (0) and sets keepAliveTimeout = 120s for large uploads and exports.'],
          ['Built-In 4-Region Sample Dataset', '104 stores & 71 SKUs across Bangalore, Chennai/Coimbatore, Hyderabad, and North — includes real edge cases (scientific barcodes, multi-barcodes, Gift Hampers, voids).'],
        ],
      },
    ];

    panels.forEach((panel, pIdx) => {
      const px = pIdx === 0 ? 0.55 : 6.8;
      slide.addText(panel.title, {
        x: px,
        y: 1.48,
        w: 5.98,
        h: 0.32,
        fontFace: FONT_HEAD,
        fontSize: 12,
        bold: true,
        color: panel.accent,
        margin: 0,
      });

      const tblRows: PptxGenJS.TableRow[] = [
        [headerCell('Control / Feature'), headerCell('Implementation Specification')],
        ...panel.rows.map(([k, v], idx) => {
          const bg = idx % 2 === 0 ? C.surface : C.subtle;
          return [
            bodyCell(k, { bold: true, fill: bg, fontSize: 8.5 }),
            bodyCell(v, { color: C.muted, fill: bg, fontSize: 8.5 }),
          ];
        }),
      ];

      slide.addTable(tblRows, {
        x: px,
        y: 1.86,
        w: 5.98,
        colW: [2.05, 3.93],
        border: { type: 'solid', color: C.border, pt: 0.75 },
        autoPage: false,
      });
    });
  }

  const rawOutput = await pptx.write({ outputType: 'nodebuffer' });
  const buffer = Buffer.isBuffer(rawOutput) ? rawOutput : Buffer.from(rawOutput as ArrayBuffer);

  return {
    buffer,
    fileName: 'PIO-Analyser-Tech-Architecture-APIs-Formulas.pptx',
  };
}
