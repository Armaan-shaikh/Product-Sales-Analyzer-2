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
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarRange,
  PackageCheck,
  Search,
  Store,
} from 'lucide-react';
import type {
  CoverDaysRequirementResponse,
  ForecastTrendLabel,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatCurrencyExact,
  formatNumber,
  formatQuantity,
} from '../lib/format.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { toMultiList, multiCacheKey } from '../lib/filters.ts';
import { PERF_CLASSES, PERF_HEX, classifyTrend } from '../lib/performance.ts';

interface CoverDaysModuleProps {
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

const COVER_DAY_PRESETS = [7, 15, 30, 45, 60, 90] as const;

function friendlyTrendLabel(trend: ForecastTrendLabel): string {
  if (trend === 'Growing') return 'Going Up';
  if (trend === 'Softening') return 'Slowing Down';
  return 'Steady';
}

export function CoverDaysModule({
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
}: CoverDaysModuleProps) {
  const regionList = useMemo(() => toMultiList(region), [region]);
  const storeList = useMemo(() => toMultiList(store), [store]);
  const regionKey = multiCacheKey(regionList);
  const storeKey = multiCacheKey(storeList);

  const storesInRegion = useMemo(() => {
    const list =
      regionList.length === 0
        ? overview.stores
        : overview.stores.filter((s) => regionList.includes(s.region));
    return [...list].sort((a, b) => b.revenue - a.revenue);
  }, [overview.stores, regionList]);

  const [localStore, setLocalStore] = useState<string>(() => {
    if (storeList.length === 1) return storeList[0];
    return storesInRegion[0]?.storeKey || 'ALL';
  });
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [coverDays, setCoverDays] = useState<number>(30);
  const [daysInput, setDaysInput] = useState<string>('30');
  const [onHandInput, setOnHandInput] = useState<string>('');
  const [search, setSearch] = useState('');
  const [trendFilter, setTrendFilter] = useState<'ALL' | ForecastTrendLabel>('ALL');
  const [data, setData] = useState<CoverDaysRequirementResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (storeList.length === 1) {
      setLocalStore(storeList[0]);
    } else if (
      localStore !== 'ALL' &&
      !storesInRegion.some((s) => s.storeKey === localStore)
    ) {
      setLocalStore(storesInRegion[0]?.storeKey || 'ALL');
    }
  }, [regionKey, storeKey, storeList, storesInRegion, localStore]);

  useEffect(() => {
    if (initialProductId) {
      setSelectedProductId(initialProductId);
    }
  }, [initialProductId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(regionList, localStore === 'ALL' ? storeList : localStore, {
      startDate,
      endDate,
      includeIgnored: includeIgnored ? 'true' : undefined,
      productId: selectedProductId || undefined,
      coverDays,
      limit: 500,
    });
    apiJson<CoverDaysRequirementResponse>(`/api/analytics/cover-days${qs}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          if (res.selectedProduct && res.selectedProduct.productId !== selectedProductId) {
            setSelectedProductId(res.selectedProduct.productId);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [regionKey, storeKey, regionList, storeList, localStore, includeIgnored, selectedProductId, coverDays, startDate, endDate]);

  const applyCoverDays = (rawDays: number) => {
    const clamped = Math.round(Math.min(365, Math.max(1, rawDays)));
    setCoverDays(clamped);
    setDaysInput(String(clamped));
  };

  const handleDaysInputChange = (val: string) => {
    setDaysInput(val);
    const parsed = Number(val);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 365) {
      setCoverDays(Math.round(parsed));
    }
  };

  const handleDaysInputBlur = () => {
    const parsed = Number(daysInput);
    if (!Number.isFinite(parsed) || parsed < 1) {
      applyCoverDays(30);
    } else {
      applyCoverDays(parsed);
    }
  };

  const filteredProducts = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (defaultCategory !== 'ALL' && p.category !== defaultCategory) return false;
      if (defaultSubCategory !== 'ALL' && p.subCategory !== defaultSubCategory) return false;
      if (trendFilter !== 'ALL' && p.trend !== trendFilter) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [data, search, trendFilter, defaultCategory, defaultSubCategory]);

  const selected = data?.selectedProduct || null;

  const onHandNumeric = useMemo(() => {
    const parsed = Number(onHandInput);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [onHandInput]);

  const netOrderCalc = useMemo(() => {
    if (!selected) return null;
    const adjustedDailyRate = selected.dailyAvgQty * selected.trendFactor;
    const currentCoverDays = adjustedDailyRate > 0 ? onHandNumeric / adjustedDailyRate : 0;
    const rawNet = Math.max(0, selected.recommendedOrderQty - onHandNumeric);
    const isDecimalUnit =
      selected.unit.toLowerCase().includes('kilo') ||
      selected.unit.toLowerCase() === 'kg' ||
      selected.unit.toLowerCase().includes('lit') ||
      selected.unit.toLowerCase().includes('gram');
    const netQtyToOrder = isDecimalUnit ? Number(rawNet.toFixed(2)) : Math.ceil(rawNet);
    const netOrderValue = netQtyToOrder * selected.avgPricePerUnit;
    return {
      currentCoverDays,
      netQtyToOrder,
      netOrderValue,
      isAlreadyCovered: onHandNumeric >= selected.recommendedOrderQty,
    };
  }, [selected, onHandNumeric]);

  const trendTextClass = (trend: ForecastTrendLabel) => {
    return PERF_CLASSES[classifyTrend(trend)].text;
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
        <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!data || data.products.length === 0) {
    return (
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-[#1C1C1A]">
          No product sales records found for the selected store scope.
        </p>
        <p className="text-xs text-[#5E5C56] mt-1">
          Select another store or adjust the global Region filter above.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Control Bar: Store, Product, and Cover Days Selector (Default 30 Days) */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-[#5E5C56] shrink-0" />
              <label htmlFor="cover-store-select" className="text-xs font-medium text-[#5E5C56]">
                Store:
              </label>
              <SearchableSelect
                id="cover-store-select"
                ariaLabel="Select store for cover days"
                value={localStore}
                onChange={(val) => {
                  setLocalStore(val);
                  setOnHandInput('');
                }}
                options={[
                  { value: 'ALL', label: `All Stores (${storesInRegion.length})` },
                  ...storesInRegion.map((s) => ({
                    value: s.storeKey,
                    label: s.storeName,
                    hint: s.region,
                  })),
                ]}
                searchPlaceholder="Search store..."
                variant="compact"
                className="w-[240px]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="cover-product-select" className="text-xs font-medium text-[#5E5C56]">
                Product:
              </label>
              <SearchableSelect
                id="cover-product-select"
                ariaLabel="Select product for cover days"
                value={selected?.productId || ''}
                onChange={(val) => {
                  setSelectedProductId(val);
                  setOnHandInput('');
                }}
                options={data.products.map((p) => ({
                  value: p.productId,
                  label: p.productName,
                  hint: p.category,
                }))}
                searchPlaceholder="Search product..."
                variant="compact"
                className="w-[270px]"
              />
            </div>
          </div>

          {/* Cover Days Controls: Presets + Custom Number Input */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5E5C56]">
              <CalendarRange className="w-4 h-4 perf-text-good shrink-0" />
              <span>Days to Stock For:</span>
            </div>

            <div className="inline-flex rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] p-0.5">
              {COVER_DAY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyCoverDays(preset)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    coverDays === preset
                      ? 'bg-[#15803D] text-white shadow-xs'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  {preset}d
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="custom-cover-days" className="sr-only">
                Custom cover days
              </label>
              <input
                id="custom-cover-days"
                type="number"
                min={1}
                max={365}
                value={daysInput}
                onChange={(e) => handleDaysInputChange(e.target.value)}
                onBlur={handleDaysInputBlur}
                className="w-20 px-2.5 py-1.5 text-sm font-mono tabular-nums font-semibold text-[#1C1C1A] bg-white border border-[#1C1C1A] rounded-lg text-center focus:outline-none"
              />
              <span className="text-xs text-[#5E5C56]">days</span>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Product Spotlight KPIs */}
      {selected && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="perf-card-good rounded-xl p-4 card-interactive">
            <div className="text-xs font-semibold perf-text-good">
              Qty Needed ({data.coverDays} Days)
            </div>
            <div className="text-2xl font-mono tabular-nums font-bold perf-text-good mt-1">
              {formatQuantity(selected.recommendedOrderQty, selected.unit)}
            </div>
            <div className="text-xs text-[#5E5C56] mt-1 font-mono tabular-nums">
              Normal pace ({data.coverDays}d): {formatQuantity(selected.baseRequiredQty, selected.unit)}
            </div>
            <div className="text-xs text-[#5E5C56] mt-0.5">
              Includes +{selected.safetyBufferPct}% extra safety stock
            </div>
          </div>

          <div className={`${PERF_CLASSES[classifyTrend(selected.trend)].card} rounded-xl p-4 card-interactive`}>
            <div className="text-xs font-medium text-[#5E5C56]">Trend-Adjusted Need</div>
            <div className="text-2xl font-mono tabular-nums font-bold text-[#1C1C1A] mt-1">
              {formatQuantity(selected.performanceRequiredQty, selected.unit)}
            </div>
            <div className={`text-xs mt-1 font-semibold flex items-center gap-1 ${trendTextClass(selected.trend)}`}>
              {selected.trend === 'Growing' ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : selected.trend === 'Softening' ? (
                <ArrowDownRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
              <span>
                {friendlyTrendLabel(selected.trend)} ({selected.momentumPct >= 0 ? '+' : ''}
                {selected.momentumPct.toFixed(1)}% · {selected.trendFactor.toFixed(2)}× pace)
              </span>
            </div>
            <div className="text-xs text-[#5E5C56] mt-0.5 font-mono tabular-nums">
              Daily average: {formatQuantity(selected.dailyAvgQty, selected.unit)}/day
            </div>
          </div>

          <div className="perf-card-avg rounded-xl p-4 card-interactive">
            <div className="text-xs font-semibold perf-text-avg">Extra Safety Stock</div>
            <div className="text-2xl font-mono tabular-nums font-bold perf-text-avg mt-1">
              +{formatQuantity(selected.safetyBufferQty, selected.unit)}
            </div>
            <div className="text-xs text-[#5E5C56] mt-1 font-mono tabular-nums">
              +{selected.safetyBufferPct}% added for busy days
            </div>
            <div className="text-xs text-[#5E5C56] mt-0.5">
              Sold on {selected.activeSellingDays} of {selected.observedDays} days
            </div>
          </div>

          <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 card-interactive">
            <div className="text-xs font-medium text-[#5E5C56]">Est. Stock Value ({data.coverDays}d)</div>
            <div className="text-2xl font-mono tabular-nums font-bold text-[#1C1C1A] mt-1">
              {formatCurrency(selected.estimatedStockValue, currencySymbol)}
            </div>
            <div className="text-xs text-[#5E5C56] mt-1 font-mono tabular-nums">
              Avg price: {formatCurrencyExact(selected.avgPricePerUnit, currencySymbol)} / {selected.unit}
            </div>
            <div className="text-xs text-[#5E5C56] mt-0.5 font-mono tabular-nums">
              Past sales: {formatCurrency(selected.observedRevenue, currencySymbol)}
            </div>
          </div>
        </div>
      )}

      {/* Cover Days Ladder Chart + Current Stock On-Hand Calculator */}
      {selected && netOrderCalc && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Cover Days Scaling Ladder Chart */}
          <div className="lg:col-span-8 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  {selected.productName} — Stock Needed for Different Day Targets
                </h3>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  {selected.storeName} ({selected.region}) · {selected.category} · Highlighted bar
                  shows your {data.coverDays}-day target.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#5E5C56]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
                  Chosen ({data.coverDays}d)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B]" />
                  Other Day Targets
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#EAB308]" />
                  Safety Stock
                </span>
                <ExportXlsxButton
                  list="cover-days-ladder"
                  region={region}
                  store={localStore}
                  startDate={startDate}
                  endDate={endDate}
                  label="Download Graph"
                  extraParams={{
                    productId: selected.productId,
                    coverDays: data.coverDays,
                  }}
                />
              </div>
            </div>

            <div className="p-5 flex-1 min-h-[290px]">
              <ResponsiveContainer width="100%" height={270}>
                <BarChart
                  data={data.horizonLadder}
                  margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#1C1C1A', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: '#DDD9CE' }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5E5C56', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                    tickFormatter={(v: number) => formatNumber(v, v < 10 ? 1 : 0)}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as (typeof data.horizonLadder)[number];
                      return (
                        <div className="bg-white border border-[#C6C1B5] rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                          <div className="font-semibold text-[#1C1C1A]">
                            {row.days} Days {row.isSelected ? '(Chosen Target)' : ''}
                          </div>
                          <div className="flex justify-between gap-4 text-[#5E5C56]">
                            <span>Normal Daily Pace:</span>
                            <span className="font-mono tabular-nums text-[#1C1C1A]">
                              {formatQuantity(row.baseQty, selected.unit)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 text-[#5E5C56]">
                            <span>Trend-Adjusted:</span>
                            <span className="font-mono tabular-nums text-[#1C1C1A]">
                              {formatQuantity(row.performanceQty, selected.unit)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 text-[#B45309]">
                            <span>Safety Stock (+{selected.safetyBufferPct}%):</span>
                            <span className="font-mono tabular-nums">
                              +{formatQuantity(row.safetyBufferQty, selected.unit)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-[#EFECE5] font-semibold text-[#0F766E]">
                            <span>Total Needed:</span>
                            <span className="font-mono tabular-nums">
                              {formatQuantity(row.totalRequiredQty, selected.unit)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 text-[#5E5C56]">
                            <span>Est. Stock Value:</span>
                            <span className="font-mono tabular-nums">
                              {formatCurrency(row.estimatedValue, currencySymbol)}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="performanceQty"
                    stackId="cover"
                    maxBarSize={52}
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  >
                    {data.horizonLadder.map((entry) => (
                      <Cell
                        key={`perf-${entry.days}`}
                        fill={entry.isSelected ? PERF_HEX.good.solid : '#64748B'}
                      />
                    ))}
                  </Bar>
                  <Bar
                    dataKey="safetyBufferQty"
                    stackId="cover"
                    maxBarSize={52}
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  >
                    {data.horizonLadder.map((entry) => (
                      <Cell
                        key={`buf-${entry.days}`}
                        fill={PERF_HEX.avg.solid}
                        fillOpacity={entry.isSelected ? 0.9 : 0.65}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right: Current Stock On-Hand Calculator & Plain-English Basis */}
          <div className="lg:col-span-4 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                How Much to Order Now
              </h3>
            </div>

            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-3.5">
                <div>
                  <label
                    htmlFor="current-stock-input"
                    className="block text-xs font-medium text-[#5E5C56] mb-1.5"
                  >
                    Optional: Stock On Hand Now ({selected.unit})
                  </label>
                  <input
                    id="current-stock-input"
                    type="number"
                    min={0}
                    step="any"
                    value={onHandInput}
                    onChange={(e) => setOnHandInput(e.target.value)}
                    placeholder="0 (if checking full requirement)"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#1C1C1A] bg-[#FAF9F5] border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
                  />
                </div>

                <div className="divide-y divide-[#EFECE5] text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5E5C56]">Need for {data.coverDays}d (incl. safety)</span>
                    <span className="font-mono tabular-nums font-semibold text-[#1C1C1A]">
                      {formatQuantity(selected.recommendedOrderQty, selected.unit)}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5E5C56]">Current Stock Lasts</span>
                    <span className="font-mono tabular-nums font-medium text-[#1C1C1A]">
                      {netOrderCalc.currentCoverDays.toFixed(1)} days
                    </span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1C1C1A]">Qty to Order Now</span>
                    <span
                      className={`font-mono tabular-nums text-sm font-bold ${
                        netOrderCalc.isAlreadyCovered ? 'perf-text-good' : 'perf-text-bad'
                      }`}
                    >
                      {netOrderCalc.isAlreadyCovered
                        ? '0 (Enough Stock)'
                        : formatQuantity(netOrderCalc.netQtyToOrder, selected.unit)}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5E5C56]">Est. Order Value</span>
                    <span className="font-mono tabular-nums font-medium text-[#1C1C1A]">
                      {formatCurrency(netOrderCalc.netOrderValue, currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#EFECE5]">
                <div className="text-[11px] font-medium text-[#0F766E] mb-1">
                  How This Is Calculated
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">
                  {selected.replenishmentNote}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Store Cover Days Requirement Table */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              {data.coverDays}-Day Stock Plan — {data.selectedStoreName}
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              {formatNumber(data.summary.totalProducts)} products · Est. total stock value:{' '}
              <span className="font-mono tabular-nums font-medium text-[#1C1C1A]">
                {formatCurrency(data.summary.totalEstimatedValue, currencySymbol)}
              </span>{' '}
              · Click any row to see its days chart and order calculator.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product or category..."
                className="pl-8 pr-3 py-1 text-xs bg-white border border-[#C6C1B5] rounded-lg w-48 focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>

            <SearchableSelect
              ariaLabel="Filter by trend direction"
              value={trendFilter}
              onChange={(val) => setTrendFilter(val as 'ALL' | ForecastTrendLabel)}
              options={[
                { value: 'ALL', label: 'All Directions' },
                { value: 'Growing', label: `Going Up (${data.summary.growingCount})` },
                { value: 'Stable', label: `Steady (${data.summary.stableCount})` },
                { value: 'Softening', label: `Slowing Down (${data.summary.softeningCount})` },
              ]}
              searchPlaceholder="Search direction..."
              variant="compact"
              className="w-[175px]"
            />

            <ExportXlsxButton
              list="cover-days-requirement"
              region={regionList}
              store={localStore === 'ALL' ? storeList : localStore}
              startDate={startDate}
              endDate={endDate}
              label={`Download ${data.coverDays}d Sheet`}
              extraParams={{
                coverDays: data.coverDays,
                limit: 1000,
                includeIgnored: includeIgnored ? 'true' : undefined,
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-3 text-right">Past Qty Sold</th>
                <th className="py-2.5 px-3 text-right">Daily Avg</th>
                <th className="py-2.5 px-3 text-right">Direction</th>
                <th className="py-2.5 px-3 text-right">Normal ({data.coverDays}d)</th>
                <th className="py-2.5 px-3 text-right">Safety Stock</th>
                <th className="py-2.5 px-3 text-right">Qty Needed ({data.coverDays}d)</th>
                <th className="py-2.5 px-4 text-right">Est. Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {filteredProducts.map((p) => {
                const isSelected = selected?.productId === p.productId;
                const pTier = classifyTrend(p.trend);
                return (
                  <tr
                    key={`${p.storeKey}-${p.productId}`}
                    onClick={() => {
                      setSelectedProductId(p.productId);
                      setOnHandInput('');
                    }}
                    className={`cursor-pointer transition-colors ${PERF_CLASSES[pTier].row} ${
                      isSelected ? 'ring-1 ring-inset ring-[#15803D]' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C1C1A] flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${PERF_CLASSES[pTier].dot}`} />
                        <span>{p.productName}</span>
                        {isSelected && (
                          <span className="text-[10px] font-mono uppercase tracking-wider font-semibold perf-text-good">
                            Selected
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#5E5C56] pl-4">
                        {p.category} · {p.activeSellingDays}/{p.observedDays} selling days
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatQuantity(p.observedQuantity, p.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                      {formatQuantity(p.dailyAvgQty, p.unit)}/d
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold">
                      <span className={PERF_CLASSES[pTier].text}>
                        {friendlyTrendLabel(p.trend)} ({p.momentumPct >= 0 ? '+' : ''}
                        {p.momentumPct.toFixed(1)}%)
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatQuantity(p.baseRequiredQty, p.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold perf-text-avg">
                      +{p.safetyBufferPct}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold perf-text-good">
                      {formatQuantity(p.recommendedOrderQty, p.unit)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#1C1C1A]">
                      {formatCurrency(p.estimatedStockValue, currencySymbol)}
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
