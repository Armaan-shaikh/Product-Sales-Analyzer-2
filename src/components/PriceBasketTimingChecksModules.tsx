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
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import { isDefaultIgnoredCategory, multiCacheKey, toMultiList } from '../lib/filters.ts';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyShare,
} from '../lib/performance.ts';

/* ==========================================================================
   TIMING ANALYSIS (PATTERNS) MODULE
   ========================================================================== */
export function TimingAnalysisModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
}: {
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
}) {
  const [data, setData] = useState<TimingAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const regionKey = multiCacheKey(toMultiList(region));
  const storeKey = multiCacheKey(toMultiList(store));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiJson<TimingAnalysisResponse>(
      `/api/analytics/timing${buildScopeQuery(region, store, {
        startDate,
        endDate,
        includeIgnored: includeIgnored ? 'true' : undefined,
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
  }, [regionKey, storeKey, startDate, endDate, includeIgnored]);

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
        <div className="perf-card-good border rounded-xl p-4 card-interactive">
          <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Busiest Date · Peak</div>
          <div className="text-xl font-mono tabular-nums font-bold perf-text-good mt-1">
            {data.peakDate ? formatShortDate(data.peakDate.date) : '—'}
          </div>
          <div className="text-xs font-mono text-[#5E5C56] mt-0.5">
            {data.peakDate
              ? `${formatCurrency(data.peakDate.revenue, currencySymbol)} · ${formatNumber(data.peakDate.orders)} bills`
              : 'No date values'}
          </div>
        </div>
        <div className="perf-card-good border rounded-xl p-4 card-interactive">
          <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Busiest Day of Week · Peak</div>
          <div className="text-xl font-bold perf-text-good mt-1">
            {data.peakWeekday ? data.peakWeekday.weekday : '—'}
          </div>
          <div className="text-xs font-mono text-[#5E5C56] mt-0.5">
            {data.peakWeekday
              ? `${formatCurrency(data.peakWeekday.revenue, currencySymbol)} total · ${formatNumber(data.peakWeekday.orders)} bills`
              : 'No weekday values'}
          </div>
        </div>
        <div className="perf-card-good border rounded-xl p-4 card-interactive">
          <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Busiest Hour of Day · Peak</div>
          <div className="text-xl font-mono tabular-nums font-bold perf-text-good mt-1">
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
                stroke="#16A34A"
                fill="#16A34A"
                fillOpacity={0.16}
                strokeWidth={2.5}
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
                <Bar dataKey="avgDailyRevenue" radius={[6, 6, 0, 0]} barSize={28}>
                  {data.byWeekday.map((entry) => {
                    const maxWd = Math.max(1, ...data.byWeekday.map((w) => w.avgDailyRevenue));
                    const tier = classifyShare(entry.avgDailyRevenue, maxWd, 0.78, 0.55);
                    return <Cell key={entry.weekday} fill={PERF_HEX[tier].solid} />;
                  })}
                </Bar>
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
                <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
                  {data.byHour
                    .filter((h) => h.hour >= startHr && h.hour <= endHr)
                    .map((entry, _, arr) => {
                      const maxHr = Math.max(1, ...arr.map((x) => x.revenue));
                      const tier = classifyShare(entry.revenue, maxHr, 0.65, 0.3);
                      return <Cell key={entry.label} fill={PERF_HEX[tier].solid} />;
                    })}
                </Bar>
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
            <span className="text-xs text-[#5E5C56]">
              <span className="perf-text-good font-semibold">Green = Peak</span> ·{' '}
              <span className="perf-text-avg font-semibold">Yellow = Average</span> ·{' '}
              <span className="perf-text-bad font-semibold">Red = Slow</span>
            </span>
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
                <td className="font-semibold text-[#1C1C1A] pr-2">{wd}</td>
                {hoursRange.map((hr) => {
                  const cell = data.heatmap.find(
                    (c) => c.weekdayIndex === wIdx && c.hour === hr,
                  );
                  const rev = cell?.revenue || 0;
                  const ratio = rev > 0 ? rev / maxHeat : 0;
                  const bg =
                    rev <= 0
                      ? 'rgba(148, 163, 184, 0.14)'
                      : ratio >= 0.65
                        ? `rgba(22, 163, 74, ${0.42 + ratio * 0.52})`
                        : ratio >= 0.3
                          ? `rgba(234, 179, 8, ${0.38 + ratio * 0.5})`
                          : `rgba(220, 38, 38, ${0.28 + ratio * 0.45})`;
                  return (
                    <td
                      key={hr}
                      title={`${wd} ${hr}:00 — ${formatCurrencyExact(rev, currencySymbol)} (${cell?.orders || 0} bills)`}
                      className="h-8 rounded-md transition-colors"
                      style={{ backgroundColor: bg }}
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
  includeIgnored = false,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  settings: AnalysisSettings;
  currencySymbol: string;
  includeIgnored?: boolean;
  defaultCategory?: string;
  defaultSubCategory?: string;
}) {
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );

  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);
  const [data, setData] = useState<DataChecksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [sectionSamples, setSectionSamples] = useState<DataChecksResponse['samples']>([]);
  const [loadingSection, setLoadingSection] = useState(false);
  const [sectionSearch, setSectionSearch] = useState('');

  const regionKey = multiCacheKey(toMultiList(region));
  const storeKey = multiCacheKey(toMultiList(store));
  const catKey = multiCacheKey(categories);
  const subKey = multiCacheKey(subCategories);

  const categoryOptions = useMemo(
    () =>
      overview.categories.map((c) => {
        const ignored = isDefaultIgnoredCategory(c);
        return {
          value: c,
          label: c,
          badge: ignored ? 'Ignored by default' : undefined,
          muted: ignored,
        };
      }),
    [overview.categories],
  );

  const availableSubCategories = useMemo(() => {
    if (categories.length === 0) return overview.subCategories;
    const set = new Set<string>();
    for (const c of categories) {
      for (const sc of overview.categorySubCategories?.[c] || []) {
        set.add(sc);
      }
    }
    return set.size > 0 ? Array.from(set).sort() : overview.subCategories;
  }, [categories, overview.categorySubCategories, overview.subCategories]);

  const subCategoryOptions = useMemo(
    () => availableSubCategories.map((sc) => ({ value: sc, label: sc })),
    [availableSubCategories],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category: categories,
      subCategory: subCategories,
      includeIgnored: includeIgnored ? 'true' : undefined,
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
    regionKey,
    storeKey,
    startDate,
    endDate,
    catKey,
    subKey,
    includeIgnored,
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
      category: categories,
      subCategory: subCategories,
      includeIgnored: includeIgnored ? 'true' : undefined,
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
    regionKey,
    storeKey,
    startDate,
    endDate,
    catKey,
    subKey,
    includeIgnored,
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
    category: categories,
    subCategory: subCategories,
    includeIgnored: includeIgnored ? 'true' : undefined,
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
            <SearchableMultiSelect
              ariaLabel="Filter data checks by category"
              values={categories}
              onChange={(vals) => {
                setCategories(vals);
                setSubCategories([]);
              }}
              allLabel="All Categories"
              options={categoryOptions}
              searchPlaceholder="Search category..."
              variant="compact"
              className="min-w-[180px] max-w-[260px]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[#5E5C56]">Sub-Category</span>
            <SearchableMultiSelect
              ariaLabel="Filter data checks by sub-category"
              values={subCategories}
              onChange={setSubCategories}
              allLabel="All Sub-Categories"
              options={subCategoryOptions}
              searchPlaceholder="Search sub-category..."
              variant="compact"
              className="min-w-[185px] max-w-[260px]"
            />
          </div>

          {(categories.length > 0 || subCategories.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setCategories([]);
                setSubCategories([]);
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
        <div className="perf-card-good border rounded-xl p-4 card-interactive">
          <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Rows Checked · Clean</div>
          <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
            {formatNumber(data.totalRowsAudited)}
          </div>
          <div className="text-xs perf-text-good font-semibold mt-0.5">
            {formatPct(data.cleanRowRatePct, 2)} clean rows
          </div>
        </div>
        <div className={`${data.criticalCount > 0 ? 'perf-card-bad' : 'perf-card-good'} border rounded-xl p-4 card-interactive`}>
          <div className={`text-xs font-bold uppercase tracking-wider ${data.criticalCount > 0 ? 'perf-text-bad' : 'perf-text-good'}`}>
            Serious Mistakes
          </div>
          <div className={`text-2xl font-mono tabular-nums font-bold mt-1 ${data.criticalCount > 0 ? 'perf-text-bad' : 'perf-text-good'}`}>
            {formatNumber(data.criticalCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">missing IDs, wrong price or qty</div>
        </div>
        <div className={`${data.warningCount > 0 ? 'perf-card-avg' : 'perf-card-good'} border rounded-xl p-4 card-interactive`}>
          <div className={`text-xs font-bold uppercase tracking-wider ${data.warningCount > 0 ? 'perf-text-avg' : 'perf-text-good'}`}>
            Warnings
          </div>
          <div className={`text-2xl font-mono tabular-nums font-bold mt-1 ${data.warningCount > 0 ? 'perf-text-avg' : 'perf-text-good'}`}>
            {formatNumber(data.warningCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            barcodes, units, discounts &gt;{data.discountThresholdPct}%
          </div>
        </div>
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 card-interactive">
          <div className="text-xs font-bold uppercase tracking-wider text-[#5E5C56]">Notes &amp; Cancelled</div>
          <div className="text-2xl font-mono tabular-nums font-bold text-[#1C1C1A] mt-1">
            {formatNumber(data.infoCount)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">click any check box below for its list</div>
        </div>
      </div>

      {/* Clickable Section Grid (Every check + Conflicting Product Info) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {data.categories.map((cat) => {
          const active = selectedSection === cat.issueCode;
          const tier =
            cat.count === 0
              ? 'good'
              : cat.severity === 'critical'
                ? 'bad'
                : 'avg';
          const tc = PERF_CLASSES[tier];
          return (
            <button
              key={cat.issueCode}
              type="button"
              onClick={() => toggleSection(cat.issueCode)}
              className={`text-left p-4 rounded-xl border card-interactive cursor-pointer ${tc.card} ${
                active ? 'ring-2 ring-current' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-bold text-[#1C1C1A]">{cat.label}</div>
                <div className={`text-base font-mono tabular-nums font-bold ${tc.text}`}>
                  {formatNumber(cat.count)}
                </div>
              </div>
              <p className="text-xs text-[#5E5C56] mt-1 leading-relaxed">{cat.description}</p>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono">
                <span className={`font-bold uppercase tracking-wider ${tc.text}`}>
                  {cat.count === 0 ? 'All Clear' : cat.severity === 'critical' ? 'Serious' : cat.severity === 'warning' ? 'Warning' : 'Note'}
                </span>
                <span className={`inline-flex items-center gap-1 font-sans font-semibold ${tc.text}`}>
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
        {(() => {
          const incTier = data.inconsistentProducts.length === 0 ? 'good' : 'avg';
          const tc = PERF_CLASSES[incTier];
          return (
            <button
              type="button"
              onClick={() => toggleSection('INCONSISTENT_METADATA')}
              className={`text-left p-4 rounded-xl border card-interactive cursor-pointer ${tc.card} ${
                selectedSection === 'INCONSISTENT_METADATA' ? 'ring-2 ring-current' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-bold text-[#1C1C1A]">
                  Conflicting Product Details
                </div>
                <div className={`text-base font-mono tabular-nums font-bold ${tc.text}`}>
                  {formatNumber(data.inconsistentProducts.length)}
                </div>
              </div>
              <p className="text-xs text-[#5E5C56] mt-1 leading-relaxed">
                Same Product ID has different names, units, or barcodes across stores or files.
              </p>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono">
                <span className={`font-bold uppercase tracking-wider ${tc.text}`}>
                  {data.inconsistentProducts.length === 0 ? 'All Clear' : 'Warning'}
                </span>
                <span className={`inline-flex items-center gap-1 font-sans font-semibold ${tc.text}`}>
                  View list
                  <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          );
        })()}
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
                  category: categories,
                  subCategory: subCategories,
                  includeIgnored: includeIgnored ? 'true' : undefined,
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
                  category: categories,
                  subCategory: subCategories,
                  includeIgnored: includeIgnored ? 'true' : undefined,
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
                        className={
                          s.severity === 'critical'
                            ? 'perf-row-bad'
                            : s.severity === 'warning'
                              ? 'perf-row-avg'
                              : 'hover:bg-[#FAF9F5]'
                        }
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
                            className={`font-semibold ${
                              s.severity === 'critical'
                                ? 'perf-text-bad'
                                : s.severity === 'warning'
                                  ? 'perf-text-avg'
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
