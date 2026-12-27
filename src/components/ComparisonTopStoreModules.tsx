import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Plus, Search, X } from 'lucide-react';
import type {
  ProductComparisonResponse,
  ProductListItem,
  TopOfStoreResponse,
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
import { isDefaultIgnoredCategory, toMultiList } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyAgainstAvg,
  classifyDiscount,
  classifyPercentile,
  classifyVoid,
} from '../lib/performance.ts';

interface ComparisonModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  defaultCategory?: string;
  defaultSubCategory?: string;
}

export function ProductComparisonModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: ComparisonModuleProps) {
  const [mode, setMode] = useState<'products' | 'locations'>('products');
  const [locationDimension, setLocationDimension] = useState<'region' | 'store'>('region');
  const [locationRegions, setLocationRegions] = useState<string[]>(() => toMultiList(region));
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [divisions, setDivisions] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<ProductListItem[]>([]);
  const [selectedNames, setSelectedNames] = useState<
    Record<string, { name: string; unit: string; category: string; subCategory: string; division: string }>
  >({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [data, setData] = useState<ProductComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const lastAutoSubKeyRef = useRef<string>('');

  const regionKey = Array.isArray(region) ? region.join('\x1e') : region;
  const storeKey = Array.isArray(store) ? store.join('\x1e') : store;
  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');
  const locRegKey = locationRegions.join('\x1e');

  useEffect(() => {
    setLocationRegions(toMultiList(region));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey]);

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

  useEffect(() => {
    let cancelled = false;
    const hasNarrowFilter = subCategories.length > 0 || divisions.length > 0;
    const timer = window.setTimeout(() => {
      const qs = buildScopeQuery(region, store, {
        startDate,
        endDate,
        category: categories,
        subCategory: subCategories,
        division: divisions,
        includeIgnored,
        search: pickerSearch,
        limit: hasNarrowFilter ? 1000 : 120,
        sortBy: 'revenue',
      });
      apiJson<{ items: ProductListItem[] }>(`/api/products${qs}`).then((res) => {
        if (cancelled) return;
        setCatalog(res.items);
        setSelectedNames((prev) => {
          const next = { ...prev };
          for (const item of res.items) {
            next[item.productId] = {
              name: item.name,
              unit: item.unit,
              category: item.category,
              subCategory: item.subCategory,
              division: item.division || 'General',
            };
          }
          return next;
        });
        if (!pickerSearch.trim()) {
          if (subCategories.length > 0) {
            const subScopeKey = `${catKey}||${subKey}||${divKey}||${regionKey}||${storeKey}||${startDate}||${endDate}||${includeIgnored}`;
            if (mode === 'products' && lastAutoSubKeyRef.current !== subScopeKey && res.items.length > 0) {
              lastAutoSubKeyRef.current = subScopeKey;
              setSelectedIds(res.items.map((p) => p.productId));
            }
          } else {
            lastAutoSubKeyRef.current = '';
            setSelectedIds((prev) => (prev.length > 0 ? prev : res.items.slice(0, 4).map((p) => p.productId)));
          }
        }
      });
    }, pickerSearch ? 180 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey, storeKey, startDate, endDate, catKey, subKey, divKey, includeIgnored, pickerSearch, mode]);

  const effectiveRegion = mode === 'locations' ? (locationRegions.length > 0 ? locationRegions : 'ALL') : region;
  const globalRegKey = toMultiList(region).sort().join('\x1e');
  const locSortedKey = [...locationRegions].sort().join('\x1e');
  const effectiveStore =
    mode === 'locations' && locSortedKey !== globalRegKey ? 'ALL' : store;
  const effectiveDimension =
    mode === 'locations' && locationRegions.length > 0 ? 'store' : locationDimension;

  const selectedIdsKey = selectedIds.join('\x1e');

  useEffect(() => {
    if (selectedIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    const payload = {
      mode,
      locationDimension: effectiveDimension,
      region: effectiveRegion,
      store: effectiveStore,
      startDate,
      endDate,
      // Keep cross-category manual selections intact in products mode
      category: mode === 'locations' ? categories : undefined,
      subCategory: mode === 'locations' ? subCategories : undefined,
      division: mode === 'locations' ? divisions : undefined,
      includeIgnored,
      productIds: mode === 'locations' ? selectedIds.slice(0, 1) : selectedIds,
    };
    apiJson<ProductComparisonResponse>('/api/analytics/comparison', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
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
  }, [effectiveRegion, effectiveStore, locRegKey, startDate, endDate, mode, effectiveDimension, includeIgnored, selectedIdsKey]);

  const toggleProduct = (productId: string) => {
    if (mode === 'locations') {
      setSelectedIds([productId]);
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(productId)) {
        return prev.length > 1 ? prev.filter((id) => id !== productId) : prev;
      }
      return [...prev, productId];
    });
  };

  const selectedScopeSummary = useMemo(() => {
    const chosen = selectedIds
      .map((id) => selectedNames[id])
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const cats = new Set(chosen.map((c) => c.category));
    const subs = new Set(chosen.map((c) => `${c.category} / ${c.subCategory}`));
    if (cats.size > 1) {
      return {
        crossCategory: true,
        label: `Comparing across ${cats.size} different categories`,
      };
    }
    if (subs.size === 1 && chosen.length > 0) {
      return {
        crossCategory: false,
        label: `Comparing within ${Array.from(subs)[0]}`,
      };
    }
    return {
      crossCategory: false,
      label: cats.size === 1 ? `Comparing within ${Array.from(cats)[0]}` : '',
    };
  }, [selectedIds, selectedNames]);

  const filteredCatalog = catalog;

  const allCatalogSelected = useMemo(
    () =>
      filteredCatalog.length > 0 &&
      filteredCatalog.every((p) => selectedIds.includes(p.productId)),
    [filteredCatalog, selectedIds],
  );

  const exportComparisonExtraParams = useMemo(() => {
    const useScopeAll =
      subCategories.length > 0 &&
      !pickerSearch.trim() &&
      selectedIds.length > 120 &&
      allCatalogSelected;
    if (useScopeAll) {
      return {
        category: categories,
        subCategory: subCategories,
        division: divisions,
        includeIgnored,
        selectAll: true,
      };
    }
    return {
      productIds: selectedIds.slice(0, 200).join(','),
      includeIgnored,
    };
  }, [subCategories, pickerSearch, selectedIds, allCatalogSelected, categories, divisions, includeIgnored]);

  return (
    <div className="space-y-6">
      {/* Mode Switcher & Filters */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
            <button
              type="button"
              onClick={() => setMode('products')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'products' ? 'bg-[#16A34A] text-white shadow-sm' : 'text-[#5E5C56]'
              }`}
            >
              Compare Products Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setMode('locations')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'locations' ? 'bg-[#16A34A] text-white shadow-sm' : 'text-[#5E5C56]'
              }`}
            >
              Compare One Product Across Locations
            </button>
          </div>

          {mode === 'locations' && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#5E5C56]">Region</span>
                <SearchableMultiSelect
                  ariaLabel="Filter regions for store comparison"
                  values={locationRegions}
                  onChange={(nextRegs) => {
                    setLocationRegions(nextRegs);
                    if (nextRegs.length > 0) {
                      setLocationDimension('store');
                    }
                  }}
                  options={overview.regions.map((r) => ({ value: r, label: r }))}
                  allLabel="All Regions"
                  itemNoun="regions"
                  searchPlaceholder="Search region..."
                  variant="compact"
                  className="min-w-[165px]"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setLocationRegions([]);
                    setLocationDimension('region');
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveDimension === 'region'
                      ? 'bg-[#1C1C1A] text-white'
                      : 'text-[#5E5C56]'
                  }`}
                >
                  Across Regions
                </button>
                <button
                  type="button"
                  onClick={() => setLocationDimension('store')}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveDimension === 'store'
                      ? 'bg-[#1C1C1A] text-white'
                      : 'text-[#5E5C56]'
                  }`}
                >
                  Across Stores
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Category → Sub-Category → Division Filters (Narrow picker or mix across categories) */}
        <div className="pt-3 border-t border-[#EFECE5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-[#5E5C56]">Filter Picker:</span>
            <SearchableMultiSelect
              ariaLabel="Filter picker by categories"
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
              className="min-w-[165px] max-w-[235px]"
            />
            <SearchableMultiSelect
              ariaLabel="Filter picker by sub-categories"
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
              className="min-w-[165px] max-w-[235px]"
            />
            <SearchableMultiSelect
              ariaLabel="Filter picker by divisions"
              values={divisions}
              onChange={setDivisions}
              options={availableDivisions.map((d) => ({ value: d, label: d }))}
              allLabel="All Divisions"
              itemNoun="divisions"
              searchPlaceholder="Search division..."
              variant="compact"
              className="min-w-[145px] max-w-[215px]"
            />
          </div>
          <span className="text-[11px] text-[#5E5C56]">
            Selecting a sub-category automatically compares all of its products — or add any products across categories.
          </span>
        </div>

        {/* Selected Product Controls */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5E5C56]">
              {mode === 'products'
                ? `Selected (${selectedIds.length}):`
                : 'Chosen product:'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {mode === 'products' && filteredCatalog.length > 0 && !allCatalogSelected && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => {
                      const set = new Set(prev);
                      for (const p of filteredCatalog) set.add(p.productId);
                      return Array.from(set);
                    })
                  }
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-[#F0FDF4] border border-[#86EFAC] text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                >
                  Select all shown ({filteredCatalog.length})
                </button>
              )}
              {mode === 'products' && selectedIds.length > 4 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      (filteredCatalog.length > 0 ? filteredCatalog : catalog)
                        .slice(0, 4)
                        .map((p) => p.productId),
                    )
                  }
                  className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-[#FAF9F5] border border-[#C6C1B5] text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
                >
                  Keep top 4
                </button>
              )}
              {mode === 'products' && selectedScopeSummary.label && (
                <span
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                    selectedScopeSummary.crossCategory ? 'perf-badge-avg' : 'perf-badge-good'
                  }`}
                >
                  {selectedScopeSummary.label}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-h-32 overflow-y-auto pr-1">
            {(mode === 'locations' ? selectedIds.slice(0, 1) : selectedIds).map((id) => {
              const p = catalog.find((c) => c.productId === id) || selectedNames[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleProduct(id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg bg-[#EFECE5] border border-[#C6C1B5] text-[#1C1C1A] hover:bg-[#E4E0D5] cursor-pointer"
                >
                  <span>{p?.name || id}</span>
                  {p?.category && (
                    <span className="text-[10px] text-[#5E5C56]">({p.category})</span>
                  )}
                  {mode === 'products' && selectedIds.length > 1 && <X className="w-3 h-3" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Add Picker */}
        <div className="pt-2 border-t border-[#EFECE5]">
          <div className="relative max-w-md mb-2.5">
            <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Search products inside selected filters to add..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
            {filteredCatalog.length === 0 ? (
              <span className="text-xs text-[#5E5C56]">No products match your current category/division filter.</span>
            ) : (
              filteredCatalog.map((p) => {
                const isSelected = selectedIds.includes(p.productId);
                return (
                  <button
                    key={p.productId}
                    type="button"
                    onClick={() => toggleProduct(p.productId)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1C1C1A] text-white border-[#1C1C1A]'
                        : 'bg-white text-[#5E5C56] border-[#DDD9CE] hover:border-[#1C1C1A] hover:text-[#1C1C1A]'
                    }`}
                    title={`${p.category} / ${p.subCategory} / ${p.division || 'General'}`}
                  >
                    {!isSelected && <Plus className="w-3 h-3" />}
                    <span>{p.name}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Mixed Unit Warning */}
      {data?.unitWarning && mode === 'products' && (
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-sm text-[#92400E] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <span className="font-semibold">Different Units Notice: </span>
            {data.unitWarning}
          </div>
        </div>
      )}

      {/* Comparison Results */}
      {loading || !data ? (
        <div className="h-80 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
      ) : mode === 'products' ? (
        <>
          {(() => {
            const chartCount = data.products.length;
            const avgRev =
              data.products.reduce((s, p) => s + p.revenue, 0) / Math.max(1, chartCount);
            const needsScroll = chartCount > 10;
            const angleLabels = chartCount > 5;
            return (
              <>
                <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <h3 className="text-sm font-semibold text-[#1C1C1A]">
                      Sales Comparison Across Selected Products ({chartCount})
                    </h3>
                    <ExportXlsxButton
                      list="comparison-products"
                      region={region}
                      store={store}
                      startDate={startDate}
                      endDate={endDate}
                      label="Download Graph"
                      extraParams={exportComparisonExtraParams}
                    />
                  </div>
                  <div className="overflow-x-auto pb-2">
                    <div
                      style={{
                        height: angleLabels ? 310 : 256,
                        minWidth: needsScroll ? `${chartCount * 58}px` : '100%',
                      }}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.products}
                          margin={{ top: 8, right: 16, left: 0, bottom: angleLabels ? 34 : 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 11, fill: '#1C1C1A' }}
                            stroke="#DDD9CE"
                            interval={0}
                            angle={angleLabels ? -32 : 0}
                            textAnchor={angleLabels ? 'end' : 'middle'}
                            height={angleLabels ? 74 : 32}
                            tickFormatter={(v: string) =>
                              angleLabels && v.length > 16 ? `${v.slice(0, 15)}…` : v
                            }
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
                          <Bar
                            dataKey="revenue"
                            radius={[6, 6, 0, 0]}
                            barSize={chartCount > 12 ? 28 : 38}
                          >
                            {data.products.map((entry) => {
                              const tier = classifyAgainstAvg(entry.revenue, avgRev);
                              return <Cell key={entry.productId} fill={PERF_HEX[tier].solid} />;
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#1C1C1A]">
                      Side-by-Side Comparison Table ({chartCount})
                    </h3>
                    <ExportXlsxButton
                      list="comparison-products"
                      region={region}
                      store={store}
                      startDate={startDate}
                      endDate={endDate}
                      label="Download List"
                      extraParams={exportComparisonExtraParams}
                    />
                  </div>
                  <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                          <th className="py-2.5 px-4">Product</th>
                          <th className="py-2.5 px-3">Unit / Size</th>
                          <th className="py-2.5 px-3 text-right">Value</th>
                          <th className="py-2.5 px-3 text-right">Quantity</th>
                          <th className="py-2.5 px-3 text-right">Avg Price / Unit</th>
                          <th className="py-2.5 px-3 text-right">% of Bills</th>
                          <th className="py-2.5 px-3 text-right">Discount %</th>
                          <th className="py-2.5 px-3 text-right">Void %</th>
                          <th className="py-2.5 px-4 text-right">Sales / Store</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5]">
                        {data.products.map((p) => {
                          const revTier = classifyAgainstAvg(p.revenue, avgRev);
                          const discTier = classifyDiscount(p.discountRatePct);
                          const voidTier = classifyVoid(p.voidRatePct);
                          return (
                      <tr key={p.productId} className={PERF_CLASSES[revTier].row}>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${PERF_CLASSES[revTier].dot}`} />
                            <span className="font-semibold text-[#1C1C1A]">{p.name}</span>
                          </div>
                          <div className="text-xs text-[#5E5C56] pl-3.5">
                            {p.category} / {p.subCategory}
                            {p.division ? ` / ${p.division}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-[#5E5C56]">
                          {p.unit} · {p.size}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${PERF_CLASSES[revTier].text}`}>
                          {formatCurrency(p.revenue, currencySymbol)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatQuantity(p.quantity, p.unit)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div>{formatCurrencyExact(p.avgPricePerUnit, currencySymbol)}</div>
                          <div className="text-[11px] text-[#5E5C56]">
                            {formatPct(p.mrpRealizationPct, 0)} of MRP
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div>{formatPct(p.orderReachPct, 1)}</div>
                          <div className="text-[11px] text-[#5E5C56]">
                            {formatNumber(p.orders)} bills
                          </div>
                        </td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[discTier].text}`}>
                          {formatPct(p.discountRatePct, 2)}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[voidTier].text}`}>
                          {formatPct(p.voidRatePct, 2)}
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[revTier].text}`}>
                          {formatCurrency(p.revenuePerStore, currencySymbol)}
                        </td>
                        </tr>
                      );
                    })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            );
          })()}
        </>
      ) : (
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                {data.products[0]?.name || 'Selected Product'} — Performance Across{' '}
                {effectiveDimension === 'region'
                  ? 'All Regions'
                  : locationRegions.length === 0
                    ? `All Stores (${(data.locationBreakdown || []).length})`
                    : `${locationRegions.join(', ')} Stores (${(data.locationBreakdown || []).length})`}
              </h3>
              <p className="text-xs text-[#5E5C56]">
                Unit: {data.products[0]?.unit || '—'} · Avg MRP:{' '}
                {formatCurrencyExact(data.products[0]?.avgMrp || 0, currencySymbol)}
              </p>
            </div>
            <ExportXlsxButton
              list="comparison-locations"
              region={effectiveRegion}
              store={effectiveStore}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
              extraParams={{
                locationDimension: effectiveDimension,
                productIds: selectedIds.slice(0, 1).join(','),
                includeIgnored,
              }}
            />
          </div>
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                <tr>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-3 text-right">Value</th>
                  <th className="py-2.5 px-3 text-right">Quantity</th>
                  <th className="py-2.5 px-3 text-right">No of Bills</th>
                  <th className="py-2.5 px-3 text-right">% of Bills</th>
                  <th className="py-2.5 px-3 text-right">Avg Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Discount %</th>
                  <th className="py-2.5 px-4 text-right">Void %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {(data.locationBreakdown || []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-[#5E5C56]">
                      No sales recorded for this product in the chosen region.
                    </td>
                  </tr>
                ) : (
                  (data.locationBreakdown || []).map((loc, idx, arr) => {
                    const tier = classifyPercentile(idx, arr.length);
                    const tc = PERF_CLASSES[tier];
                    const discTier = classifyDiscount(loc.discountRatePct);
                    const voidTier = classifyVoid(loc.voidRatePct);
                    return (
                      <tr key={`${loc.location}-${loc.subLabel}`} className={tc.row}>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${tc.dot}`} />
                            <span className="font-semibold text-[#1C1C1A]">{loc.location}</span>
                          </div>
                          <div className="text-xs text-[#5E5C56] pl-3.5">{loc.subLabel}</div>
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${tc.text}`}>
                          {formatCurrency(loc.revenue, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatQuantity(loc.quantity, data.products[0]?.unit)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatNumber(loc.orders)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatPct(loc.orderReachPct, 1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyExact(loc.avgPricePerUnit, currencySymbol)}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[discTier].text}`}>
                          {formatPct(loc.discountRatePct, 2)}
                        </td>
                        <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[voidTier].text}`}>
                          {formatPct(loc.voidRatePct, 2)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface TopOfStoreModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  defaultTopN: number;
  defaultBottomN: number;
  initialTopN?: { count: number; nonce: number } | null;
  currencySymbol: string;
  includeIgnored?: boolean;
  defaultCategory?: string;
  defaultSubCategory?: string;
  onScopeChange: (nextRegions: string[], nextStores: string[]) => void;
  onSelectProduct: (productId: string) => void;
}

export function TopOfStoreModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  defaultTopN,
  defaultBottomN,
  initialTopN,
  currencySymbol,
  includeIgnored = false,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
  onScopeChange,
  onSelectProduct,
}: TopOfStoreModuleProps) {
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [divisions, setDivisions] = useState<string[]>([]);

  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);

  const [topN, setTopN] = useState(() =>
    initialTopN ? Math.min(100, Math.max(10, initialTopN.count)) : defaultTopN,
  );
  const [bottomN, setBottomN] = useState(defaultBottomN);
  const [metric, setMetric] = useState<'revenue' | 'quantity' | 'orders'>('revenue');
  const [data, setData] = useState<TopOfStoreResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (initialTopN) {
      setTopN(Math.min(100, Math.max(10, initialTopN.count)));
    }
  }, [initialTopN]);

  const regionList = useMemo(() => toMultiList(region), [region]);
  const storeList = useMemo(() => toMultiList(store), [store]);

  const visibleStores = useMemo(
    () =>
      regionList.length === 0
        ? overview.stores
        : overview.stores.filter((s) => regionList.includes(s.region)),
    [overview.stores, regionList],
  );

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

  const topNOptions = useMemo(
    () => [
      { value: '10', label: 'Top 10' },
      { value: '20', label: 'Top 20' },
      { value: '25', label: 'Top 25' },
      { value: '30', label: 'Top 30' },
      { value: '50', label: 'Top 50' },
      { value: '75', label: 'Top 75' },
      { value: '100', label: 'Top 100' },
    ],
    [],
  );

  const bottomNOptions = useMemo(
    () => [
      { value: '10', label: 'Bottom 10' },
      { value: '15', label: 'Bottom 15' },
      { value: '20', label: 'Bottom 20' },
    ],
    [],
  );

  const regionKey = regionList.join('\x1e');
  const storeKey = storeList.join('\x1e');
  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category: categories,
      subCategory: subCategories,
      division: divisions,
      includeIgnored,
      topN,
      bottomN,
      metric,
    });
    apiJson<TopOfStoreResponse>(`/api/analytics/top-of-store${qs}`)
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
  }, [regionKey, storeKey, startDate, endDate, catKey, subKey, divKey, includeIgnored, topN, bottomN, metric]);

  const exportParams = {
    category: categories,
    subCategory: subCategories,
    division: divisions,
    includeIgnored,
    topN,
    bottomN,
    metric,
  };

  return (
    <div className="space-y-6">
      {/* Store / Region / Category / Sub-Category / Division Controls */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 flex flex-wrap items-end gap-3.5">
        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Region</label>
          <SearchableMultiSelect
            ariaLabel="Regions"
            values={regionList}
            onChange={(vals) => onScopeChange(vals, [])}
            options={overview.regions.map((r) => ({ value: r, label: r }))}
            allLabel="All Regions"
            itemNoun="regions"
            searchPlaceholder="Search region..."
            variant="compact"
            className="min-w-[155px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Store</label>
          <SearchableMultiSelect
            ariaLabel="Stores"
            values={storeList}
            onChange={(vals) => onScopeChange(regionList, vals)}
            options={visibleStores.map((st) => ({
              value: st.storeKey,
              label: st.storeName,
              hint: st.storeCode,
            }))}
            allLabel={`All Stores (${visibleStores.length})`}
            itemNoun="stores"
            searchPlaceholder="Search store..."
            variant="compact"
            className="min-w-[190px] max-w-[260px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Category</label>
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
            className="min-w-[155px] max-w-[220px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Sub-Category</label>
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
            className="min-w-[160px] max-w-[220px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Division</label>
          <SearchableMultiSelect
            ariaLabel="Divisions"
            values={divisions}
            onChange={setDivisions}
            options={availableDivisions.map((d) => ({ value: d, label: d }))}
            allLabel="All Divisions"
            itemNoun="divisions"
            searchPlaceholder="Search division..."
            variant="compact"
            className="min-w-[140px] max-w-[200px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Top Count</label>
          <SearchableSelect
            ariaLabel="Top Products"
            value={String(topN)}
            onChange={(val) => setTopN(Number(val))}
            options={topNOptions}
            variant="compact"
            className="w-[105px] font-mono"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Bottom Count</label>
          <SearchableSelect
            ariaLabel="Bottom Products"
            value={String(bottomN)}
            onChange={(val) => setBottomN(Number(val))}
            options={bottomNOptions}
            variant="compact"
            className="w-[115px] font-mono"
          />
        </div>

        <div className="ml-auto flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
          {(
            [
              { id: 'revenue', label: 'Value' },
              { id: 'quantity', label: 'Quantity' },
              { id: 'orders', label: 'No of Bills' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMetric(m.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                metric === m.id ? 'bg-[#16A34A] text-white shadow-sm' : 'text-[#5E5C56]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {loading || !data ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
          <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Top Performers */}
          <div className="xl:col-span-7 bg-white border perf-border-good rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b perf-border-good perf-card-good flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold perf-text-good">
                  Top {data.topProducts.length} Products · Doing Great — {data.scopeLabel}
                </h3>
                <p className="text-xs text-[#5E5C56]">
                  Best selling products out of {formatNumber(data.totalProductsInScope)} active products
                </p>
              </div>
              <ExportXlsxButton
                list="top-of-store-top"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label={`Download Top ${data.topProducts.length}`}
                extraParams={exportParams}
              />
            </div>
            <div className="max-h-[600px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                  <tr>
                    <th className="py-2.5 px-4 w-10">#</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-right">Value</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">No of Bills</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {data.topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#5E5C56]">
                        No products found for these filters.
                      </td>
                    </tr>
                  ) : (
                    data.topProducts.map((p, i) => (
                      <tr
                        key={p.productId}
                        onClick={() => onSelectProduct(p.productId)}
                        className="perf-row-good cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs font-bold perf-text-good">{i + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#1C1C1A]">{p.name}</div>
                          <div className="text-xs text-[#5E5C56]">
                            {p.category} · {p.subCategory}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold perf-text-good">
                          {formatCurrency(p.totalRevenue, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                          {formatQuantity(p.totalQuantity, p.unit)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                          {formatNumber(p.orderCount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Performers */}
          <div className="xl:col-span-5 bg-white border perf-border-bad rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b perf-border-bad perf-card-bad flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold perf-text-bad">
                  Bottom {data.bottomProducts.length} Products · Needs Attention
                </h3>
                <p className="text-xs text-[#5E5C56]">
                  Slowest-selling products in this store or region
                </p>
              </div>
              <ExportXlsxButton
                list="top-of-store-bottom"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label={`Download Bottom ${data.bottomProducts.length}`}
                extraParams={exportParams}
              />
            </div>
            <div className="max-h-[600px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                  <tr>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-right">Value</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">No of Bills</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {data.bottomProducts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#5E5C56]">
                        No products found for these filters.
                      </td>
                    </tr>
                  ) : (
                    data.bottomProducts.map((p) => (
                      <tr
                        key={p.productId}
                        onClick={() => onSelectProduct(p.productId)}
                        className="perf-row-bad cursor-pointer"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#1C1C1A]">{p.name}</div>
                          <div className="text-xs text-[#5E5C56]">
                            {p.category} · {p.subCategory}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold perf-text-bad">
                          {formatCurrency(p.totalRevenue, currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                          {formatQuantity(p.totalQuantity, p.unit)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                          {formatNumber(p.orderCount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
