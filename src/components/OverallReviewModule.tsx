import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Search,
} from 'lucide-react';
import type {
  AppThemeId,
  OverallReviewResponse,
  OverallReviewStoreItem,
  StoreDivision,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  formatPct,
  formatQuantity,
  formatShortDate,
} from '../lib/format.ts';
import { multiCacheKey, toMultiList } from '../lib/filters.ts';
import {
  PERF_CLASSES,
  classifyDiscount,
  classifyPercentile,
  classifyVoid,
  tierHex,
  type PerfTier,
} from '../lib/performance.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';

interface OverallReviewModuleProps {
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  theme: AppThemeId;
  onSelectProduct: (productId: string) => void;
}

type LeaderboardFilter = 'ALL' | 'A' | 'B' | 'C' | 'NEW' | 'CLOSED';
type LeaderboardSortKey =
  | 'rank'
  | 'avgMonthlySales'
  | 'avgDailySales'
  | 'totalSales'
  | 'orders'
  | 'avgBillValue'
  | 'sharePct'
  | 'activeDays';

function divisionTier(division: StoreDivision): PerfTier {
  if (division === 'A') return 'good';
  if (division === 'B') return 'avg';
  return 'bad';
}

function statusTier(status: OverallReviewStoreItem['status']): PerfTier {
  if (status === 'Active') return 'good';
  if (status === 'New') return 'avg';
  return 'bad';
}

