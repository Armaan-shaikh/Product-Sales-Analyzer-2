import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, BarChart3, Box, Search } from 'lucide-react';
import type {
  ProductDetailResponse,
  ProductListItem,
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
  formatShortDate,
} from '../lib/format.ts';
import { isDefaultIgnoredCategory } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import { ProductSalesModule } from './ProductSalesModule.tsx';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyDiscount,
  classifyPercentile,
  classifyRatio,
  classifyVoid,
  getTierTag,
} from '../lib/performance.ts';

interface ProductInfoModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  initialProductId?: string | null;
  initialTab?: 'info' | 'sales';
  defaultCategory?: string;
  defaultSubCategory?: string;
}

export function ProductInfoModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  initialProductId,
  initialTab = 'info',
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: ProductInfoModuleProps) {
  const [activeTab, setActiveTab] = useState<'info' | 'sales'>(initialTab);
  const [search, setSearch] = useState('');
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [divisions, setDivisions] = useState<string[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'revenue' | 'quantity' | 'orders' | 'name'>('revenue');

  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);

  useEffect(() => {
    if (initialProductId) {
      setActiveTab('info');
      setSelectedId(initialProductId);
    }
  }, [initialProductId]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(initialProductId || null);
  const [detail, setDetail] = useState<ProductDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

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

  const regionKey = Array.isArray(region) ? region.join('\x1e') : region;
  const storeKey = Array.isArray(store) ? store.join('\x1e') : store;
  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');
  const brandKey = brands.join('\x1e');
  const unitKey = units.join('\x1e');

  useEffect(() => {
    if (activeTab !== 'info') return;
    let cancelled = false;
    setLoadingList(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category: categories,
      subCategory: subCategories,
      division: divisions,
      brand: brands,
      unit: units,
      includeIgnored,
      search,
      sortBy,
      limit: 300,
    });
    apiJson<{ items: ProductListItem[]; totalMatched: number }>(`/api/products${qs}`)
      .then((res) => {
        if (cancelled) return;
        setProducts(res.items);
        setTotalMatched(res.totalMatched);
        if (res.items.length > 0) {
          setSelectedId((prev) =>
            prev && res.items.some((p) => p.productId === prev)
              ? prev
              : res.items[0].productId,
          );
        } else {
          setSelectedId(null);
          setDetail(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, regionKey, storeKey, startDate, endDate, catKey, subKey, divKey, brandKey, unitKey, includeIgnored, search, sortBy]);

  useEffect(() => {
    if (activeTab !== 'info' || !selectedId) {
      if (!selectedId) setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    const qs = buildScopeQuery(region, store, { startDate, endDate, includeIgnored });
    apiJson<ProductDetailResponse>(`/api/products/${encodeURIComponent(selectedId)}${qs}`)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedId, regionKey, storeKey, startDate, endDate, includeIgnored]);

  const handleOpenProductFromSales = (productId: string) => {
    setSelectedId(productId);
    setActiveTab('info');
  };

  return (
    <div className="space-y-5">
      {/* Combined Module Switcher: Product Info & Catalog | Sales Rankings & Trends */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-2 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F6F5F0] border border-[#DDD9CE] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'info'
                ? 'bg-[#16A34A] text-white shadow-sm'
                : 'text-[#5E5C56] hover:text-[#1C1C1A]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Product Info &amp; Catalog</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sales'
                ? 'bg-[#16A34A] text-white shadow-sm'
                : 'text-[#5E5C56] hover:text-[#1C1C1A]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Sales Rankings &amp; Trends</span>
          </button>
        </div>

        <span className="text-xs text-[#5E5C56] px-2">
          {activeTab === 'info'
            ? 'Browse items, store highs/lows, daily trends, and full store breakdown'
            : 'Rank bestsellers, track daily sales trends, and compare regions'}
        </span>
      </div>

      {activeTab === 'sales' ? (
        <ProductSalesModule
          overview={overview}
          region={region}
          store={store}
          startDate={startDate}
          endDate={endDate}
          currencySymbol={currencySymbol}
          includeIgnored={includeIgnored}
          defaultCategory={defaultCategory}
          defaultSubCategory={defaultSubCategory}
          onSelectProduct={handleOpenProductFromSales}
        />
      ) : (
        <div className="space-y-6">
          {/* Filter Toolbar */}
          <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2 relative">
                <Search className="w-4 h-4 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search product name, ID, or barcode..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>

              <SearchableMultiSelect
                ariaLabel="Filter by categories"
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
                className="w-full"
              />

              <SearchableMultiSelect
                ariaLabel="Filter by sub-categories"
                values={subCategories}
                onChange={(vals) => {
                  setSubCategories(vals);
                  setDivisions([]);
                }}
                options={availableSubCategories.map((c) => ({ value: c, label: c }))}
                allLabel="All Sub-Categories"
                itemNoun="sub-categories"
                searchPlaceholder="Search sub-category..."
                className="w-full"
              />

              <SearchableMultiSelect
                ariaLabel="Filter by divisions"
                values={divisions}
                onChange={setDivisions}
                options={availableDivisions.map((d) => ({ value: d, label: d }))}
                allLabel="All Divisions"
                itemNoun="divisions"
                searchPlaceholder="Search division..."
                className="w-full"
              />

              <SearchableMultiSelect
                ariaLabel="Filter by brands"
                values={brands}
                onChange={setBrands}
                options={overview.brands.map((b) => ({ value: b, label: b }))}
                allLabel="All Brands"
                itemNoun="brands"
                searchPlaceholder="Search brand..."
                className="w-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFECE5]">
              <div className="flex flex-wrap items-center gap-2.5">
                <SearchableMultiSelect
                  ariaLabel="Filter by units"
                  values={units}
                  onChange={setUnits}
                  options={overview.units.map((u) => ({ value: u, label: u }))}
                  allLabel="All Units"
                  itemNoun="units"
                  searchPlaceholder="Search unit..."
                  variant="compact"
                  className="min-w-[140px]"
                />
                <SearchableSelect
                  ariaLabel="Sort products"
                  value={sortBy}
                  onChange={(val) =>
                    setSortBy(val as 'revenue' | 'quantity' | 'orders' | 'name')
                  }
                  options={[
                    { value: 'revenue', label: 'Sort: By Value' },
                    { value: 'quantity', label: 'Sort: By Qty' },
                    { value: 'orders', label: 'Sort: By No of Bills' },
                    { value: 'name', label: 'Sort: By Name' },
                  ]}
                  searchPlaceholder="Search sort..."
                  variant="compact"
                  className="min-w-[165px]"
                />
              </div>
              <span className="text-xs font-mono text-[#5E5C56]">
                {formatNumber(totalMatched)} products matched
              </span>
            </div>
          </div>

          {/* Master-Detail Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Catalog List */}
            <div className="lg:col-span-5 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DDD9CE] flex items-center justify-between gap-2 bg-[#FAF9F5]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[#1C1C1A] whitespace-nowrap">
                    Products Catalog
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#5E5C56] whitespace-nowrap">
                    ({formatNumber(totalMatched)})
                  </span>
                </div>
                <ExportXlsxButton
                  list="product-catalog"
                  region={region}
                  store={store}
                  startDate={startDate}
                  endDate={endDate}
                  label="Download List"
                  extraParams={{
                    category: categories,
                    subCategory: subCategories,
                    division: divisions,
                    brand: brands,
                    unit: units,
                    includeIgnored,
                    search,
                    sortBy,
                  }}
                />
              </div>

              <div className="max-h-[680px] overflow-y-auto divide-y divide-[#EFECE5]">
                {loadingList ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div key={i} className="h-12 bg-[#F6F5F0] rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : products.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#5E5C56]">
                    No products match your active filters.
                  </div>
                ) : (
                  products.map((p, idx) => {
                    const isSelected = p.productId === selectedId;
                    const tier = classifyPercentile(idx, products.length);
                    const tc = PERF_CLASSES[tier];
                    const maxRev = Math.max(1, products[0]?.totalRevenue || 1);
                    const pctBar = Math.max(4, Math.min(100, (p.totalRevenue / maxRev) * 100));
                    return (
                      <button
                        key={p.productId}
                        type="button"
                        onClick={() => setSelectedId(p.productId)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          isSelected ? `${tc.row} ring-1 ring-inset ${tc.border}` : `${tc.row}`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${tc.dot}`} />
                              <span className="text-sm font-semibold text-[#1C1C1A] truncate">
                                {p.name}
                              </span>
                            </div>
                            <div className="text-xs text-[#5E5C56] truncate mt-0.5 pl-3.5">
                              {p.productId} · {p.category} / {p.subCategory}
                              {p.division ? ` / ${p.division}` : ''} · {p.unit}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-sm font-mono tabular-nums font-bold ${tc.text}`}>
                              {formatCurrency(p.totalRevenue, currencySymbol)}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#5E5C56]">
                              {formatQuantity(p.totalQuantity, p.unit)} ·{' '}
                              <span className={`font-semibold ${tc.text}`}>{getTierTag(tier)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="mt-1.5 ml-3.5 h-1 rounded-full bg-black/5 overflow-hidden">
                          <div className={`h-full rounded-full ${tc.bar}`} style={{ width: `${pctBar}%` }} />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Selected Product Inspector */}
            <div className="lg:col-span-7 space-y-5">
              {loadingDetail ? (
                <div className="bg-white border border-[#DDD9CE] rounded-xl p-8 space-y-4">
                  <div className="h-7 w-1/2 bg-[#F6F5F0] rounded animate-pulse" />
                  <div className="grid grid-cols-4 gap-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-20 bg-[#F6F5F0] rounded-lg animate-pulse" />
                    ))}
                  </div>
                  <div className="h-56 bg-[#F6F5F0] rounded-lg animate-pulse" />
                </div>
              ) : !detail ? (
                <div className="bg-white border border-[#DDD9CE] rounded-xl p-10 text-center text-sm text-[#5E5C56]">
                  Select a product from the catalog to inspect store highs/lows, revenue, and trend performance.
                </div>
              ) : (
                <>
                  {/* Header & Metadata */}
                  <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EFECE5]">
                      <div>
                        <h3 className="text-xl font-semibold text-[#1C1C1A]">
                          {detail.product.name}
                        </h3>
                        <div className="text-xs text-[#5E5C56] mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono">ID {detail.product.productId}</span>
                          <span>·</span>
                          <span>{detail.product.category}</span>
                          <span>/</span>
                          <span>{detail.product.subCategory}</span>
                          {detail.product.division && (
                            <>
                              <span>/</span>
                              <span>{detail.product.division}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{detail.product.brand}</span>
                          <span>·</span>
                          <span>Unit: {detail.product.unit}</span>
                          <span>·</span>
                          <span className="font-mono">Barcode: {detail.product.barcode}</span>
                        </div>
                      </div>
                      {(() => {
                        const rankTier =
                          detail.overallPercentile >= 66
                            ? 'good'
                            : detail.overallPercentile >= 33
                              ? 'avg'
                              : 'bad';
                        const rtc = PERF_CLASSES[rankTier];
                        return (
                          <div className={`text-right px-3 py-2 rounded-xl border ${rtc.card}`}>
                            <div className={`text-[11px] font-semibold uppercase tracking-wider ${rtc.text}`}>
                              {getTierTag(rankTier)} · Sales Rank
                            </div>
                            <div className={`text-lg font-mono tabular-nums font-bold ${rtc.text}`}>
                              #{detail.product.rankByRevenue}{' '}
                              <span className="text-xs font-medium opacity-80">
                                of {formatNumber(detail.totalCatalogProducts)} (Top{' '}
                                {Math.max(1, Math.round(100 - detail.overallPercentile))}%)
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Primary Metrics Row */}
                    {(() => {
                      const discTier = classifyDiscount(detail.product.discountRatePct);
                      const voidTier = classifyVoid(detail.product.voidCount > 0 ? Math.max(1.5, (detail.product.voidCount / Math.max(1, detail.product.orderCount)) * 100) : 0);
                      const covTier = classifyRatio(detail.storeCoveragePct / 100, 0.7, 0.35);
                      const rankTier = detail.overallPercentile >= 66 ? 'good' : detail.overallPercentile >= 33 ? 'avg' : 'bad';
                      return (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
                          <div className={`rounded-xl border p-3 ${PERF_CLASSES[rankTier].card}`}>
                            <div className="text-xs text-[#5E5C56] font-medium">Total Sales Value</div>
                            <div className={`text-lg font-mono tabular-nums font-bold mt-0.5 ${PERF_CLASSES[rankTier].text}`}>
                              {formatCurrency(detail.product.totalRevenue, currencySymbol)}
                            </div>
                            <div className="text-xs font-mono text-[#5E5C56]">
                              {formatPct(detail.product.revenueSharePct, 2)} of total
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#DDD9CE] bg-[#FAF9F5] p-3">
                            <div className="text-xs text-[#5E5C56] font-medium">Total Quantity Sold</div>
                            <div className="text-lg font-mono tabular-nums font-bold text-[#1C1C1A] mt-0.5">
                              {formatQuantity(detail.product.totalQuantity, detail.product.unit)}
                            </div>
                            <div className="text-xs font-mono text-[#5E5C56]">
                              Avg {formatCurrencyExact(detail.product.avgPricePerUnit, currencySymbol)} / {detail.product.unit}
                            </div>
                          </div>
                          <div className={`rounded-xl border p-3 ${PERF_CLASSES[covTier].card}`}>
                            <div className="text-xs text-[#5E5C56] font-medium">No of Bills &amp; Stores</div>
                            <div className={`text-lg font-mono tabular-nums font-bold mt-0.5 ${PERF_CLASSES[covTier].text}`}>
                              {formatNumber(detail.product.orderCount)}
                            </div>
                            <div className="text-xs font-mono text-[#5E5C56]">
                              {detail.storeBreakdown.length} / {detail.totalActiveStores} stores (
                              {formatPct(detail.storeCoveragePct, 0)})
                            </div>
                          </div>
                          <div className={`rounded-xl border p-3 ${PERF_CLASSES[discTier === 'bad' || voidTier === 'bad' ? 'bad' : discTier === 'avg' || voidTier === 'avg' ? 'avg' : 'good'].card}`}>
                            <div className="text-xs text-[#5E5C56] font-medium">MRP &amp; Discounts</div>
                            <div className="text-lg font-mono tabular-nums font-bold text-[#1C1C1A] mt-0.5">
                              {formatCurrencyExact(detail.product.avgMrp, currencySymbol)}
                            </div>
                            <div className="text-xs font-mono">
                              <span className={`font-semibold ${PERF_CLASSES[discTier].text}`}>
                                Disc {formatPct(detail.product.discountRatePct, 1)}
                              </span>
                              <span className="text-[#5E5C56]"> · </span>
                              <span className={`font-semibold ${PERF_CLASSES[voidTier].text}`}>
                                Voids {detail.product.voidCount}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Highest Selling Store vs Lowest Selling Store */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="perf-card-good border rounded-xl p-4 card-interactive">
                      <div className="flex items-center justify-between text-xs perf-text-good font-bold uppercase tracking-wider mb-1.5">
                        <span>Highest Selling Store · Top</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </div>
                      {detail.topStore ? (
                        <>
                          <div className="text-base font-bold text-[#1C1C1A]">
                            {detail.topStore.storeName}
                          </div>
                          <div className="text-xs text-[#5E5C56]">
                            {detail.topStore.storeCode} · {detail.topStore.region}
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-[#86EFAC]/50 flex items-baseline justify-between text-sm font-mono tabular-nums">
                            <span className="font-bold perf-text-good">
                              {formatCurrency(detail.topStore.revenue, currencySymbol)}
                            </span>
                            <span className="text-xs text-[#5E5C56]">
                              {formatQuantity(detail.topStore.quantity, detail.product.unit)} ·{' '}
                              {formatNumber(detail.topStore.orders)} bills
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="text-sm text-[#5E5C56]">No store sales recorded</div>
                      )}
                    </div>

                    <div className="perf-card-bad border rounded-xl p-4 card-interactive">
                      <div className="flex items-center justify-between text-xs perf-text-bad font-bold uppercase tracking-wider mb-1.5">
                        <span>Lowest Selling Store · Needs Attn</span>
                        <ArrowDownRight className="w-4 h-4" />
                      </div>
                      {detail.leastStore ? (
                        <>
                          <div className="text-base font-bold text-[#1C1C1A]">
                            {detail.leastStore.storeName}
                          </div>
                          <div className="text-xs text-[#5E5C56]">
                            {detail.leastStore.storeCode} · {detail.leastStore.region}
                          </div>
                          <div className="mt-3 pt-2.5 border-t border-[#FCA5A5]/50 flex items-baseline justify-between text-sm font-mono tabular-nums">
                            <span className="font-bold perf-text-bad">
                              {formatCurrency(detail.leastStore.revenue, currencySymbol)}
                            </span>
                            <span className="text-xs text-[#5E5C56]">
                              {formatQuantity(detail.leastStore.quantity, detail.product.unit)} ·{' '}
                              {formatNumber(detail.leastStore.orders)} bills
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="text-sm text-[#5E5C56]">No store sales recorded</div>
                      )}
                    </div>
                  </div>

                  {/* Daily Trend Chart */}
                  {detail.dailyTrend.length > 0 && (
                    <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div>
                          <h4 className="text-sm font-semibold text-[#1C1C1A]">
                            Daily Sales Trend — {detail.product.name}
                          </h4>
                          <span className="text-xs font-mono text-[#5E5C56]">
                            {detail.dailyTrend.length} active days
                          </span>
                        </div>
                        <ExportXlsxButton
                          list="product-daily-trend"
                          region={region}
                          store={store}
                          startDate={startDate}
                          endDate={endDate}
                          label="Download Graph"
                          extraParams={{ productId: detail.product.productId, includeIgnored }}
                        />
                      </div>
                      <div className="h-52">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={detail.dailyTrend} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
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
                              width={72}
                            />
                            <Tooltip
                              formatter={(val: unknown) => [
                                formatCurrencyExact(Number(val), currencySymbol),
                                'Value',
                              ]}
                              labelFormatter={(l) => `Date: ${l}`}
                              contentStyle={{
                                backgroundColor: '#FFFFFF',
                                borderColor: '#DDD9CE',
                                borderRadius: 8,
                                fontSize: 12,
                              }}
                            />
                            {(() => {
                              const trendTier =
                                detail.overallPercentile >= 66
                                  ? 'good'
                                  : detail.overallPercentile >= 33
                                    ? 'avg'
                                    : 'bad';
                              const stroke = PERF_HEX[trendTier].solid;
                              return (
                                <Area
                                  type="monotone"
                                  dataKey="revenue"
                                  stroke={stroke}
                                  fill={stroke}
                                  fillOpacity={0.18}
                                  strokeWidth={2.5}
                                />
                              );
                            })()}
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Store-Level Breakdown Table */}
                  <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#DDD9CE] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F5]">
                      <div>
                        <h4 className="text-sm font-semibold text-[#1C1C1A]">
                          Store Performance Breakdown
                        </h4>
                        <span className="text-xs font-mono text-[#5E5C56]">
                          {detail.storeBreakdown.length} stores
                        </span>
                      </div>
                      <ExportXlsxButton
                        list="product-store-breakdown"
                        region={region}
                        store={store}
                        startDate={startDate}
                        endDate={endDate}
                        label="Download List"
                        extraParams={{ productId: detail.product.productId, includeIgnored }}
                      />
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56]">
                          <tr>
                            <th className="py-2.5 px-4">Store</th>
                            <th className="py-2.5 px-4">Region</th>
                            <th className="py-2.5 px-4 text-right">Quantity</th>
                            <th className="py-2.5 px-4 text-right">No of Bills</th>
                            <th className="py-2.5 px-4 text-right">Value</th>
                            <th className="py-2.5 px-4 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE5]">
                          {detail.storeBreakdown.map((st, idx) => {
                            const tier = classifyPercentile(idx, detail.storeBreakdown.length);
                            const tc = PERF_CLASSES[tier];
                            return (
                              <tr key={st.storeKey} className={tc.row}>
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-1.5">
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${tc.dot}`} />
                                    <span className="font-semibold text-[#1C1C1A]">{st.storeName}</span>
                                    <span className="text-xs font-mono text-[#5E5C56]">
                                      {st.storeCode}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-xs text-[#5E5C56]">{st.region}</td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                                  {formatQuantity(st.quantity, detail.product.unit)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                                  {formatNumber(st.orders)}
                                </td>
                                <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${tc.text}`}>
                                  {formatCurrency(st.revenue, currencySymbol)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="w-12 h-1.5 rounded-full bg-black/10 overflow-hidden hidden sm:inline-block">
                                      <span
                                        className={`block h-full rounded-full ${tc.bar}`}
                                        style={{ width: `${Math.max(4, Math.min(100, st.sharePct * 3))}%` }}
                                      />
                                    </span>
                                    <span className={`font-semibold ${tc.text}`}>{formatPct(st.sharePct, 1)}</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
