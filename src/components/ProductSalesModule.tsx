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
import type { ProductSalesResponse, WorkspaceOverview } from '../types/pio.ts';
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
import { isDefaultIgnoredCategory } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyDelta,
  classifyPercentile,
  classifyShare,
  getTierTag,
} from '../lib/performance.ts';

interface ProductSalesModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  defaultCategory?: string;
  defaultSubCategory?: string;
  onSelectProduct: (productId: string) => void;
}

export function ProductSalesModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
  onSelectProduct,
}: ProductSalesModuleProps) {
  const [sortBy, setSortBy] = useState<'revenue' | 'quantity' | 'orders'>('revenue');
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [divisions, setDivisions] = useState<string[]>([]);
  const [limit, setLimit] = useState<number>(100);
  const [data, setData] = useState<ProductSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);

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

  const availableDivisions = useMemo(() => {
    if (subCategories.length === 0) return overview.divisions || [];
    const set = new Set<string>();
    for (const sc of subCategories) {
      for (const div of overview.subCategoryDivisions?.[sc] || []) {
        set.add(div);
      }
    }
    return set.size > 0 ? Array.from(set).sort() : overview.divisions || [];
  }, [subCategories, overview.subCategoryDivisions, overview.divisions]);

  const limitOptions = useMemo(
    () => [
      { value: '50', label: 'Top 50' },
      { value: '100', label: 'Top 100' },
      { value: '250', label: 'Top 250' },
      { value: '500', label: 'Top 500' },
    ],
    [],
  );

  const regionKey = Array.isArray(region) ? region.join('\x1e') : region;
  const storeKey = Array.isArray(store) ? store.join('\x1e') : store;
  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      sortBy,
      category: categories,
      subCategory: subCategories,
      division: divisions,
      includeIgnored,
      limit,
    });
    apiJson<ProductSalesResponse>(`/api/analytics/sales${qs}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey, storeKey, startDate, endDate, sortBy, catKey, subKey, divKey, includeIgnored, limit]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
        </div>
        <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#DDD9CE] rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
          {(
            [
              { id: 'revenue', label: 'Value' },
              { id: 'quantity', label: 'Quantity' },
              { id: 'orders', label: 'No of Bills' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortBy(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sortBy === tab.id
                  ? 'bg-[#16A34A] text-white shadow-sm'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SearchableMultiSelect
            ariaLabel="Categories"
            values={categories}
            onChange={(vals) => {
              setCategories(vals);
              setSubCategories([]);
              setDivisions([]);
            }}
            options={categoryOptions}
            allLabel="All Categories"
            itemNoun="categories"
            searchPlaceholder="Search category..."
            variant="compact"
            className="min-w-[155px] max-w-[230px]"
          />
          <SearchableMultiSelect
            ariaLabel="Sub-Categories"
            values={subCategories}
            onChange={(vals) => {
              setSubCategories(vals);
              setDivisions([]);
            }}
            options={availableSubCategories.map((sc) => ({ value: sc, label: sc }))}
            allLabel="All Sub-Categories"
            itemNoun="sub-categories"
            searchPlaceholder="Search sub-category..."
            variant="compact"
            className="min-w-[155px] max-w-[230px]"
          />
          <SearchableMultiSelect
            ariaLabel="Divisions"
            values={divisions}
            onChange={setDivisions}
            options={availableDivisions.map((d) => ({ value: d, label: d }))}
            allLabel="All Divisions"
            itemNoun="divisions"
            searchPlaceholder="Search division..."
            variant="compact"
            className="min-w-[140px] max-w-[210px]"
          />
          <SearchableSelect
            ariaLabel="List size"
            value={String(limit)}
            onChange={(val) => setLimit(Number(val))}
            options={limitOptions}
            searchPlaceholder="Select count..."
            variant="compact"
            className="w-[110px] font-mono"
          />
        </div>
      </div>

      {/* Charts Row: Daily Trend + Regional Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Daily Sales Trend
              </h3>
              <span className="text-xs font-mono text-[#5E5C56]">
                {data.dailyTrend.length} days
              </span>
            </div>
            <ExportXlsxButton
              list="sales-daily-trend"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download Graph"
              extraParams={{
                category: categories,
                subCategory: subCategories,
                division: divisions,
                includeIgnored,
              }}
            />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailyTrend} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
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
                  formatter={(value: unknown, name: unknown) => [
                    String(name) === 'revenue'
                      ? formatCurrencyExact(Number(value), currencySymbol)
                      : formatNumber(Number(value)),
                    String(name) === 'revenue' ? 'Sales Value' : 'No of Bills',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                {(() => {
                  const pts = data.dailyTrend;
                  let trendTier: 'good' | 'avg' | 'bad' = 'good';
                  if (pts.length >= 4) {
                    const half = Math.floor(pts.length / 2);
                    const early = pts.slice(0, half).reduce((s, d) => s + d.revenue, 0) / Math.max(1, half);
                    const late = pts.slice(half).reduce((s, d) => s + d.revenue, 0) / Math.max(1, pts.length - half);
                    const pctDelta = early > 0 ? ((late - early) / early) * 100 : 0;
                    trendTier = classifyDelta(pctDelta, 4);
                  }
                  const col = PERF_HEX[trendTier].solid;
                  return (
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke={col}
                      fill={col}
                      fillOpacity={0.18}
                      strokeWidth={2.5}
                    />
                  );
                })()}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Sales by Region
              </h3>
              <span className="text-xs font-mono text-[#5E5C56]">
                {data.regionComparison.length} region{data.regionComparison.length === 1 ? '' : 's'}
              </span>
            </div>
            <ExportXlsxButton
              list="sales-by-region"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download Graph"
              extraParams={{
                category: categories,
                subCategory: subCategories,
                division: divisions,
                includeIgnored,
              }}
            />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.regionComparison}
                layout="vertical"
                margin={{ top: 5, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCurrency(Number(v), currencySymbol)}
                  tick={{ fontSize: 11, fill: '#5E5C56' }}
                  stroke="#DDD9CE"
                />
                <YAxis
                  type="category"
                  dataKey="region"
                  tick={{ fontSize: 11, fill: '#1C1C1A' }}
                  stroke="#DDD9CE"
                  width={126}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    formatCurrencyExact(Number(value), currencySymbol),
                    'Sales Value',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenue" radius={[0, 6, 6, 0]} barSize={26}>
                  {data.regionComparison.map((entry) => {
                    const maxReg = Math.max(1, ...data.regionComparison.map((r) => r.revenue));
                    const tier = classifyShare(entry.revenue, maxReg);
                    return <Cell key={entry.region} fill={PERF_HEX[tier].solid} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Product Rankings Table */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Top Selling Products
            </h3>
            <p className="text-xs text-[#5E5C56]">
              Showing top {data.items.length} of {formatNumber(data.totalMatched)} products · click any row to inspect full details
            </p>
          </div>
          <ExportXlsxButton
            list="ranked-product-sales"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label={`Download Top ${data.items.length} List`}
            extraParams={{
              sortBy,
              category: categories,
              subCategory: subCategories,
              division: divisions,
              includeIgnored,
              limit,
            }}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-4 w-12">Rank</th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Category / Sub-Category</th>
                <th className="py-2.5 px-4 text-right">Value</th>
                <th className="py-2.5 px-4 text-right">Quantity</th>
                <th className="py-2.5 px-4 text-right">No of Bills</th>
                <th className="py-2.5 px-4 text-right">Stores</th>
                <th className="py-2.5 px-4 text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {data.items.map((p, idx) => {
                const tier = classifyPercentile(idx, data.items.length);
                const tc = PERF_CLASSES[tier];
                const maxShare = Math.max(0.01, ...data.items.map((i) => i.revenueSharePct));
                return (
                  <tr
                    key={p.productId}
                    onClick={() => onSelectProduct(p.productId)}
                    className={`${tc.row} cursor-pointer`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                      <span className={`font-bold ${tc.text}`}>#{idx + 1}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${tc.dot}`} />
                        <span className="font-semibold text-[#1C1C1A]">{p.name}</span>
                      </div>
                      <div className="text-xs font-mono text-[#5E5C56] pl-3.5">
                        {p.productId} · {p.brand} ·{' '}
                        <span className={`font-sans font-semibold ${tc.text}`}>{getTierTag(tier)}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#5E5C56]">
                      {p.category} / {p.subCategory}
                      {p.division ? ` / ${p.division}` : ''}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${tc.text}`}>
                      {formatCurrency(p.totalRevenue, currencySymbol)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatQuantity(p.totalQuantity, p.unit)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(p.orderCount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5E5C56]">
                      {formatNumber(p.storeCount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                      <div className="flex items-center justify-end gap-2">
                        <span className="w-14 h-1.5 rounded-full bg-black/10 overflow-hidden hidden sm:inline-block">
                          <span
                            className={`block h-full rounded-full ${tc.bar}`}
                            style={{ width: `${Math.max(4, Math.min(100, (p.revenueSharePct / maxShare) * 100))}%` }}
                          />
                        </span>
                        <span className={`font-semibold ${tc.text}`}>{formatPct(p.revenueSharePct, 2)}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
