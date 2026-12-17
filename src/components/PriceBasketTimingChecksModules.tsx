import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  Info,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AnalysisSettings,
  BasketAnalysisResponse,
  DataChecksResponse,
  TimingAnalysisResponse,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  formatPct,
  formatShortDate,
} from '../lib/format.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';

/* ==========================================================================
   PRODUCT BUNDLES & BASKET ANALYSIS MODULE
   ========================================================================== */
export function BasketBundlesModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
}: {
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
}) {
  const [minCo, setMinCo] = useState(3);
  const [data, setData] = useState<BasketAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const minCoOptions = useMemo(
    () => [
      { value: '2', label: '2+ bills' },
      { value: '3', label: '3+ bills' },
      { value: '5', label: '5+ bills' },
      { value: '10', label: '10+ bills' },
      { value: '25', label: '25+ bills' },
    ],
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiJson<BasketAnalysisResponse>(
      `/api/analytics/basket${buildScopeQuery(region, store, {
        startDate,
        endDate,
        minCoOccurrences: minCo,
      })}`,
    )
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [region, store, startDate, endDate, minCo]);

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Total Bills Checked</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.totalOrdersAnalyzed)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">grouped by Bill ID</div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Bills with 2+ Items</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.multiItemOrders)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            {formatPct(
              data.totalOrdersAnalyzed > 0
                ? (data.multiItemOrders / data.totalOrdersAnalyzed) * 100
                : 0,
              1,
            )}{' '}
            of all bills
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Avg Items per Bill</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {data.avgItemsPerOrder.toFixed(2)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">different items in a bill</div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Average Bill Value</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatCurrencyExact(data.avgBasketValue, currencySymbol)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">average sales per bill</div>
        </div>
      </div>

      {/* Explicit Bundle Field Sales */}
      {data.bundles.length > 0 && (
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Bundle &amp; Gift Pack Sales
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                Bills marked with bundle names (like gift hampers), showing sales and top items inside them
              </p>
            </div>
            <ExportXlsxButton
              list="basket-bundles"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={{ minCoOccurrences: minCo }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.bundles.map((b) => (
              <div
                key={b.bundleName}
                className="p-4 rounded-xl bg-[#FAF9F5] border border-[#DDD9CE] space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-semibold text-[#1C1C1A]">{b.bundleName}</div>
                    <div className="text-xs text-[#5E5C56] font-mono">
                      {formatNumber(b.orders)} bills · {formatNumber(b.lines)} items ·{' '}
                      {formatPct(b.shareOfTotalRevenuePct, 2)} of sales
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-base font-semibold text-[#1C1C1A]">
                      {formatCurrency(b.revenue, currencySymbol)}
                    </div>
                    <div className="text-xs text-[#5E5C56]">
                      Disc {formatCurrency(b.discount, currencySymbol)}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-[#DDD9CE]">
                  <div className="text-xs font-medium text-[#5E5C56] mb-1.5">
                    Most Included Products
                  </div>
                  <div className="space-y-1 text-xs">
                    {b.topComponents.slice(0, 5).map((comp) => (
                      <div key={comp.name} className="flex items-center justify-between">
                        <span className="text-[#1C1C1A]">{comp.name}</span>
                        <span className="font-mono tabular-nums text-[#5E5C56]">
                          {formatNumber(comp.count)}× · {formatCurrency(comp.revenue, currencySymbol)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Frequently Bought Together Pairs */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Products Often Bought Together
            </h3>
            <p className="text-xs text-[#5E5C56]">
              Pairs of products that customers frequently buy in the same bill
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="min-co" className="text-[#5E5C56]">
                Min Shared Bills:
              </label>
              <SearchableSelect
                id="min-co"
                ariaLabel="Minimum shared bills"
                value={String(minCo)}
                onChange={(val) => setMinCo(Number(val))}
                options={minCoOptions}
                variant="compact"
                className="w-[110px] font-mono"
              />
            </div>
            <ExportXlsxButton
              list="basket-pairs"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={{ minCoOccurrences: minCo }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-4">Product A</th>
                <th className="py-2.5 px-4">Product B</th>
                <th className="py-2.5 px-3 text-right">Shared Bills</th>
                <th className="py-2.5 px-3 text-right">% of All Bills</th>
                <th className="py-2.5 px-3 text-right">If A Bought → B %</th>
                <th className="py-2.5 px-3 text-right">If B Bought → A %</th>
                <th className="py-2.5 px-3 text-right">Pair Strength</th>
                <th className="py-2.5 px-4 text-right">Combined Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {data.pairs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-[#5E5C56]">
                    No product pairs met the minimum shared bills filter here.
                  </td>
                </tr>
              ) : (
                data.pairs.map((p) => (
                  <tr key={`${p.productAId}-${p.productBId}`} className="hover:bg-[#FAF9F5]">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C1C1A]">{p.productAName}</div>
                      <div className="text-xs text-[#5E5C56]">{p.productACategory}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C1C1A]">{p.productBName}</div>
                      <div className="text-xs text-[#5E5C56]">{p.productBCategory}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1C1A]">
                      {formatNumber(p.coOccurrences)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                      {formatPct(p.supportPct, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                      {formatPct(p.confidenceAtoBPct, 1)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                      {formatPct(p.confidenceBtoAPct, 1)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#0F766E]">
                      {p.lift.toFixed(2)}×
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(p.combinedRevenue, currencySymbol)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   TIMING ANALYSIS (PATTERNS) MODULE
   ========================================================================== */
export function TimingAnalysisModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
}: {
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
}) {
  const [data, setData] = useState<TimingAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiJson<TimingAnalysisResponse>(
      `/api/analytics/timing${buildScopeQuery(region, store, { startDate, endDate })}`,
    )
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [region, store, startDate, endDate]);

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  const maxHeat = Math.max(1, ...data.heatmap.map((h) => h.revenue));
  const activeHours = data.byHour.filter((h) => h.revenue > 0);
  const startHr = activeHours.length > 0 ? Math.max(0, activeHours[0].hour - 1) : 9;
  const endHr = activeHours.length > 0 ? Math.min(23, activeHours[activeHours.length - 1].hour + 1) : 22;
  const hoursRange: number[] = [];
  for (let h = startHr; h <= endHr; h++) hoursRange.push(h);

  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return (
    <div className="space-y-6">
      {/* Scope Note */}
      <div className="p-4 rounded-xl bg-white border border-[#DDD9CE] text-xs text-[#5E5C56] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#1C1C1A] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-[#1C1C1A]">Date Range Shown: </span>
          {data.dateRange
            ? `Your uploaded bills cover ${data.dateRange.min} to ${data.dateRange.max}. Use these charts to see which dates, weekdays, and store hours bring in the most customers.`
            : 'Upload dated sales reports to see your busiest days, weekdays, and hours.'}
        </div>
      </div>

      {/* Peak Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Busiest Date</div>
          <div className="text-xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {data.peakDate ? formatShortDate(data.peakDate.date) : '—'}
          </div>
          <div className="text-xs font-mono text-[#5E5C56] mt-0.5">
            {data.peakDate
              ? `${formatCurrency(data.peakDate.revenue, currencySymbol)} · ${formatNumber(data.peakDate.orders)} bills`
              : 'No date values'}
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Busiest Day of Week</div>
          <div className="text-xl font-semibold text-[#1C1C1A] mt-1">
            {data.peakWeekday ? data.peakWeekday.weekday : '—'}
          </div>
          <div className="text-xs font-mono text-[#5E5C56] mt-0.5">
            {data.peakWeekday
              ? `${formatCurrency(data.peakWeekday.revenue, currencySymbol)} total · ${formatNumber(data.peakWeekday.orders)} bills`
              : 'No weekday values'}
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Busiest Hour of Day</div>
          <div className="text-xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {data.peakHour ? data.peakHour.label : '—'}
          </div>
          <div className="text-xs font-mono text-[#5E5C56] mt-0.5">
            {data.peakHour
              ? `${formatCurrency(data.peakHour.revenue, currencySymbol)} · ${formatNumber(data.peakHour.orders)} bills`
              : 'No time values'}
          </div>
        </div>
      </div>

      {/* Daily Sales Curve */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-semibold text-[#1C1C1A]">Sales by Date</h3>
          <ExportXlsxButton
            list="timing-by-date"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label="Download List"
          />
        </div>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.byDate} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
              <XAxis
                dataKey="date"
                tickFormatter={formatShortDate}
                tick={{ fontSize: 11, fill: '#5E5C56' }}
                stroke="#DDD9CE"
              />
              <YAxis
                tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                tick={{ fontSize: 11, fill: '#5E5C56' }}
                stroke="#DDD9CE"
                width={76}
              />
              <Tooltip
                formatter={(val: unknown) => [
                  formatCurrencyExact(Number(val), currencySymbol),
                  'Sales Value',
                ]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#DDD9CE',
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke="#1C1C1A"
                fill="#1C1C1A"
                fillOpacity={0.08}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Weekday & Hourly Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Average Daily Sales by Weekday
            </h3>
            <ExportXlsxButton
              list="timing-by-weekday"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
            />
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byWeekday} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                <XAxis dataKey="weekday" tick={{ fontSize: 11, fill: '#1C1C1A' }} stroke="#DDD9CE" />
                <YAxis
                  tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                  tick={{ fontSize: 11, fill: '#5E5C56' }}
                  stroke="#DDD9CE"
                  width={76}
                />
                <Tooltip
                  formatter={(val: unknown) => [
                    formatCurrencyExact(Number(val), currencySymbol),
                    'Avg Daily Sales',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="avgDailyRevenue" fill="#0F766E" radius={[4, 4, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">Sales by Hour of Day</h3>
            <ExportXlsxButton
              list="timing-by-hour"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
            />
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.byHour.filter((h) => h.hour >= startHr && h.hour <= endHr)}
                margin={{ top: 5, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#1C1C1A' }} stroke="#DDD9CE" />
                <YAxis
                  tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                  tick={{ fontSize: 11, fill: '#5E5C56' }}
                  stroke="#DDD9CE"
                  width={76}
                />
                <Tooltip
                  formatter={(val: unknown) => [
                    formatCurrencyExact(Number(val), currencySymbol),
                    'Sales Value',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenue" fill="#1C1C1A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Weekday × Hour Heatmap */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Weekday &amp; Hour Rush Grid
            </h3>
            <span className="text-xs text-[#5E5C56]">Darker green shows busier hours</span>
          </div>
          <ExportXlsxButton
            list="timing-heatmap"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label="Download Graph"
          />
        </div>

        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="text-left font-medium text-[#5E5C56] w-12">Day</th>
              {hoursRange.map((hr) => (
                <th key={hr} className="text-center font-mono text-[11px] font-normal text-[#5E5C56]">
                  {hr === 12 ? '12p' : hr > 12 ? `${hr - 12}p` : `${hr}a`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((wd, wIdx) => (
              <tr key={wd}>
                <td className="font-medium text-[#1C1C1A] pr-2">{wd}</td>
                {hoursRange.map((hr) => {
                  const cell = data.heatmap.find(
                    (c) => c.weekdayIndex === wIdx && c.hour === hr,
                  );
                  const rev = cell?.revenue || 0;
                  const intensity = rev > 0 ? Math.max(0.08, rev / maxHeat) : 0;
                  return (
                    <td
                      key={hr}
                      title={`${wd} ${hr}:00 — ${formatCurrencyExact(rev, currencySymbol)} (${cell?.orders || 0} bills)`}
                      className="h-8 rounded transition-colors"
                      style={{
                        backgroundColor:
                          intensity === 0
                            ? '#F6F5F0'
                            : `rgba(15, 118, 110, ${Math.min(0.92, intensity)})`,
                      }}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ==========================================================================
   PRODUCT DATA CHECKS MODULE
   ========================================================================== */
export function DataChecksModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  settings,
  currencySymbol,
}: {
  overview: WorkspaceOverview;
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  settings: AnalysisSettings;
  currencySymbol: string;
}) {
  const [category, setCategory] = useState('ALL');
  const [subCategory, setSubCategory] = useState('ALL');
  const [data, setData] = useState<DataChecksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [sectionSamples, setSectionSamples] = useState<DataChecksResponse['samples']>([]);
  const [loadingSection, setLoadingSection] = useState(false);
  const [sectionSearch, setSectionSearch] = useState('');

  const categoryOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Categories' },
      ...overview.categories.map((c) => ({ value: c, label: c })),
    ],
    [overview.categories],
  );

  const availableSubCategories = useMemo(() => {
    if (category === 'ALL') return overview.subCategories;
    return overview.categorySubCategories?.[category] || overview.subCategories;
  }, [category, overview.categorySubCategories, overview.subCategories]);

  const subCategoryOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Sub-Categories' },
      ...availableSubCategories.map((sc) => ({ value: sc, label: sc })),
    ],
    [availableSubCategories],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category,
      subCategory,
      discountThresholdPct: settings.discountOutlierThresholdPct,
      flagScientificBarcodes: settings.flagScientificBarcodes,
    });
    apiJson<DataChecksResponse>(`/api/analytics/data-checks${qs}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    region,
    store,
    startDate,
    endDate,
    category,
    subCategory,
    settings.discountOutlierThresholdPct,
    settings.flagScientificBarcodes,
  ]);

  // Fetch full rows for the clicked issue section
  useEffect(() => {
    if (!selectedSection || selectedSection === 'INCONSISTENT_METADATA') {
      setSectionSamples([]);
      return;
    }
    let cancelled = false;
    setLoadingSection(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category,
      subCategory,
      issueCode: selectedSection,
      discountThresholdPct: settings.discountOutlierThresholdPct,
      flagScientificBarcodes: settings.flagScientificBarcodes,
    });
    apiJson<DataChecksResponse>(`/api/analytics/data-checks${qs}`)
      .then((res) => {
        if (!cancelled) setSectionSamples(res.samples);
      })
      .finally(() => {
        if (!cancelled) setLoadingSection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedSection,
    region,
    store,
    startDate,
    endDate,
    category,
    subCategory,
    settings.discountOutlierThresholdPct,
    settings.flagScientificBarcodes,
  ]);

  const filteredInconsistent = useMemo(() => {
    if (!data) return [];
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return data.inconsistentProducts;
    return data.inconsistentProducts.filter(
      (inc) =>
        inc.productId.toLowerCase().includes(q) ||
        (inc.productName && inc.productName.toLowerCase().includes(q)) ||
        inc.issueType.toLowerCase().includes(q) ||
        inc.values.some((v) => v.toLowerCase().includes(q)),
    );
  }, [data, sectionSearch]);

  const filteredSamples = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return sectionSamples;
    return sectionSamples.filter(
      (s) =>
        s.productName.toLowerCase().includes(q) ||
        s.productId.toLowerCase().includes(q) ||
        s.storeName.toLowerCase().includes(q) ||
        s.fileName.toLowerCase().includes(q) ||
        s.observedValue.toLowerCase().includes(q),
    );
  }, [sectionSamples, sectionSearch]);

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  const exportUrl = `/api/analytics/data-checks/export${buildScopeQuery(region, store, {
    startDate,
    endDate,
    category,
    subCategory,
    discountThresholdPct: settings.discountOutlierThresholdPct,
    flagScientificBarcodes: settings.flagScientificBarcodes,
  })}`;

  const activeCategoryCard = data.categories.find((c) => c.issueCode === selectedSection);

  const toggleSection = (code: string) => {
    setSectionSearch('');
    setSelectedSection((prev) => (prev === code ? null : code));
  };

  return (
    <div className="space-y-6">
      {/* Category / Sub-Category Filters */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#5E5C56]">Category</span>
            <SearchableSelect
              ariaLabel="Filter data checks by category"
              value={category}
              onChange={(val) => {
                setCategory(val);
                setSubCategory('ALL');
              }}
              options={categoryOptions}
              searchPlaceholder="Search category..."
              variant="compact"
              className="min-w-[170px] max-w-[240px]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[#5E5C56]">Sub-Category</span>
            <SearchableSelect
              ariaLabel="Filter data checks by sub-category"
              value={subCategory}
              onChange={setSubCategory}
              options={subCategoryOptions}
              searchPlaceholder="Search sub-category..."
              variant="compact"
              className="min-w-[175px] max-w-[240px]"
            />
          </div>

          {(category !== 'ALL' || subCategory !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setCategory('ALL');
                setSubCategory('ALL');
              }}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:border-[#1C1C1A]"
          >
            <Download className="w-3.5 h-3.5" />
            Download All Flagged (CSV)
          </a>
        </div>
      </div>

      {/* Audit Scorecard */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Rows Checked</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.totalRowsAudited)}
          </div>
          <div className="text-xs text-[#0F766E] font-medium mt-0.5">
            {formatPct(data.cleanRowRatePct, 2)} clean rows
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Serious Mistakes</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#B91C1C] mt-1">
            {formatNumber(data.criticalCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">missing IDs, wrong price or qty</div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Warnings</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#B45309] mt-1">
            {formatNumber(data.warningCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            barcodes, units, discounts &gt;{data.discountThresholdPct}%
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
          <div className="text-xs text-[#5E5C56]">Notes &amp; Cancelled Rows</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.infoCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">click any check box below for its list</div>
        </div>
      </div>

      {/* Clickable Section Grid (Every check + Conflicting Product Info) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {data.categories.map((cat) => {
          const active = selectedSection === cat.issueCode;
          const color =
            cat.count === 0
              ? 'text-[#0F766E]'
              : cat.severity === 'critical'
                ? 'text-[#B91C1C]'
                : cat.severity === 'warning'
                  ? 'text-[#B45309]'
                  : 'text-[#1C1C1A]';
          return (
            <button
              key={cat.issueCode}
              type="button"
              onClick={() => toggleSection(cat.issueCode)}
              className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EFECE5] border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
                  : 'bg-white border-[#DDD9CE] hover:border-[#1C1C1A]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-semibold text-[#1C1C1A]">{cat.label}</div>
                <div className={`text-base font-mono tabular-nums font-semibold ${color}`}>
                  {formatNumber(cat.count)}
                </div>
              </div>
              <p className="text-xs text-[#5E5C56] mt-1 leading-relaxed">{cat.description}</p>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-[#5E5C56]">
                <span className="capitalize">
                  {cat.count === 0 ? 'All Clear' : cat.severity === 'critical' ? 'Serious' : cat.severity === 'warning' ? 'Warning' : 'Note'}
                </span>
                <span className="inline-flex items-center gap-1 font-sans font-medium text-[#0F766E]">
                  {cat.affectedRevenue > 0 && (
                    <span className="text-[#5E5C56] font-mono mr-2">
                      {formatCurrency(cat.affectedRevenue, currencySymbol)}
                    </span>
                  )}
                  View list
                  <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          );
        })}

        {/* Conflicting Product Info Card */}
        <button
          type="button"
          onClick={() => toggleSection('INCONSISTENT_METADATA')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            selectedSection === 'INCONSISTENT_METADATA'
              ? 'bg-[#EFECE5] border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
              : 'bg-white border-[#DDD9CE] hover:border-[#1C1C1A]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-sm font-semibold text-[#1C1C1A]">
              Conflicting Product Details
            </div>
            <div
              className={`text-base font-mono tabular-nums font-semibold ${
                data.inconsistentProducts.length === 0 ? 'text-[#0F766E]' : 'text-[#B45309]'
              }`}
            >
              {formatNumber(data.inconsistentProducts.length)}
            </div>
          </div>
          <p className="text-xs text-[#5E5C56] mt-1 leading-relaxed">
            Same Product ID has different names, units, or barcodes across stores or files.
          </p>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-[#5E5C56]">
            <span>{data.inconsistentProducts.length === 0 ? 'All Clear' : 'Warning'}</span>
            <span className="inline-flex items-center gap-1 font-sans font-medium text-[#0F766E]">
              View list
              <ChevronRight className="w-3 h-3" />
            </span>
          </div>
        </button>
      </div>

      {/* Expandable Complete List for Selected Section */}
      {selectedSection === 'INCONSISTENT_METADATA' ? (
        <div className="bg-white border border-[#1C1C1A] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B45309]" />
              <div>
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  Conflicting Product Details ({formatNumber(filteredInconsistent.length)})
                </h3>
                <p className="text-xs text-[#5E5C56]">
                  Products that appear with more than one name, unit, or barcode across your data
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder="Filter list..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>
              <ExportXlsxButton
                list="data-checks-inconsistent"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download List (.xlsx)"
                extraParams={{
                  category,
                  subCategory,
                  discountThresholdPct: settings.discountOutlierThresholdPct,
                  flagScientificBarcodes: settings.flagScientificBarcodes,
                }}
              />
              <button
                type="button"
                onClick={() => setSelectedSection(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                <tr>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Category / Sub-Category</th>
                  <th className="py-2.5 px-4">What Differs</th>
                  <th className="py-2.5 px-4">Values Found</th>
                  <th className="py-2.5 px-4 text-right">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {filteredInconsistent.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#5E5C56]">
                      No conflicting product details found for these filters.
                    </td>
                  </tr>
                ) : (
                  filteredInconsistent.map((inc, idx) => (
                    <tr
                      key={`${inc.productId}-${inc.issueType}-${idx}`}
                      className="hover:bg-[#FAF9F5]"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[#1C1C1A]">
                          {inc.productName || inc.productId}
                        </div>
                        <div className="font-mono text-xs text-[#5E5C56]">{inc.productId}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#5E5C56]">
                        {inc.category || '—'} / {inc.subCategory || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#B45309] font-medium">
                        {inc.issueType}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-mono text-[#1C1C1A]">
                        {inc.values.join('  |  ')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                        {formatNumber(inc.occurrences)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : selectedSection && activeCategoryCard ? (
        <div className="bg-white border border-[#1C1C1A] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {activeCategoryCard.count > 0 ? (
                <ShieldAlert className="w-4 h-4 text-[#B91C1C]" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#0F766E]" />
              )}
              <div>
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  {activeCategoryCard.label} ({formatNumber(activeCategoryCard.count)} total rows
                  {sectionSamples.length < activeCategoryCard.count
                    ? ` · showing ${formatNumber(sectionSamples.length)}`
                    : ''}
                  )
                </h3>
                <p className="text-xs text-[#5E5C56]">{activeCategoryCard.description}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder="Filter list..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>
              <ExportXlsxButton
                list="data-checks-flagged"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download List (.xlsx)"
                extraParams={{
                  category,
                  subCategory,
                  discountThresholdPct: settings.discountOutlierThresholdPct,
                  flagScientificBarcodes: settings.flagScientificBarcodes,
                  issueCode: selectedSection,
                }}
              />
              <button
                type="button"
                onClick={() => setSelectedSection(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
            {loadingSection ? (
              <div className="p-8 text-center text-xs text-[#5E5C56]">Loading list…</div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] font-medium text-[#5E5C56]">
                  <tr>
                    <th className="py-2.5 px-3">File &amp; Row</th>
                    <th className="py-2.5 px-3">Region / Store</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Category / Sub-Category</th>
                    <th className="py-2.5 px-3">Problem</th>
                    <th className="py-2.5 px-3">Value in File</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {filteredSamples.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-[#5E5C56]">
                        No flagged rows for this check in the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredSamples.map((s, idx) => (
                      <tr
                        key={`${s.fileName}-${s.rowNumber}-${s.issueCode}-${idx}`}
                        className="hover:bg-[#FAF9F5]"
                      >
                        <td className="py-2.5 px-3 font-mono text-[#5E5C56]">
                          <div className="text-[#1C1C1A] truncate max-w-[160px]">{s.fileName}</div>
                          <div>Row #{s.rowNumber}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#1C1C1A]">{s.storeName}</div>
                          <div className="text-[#5E5C56]">{s.region}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#1C1C1A]">{s.productName}</div>
                          <div className="font-mono text-[#5E5C56]">
                            {s.productId} · {s.orderId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#5E5C56]">
                          {s.category || '—'} / {s.subCategory || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div
                            className={`font-medium ${
                              s.severity === 'critical'
                                ? 'text-[#B91C1C]'
                                : s.severity === 'warning'
                                  ? 'text-[#B45309]'
                                  : 'text-[#1C1C1A]'
                            }`}
                          >
                            {s.detail}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#1C1C1A]">
                          {s.observedValue}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-white border border-dashed border-[#C6C1B5] text-xs text-[#5E5C56] text-center">
          Click any check card above to see its complete list and download it as an Excel file.
        </div>
      )}
    </div>
  );
}
