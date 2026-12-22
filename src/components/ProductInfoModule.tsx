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
import { ArrowDownRight, ArrowUpRight, Search } from 'lucide-react';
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
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';

interface ProductInfoModuleProps {
  overview: WorkspaceOverview;
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
  initialProductId?: string | null;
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
  initialProductId,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: ProductInfoModuleProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [subCategory, setSubCategory] = useState(defaultSubCategory);

  useEffect(() => {
    setCategory(defaultCategory || 'ALL');
    setSubCategory(defaultSubCategory || 'ALL');
  }, [defaultCategory, defaultSubCategory]);
  const [brand, setBrand] = useState('ALL');
  const [unit, setUnit] = useState('ALL');
  const [sortBy, setSortBy] = useState<'revenue' | 'quantity' | 'orders' | 'name'>('revenue');

  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(initialProductId || null);
  const [detail, setDetail] = useState<ProductDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const availableSubCategories = useMemo(() => {
    if (category !== 'ALL' && overview.categorySubCategories?.[category]) {
      return overview.categorySubCategories[category];
    }
    return overview.subCategories;
  }, [category, overview.categorySubCategories, overview.subCategories]);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    const qs = buildScopeQuery(region, store, {
      startDate,
      endDate,
      category,
      subCategory,
      brand,
      unit,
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
  }, [region, store, startDate, endDate, category, subCategory, brand, unit, search, sortBy]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    const qs = buildScopeQuery(region, store, { startDate, endDate });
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
  }, [selectedId, region, store, startDate, endDate]);

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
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

          <SearchableSelect
            ariaLabel="Filter by category"
            value={category}
            onChange={(val) => {
              setCategory(val);
              setSubCategory('ALL');
            }}
            options={[
              { value: 'ALL', label: 'All Categories' },
              ...overview.categories.map((c) => ({ value: c, label: c })),
            ]}
            searchPlaceholder="Search category..."
            className="w-full"
          />

          <SearchableSelect
            ariaLabel="Filter by sub-category"
            value={subCategory}
            onChange={setSubCategory}
            options={[
              { value: 'ALL', label: 'All Sub-Categories' },
              ...availableSubCategories.map((c) => ({ value: c, label: c })),
            ]}
            searchPlaceholder="Search sub-category..."
            className="w-full"
          />

          <SearchableSelect
            ariaLabel="Filter by brand"
            value={brand}
            onChange={setBrand}
            options={[
              { value: 'ALL', label: 'All Brands' },
              ...overview.brands.map((b) => ({ value: b, label: b })),
            ]}
            searchPlaceholder="Search brand..."
            className="w-full"
          />

          <div className="flex gap-2">
            <SearchableSelect
              ariaLabel="Filter by unit"
              value={unit}
              onChange={setUnit}
              options={[
                { value: 'ALL', label: 'All Units' },
                ...overview.units.map((u) => ({ value: u, label: u })),
              ]}
              searchPlaceholder="Search unit..."
              className="w-1/2"
            />
            <SearchableSelect
              ariaLabel="Sort products"
              value={sortBy}
              onChange={(val) =>
                setSortBy(val as 'revenue' | 'quantity' | 'orders' | 'name')
              }
              options={[
                { value: 'revenue', label: 'By Value' },
                { value: 'quantity', label: 'By Qty' },
                { value: 'orders', label: 'By No of Bills' },
                { value: 'name', label: 'By Name' },
              ]}
              searchPlaceholder="Search sort..."
              className="w-1/2"
            />
          </div>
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
                category,
                subCategory,
                brand,
                unit,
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
              products.map((p) => {
                const isSelected = p.productId === selectedId;
                return (
                  <button
                    key={p.productId}
                    type="button"
                    onClick={() => setSelectedId(p.productId)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#EFECE5]' : 'hover:bg-[#FAF9F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#1C1C1A] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[#5E5C56] truncate mt-0.5">
                        {p.productId} · {p.category} / {p.subCategory} · {p.unit}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-mono tabular-nums font-medium text-[#1C1C1A]">
                        {formatCurrency(p.totalRevenue, currencySymbol)}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                        {formatQuantity(p.totalQuantity, p.unit)}
                      </div>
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
                      <span>·</span>
                      <span>{detail.product.brand}</span>
                      <span>·</span>
                      <span>Unit: {detail.product.unit}</span>
                      <span>·</span>
                      <span className="font-mono">Barcode: {detail.product.barcode}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#5E5C56]">Overall Sales Rank</div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A]">
                      #{detail.product.rankByRevenue}{' '}
                      <span className="text-xs font-normal text-[#5E5C56]">
                        of {formatNumber(detail.totalCatalogProducts)} (Top{' '}
                        {Math.max(1, Math.round(100 - detail.overallPercentile))}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Primary Metrics Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
                  <div>
                    <div className="text-xs text-[#5E5C56]">Total Sales Value</div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A] mt-0.5">
                      {formatCurrency(detail.product.totalRevenue, currencySymbol)}
                    </div>
                    <div className="text-xs font-mono text-[#5E5C56]">
                      {formatPct(detail.product.revenueSharePct, 2)} of total
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5E5C56]">Total Quantity Sold</div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A] mt-0.5">
                      {formatQuantity(detail.product.totalQuantity, detail.product.unit)}
                    </div>
                    <div className="text-xs font-mono text-[#5E5C56]">
                      Avg {formatCurrencyExact(detail.product.avgPricePerUnit, currencySymbol)} / {detail.product.unit}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5E5C56]">No of Bills &amp; Stores</div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A] mt-0.5">
                      {formatNumber(detail.product.orderCount)}
                    </div>
                    <div className="text-xs font-mono text-[#5E5C56]">
                      {detail.storeBreakdown.length} / {detail.totalActiveStores} stores (
                      {formatPct(detail.storeCoveragePct, 0)})
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5E5C56]">MRP &amp; Discounts</div>
                    <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A] mt-0.5">
                      {formatCurrencyExact(detail.product.avgMrp, currencySymbol)}
                    </div>
                    <div className="text-xs font-mono text-[#5E5C56]">
                      Discount {formatPct(detail.product.discountRatePct, 1)} · Voids {detail.product.voidCount}
                    </div>
                  </div>
                </div>
              </div>

              {/* Highest Selling Store vs Lowest Selling Store */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-[#0F766E] font-medium mb-1.5">
                    <span>Highest Selling Store</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                  {detail.topStore ? (
                    <>
                      <div className="text-base font-semibold text-[#1C1C1A]">
                        {detail.topStore.storeName}
                      </div>
                      <div className="text-xs text-[#5E5C56]">
                        {detail.topStore.storeCode} · {detail.topStore.region}
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#EFECE5] flex items-baseline justify-between text-sm font-mono tabular-nums">
                        <span className="font-semibold text-[#1C1C1A]">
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

                <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs text-[#B45309] font-medium mb-1.5">
                    <span>Lowest Selling Store (Active)</span>
                    <ArrowDownRight className="w-4 h-4" />
                  </div>
                  {detail.leastStore ? (
                    <>
                      <div className="text-base font-semibold text-[#1C1C1A]">
                        {detail.leastStore.storeName}
                      </div>
                      <div className="text-xs text-[#5E5C56]">
                        {detail.leastStore.storeCode} · {detail.leastStore.region}
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-[#EFECE5] flex items-baseline justify-between text-sm font-mono tabular-nums">
                        <span className="font-semibold text-[#1C1C1A]">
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
                      extraParams={{ productId: detail.product.productId }}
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
                        <Area
                          type="monotone"
                          dataKey="revenue"
                          stroke="#1C1C1A"
                          fill="#1C1C1A"
                          fillOpacity={0.09}
                          strokeWidth={2}
                        />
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
                    extraParams={{ productId: detail.product.productId }}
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
                      {detail.storeBreakdown.map((st) => (
                        <tr key={st.storeKey} className="hover:bg-[#FAF9F5]">
                          <td className="py-2.5 px-4">
                            <span className="font-medium text-[#1C1C1A]">{st.storeName}</span>
                            <span className="text-xs font-mono text-[#5E5C56] ml-2">
                              {st.storeCode}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#5E5C56]">{st.region}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {formatQuantity(st.quantity, detail.product.unit)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {formatNumber(st.orders)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                            {formatCurrency(st.revenue, currencySymbol)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                            {formatPct(st.sharePct, 1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
