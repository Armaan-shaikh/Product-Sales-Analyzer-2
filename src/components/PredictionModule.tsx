import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  CalendarDays,
  CalendarRange,
  Search,
  Store,
} from 'lucide-react';
import type {
  ForecastTrendLabel,
  PredictionResponse,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatCurrency,
  formatNumber,
  formatPct,
  formatQuantity,
  formatShortDate,
} from '../lib/format.ts';
import { isDefaultIgnoredCategory, toMultiList } from '../lib/filters.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import {
  PERF_CLASSES,
  PERF_HEX,
  classifyReliability,
  classifyTrend,
} from '../lib/performance.ts';

const FORECAST_DAY_PRESETS = [7, 15, 30, 45, 60, 90];

interface PredictionModuleProps {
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

export function PredictionModule({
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
}: PredictionModuleProps) {
  const regionList = useMemo(() => toMultiList(region), [region]);
  const storeList = useMemo(() => toMultiList(store), [store]);

  const storesInRegion = useMemo(() => {
    const list =
      regionList.length === 0
        ? overview.stores
        : overview.stores.filter((s) => regionList.includes(s.region));
    return [...list].sort((a, b) => b.revenue - a.revenue);
  }, [overview.stores, regionList]);

  const [localStores, setLocalStores] = useState<string[]>(() => storeList);
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [divisions, setDivisions] = useState<string[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [forecastDays, setForecastDays] = useState<number>(30);
  const [daysInput, setDaysInput] = useState<string>('30');
  const [metric, setMetric] = useState<'revenue' | 'quantity'>('revenue');
  const [search, setSearch] = useState('');
  const [trendFilter, setTrendFilter] = useState<'ALL' | ForecastTrendLabel>('ALL');
  const [data, setData] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
  }, [defaultCategory, defaultSubCategory]);

  const storeKeyStr = storeList.join('\x1e');
  useEffect(() => {
    setLocalStores(storeList);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKeyStr]);

  useEffect(() => {
    if (initialProductId) {
      setSelectedProductId(initialProductId);
    }
  }, [initialProductId]);

  const applyForecastDays = (days: number) => {
    const clamped = Math.max(1, Math.min(365, Math.round(days)));
    setForecastDays(clamped);
    setDaysInput(String(clamped));
  };