export function OverallReviewModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  theme,
  onSelectProduct,
}: OverallReviewModuleProps) {
  const [data, setData] = useState<OverallReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeDivision, setActiveDivision] = useState<StoreDivision>('A');
  const [trendMode, setTrendMode] = useState<'monthly' | 'daily'>('monthly');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const [selectedProdCat, setSelectedProdCat] = useState<string>('ALL');

  const [leaderFilter, setLeaderFilter] = useState<LeaderboardFilter>('ALL');
  const [leaderSearch, setLeaderSearch] = useState('');
  const [sortKey, setSortKey] = useState<LeaderboardSortKey>('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const regionKey = multiCacheKey(toMultiList(region));
  const storeKey = multiCacheKey(toMultiList(store));

  const isDark = theme === 'dark';
  const chartTextColor = isDark ? '#D4D4D8' : '#5E5C56';
  const chartLabelColor = isDark ? '#F4F4F5' : '#1C1C1A';
  const chartGridColor = isDark ? '#27272A' : '#EFECE5';
  const chartAxisColor = isDark ? '#3F3F46' : '#DDD9CE';
  const tooltipStyle = {
    backgroundColor: isDark ? '#111111' : '#FFFFFF',
    borderColor: isDark ? '#2E2E32' : '#DDD9CE',
    color: isDark ? '#F4F4F5' : '#1C1C1A',
    borderRadius: 8,
    fontSize: 12,
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      includeIgnored: true,
    });
    apiJson<OverallReviewResponse>(`/api/analytics/overall-review${qs}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        // Default to Month-wise when multiple months are present, else Day-wise
        if ((res.monthlyTrend?.length || 0) < 2) {
          setTrendMode('daily');
        }
        // Auto-pick first non-empty grade when Grade A has 0 stores
        const firstPopulated = res.divisions.find((d) => d.storeCount > 0)?.division;
        if (firstPopulated) {
          setActiveDivision((prev) => {
            const existing = res.divisions.find((d) => d.division === prev);
            return existing && existing.storeCount > 0 ? prev : firstPopulated;
          });
        }
        // Expand top 2 categories by default for immediate board scannability
        const initExpanded: Record<string, boolean> = {};
        res.categories.slice(0, 2).forEach((c) => {
          initExpanded[c.category] = true;
        });
        setExpandedCats(initExpanded);
        setSelectedProdCat((prev) =>
          prev === 'ALL' || res.categories.some((c) => c.category === prev) ? prev : 'ALL',
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load overall review.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Overall Review always computes complete Gross Sales across all categories
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey, storeKey, startDate, endDate]);

  const handleSort = (key: LeaderboardSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'rank' ? 'asc' : 'desc');
    }
  };

  const filteredLeaderboard = useMemo(() => {
    if (!data) return [];
    const q = leaderSearch.trim().toLowerCase();
    const list = data.leaderboard.filter((s) => {
      if (leaderFilter === 'A' || leaderFilter === 'B' || leaderFilter === 'C') {
        if (s.totalSales <= 0 || s.division !== leaderFilter) return false;
      } else if (leaderFilter === 'NEW') {
        if (s.status !== 'New') return false;
      } else if (leaderFilter === 'CLOSED') {
        if (s.status !== 'Closed') return false;
      }
      if (!q) return true;
      return (
        s.storeName.toLowerCase().includes(q) ||
        s.storeCode.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q)
      );
    });
    const mult = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => ((a[sortKey] as number) - (b[sortKey] as number)) * mult);
  }, [data, leaderFilter, leaderSearch, sortKey, sortDir]);

  const visibleProductCategories = useMemo(() => {
    if (!data) return [];
    if (selectedProdCat === 'ALL') return data.categories;
    return data.categories.filter((c) => c.category === selectedProdCat);
  }, [data, selectedProdCat]);

  const divisionChartData = useMemo(
    () =>
      (data?.divisions || []).map((d) => ({
        name: d.label,
        threshold: d.thresholdLabel,
        division: d.division,
        totalSales: d.totalSales,
        storeCount: d.storeCount,
        shareOfSalesPct: d.shareOfSalesPct,
      })),
    [data?.divisions],
  );

  const categoryChartData = useMemo(
    () =>
      (data?.categories || []).slice(0, 14).map((c) => ({
        name: c.category,
        totalSales: c.totalSales,
        monthlyAvgSales: c.monthlyAvgSales,
        dailyAvgSales: c.dailyAvgSales,
        shareOverallPct: c.shareOverallPct,
      })),
    [data?.categories],
  );

  const activeDivObj = data?.divisions.find((d) => d.division === activeDivision);
  const allCatsExpanded =
    Boolean(data && data.categories.length > 0) &&
    (data?.categories || []).every((c) => Boolean(expandedCats[c.category]));

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
        <div className="h-80 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-8 text-center space-y-2">
        <h3 className="text-sm font-semibold text-[#1C1C1A]">Could not load Overall Review</h3>
        <p className="text-xs perf-text-bad">{error}</p>
      </div>
    );
  }

  if (!data || !data.hasData) {
    return (
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-8 text-center space-y-2">
        <h3 className="text-sm font-semibold text-[#1C1C1A]">No sales data available for this selection</h3>
        <p className="text-xs text-[#5E5C56]">
          Adjust the date range, region, or store filters to inspect the board summary.
        </p>
      </div>
    );
  }

  const { kpis } = data;
  const maxCatSales = Math.max(1, ...categoryChartData.map((c) => c.totalSales));
  const avgDivSales =
    divisionChartData.reduce((acc, d) => acc + d.totalSales, 0) /
    Math.max(1, divisionChartData.length);
  void avgDivSales;

  return (
    <div className="space-y-6">
      {/* Header & Board Report Export */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#1C1C1A] tracking-tight">
            Executive Board Review
          </h2>
          <p className="text-xs text-[#5E5C56] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              {data.dateRange
                ? `${formatShortDate(data.dateRange.min)} – ${formatShortDate(data.dateRange.max)}`
                : 'Selected Period'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatNumber(data.observedDays)} active days</span>
            <span aria-hidden="true">·</span>
            <span>{formatNumber(kpis.totalStores)} stores in scope</span>
            <span aria-hidden="true">·</span>
            <span>Complete Gross Sales (all categories)</span>
            {data.fullDateRange && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Full history: {formatShortDate(data.fullDateRange.min)} –{' '}
                  {formatShortDate(data.fullDateRange.max)} ({formatNumber(data.datasetSpanDays)} days)
                </span>
              </>
            )}
          </p>
        </div>

        <ExportXlsxButton
          list="overall-review"
          region={region}
          store={store}
          startDate={startDate}
          endDate={endDate}
          label="Download Board Report"
          size="md"
          extraParams={{ includeIgnored: true }}
        />
      </div>

      {data.grossSaleColumns?.some((c) => !/gross/i.test(c)) && (
        <div className="rounded-xl p-4 perf-card-bad text-xs sm:text-sm flex flex-col gap-1">
          <div className="font-semibold perf-text-bad">
            Uploaded file mapped &ldquo;{data.grossSaleColumns.filter((c) => !/gross/i.test(c)).join(', ')}&rdquo; instead of a Gross Sale column
          </div>
          <div className="text-[#5E5C56]">
            Delete and re-upload your Excel/CSV file so the updated importer maps the exact Gross Sale column and preserves every rupee.
          </div>
        </div>
      )}

      {/* 1. Headline KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        <div className="rounded-xl p-5 perf-card-good flex flex-col justify-between">
          <div className="text-xs font-medium text-[#5E5C56]">Total Sales</div>
          <div className="text-2xl sm:text-3xl font-mono font-bold tabular-nums perf-text-good mt-2">
            {formatCurrency(kpis.totalSales, currencySymbol)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#5E5C56] mt-0.5">
            Exact: {formatCurrencyExact(kpis.totalSales, currencySymbol)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-2 space-y-0.5">
            <div>
              {formatNumber(kpis.totalOrders)} bills · Avg bill{' '}
              <span className="font-mono tabular-nums text-[#1C1C1A]">
                {formatCurrencyExact(kpis.avgBillValue, currencySymbol)}
              </span>
            </div>
            {data.grossSaleColumns && data.grossSaleColumns.length > 0 && (
              <div className="text-[11px] truncate" title={data.grossSaleColumns.join(', ')}>
                Source col: <span className="font-mono text-[#1C1C1A]">{data.grossSaleColumns.join(', ')}</span>
              </div>
            )}
            {data.ignoredCategoriesSales > 0 && (
              <div
                className="text-[11px] truncate"
                title={data.ignoredCategoriesList.join(', ')}
              >
                Includes {formatCurrency(data.ignoredCategoriesSales, currencySymbol)} from{' '}
                {data.ignoredCategoriesList.join(', ')}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[#5E5C56]">Avg Daily Sales</div>
          <div className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-[#1C1C1A] mt-2">
            {formatCurrency(kpis.avgDailySales, currencySymbol)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-2">
            Across {formatNumber(data.observedDays)} active days ·{' '}
            {formatNumber(kpis.activeStores)} active stores
          </div>
        </div>

        <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 flex flex-col justify-between">
          <div className="text-xs font-medium text-[#5E5C56]">Avg Monthly Run-Rate</div>
          <div className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-[#1C1C1A] mt-2">
            {formatCurrency(kpis.avgMonthlySales, currencySymbol)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-2">
            Daily avg × 30 days ·{' '}
            <span className={PERF_CLASSES[classifyDiscount(kpis.discountRatePct)].text}>
              Disc {formatPct(kpis.discountRatePct, 1)}
            </span>{' '}
            ·{' '}
            <span className={PERF_CLASSES[classifyVoid(kpis.voidRatePct)].text}>
              Void {formatPct(kpis.voidRatePct, 1)}
            </span>
          </div>
        </div>

        <div className="rounded-xl p-5 perf-card-good flex flex-col justify-between">
          <div className="text-xs font-medium text-[#5E5C56]">Top Performing Store (Total Sales)</div>
          <div className="text-lg sm:text-xl font-bold text-[#1C1C1A] mt-2 truncate" title={kpis.topStore?.storeName}>
            {kpis.topStore ? kpis.topStore.storeName : '—'}
          </div>
          {kpis.topStore ? (
            <div className="text-xs text-[#5E5C56] mt-2 space-y-0.5">
              <div className="text-base font-mono tabular-nums font-bold perf-text-good">
                {formatCurrency(kpis.topStore.totalSales, currencySymbol)}
              </div>
              <div>
                {kpis.topStore.region} · Grade {kpis.topStore.division} ·{' '}
                {kpis.topStore.monthsOfHistory.toFixed(1)} mo
              </div>
              <div className="font-mono tabular-nums text-[#5E5C56]">
                {formatCurrency(kpis.topStore.avgDailySales, currencySymbol)}/day ·{' '}
                {formatCurrency(kpis.topStore.avgMonthlySales, currencySymbol)}/mo
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#5E5C56] mt-2">No selling stores in window</div>
          )}
        </div>
      </section>

      {/* Quiet lifecycle summary row */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#5E5C56] px-1">
        <span>
          Established (6+ mo): <strong className="font-mono tabular-nums perf-text-good">{formatNumber(kpis.matureStoreCount)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Active selling: <strong className="font-mono tabular-nums text-[#1C1C1A]">{formatNumber(kpis.activeStores)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          New stores (&lt; 2 mo): <strong className="font-mono tabular-nums perf-text-avg">{formatNumber(kpis.newStoreCount)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Closed / stopped (14+ days): <strong className="font-mono tabular-nums perf-text-bad">{formatNumber(kpis.closedStoreCount)}</strong>
        </span>
        {data.lifecycleNote && (
          <span className="perf-text-avg">· {data.lifecycleNote}</span>
        )}
      </div>

      {/* 2. Sales Trajectory Chart (Month-wise / Day-wise toggle) */}
      {(data.dailyTrend.length > 1 || (data.monthlyTrend && data.monthlyTrend.length > 0)) && (
        <section className="bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#1C1C1A]">
                {trendMode === 'monthly' ? 'Month-wise Sales Trajectory' : 'Day-wise Sales Trajectory'}
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                {trendMode === 'monthly'
                  ? 'Total gross sales generated each month across the selected scope.'
                  : 'Total gross sales generated each day across the selected scope.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
                <button
                  type="button"
                  onClick={() => setTrendMode('monthly')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    trendMode === 'monthly'
                      ? 'bg-[#1C1C1A] text-white'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  Month-wise
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('daily')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    trendMode === 'daily'
                      ? 'bg-[#1C1C1A] text-white'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  Day-wise
                </button>
              </div>
              <span className="text-xs text-[#5E5C56] font-mono tabular-nums hidden sm:inline">
                {trendMode === 'monthly'
                  ? `${data.monthlyTrend.length} months`
                  : `${data.dailyTrend.length} days`}
              </span>
            </div>
          </div>

          <div className="h-64">
            {trendMode === 'monthly' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthlyTrend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: chartTextColor }}
                    stroke={chartAxisColor}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: chartTextColor }}
                    stroke={chartAxisColor}
                    width={78}
                  />
                  <Tooltip
                    formatter={(val: unknown, _name: unknown, item: { payload?: { avgDailyRevenue?: number; orders?: number; activeStores?: number } }) => [
                      `${formatCurrencyExact(Number(val), currencySymbol)} (${formatCurrency(item?.payload?.avgDailyRevenue ?? 0, currencySymbol)}/day · ${formatNumber(item?.payload?.orders ?? 0)} bills · ${formatNumber(item?.payload?.activeStores ?? 0)} stores)`,
                      'Total Sales',
                    ]}
                    contentStyle={tooltipStyle}
                  />
                  <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={52}>
                    {data.monthlyTrend.map((m, idx) => {
                      const revs = data.monthlyTrend.map((x) => x.revenue);
                      const maxR = Math.max(1, ...revs);
                      const ratio = m.revenue / maxR;
                      const tier: PerfTier = ratio >= 0.8 ? 'good' : ratio >= 0.6 ? 'avg' : 'bad';
                      void idx;
                      return <Cell key={m.month} fill={tierHex(tier, isDark)} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <defs>
                    <linearGradient id="overallRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={tierHex('good', isDark)} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={tierHex('good', isDark)} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d) => formatShortDate(String(d))}
                    tick={{ fontSize: 11, fill: chartTextColor }}
                    stroke={chartAxisColor}
                    minTickGap={28}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: chartTextColor }}
                    stroke={chartAxisColor}
                    width={78}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatShortDate(String(label))}
                    formatter={(val: unknown, name: unknown) => {
                      if (name === 'revenue') {
                        return [formatCurrencyExact(Number(val), currencySymbol), 'Total Sales'];
                      }
                      return [formatNumber(Number(val)), String(name)];
                    }}
                    contentStyle={tooltipStyle}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke={tierHex('good', isDark)}
                    strokeWidth={2}
                    fill="url(#overallRevGrad)"
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      )}

      {/* 3. Store Grades A / B / C (6+ month stores ranked first) */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#1C1C1A]">
              Store Grades (Grade A, Grade B, Grade C)
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              Grade A: Above ₹35L/mo · Grade B: ₹20L–₹35L/mo · Grade C: Up to ₹20L/mo · Stores with 6+ months of data are ranked first. New stores enter Grade A only if extraordinary (≥{' '}
              <span className="font-mono tabular-nums">
                {formatCurrency(data.thresholds.extraordinaryNewStoreMinDaily, currencySymbol)}/day
              </span>
              , 10+ active days); otherwise Grade B.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 3 Division Summary Tiles */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
            {data.divisions.map((div) => {
              const tier = divisionTier(div.division);
              const cls = PERF_CLASSES[tier];
              const isSelected = activeDivision === div.division;
              return (
                <button
                  key={div.division}
                  type="button"
                  onClick={() => setActiveDivision(div.division)}
                  className={`rounded-xl p-4 text-left flex flex-col justify-between transition-all cursor-pointer ${cls.card} ${
                    isSelected ? 'ring-2 ring-[#1C1C1A]/25' : 'hover:opacity-95'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`text-sm font-bold ${cls.text}`}>{div.label}</span>
                      <span className="text-xs font-mono tabular-nums text-[#5E5C56]">
                        {formatPct(div.shareOfStoresPct, 0)} stores
                      </span>
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">{div.thresholdLabel}</div>
                  </div>

                  <div className="mt-4">
                    <div className={`text-3xl font-mono font-bold tabular-nums ${cls.text}`}>
                      {formatNumber(div.storeCount)}
                    </div>
                    <div className="text-xs text-[#5E5C56]">stores</div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-black/10 text-xs space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5E5C56]">Total</span>
                      <span className="font-mono tabular-nums font-semibold text-[#1C1C1A]">
                        {formatCurrency(div.totalSales, currencySymbol)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5E5C56]">Share</span>
                      <span className={`font-mono tabular-nums font-semibold ${cls.text}`}>
                        {formatPct(div.shareOfSalesPct, 1)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5E5C56]">Avg/mo</span>
                      <span className="font-mono tabular-nums text-[#1C1C1A]">
                        {formatCurrency(div.avgMonthlySales, currencySymbol)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Division Revenue Chart */}
          <div className="lg:col-span-5 h-56 lg:h-auto min-h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={divisionChartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: chartLabelColor }}
                  stroke={chartAxisColor}
                />
                <YAxis
                  tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                  tick={{ fontSize: 11, fill: chartTextColor }}
                  stroke={chartAxisColor}
                  width={74}
                />
                <Tooltip
                  formatter={(val: unknown, _name: unknown, item: { payload?: { storeCount?: number; shareOfSalesPct?: number } }) => [
                    `${formatCurrencyExact(Number(val), currencySymbol)} (${item?.payload?.storeCount ?? 0} stores · ${item?.payload?.shareOfSalesPct ?? 0}%)`,
                    'Grade Sales',
                  ]}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="totalSales" radius={[6, 6, 0, 0]} barSize={46}>
                  {divisionChartData.map((entry) => (
                    <Cell
                      key={entry.division}
                      fill={tierHex(divisionTier(entry.division), isDark)}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Selected Grade Store Table (Total Sales FIRST) */}
        <div className="pt-3 border-t border-[#EFECE5] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
              {data.divisions.map((div) => (
                <button
                  key={div.division}
                  type="button"
                  onClick={() => setActiveDivision(div.division)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeDivision === div.division
                      ? 'bg-[#1C1C1A] text-white'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  {div.label} ({div.storeCount})
                </button>
              ))}
            </div>
            <span className="text-xs text-[#5E5C56]">
              {activeDivObj?.thresholdLabel} · 6+ mo stores first, ranked by total sales
            </span>
          </div>

          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            {activeDivObj && activeDivObj.stores.length > 0 ? (
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#DDD9CE]">
                  <tr className="text-xs font-medium text-[#5E5C56]">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Store</th>
                    <th className="py-2.5 px-3">Region</th>
                    <th className="py-2.5 px-3 text-right">Tenure</th>
                    <th className="py-2.5 px-3 text-right">Total Sales</th>
                    <th className="py-2.5 px-3 text-right">Avg Daily</th>
                    <th className="py-2.5 px-3 text-right">Avg Monthly</th>
                    <th className="py-2.5 px-3 text-right">Bills</th>
                    <th className="py-2.5 px-3 text-right">Active Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {activeDivObj.stores.map((s) => {
                    const tc = PERF_CLASSES[divisionTier(s.division)];
                    return (
                      <tr key={s.storeKey} className={tc.row}>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[#5E5C56]">
                          #{s.rank}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#1C1C1A]">{s.storeName}</div>
                          {s.status === 'New' && (
                            <div className={`text-[11px] font-medium ${s.isExtraordinaryNew ? 'perf-text-good' : 'perf-text-avg'}`}>
                              {s.isExtraordinaryNew ? 'New · Extraordinary → Grade A' : 'New (< 2 mo) → Grade B'}
                            </div>
                          )}
                          {s.status === 'Closed' && (
                            <div className="text-[11px] font-medium perf-text-bad">
                              Closed / stopped
                            </div>
                          )}
                          {s.status === 'Active' && !s.isMature && (
                            <div className="text-[11px] font-medium text-[#5E5C56]">
                              2–6 mo history
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#5E5C56]">{s.region}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                          {s.daysOfHistory >= 60
                            ? `${s.monthsOfHistory.toFixed(1)} mo`
                            : `${formatNumber(s.daysOfHistory)} d`}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${tc.text}`}>
                          {formatCurrency(s.totalSales, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                          {formatCurrency(s.avgDailySales, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                          {formatCurrency(s.avgMonthlySales, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                          {formatNumber(s.orders)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                          {formatNumber(s.activeDays)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="py-8 text-center text-xs text-[#5E5C56]">
                No stores fall in {activeDivObj?.label || 'this grade'} for the selected filters.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. New Stores (< 2 months) & Closed Stores (stopped data) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* New Stores */}
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[#EFECE5] flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#1C1C1A]">
                New Stores ({data.newStores.length})
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                &lt; 2 months ({data.thresholds.newStoreMaxDays} days) · Extraordinary (≥{' '}
                {formatCurrency(data.thresholds.extraordinaryNewStoreMinDaily, currencySymbol)}/day) → Grade A, else Grade B
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto max-h-[340px] overflow-y-auto">
            {data.newStores.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5E5C56]">
                No new stores detected in the selected scope.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#DDD9CE]">
                  <tr className="text-xs font-medium text-[#5E5C56]">
                    <th className="py-2.5 px-4">Store</th>
                    <th className="py-2.5 px-3 text-center">Grade</th>
                    <th className="py-2.5 px-3">Started</th>
                    <th className="py-2.5 px-3 text-right">Days</th>
                    <th className="py-2.5 px-3 text-right">Total Sales</th>
                    <th className="py-2.5 px-3 text-right">Avg Daily</th>
                    <th className="py-2.5 px-4 text-right">Avg Monthly</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {data.newStores.map((s) => (
                    <tr key={s.storeKey} className={s.isExtraordinaryNew ? 'perf-row-good' : 'perf-row-avg'}>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#1C1C1A]">{s.storeName}</div>
                        <div className="text-xs text-[#5E5C56]">
                          {s.region}
                          {s.isExtraordinaryNew ? ' · Extraordinary' : ''}
                        </div>
                      </td>
                      <td className={`py-2.5 px-3 text-center font-mono font-bold whitespace-nowrap ${s.isExtraordinaryNew ? 'perf-text-good' : 'perf-text-avg'}`}>
                        Grade {s.division}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                        {formatShortDate(s.firstSaleDate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                        {formatNumber(s.lifetimeActiveDays)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${s.isExtraordinaryNew ? 'perf-text-good' : 'perf-text-avg'}`}>
                        {formatCurrency(s.totalSales > 0 ? s.totalSales : s.lifetimeSales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                        {formatCurrency(s.avgDailySales > 0 ? s.avgDailySales : s.lifetimeAvgDailySales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5E5C56]">
                        {formatCurrency(s.avgMonthlySales > 0 ? s.avgMonthlySales : s.lifetimeAvgMonthlySales, currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Closed / Stopped Stores */}
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[#EFECE5] flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#1C1C1A]">
                Closed / Stopped Stores ({data.closedStores.length})
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                Stopped having data {data.thresholds.closedGapDays}+ days before the latest date · Showing total sales &amp; prior daily average
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto max-h-[340px] overflow-y-auto">
            {data.closedStores.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5E5C56]">
                No closed or stopped stores detected in the selected scope.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#DDD9CE]">
                  <tr className="text-xs font-medium text-[#5E5C56]">
                    <th className="py-2.5 px-4">Store</th>
                    <th className="py-2.5 px-3">Last Active</th>
                    <th className="py-2.5 px-3 text-right">Inactive</th>
                    <th className="py-2.5 px-3 text-right">Total Before Stop</th>
                    <th className="py-2.5 px-3 text-right">Prior Avg Daily</th>
                    <th className="py-2.5 px-4 text-right">Prior Avg Monthly</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {data.closedStores.map((s) => (
                    <tr key={s.storeKey} className="perf-row-bad">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#1C1C1A]">{s.storeName}</div>
                        <div className="text-xs text-[#5E5C56]">{s.region}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                        {formatShortDate(s.lastSaleDate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums perf-text-bad font-semibold">
                        {formatNumber(s.daysSinceLastSale)}d
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1C1C1A]">
                        {formatCurrency(s.lifetimeSales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                        {formatCurrency(s.lifetimeAvgDailySales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5E5C56]">
                        {formatCurrency(s.lifetimeAvgMonthlySales, currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* 5. Product Details: Category & Sub-Category Sales with Daily & Monthly Averages */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1C1C1A]">
              Category &amp; Sub-Category Sales
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              Complete sales with daily and monthly averages across {formatNumber(data.categories.length)} categories.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (allCatsExpanded) {
                setExpandedCats({});
              } else {
                const next: Record<string, boolean> = {};
                data.categories.forEach((c) => {
                  next[c.category] = true;
                });
                setExpandedCats(next);
              }
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] text-[#1C1C1A] hover:border-[#1C1C1A] cursor-pointer whitespace-nowrap shrink-0"
          >
            {allCatsExpanded ? 'Collapse All' : 'Expand All'}
          </button>
        </div>

        {/* Category Sales Chart */}
        {categoryChartData.length > 0 && (
          <div className="overflow-x-auto pb-1">
            <div
              style={{
                height: 270,
                minWidth: categoryChartData.length > 9 ? `${categoryChartData.length * 76}px` : '100%',
              }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryChartData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 38 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: chartLabelColor }}
                    stroke={chartAxisColor}
                    interval={0}
                    angle={-26}
                    textAnchor="end"
                    height={68}
                    tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                    tick={{ fontSize: 11, fill: chartTextColor }}
                    stroke={chartAxisColor}
                    width={78}
                  />
                  <Tooltip
                    formatter={(val: unknown, _name: unknown, item: { payload?: { monthlyAvgSales?: number; shareOverallPct?: number } }) => [
                      `${formatCurrencyExact(Number(val), currencySymbol)} · ${formatCurrency(item?.payload?.monthlyAvgSales ?? 0, currencySymbol)}/mo (${item?.payload?.shareOverallPct ?? 0}%)`,
                      'Category Sales',
                    ]}
                    contentStyle={tooltipStyle}
                  />
                  <Bar dataKey="totalSales" radius={[6, 6, 0, 0]} barSize={36}>
                    {categoryChartData.map((entry, idx) => {
                      const tier = classifyPercentile(idx, categoryChartData.length);
                      void maxCatSales;
                      return <Cell key={entry.name} fill={tierHex(tier, isDark)} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Expandable Category -> Sub-Category Table */}
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto border-t border-[#EFECE5]">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#DDD9CE]">
              <tr className="text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-3">Category / Sub-Category</th>
                <th className="py-2.5 px-3 text-right">Total Sales</th>
                <th className="py-2.5 px-3 text-right">Daily Avg</th>
                <th className="py-2.5 px-3 text-right">Monthly Avg</th>
                <th className="py-2.5 px-3 text-right">Qty Sold</th>
                <th className="py-2.5 px-3 text-right">Products</th>
                <th className="py-2.5 px-3 text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {data.categories.map((cat, idx) => {
                const isOpen = Boolean(expandedCats[cat.category]);
                const tier = classifyPercentile(idx, data.categories.length);
                const tc = PERF_CLASSES[tier];
                return (
                  <FragmentCategoryRows
                    key={cat.category}
                    cat={cat}
                    isOpen={isOpen}
                    tierTextClass={tc.text}
                    currencySymbol={currencySymbol}
                    onToggle={() =>
                      setExpandedCats((prev) => ({
                        ...prev,
                        [cat.category]: !prev[cat.category],
                      }))
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Top & Bottom Performing Products of Each Category */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1C1C1A]">
              Top &amp; Bottom Products by Category
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              Click any product to inspect full details, trend, and store breakdown.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedProdCat('ALL')}
              className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                selectedProdCat === 'ALL'
                  ? 'bg-[#1C1C1A] text-white'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              All Categories
            </button>
            {data.categories.slice(0, 8).map((c) => (
              <button
                key={c.category}
                type="button"
                onClick={() => setSelectedProdCat(c.category)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedProdCat === c.category
                    ? 'bg-[#1C1C1A] text-white'
                    : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                {c.category}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {visibleProductCategories.map((cat) => (
            <div key={cat.category} className="pt-4 first:pt-1 border-t first:border-t-0 border-[#EFECE5] space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-sm font-bold text-[#1C1C1A]">{cat.category}</h4>
                <div className="text-xs text-[#5E5C56] font-mono tabular-nums">
                  {formatCurrency(cat.totalSales, currencySymbol)} total ·{' '}
                  {formatCurrency(cat.dailyAvgSales, currencySymbol)}/day ·{' '}
                  {formatCurrency(cat.monthlyAvgSales, currencySymbol)}/mo ·{' '}
                  {formatPct(cat.shareOverallPct, 1)} share
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {/* Top Performers */}
                <div className="rounded-lg border border-[#DDD9CE] overflow-hidden">
                  <div className="px-3.5 py-2 perf-card-good border-x-0 border-t-0 text-xs font-semibold perf-text-good">
                    Top Performing Products ({cat.topProducts.length})
                  </div>
                  <div className="divide-y divide-[#EFECE5]">
                    {cat.topProducts.map((p, i) => (
                      <button
                        key={p.productId}
                        type="button"
                        onClick={() => onSelectProduct(p.productId)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left perf-row-good transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-[#1C1C1A] truncate">
                            {i + 1}. {p.name}
                          </div>
                          <div className="text-xs text-[#5E5C56] truncate">
                            {p.subCategory} · {formatQuantity(p.quantity, p.unit)} ·{' '}
                            {formatPct(p.shareInCategoryPct, 1)} of category
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="text-xs sm:text-sm font-bold perf-text-good">
                            {formatCurrency(p.totalSales, currencySymbol)}
                          </div>
                          <div className="text-[11px] text-[#5E5C56]">
                            {formatCurrency(p.dailyAvgSales, currencySymbol)}/day ·{' '}
                            {formatCurrency(p.monthlyAvgSales, currencySymbol)}/mo
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bottom Performers */}
                <div className="rounded-lg border border-[#DDD9CE] overflow-hidden">
                  <div className="px-3.5 py-2 perf-card-bad border-x-0 border-t-0 text-xs font-semibold perf-text-bad">
                    Bottom Performing Products ({cat.bottomProducts.length})
                  </div>
                  {cat.bottomProducts.length === 0 ? (
                    <div className="p-4 text-xs text-[#5E5C56]">
                      Only one product recorded in this category.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EFECE5]">
                      {cat.bottomProducts.map((p, i) => (
                        <button
                          key={p.productId}
                          type="button"
                          onClick={() => onSelectProduct(p.productId)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left perf-row-bad transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-[#1C1C1A] truncate">
                              {i + 1}. {p.name}
                            </div>
                            <div className="text-xs text-[#5E5C56] truncate">
                              {p.subCategory} · {formatQuantity(p.quantity, p.unit)} ·{' '}
                              {formatPct(p.shareInCategoryPct, 1)} of category
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className="text-xs sm:text-sm font-bold perf-text-bad">
                              {formatCurrency(p.totalSales, currencySymbol)}
                            </div>
                            <div className="text-[11px] text-[#5E5C56]">
                              {formatCurrency(p.dailyAvgSales, currencySymbol)}/day ·{' '}
                              {formatCurrency(p.monthlyAvgSales, currencySymbol)}/mo
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. Complete Store Leaderboard Report */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#EFECE5] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#1C1C1A]">
                Complete Store Leaderboard ({filteredLeaderboard.length})
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                6+ month stores ranked first by total sales, followed by 2–6 month, new (&lt; 2 mo), and closed stores.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={leaderSearch}
                onChange={(e) => setLeaderSearch(e.target.value)}
                placeholder="Search store or region…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg w-fit">
            {(
              [
                { id: 'ALL', label: `All (${data.leaderboard.length})` },
                { id: 'A', label: `Grade A (${data.divisions[0]?.storeCount || 0})` },
                { id: 'B', label: `Grade B (${data.divisions[1]?.storeCount || 0})` },
                { id: 'C', label: `Grade C (${data.divisions[2]?.storeCount || 0})` },
                { id: 'NEW', label: `New (${data.newStores.length})` },
                { id: 'CLOSED', label: `Closed (${data.closedStores.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLeaderFilter(tab.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  leaderFilter === tab.id
                    ? 'bg-[#1C1C1A] text-white'
                    : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead className="sticky top-0 z-10 bg-[#FAF9F5] border-b border-[#DDD9CE]">
              <tr className="text-xs font-medium text-[#5E5C56]">
                <SortTh label="Rank" sortKey="rank" activeKey={sortKey} onSort={handleSort} />
                <th className="py-2.5 px-3">Store</th>
                <th className="py-2.5 px-3">Region</th>
                <th className="py-2.5 px-3 text-center">Grade</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Tenure</th>
                <SortTh label="Total Sales" sortKey="totalSales" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Avg Daily" sortKey="avgDailySales" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Avg Monthly" sortKey="avgMonthlySales" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Bills" sortKey="orders" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Avg Bill" sortKey="avgBillValue" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Days" sortKey="activeDays" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortTh label="Share" sortKey="sharePct" activeKey={sortKey} onSort={handleSort} align="right" />
                <th className="py-2.5 px-3 whitespace-nowrap">First → Last</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {filteredLeaderboard.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-8 text-center text-xs text-[#5E5C56]">
                    No stores match this filter.
                  </td>
                </tr>
              ) : (
                filteredLeaderboard.map((s) => {
                  const divCls = PERF_CLASSES[divisionTier(s.division)];
                  const stCls = PERF_CLASSES[s.isExtraordinaryNew ? 'good' : statusTier(s.status)];
                  return (
                    <tr
                      key={s.storeKey}
                      className={s.status === 'Closed' ? 'perf-row-bad' : divCls.row}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#5E5C56]">
                        #{s.rank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#1C1C1A] whitespace-nowrap">
                          {s.storeName}
                        </div>
                        {s.storeCode && (
                          <div className="text-[11px] font-mono text-[#5E5C56]">{s.storeCode}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#5E5C56] whitespace-nowrap">{s.region}</td>
                      <td className={`py-2.5 px-3 text-center font-mono font-bold whitespace-nowrap ${divCls.text}`}>
                        {s.totalSales > 0 ? `Grade ${s.division}` : '—'}
                      </td>
                      <td className={`py-2.5 px-3 text-xs font-semibold whitespace-nowrap ${stCls.text}`}>
                        {s.isExtraordinaryNew
                          ? 'New ★'
                          : s.status === 'Closed' && s.daysSinceLastSale > 0
                            ? `Closed (${s.daysSinceLastSale}d)`
                            : s.status}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                        {s.daysOfHistory >= 60
                          ? `${s.monthsOfHistory.toFixed(1)} mo`
                          : `${formatNumber(s.daysOfHistory)} d`}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${divCls.text}`}>
                        {formatCurrency(s.totalSales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A] whitespace-nowrap">
                        {s.status === 'Closed' && s.totalSales <= 0
                          ? `${formatCurrency(s.lifetimeAvgDailySales, currencySymbol)}*`
                          : formatCurrency(s.avgDailySales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A] whitespace-nowrap">
                        {s.status === 'Closed' && s.totalSales <= 0
                          ? `${formatCurrency(s.lifetimeAvgMonthlySales, currencySymbol)}*`
                          : formatCurrency(s.avgMonthlySales, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                        {formatNumber(s.orders)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                        {formatCurrencyExact(s.avgBillValue, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                        {formatNumber(s.activeDays)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                        {formatPct(s.sharePct, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                        {s.firstSaleDate ? formatShortDate(s.firstSaleDate) : '—'} →{' '}
                        {s.lastSaleDate ? formatShortDate(s.lastSaleDate) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {data.closedStores.some((s) => s.totalSales <= 0) && (
          <div className="px-5 py-2.5 border-t border-[#EFECE5] text-xs text-[#5E5C56]">
            * For closed stores with zero sales in the selected window, prior historical avg daily and monthly sales before closing are shown.
          </div>
        )}
      </section>
    </div>
  );
}

function SortTh({
  label,
  sortKey,
  activeKey,
  onSort,
  align = 'left',
}: {
  label: string;
  sortKey: LeaderboardSortKey;
  activeKey: LeaderboardSortKey;
  onSort: (k: LeaderboardSortKey) => void;
  align?: 'left' | 'right';
}) {
  const isActive = activeKey === sortKey;
  return (
    <th className={`py-2.5 px-3 whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#1C1C1A] ${
          isActive ? 'text-[#1C1C1A] font-semibold' : ''
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3 opacity-70" />
      </button>
    </th>
  );
}

function FragmentCategoryRows({
  cat,
  isOpen,
  tierTextClass,
  currencySymbol,
  onToggle,
}: {
  cat: OverallReviewResponse['categories'][number];
  isOpen: boolean;
  tierTextClass: string;
  currencySymbol: string;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className="hover:bg-[#FAF9F5] cursor-pointer transition-colors"
      >
        <td className="py-3 px-3 font-semibold text-[#1C1C1A]">
          <div className="flex items-center gap-2">
            {isOpen ? (
              <ChevronDown className="w-4 h-4 text-[#5E5C56] shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#5E5C56] shrink-0" />
            )}
            <span>{cat.category}</span>
            <span className="text-xs font-normal text-[#5E5C56]">
              · {cat.subCategories.length} sub
            </span>
          </div>
        </td>
        <td className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${tierTextClass}`}>
          {formatCurrency(cat.totalSales, currencySymbol)}
        </td>
        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
          {formatCurrency(cat.dailyAvgSales, currencySymbol)}
        </td>
        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1C1A]">
          {formatCurrency(cat.monthlyAvgSales, currencySymbol)}
        </td>
        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
          {formatNumber(cat.quantity, 1)}
        </td>
        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
          {formatNumber(cat.productCount)}
        </td>
        <td className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${tierTextClass}`}>
          {formatPct(cat.shareOverallPct, 1)}
        </td>
      </tr>
      {isOpen &&
        cat.subCategories.map((sc) => (
          <tr key={`${cat.category}__${sc.subCategory}`} className="bg-[#FAF9F5]/60">
            <td className="py-2 pl-10 pr-3 text-[#5E5C56] text-xs sm:text-sm">
              {sc.subCategory}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
              {formatCurrency(sc.totalSales, currencySymbol)}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
              {formatCurrency(sc.dailyAvgSales, currencySymbol)}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
              {formatCurrency(sc.monthlyAvgSales, currencySymbol)}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
              {formatNumber(sc.quantity, 1)}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
              {formatNumber(sc.productCount)}
            </td>
            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
              {formatPct(sc.shareInCategoryPct, 1)} <span className="text-[11px]">of cat</span>
            </td>
          </tr>
        ))}
    </>
  );
}
