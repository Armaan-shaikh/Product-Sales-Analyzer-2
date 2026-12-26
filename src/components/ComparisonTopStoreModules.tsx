import { useEffect, useMemo, useState } from 'react';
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
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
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
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
}

export function ProductComparisonModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
}: ComparisonModuleProps) {
  const [mode, setMode] = useState<'products' | 'locations'>('products');
  const [locationDimension, setLocationDimension] = useState<'region' | 'store'>('region');
  const [locationRegion, setLocationRegion] = useState<string>(region);
  const [catalog, setCatalog] = useState<ProductListItem[]>([]);
  const [selectedNames, setSelectedNames] = useState<Record<string, { name: string; unit: string }>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [data, setData] = useState<ProductComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Sync location region with global region when user changes global scope
  useEffect(() => {
    setLocationRegion(region);
  }, [region]);

  const locationRegionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Regions' },
      ...overview.regions.map((r) => ({ value: r, label: r })),
    ],
    [overview.regions],
  );

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const qs = buildScopeQuery(region, store, {
        startDate,
        endDate,
        search: pickerSearch,
        limit: 40,
        sortBy: 'revenue',
      });
      apiJson<{ items: ProductListItem[] }>(`/api/products${qs}`).then((res) => {
        if (cancelled) return;
        setCatalog(res.items);
        setSelectedNames((prev) => {
          const next = { ...prev };
          for (const item of res.items) {
            next[item.productId] = { name: item.name, unit: item.unit };
          }
          return next;
        });
        if (!pickerSearch.trim()) {
          setSelectedIds((prev) => (prev.length > 0 ? prev : res.items.slice(0, 4).map((p) => p.productId)));
        }
      });
    }, pickerSearch ? 180 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [region, store, startDate, endDate, pickerSearch]);

  // When comparing across locations: if a specific region is chosen (either globally or in the local dropdown), show all stores in that region
  const effectiveRegion = mode === 'locations' ? locationRegion : region;
  const effectiveStore =
    mode === 'locations' && locationRegion !== region ? 'ALL' : store;
  const effectiveDimension =
    mode === 'locations' && locationRegion !== 'ALL' ? 'store' : locationDimension;

  useEffect(() => {
    if (selectedIds.length === 0) return;
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(effectiveRegion, effectiveStore, {
      startDate,
      endDate,
      mode,
      locationDimension: effectiveDimension,
      productIds: (mode === 'locations' ? selectedIds.slice(0, 1) : selectedIds).join(','),
    });
    apiJson<ProductComparisonResponse>(`/api/analytics/comparison${qs}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveRegion, effectiveStore, startDate, endDate, mode, effectiveDimension, selectedIds]);

  const toggleProduct = (productId: string) => {
    if (mode === 'locations') {
      setSelectedIds([productId]);
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(productId)) {
        return prev.length > 1 ? prev.filter((id) => id !== productId) : prev;
      }
      if (prev.length >= 6) return prev;
      return [...prev, productId];
    });
  };

  const filteredCatalog = catalog.slice(0, 30);

  return (
    <div className="space-y-6">
      {/* Mode Switcher & Product Selector */}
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
                <SearchableSelect
                  ariaLabel="Filter region for store comparison"
                  value={locationRegion}
                  onChange={(nextReg) => {
                    setLocationRegion(nextReg);
                    if (nextReg !== 'ALL') {
                      setLocationDimension('store');
                    }
                  }}
                  options={locationRegionOptions}
                  searchPlaceholder="Search region..."
                  variant="compact"
                  className="min-w-[165px]"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setLocationRegion('ALL');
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

        {/* Selected Product Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#5E5C56] mr-1">
            {mode === 'products' ? 'Selected (max 6):' : 'Chosen product:'}
          </span>
          {(mode === 'locations' ? selectedIds.slice(0, 1) : selectedIds).map((id) => {
            const p = catalog.find((c) => c.productId === id) || selectedNames[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleProduct(id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#EFECE5] border border-[#C6C1B5] text-[#1C1C1A] hover:bg-[#E4E0D5] cursor-pointer"
              >
                <span>{p?.name || id}</span>
                {p?.unit && <span className="text-[#5E5C56] font-mono">({p.unit})</span>}
                {mode === 'products' && selectedIds.length > 1 && <X className="w-3 h-3" />}
              </button>
            );
          })}
        </div>

        {/* Quick Add Picker */}
        <div className="pt-2 border-t border-[#EFECE5]">
          <div className="relative max-w-md mb-2.5">
            <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Search products to add or compare..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {filteredCatalog.map((p) => {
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
                >
                  {!isSelected && <Plus className="w-3 h-3" />}
                  <span>{p.name}</span>
                </button>
              );
            })}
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
          <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Sales Comparison Across Selected Products
              </h3>
              <ExportXlsxButton
                list="comparison-products"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download Graph"
                extraParams={{ productIds: selectedIds.join(',') }}
              />
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.products} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#1C1C1A' }}
                    stroke="#DDD9CE"
                    interval={0}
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
                  <Bar dataKey="revenue" radius={[6, 6, 0, 0]} barSize={38}>
                    {data.products.map((entry) => {
                      const avgRev = data.products.reduce((s, p) => s + p.revenue, 0) / Math.max(1, data.products.length);
                      const tier = classifyAgainstAvg(entry.revenue, avgRev);
                      return <Cell key={entry.productId} fill={PERF_HEX[tier].solid} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Side-by-Side Comparison Table
              </h3>
              <ExportXlsxButton
                list="comparison-products"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download List"
                extraParams={{ productIds: selectedIds.join(',') }}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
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
                    const avgRev = data.products.reduce((s, x) => s + x.revenue, 0) / Math.max(1, data.products.length);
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
      ) : (
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                {data.products[0]?.name || 'Selected Product'} — Performance Across{' '}
                {effectiveDimension === 'region'
                  ? 'All Regions'
                  : locationRegion === 'ALL'
                    ? `All Stores (${(data.locationBreakdown || []).length})`
                    : `${locationRegion} Stores (${(data.locationBreakdown || []).length})`}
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
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  defaultTopN: number;
  defaultBottomN: number;
  initialTopN?: { count: number; nonce: number } | null;
  currencySymbol: string;
  defaultCategory?: string;
  defaultSubCategory?: string;
  onScopeChange: (nextRegion: string, nextStore: string) => void;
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
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
  onScopeChange,
  onSelectProduct,
}: TopOfStoreModuleProps) {
  const [category, setCategory] = useState(defaultCategory);
  const [subCategory, setSubCategory] = useState(defaultSubCategory);

  useEffect(() => {
    setCategory(defaultCategory || 'ALL');
    setSubCategory(defaultSubCategory || 'ALL');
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

  const visibleStores = useMemo(
    () => (region === 'ALL' ? overview.stores : overview.stores.filter((s) => s.region === region)),
    [overview.stores, region],
  );

  const regionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Regions' },
      ...overview.regions.map((r) => ({ value: r, label: r })),
    ],
    [overview.regions],
  );

  const storeOptions = useMemo(
    () => [
      { value: 'ALL', label: `All Stores (${visibleStores.length})` },
      ...visibleStores.map((st) => ({
        value: st.storeKey,
        label: st.storeName,
        hint: st.storeCode,
      })),
    ],
    [visibleStores],
  );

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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category,
      subCategory,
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
  }, [region, store, startDate, endDate, category, subCategory, topN, bottomN, metric]);

  return (
    <div className="space-y-6">
      {/* Store / Region / Category & Top/Bottom Controls */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Region</label>
          <SearchableSelect
            ariaLabel="Region"
            value={region}
            onChange={(val) => onScopeChange(val, 'ALL')}
            options={regionOptions}
            searchPlaceholder="Search region..."
            variant="compact"
            className="min-w-[155px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Store</label>
          <SearchableSelect
            ariaLabel="Store"
            value={store}
            onChange={(val) => onScopeChange(region, val)}
            options={storeOptions}
            searchPlaceholder="Search store..."
            variant="compact"
            className="min-w-[200px] max-w-[260px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Category</label>
          <SearchableSelect
            ariaLabel="Category"
            value={category}
            onChange={(val) => {
              setCategory(val);
              setSubCategory('ALL');
            }}
            options={categoryOptions}
            searchPlaceholder="Search category..."
            variant="compact"
            className="min-w-[155px] max-w-[220px]"
          />
        </div>

        <div>
          <label className="block text-xs text-[#5E5C56] mb-1">Sub-Category</label>
          <SearchableSelect
            ariaLabel="Sub-Category"
            value={subCategory}
            onChange={setSubCategory}
            options={subCategoryOptions}
            searchPlaceholder="Search sub-category..."
            variant="compact"
            className="min-w-[165px] max-w-[220px]"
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
            className="w-[110px] font-mono"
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
            className="w-[125px] font-mono"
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
                extraParams={{ category, subCategory, topN, bottomN, metric }}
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
                extraParams={{ category, subCategory, topN, bottomN, metric }}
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
