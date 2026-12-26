import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Box,
  MapPin,
  PlusCircle,
  Store,
} from 'lucide-react';
import type {
  ProductListItem,
  RecommendationResponse,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatNumber,
  formatPct,
  formatQuantity,
} from '../lib/format.ts';
import { isDefaultIgnoredCategory, toMultiList } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import { PERF_CLASSES, PERF_HEX, classifyAction, classifyScore } from '../lib/performance.ts';

interface RecommendationModuleProps {
  overview: WorkspaceOverview;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  initialProductId?: string | null;
  defaultCategory?: string;
  defaultSubCategory?: string;
}

export function RecommendationModule({
  overview,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  initialProductId,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: RecommendationModuleProps) {
  const [mode, setMode] = useState<'store' | 'product'>('store');

  const globalRegionList = useMemo(() => toMultiList(region), [region]);
  const globalStoreList = useMemo(() => toMultiList(store), [store]);

  const [selectedRegions, setSelectedRegions] = useState<string[]>(() => globalRegionList);
  const [selectedStores, setSelectedStores] = useState<string[]>(() => globalStoreList);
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

  const gRegKey = globalRegionList.join('\x1e');
  const gStoreKey = globalStoreList.join('\x1e');

  useEffect(() => {
    setSelectedRegions(globalRegionList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gRegKey]);

  useEffect(() => {
    setSelectedStores(globalStoreList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gStoreKey]);

  const storesInRegion = useMemo(() => {
    const list =
      selectedRegions.length === 0
        ? overview.stores
        : overview.stores.filter((s) => selectedRegions.includes(s.region));
    return [...list].sort((a, b) => b.revenue - a.revenue);
  }, [overview.stores, selectedRegions]);

  const [productCatalog, setProductCatalog] = useState<ProductListItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [data, setData] = useState<RecommendationResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');
  const selRegKey = selectedRegions.join('\x1e');
  const selStoreKey = selectedStores.join('\x1e');

  // Fetch top products for the By-Product selector dropdown
  useEffect(() => {
    let cancelled = false;
    const qs = buildScopeQuery('ALL', 'ALL', {
      startDate,
      endDate,
      category: categories,
      subCategory: subCategories,
      division: divisions,
      includeIgnored,
      sortBy: 'revenue',
      limit: 350,
    });
    apiJson<{ items: ProductListItem[] }>(`/api/products${qs}`)
      .then((res) => {
        if (!cancelled) {
          setProductCatalog(res.items);
          if (res.items.length > 0 && (!selectedProductId || !res.items.some((p) => p.productId === selectedProductId))) {
            setSelectedProductId(res.items[0].productId);
          }
        }
      })
      .catch(() => {
        // keep current catalog on error
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProductId, startDate, endDate, catKey, subKey, divKey, includeIgnored]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs =
      mode === 'store'
        ? buildScopeQuery(selectedRegions, selectedStores, {
            startDate,
            endDate,
            mode: 'store',
            category: categories,
            subCategory: subCategories,
            division: divisions,
            includeIgnored,
          })
        : buildScopeQuery('ALL', 'ALL', {
            startDate,
            endDate,
            mode: 'product',
            productId: selectedProductId || undefined,
            includeIgnored,
          });

    apiJson<RecommendationResponse>(`/api/analytics/recommendation${qs}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          if (
            res.mode === 'product' &&
            res.productView &&
            res.productView.productId !== selectedProductId
          ) {
            setSelectedProductId(res.productView.productId);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selRegKey, selStoreKey, catKey, subKey, divKey, includeIgnored, selectedProductId, startDate, endDate]);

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

  const storeOptions = useMemo(
    () =>
      storesInRegion.map((s) => ({
        value: s.storeKey,
        label: s.storeName,
        hint: s.region,
      })),
    [storesInRegion],
  );

  const productOptions = useMemo(
    () =>
      productCatalog.map((p) => ({
        value: p.productId,
        label: p.name,
        hint: `${p.category} · ${p.productId}`,
      })),
    [productCatalog],
  );

  const storeView = data?.mode === 'store' ? data.storeView : undefined;
  const productView = data?.mode === 'product' ? data.productView : undefined;

  const storeScoreChartData = useMemo(() => {
    if (!storeView) return [];
    const topBuy = storeView.prioritizeBuyMore.slice(0, 6).map((item) => ({
      name: item.productName.length > 22 ? `${item.productName.slice(0, 21)}…` : item.productName,
      fullName: item.productName,
      score: item.priorityScore,
      kind: 'buy' as const,
      action: item.action,
      sales: item.storeRevenue,
    }));
    const topDrop = storeView.dropOrReduce.slice(0, 6).map((item) => ({
      name: item.productName.length > 22 ? `${item.productName.slice(0, 21)}…` : item.productName,
      fullName: item.productName,
      score: item.priorityScore,
      kind: 'drop' as const,
      action: item.action,
      sales: item.storeRevenue,
    }));
    return [...topBuy, ...topDrop];
  }, [storeView]);

  const regionChartData = useMemo(() => {
    if (!productView) return [];
    return productView.regions.map((r) => ({
      region: r.region,
      demandIndex: Number(r.demandIndex.toFixed(2)),
      action: r.action,
      revenue: r.revenue,
      suggestedChange: r.suggestedChange,
    }));
  }, [productView]);

  return (
    <div className="space-y-6">
      {/* Mode Switcher & Primary Selector */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="inline-flex rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] p-0.5 self-start">
          <button
            type="button"
            onClick={() => setMode('store')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'store'
                ? 'bg-[#15803D] text-white shadow-xs'
                : 'text-[#5E5C56] hover:text-[#1C1C1A]'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>By Store (What to Buy More vs Cut)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('product')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'product'
                ? 'bg-[#15803D] text-white shadow-xs'
                : 'text-[#5E5C56] hover:text-[#1C1C1A]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>By Product (Where to Send More vs Less)</span>
          </button>
        </div>

        {mode === 'store' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchableMultiSelect
              ariaLabel="Select regions for recommendations"
              values={selectedRegions}
              onChange={(vals) => {
                setSelectedRegions(vals);
                setSelectedStores([]);
              }}
              options={overview.regions.map((r) => ({ value: r, label: r }))}
              allLabel="All Regions"
              itemNoun="regions"
              searchPlaceholder="Search region..."
              variant="compact"
              className="min-w-[155px]"
            />
            <SearchableMultiSelect
              id="rec-store-select"
              ariaLabel="Select stores for recommendations"
              values={selectedStores}
              onChange={setSelectedStores}
              options={storeOptions}
              allLabel={`All Stores (${storesInRegion.length})`}
              itemNoun="stores"
              searchPlaceholder="Search store..."
              variant="compact"
              className="min-w-[205px] max-w-[270px]"
            />
            <SearchableMultiSelect
              ariaLabel="Filter categories"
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
              className="min-w-[150px] max-w-[215px]"
            />
            <SearchableMultiSelect
              ariaLabel="Filter sub-categories"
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
              className="min-w-[150px] max-w-[215px]"
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="rec-product-select"
              className="text-xs font-medium text-[#5E5C56]"
            >
              Product:
            </label>
            <SearchableSelect
              id="rec-product-select"
              ariaLabel="Select product for regional and store recommendations"
              value={selectedProductId}
              onChange={setSelectedProductId}
              options={productOptions}
              searchPlaceholder="Search product..."
              variant="compact"
              className="w-[300px]"
            />
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
      ) : mode === 'store' && storeView ? (
        /* ===================================================================
           BY STORE MODE: PRIORITIZE BUYING MORE vs DROP / REDUCE
           =================================================================== */
        <div className="space-y-6">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
              <div className="text-xs text-[#5E5C56]">Selected Scope</div>
              <div className="text-base font-semibold text-[#1C1C1A] mt-1 truncate">
                {storeView.storeName}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5 font-mono tabular-nums">
                {storeView.region} · {formatCurrency(storeView.storeTotalRevenue, currencySymbol)} ·{' '}
                {formatNumber(storeView.storeTotalOrders)} bills
              </div>
            </div>

            <div className="perf-card-good rounded-xl p-4 card-interactive">
              <div className="text-xs font-semibold perf-text-good">Buy More of These</div>
              <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
                {storeView.prioritizeBuyMore.length}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                fast-selling &amp; growing products
              </div>
            </div>

            <div className="perf-card-avg rounded-xl p-4 card-interactive">
              <div className="text-xs font-semibold perf-text-avg">Good Sellers to Add</div>
              <div className="text-2xl font-mono tabular-nums font-bold perf-text-avg mt-1">
                {storeView.introduceOpportunities.length}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                selling well in {storeView.region}, missing here
              </div>
            </div>

            <div className="perf-card-bad rounded-xl p-4 card-interactive">
              <div className="text-xs font-semibold perf-text-bad">Cut or Stop Ordering</div>
              <div className="text-2xl font-mono tabular-nums font-bold perf-text-bad mt-1">
                {storeView.dropOrReduce.length}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                slow sellers, dropping, or heavy discounts
              </div>
            </div>
          </div>

          {/* Priority Score Comparison Visual */}
          {storeScoreChartData.length > 0 && (
            <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Product Priority — Top Buy-More vs Cut List
                  </h3>
                  <p className="text-xs text-[#5E5C56] mt-0.5">
                    Score out of 100 based on sales speed, how often customers buy it, recent trend,
                    and discount level.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#5E5C56]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
                    Buy More
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
                    Cut or Stop
                  </span>
                  <ExportXlsxButton
                    list="recommendation-store-priority"
                    region={selectedRegions}
                    store={selectedStores}
                    startDate={startDate}
                    endDate={endDate}
                    label="Download Graph"
                    extraParams={{ category: categories, subCategory: subCategories, division: divisions, includeIgnored }}
                  />
                </div>
              </div>
              <div className="p-5 h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={storeScoreChartData}
                    margin={{ top: 8, right: 16, left: 0, bottom: 24 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#5E5C56' }}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                      height={54}
                      tickLine={false}
                      axisLine={{ stroke: '#DDD9CE' }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#5E5C56', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={38}
                    />
                    <ReferenceLine y={50} stroke="#EAB308" strokeWidth={1.5} strokeDasharray="4 4" />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof storeScoreChartData)[number];
                        return (
                          <div className="bg-white border border-[#C6C1B5] rounded-lg px-3 py-2 shadow-sm text-xs space-y-1">
                            <div className="font-semibold text-[#1C1C1A]">{row.fullName}</div>
                            <div className="text-[#5E5C56]">
                              Recommendation:{' '}
                              <span
                                className={
                                  row.kind === 'buy'
                                    ? 'font-semibold perf-text-good'
                                    : 'font-semibold perf-text-bad'
                                }
                              >
                                {row.action}
                              </span>
                            </div>
                            <div className="font-mono tabular-nums text-[#1C1C1A]">
                              Score: {row.score}/100 · Sales:{' '}
                              {formatCurrency(row.sales, currencySymbol)}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="score" radius={[5, 5, 0, 0]} maxBarSize={38}>
                      {storeScoreChartData.map((entry, idx) => (
                        <Cell
                          key={`${entry.fullName}-${idx}`}
                          fill={entry.kind === 'buy' ? PERF_HEX.good.solid : PERF_HEX.bad.solid}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Section 1: Prioritize Buying More */}
          <div className="bg-white border border-[#16A34A]/35 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#16A34A]/25 perf-card-good flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowUpCircle className="w-4 h-4 perf-text-good" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Products to Buy More — {storeView.storeName}
                  </h3>
                  <p className="text-xs text-[#5E5C56]">
                    Items customers buy often with steady demand and good margins that should stay
                    well-stocked.
                  </p>
                </div>
              </div>
              <ExportXlsxButton
                list="recommendation-store-buy"
                region={selectedRegions}
                store={selectedStores}
                startDate={startDate}
                endDate={endDate}
                label="Download Buy List"
                extraParams={{ category: categories, subCategory: subCategories, division: divisions, includeIgnored }}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-3">What to Do</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-3 text-right">Store Sales</th>
                    <th className="py-2.5 px-3 text-right">% of Bills</th>
                    <th className="py-2.5 px-3 text-right">Recent Change</th>
                    <th className="py-2.5 px-4">Why Buy More</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {storeView.prioritizeBuyMore.map((item) => {
                    const sTier = classifyScore(item.priorityScore);
                    return (
                    <tr key={item.productId} className="perf-row-good align-top">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#1C1C1A]">{item.productName}</div>
                        <div className="text-xs text-[#5E5C56]">
                          {item.category} · {formatQuantity(item.storeQuantity, item.unit)}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="text-xs font-semibold perf-text-good">{item.action}</span>
                      </td>
                      <td className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${PERF_CLASSES[sTier].text}`}>
                        {item.priorityScore}/100
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(item.storeRevenue, currencySymbol)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        {formatPct(item.orderReachPct, 1)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <span
                          className={
                            item.momentumPct >= 0 ? 'perf-text-good font-semibold' : 'perf-text-avg font-semibold'
                          }
                        >
                          {item.momentumPct >= 0 ? '+' : ''}
                          {item.momentumPct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs leading-relaxed text-[#3A3935] max-w-md">
                        {item.reason}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 2: Regional Bestsellers Missing in This Store */}
          {storeView.introduceOpportunities.length > 0 && (
            <div className="bg-white border border-[#EAB308]/35 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EAB308]/25 perf-card-avg flex items-center gap-2">
                <PlusCircle className="w-4 h-4 perf-text-avg" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Popular {storeView.region} Products Not in {storeView.storeName}
                  </h3>
                  <p className="text-xs text-[#5E5C56]">
                    Top-selling items in nearby {storeView.region} stores that had zero sales here.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-3">What to Do</th>
                      <th className="py-2.5 px-3 text-right">Avg Sales Elsewhere</th>
                      <th className="py-2.5 px-4">Why Add It</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE5]">
                    {storeView.introduceOpportunities.map((item) => (
                      <tr key={item.productId} className="perf-row-avg align-top">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#1C1C1A]">{item.productName}</div>
                          <div className="text-xs text-[#5E5C56]">
                            {item.category} · {item.brand || 'Unbranded'}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs font-semibold perf-text-avg">
                          {item.action}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                          {formatCurrency(item.regionalAvgRevenue, currencySymbol)}
                        </td>
                        <td className="py-3 px-4 text-xs leading-relaxed text-[#3A3935] max-w-lg">
                          {item.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Section 3: Products to Drop or Reduce */}
          <div className="bg-white border border-[#DC2626]/35 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DC2626]/25 perf-card-bad flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowDownCircle className="w-4 h-4 perf-text-bad" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Products to Cut or Stop — {storeView.storeName}
                  </h3>
                  <p className="text-xs text-[#5E5C56]">
                    Slow-moving, rarely bought, or heavily discounted items that tie up shelf space
                    and cash.
                  </p>
                </div>
              </div>
              <ExportXlsxButton
                list="recommendation-store-drop"
                region={selectedRegions}
                store={selectedStores}
                startDate={startDate}
                endDate={endDate}
                label="Download Drop List"
                extraParams={{ category: categories, subCategory: subCategories, division: divisions, includeIgnored }}
              />
            </div>

            {storeView.dropOrReduce.length === 0 ? (
              <div className="p-6 text-xs text-[#5E5C56]">
                No clear products to drop were found in this store.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-3">What to Do</th>
                      <th className="py-2.5 px-3 text-right">Score</th>
                      <th className="py-2.5 px-3 text-right">Store Sales</th>
                      <th className="py-2.5 px-3 text-right">Days Sold</th>
                      <th className="py-2.5 px-3 text-right">Disc / Void</th>
                      <th className="py-2.5 px-4">Why Cut or Stop</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE5]">
                    {storeView.dropOrReduce.map((item) => (
                      <tr key={item.productId} className={item.action === 'Consider Dropping' ? 'perf-row-bad align-top' : 'perf-row-avg align-top'}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#1C1C1A]">{item.productName}</div>
                          <div className="text-xs text-[#5E5C56]">
                            {item.category} · {formatNumber(item.storeOrders)} bills
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              item.action === 'Consider Dropping'
                                ? 'perf-text-bad'
                                : 'perf-text-avg'
                            }`}
                          >
                            {item.action}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums perf-text-bad font-bold">
                          {item.priorityScore}/100
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(item.storeRevenue, currencySymbol)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                          {item.activeDays}/{item.observedDays}d
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                          {formatPct(item.discountRatePct, 1)} / {formatPct(item.voidRatePct, 1)}
                        </td>
                        <td className="py-3 px-4 text-xs leading-relaxed text-[#3A3935] max-w-md">
                          {item.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : mode === 'product' && productView ? (
        /* ===================================================================
           BY PRODUCT MODE: WHICH REGIONS & STORES NEED MORE vs LESS
           =================================================================== */
        <div className="space-y-6">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
              <div className="text-xs text-[#5E5C56]">Selected Product</div>
              <div className="text-base font-semibold text-[#1C1C1A] mt-1 truncate">
                {productView.productName}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                {productView.category} · {productView.brand || 'Unbranded'} · {productView.unit}
              </div>
            </div>

            <div className="bg-white border border-[#DDD9CE] rounded-xl p-4">
              <div className="text-xs text-[#5E5C56]">Total Sales &amp; Share</div>
              <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
                {formatCurrency(productView.networkRevenue, currencySymbol)}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5 font-mono tabular-nums">
                {formatPct(productView.networkAvgSharePct, 2)} avg share ·{' '}
                {formatNumber(productView.networkOrders)} bills
              </div>
            </div>

            <div className="perf-card-good rounded-xl p-4 card-interactive">
              <div className="text-xs font-medium text-[#5E5C56]">Stores Selling This</div>
              <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
                {productView.activeStores} / {productView.totalStores}
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                stores currently carrying this item
              </div>
            </div>

            <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 card-interactive">
              <div className="text-xs font-medium text-[#5E5C56]">Store Stock Changes</div>
              <div className="text-2xl font-mono tabular-nums font-bold text-[#1C1C1A] mt-1">
                <span className="perf-text-good">+{productView.storesMore.length}</span>{' '}
                <span className="text-[#5E5C56] text-base">/</span>{' '}
                <span className="perf-text-bad">-{productView.storesLess.length}</span>
              </div>
              <div className="text-xs text-[#5E5C56] mt-0.5">
                stores to send more vs stores to trim
              </div>
            </div>
          </div>

          {/* Regional Allocation Chart + Table */}
          <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#0F766E]" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    How Each Region Sells This — {productView.productName}
                  </h3>
                  <p className="text-xs text-[#5E5C56]">
                    Compares how well this product sells in each region versus the company average
                    (1.00× = average; above 1.15× = send more stock; below 0.85× = send less).
                  </p>
                </div>
              </div>
              <ExportXlsxButton
                list="recommendation-product-regions"
                region="ALL"
                store="ALL"
                startDate={startDate}
                endDate={endDate}
                label="Download Region Plan"
                extraParams={{ productId: productView.productId }}
              />
            </div>

            {regionChartData.length > 0 && (
              <div className="px-5 pt-5 pb-2 h-[220px] w-full border-b border-[#EFECE5]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={regionChartData} margin={{ top: 8, right: 20, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" vertical={false} />
                    <XAxis
                      dataKey="region"
                      tick={{ fontSize: 12, fill: '#1C1C1A' }}
                      tickLine={false}
                      axisLine={{ stroke: '#DDD9CE' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#5E5C56', fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={false}
                      width={46}
                      tickFormatter={(v: number) => `${v.toFixed(1)}×`}
                    />
                    <ReferenceLine
                      y={1}
                      stroke="#1C1C1A"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Company Avg (1.0×)',
                        position: 'insideTopRight',
                        fill: '#5E5C56',
                        fontSize: 10,
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as (typeof regionChartData)[number];
                        return (
                          <div className="bg-white border border-[#C6C1B5] rounded-lg px-3 py-2 shadow-sm text-xs space-y-1">
                            <div className="font-semibold text-[#1C1C1A]">{row.region}</div>
                            <div className="font-mono tabular-nums">
                              Sales vs Avg: <strong>{row.demandIndex.toFixed(2)}×</strong>
                            </div>
                            <div>
                              What to Do: <strong>{row.action}</strong> ({row.suggestedChange})
                            </div>
                            <div className="font-mono tabular-nums text-[#5E5C56]">
                              Sales: {formatCurrency(row.revenue, currencySymbol)}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="demandIndex" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {regionChartData.map((entry) => (
                        <Cell
                          key={entry.region}
                          fill={PERF_HEX[classifyAction(entry.action)].solid}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                    <th className="py-2.5 px-4">Region</th>
                    <th className="py-2.5 px-3">What to Do</th>
                    <th className="py-2.5 px-3 text-right">Sales vs Avg</th>
                    <th className="py-2.5 px-3 text-right">Sales</th>
                    <th className="py-2.5 px-3 text-right">Stores Selling</th>
                    <th className="py-2.5 px-4">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {productView.regions.map((r) => {
                    const rTier = classifyAction(r.action);
                    return (
                    <tr key={r.region} className={`${PERF_CLASSES[rTier].row} align-top`}>
                      <td className="py-3 px-4 font-semibold text-[#1C1C1A]">{r.region}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className={`text-xs font-semibold ${PERF_CLASSES[rTier].text}`}>
                          {r.action}
                        </div>
                        <div className="text-[11px] font-mono text-[#5E5C56]">
                          {r.suggestedChange}
                        </div>
                      </td>
                      <td className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${PERF_CLASSES[rTier].text}`}>
                        {r.demandIndex.toFixed(2)}×
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(r.revenue, currencySymbol)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                        {r.activeStores}/{r.totalStoresInRegion} ({r.coveragePct.toFixed(0)}%)
                      </td>
                      <td className="py-3 px-4 text-xs leading-relaxed text-[#3A3935] max-w-md">
                        {r.reason}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Store-Level Allocation: MORE vs LESS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Stores That Should Have MORE */}
            <div className="bg-white border border-[#16A34A]/35 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#16A34A]/25 perf-card-good flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ArrowUpCircle className="w-4 h-4 perf-text-good" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1C1A]">
                      Stores That Should Get MORE
                    </h3>
                    <p className="text-xs text-[#5E5C56]">
                      Stores where this sells fast, plus busy stores not yet carrying it.
                    </p>
                  </div>
                </div>
                <ExportXlsxButton
                  list="recommendation-product-stores"
                  region="ALL"
                  store="ALL"
                  startDate={startDate}
                  endDate={endDate}
                  label="Download Store Plan"
                  extraParams={{ productId: productView.productId }}
                />
              </div>

              {productView.storesMore.length === 0 ? (
                <div className="p-6 text-xs text-[#5E5C56]">
                  Sales for this product are balanced across active stores.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE5]">
                  {productView.storesMore.map((s) => (
                    <div key={s.storeKey} className="p-4 space-y-1.5 perf-row-good">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-[#1C1C1A]">
                            {s.storeName}
                          </div>
                          <div className="text-xs text-[#5E5C56]">
                            {s.region} · {s.storeCode}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold perf-text-good">
                            {s.action} ({s.suggestedChange})
                          </div>
                          <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                            {s.demandIndex > 0 ? `${s.demandIndex.toFixed(2)}× avg` : 'Not sold here'} ·{' '}
                            {formatCurrency(s.revenue, currencySymbol)}
                          </div>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-[#3A3935]">{s.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Stores That Should Have LESS */}
            <div className="bg-white border border-[#DC2626]/35 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#DC2626]/25 perf-card-bad flex items-center gap-2">
                <ArrowDownCircle className="w-4 h-4 perf-text-bad" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Stores That Should Get LESS
                  </h3>
                  <p className="text-xs text-[#5E5C56]">
                    Stores where stock sells slowly or needs heavy discounts.
                  </p>
                </div>
              </div>

              {productView.storesLess.length === 0 ? (
                <div className="p-6 text-xs text-[#5E5C56]">
                  No stores were found that need less stock.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE5]">
                  {productView.storesLess.map((s) => (
                    <div key={s.storeKey} className="p-4 space-y-1.5 perf-row-bad">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-[#1C1C1A]">
                            {s.storeName}
                          </div>
                          <div className="text-xs text-[#5E5C56]">
                            {s.region} · {s.storeCode}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold perf-text-bad">
                            {s.action} ({s.suggestedChange})
                          </div>
                          <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                            {s.demandIndex.toFixed(2)}× avg ·{' '}
                            {formatCurrency(s.revenue, currencySymbol)}
                          </div>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-[#3A3935]">{s.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#DDD9CE] rounded-xl p-8 text-center text-sm text-[#5E5C56]">
          Select a store or product above to view recommendations.
        </div>
      )}
    </div>
  );
}
