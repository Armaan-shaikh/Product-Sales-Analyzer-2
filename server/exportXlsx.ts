import ExcelJS from 'exceljs';
import type { ExportListId } from '../src/types/pio.ts';
import {
  formatCompactNum,
  renderAreaLineChartPng,
  renderHeatmapPng,
  renderHorizontalBarChartPng,
  renderVerticalBarChartPng,
} from './chartImage.ts';
import { stockStore } from './stockStore.ts';
import { analyticsStore } from './store.ts';

export interface ListExportParams {
  list: ExportListId;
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
  sortBy?: string;
  limit?: number;
  viewMode?: 'revenue' | 'quantity' | 'orders';
  tier?: '50' | '80' | '90' | 'tail' | 'all';
  forecastDays?: number;
  productId?: string;
  productIds?: string[];
  selectAll?: boolean;
  mode?: 'products' | 'locations';
  locationDimension?: 'region' | 'store';
  topN?: number;
  bottomN?: number;
  metric?: 'revenue' | 'quantity' | 'orders';
  minCoOccurrences?: number;
  discountThresholdPct?: number;
  flagScientificBarcodes?: boolean;
  issueCode?: string;
  coverDays?: number;
  urgentDays?: number;
  maxDistanceKm?: number;
  status?: string;
}

// Neutralize spreadsheet formula injection in text cells
function safeCellValue(val: unknown): string | number | boolean | null {
  if (val == null) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? Number(val.toFixed(4)) : 0;
  if (typeof val === 'boolean') return val;
  const s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function slugify(raw: string, maxLen = 36): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, maxLen) || 'data'
  );
}