  const handleDaysInputChange = (raw: string) => {
    setDaysInput(raw);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 1 && num <= 365) {
      setForecastDays(Math.round(num));
    }
  };

  const handleDaysInputBlur = () => {
    const num = Number(daysInput);
    if (!Number.isFinite(num) || num < 1) {
      applyForecastDays(30);
    } else {
      applyForecastDays(num);
    }
  };

  const regionKey = regionList.join('\x1e');
  const localStoreKey = localStores.join('\x1e');
  const catKey = categories.join('\x1e');
  const subKey = subCategories.join('\x1e');
  const divKey = divisions.join('\x1e');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, localStores, {
      startDate,
      endDate,
      category: categories,
      subCategory: subCategories,
      division: divisions,
      includeIgnored,
      productId: selectedProductId || undefined,
      forecastDays,
      limit: 250,
    });
    apiJson<PredictionResponse>(`/api/analytics/prediction${qs}`)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey, localStoreKey, startDate, endDate, catKey, subKey, divKey, includeIgnored, selectedProductId, forecastDays]);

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
      (data?.products || []).map((p) => ({
        value: p.productId,
        label: p.productName,
        hint: p.category,
      })),
    [data?.products],
  );

  const trendOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Directions' },
      { value: 'Growing', label: 'Going Up Only' },
      { value: 'Stable', label: 'Steady Only' },
      { value: 'Softening', label: 'Slowing Down Only' },
    ],
    [],
  );

  const filteredProducts = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (trendFilter !== 'ALL' && p.trend !== trendFilter) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [data, search, trendFilter]);

  const chartSeriesData = useMemo(() => {
    if (!data) return [];
    const source =
      data.seriesForecastDays && data.seriesForecastDays.length > 0
        ? data.seriesForecastDays
        : data.series50Days;
    return source.map((pt) => {
      const hist = metric === 'revenue' ? pt.historicalRevenue : pt.historicalQuantity;
      const fcst = metric === 'revenue' ? pt.forecastRevenue : pt.forecastQuantity;
      const low = metric === 'revenue' ? pt.lowRevenue : pt.lowQuantity;
      const high = metric === 'revenue' ? pt.highRevenue : pt.highQuantity;
      return {
        date: pt.date,
        label: pt.label,
        phase: pt.phase,
        historical: hist,
        forecast: fcst,
        bandBase: low,
        bandRange: low != null && high != null ? Math.max(0, high - low) : null,
        low,
        high,
      };
    });
  }, [data, metric]);

  const selected = data?.selectedProduct || null;
  const explanation = data?.explanation || null;
  const breakdown = data?.analysisBreakdown || null;
  const activeDays = data?.forecastDays || forecastDays;

  const formatMetric = (val: number) =>
    metric === 'revenue'
      ? formatCurrency(val, currencySymbol)
      : formatQuantity(val, selected?.unit);

  const friendlyTrend = (trend: ForecastTrendLabel) => {
    if (trend === 'Growing') return 'Going Up';
    if (trend === 'Softening') return 'Slowing Down';
    return 'Steady';
  };

  const trendTier = (trend: ForecastTrendLabel) => classifyTrend(trend);

  const trendTextClass = (trend: ForecastTrendLabel) => {
    return PERF_CLASSES[trendTier(trend)].text;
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
          No sales records found for this store.
        </p>
        <p className="text-xs text-[#5E5C56] mt-1">
          Try picking another store or changing the Region filter above.
        </p>
      </div>
    );
  }

  const expectedRevenue = selected ? selected.forecastRevenue : 0;
  const expectedLow = selected ? selected.forecastRevenueLow : 0;
  const expectedHigh = selected ? selected.forecastRevenueHigh : 0;
  const expectedQty = selected ? selected.forecastQuantity : 0;
  const expectedQtyLow = selected?.forecastQuantityLow ?? expectedQty * 0.85;
  const expectedQtyHigh = selected?.forecastQuantityHigh ?? expectedQty * 1.15;
  const expectedOrders = selected ? selected.forecastOrders : 0;

  return (
    <div className="space-y-6">
      {/* Scope & Control Bar */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Store className="w-4 h-4 text-[#5E5C56] shrink-0" />
              <SearchableMultiSelect
                id="prediction-store-select"
                ariaLabel="Select stores"
                values={localStores}
                onChange={setLocalStores}
                options={storeOptions}
                allLabel={`All Stores (${storesInRegion.length})`}
                itemNoun="stores"
                searchPlaceholder="Search store..."
                variant="compact"
                className="min-w-[180px] max-w-[250px]"
              />
            </div>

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
              className="min-w-[150px] max-w-[220px]"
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
              className="min-w-[150px] max-w-[220px]"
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
              className="min-w-[135px] max-w-[200px]"
            />

            <div className="flex items-center gap-1.5">
              <SearchableSelect
                id="prediction-product-select"
                ariaLabel="Select product"
                value={selected?.productId || ''}
                onChange={setSelectedProductId}
                options={productOptions}
                searchPlaceholder="Search product..."
                variant="compact"
                className="min-w-[200px] max-w-[280px]"
              />
            </div>
          </div>

          <div className="inline-flex rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] p-0.5 self-start lg:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setMetric('revenue')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                metric === 'revenue'
                  ? 'bg-[#15803D] text-white shadow-xs'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              Value ({currencySymbol})
            </button>
            <button
              type="button"
              onClick={() => setMetric('quantity')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                metric === 'quantity'
                  ? 'bg-[#15803D] text-white shadow-xs'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              Quantity
            </button>
          </div>
        </div>

        {/* Forecast Days Bar (7d..90d + custom typed days) */}
        <div className="pt-3 border-t border-[#EFECE5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5E5C56]">
              <CalendarRange className="w-4 h-4 perf-text-good shrink-0" />
              <span>Predict For Next:</span>
            </div>

            <div className="inline-flex flex-wrap rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] p-0.5">
              {FORECAST_DAY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyForecastDays(preset)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    forecastDays === preset
                      ? 'bg-[#15803D] text-white shadow-xs'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  {preset}d
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="custom-forecast-days" className="sr-only">
                Type number of days
              </label>
              <input
                id="custom-forecast-days"
                type="number"
                min={1}
                max={365}
                value={daysInput}
                onChange={(e) => handleDaysInputChange(e.target.value)}
                onBlur={handleDaysInputBlur}
                className="w-20 px-2.5 py-1 text-sm font-mono tabular-nums font-semibold text-[#1C1C1A] bg-white border border-[#1C1C1A] rounded-lg text-center focus:outline-none"
              />
              <span className="text-xs text-[#5E5C56]">days (1–365)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Product Forecast KPI Strip — Sales Direction removed; 2-side Current vs Expected splits */}
      {selected && (() => {
        const sTrend = trendTier(selected.trend);
        const sRel = classifyReliability(selected.confidencePct);
        const sTrendCls = PERF_CLASSES[sTrend];
        const sRelCls = PERF_CLASSES[sRel];
        const curMinRev = selected.observedMinDailyRevenue ?? 0;
        const curAvgRev = selected.observedAvgDailyRevenue ?? selected.dailyBaselineRevenue;
        const curMaxRev = selected.observedMaxDailyRevenue ?? selected.dailyBaselineRevenue;
        const curMinQty = selected.observedMinDailyQuantity ?? 0;
        const curAvgQty = selected.observedAvgDailyQuantity ?? selected.dailyBaselineQuantity;
        const curMaxQty = selected.observedMaxDailyQuantity ?? selected.dailyBaselineQuantity;
        return (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* 2-Side Split Card: SALES (Current Min/Avg/Max | Expected Low/Expected/High) */}
            <div className={`xl:col-span-5 rounded-xl overflow-hidden border card-interactive ${sTrendCls.card}`}>
              <div className="px-4 py-2 border-b border-black/10 flex items-center justify-between gap-2 bg-white/40">
                <span className="text-xs font-bold uppercase tracking-wider text-[#1C1C1A]">
                  Sales Comparison (Next {activeDays} Days)
                </span>
                <span className="text-[11px] font-mono text-[#5E5C56]">
                  {formatNumber(expectedOrders)} est. bills
                </span>
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/10">
                <div className="p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                    Current Daily Sales
                  </div>
                  <div className="space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Min:</span>
                      <span className="font-semibold perf-text-bad">{formatCurrency(curMinRev, currencySymbol)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Avg:</span>
                      <span className="font-bold text-[#1C1C1A]">{formatCurrency(curAvgRev, currencySymbol)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Max:</span>
                      <span className="font-semibold perf-text-good">{formatCurrency(curMaxRev, currencySymbol)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 space-y-1.5">
                  <div className={`text-[11px] font-semibold uppercase tracking-wider ${sTrendCls.text}`}>
                    Expected ({activeDays}d)
                  </div>
                  <div className="space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Low:</span>
                      <span className="font-semibold text-[#5E5C56]">{formatCurrency(expectedLow, currencySymbol)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Exp:</span>
                      <span className={`font-bold text-sm ${sTrendCls.text}`}>{formatCurrency(expectedRevenue, currencySymbol)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">High:</span>
                      <span className="font-semibold perf-text-good">{formatCurrency(expectedHigh, currencySymbol)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2-Side Split Card: QUANTITY (Current Min/Avg/Max | Expected Low/Expected/High) */}
            <div className="xl:col-span-5 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden card-interactive">
              <div className="px-4 py-2 border-b border-[#EFECE5] flex items-center justify-between gap-2 bg-[#FAF9F5]">
                <span className="text-xs font-bold uppercase tracking-wider text-[#1C1C1A]">
                  Quantity Comparison (Next {activeDays} Days)
                </span>
                <span className="text-[11px] font-mono text-[#5E5C56]">
                  Unit: {selected.unit}
                </span>
              </div>
              <div className="grid grid-cols-2 divide-x divide-[#EFECE5]">
                <div className="p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                    Current Daily Qty
                  </div>
                  <div className="space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Min:</span>
                      <span className="font-semibold perf-text-bad">{formatQuantity(curMinQty, selected.unit)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Avg:</span>
                      <span className="font-bold text-[#1C1C1A]">{formatQuantity(curAvgQty, selected.unit)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Max:</span>
                      <span className="font-semibold perf-text-good">{formatQuantity(curMaxQty, selected.unit)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider perf-text-good">
                    Expected ({activeDays}d)
                  </div>
                  <div className="space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Low:</span>
                      <span className="font-semibold text-[#5E5C56]">{formatQuantity(expectedQtyLow, selected.unit)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">Exp:</span>
                      <span className="font-bold text-sm perf-text-good">{formatQuantity(expectedQty, selected.unit)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5E5C56] font-sans">High:</span>
                      <span className="font-semibold perf-text-good">{formatQuantity(expectedQtyHigh, selected.unit)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Reliability Card */}
            <div className={`xl:col-span-2 rounded-xl p-4 card-interactive flex flex-col justify-center ${sRelCls.card}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5E5C56]">
                Reliability
              </div>
              <div className={`text-2xl font-mono tabular-nums font-bold mt-1 ${sRelCls.text}`}>
                {selected.confidencePct}%
              </div>
              <div className={`text-xs font-semibold ${sRelCls.text}`}>
                {selected.confidenceLabel}
              </div>
              <div className="text-[11px] text-[#5E5C56] mt-1.5">
                {selected.activeSellingDays}/{selected.observedDays} days ·{' '}
                {formatNumber(selected.observedOrders)} bills
              </div>
            </div>
          </div>
        );
      })()}

      {/* Main Forecast Graph */}
      {selected && (
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                {selected.productName} — Past Sales &amp; Next {activeDays} Days Estimate
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                {selected.storeName} ({selected.region}) · {selected.category} · Unit:{' '}
                {selected.unit}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#5E5C56]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#1C1C1A] inline-block" />
                Past Daily Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-0.5 inline-block"
                  style={{ backgroundColor: PERF_HEX[trendTier(selected.trend)].solid }}
                />
                Next {activeDays} Days Estimate
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-2.5 inline-block rounded-xs border"
                  style={{
                    backgroundColor: `${PERF_HEX[trendTier(selected.trend)].solid}28`,
                    borderColor: `${PERF_HEX[trendTier(selected.trend)].solid}66`,
                  }}
                />
                Expected Low–High Range
              </span>
              <ExportXlsxButton
                list="prediction-chart"
                region={region}
                store={localStores}
                startDate={startDate}
                endDate={endDate}
                label="Download Graph"
                extraParams={{
                  productId: selected.productId,
                  forecastDays: activeDays,
                  metric,
                  category: categories,
                  subCategory: subCategories,
                  division: divisions,
                  includeIgnored,
                }}
              />
            </div>
          </div>

          <div className="p-5">
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartSeriesData}
                  margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE5" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#5E5C56' }}
                    tickLine={false}
                    axisLine={{ stroke: '#DDD9CE' }}
                    interval="preserveStartEnd"
                    minTickGap={28}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5E5C56', fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={false}
                    width={72}
                    tickFormatter={(v: number) =>
                      metric === 'revenue'
                        ? formatCurrency(v, currencySymbol)
                        : formatNumber(v, v < 10 ? 1 : 0)
                    }
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as (typeof chartSeriesData)[number];
                      return (
                        <div className="bg-white border border-[#C6C1B5] rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                          <div className="font-semibold text-[#1C1C1A] flex items-center gap-1.5">
                            <CalendarDays className="w-3.5 h-3.5 text-[#5E5C56]" />
                            <span>{formatShortDate(row.date)}</span>
                            <span className="text-[#5E5C56] font-normal">
                              ({row.phase === 'historical' ? 'Actual Sales' : 'Estimated'})
                            </span>
                          </div>
                          {row.historical != null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-[#5E5C56]">Actual Sales:</span>
                              <span className="font-mono tabular-nums font-semibold text-[#1C1C1A]">
                                {formatMetric(row.historical)}
                              </span>
                            </div>
                          )}
                          {row.forecast != null && (
                            <>
                              <div className="flex items-center justify-between gap-4">
                                <span className={trendTextClass(selected.trend)}>Expected:</span>
                                <span
                                  className={`font-mono tabular-nums font-semibold ${trendTextClass(selected.trend)}`}
                                >
                                  {formatMetric(row.forecast)}
                                </span>
                              </div>
                              {row.low != null && row.high != null && (
                                <div className="flex items-center justify-between gap-4 text-[#5E5C56]">
                                  <span>Low–High Range:</span>
                                  <span className="font-mono tabular-nums">
                                    {formatMetric(row.low)} – {formatMetric(row.high)}
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="bandBase"
                    stackId="band"
                    stroke="none"
                    fill="transparent"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="bandRange"
                    stackId="band"
                    stroke="none"
                    fill={PERF_HEX[trendTier(selected.trend)].solid}
                    fillOpacity={0.18}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="historical"
                    stroke="#1C1C1A"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    name="Past Sales"
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    stroke={PERF_HEX[trendTier(selected.trend)].solid}
                    strokeWidth={2.5}
                    dot={false}
                    connectNulls={false}
                    name="Estimated Sales"
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Simple English 5-Part Explanation: What, Why, When, How, What Will */}
      {selected && explanation && (
        <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1C1A]">
                Simple Summary — {selected.productName}
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                Easy explanation of how this product is selling and what to expect over the next{' '}
                {activeDays} days.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#EFECE5]">
            {[
              { code: '01', title: 'What', subtitle: 'How it is selling now', body: explanation.what },
              { code: '02', title: 'Why', subtitle: 'Why sales look like this', body: explanation.why },
              { code: '03', title: 'When', subtitle: 'Busiest days', body: explanation.when },
              { code: '04', title: 'How', subtitle: 'How we worked it out', body: explanation.how },
              {
                code: '05',
                title: 'What Next',
                subtitle: `Next ${activeDays} days`,
                body: explanation.whatWill,
              },
            ].map((item) => (
              <div key={item.code} className="p-4 flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#EFECE5] pb-2">
                  <span className="text-sm font-semibold text-[#1C1C1A]">{item.title}</span>
                  <span className="text-[11px] font-mono text-[#5E5C56]">{item.code}</span>
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wide perf-text-good">
                  {item.subtitle}
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Store-wide Forecast Summary & Interactive Product Table */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              All Products Prediction ({activeDays} Days) — {data.selectedStoreName}
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              {formatNumber(data.summary.totalProductsForecasted)} products ·{' '}
              <span className="perf-text-good font-semibold">
                {data.summary.growingCount} Going Up
              </span>{' '}
              ·{' '}
              <span className="perf-text-avg font-semibold">
                {data.summary.stableCount} Steady
              </span>{' '}
              ·{' '}
              <span className="perf-text-bad font-semibold">
                {data.summary.softeningCount} Slowing Down
              </span>{' '}
              · Click any row to see its chart and summary.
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
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg w-48 focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>

            <SearchableSelect
              ariaLabel="Filter by sales direction"
              value={trendFilter}
              onChange={(val) => setTrendFilter(val as 'ALL' | ForecastTrendLabel)}
              options={trendOptions}
              variant="compact"
              className="w-[160px]"
            />

            <ExportXlsxButton
              list="prediction-products"
              region={region}
              store={localStores}
              startDate={startDate}
              endDate={endDate}
              label="Download List (.xlsx)"
              extraParams={{
                forecastDays: activeDays,
                limit: 500,
                category: categories,
                subCategory: subCategories,
                division: divisions,
                includeIgnored,
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-3 text-right">Past Sales</th>
                <th className="py-2.5 px-3 text-right">Direction</th>
                <th className="py-2.5 px-3 text-right">Next {activeDays}d Sales</th>
                <th className="py-2.5 px-3 text-right">Next {activeDays}d Qty</th>
                <th className="py-2.5 px-3 text-right">Next {activeDays}d Bills</th>
                <th className="py-2.5 px-4 text-right">Reliability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {filteredProducts.map((p) => {
                const isSelected = selected?.productId === p.productId;
                const pTier = trendTier(p.trend);
                const rTier = classifyReliability(p.confidencePct);
                return (
                  <tr
                    key={`${p.storeKey}-${p.productId}`}
                    onClick={() => setSelectedProductId(p.productId)}
                    className={`cursor-pointer transition-colors ${
                      PERF_CLASSES[pTier].row
                    } ${isSelected ? 'ring-1 ring-inset ring-[#15803D]' : ''}`}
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
                        {p.category} · {p.unit}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatCurrency(p.observedRevenue, currencySymbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold">
                      <span className={PERF_CLASSES[pTier].text}>
                        {friendlyTrend(p.trend)} ({p.momentumPct >= 0 ? '+' : ''}
                        {p.momentumPct.toFixed(1)}%)
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${PERF_CLASSES[pTier].text}`}
                    >
                      {formatCurrency(p.forecastRevenue, currencySymbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatQuantity(p.forecastQuantity, p.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatNumber(p.forecastOrders)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold ${PERF_CLASSES[rTier].text}`}
                    >
                      {formatPct(p.confidencePct, 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Calculation & Thresholds Guide ("How This Prediction Was Worked Out") */}
      {selected && breakdown && (
        <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <Calculator className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  How Every Number Was Worked Out — {selected.productName}
                </h3>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  Exact score breakdown, scale, lowest/highest caps, and thresholds used to produce
                  the forecast above.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-[#5E5C56]">
              Based on {selected.observedDays} days of uploaded data
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* 1. Reliability % Step-by-Step Breakdown */}
            <div className="border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F5] border-b border-[#EFECE5] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#1C1C1A]">
                    1. How Reliability Reached {breakdown.reliability.finalPct}% (
                    {selected.confidenceLabel})
                  </div>
                  <div className="text-xs text-[#5E5C56] mt-0.5">
                    Every product starts at 42 base points, gains points for steady selling days and
                    bill count, and loses points if sales jump wildly up and down.
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums bg-white border border-[#DDD9CE] rounded-lg px-3 py-1.5 text-[#1C1C1A]">
                  Scale: {breakdown.reliability.scaleMin}% (Lowest) to {breakdown.reliability.scaleMax}
                  % (Highest)
                </div>
              </div>

              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-[#FAF9F5] border border-[#EFECE5] rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#5E5C56]">Starting Base</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-[#1C1C1A] mt-0.5">
                    +{breakdown.reliability.basePoints} pts
                  </div>
                  <div className="text-[11px] text-[#5E5C56] mt-1">Fixed starting score</div>
                </div>

                <div className="perf-card-good rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#5E5C56]">
                    Days Sold ({selected.activeSellingDays}/{selected.observedDays} days)
                  </div>
                  <div className="text-lg font-mono tabular-nums font-bold perf-text-good mt-0.5">
                    +{breakdown.reliability.coveragePoints.toFixed(1)} pts
                  </div>
                  <div className="text-[11px] text-[#5E5C56] mt-1">
                    Min 0 pts · Max +28 pts
                  </div>
                </div>

                <div className="perf-card-good rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#5E5C56]">
                    Bills Count ({formatNumber(selected.observedOrders)} bills)
                  </div>
                  <div className="text-lg font-mono tabular-nums font-bold perf-text-good mt-0.5">
                    +{breakdown.reliability.orderPoints.toFixed(1)} pts
                  </div>
                  <div className="text-[11px] text-[#5E5C56] mt-1">
                    Min 0 pts · Max +26 pts
                  </div>
                </div>

                <div className="perf-card-bad rounded-lg p-3">
                  <div className="text-[11px] font-medium text-[#5E5C56]">
                    Ups &amp; Downs Penalty
                  </div>
                  <div className="text-lg font-mono tabular-nums font-bold perf-text-bad mt-0.5">
                    −{breakdown.reliability.stabilityPenaltyPoints.toFixed(1)} pts
                  </div>
                  <div className="text-[11px] text-[#5E5C56] mt-1">
                    Min 0 pts · Max −11.2 pts
                  </div>
                </div>

                <div className={`${PERF_CLASSES[classifyReliability(breakdown.reliability.finalPct)].card} rounded-lg p-3`}>
                  <div className="text-[11px] font-semibold text-[#1C1C1A]">
                    Final Reliability Score
                  </div>
                  <div className={`text-lg font-mono tabular-nums font-bold mt-0.5 ${PERF_CLASSES[classifyReliability(breakdown.reliability.finalPct)].text}`}>
                    {breakdown.reliability.finalPct}%{' '}
                    <span className="text-xs font-sans font-normal text-[#5E5C56]">
                      (raw {breakdown.reliability.rawScore.toFixed(1)})
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5E5C56] mt-1">
                    Capped at {breakdown.reliability.scaleMin}%–{breakdown.reliability.scaleMax}%
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 bg-[#FAF9F5] border-t border-[#EFECE5] flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs text-[#5E5C56]">
                <span className="font-medium text-[#1C1C1A]">Reliability Thresholds:</span>
                <span>
                  <strong className="font-mono perf-text-good">
                    {breakdown.reliability.thresholds.highMin}%–{breakdown.reliability.scaleMax}%
                  </strong>{' '}
                  = High
                </span>
                <span>
                  <strong className="font-mono perf-text-avg">
                    {breakdown.reliability.thresholds.moderateMin}%–
                    {breakdown.reliability.thresholds.highMin - 1}%
                  </strong>{' '}
                  = Moderate
                </span>
                <span>
                  <strong className="font-mono perf-text-bad">
                    {breakdown.reliability.scaleMin}%–
                    {breakdown.reliability.thresholds.moderateMin - 1}%
                  </strong>{' '}
                  = Directional (rough guide)
                </span>
              </div>
            </div>

            {/* 2–5: Other 4 Calculation Parts in Plain English */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 2. Daily Pace & Tapered Trend */}
              <div className="border border-[#DDD9CE] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#1C1C1A]">
                    2. Daily Sales Pace &amp; Future Taper
                  </h4>
                  <span className="text-xs font-mono text-[#0F766E]">
                    {formatCurrency(selected.dailyBaselineRevenue, currencySymbol)}/day base
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">
                  Past daily average equals total past sales (
                  {formatCurrency(selected.observedRevenue, currencySymbol)}) divided by{' '}
                  {selected.observedDays} days. Future days follow the recent sales pace while
                  gently slowing down the trend each day (daily fade factor{' '}
                  <span className="font-mono font-medium">{breakdown.momentum.dampingFactor}</span>
                  ) so long estimates stay realistic.
                </p>
                <div className="pt-2 border-t border-[#EFECE5] grid grid-cols-2 gap-2 text-[11px] font-mono text-[#5E5C56]">
                  <div>Lowest multiplier: {breakdown.momentum.multiplierMin}× (−55%)</div>
                  <div>Highest multiplier: {breakdown.momentum.multiplierMax}× (+65%)</div>
                </div>
              </div>

              {/* 3. Sales Direction & Momentum Thresholds */}
              <div className="border border-[#DDD9CE] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#1C1C1A]">
                    3. How Sales Direction Was Picked
                  </h4>
                  <span className={`text-xs font-mono font-semibold ${trendTextClass(selected.trend)}`}>
                    {friendlyTrend(selected.trend)} ({breakdown.momentum.runRateDeltaPct >= 0 ? '+' : ''}
                    {breakdown.momentum.runRateDeltaPct.toFixed(1)}%)
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">
                  Each month is split into 5 six-day blocks (Days 1–6 up to 25–31) to measure
                  whether recent weeks sold faster or slower than earlier weeks (this item:{' '}
                  <span className="font-mono font-medium">
                    {breakdown.momentum.rawMomentumPct >= 0 ? '+' : ''}
                    {breakdown.momentum.rawMomentumPct}%
                  </span>
                  ). Then expected daily sales are compared against past daily sales.
                </p>
                <div className="pt-2 border-t border-[#EFECE5] space-y-1 text-[11px] text-[#5E5C56]">
                  <div className="font-mono">
                    Momentum cap: {breakdown.momentum.scaleMinPct}% (Lowest) to +
                    {breakdown.momentum.scaleMaxPct}% (Highest)
                  </div>
                  <div>
                    Thresholds:{' '}
                    <span className="font-mono font-semibold perf-text-good">
                      ≥ +{breakdown.momentum.directionThresholdPct}% Going Up
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono font-semibold perf-text-avg">
                      −{breakdown.momentum.directionThresholdPct}% to +
                      {breakdown.momentum.directionThresholdPct}% Steady
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono font-semibold perf-text-bad">
                      ≤ −{breakdown.momentum.directionThresholdPct}% Slowing Down
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Low-High Range Band */}
              <div className="border border-[#DDD9CE] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#1C1C1A]">
                    4. Low–High Range (±{breakdown.rangeBand.activeDaysBandPct}%)
                  </h4>
                  <span className="text-xs font-mono text-[#5E5C56]">
                    {formatCurrency(expectedLow, currencySymbol)} –{' '}
                    {formatCurrency(expectedHigh, currencySymbol)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">
                  Higher reliability gives a narrower range; lower reliability gives a wider cushion.
                  Starting from a 50-day spread of{' '}
                  <span className="font-mono font-medium">
                    ±{breakdown.rangeBand.base50dBandPct}%
                  </span>
                  , it adjusts smoothly for your selected{' '}
                  <span className="font-mono font-medium">{activeDays} days</span> using{' '}
                  <span className="font-mono">√({activeDays} ÷ 50)</span>.
                </p>
                <div className="pt-2 border-t border-[#EFECE5] grid grid-cols-2 gap-2 text-[11px] font-mono text-[#5E5C56]">
                  <div>
                    50d limits: ±{breakdown.rangeBand.base50dMinPct}% min · ±
                    {breakdown.rangeBand.base50dMaxPct}% max
                  </div>
                  <div>
                    Window limits: ±{breakdown.rangeBand.activeDaysMinPct}% min · ±
                    {breakdown.rangeBand.activeDaysMaxPct}% max
                  </div>
                </div>
              </div>

              {/* 5. Weekday Busy vs Quiet Pattern */}
              <div className="border border-[#DDD9CE] rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#1C1C1A]">
                    5. Busy vs Quiet Days of the Week
                  </h4>
                  <span className="text-xs font-mono text-[#5E5C56]">
                    {breakdown.weekdayPattern.peakDay} ({breakdown.weekdayPattern.peakMultiplier}×)
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#3A3935]">
                  Every day of the week gets its own multiplier based on your store&apos;s real
                  daily sales (busiest day here is{' '}
                  <strong>{breakdown.weekdayPattern.peakDay}</strong> at{' '}
                  <span className="font-mono font-medium">
                    {breakdown.weekdayPattern.peakMultiplier}×
                  </span>{' '}
                  average; quietest is <strong>{breakdown.weekdayPattern.quietDay}</strong> at{' '}
                  <span className="font-mono font-medium">
                    {breakdown.weekdayPattern.quietMultiplier}×
                  </span>
                  ).
                </p>
                <div className="pt-2 border-t border-[#EFECE5] grid grid-cols-2 gap-2 text-[11px] font-mono text-[#5E5C56]">
                  <div>Lowest day cap: {breakdown.weekdayPattern.capMin}× (−28%)</div>
                  <div>Highest day cap: {breakdown.weekdayPattern.capMax}× (+35%)</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
