import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronRight, Download, Layers, Search, X } from 'lucide-react';
import type {
  ConcentrationResponse,
  ContributionResponse,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  formatPct,
  formatQuantity,
} from '../lib/format.ts';
import { isDefaultIgnoredCategory } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyPercentile,
  classifyShare,
  getTierTag,
} from '../lib/performance.ts';

interface ContributionModuleProps {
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

export function ProductContributionModule({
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
}: ContributionModuleProps) {
  const [data, setData] = useState<ContributionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'revenue' | 'quantity' | 'orders'>('revenue');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [selectedSubCategories, setSelectedSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [drillSearch, setDrillSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSelectedSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);

  const regionKey = Array.isArray(region) ? region.join('\x1e') : region;
  const storeKey = Array.isArray(store) ? store.join('\x1e') : store;
  const catKey = selectedCategories.join('\x1e');
  const subKey = selectedSubCategories.join('\x1e');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      viewMode,
      category: selectedCategories,
      subCategory: selectedSubCategories,
      includeIgnored,
    });
    apiJson<ContributionResponse>(`/api/analytics/contribution${qs}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        // Auto-expand top 2 sub-categories on first load
        const init: Record<string, boolean> = {};
        (res.subCategoryDrilldown || []).slice(0, 2).forEach((sc) => {
          init[`${sc.category}::${sc.subCategory}`] = true;
        });
        setExpandedKeys((prev) => (Object.keys(prev).length > 0 ? prev : init));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey, storeKey, startDate, endDate, viewMode, catKey, subKey, includeIgnored]);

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
    if (selectedCategories.length === 0) return overview.subCategories;
    const set = new Set<string>();
    for (const c of selectedCategories) {
      for (const sc of overview.categorySubCategories?.[c] || []) {
        set.add(sc);
      }
    }
    return set.size > 0 ? Array.from(set).sort() : overview.subCategories;
  }, [selectedCategories, overview.categorySubCategories, overview.subCategories]);

  const filteredDrilldown = useMemo(() => {
    const groups = data?.subCategoryDrilldown || [];
    const q = drillSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => {
        const matchHeader =
          g.category.toLowerCase().includes(q) || g.subCategory.toLowerCase().includes(q);
        if (matchHeader) return g;
        const matchedProducts = g.products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.productId.toLowerCase().includes(q) ||
            (p.division || '').toLowerCase().includes(q),
        );
        if (matchedProducts.length === 0) return null;
        return { ...g, products: matchedProducts };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [data?.subCategoryDrilldown, drillSearch]);

  const toggleSubCat = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const g of filteredDrilldown) {
      next[`${g.category}::${g.subCategory}`] = true;
    }
    setExpandedKeys(next);
  };

  const collapseAll = () => {
    setExpandedKeys({});
  };

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  const topProd = data.byProduct[0];
  const topCat = data.byCategory[0];
  const shareField =
    viewMode === 'quantity'
      ? 'quantitySharePct'
      : viewMode === 'orders'
        ? 'ordersSharePct'
        : 'revenueSharePct';
  const shareModeLabel =
    viewMode === 'quantity'
      ? '% of Quantity'
      : viewMode === 'orders'
        ? '% of No of Bills'
        : '% of Sales Value';

  const getProductHeadlineText = () => {
    if (!topProd) return 'No sales data in selected scope.';
    if (viewMode === 'orders') {
      return `${topProd.name} appeared on ${formatPct(topProd.ordersSharePct, 2)} of product lines (${formatNumber(topProd.orders)} bills)${
        topCat
          ? `, while ${topCat.name} led all categories at ${formatPct(topCat.ordersSharePct, 1)}.`
          : '.'
      }`;
    }
    if (viewMode === 'quantity') {
      return `${topProd.name} made up ${formatPct(topProd.quantitySharePct, 2)} of total quantity (${formatQuantity(topProd.quantity, topProd.unit)})${
        topCat
          ? `, while ${topCat.name} led all categories at ${formatPct(topCat.quantitySharePct, 1)}.`
          : '.'
      }`;
    }
    return `${topProd.name} brought in ${formatPct(topProd.revenueSharePct, 2)} of total sales (${formatCurrency(topProd.revenue, currencySymbol)})${
      topCat
        ? `, while ${topCat.name} led all categories at ${formatPct(topCat.revenueSharePct, 1)}.`
        : '.'
    }`;
  };

  const extraParams = {
    viewMode,
    category: selectedCategories,
    subCategory: selectedSubCategories,
    includeIgnored,
  };

  return (
    <div className="space-y-6">
      {/* Headline Contribution Insight Strip */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-medium text-[#5E5C56]">{data.scopeLabel}</div>
            <p className="text-base font-semibold text-[#1C1C1A]">{getProductHeadlineText()}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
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
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    viewMode === tab.id ? 'bg-[#16A34A] text-white shadow-sm' : 'text-[#5E5C56]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category / Sub-Category Multi-Select Filters + Prominent Full Product Share Download */}
        <div className="pt-3 border-t border-[#EFECE5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchableMultiSelect
              ariaLabel="Filter by categories"
              values={selectedCategories}
              onChange={(vals) => {
                setSelectedCategories(vals);
                setSelectedSubCategories([]);
              }}
              options={categoryOptions}
              allLabel="All Categories"
              itemNoun="categories"
              searchPlaceholder="Search category..."
              variant="compact"
              className="min-w-[170px] max-w-[250px]"
            />
            <SearchableMultiSelect
              ariaLabel="Filter by sub-categories"
              values={selectedSubCategories}
              onChange={setSelectedSubCategories}
              options={availableSubCategories.map((sc) => ({ value: sc, label: sc }))}
              allLabel="All Sub-Categories"
              itemNoun="sub-categories"
              searchPlaceholder="Search sub-category..."
              variant="compact"
              className="min-w-[170px] max-w-[250px]"
            />
          </div>

          <ExportXlsxButton
            list="contribution-products"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            size="md"
            label={`Download Full Product Share (${formatNumber(data.byProduct.length)} products)`}
            extraParams={extraParams}
          />
        </div>
      </div>

      {/* Category & Sub-Category Share Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Category Share ({shareModeLabel})
            </h3>
            <ExportXlsxButton
              list="contribution-categories"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={extraParams}
            />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.byCategory}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#5E5C56' }}
                  stroke="#DDD9CE"
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: '#1C1C1A' }}
                  stroke="#DDD9CE"
                />
                <Tooltip
                  formatter={(val: unknown) => [formatPct(Number(val), 2), 'Share']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey={shareField} radius={[0, 6, 6, 0]} barSize={24}>
                  {data.byCategory.map((entry, index) => {
                    const tier = classifyPercentile(index, data.byCategory.length);
                    return <Cell key={entry.name} fill={PERF_HEX[tier].solid} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-[#EFECE5] space-y-2 max-h-60 overflow-y-auto">
            {data.byCategory.map((cat, idx) => {
              const catShare =
                viewMode === 'quantity'
                  ? cat.quantitySharePct
                  : viewMode === 'orders'
                    ? cat.ordersSharePct
                    : cat.revenueSharePct;
              const tier = classifyPercentile(idx, data.byCategory.length);
              const tc = PERF_CLASSES[tier];
              const active = selectedCategories.includes(cat.name);
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() =>
                    setSelectedCategories((prev) =>
                      prev.includes(cat.name)
                        ? prev.filter((c) => c !== cat.name)
                        : [...prev, cat.name],
                    )
                  }
                  className={`w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-md cursor-pointer transition-all ${tc.row} ${
                    active ? 'ring-1 ring-[#16A34A]' : ''
                  }`}
                  title="Click to toggle filter for this category"
                >
                  <span className="text-[#1C1C1A] font-semibold flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${tc.dot}`} />
                    <span className="truncate">{cat.name}</span>
                    <span className="text-[#5E5C56] font-normal shrink-0">
                      ({cat.productCount})
                    </span>
                  </span>
                  <span className={`font-mono tabular-nums font-bold shrink-0 ml-2 ${tc.text}`}>
                    {viewMode === 'orders'
                      ? `${formatNumber(cat.orders)} bills`
                      : viewMode === 'quantity'
                        ? formatNumber(cat.quantity, 1)
                        : formatCurrency(cat.revenue, currencySymbol)}{' '}
                    · {formatPct(catShare, 1)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Top Sub-Categories ({shareModeLabel})
            </h3>
            <ExportXlsxButton
              list="contribution-subcategories"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={extraParams}
            />
          </div>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.bySubCategory.slice(0, 14)}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                  tick={{ fontSize: 11, fill: '#5E5C56' }}
                  stroke="#DDD9CE"
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fontSize: 11, fill: '#1C1C1A' }}
                  stroke="#DDD9CE"
                />
                <Tooltip
                  formatter={(val: unknown) => [formatPct(Number(val), 2), 'Share']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DDD9CE',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey={shareField} radius={[0, 6, 6, 0]} barSize={18}>
                  {data.bySubCategory.slice(0, 14).map((entry, index, arr) => {
                    const tier = classifyPercentile(index, arr.length);
                    return <Cell key={`${entry.category}-${entry.name}`} fill={PERF_HEX[tier].solid} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category → Sub-Category → Products Drill-Down (Replaces Flat All-Product Table) */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Layers className="w-4 h-4 perf-text-good mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1A]">
                Sub-Category Double-Down: All Products &amp; Share Within Each Sub-Category
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                {formatNumber(filteredDrilldown.length)} sub-categories · Total Sales:{' '}
                <strong className="font-mono text-[#1C1C1A]">
                  {formatCurrency(data.totalRevenue, currencySymbol)}
                </strong>{' '}
                · Click any sub-category below to inspect every product inside it and its share.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={drillSearch}
                onChange={(e) => setDrillSearch(e.target.value)}
                placeholder="Search sub-category or product…"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg w-52 focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:bg-[#EFECE5] cursor-pointer"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Helpful Excel Download Note */}
        <div className="px-5 py-2.5 border-b border-[#EFECE5] bg-[#F6F5F0]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E5C56]">
          <span className="inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5 perf-text-good" />
            Need the flat all-product share list in Excel? Use the{' '}
            <strong className="text-[#1C1C1A]">Download Full Product Share</strong> button above.
          </span>
          <span className="font-mono text-[11px]">
            {formatNumber(data.byProduct.length)} products across {formatNumber(filteredDrilldown.length)} sub-categories
          </span>
        </div>

        <div className="p-4 space-y-3 max-h-[760px] overflow-y-auto">
          {filteredDrilldown.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#5E5C56]">
              No sub-categories or products match your active filters.
            </div>
          ) : (
            filteredDrilldown.map((group, gIdx) => {
              const key = `${group.category}::${group.subCategory}`;
              const isExpanded = Boolean(expandedKeys[key]);
              const gTier = classifyPercentile(gIdx, filteredDrilldown.length);
              const gtc = PERF_CLASSES[gTier];
              const subOverallShare =
                viewMode === 'quantity'
                  ? group.quantityShareOverallPct
                  : viewMode === 'orders'
                    ? group.ordersShareOverallPct
                    : group.revenueShareOverallPct;

              return (
                <div
                  key={key}
                  className={`border rounded-xl overflow-hidden transition-all ${
                    isExpanded ? 'border-[#16A34A]/50 shadow-sm' : 'border-[#DDD9CE]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSubCat(key)}
                    className={`w-full text-left px-4 py-3 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${gtc.row}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-[#1C1C1A] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#5E5C56] shrink-0" />
                      )}
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${gtc.dot}`} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#1C1C1A]">
                            {group.subCategory}
                          </span>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-black/5 text-[#5E5C56]">
                            {group.category}
                          </span>
                          <span className="text-[11px] font-mono text-[#5E5C56]">
                            {group.productCount} products
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums shrink-0">
                      <span className="text-[#5E5C56]">
                        {formatCurrency(group.revenue, currencySymbol)}
                      </span>
                      <span className="text-[#5E5C56]">
                        {formatPct(group.revenueShareOfCategoryPct, 1)} of {group.category}
                      </span>
                      <span className={`font-bold ${gtc.text}`}>
                        {formatPct(subOverallShare, 2)} overall
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-[#EFECE5] overflow-x-auto bg-white">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-[#FAF9F5] border-b border-[#DDD9CE] text-[11px] font-medium text-[#5E5C56]">
                            <th className="py-2 px-4">Product</th>
                            <th className="py-2 px-3">Division</th>
                            <th className="py-2 px-3 text-right">Value</th>
                            <th className="py-2 px-3 text-right">Quantity</th>
                            <th className="py-2 px-3 text-right">No of Bills</th>
                            <th className="py-2 px-3 text-right">Share in Sub-Cat</th>
                            <th className="py-2 px-3 w-28">Visual</th>
                            <th className="py-2 px-3 text-right">Share in Cat</th>
                            <th className="py-2 px-4 text-right">Overall Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE5]">
                          {group.products.map((p, pIdx) => {
                            const withinShare =
                              viewMode === 'quantity'
                                ? p.qtyShareWithinSubCategoryPct
                                : viewMode === 'orders'
                                  ? p.ordersShareWithinSubCategoryPct
                                  : p.shareWithinSubCategoryPct;
                            const ptier = classifyPercentile(pIdx, group.products.length);
                            const ptc = PERF_CLASSES[ptier];
                            const maxWithin = Math.max(
                              1,
                              ...group.products.map((x) =>
                                viewMode === 'quantity'
                                  ? x.qtyShareWithinSubCategoryPct
                                  : viewMode === 'orders'
                                    ? x.ordersShareWithinSubCategoryPct
                                    : x.shareWithinSubCategoryPct,
                              ),
                            );
                            return (
                              <tr
                                key={p.productId}
                                onClick={() => onSelectProduct(p.productId)}
                                className={`${ptc.row} cursor-pointer`}
                              >
                                <td className="py-2 px-4">
                                  <div className="flex items-center gap-1.5">
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ptc.dot}`} />
                                    <span className="font-semibold text-[#1C1C1A]">{p.name}</span>
                                  </div>
                                  <div className="text-[11px] font-mono text-[#5E5C56] pl-3">
                                    {p.productId} · {p.unit}
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-xs text-[#5E5C56]">
                                  {p.division || 'General'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                                  {formatCurrency(p.revenue, currencySymbol)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-xs">
                                  {formatQuantity(p.quantity, p.unit)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-xs">
                                  {formatNumber(p.orders)}
                                </td>
                                <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${ptc.text}`}>
                                  {formatPct(withinShare, 2)}
                                </td>
                                <td className="py-2 px-3">
                                  <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${ptc.bar}`}
                                      style={{
                                        width: `${Math.max(4, Math.min(100, (withinShare / maxWithin) * 100))}%`,
                                      }}
                                    />
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                                  {formatPct(p.shareWithinCategoryPct, 2)}
                                </td>
                                <td className="py-2 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                                  {formatPct(p.overallSharePct, 2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface ConcentrationModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  defaultCategory?: string;
  defaultSubCategory?: string;
  onOpenTopOfStore?: (topN: number) => void;
}

type ConcentrationTier = '50' | '80' | '90' | 'tail';

export function ProductConcentrationModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
  onOpenTopOfStore,
}: ConcentrationModuleProps) {
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [selectedSubCategories, setSelectedSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [selectedDivisions, setSelectedDivisions] = useState<string[]>([]);
  const [data, setData] = useState<ConcentrationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTier, setSelectedTier] = useState<ConcentrationTier | null>(null);
  const [tierSearch, setTierSearch] = useState('');

  useEffect(() => {
    setSelectedCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSelectedSubCategories(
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
    if (selectedCategories.length === 0) return overview.subCategories;
    const set = new Set<string>();
    for (const c of selectedCategories) {
      for (const sc of overview.categorySubCategories?.[c] || []) {
        set.add(sc);
      }
    }
    return set.size > 0 ? Array.from(set).sort() : overview.subCategories;
  }, [selectedCategories, overview.categorySubCategories, overview.subCategories]);

  const availableDivisions = useMemo(() => {
    if (selectedSubCategories.length === 0) return overview.divisions || [];
    const set = new Set<string>();
    for (const sc of selectedSubCategories) {
      for (const div of overview.subCategoryDivisions?.[sc] || []) {
        set.add(div);
      }
    }
    return set.size > 0 ? Array.from(set).sort() : overview.divisions || [];
  }, [selectedSubCategories, overview.subCategoryDivisions, overview.divisions]);

  const regionKey = Array.isArray(region) ? region.join('\x1e') : region;
  const storeKey = Array.isArray(store) ? store.join('\x1e') : store;
  const catKey = selectedCategories.join('\x1e');
  const subKey = selectedSubCategories.join('\x1e');
  const divKey = selectedDivisions.join('\x1e');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category: selectedCategories,
      subCategory: selectedSubCategories,
      division: selectedDivisions,
      includeIgnored,
    });
    apiJson<ConcentrationResponse>(`/api/analytics/concentration${qs}`)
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
  }, [regionKey, storeKey, startDate, endDate, catKey, subKey, divKey, includeIgnored]);

  const tierProducts = useMemo(() => {
    if (!data || !selectedTier) return [];
    let slice = data.rankedProducts;
    if (selectedTier === '50') slice = data.rankedProducts.slice(0, data.productsFor50Pct);
    else if (selectedTier === '80') slice = data.rankedProducts.slice(0, data.productsFor80Pct);
    else if (selectedTier === '90') slice = data.rankedProducts.slice(0, data.productsFor90Pct);
    else if (selectedTier === 'tail') slice = data.rankedProducts.slice(data.productsFor90Pct);

    const q = tierSearch.trim().toLowerCase();
    if (!q) return slice;
    return slice.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q),
    );
  }, [data, selectedTier, tierSearch]);

  const comparisonCurveData = useMemo<
    Array<{
      rank: number;
      cumulativeRevenuePct?: number;
      cumulativeQuantityPct?: number;
      overallRevenuePct?: number;
    }>
  >(() => {
    if (!data) return [];
    const overall = data.overallComparison?.paretoCurve;
    if (!overall || overall.length === 0) return data.paretoCurve;
    const byRank = new Map<
      number,
      {
        rank: number;
        cumulativeRevenuePct?: number;
        cumulativeQuantityPct?: number;
        overallRevenuePct?: number;
      }
    >();
    for (const pt of data.paretoCurve) {
      byRank.set(pt.rank, {
        rank: pt.rank,
        cumulativeRevenuePct: pt.cumulativeRevenuePct,
        cumulativeQuantityPct: pt.cumulativeQuantityPct,
      });
    }
    for (const pt of overall) {
      const existing = byRank.get(pt.rank) || { rank: pt.rank };
      existing.overallRevenuePct = pt.cumulativeRevenuePct;
      byRank.set(pt.rank, existing);
    }
    return Array.from(byRank.values()).sort((a, b) => a.rank - b.rank);
  }, [data]);

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  const overall = data.overallComparison || null;
  const hasCatFocus = selectedCategories.length > 0 && Boolean(overall);
  const tailCount = Math.max(0, data.totalProducts - data.productsFor90Pct);

  const exportParams = {
    category: selectedCategories,
    subCategory: selectedSubCategories,
    division: selectedDivisions,
    includeIgnored,
  };

  const tierTitles: Record<ConcentrationTier, { title: string; subtitle: string }> = {
    '50': {
      title: `Products Making 50% of Sales (${formatNumber(data.productsFor50Pct)} products)`,
      subtitle: 'Your highest-earning core products that bring in the first half of sales in this view',
    },
    '80': {
      title: `Products Making 80% of Sales (${formatNumber(data.productsFor80Pct)} products)`,
      subtitle: 'Main products that bring in 80% of sales in this selection',
    },
    '90': {
      title: `Products Making 90% of Sales (${formatNumber(data.productsFor90Pct)} products)`,
      subtitle: 'Products that together bring in 90% of sales',
    },
    tail: {
      title: `Remaining Slow Products — Last 10% of Sales (${formatNumber(tailCount)} products)`,
      subtitle: 'Slow-moving products at the bottom that together make the remaining 10% of sales',
    },
  };

  const toggleTier = (tier: ConcentrationTier) => {
    setTierSearch('');
    setSelectedTier((prev) => (prev === tier ? null : tier));
  };

  const shareOfOverallRev =
    overall && overall.totalRevenue > 0 ? (data.totalRevenue / overall.totalRevenue) * 100 : 100;
  const shareOfOverallProds =
    overall && overall.totalProducts > 0 ? (data.totalProducts / overall.totalProducts) * 100 : 100;

  return (
    <div className="space-y-6">
      {/* Category / Sub-Category / Division Focus Selector */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-[#1C1C1A]">Analyze Scope:</span>
          <SearchableMultiSelect
            ariaLabel="Select categories for concentration analysis"
            values={selectedCategories}
            onChange={(vals) => {
              setSelectedCategories(vals);
              setSelectedSubCategories([]);
              setSelectedDivisions([]);
            }}
            options={categoryOptions}
            allLabel="All Categories (Overall)"
            itemNoun="categories"
            searchPlaceholder="Search category..."
            variant="compact"
            className="min-w-[195px] max-w-[270px]"
          />
          <SearchableMultiSelect
            ariaLabel="Select sub-categories"
            values={selectedSubCategories}
            onChange={(vals) => {
              setSelectedSubCategories(vals);
              setSelectedDivisions([]);
            }}
            options={availableSubCategories.map((sc) => ({ value: sc, label: sc }))}
            allLabel="All Sub-Categories"
            itemNoun="sub-categories"
            searchPlaceholder="Search sub-category..."
            variant="compact"
            className="min-w-[165px] max-w-[230px]"
          />
          <SearchableMultiSelect
            ariaLabel="Select divisions"
            values={selectedDivisions}
            onChange={setSelectedDivisions}
            options={availableDivisions.map((d) => ({ value: d, label: d }))}
            allLabel="All Divisions"
            itemNoun="divisions"
            searchPlaceholder="Search division..."
            variant="compact"
            className="min-w-[145px] max-w-[210px]"
          />
        </div>

        {selectedCategories.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSelectedCategories([]);
              setSelectedSubCategories([]);
              setSelectedDivisions([]);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg perf-badge-avg hover:opacity-90 cursor-pointer"
          >
            <X className="w-3 h-3" />
            Compare All Categories
          </button>
        )}
      </div>

      {/* Within Selected Category vs Overall Categories Side-by-Side Comparison */}
      {hasCatFocus && overall && (
        <div className="bg-white border border-[#16A34A]/40 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-[#16A34A]/25 perf-card-good flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1A]">
                Within Selected {selectedCategories.length === 1 ? 'Category' : 'Categories'} vs Overall Categories
              </h3>
              <p className="text-xs text-[#5E5C56]">
                Selected: <strong className="text-[#1C1C1A]">{selectedCategories.join(', ')}</strong> · represents{' '}
                <strong className="font-mono perf-text-good">{formatPct(shareOfOverallRev, 1)}</strong> of overall sales and{' '}
                <strong className="font-mono text-[#1C1C1A]">{formatPct(shareOfOverallProds, 1)}</strong> of overall products
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#EFECE5]">
            {/* Left: Within Selected Category */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider perf-text-good">
                  Within Selected ({selectedCategories.length})
                </span>
                <span className="text-xs font-mono text-[#5E5C56]">
                  {formatCurrency(data.totalRevenue, currencySymbol)} · {formatNumber(data.totalProducts)} products
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="perf-card-good rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 50%</div>
                  <div className="text-base font-mono font-bold perf-text-good">{data.productsFor50Pct}</div>
                </div>
                <div className="perf-card-good rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 80%</div>
                  <div className="text-base font-mono font-bold perf-text-good">{data.productsFor80Pct}</div>
                </div>
                <div className="perf-card-avg rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 90%</div>
                  <div className="text-base font-mono font-bold perf-text-avg">{data.productsFor90Pct}</div>
                </div>
                <div className="bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Spread</div>
                  <div className="text-[11px] font-bold text-[#1C1C1A] mt-0.5 leading-tight">{data.hhiLabel.replace(' Concentration', '')}</div>
                </div>
              </div>
            </div>

            {/* Right: Overall Categories */}
            <div className="p-4 space-y-2.5 bg-[#FAF9F5]/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#5E5C56]">
                  Overall (All Active Categories)
                </span>
                <span className="text-xs font-mono text-[#5E5C56]">
                  {formatCurrency(overall.totalRevenue, currencySymbol)} · {formatNumber(overall.totalProducts)} products
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-white border border-[#DDD9CE] rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 50%</div>
                  <div className="text-base font-mono font-bold text-[#1C1C1A]">{overall.productsFor50Pct}</div>
                </div>
                <div className="bg-white border border-[#DDD9CE] rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 80%</div>
                  <div className="text-base font-mono font-bold text-[#1C1C1A]">{overall.productsFor80Pct}</div>
                </div>
                <div className="bg-white border border-[#DDD9CE] rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Top 90%</div>
                  <div className="text-base font-mono font-bold text-[#1C1C1A]">{overall.productsFor90Pct}</div>
                </div>
                <div className="bg-white border border-[#DDD9CE] rounded-lg p-2">
                  <div className="text-[10px] text-[#5E5C56] font-medium">Spread</div>
                  <div className="text-[11px] font-bold text-[#1C1C1A] mt-0.5 leading-tight">{overall.hhiLabel.replace(' Concentration', '')}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KPI Dependency Summary (Click any card to see the complete product list) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => toggleTier('50')}
          className={`text-left border rounded-xl p-4 card-interactive cursor-pointer perf-card-good ${
            selectedTier === '50' ? 'ring-2 ring-[#16A34A]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Core Heroes · 50%</div>
            <ChevronRight className="w-3.5 h-3.5 perf-text-good" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
            {formatNumber(data.productsFor50Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            out of {formatNumber(data.totalProducts)} products (
            {formatPct(data.totalProducts > 0 ? (data.productsFor50Pct / data.totalProducts) * 100 : 0, 1)})
          </div>
          <div className="text-[11px] font-semibold perf-text-good mt-2">
            Click to view top winners
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('80')}
          className={`text-left border rounded-xl p-4 card-interactive cursor-pointer perf-card-good ${
            selectedTier === '80' ? 'ring-2 ring-[#16A34A]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider perf-text-good">Main Drivers · 80%</div>
            <ChevronRight className="w-3.5 h-3.5 perf-text-good" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
            {formatNumber(data.productsFor80Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            {formatPct(data.totalProducts > 0 ? (data.productsFor80Pct / data.totalProducts) * 100 : 0, 1)} of products bring 80% of sales
          </div>
          <div className="text-[11px] font-semibold perf-text-good mt-2">
            Click to view full list
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('90')}
          className={`text-left border rounded-xl p-4 card-interactive cursor-pointer perf-card-avg ${
            selectedTier === '90' ? 'ring-2 ring-[#EAB308]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider perf-text-avg">Average Mid · 90%</div>
            <ChevronRight className="w-3.5 h-3.5 perf-text-avg" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-bold perf-text-avg mt-1">
            {formatNumber(data.productsFor90Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            Covers 90% of total sales in this scope
          </div>
          <div className="text-[11px] font-semibold perf-text-avg mt-2">
            Click to view full list
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('tail')}
          className={`text-left border rounded-xl p-4 card-interactive cursor-pointer perf-card-bad ${
            selectedTier === 'tail' ? 'ring-2 ring-[#DC2626]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider perf-text-bad">Slow Tail · Last 10%</div>
            <ChevronRight className="w-3.5 h-3.5 perf-text-bad" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-bold perf-text-bad mt-1">
            {formatNumber(tailCount)}
          </div>
          <div className="text-xs perf-text-bad font-medium mt-0.5">
            Spread: {data.hhiLabel}
          </div>
          <div className="text-[11px] font-semibold perf-text-bad mt-2">
            Needs review — click for list
          </div>
        </button>
      </div>

      {/* Expandable Complete List for Clicked Section */}
      {selectedTier && (
        <div className="bg-white border border-[#1C1C1A] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                {tierTitles[selectedTier].title}
              </h3>
              <p className="text-xs text-[#5E5C56]">{tierTitles[selectedTier].subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tierSearch}
                  onChange={(e) => setTierSearch(e.target.value)}
                  placeholder="Filter list..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>
              <ExportXlsxButton
                list="concentration-tier"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download List (.xlsx)"
                extraParams={{ tier: selectedTier, ...exportParams }}
              />
              <button
                type="button"
                onClick={() => setSelectedTier(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </div>

          <div className="max-h-[460px] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                <tr>
                  <th className="py-2.5 px-4 w-12">Rank</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Category / Sub-Category</th>
                  <th className="py-2.5 px-3 text-right">No of Bills</th>
                  <th className="py-2.5 px-3 text-right">Quantity</th>
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                  <th className="py-2.5 px-4 text-right">Running Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {tierProducts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-[#5E5C56]">
                      No products match your filter in this group.
                    </td>
                  </tr>
                ) : (
                  tierProducts.map((p) => (
                    <tr key={p.productId} className="hover:bg-[#FAF9F5]">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-[#5E5C56]">
                        #{p.rank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#1C1C1A]">{p.name}</div>
                        <div className="text-xs font-mono text-[#5E5C56]">
                          {p.productId} · {p.brand}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#5E5C56]">
                        {p.category} / {p.subCategory}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        {formatNumber(p.orders)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        {formatQuantity(p.quantity, p.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#1C1C1A]">
                        {formatCurrency(p.revenue, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        {formatPct(p.revenueSharePct, 2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                        {formatPct(p.cumulativeRevenuePct, 1)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Top 10 / 20 / 30 / 50 / 100 Dependency Strip */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Sales Share of Your Top Products
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              {hasCatFocus
                ? `Selected category share compared against overall top product buckets`
                : 'How much of your total sales come from the top 10, 20, 30, 50, and 100 products'}
            </p>
          </div>
          <ExportXlsxButton
            list="concentration-buckets"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label="Download List"
            extraParams={exportParams}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {data.topBuckets.map((b, idx) => {
            const parsedCount = Number(b.label.match(/\d+/)?.[0]) || b.count || 10;
            const tier = idx <= 1 ? 'good' : idx <= 3 ? 'avg' : 'good';
            const tc = PERF_CLASSES[tier];
            const overallBucket = overall?.topBuckets[idx];
            return (
              <button
                key={b.label}
                type="button"
                onClick={() => onOpenTopOfStore?.(parsedCount)}
                className={`text-left p-3.5 rounded-xl border card-interactive cursor-pointer group ${tc.card}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="text-xs font-bold text-[#1C1C1A]">{b.label}</div>
                  <ChevronRight className={`w-3.5 h-3.5 ${tc.text}`} />
                </div>
                <div className={`text-xl font-mono tabular-nums font-bold mt-1 ${tc.text}`}>
                  {formatPct(b.revenueSharePct, 1)}
                </div>
                {hasCatFocus && overallBucket && (
                  <div className="text-[11px] font-mono text-[#5E5C56]">
                    vs {formatPct(overallBucket.revenueSharePct, 1)} overall
                  </div>
                )}
                <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden my-2">
                  <div
                    className={`h-full rounded-full ${tc.bar}`}
                    style={{ width: `${Math.min(100, b.revenueSharePct)}%` }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                  {formatCurrency(b.revenue, currencySymbol)}
                </div>
                <div className={`text-[11px] font-semibold mt-2 ${tc.text}`}>
                  Open Top {parsedCount} →
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Curve + Category Concentration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#DDD9CE] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                How Sales Build Up Across Top Products
              </h3>
              <span className="text-xs text-[#5E5C56]">
                {hasCatFocus
                  ? 'Solid green: selected category · Dashed amber: overall categories · 80% line marked'
                  : '80% sales line marked'}
              </span>
            </div>
            <ExportXlsxButton
              list="concentration-pareto"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={exportParams}
            />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              {hasCatFocus ? (
                <ComposedChart data={comparisonCurveData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                  <XAxis
                    dataKey="rank"
                    tick={{ fontSize: 11, fill: '#5E5C56' }}
                    stroke="#DDD9CE"
                    label={{
                      value: 'Top Products Count',
                      position: 'insideBottom',
                      offset: -2,
                      fontSize: 11,
                      fill: '#5E5C56',
                    }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#5E5C56' }}
                    stroke="#DDD9CE"
                    width={46}
                  />
                  <ReferenceLine y={80} stroke="#DC2626" strokeDasharray="4 4" strokeWidth={1.5} />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatPct(Number(value), 2),
                      String(name) === 'cumulativeRevenuePct'
                        ? 'Selected Category %'
                        : 'Overall Categories %',
                    ]}
                    labelFormatter={(rank) => `Top ${rank} Products`}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DDD9CE',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativeRevenuePct"
                    stroke="#16A34A"
                    fill="#16A34A"
                    fillOpacity={0.16}
                    strokeWidth={2.5}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="overallRevenuePct"
                    stroke="#EAB308"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls
                  />
                </ComposedChart>
              ) : (
                <AreaChart data={data.paretoCurve} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                  <XAxis
                    dataKey="rank"
                    tick={{ fontSize: 11, fill: '#5E5C56' }}
                    stroke="#DDD9CE"
                    label={{
                      value: 'Top Products Count',
                      position: 'insideBottom',
                      offset: -2,
                      fontSize: 11,
                      fill: '#5E5C56',
                    }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#5E5C56' }}
                    stroke="#DDD9CE"
                    width={46}
                  />
                  <ReferenceLine y={80} stroke="#EAB308" strokeDasharray="4 4" strokeWidth={2} />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatPct(Number(value), 2),
                      String(name) === 'cumulativeRevenuePct' ? 'Total Sales %' : 'Total Qty %',
                    ]}
                    labelFormatter={(rank) => `Top ${rank} Products`}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DDD9CE',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativeRevenuePct"
                    stroke="#16A34A"
                    fill="#16A34A"
                    fillOpacity={0.16}
                    strokeWidth={2.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativeQuantityPct"
                    stroke="#EAB308"
                    fill="none"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Top Seller Share Within Each Category
              </h3>
              <p className="text-[11px] text-[#5E5C56]">Click any category to focus &amp; compare vs overall</p>
            </div>
            <ExportXlsxButton
              list="concentration-categories"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={exportParams}
            />
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FAF9F5]">
                <tr className="border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-3 text-right">Products</th>
                  <th className="py-2.5 px-3 text-right">Top 5 %</th>
                  <th className="py-2.5 px-4 text-right">Top 10 %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {data.categoryConcentration.map((cat) => {
                  const riskTier = classifyShare(cat.top10SharePct, 100, 0.78, 0.55);
                  const spreadTier = riskTier === 'good' ? 'bad' : riskTier === 'bad' ? 'good' : 'avg';
                  const tc = PERF_CLASSES[spreadTier];
                  const isFocused = selectedCategories.includes(cat.category);
                  return (
                    <tr
                      key={cat.category}
                      onClick={() => {
                        setSelectedSubCategories([]);
                        setSelectedDivisions([]);
                        setSelectedCategories((prev) =>
                          prev.includes(cat.category)
                            ? prev.filter((c) => c !== cat.category)
                            : [...prev, cat.category],
                        );
                      }}
                      className={`${tc.row} cursor-pointer ${isFocused ? 'ring-1 ring-inset ring-[#16A34A]' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1C1C1A] flex items-center gap-1.5">
                          <span>{cat.category}</span>
                          {isFocused && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#16A34A] text-white">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#5E5C56]">
                          {formatCurrencyExact(cat.revenue, currencySymbol)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        {formatNumber(cat.totalProducts)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                        {formatPct(cat.top5SharePct, 1)}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${tc.text}`}>
                        {formatPct(cat.top10SharePct, 1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
