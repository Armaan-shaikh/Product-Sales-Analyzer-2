import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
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
import { ChevronRight, Search, X } from 'lucide-react';
import type {
  ConcentrationResponse,
  ContributionResponse,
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

const BAR_COLORS = ['#1C1C1A', '#0F766E', '#475569', '#B45309', '#64748B', '#78716C'];

interface ContributionModuleProps {
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
  onSelectProduct: (productId: string) => void;
}

export function ProductContributionModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  onSelectProduct,
}: ContributionModuleProps) {
  const [data, setData] = useState<ContributionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'revenue' | 'quantity' | 'orders'>('revenue');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, { startDate, endDate, viewMode });
    apiJson<ContributionResponse>(`/api/analytics/contribution${qs}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [region, store, startDate, endDate, viewMode]);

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

  return (
    <div className="space-y-6">
      {/* Headline Contribution Insight Strip */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-[#5E5C56]">{data.scopeLabel}</div>
          <p className="text-base font-semibold text-[#1C1C1A]">{getProductHeadlineText()}</p>
        </div>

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
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === tab.id ? 'bg-[#1C1C1A] text-white' : 'text-[#5E5C56]'
              }`}
            >
              {tab.label}
            </button>
          ))}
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
              extraParams={{ viewMode }}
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
                <Bar dataKey={shareField} radius={[0, 4, 4, 0]} barSize={24}>
                  {data.byCategory.map((entry, index) => (
                    <Cell key={entry.name} fill={BAR_COLORS[index % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-[#EFECE5] space-y-2">
            {data.byCategory.map((cat) => {
              const catShare =
                viewMode === 'quantity'
                  ? cat.quantitySharePct
                  : viewMode === 'orders'
                    ? cat.ordersSharePct
                    : cat.revenueSharePct;
              return (
                <div key={cat.name} className="flex items-center justify-between text-xs">
                  <span className="text-[#1C1C1A] font-medium">
                    {cat.name}{' '}
                    <span className="text-[#5E5C56] font-normal">
                      ({cat.productCount} products)
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[#1C1C1A]">
                    {viewMode === 'orders'
                      ? `${formatNumber(cat.orders)} bills`
                      : viewMode === 'quantity'
                        ? formatNumber(cat.quantity, 1)
                        : formatCurrency(cat.revenue, currencySymbol)}{' '}
                    · {formatPct(catShare, 1)}
                  </span>
                </div>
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
              extraParams={{ viewMode }}
            />
          </div>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.bySubCategory.slice(0, 12)}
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
                <Bar dataKey={shareField} fill="#0F766E" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Product-Level Contribution Table */}
      <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Each Product&apos;s Share of Value, Quantity &amp; Bills
            </h3>
            <span className="text-xs font-mono text-[#5E5C56]">
              Total Sales: {formatCurrency(data.totalRevenue, currencySymbol)}
            </span>
          </div>
          <ExportXlsxButton
            list="contribution-products"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label="Download Full List"
            extraParams={{ viewMode }}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-3 text-right">Value</th>
                <th className="py-2.5 px-3 text-right">Value Share</th>
                <th className="py-2.5 px-4 w-36">Visual Share</th>
                <th className="py-2.5 px-3 text-right">Qty Share</th>
                <th className="py-2.5 px-3 text-right">No of Bills</th>
                <th className="py-2.5 px-3 text-right">Bills Share</th>
                <th className="py-2.5 px-4 text-right">Running Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {data.byProduct.slice(0, 100).map((p) => {
                const activeShare =
                  viewMode === 'quantity'
                    ? p.quantitySharePct
                    : viewMode === 'orders'
                      ? p.ordersSharePct
                      : p.revenueSharePct;
                return (
                  <tr
                    key={p.productId}
                    onClick={() => onSelectProduct(p.productId)}
                    className="hover:bg-[#FAF9F5] cursor-pointer"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C1C1A]">{p.name}</div>
                      <div className="text-xs text-[#5E5C56]">
                        {p.productId} · {formatQuantity(p.quantity, p.unit)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#5E5C56]">
                      {p.category} / {p.subCategory}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(p.revenue, currencySymbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1C1C1A]">
                      {formatPct(p.revenueSharePct, 2)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="w-full h-2 bg-[#EFECE5] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1C1C1A]"
                          style={{
                            width: `${Math.min(100, activeShare * 4)}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatPct(p.quantitySharePct, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#1C1C1A]">
                      {formatNumber(p.orders)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatPct(p.ordersSharePct, 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-[#5E5C56]">
                      {formatPct(p.cumulativeRevenuePct, 1)}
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

interface ConcentrationModuleProps {
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
  onOpenTopOfStore?: (topN: number) => void;
}

type ConcentrationTier = '50' | '80' | '90' | 'tail';

export function ProductConcentrationModule({
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  onOpenTopOfStore,
}: ConcentrationModuleProps) {
  const [data, setData] = useState<ConcentrationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTier, setSelectedTier] = useState<ConcentrationTier | null>(null);
  const [tierSearch, setTierSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = buildScopeQuery(region, store, { startDate, endDate });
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
  }, [region, store, startDate, endDate]);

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

  if (loading || !data) {
    return <div className="h-96 bg-white border border-[#DDD9CE] rounded-xl animate-pulse" />;
  }

  const tailCount = Math.max(0, data.totalProducts - data.productsFor90Pct);

  const tierTitles: Record<ConcentrationTier, { title: string; subtitle: string }> = {
    '50': {
      title: `Products Making 50% of Sales (${formatNumber(data.productsFor50Pct)} products)`,
      subtitle: 'Your highest-earning core products that bring in the first half of all sales',
    },
    '80': {
      title: `Products Making 80% of Sales (${formatNumber(data.productsFor80Pct)} products)`,
      subtitle: 'Main products that bring in 80% of total sales in this selection',
    },
    '90': {
      title: `Products Making 90% of Sales (${formatNumber(data.productsFor90Pct)} products)`,
      subtitle: 'Products that together bring in 90% of all sales',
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

  return (
    <div className="space-y-6">
      {/* KPI Dependency Summary (Click any card to see the complete product list) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => toggleTier('50')}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            selectedTier === '50'
              ? 'border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
              : 'border-[#DDD9CE] hover:border-[#1C1C1A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-[#5E5C56]">Products for 50% of Sales</div>
            <ChevronRight className="w-3.5 h-3.5 text-[#5E5C56]" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.productsFor50Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            out of {formatNumber(data.totalProducts)} products (
            {formatPct(data.totalProducts > 0 ? (data.productsFor50Pct / data.totalProducts) * 100 : 0, 1)})
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-2">
            Click to view full list
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('80')}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            selectedTier === '80'
              ? 'border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
              : 'border-[#DDD9CE] hover:border-[#1C1C1A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-[#5E5C56]">Products for 80% of Sales</div>
            <ChevronRight className="w-3.5 h-3.5 text-[#5E5C56]" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.productsFor80Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            {formatPct(data.totalProducts > 0 ? (data.productsFor80Pct / data.totalProducts) * 100 : 0, 1)} of products bring 80% of sales
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-2">
            Click to view full list
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('90')}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            selectedTier === '90'
              ? 'border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
              : 'border-[#DDD9CE] hover:border-[#1C1C1A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-[#5E5C56]">Products for 90% of Sales</div>
            <ChevronRight className="w-3.5 h-3.5 text-[#5E5C56]" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(data.productsFor90Pct)}
          </div>
          <div className="text-xs text-[#5E5C56] mt-0.5">
            Covers 90% of total sales in this scope
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-2">
            Click to view full list
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleTier('tail')}
          className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
            selectedTier === 'tail'
              ? 'border-[#1C1C1A] ring-2 ring-[#1C1C1A]/10'
              : 'border-[#DDD9CE] hover:border-[#1C1C1A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-[#5E5C56]">Remaining Products (Last 10%)</div>
            <ChevronRight className="w-3.5 h-3.5 text-[#5E5C56]" />
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
            {formatNumber(tailCount)}
          </div>
          <div className="text-xs text-[#0F766E] font-medium mt-0.5">
            Spread: {data.hhiLabel}
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-2">
            Click to view full list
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
                extraParams={{ tier: selectedTier }}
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
              How much of your total sales come from the top 10, 20, 30, 50, and 100 products
            </p>
          </div>
          <ExportXlsxButton
            list="concentration-buckets"
            region={region}
            store={store}
            startDate={startDate}
            endDate={endDate}
            label="Download List"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {data.topBuckets.map((b) => {
            const parsedCount = Number(b.label.match(/\d+/)?.[0]) || b.count || 10;
            return (
              <button
                key={b.label}
                type="button"
                onClick={() => onOpenTopOfStore?.(parsedCount)}
                className="text-left p-3.5 rounded-lg bg-[#FAF9F5] border border-[#DDD9CE] hover:border-[#1C1C1A] hover:bg-[#EFECE5]/65 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="text-xs font-medium text-[#5E5C56]">{b.label}</div>
                  <ChevronRight className="w-3.5 h-3.5 text-[#5E5C56] group-hover:text-[#1C1C1A] transition-colors" />
                </div>
                <div className="text-xl font-mono tabular-nums font-semibold text-[#1C1C1A] mt-1">
                  {formatPct(b.revenueSharePct, 1)}
                </div>
                <div className="w-full h-1.5 bg-[#DDD9CE] rounded-full overflow-hidden my-2">
                  <div
                    className="h-full bg-[#1C1C1A]"
                    style={{ width: `${Math.min(100, b.revenueSharePct)}%` }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                  {formatCurrency(b.revenue, currencySymbol)}
                </div>
                <div className="text-[11px] font-medium text-[#0F766E] mt-2">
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
              <span className="text-xs text-[#5E5C56]">80% sales line marked</span>
            </div>
            <ExportXlsxButton
              list="concentration-pareto"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
            />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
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
                <ReferenceLine y={80} stroke="#B45309" strokeDasharray="4 4" />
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
                  stroke="#1C1C1A"
                  fill="#1C1C1A"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeQuantityPct"
                  stroke="#0F766E"
                  fill="none"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DDD9CE] bg-[#FAF9F5] flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Top Seller Share Within Each Category
            </h3>
            <ExportXlsxButton
              list="concentration-categories"
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              label="Download List"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#DDD9CE] text-xs font-medium text-[#5E5C56] bg-[#FAF9F5]">
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-3 text-right">Products</th>
                  <th className="py-2.5 px-3 text-right">Top 5 %</th>
                  <th className="py-2.5 px-4 text-right">Top 10 %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {data.categoryConcentration.map((cat) => (
                  <tr key={cat.category} className="hover:bg-[#FAF9F5]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#1C1C1A]">{cat.category}</div>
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
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#1C1C1A]">
                      {formatPct(cat.top10SharePct, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