function firstParam(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

function addSingleListSheet(
  wb: ExcelJS.Workbook,
  rawName: string,
  headers: string[],
  rows: Array<Array<unknown>>,
) {
  const cleanName = rawName.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'List';
  const ws = wb.addWorksheet(cleanName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = ws.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFF6F5F0' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1C1C1A' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 22;

  for (const row of rows) {
    ws.addRow(row.map(safeCellValue));
  }

  headers.forEach((h, idx) => {
    let maxLen = h.length + 3;
    const sampleLimit = Math.min(rows.length, 80);
    for (let r = 0; r < sampleLimit; r++) {
      const cellStr = String(rows[r][idx] ?? '');
      if (cellStr.length + 2 > maxLen) {
        maxLen = cellStr.length + 2;
      }
    }
    ws.getColumn(idx + 1).width = Math.min(46, Math.max(12, maxLen));
  });
}

function addGraphSheet(wb: ExcelJS.Workbook, chartPng: Buffer) {
  const graphWs = wb.addWorksheet('graph', {
    views: [{ showGridLines: false }],
  });
  const imageId = wb.addImage({
    buffer: chartPng as unknown as ExcelJS.Buffer,
    extension: 'png',
  });
  graphWs.addImage(imageId, {
    tl: { col: 0.25, row: 0.4 },
    ext: { width: 960, height: 480 },
  });
}

export async function buildListWorkbookBuffer(
  params: ListExportParams,
): Promise<{ buffer: Buffer; fileName: string }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PIO Analyser';
  wb.created = new Date();

  const storeFirst = firstParam(params.store);
  const regionFirst = firstParam(params.region);
  const scopeSlug =
    Array.isArray(params.store) && params.store.length > 1
      ? `${params.store.length}-stores`
      : storeFirst && storeFirst !== 'ALL'
        ? slugify(storeFirst.split('||').pop() || 'store')
        : Array.isArray(params.region) && params.region.length > 1
          ? `${params.region.length}-regions`
          : regionFirst && regionFirst !== 'ALL'
            ? slugify(regionFirst)
            : 'all-regions';

  let fileBase = `${params.list}-${scopeSlug}`;

  switch (params.list) {
    case 'loaded-datasets': {
      const ov = analyticsStore.getOverview({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Loaded Regional Datasets',
        [
          'File Name',
          'Regions',
          'Rows',
          'Orders',
          'Stores',
          'Products',
          'Gross Sales',
          'Date Min',
          'Date Max',
          'Schema Valid',
          'Duplicate Flag',
        ],
        ov.files.map((f) => [
          f.fileName,
          f.regions.join(', '),
          f.rowCount,
          f.orderCount,
          f.storeCount,
          f.productCount,
          Number(f.totalRevenue.toFixed(2)),
          f.dateRange?.min || '',
          f.dateRange?.max || '',
          f.schemaValidation.matchesBaseline ? 'Matched' : 'Mismatch',
          f.isDuplicate ? f.duplicateReason || 'Duplicate' : 'Unique',
        ]),
      );
      fileBase = `loaded-datasets-${scopeSlug}`;
      break;
    }

    case 'product-catalog': {
      const sortRaw = params.sortBy;
      const sortBy =
        sortRaw === 'quantity' || sortRaw === 'orders' || sortRaw === 'discount' || sortRaw === 'name'
          ? sortRaw
          : 'revenue';
      const list = analyticsStore.getProductsList({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        subCategory: params.subCategory,
        brand: params.brand,
        unit: params.unit,
        search: params.search,
        sortBy,
        limit: 20000,
      });

      addSingleListSheet(
        wb,
        'Products Catalog',
        [
          'Rank',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Brand',
          'Unit',
          'Size',
          'Barcode',
          'Avg MRP',
          'Total Quantity',
          'Total Revenue',
          'Avg Price / Unit',
          'Total Discount',
          'Discount Rate %',
          'Orders',
          'Active Stores',
          'Voids',
          'Sales Share %',
        ],
        list.items.map((p, idx) => [
          idx + 1,
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.brand,
          p.unit,
          p.size,
          p.barcode,
          Number(p.avgMrp.toFixed(2)),
          Number(p.totalQuantity.toFixed(3)),
          Number(p.totalRevenue.toFixed(2)),
          Number(p.avgPricePerUnit.toFixed(2)),
          Number(p.totalDiscount.toFixed(2)),
          Number(p.discountRatePct.toFixed(2)),
          p.orderCount,
          p.storeCount,
          p.voidCount,
          Number(p.revenueSharePct.toFixed(3)),
        ]),
      );
      fileBase = `products-catalog-by-${sortBy}-${scopeSlug}`;
      break;
    }

    case 'product-store-breakdown': {
      const detail = params.productId
        ? analyticsStore.getProductDetail(params.productId, {
            region: params.region,
            store: params.store,
            startDate: params.startDate,
            endDate: params.endDate,
          })
        : null;

      addSingleListSheet(
        wb,
        'Store Performance Breakdown',
        [
          'Rank',
          'Store Code',
          'Store Name',
          'Region',
          'Quantity',
          'Unit',
          'Orders',
          'Revenue',
          'Discount',
          'Void Amount',
          'Share %',
        ],
        (detail?.storeBreakdown || []).map((st, idx) => [
          idx + 1,
          st.storeCode,
          st.storeName,
          st.region,
          Number(st.quantity.toFixed(3)),
          detail?.product.unit || '',
          st.orders,
          Number(st.revenue.toFixed(2)),
          Number(st.discount.toFixed(2)),
          Number(st.voidAmount.toFixed(2)),
          Number(st.sharePct.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top Stores — ${detail?.product.name || params.productId || 'Product'}`,
          subtitle: 'Sales value by store',
          items: (detail?.storeBreakdown || []).slice(0, 15).map((st) => ({
            label: st.storeName,
            value: st.revenue,
            color: '#1C1C1A',
          })),
        }),
      );
      fileBase = `store-breakdown-${slugify(detail?.product.name || params.productId || 'product')}-${scopeSlug}`;
      break;
    }

    case 'product-daily-trend': {
      const detail = params.productId
        ? analyticsStore.getProductDetail(params.productId, {
            region: params.region,
            store: params.store,
            startDate: params.startDate,
            endDate: params.endDate,
          })
        : null;
      const trend = detail?.dailyTrend || [];
      addSingleListSheet(
        wb,
        'Daily Sales Trend',
        ['Date', 'Sales Value', 'Quantity', 'No of Bills'],
        trend.map((d) => [
          d.date,
          Number(d.revenue.toFixed(2)),
          Number(d.quantity.toFixed(3)),
          d.orders,
        ]),
      );
      addGraphSheet(
        wb,
        renderAreaLineChartPng({
          title: `Daily Sales Trend — ${detail?.product.name || params.productId || 'Product'}`,
          subtitle: `${trend.length} active days`,
          points: trend.map((d) => ({
            label: d.date.slice(5),
            primary: d.revenue,
          })),
          primaryLabel: 'Daily Sales Value',
          primaryColor: '#1C1C1A',
          fillPrimaryArea: true,
        }),
      );
      fileBase = `daily-trend-${slugify(detail?.product.name || params.productId || 'product')}-${scopeSlug}`;
      break;
    }

    case 'sales-daily-trend': {
      const sales = analyticsStore.getProductSales({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        sortBy: 'revenue',
        limit: 50,
      });
      addSingleListSheet(
        wb,
        'Daily Sales Trend',
        ['Date', 'Sales Value', 'Quantity', 'No of Bills'],
        sales.dailyTrend.map((d) => [
          d.date,
          Number(d.revenue.toFixed(2)),
          Number(d.quantity.toFixed(3)),
          d.orders,
        ]),
      );
      const catLabel = Array.isArray(params.category)
        ? params.category.length > 1
          ? `${params.category.length} categories`
          : params.category[0] || 'All'
        : params.category && params.category !== 'ALL'
          ? params.category
          : 'All';
      const catSlugVal = firstParam(params.category);
      const catSlug = Array.isArray(params.category) && params.category.length > 1
        ? `-${params.category.length}-cats`
        : catSlugVal
          ? `-${slugify(catSlugVal, 20)}`
          : '';
      addGraphSheet(
        wb,
        renderAreaLineChartPng({
          title: 'Daily Sales Trend',
          subtitle: `${sales.dailyTrend.length} days · Category: ${catLabel}`,
          points: sales.dailyTrend.map((d) => ({
            label: d.date.slice(5),
            primary: d.revenue,
          })),
          primaryLabel: 'Daily Sales Value',
          primaryColor: '#0F766E',
          fillPrimaryArea: true,
        }),
      );
      fileBase = `daily-sales-trend${catSlug}-${scopeSlug}`;
      break;
    }

    case 'sales-by-region': {
      const sales = analyticsStore.getProductSales({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        sortBy: 'revenue',
        limit: 50,
      });
      addSingleListSheet(
        wb,
        'Sales by Region',
        ['Region', 'Sales Value', 'Quantity', 'No of Bills', 'Avg Bill Value'],
        sales.regionComparison.map((r) => [
          r.region,
          Number(r.revenue.toFixed(2)),
          Number(r.quantity.toFixed(3)),
          r.orders,
          Number(r.avgOrderValue.toFixed(2)),
        ]),
      );
      const catLabel = Array.isArray(params.category)
        ? params.category.length > 1
          ? `${params.category.length} categories`
          : params.category[0] || 'All'
        : params.category && params.category !== 'ALL'
          ? params.category
          : 'All';
      const catSlugVal = firstParam(params.category);
      const catSlug = Array.isArray(params.category) && params.category.length > 1
        ? `-${params.category.length}-cats`
        : catSlugVal
          ? `-${slugify(catSlugVal, 20)}`
          : '';
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: 'Sales by Region',
          subtitle: `Category: ${catLabel}`,
          items: sales.regionComparison.map((r) => ({
            label: r.region,
            value: r.revenue,
            color: '#1C1C1A',
          })),
        }),
      );
      fileBase = `sales-by-region${catSlug}-${scopeSlug}`;
      break;
    }

    case 'ranked-product-sales': {
      const sortBy =
        params.sortBy === 'quantity' || params.sortBy === 'orders' ? params.sortBy : 'revenue';
      const limit = Math.min(Math.max(params.limit || 100, 10), 20000);
      const sales = analyticsStore.getProductSales({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        sortBy,
        limit,
      });

      addSingleListSheet(
        wb,
        `Ranked Products Top ${sales.items.length}`,
        [
          'Rank',
          'Product ID',
          'Product Name',
          'Brand',
          'Category',
          'Sub Category',
          'Unit',
          'Gross Sales',
          'Quantity Sold',
          'Orders',
          'Active Stores',
          'Sales Share %',
        ],
        sales.items.map((p, idx) => [
          idx + 1,
          p.productId,
          p.name,
          p.brand,
          p.category,
          p.subCategory,
          p.unit,
          Number(p.totalRevenue.toFixed(2)),
          Number(p.totalQuantity.toFixed(3)),
          p.orderCount,
          p.storeCount,
          Number(p.revenueSharePct.toFixed(3)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top Selling Products (Ranked by ${sortBy === 'quantity' ? 'Quantity' : sortBy === 'orders' ? 'No of Bills' : 'Value'})`,
          subtitle: `Top ${Math.min(15, sales.items.length)} products shown`,
          items: sales.items.slice(0, 15).map((p) => ({
            label: p.name,
            value:
              sortBy === 'quantity'
                ? p.totalQuantity
                : sortBy === 'orders'
                  ? p.orderCount
                  : p.totalRevenue,
            color: '#0F766E',
          })),
        }),
      );
      const catSlugVal = firstParam(params.category);
      const catSlug = Array.isArray(params.category) && params.category.length > 1
        ? `-${params.category.length}-cats`
        : catSlugVal
          ? `-${slugify(catSlugVal, 20)}`
          : '';
      fileBase = `ranked-product-performance-top-${sales.items.length}-by-${sortBy}${catSlug}-${scopeSlug}`;
      break;
    }

    case 'contribution-products': {
      const viewMode =
        params.viewMode === 'quantity' || params.viewMode === 'orders'
          ? params.viewMode
          : 'revenue';
      const contrib = analyticsStore.getContribution(
        {
          region: params.region,
          store: params.store,
          startDate: params.startDate,
          endDate: params.endDate,
        },
        { productLimit: 20000, sortBy: viewMode },
      );

      addSingleListSheet(
        wb,
        'Individual Product Shares',
        [
          'Rank',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Unit',
          'Sales Value',
          'Sales Share %',
          'Quantity Sold',
          'Qty Share %',
          'No of Bills',
          'Bills Share %',
          viewMode === 'quantity'
            ? 'Cumulative Qty %'
            : viewMode === 'orders'
              ? 'Cumulative Bills %'
              : 'Cumulative Sales %',
        ],
        contrib.byProduct.map((p, idx) => [
          idx + 1,
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.unit,
          Number(p.revenue.toFixed(2)),
          Number(p.revenueSharePct.toFixed(3)),
          Number(p.quantity.toFixed(3)),
          Number(p.quantitySharePct.toFixed(3)),
          p.orders,
          Number(p.ordersSharePct.toFixed(3)),
          Number(p.cumulativeRevenuePct.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top 15 Products Share (${viewMode === 'quantity' ? 'Quantity %' : viewMode === 'orders' ? 'Bills %' : 'Sales Value %'})`,
          subtitle: contrib.scopeLabel,
          valueSuffix: '%',
          items: contrib.byProduct.slice(0, 15).map((p) => ({
            label: p.name,
            value:
              viewMode === 'quantity'
                ? p.quantitySharePct
                : viewMode === 'orders'
                  ? p.ordersSharePct
                  : p.revenueSharePct,
            valueLabel: `${(viewMode === 'quantity' ? p.quantitySharePct : viewMode === 'orders' ? p.ordersSharePct : p.revenueSharePct).toFixed(2)}%`,
            color: '#1C1C1A',
          })),
        }),
      );
      fileBase = `individual-product-shares-by-${viewMode}-${scopeSlug}`;
      break;
    }

    case 'contribution-categories': {
      const viewMode =
        params.viewMode === 'quantity' || params.viewMode === 'orders'
          ? params.viewMode
          : 'revenue';
      const contrib = analyticsStore.getContribution(
        {
          region: params.region,
          store: params.store,
          startDate: params.startDate,
          endDate: params.endDate,
        },
        { productLimit: 10, sortBy: viewMode },
      );
      addSingleListSheet(
        wb,
        'Category Share',
        [
          'Rank',
          'Category',
          'Products',
          'Sales Value',
          'Sales Share %',
          'Quantity',
          'Qty Share %',
          'No of Bills',
          'Bills Share %',
        ],
        contrib.byCategory.map((c, idx) => [
          idx + 1,
          c.name,
          c.productCount,
          Number(c.revenue.toFixed(2)),
          Number(c.revenueSharePct.toFixed(2)),
          Number(c.quantity.toFixed(3)),
          Number(c.quantitySharePct.toFixed(2)),
          c.orders,
          Number(c.ordersSharePct.toFixed(2)),
        ]),
      );
      const catBarColors = ['#1C1C1A', '#0F766E', '#475569', '#B45309', '#64748B', '#78716C'];
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Category Share (${viewMode === 'quantity' ? '% of Quantity' : viewMode === 'orders' ? '% of No of Bills' : '% of Sales Value'})`,
          subtitle: contrib.scopeLabel,
          valueSuffix: '%',
          domainMax: 100,
          items: contrib.byCategory.map((c, idx) => {
            const pct =
              viewMode === 'quantity'
                ? c.quantitySharePct
                : viewMode === 'orders'
                  ? c.ordersSharePct
                  : c.revenueSharePct;
            return {
              label: c.name,
              value: pct,
              valueLabel: `${pct.toFixed(1)}%`,
              color: catBarColors[idx % catBarColors.length],
            };
          }),
        }),
      );
      fileBase = `category-contribution-by-${viewMode}-${scopeSlug}`;
      break;
    }

    case 'contribution-subcategories': {
      const viewMode =
        params.viewMode === 'quantity' || params.viewMode === 'orders'
          ? params.viewMode
          : 'revenue';
      const contrib = analyticsStore.getContribution(
        {
          region: params.region,
          store: params.store,
          startDate: params.startDate,
          endDate: params.endDate,
        },
        { productLimit: 500, sortBy: viewMode },
      );
      addSingleListSheet(
        wb,
        'Sub-Category Contribution',
        [
          'Rank',
          'Sub Category',
          'Category',
          'Sales Value',
          'Sales Share %',
          'Quantity',
          'Qty Share %',
          'No of Bills',
          'Bills Share %',
        ],
        contrib.bySubCategory.map((s, idx) => [
          idx + 1,
          s.name,
          s.category,
          Number(s.revenue.toFixed(2)),
          Number(s.revenueSharePct.toFixed(2)),
          Number(s.quantity.toFixed(3)),
          Number(s.quantitySharePct.toFixed(2)),
          s.orders,
          Number(s.ordersSharePct.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top Sub-Categories (${viewMode === 'quantity' ? '% of Quantity' : viewMode === 'orders' ? '% of No of Bills' : '% of Sales Value'})`,
          subtitle: contrib.scopeLabel,
          valueSuffix: '%',
          items: contrib.bySubCategory.slice(0, 12).map((s) => {
            const pct =
              viewMode === 'quantity'
                ? s.quantitySharePct
                : viewMode === 'orders'
                  ? s.ordersSharePct
                  : s.revenueSharePct;
            return {
              label: s.name,
              value: pct,
              valueLabel: `${pct.toFixed(1)}%`,
              color: '#0F766E',
            };
          }),
        }),
      );
      fileBase = `subcategory-contribution-by-${viewMode}-${scopeSlug}`;
      break;
    }

    case 'concentration-buckets': {
      const conc = analyticsStore.getConcentration({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Top-N Product Dependency',
        ['Cohort / Metric', 'Product Count', 'Sales Value', 'Sales Share %', 'Quantity Share %'],
        [
          ['Total Active Products', conc.totalProducts, Number(conc.totalRevenue.toFixed(2)), 100, 100],
          ['SKUs for 50% of Sales', conc.productsFor50Pct, '', 50, ''],
          ['SKUs for 80% of Sales (Pareto)', conc.productsFor80Pct, '', 80, ''],
          ['SKUs for 90% of Sales', conc.productsFor90Pct, '', 90, ''],
          [`HHI Concentration (${conc.hhiLabel})`, Number(conc.hhiIndex.toFixed(1)), '', '', ''],
          ...conc.topBuckets.map((b) => [
            b.label,
            b.count,
            Number(b.revenue.toFixed(2)),
            Number(b.revenueSharePct.toFixed(2)),
            Number(b.quantitySharePct.toFixed(2)),
          ]),
        ],
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: 'Sales Share of Your Top Products (Top 10 to Top 100)',
          subtitle: `${conc.totalProducts} active products · Concentration: ${conc.hhiLabel}`,
          valueSuffix: '%',
          items: conc.topBuckets.map((b) => ({
            label: b.label.replace(' Products', ''),
            value: Number(b.revenueSharePct.toFixed(1)),
            color: '#1C1C1A',
          })),
        }),
      );
      fileBase = `top-n-product-dependency-${scopeSlug}`;
      break;
    }

    case 'concentration-pareto': {
      const conc = analyticsStore.getConcentration({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Pareto Concentration Curve',
        ['Rank', 'Catalog %', 'Cumulative Sales %', 'Cumulative Qty %', 'Product at Rank'],
        conc.paretoCurve.map((pt) => [
          pt.rank,
          Number(pt.productPct.toFixed(2)),
          Number(pt.cumulativeRevenuePct.toFixed(2)),
          Number(pt.cumulativeQuantityPct.toFixed(2)),
          pt.productName,
        ]),
      );
      addGraphSheet(
        wb,
        renderAreaLineChartPng({
          title: 'How Sales Build Up Across Top Products',
          subtitle: `80% of sales come from ${conc.productsFor80Pct} of ${conc.totalProducts} products`,
          points: conc.paretoCurve.map((pt) => ({
            label: `#${pt.rank}`,
            primary: pt.cumulativeRevenuePct,
            secondary: pt.cumulativeQuantityPct,
          })),
          primaryLabel: 'Cumulative Sales %',
          secondaryLabel: 'Cumulative Quantity %',
          primaryColor: '#1C1C1A',
          secondaryColor: '#0F766E',
          secondaryDashed: true,
          fillPrimaryArea: true,
          valueSuffix: '%',
          domainMax: 100,
          referenceLine: { value: 80, label: '80% Sales Line', color: '#B45309' },
        }),
      );
      fileBase = `pareto-concentration-curve-${scopeSlug}`;
      break;
    }

    case 'concentration-categories': {
      const conc = analyticsStore.getConcentration({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Category Concentration',
        ['Category', 'Active Products', 'Category Sales', 'Top 5 Share %', 'Top 10 Share %'],
        conc.categoryConcentration.map((c) => [
          c.category,
          c.totalProducts,
          Number(c.revenue.toFixed(2)),
          Number(c.top5SharePct.toFixed(2)),
          Number(c.top10SharePct.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: 'Top 10 Seller Share Within Each Category',
          subtitle: 'Share of category sales coming from its top 10 products',
          valueSuffix: '%',
          domainMax: 100,
          items: conc.categoryConcentration.slice(0, 15).map((c) => ({
            label: c.category,
            value: c.top10SharePct,
            valueLabel: `${c.top10SharePct.toFixed(1)}% (Top 5: ${c.top5SharePct.toFixed(1)}%)`,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `category-concentration-${scopeSlug}`;
      break;
    }

    case 'concentration-tier': {
      const conc = analyticsStore.getConcentration({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      const tier = params.tier || '80';
      let list = conc.rankedProducts;
      let sheetTitle = 'All Active Products';
      if (tier === '50') {
        list = conc.rankedProducts.slice(0, conc.productsFor50Pct);
        sheetTitle = 'Products for 50% Sales';
      } else if (tier === '80') {
        list = conc.rankedProducts.slice(0, conc.productsFor80Pct);
        sheetTitle = 'Products for 80% Sales';
      } else if (tier === '90') {
        list = conc.rankedProducts.slice(0, conc.productsFor90Pct);
        sheetTitle = 'Products for 90% Sales';
      } else if (tier === 'tail') {
        list = conc.rankedProducts.slice(conc.productsFor90Pct);
        sheetTitle = 'Slow-Moving Tail (Last 10%)';
      }
      addSingleListSheet(
        wb,
        sheetTitle,
        [
          'Rank',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Brand',
          'Unit',
          'No of Bills',
          'Quantity',
          'Sales Value',
          'Sales Share %',
          'Cumulative Sales %',
        ],
        list.map((p) => [
          p.rank,
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.brand,
          p.unit,
          p.orders,
          Number(p.quantity.toFixed(3)),
          Number(p.revenue.toFixed(2)),
          Number(p.revenueSharePct.toFixed(3)),
          Number(p.cumulativeRevenuePct.toFixed(2)),
        ]),
      );
      fileBase = `concentration-tier-${tier}-${scopeSlug}`;
      break;
    }

    case 'comparison-products': {
      const comp = analyticsStore.getComparison({
        mode: 'products',
        productIds: params.productIds || [],
        selectAll: params.selectAll,
        locationDimension: 'region',
        region: params.region,
        store: params.store,
        category: params.category,
        subCategory: params.subCategory,
        division: params.division,
        includeIgnored: params.includeIgnored,
        startDate: params.startDate,
        endDate: params.endDate,
      });

      addSingleListSheet(
        wb,
        'Side-by-Side Comparison',
        [
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Brand',
          'Unit',
          'Size',
          'Avg MRP',
          'Sales',
          'Quantity',
          'Realized Price / Unit',
          'MRP Realization %',
          'Orders',
          'Order Reach %',
          'Discount',
          'Discount %',
          'Void Count',
          'Void Amount',
          'Void %',
          'Active Stores',
          'Rev / Store',
        ],
        comp.products.map((p) => [
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.brand,
          p.unit,
          p.size,
          Number(p.avgMrp.toFixed(2)),
          Number(p.revenue.toFixed(2)),
          Number(p.quantity.toFixed(3)),
          Number(p.avgPricePerUnit.toFixed(2)),
          Number(p.mrpRealizationPct.toFixed(2)),
          p.orders,
          Number(p.orderReachPct.toFixed(2)),
          Number(p.discount.toFixed(2)),
          Number(p.discountRatePct.toFixed(2)),
          p.voidCount,
          Number(p.voidAmount.toFixed(2)),
          Number(p.voidRatePct.toFixed(2)),
          p.storeCount,
          Number(p.revenuePerStore.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: 'Sales Comparison Across Selected Products',
          subtitle: `${comp.products.length} products compared`,
          items: comp.products.map((p) => ({
            label: p.name,
            value: p.revenue,
            color: '#1C1C1A',
          })),
        }),
      );
      fileBase = `product-comparison-matrix-${scopeSlug}`;
      break;
    }

    case 'comparison-locations': {
      const dim = params.locationDimension === 'store' ? 'store' : 'region';
      const comp = analyticsStore.getComparison({
        mode: 'locations',
        productIds: params.productIds || [],
        locationDimension: dim,
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });

      const targetName = comp.products[0]?.name || 'product';
      const targetUnit = comp.products[0]?.unit || '';
      addSingleListSheet(
        wb,
        dim === 'store' ? 'Product Across Stores' : 'Product Across Regions',
        [
          'Location',
          'Detail',
          'Product',
          'Unit',
          'Sales',
          'Quantity',
          'Orders',
          'Order Reach %',
          'Avg Unit Price',
          'Discount',
          'Discount %',
          'Void Count',
          'Void Amount',
          'Void %',
        ],
        (comp.locationBreakdown || []).map((l) => [
          l.location,
          l.subLabel,
          targetName,
          targetUnit,
          Number(l.revenue.toFixed(2)),
          Number(l.quantity.toFixed(3)),
          l.orders,
          Number(l.orderReachPct.toFixed(2)),
          Number(l.avgPricePerUnit.toFixed(2)),
          Number(l.discount.toFixed(2)),
          Number(l.discountRatePct.toFixed(2)),
          l.voidCount,
          Number(l.voidAmount.toFixed(2)),
          Number(l.voidRatePct.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `${targetName} — Sales Across ${dim === 'store' ? 'Stores' : 'Regions'}`,
          subtitle: `Top ${Math.min(18, (comp.locationBreakdown || []).length)} locations shown`,
          items: (comp.locationBreakdown || []).slice(0, 18).map((l) => ({
            label: l.location,
            value: l.revenue,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `${slugify(targetName, 24)}-across-${dim}s-${scopeSlug}`;
      break;
    }

    case 'top-of-store-top': {
      const topN = params.topN || 25;
      const metric = params.metric || 'revenue';
      const data = analyticsStore.getTopOfStore({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        subCategory: params.subCategory,
        topN,
        bottomN: params.bottomN || 15,
        metric,
      });

      addSingleListSheet(
        wb,
        `Top ${data.topProducts.length} Products`,
        [
          'Rank',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Brand',
          'Unit',
          'Sales Value',
          'Quantity',
          'No of Bills',
          'Sales Share %',
        ],
        data.topProducts.map((p, i) => [
          i + 1,
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.brand,
          p.unit,
          Number(p.totalRevenue.toFixed(2)),
          Number(p.totalQuantity.toFixed(3)),
          p.orderCount,
          Number(p.revenueSharePct.toFixed(3)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top ${data.topProducts.length} Products — ${data.scopeLabel}`,
          subtitle: `Sorted by ${metric === 'quantity' ? 'Quantity' : metric === 'orders' ? 'No of Bills' : 'Sales Value'} (top 15 plotted)`,
          items: data.topProducts.slice(0, 15).map((p) => ({
            label: p.name,
            value:
              metric === 'quantity'
                ? p.totalQuantity
                : metric === 'orders'
                  ? p.orderCount
                  : p.totalRevenue,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `top-${data.topProducts.length}-products-by-${metric}-${scopeSlug}`;
      break;
    }

    case 'top-of-store-bottom': {
      const bottomN = params.bottomN || 15;
      const metric = params.metric || 'revenue';
      const data = analyticsStore.getTopOfStore({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        subCategory: params.subCategory,
        topN: params.topN || 25,
        bottomN,
        metric,
      });

      addSingleListSheet(
        wb,
        `Bottom ${data.bottomProducts.length} Products`,
        [
          'Rank (Slowest)',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Brand',
          'Unit',
          'Sales Value',
          'Quantity',
          'No of Bills',
          'Sales Share %',
        ],
        data.bottomProducts.map((p, i) => [
          i + 1,
          p.productId,
          p.name,
          p.category,
          p.subCategory,
          p.brand,
          p.unit,
          Number(p.totalRevenue.toFixed(2)),
          Number(p.totalQuantity.toFixed(3)),
          p.orderCount,
          Number(p.revenueSharePct.toFixed(3)),
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Bottom ${data.bottomProducts.length} Products — ${data.scopeLabel}`,
          subtitle: `Slowest-selling products by ${metric === 'quantity' ? 'Quantity' : metric === 'orders' ? 'No of Bills' : 'Sales Value'}`,
          items: data.bottomProducts.slice(0, 15).map((p) => ({
            label: p.name,
            value:
              metric === 'quantity'
                ? p.totalQuantity
                : metric === 'orders'
                  ? p.orderCount
                  : p.totalRevenue,
            color: '#B45309',
          })),
        }),
      );
      fileBase = `bottom-${data.bottomProducts.length}-products-by-${metric}-${scopeSlug}`;
      break;
    }

    case 'timing-by-date': {
      const data = analyticsStore.getTimingAnalysis({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Sales by Date',
        ['Date', 'Weekday', 'Gross Sales', 'Quantity', 'Orders', 'Avg Order Value'],
        data.byDate.map((d) => [
          d.date,
          d.weekday,
          Number(d.revenue.toFixed(2)),
          Number(d.quantity.toFixed(3)),
          d.orders,
          Number(d.avgOrderValue.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderAreaLineChartPng({
          title: 'Sales by Date',
          subtitle: data.dateRange ? `${data.dateRange.min} to ${data.dateRange.max}` : undefined,
          points: data.byDate.map((d) => ({
            label: d.date.slice(5),
            primary: d.revenue,
          })),
          primaryLabel: 'Daily Sales Value',
          primaryColor: '#1C1C1A',
          fillPrimaryArea: true,
        }),
      );
      fileBase = `sales-by-date-${scopeSlug}`;
      break;
    }

    case 'timing-by-weekday': {
      const data = analyticsStore.getTimingAnalysis({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Sales by Weekday',
        ['Weekday', 'Total Sales', 'Avg Daily Sales', 'Quantity', 'Orders'],
        data.byWeekday.map((w) => [
          w.weekday,
          Number(w.revenue.toFixed(2)),
          Number(w.avgDailyRevenue.toFixed(2)),
          Number(w.quantity.toFixed(3)),
          w.orders,
        ]),
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: 'Average Daily Sales by Weekday',
          subtitle: data.peakWeekday ? `Busiest day: ${data.peakWeekday.weekday}` : undefined,
          items: data.byWeekday.map((w) => ({
            label: w.weekday,
            value: w.avgDailyRevenue,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `sales-by-weekday-${scopeSlug}`;
      break;
    }

    case 'timing-by-hour': {
      const data = analyticsStore.getTimingAnalysis({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      addSingleListSheet(
        wb,
        'Sales by Hour',
        ['Hour (24h)', 'Label', 'Gross Sales', 'Quantity', 'Orders'],
        data.byHour.map((h) => [
          h.hour,
          h.label,
          Number(h.revenue.toFixed(2)),
          Number(h.quantity.toFixed(3)),
          h.orders,
        ]),
      );
      const activeHrs = data.byHour.filter((h) => h.revenue > 0);
      const startHr = activeHrs.length > 0 ? Math.max(0, activeHrs[0].hour - 1) : 9;
      const endHr = activeHrs.length > 0 ? Math.min(23, activeHrs[activeHrs.length - 1].hour + 1) : 22;
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: 'Sales by Hour of Day',
          subtitle: data.peakHour ? `Busiest hour: ${data.peakHour.label}` : undefined,
          items: data.byHour
            .filter((h) => h.hour >= startHr && h.hour <= endHr)
            .map((h) => ({
              label: h.label,
              value: h.revenue,
              color: '#1C1C1A',
            })),
        }),
      );
      fileBase = `sales-by-hour-${scopeSlug}`;
      break;
    }

    case 'timing-heatmap': {
      const data = analyticsStore.getTimingAnalysis({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      const activeHrs = data.byHour.filter((h) => h.revenue > 0);
      const startHr = activeHrs.length > 0 ? Math.max(0, activeHrs[0].hour - 1) : 9;
      const endHr = activeHrs.length > 0 ? Math.min(23, activeHrs[activeHrs.length - 1].hour + 1) : 22;
      const hours: number[] = [];
      for (let h = startHr; h <= endHr; h++) hours.push(h);
      const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

      addSingleListSheet(
        wb,
        'Weekday & Hour Rush Grid',
        ['Weekday', 'Hour (24h)', 'Hour Label', 'Sales Value', 'No of Bills'],
        data.heatmap
          .filter((c) => c.hour >= startHr && c.hour <= endHr)
          .map((c) => [
            c.weekday,
            c.hour,
            c.hour === 12 ? '12:00 PM' : c.hour > 12 ? `${c.hour - 12}:00 PM` : `${c.hour}:00 AM`,
            Number(c.revenue.toFixed(2)),
            c.orders,
          ]),
      );
      addGraphSheet(
        wb,
        renderHeatmapPng({
          title: 'Weekday & Hour Rush Grid',
          subtitle: 'Darker green shows busier hours',
          hours,
          weekdays,
          cells: data.heatmap,
        }),
      );
      fileBase = `weekday-hour-rush-grid-${scopeSlug}`;
      break;
    }

    case 'data-checks-inconsistent': {
      const data = analyticsStore.getDataChecks({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        subCategory: params.subCategory,
        discountThresholdPct: params.discountThresholdPct ?? 25,
        flagScientificBarcodes: params.flagScientificBarcodes ?? true,
      });
      addSingleListSheet(
        wb,
        'Conflicting Product Info',
        [
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Conflict Type',
          'Conflicting Values Seen',
          'Rows',
        ],
        data.inconsistentProducts.map((i) => [
          i.productId,
          i.productName,
          i.category,
          i.subCategory,
          i.issueType,
          i.values.join(' | '),
          i.occurrences,
        ]),
      );
      fileBase = `conflicting-product-info-${scopeSlug}`;
      break;
    }

    case 'data-checks-flagged': {
      const issueFilter =
        params.issueCode && params.issueCode !== 'ALL' ? params.issueCode : undefined;
      const data = analyticsStore.getDataChecks({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        category: params.category,
        subCategory: params.subCategory,
        issueCode: issueFilter,
        discountThresholdPct: params.discountThresholdPct ?? 25,
        flagScientificBarcodes: params.flagScientificBarcodes ?? true,
      });
      const filteredSamples = issueFilter
        ? data.samples.filter((s) => s.issueCode === issueFilter)
        : data.samples;

      addSingleListSheet(
        wb,
        'Flagged Records',
        [
          'Issue Code',
          'Severity',
          'File Name',
          'Row Number',
          'Region',
          'Store Name',
          'Bill / Order ID',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Check Note',
          'Found Value',
        ],
        filteredSamples.map((s) => [
          s.issueCode,
          s.severity,
          s.fileName,
          s.rowNumber,
          s.region,
          s.storeName,
          s.orderId,
          s.productId,
          s.productName,
          s.category,
          s.subCategory,
          s.detail,
          s.observedValue,
        ]),
      );
      const codeSlug = issueFilter ? `-${slugify(issueFilter, 24)}` : '';
      fileBase = `flagged-records${codeSlug}-${scopeSlug}`;
      break;
    }

    case 'prediction-chart': {
      const forecastDays = Math.round(Math.min(365, Math.max(1, params.forecastDays ?? 30)));
      const useQty = params.metric === 'quantity';
      const data = analyticsStore.getPrediction({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
        forecastDays,
        limit: 250,
      });
      const sel = data.selectedProduct;
      const series =
        data.seriesForecastDays && data.seriesForecastDays.length > 0
          ? data.seriesForecastDays
          : data.series50Days;
      addSingleListSheet(
        wb,
        `Prediction Chart (${forecastDays}d)`,
        [
          'Date',
          'Label',
          'Phase',
          'Past Daily Sales',
          'Estimated Daily Sales',
          'Low Sales Estimate',
          'High Sales Estimate',
          'Past Daily Qty',
          'Estimated Daily Qty',
          'Low Qty Estimate',
          'High Qty Estimate',
        ],
        series.map((pt) => [
          pt.date,
          pt.label,
          pt.phase === 'historical' ? 'Actual Sales' : 'Estimated',
          pt.historicalRevenue != null ? Number(pt.historicalRevenue.toFixed(2)) : '',
          pt.forecastRevenue != null ? Number(pt.forecastRevenue.toFixed(2)) : '',
          pt.lowRevenue != null ? Number(pt.lowRevenue.toFixed(2)) : '',
          pt.highRevenue != null ? Number(pt.highRevenue.toFixed(2)) : '',
          pt.historicalQuantity != null ? Number(pt.historicalQuantity.toFixed(3)) : '',
          pt.forecastQuantity != null ? Number(pt.forecastQuantity.toFixed(3)) : '',
          pt.lowQuantity != null ? Number(pt.lowQuantity.toFixed(3)) : '',
          pt.highQuantity != null ? Number(pt.highQuantity.toFixed(3)) : '',
        ]),
      );
      addGraphSheet(
        wb,
        renderAreaLineChartPng({
          title: `${sel?.productName || 'Product'} — Past Sales & Next ${forecastDays} Days Estimate`,
          subtitle: `${data.selectedStoreName} · Reliability: ${sel ? `${sel.confidencePct}% (${sel.confidenceLabel})` : '—'} · Metric: ${useQty ? 'Quantity' : 'Sales Value'}`,
          points: series.map((pt) => ({
            label: pt.label,
            primary: useQty ? pt.historicalQuantity : pt.historicalRevenue,
            secondary: useQty ? pt.forecastQuantity : pt.forecastRevenue,
            bandLow: useQty ? pt.lowQuantity : pt.lowRevenue,
            bandHigh: useQty ? pt.highQuantity : pt.highRevenue,
          })),
          primaryLabel: 'Past Daily Sales',
          secondaryLabel: `Next ${forecastDays} Days Estimate`,
          bandLabel: 'Expected Low–High Range',
          primaryColor: '#1C1C1A',
          secondaryColor: '#0F766E',
          fillPrimaryArea: false,
        }),
      );
      fileBase = `prediction-chart-${forecastDays}d-${slugify(sel?.productName || data.selectedStoreName || scopeSlug)}`;
      break;
    }

    case 'prediction-products': {
      const forecastDays = Math.round(Math.min(365, Math.max(1, params.forecastDays ?? 30)));
      const data = analyticsStore.getPrediction({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
        forecastDays,
        limit: params.limit || 500,
      });
      addSingleListSheet(
        wb,
        `Prediction (${forecastDays}d)`,
        [
          'Rank',
          'Store Name',
          'Region',
          'Product ID',
          'Product Name',
          'Category',
          'Unit',
          'Past Sales Value',
          'Past Qty',
          'Past No of Bills',
          'Trend',
          'Change %',
          `${forecastDays}d Expected Sales`,
          `${forecastDays}d Low Estimate`,
          `${forecastDays}d High Estimate`,
          `${forecastDays}d Expected Qty`,
          `${forecastDays}d Expected Bills`,
          'Reliability %',
        ],
        data.products.map((p, idx) => [
          idx + 1,
          p.storeName,
          p.region,
          p.productId,
          p.productName,
          p.category,
          p.unit,
          Number(p.observedRevenue.toFixed(2)),
          Number(p.observedQuantity.toFixed(3)),
          p.observedOrders,
          p.trend,
          Number(p.momentumPct.toFixed(2)),
          Number(p.forecastRevenue.toFixed(2)),
          Number(p.forecastRevenueLow.toFixed(2)),
          Number(p.forecastRevenueHigh.toFixed(2)),
          Number(p.forecastQuantity.toFixed(2)),
          p.forecastOrders,
          p.confidencePct,
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top Products Prediction (Next ${forecastDays} Days) — ${data.selectedStoreName}`,
          subtitle: 'Expected sales value over selected window (top 15 products)',
          items: data.products.slice(0, 15).map((p) => ({
            label: p.productName,
            value: p.forecastRevenue,
            valueLabel: `${formatCompactNum(p.forecastRevenue)} (${p.confidencePct}%)`,
            color: p.trend === 'Softening' ? '#B91C1C' : '#0F766E',
          })),
        }),
      );
      fileBase = `prediction-${forecastDays}d-${slugify(data.selectedStoreName || scopeSlug)}`;
      break;
    }

    case 'recommendation-store-priority': {
      const data = analyticsStore.getRecommendation({
        mode: 'store',
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      const sv = data.storeView;
      const topBuy = (sv?.prioritizeBuyMore || []).slice(0, 6);
      const topDrop = (sv?.dropOrReduce || []).slice(0, 6);
      const combined = [...topBuy, ...topDrop];
      addSingleListSheet(
        wb,
        'Product Priority Chart Data',
        [
          'Group',
          'Product ID',
          'Product Name',
          'Action',
          'Priority Score (/100)',
          'Store Sales',
          'Order Reach %',
          'Momentum %',
          'Reason',
        ],
        combined.map((item) => [
          sv?.prioritizeBuyMore.some((b) => b.productId === item.productId)
            ? 'Buy More'
            : 'Cut or Stop',
          item.productId,
          item.productName,
          item.action,
          item.priorityScore,
          Number(item.storeRevenue.toFixed(2)),
          Number(item.orderReachPct.toFixed(2)),
          Number(item.momentumPct.toFixed(2)),
          item.reason,
        ]),
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: `Product Priority — ${sv?.storeName || 'Store'}`,
          subtitle: 'Top Buy-More (Teal) vs Cut or Stop (Red) scores out of 100',
          referenceLine: { value: 50, label: 'Midpoint (50)', color: '#C6C1B5' },
          items: [
            ...topBuy.map((item) => ({
              label: item.productName,
              value: item.priorityScore,
              color: '#0F766E',
            })),
            ...topDrop.map((item) => ({
              label: item.productName,
              value: item.priorityScore,
              color: '#B91C1C',
            })),
          ],
        }),
      );
      fileBase = `product-priority-chart-${slugify(sv?.storeName || scopeSlug)}`;
      break;
    }

    case 'recommendation-store-buy': {
      const data = analyticsStore.getRecommendation({
        mode: 'store',
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      const sv = data.storeView;
      const combined = sv ? [...sv.prioritizeBuyMore, ...sv.introduceOpportunities] : [];
      addSingleListSheet(
        wb,
        'Store Buy More Priorities',
        [
          'Rank',
          'Action',
          'Priority Score',
          'Product ID',
          'Product Name',
          'Category',
          'Brand',
          'Unit',
          'Store Sales',
          'Store Qty',
          'Store Orders',
          'Order Reach %',
          'Momentum %',
          'Regional Avg Sales',
          'Reasoning',
        ],
        combined.map((item, idx) => [
          idx + 1,
          item.action,
          item.priorityScore,
          item.productId,
          item.productName,
          item.category,
          item.brand,
          item.unit,
          Number(item.storeRevenue.toFixed(2)),
          Number(item.storeQuantity.toFixed(3)),
          item.storeOrders,
          Number(item.orderReachPct.toFixed(2)),
          Number(item.momentumPct.toFixed(2)),
          Number(item.regionalAvgRevenue.toFixed(2)),
          item.reason,
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Products to Buy More — ${sv?.storeName || 'Store'}`,
          subtitle: 'Priority score out of 100',
          domainMax: 100,
          items: (sv?.prioritizeBuyMore || []).slice(0, 15).map((item) => ({
            label: item.productName,
            value: item.priorityScore,
            valueLabel: `${item.priorityScore}/100`,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `store-buy-more-${slugify(sv?.storeName || scopeSlug)}`;
      break;
    }

    case 'recommendation-store-drop': {
      const data = analyticsStore.getRecommendation({
        mode: 'store',
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
      });
      const sv = data.storeView;
      addSingleListSheet(
        wb,
        'Store Drop or Reduce',
        [
          'Rank',
          'Action',
          'Priority Score',
          'Product ID',
          'Product Name',
          'Category',
          'Brand',
          'Unit',
          'Store Sales',
          'Store Qty',
          'Store Orders',
          'Active Days',
          'Discount %',
          'Void %',
          'Momentum %',
          'Reasoning',
        ],
        (sv?.dropOrReduce || []).map((item, idx) => [
          idx + 1,
          item.action,
          item.priorityScore,
          item.productId,
          item.productName,
          item.category,
          item.brand,
          item.unit,
          Number(item.storeRevenue.toFixed(2)),
          Number(item.storeQuantity.toFixed(3)),
          item.storeOrders,
          `${item.activeDays}/${item.observedDays}`,
          Number(item.discountRatePct.toFixed(2)),
          Number(item.voidRatePct.toFixed(2)),
          Number(item.momentumPct.toFixed(2)),
          item.reason,
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Products to Cut or Stop — ${sv?.storeName || 'Store'}`,
          subtitle: 'Lower priority score indicates weakest demand',
          domainMax: 100,
          items: (sv?.dropOrReduce || []).slice(0, 15).map((item) => ({
            label: item.productName,
            value: item.priorityScore,
            valueLabel: `${item.priorityScore}/100 (${item.action})`,
            color: '#B91C1C',
          })),
        }),
      );
      fileBase = `store-drop-reduce-${slugify(sv?.storeName || scopeSlug)}`;
      break;
    }

    case 'recommendation-product-regions': {
      const data = analyticsStore.getRecommendation({
        mode: 'product',
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
      });
      const pv = data.productView;
      addSingleListSheet(
        wb,
        'Product Region Allocation',
        [
          'Region',
          'Recommendation',
          'Suggested Change',
          'Demand Index (x)',
          'Sales',
          'Quantity',
          'Orders',
          'Share of Region %',
          'Order Reach %',
          'Store Coverage',
          'Momentum %',
          'Reasoning',
        ],
        (pv?.regions || []).map((r) => [
          r.region,
          r.action,
          r.suggestedChange,
          Number(r.demandIndex.toFixed(2)),
          Number(r.revenue.toFixed(2)),
          Number(r.quantity.toFixed(3)),
          r.orders,
          Number(r.revenueShareOfRegionPct.toFixed(3)),
          Number(r.orderReachPct.toFixed(2)),
          `${r.activeStores}/${r.totalStoresInRegion} (${r.coveragePct.toFixed(0)}%)`,
          Number(r.momentumPct.toFixed(2)),
          r.reason,
        ]),
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: `How Each Region Sells — ${pv?.productName || 'Product'}`,
          subtitle: 'Sales index vs company average (1.0× = average)',
          valueSuffix: '×',
          referenceLine: { value: 1, label: 'Company Avg (1.0×)', color: '#1C1C1A' },
          items: (pv?.regions || []).map((r) => ({
            label: r.region,
            value: Number(r.demandIndex.toFixed(2)),
            color:
              r.action === 'Allocate More'
                ? '#0F766E'
                : r.action === 'Allocate Less'
                  ? '#B91C1C'
                  : '#5E5C56',
          })),
        }),
      );
      fileBase = `product-region-allocation-${slugify(pv?.productName || params.productId || 'product')}`;
      break;
    }

    case 'recommendation-product-stores': {
      const data = analyticsStore.getRecommendation({
        mode: 'product',
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
      });
      const pv = data.productView;
      const rows = pv ? [...pv.storesMore, ...pv.storesLess] : [];
      addSingleListSheet(
        wb,
        'Product Store Allocation',
        [
          'Store Name',
          'Store Code',
          'Region',
          'Recommendation',
          'Suggested Change',
          'Demand Index (x)',
          'Product Sales',
          'Product Qty',
          'Product Orders',
          'Share of Store %',
          'Order Reach %',
          'Store Total Sales',
          'Momentum %',
          'Reasoning',
        ],
        rows.map((s) => [
          s.storeName,
          s.storeCode,
          s.region,
          s.action,
          s.suggestedChange,
          Number(s.demandIndex.toFixed(2)),
          Number(s.revenue.toFixed(2)),
          Number(s.quantity.toFixed(3)),
          s.orders,
          Number(s.skuShareOfStorePct.toFixed(3)),
          Number(s.orderReachPct.toFixed(2)),
          Number(s.storeTotalRevenue.toFixed(2)),
          Number(s.momentumPct.toFixed(2)),
          s.reason,
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `Top Store Sales vs Avg — ${pv?.productName || 'Product'}`,
          subtitle: 'Demand index across top stores (1.0× = company average)',
          valueSuffix: '×',
          items: rows.slice(0, 15).map((s) => ({
            label: s.storeName,
            value: Number(s.demandIndex.toFixed(2)),
            valueLabel: `${s.demandIndex.toFixed(2)}× (${s.action})`,
            color: s.action === 'Stock Less' ? '#B91C1C' : '#0F766E',
          })),
        }),
      );
      fileBase = `product-store-allocation-${slugify(pv?.productName || params.productId || 'product')}`;
      break;
    }

    case 'cover-days-ladder': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const data = analyticsStore.getCoverDaysRequirement({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
        coverDays,
        limit: 500,
      });
      const sel = data.selectedProduct;
      addSingleListSheet(
        wb,
        `Day Targets (${coverDays}d)`,
        [
          'Target Days',
          'Label',
          'Chosen Target?',
          'Normal Daily Pace Qty',
          'Trend-Adjusted Qty',
          'Safety Stock Qty',
          'Total Qty Needed',
          'Estimated Stock Value',
        ],
        data.horizonLadder.map((h) => [
          h.days,
          h.label,
          h.isSelected ? 'Yes' : 'No',
          Number(h.baseQty.toFixed(2)),
          Number(h.performanceQty.toFixed(2)),
          Number(h.safetyBufferQty.toFixed(2)),
          Number(h.totalRequiredQty.toFixed(2)),
          Number(h.estimatedValue.toFixed(2)),
        ]),
      );
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: `${sel?.productName || 'Product'} — Stock Needed for Different Day Targets`,
          subtitle: `${data.selectedStoreName} · Highlighted target: ${coverDays}d`,
          primaryLabel: 'Trend-Adjusted Need',
          secondaryLabel: 'Safety Stock',
          items: data.horizonLadder.map((h) => ({
            label: h.label,
            value: Number(h.performanceQty.toFixed(2)),
            secondaryValue: Number(h.safetyBufferQty.toFixed(2)),
            color: h.isSelected ? '#0F766E' : '#3F3E3B',
            secondaryColor: h.isSelected ? '#14B8A6' : '#D97706',
          })),
        }),
      );
      fileBase = `cover-days-ladder-${coverDays}d-${slugify(sel?.productName || data.selectedStoreName || scopeSlug)}`;
      break;
    }

    case 'cover-days-requirement': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const data = analyticsStore.getCoverDaysRequirement({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        productId: params.productId,
        coverDays,
        limit: params.limit || 1000,
      });
      addSingleListSheet(
        wb,
        `Cover Days Req (${coverDays}d)`,
        [
          'Rank',
          'Store Name',
          'Region',
          'Product ID',
          'Product Name',
          'Category',
          'Unit',
          'Observed Days',
          'Active Selling Days',
          'Observed Qty',
          'Daily Avg Qty',
          'Trend',
          'Momentum %',
          `Base Qty (${coverDays}d)`,
          `Perf-Adjusted Qty (${coverDays}d)`,
          'Safety Buffer %',
          'Safety Buffer Qty',
          `Recommended Order Qty (${coverDays}d)`,
          'Avg Unit Price',
          'Est. Stock Value',
          'Replenishment Note',
        ],
        data.products.map((p, idx) => [
          idx + 1,
          p.storeName,
          p.region,
          p.productId,
          p.productName,
          p.category,
          p.unit,
          p.observedDays,
          p.activeSellingDays,
          Number(p.observedQuantity.toFixed(3)),
          Number(p.dailyAvgQty.toFixed(3)),
          p.trend,
          Number(p.momentumPct.toFixed(2)),
          Number(p.baseRequiredQty.toFixed(2)),
          Number(p.performanceRequiredQty.toFixed(2)),
          p.safetyBufferPct,
          Number(p.safetyBufferQty.toFixed(2)),
          p.recommendedOrderQty,
          Number(p.avgPricePerUnit.toFixed(2)),
          Number(p.estimatedStockValue.toFixed(2)),
          p.replenishmentNote,
        ]),
      );
      addGraphSheet(
        wb,
        renderHorizontalBarChartPng({
          title: `${coverDays}-Day Stock Value Required — ${data.selectedStoreName}`,
          subtitle: 'Top 15 products by estimated stock value required',
          items: data.products.slice(0, 15).map((p) => ({
            label: p.productName,
            value: p.estimatedStockValue,
            valueLabel: `${formatCompactNum(p.estimatedStockValue)} (${p.recommendedOrderQty} ${p.unit})`,
            color: '#0F766E',
          })),
        }),
      );
      fileBase = `cover-days-${coverDays}d-${slugify(data.selectedStoreName || scopeSlug)}`;
      break;
    }

    case 'stock-store-risk': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const urgentDays = Math.round(Math.min(90, Math.max(1, params.urgentDays ?? 7)));
      const data = stockStore.getAnalysis({
        region: firstParam(params.region),
        store: firstParam(params.store),
        startDate: params.startDate,
        endDate: params.endDate,
        category: firstParam(params.category),
        subCategory: firstParam(params.subCategory),
        coverDays,
        urgentDays,
        limit: 500,
      });

      addSingleListSheet(
        wb,
        'Store Risk Overview',
        [
          'Store ID',
          'Store Name',
          'Source Type',
          'Region',
          'Total SKUs',
          'Immediate Transfer (Red)',
          'Needs Attention (Amber)',
          'Healthy',
          'Donor Surplus',
          'Negative Stock Rows',
          'Shortage Cost',
          'Closing Cost',
        ],
        data.storeSummaries.map((st) => [
          st.storeId,
          st.storeName,
          st.sourceType,
          st.region,
          st.totalSkus,
          st.immediateTransferCount,
          st.needsAttentionCount,
          st.healthyCount,
          st.overstockCount,
          st.negativeStockCount,
          Number(st.totalShortageCost.toFixed(2)),
          Number(st.totalClosingCost.toFixed(2)),
        ]),
      );
      const topRiskStores = data.storeSummaries
        .filter((s) => s.sourceType === 'STORE' && (s.immediateTransferCount > 0 || s.needsAttentionCount > 0))
        .slice(0, 14);
      addGraphSheet(
        wb,
        renderVerticalBarChartPng({
          title: 'Top Stores Requiring Immediate Transfer (Red) vs Attention (Amber)',
          subtitle: `Cover target ${coverDays}d · Red alert ≤ ${urgentDays}d (${data.snapshot?.reportDate || ''})`,
          primaryLabel: 'Immediate Transfer (Red)',
          secondaryLabel: 'Needs Attention (Amber)',
          items: topRiskStores.map((s) => ({
            label: s.storeName,
            value: s.immediateTransferCount,
            secondaryValue: s.needsAttentionCount,
            color: '#B91C1C',
            secondaryColor: '#D97706',
          })),
        }),
      );
      const dateSlug = data.snapshot?.reportDate || 'snapshot';
      fileBase = `store-risk-overview-${dateSlug}-${coverDays}d-${scopeSlug}`;
      break;
    }

    case 'stock-alerts':
    case 'stock-full-snapshot': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const urgentDays = Math.round(Math.min(90, Math.max(1, params.urgentDays ?? 7)));
      const effectiveStatus =
        params.list === 'stock-alerts' ? params.status || 'FLAGGED' : params.status || 'ALL';
      const data = stockStore.getAnalysis({
        region: firstParam(params.region),
        store: firstParam(params.store),
        startDate: params.startDate,
        endDate: params.endDate,
        category: firstParam(params.category),
        subCategory: firstParam(params.subCategory),
        coverDays,
        urgentDays,
        status: effectiveStatus,
        search: params.search,
        limit: 20000,
      });

      const statusText = (s: string) => {
        if (s === 'IMMEDIATE_TRANSFER') return 'IMMEDIATE TRANSFER (RED)';
        if (s === 'NEEDS_ATTENTION') return 'NEEDS ATTENTION';
        if (s === 'OVERSTOCK_DONOR') return 'OVERSTOCK DONOR';
        if (s === 'NO_SALES_STOCK') return 'NO SALES STOCK';
        return 'HEALTHY';
      };

      const isStockLevel = data.snapshot?.format === 'stock-level';

      addSingleListSheet(
        wb,
        params.list === 'stock-alerts' ? 'Stock Alerts & Cover Check' : 'Full Stock Cover Audit',
        isStockLevel
          ? [
              'Status Flag',
              'Report Date',
              'Region',
              'Store ID',
              'Store Name',
              'Source Type',
              'Product ID',
              'Product Name',
              'Category',
              'Sub Category',
              'Unit',
              'Current Stock',
              'Current Stock Value',
              'Avg Cost Price',
              'PIO Daily Avg Qty',
              'Trend-Adjusted Daily Qty',
              'Current Cover Days',
              `Target Cover Qty (${coverDays}d)`,
              'Shortage Qty',
              'Surplus Qty',
              'Shortage Cost',
              'Suggested Transfer Qty',
              'Recommended Donor',
              'Action Required',
              'Reason',
            ]
          : [
              'Status Flag',
              'Report Date',
              'Region',
              'Store ID',
              'Store Name',
              'Source Type',
              'Product ID',
              'Product Name',
              'Category',
              'Sub Category',
              'Unit',
              'Opening Stock',
              'Invoiced Stock',
              'Net Movement',
              'Closing Stock',
              'Closing Cost',
              'Avg Cost Price',
              'PIO Daily Avg Qty',
              'Trend-Adjusted Daily Qty',
              'Current Cover Days',
              `Target Cover Qty (${coverDays}d)`,
              'Shortage Qty',
              'Surplus Qty',
              'Shortage Cost',
              'Suggested Transfer Qty',
              'Recommended Donor',
              'Action Required',
              'Reason',
            ],
        data.items.map((r) =>
          isStockLevel
            ? [
                statusText(r.status),
                data.snapshot?.reportDate || '',
                r.region,
                r.storeId,
                r.storeName,
                r.sourceType,
                r.productId,
                r.productName,
                r.category,
                r.subCategory,
                r.unit,
                r.stockClosing,
                r.stockClosingCost,
                r.avgCostPrice,
                r.dailyAvgQty,
                r.adjustedDailyQty,
                r.currentCoverDays ?? '',
                r.targetCoverQty,
                r.shortageQty,
                r.surplusQty,
                r.shortageCost,
                r.suggestedTransferQty,
                r.bestDonorStoreName || '',
                r.actionLabel,
                r.reason,
              ]
            : [
                statusText(r.status),
                data.snapshot?.reportDate || '',
                r.region,
                r.storeId,
                r.storeName,
                r.sourceType,
                r.productId,
                r.productName,
                r.category,
                r.subCategory,
                r.unit,
                r.stockOpening,
                r.invoicedStock,
                r.netStockMovement,
                r.stockClosing,
                r.stockClosingCost,
                r.avgCostPrice,
                r.dailyAvgQty,
                r.adjustedDailyQty,
                r.currentCoverDays ?? '',
                r.targetCoverQty,
                r.shortageQty,
                r.surplusQty,
                r.shortageCost,
                r.suggestedTransferQty,
                r.bestDonorStoreName || '',
                r.actionLabel,
                r.reason,
              ],
        ),
      );
      if (params.list === 'stock-alerts') {
        const topRiskStores = data.storeSummaries
          .filter((s) => s.sourceType === 'STORE' && (s.immediateTransferCount > 0 || s.needsAttentionCount > 0))
          .slice(0, 14);
        addGraphSheet(
          wb,
          renderVerticalBarChartPng({
            title: 'Store Risk Summary (Red Immediate vs Amber Attention)',
            subtitle: `Cover target ${coverDays}d · Red alert ≤ ${urgentDays}d`,
            primaryLabel: 'Immediate Transfer (Red)',
            secondaryLabel: 'Needs Attention (Amber)',
            items: topRiskStores.map((s) => ({
              label: s.storeName,
              value: s.immediateTransferCount,
              secondaryValue: s.needsAttentionCount,
              color: '#B91C1C',
              secondaryColor: '#D97706',
            })),
          }),
        );
      }
      const dateSlug = data.snapshot?.reportDate || 'snapshot';
      fileBase = `${params.list}-${dateSlug}-${coverDays}d-${scopeSlug}`;
      break;
    }

    case 'stock-transfer-plan': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const urgentDays = Math.round(Math.min(90, Math.max(1, params.urgentDays ?? 7)));
      const data = stockStore.getAnalysis({
        region: firstParam(params.region),
        store: firstParam(params.store),
        startDate: params.startDate,
        endDate: params.endDate,
        category: firstParam(params.category),
        subCategory: firstParam(params.subCategory),
        coverDays,
        urgentDays,
        maxDistanceKm: params.maxDistanceKm,
        limit: 20000,
      });

      addSingleListSheet(
        wb,
        'Internal Transfer Plan',
        [
          'Transfer ID',
          'Priority',
          'Report Date',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Unit',
          'From Donor ID',
          'From Donor Name',
          'Donor Type',
          'Donor Region',
          'To Store ID',
          'To Store Name',
          'To Region',
          'Same Region',
          'Distance (km)',
          'Transfer Qty',
          'Unit Cost',
          'Transfer Value',
          'Recipient Closing Stock',
          'Recipient Cover Before (d)',
          'Recipient Cover After (d)',
          'Donor Closing Stock',
          'Donor Cover Before (d)',
          'Donor Cover After (d)',
          'Reason',
        ],
        data.transferPlan.map((t) => [
          t.transferId,
          t.priority,
          data.snapshot?.reportDate || '',
          t.productId,
          t.productName,
          t.category,
          t.subCategory,
          t.unit,
          t.fromStoreId,
          t.fromStoreName,
          t.fromSourceType,
          t.fromRegion,
          t.toStoreId,
          t.toStoreName,
          t.toRegion,
          t.sameRegion ? 'Yes' : 'Cross-Region',
          t.distanceKm != null ? Number(t.distanceKm.toFixed(1)) : 'N/A',
          t.transferQty,
          t.unitCost,
          t.transferValue,
          t.recipientClosingStock,
          t.recipientCoverDaysBefore,
          t.recipientCoverDaysAfter,
          t.donorClosingStock,
          t.donorCoverDaysBefore ?? 'Central/Idle',
          t.donorCoverDaysAfter ?? 'Central/Idle',
          t.reason,
        ]),
      );
      const dateSlug = data.snapshot?.reportDate || 'snapshot';
      fileBase = `internal-transfer-plan-${dateSlug}-${coverDays}d-${scopeSlug}`;
      break;
    }

    case 'stock-dead-stock': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const urgentDays = Math.round(Math.min(90, Math.max(1, params.urgentDays ?? 7)));
      const data = stockStore.getAnalysis({
        region: firstParam(params.region),
        startDate: params.startDate,
        endDate: params.endDate,
        category: firstParam(params.category),
        subCategory: firstParam(params.subCategory),
        coverDays,
        urgentDays,
        search: params.search,
        limit: 20000,
      });

      const isStockLevel = data.snapshot?.format === 'stock-level';
      const classLabel = (c: string) => {
        if (c === 'NEGATIVE_ONLY_NO_STOCK') return 'Negative Qty Only (No Store Has Stock)';
        return isStockLevel
          ? 'Zero Current Stock Qty (No Matched Store Has Stock)'
          : 'Zero Opening & Closing Qty (No Store Has Stock)';
      };

      addSingleListSheet(
        wb,
        'Dead Stock (Zero Qty)',
        isStockLevel
          ? [
              'Product ID',
              'Product Name',
              'Category',
              'Sub Category',
              'Brand',
              'Unit',
              'Barcode',
              'Active Flag',
              'Matched Stores Checked',
              'Regions',
              'Total Current Qty (Matched Stores)',
              'Total Current Cost',
              'Master Cost Price',
              'PIO Observed Qty',
              'PIO Observed Revenue',
              'PIO Selling Stores',
              'Status',
              'Report Date',
            ]
          : [
              'Product ID',
              'Product Name',
              'Category',
              'Sub Category',
              'Brand',
              'Unit',
              'Barcode',
              'Active Flag',
              'Stores Listed',
              'Regions',
              'Total Opening Qty (All Stores)',
              'Total Closing Qty (All Stores)',
              'Warehouse Closing Qty',
              'Total Opening Cost',
              'Total Closing Cost',
              'Master Cost Price',
              'PIO Observed Qty',
              'PIO Observed Revenue',
              'PIO Selling Stores',
              'Status',
              'Report Date',
            ],
        data.deadStock.map((d) =>
          isStockLevel
            ? [
                d.productId,
                d.productName,
                d.category,
                d.subCategory,
                d.brand,
                d.unit,
                d.barcode,
                d.isActive ? 'Active' : 'Inactive',
                d.storeCount,
                d.regions.join(', '),
                d.totalClosingQty,
                d.totalClosingCost,
                d.avgCostPrice,
                d.pioObservedQty,
                d.pioObservedRevenue,
                d.pioActiveStores,
                classLabel(d.classification),
                data.snapshot?.reportDate || '',
              ]
            : [
                d.productId,
                d.productName,
                d.category,
                d.subCategory,
                d.brand,
                d.unit,
                d.barcode,
                d.isActive ? 'Active' : 'Inactive',
                d.storeCount,
                d.regions.join(', '),
                d.totalOpeningQty,
                d.totalClosingQty,
                d.warehouseClosingQty,
                d.totalOpeningCost,
                d.totalClosingCost,
                d.avgCostPrice,
                d.pioObservedQty,
                d.pioObservedRevenue,
                d.pioActiveStores,
                classLabel(d.classification),
                data.snapshot?.reportDate || '',
              ],
        ),
      );
      const dateSlug = data.snapshot?.reportDate || 'snapshot';
      fileBase = `dead-stock-zero-qty-${dateSlug}-${scopeSlug}`;
      break;
    }

    case 'stock-reviewed': {
      const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
      const urgentDays = Math.round(Math.min(90, Math.max(1, params.urgentDays ?? 7)));
      const data = stockStore.getAnalysis({
        region: firstParam(params.region),
        store: firstParam(params.store),
        startDate: params.startDate,
        endDate: params.endDate,
        category: firstParam(params.category),
        subCategory: firstParam(params.subCategory),
        coverDays,
        urgentDays,
        search: params.search,
        limit: 20000,
      });

      const statusFilter =
        params.status === 'IMMEDIATE_TRANSFER' || params.status === 'NEEDS_ATTENTION'
          ? params.status
          : null;
      const rows = statusFilter
        ? data.reviewedItems.filter((item) => item.originalStatus === statusFilter)
        : data.reviewedItems;

      addSingleListSheet(
        wb,
        'Reviewed Stock',
        [
          'Original Flag',
          'Store ID',
          'Store Name',
          'Source Type',
          'Region',
          'Product ID',
          'Product Name',
          'Category',
          'Sub Category',
          'Unit',
          'Barcode',
          'Opening Stock',
          'Closing / Current Stock',
          'Cover Days',
          'Target Cover Qty',
          'Shortage Qty',
          'Shortage Cost',
          'Remark',
          'Reviewed At',
          'Updated At',
          'In Current Snapshot',
        ],
        rows.map((item) => [
          item.originalStatus === 'IMMEDIATE_TRANSFER'
            ? 'Immediate Transfer (Red)'
            : 'Needs Attention (Amber)',
          item.storeId,
          item.storeName,
          item.sourceType,
          item.region,
          item.productId,
          item.productName,
          item.category,
          item.subCategory,
          item.unit,
          item.barcode,
          item.stockOpening,
          item.stockClosing,
          item.currentCoverDays ?? '',
          item.targetCoverQty,
          item.shortageQty,
          item.shortageCost,
          item.remark,
          item.reviewedAt,
          item.updatedAt,
          item.inCurrentSnapshot ? 'Yes' : 'No',
        ]),
      );
      const dateSlug = data.snapshot?.reportDate || 'snapshot';
      fileBase = `reviewed-stock-${dateSlug}-${scopeSlug}`;
      break;
    }

    case 'overall-review': {
      const review = analyticsStore.getOverallReview({
        region: params.region,
        store: params.store,
        startDate: params.startDate,
        endDate: params.endDate,
        includeIgnored: true,
      });

      addSingleListSheet(
        wb,
        'Executive Summary',
        ['Metric', 'Value'],
        [
          ['Selected Date Range', review.dateRange ? `${review.dateRange.min} to ${review.dateRange.max}` : '—'],
          ['Full Dataset Range', review.fullDateRange ? `${review.fullDateRange.min} to ${review.fullDateRange.max}` : '—'],
          ['Categories Basis', 'Complete Gross Sales (all categories included)'],
          ['Observed Active Days', review.observedDays],
          ['Total Sales (Gross)', review.kpis.totalSales],
          ['Avg Daily Sales', review.kpis.avgDailySales],
          ['Avg Monthly Run-Rate (Daily x 30)', review.kpis.avgMonthlySales],
          ['Total Bills', review.kpis.totalOrders],
          ['Avg Bill Value', review.kpis.avgBillValue],
          ['Total Stores in Scope', review.kpis.totalStores],
          ['Active Selling Stores', review.kpis.activeStores],
          ['Established Stores (6+ months)', review.kpis.matureStoreCount],
          ['New Stores (< 2 months)', review.kpis.newStoreCount],
          ['Closed Stores (14+ days inactive)', review.kpis.closedStoreCount],
          ['Discount Rate %', review.kpis.discountRatePct],
          ['Void Rate %', review.kpis.voidRatePct],
          [
            'Top Performing Store (by Total Sales)',
            review.kpis.topStore
              ? `${review.kpis.topStore.storeName} (${review.kpis.topStore.region}) - ${review.kpis.topStore.totalSales.toFixed(0)} total`
              : '—',
          ],
          [
            'New Store Grade A Benchmark (Daily)',
            review.thresholds.extraordinaryNewStoreMinDaily,
          ],
          ...review.divisions.map((d) => [
            `${d.label} (${d.thresholdLabel})`,
            `${d.storeCount} stores (${d.matureCount} mature, ${d.newCount} new) · ${d.totalSales.toFixed(0)} total (${d.shareOfSalesPct}% share)`,
          ]),
        ],
      );

      addSingleListSheet(
        wb,
        'Monthly Trend',
        ['Month', 'Total Sales', 'Avg Daily Sales', 'Active Days', 'Bills', 'Active Stores'],
        review.monthlyTrend.map((m) => [
          m.label,
          m.revenue,
          m.avgDailyRevenue,
          m.activeDays,
          m.orders,
          m.activeStores,
        ]),
      );

      addSingleListSheet(
        wb,
        'Store Leaderboard',
        [
          'Rank',
          'Store Name',
          'Store Code',
          'Region',
          'Grade',
          'Status',
          'Tenure (Months)',
          'History (6+ mo)',
          'Total Sales',
          'Avg Daily Sales',
          'Avg Monthly Sales',
          'Bills',
          'Avg Bill Value',
          'Active Days',
          'Share %',
          'Discount %',
          'Void %',
          'First Sale Date',
          'Last Sale Date',
          'Days Since Last Sale',
          'Lifetime Total Sales',
          'Lifetime Avg Daily',
        ],
        review.leaderboard.map((s) => [
          s.rank,
          s.storeName,
          s.storeCode,
          s.region,
          `Grade ${s.division}`,
          s.isExtraordinaryNew ? 'New (Extraordinary)' : s.status,
          s.monthsOfHistory,
          s.isMature ? 'Yes (6+ mo)' : s.status === 'New' ? 'New (< 2 mo)' : s.status === 'Closed' ? 'Closed' : '2–6 mo',
          s.totalSales,
          s.avgDailySales,
          s.avgMonthlySales,
          s.orders,
          s.avgBillValue,
          s.activeDays,
          s.sharePct,
          s.discountRatePct,
          s.voidRatePct,
          s.firstSaleDate,
          s.lastSaleDate,
          s.daysSinceLastSale,
          s.lifetimeSales,
          s.lifetimeAvgDailySales,
        ]),
      );

      addSingleListSheet(
        wb,
        'New & Closed Stores',
        [
          'Group',
          'Store Name',
          'Region',
          'Grade',
          'First Sale Date',
          'Last Sale Date',
          'Days Inactive',
          'Total Sales',
          'Avg Daily Sales',
          'Avg Monthly Run-Rate',
          'Lifetime Total Sales',
          'Lifetime Avg Daily',
          'Lifetime Avg Monthly',
        ],
        [
          ...review.newStores.map((s) => [
            s.isExtraordinaryNew ? 'New Store (Extraordinary → Grade A)' : 'New Store (→ Grade B)',
            s.storeName,
            s.region,
            `Grade ${s.division}`,
            s.firstSaleDate,
            s.lastSaleDate,
            s.daysSinceLastSale,
            s.totalSales,
            s.avgDailySales,
            s.avgMonthlySales,
            s.lifetimeSales,
            s.lifetimeAvgDailySales,
            s.lifetimeAvgMonthlySales,
          ]),
          ...review.closedStores.map((s) => [
            'Closed Store (14+ days stopped)',
            s.storeName,
            s.region,
            `Grade ${s.division}`,
            s.firstSaleDate,
            s.lastSaleDate,
            s.daysSinceLastSale,
            s.totalSales,
            s.avgDailySales,
            s.avgMonthlySales,
            s.lifetimeSales,
            s.lifetimeAvgDailySales,
            s.lifetimeAvgMonthlySales,
          ]),
        ],
      );

      addSingleListSheet(
        wb,
        'Categories & Sub-Categories',
        [
          'Category',
          'Sub-Category',
          'Total Sales',
          'Daily Avg Sales',
          'Monthly Avg Sales',
          'Quantity',
          'Products',
          'Share in Category %',
          'Share Overall %',
        ],
        review.categories.flatMap((c) => [
          [
            c.category,
            'ALL (Category Total)',
            c.totalSales,
            c.dailyAvgSales,
            c.monthlyAvgSales,
            c.quantity,
            c.productCount,
            100,
            c.shareOverallPct,
          ],
          ...c.subCategories.map((sc) => [
            c.category,
            sc.subCategory,
            sc.totalSales,
            sc.dailyAvgSales,
            sc.monthlyAvgSales,
            sc.quantity,
            sc.productCount,
            sc.shareInCategoryPct,
            sc.shareOverallPct,
          ]),
        ]),
      );

      addSingleListSheet(
        wb,
        'Top & Bottom Products',
        [
          'Category',
          'Group',
          'Product Name',
          'Sub-Category',
          'Unit',
          'Total Sales',
          'Daily Avg Sales',
          'Monthly Avg Sales',
          'Quantity',
          'Share in Category %',
          'Stores Selling',
        ],
        review.categories.flatMap((c) => [
          ...c.topProducts.map((p) => [
            c.category,
            'Top Performer',
            p.name,
            p.subCategory,
            p.unit,
            p.totalSales,
            p.dailyAvgSales,
            p.monthlyAvgSales,
            p.quantity,
            p.shareInCategoryPct,
            p.storeCount,
          ]),
          ...c.bottomProducts.map((p) => [
            c.category,
            'Bottom Performer',
            p.name,
            p.subCategory,
            p.unit,
            p.totalSales,
            p.dailyAvgSales,
            p.monthlyAvgSales,
            p.quantity,
            p.shareInCategoryPct,
            p.storeCount,
          ]),
        ]),
      );

      fileBase = `overall-board-review-${scopeSlug}`;
      break;
    }
  }

  const rawBuf = await wb.xlsx.writeBuffer();
  const buffer = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
  return {
    buffer,
    fileName: `${fileBase}.xlsx`,
  };
}
