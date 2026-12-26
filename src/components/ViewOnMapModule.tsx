import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Download,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppThemeId,
  MapAnalyticsResponse,
  MapRegionPoint,
  MapStorePoint,
  WorkspaceOverview,
} from '../types/pio.ts';
import { apiJson, buildScopeQuery, formatCurrency, formatNumber, formatPct } from '../lib/format.ts';
import { isDefaultIgnoredCategory, multiCacheKey, toMultiList } from '../lib/filters.ts';
import { SearchableSelect } from './SearchableSelect.tsx';
import { SearchableMultiSelect } from './SearchableMultiSelect.tsx';
import { PERF_CLASSES, classifyRatio } from '../lib/performance.ts';

interface ViewOnMapModuleProps {
  overview: WorkspaceOverview | null;
  canEdit: boolean;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  includeIgnored?: boolean;
  theme: AppThemeId;
  defaultCategory?: string;
  defaultSubCategory?: string;
}

type ViewMode = 'auto' | 'regions' | 'stores';
type TileStyle = 'clean' | 'street';

const STORE_ZOOM_THRESHOLD = 9;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function compactMoney(value: number, currencySymbol: string): string {
  const abs = Math.abs(value);
  if (abs >= 1e7) return `${currencySymbol}${(value / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${currencySymbol}${(value / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${currencySymbol}${(value / 1e3).toFixed(1)}k`;
  return formatCurrency(value, currencySymbol);
}

export function ViewOnMapModule({
  overview,
  canEdit,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  includeIgnored = false,
  theme,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
}: ViewOnMapModuleProps) {
  const [categories, setCategories] = useState<string[]>(() =>
    defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : [],
  );
  const [subCategories, setSubCategories] = useState<string[]>(() =>
    defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
  );
  const [productId, setProductId] = useState('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [tileStyle, setTileStyle] = useState<TileStyle>('clean');
  const [currentZoom, setCurrentZoom] = useState<number>(5);
  const [tableSearch, setTableSearch] = useState('');
  const [showUnmatchedPanel, setShowUnmatchedPanel] = useState(false);

  const [data, setData] = useState<MapAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [clearing, setClearing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef(false);

  const regionKey = multiCacheKey(toMultiList(region));
  const storeList = useMemo(() => toMultiList(store), [store]);
  const storeKey = multiCacheKey(storeList);
  const catKey = multiCacheKey(categories);
  const subKey = multiCacheKey(subCategories);

  // Sync defaults if changed in Settings
  useEffect(() => {
    setCategories(defaultCategory && defaultCategory !== 'ALL' ? [defaultCategory] : []);
    setSubCategories(
      defaultSubCategory && defaultSubCategory !== 'ALL' ? [defaultSubCategory] : [],
    );
    setProductId('ALL');
  }, [defaultCategory, defaultSubCategory]);

  const fetchMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildScopeQuery(region, store, {
        startDate,
        endDate,
        category: categories,
        subCategory: subCategories,
        includeIgnored: includeIgnored ? 'true' : undefined,
        productId: productId !== 'ALL' ? productId : undefined,
      });
      const res = await apiJson<MapAnalyticsResponse>(`/api/map/analytics${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map data.');
    } finally {
      setLoading(false);
    }
  }, [regionKey, storeKey, startDate, endDate, catKey, subKey, includeIgnored, productId]);

  useEffect(() => {
    void fetchMapData();
  }, [fetchMapData]);

  // Determine whether Region bubbles or Store pins are shown right now
  const effectiveLevel: 'regions' | 'stores' = useMemo(() => {
    if (viewMode === 'regions') return 'regions';
    if (viewMode === 'stores') return 'stores';
    // If a single store is globally selected, always show individual store marker
    if (storeList.length === 1) return 'stores';
    return currentZoom >= STORE_ZOOM_THRESHOLD ? 'stores' : 'regions';
  }, [viewMode, storeList.length, currentZoom]);

  const mappedStores = useMemo(
    () => (data?.stores || []).filter((s) => s.hasCoords && s.latitude !== null && s.longitude !== null),
    [data?.stores],
  );

  const mappedRegions = useMemo(
    () => (data?.regions || []).filter((r) => r.latitude !== null && r.longitude !== null),
    [data?.regions],
  );

  const fitAllVisible = useCallback(() => {
    const map = mapRef.current;
    if (!map || mappedStores.length === 0) return;
    if (mappedStores.length === 1) {
      const s = mappedStores[0];
      map.setView([s.latitude!, s.longitude!], 13, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(mappedStores.map((s) => [s.latitude!, s.longitude!] as [number, number]));
    map.fitBounds(bounds, { padding: [52, 52], maxZoom: 14, animate: true });
  }, [mappedStores]);

  const focusRegion = useCallback(
    (regionName: string) => {
      const map = mapRef.current;
      if (!map) return;
      const inRegion = mappedStores.filter((s) => s.region === regionName);
      if (inRegion.length === 0) return;
      if (inRegion.length === 1) {
        map.flyTo([inRegion[0].latitude!, inRegion[0].longitude!], 13, { duration: 0.7 });
      } else {
        const bounds = L.latLngBounds(inRegion.map((s) => [s.latitude!, s.longitude!] as [number, number]));
        map.flyToBounds(bounds, { padding: [64, 64], maxZoom: 14, duration: 0.7 });
      }
      if (viewMode === 'regions') {
        setViewMode('auto');
      }
    },
    [mappedStores, viewMode],
  );

  const focusStore = useCallback((st: MapStorePoint) => {
    const map = mapRef.current;
    if (!map || st.latitude === null || st.longitude === null) return;
    if (viewMode === 'regions') setViewMode('stores');
    map.flyTo([st.latitude, st.longitude], Math.max(map.getZoom(), 14), { duration: 0.7 });
  }, [viewMode]);

  // Initialize Leaflet map once container mounts
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [20.5937, 78.9629], // India default center
      zoom: 5,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });
    setCurrentZoom(map.getZoom());

    // Keep tiles sized properly when layout finishes
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
      hasAutoFittedRef.current = false;
    };
  }, [data?.hasLocations]);

  // Swap keyless free tile layers when theme or tileStyle changes (NO API key required)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!tileGroupRef.current) {
      tileGroupRef.current = L.layerGroup().addTo(map);
    }
    const group = tileGroupRef.current;
    group.clearLayers();

    if (tileStyle === 'street') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(group);
    } else if (theme === 'dark') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 1,
        },
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 2,
        },
      ).addTo(group);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 1,
        },
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 2,
        },
      ).addTo(group);
    }

    // Ensure markers stay on top of reference labels
    if (markersLayerRef.current) {
      markersLayerRef.current.eachLayer((layer) => {
        if ('bringToFront' in layer && typeof layer.bringToFront === 'function') {
          layer.bringToFront();
        }
      });
    }
  }, [theme, tileStyle, data?.hasLocations]);

  // Auto-fit map once when coordinates first load or scope region/store changes
  useEffect(() => {
    hasAutoFittedRef.current = false;
  }, [region, store, data?.locationsSummary.fileName, data?.locationsSummary.validRows]);

  useEffect(() => {
    if (hasAutoFittedRef.current) return;
    if (!mapRef.current || mappedStores.length === 0) return;
    fitAllVisible();
    hasAutoFittedRef.current = true;
  }, [mappedStores, fitAllVisible]);

  // Render Region bubbles OR Individual Store pins whenever data / zoom level / filters change
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer || !data) return;

    layer.clearLayers();

    const isFiltered = data.filtersApplied.isItemFiltered;
    const isSpecificProduct = Boolean(
      data.filtersApplied.productId &&
        data.filtersApplied.productId !== 'ALL' &&
        data.filtersApplied.productName,
    );
    const productUnit = data.filtersApplied.productUnit || '';
    const formatQty = (q: number) =>
      `${formatNumber(q, Number.isInteger(q) ? 0 : q < 10 ? 2 : 1)}${productUnit ? ` ${productUnit}` : ''}`;
    const filterTitle =
      data.filtersApplied.productName ||
      (data.filtersApplied.subCategory !== 'ALL' ? data.filtersApplied.subCategory : '') ||
      (data.filtersApplied.category !== 'ALL' ? data.filtersApplied.category : '');
    const billsLabel = isFiltered ? 'Bills w/ item' : 'Bills';

    if (effectiveLevel === 'regions') {
      const maxRev = Math.max(1, ...mappedRegions.map((r) => r.revenue));
      for (const r of mappedRegions) {
        const ratio = Math.max(0, Math.min(1, r.revenue / maxRev));
        const tier = classifyRatio(ratio);
        const scaleClass =
          ratio >= 0.65
            ? 'pio-map-region-lg'
            : ratio >= 0.3
              ? 'pio-map-region-md'
              : 'pio-map-region-sm';
        const revShort = compactMoney(r.revenue, currencySymbol);
        const regionLabel = escapeHtml(r.region);
        const billsText = formatNumber(r.orders);
        const qtyText = formatQty(r.quantity);
        const storeText = `${r.mappedStoreCount}${r.mappedStoreCount !== r.storeCount ? `/${r.storeCount}` : ''} stores`;

        const html = `
          <div class="pio-map-region-pin ${scaleClass} pio-tier-${tier}">
            <div class="pio-map-region-card">
              <div class="pio-map-region-name">${regionLabel}</div>
              <div class="pio-map-region-rev">${escapeHtml(revShort)}</div>
              <div class="pio-map-region-meta">${escapeHtml(billsText)} bills</div>
              ${isSpecificProduct ? `<div class="pio-map-region-qty">Qty: ${escapeHtml(qtyText)}</div>` : ''}
              <div class="pio-map-region-sub">${escapeHtml(storeText)}</div>
            </div>
            <div class="pio-map-region-tip"></div>
          </div>
        `;

        const icon = L.divIcon({
          className: 'pio-map-divicon',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([r.latitude!, r.longitude!], { icon }).addTo(layer);
        marker.on('click', () => {
          focusRegion(r.region);
        });
        marker.bindTooltip(
          `<strong>${regionLabel}</strong><br/>Revenue: ${escapeHtml(formatCurrency(r.revenue, currencySymbol))}<br/>${billsLabel}: ${escapeHtml(billsText)}${isSpecificProduct ? `<br/>Quantity: ${escapeHtml(qtyText)}` : ''}<br/><em>Click to zoom into stores</em>`,
          { direction: 'top', offset: [0, isSpecificProduct ? -104 : -86], className: 'pio-map-tooltip' },
        );
      }
    } else {
      const maxRev = Math.max(1, ...mappedStores.map((s) => s.revenue));
      for (const st of mappedStores) {
        const ratio = Math.max(0, Math.min(1, st.revenue / maxRev));
        const revShort = compactMoney(st.revenue, currencySymbol);
        const dotSize = Math.round(14 + ratio * 12);
        const showInlineLabel = mappedStores.length <= 280;
        const intensityClass =
          st.revenue <= 0
            ? 'pio-map-store-zero'
            : ratio >= 0.6
              ? 'pio-map-store-high'
              : ratio >= 0.25
                ? 'pio-map-store-mid'
                : 'pio-map-store-low';

        const qtyText = formatQty(st.quantity);
        const statsLine = isSpecificProduct
          ? `${revShort} · ${qtyText} · ${formatNumber(st.orders)} bills`
          : `${revShort} · ${formatNumber(st.orders)} bills`;

        const html = `
          <div class="pio-map-store-pin ${intensityClass}">
            <span class="pio-map-store-dot" style="width:${dotSize}px;height:${dotSize}px;"></span>
            ${
              showInlineLabel
                ? `<span class="pio-map-store-label">
                     <span class="pio-map-store-title">${escapeHtml(st.storeName)}</span>
                     <span class="pio-map-store-stats">${escapeHtml(statsLine)}</span>
                   </span>`
                : ''
            }
          </div>
        `;

        const icon = L.divIcon({
          className: 'pio-map-divicon',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const popupHtml = `
          <div class="pio-map-popup-body">
            <div class="pio-map-popup-title">${escapeHtml(st.storeName)}</div>
            <div class="pio-map-popup-sub">${escapeHtml(st.region)}${st.storeCode ? ` · Code ${escapeHtml(st.storeCode)}` : ''}</div>
            ${filterTitle ? `<div class="pio-map-popup-filter">Filtered: ${escapeHtml(filterTitle)}</div>` : ''}
            <div class="pio-map-popup-grid">
              <div>
                <div class="pio-map-popup-k">Revenue</div>
                <div class="pio-map-popup-v">${escapeHtml(formatCurrency(st.revenue, currencySymbol))}</div>
              </div>
              <div>
                <div class="pio-map-popup-k">${escapeHtml(billsLabel)}</div>
                <div class="pio-map-popup-v">${escapeHtml(formatNumber(st.orders))}</div>
              </div>
              <div>
                <div class="pio-map-popup-k">Quantity</div>
                <div class="pio-map-popup-v">${escapeHtml(qtyText)}</div>
              </div>
              <div>
                <div class="pio-map-popup-k">Share</div>
                <div class="pio-map-popup-v">${escapeHtml(formatPct(st.sharePct, 1))}</div>
              </div>
            </div>
            <div class="pio-map-popup-coords">${st.latitude!.toFixed(5)}, ${st.longitude!.toFixed(5)}</div>
          </div>
        `;

        const marker = L.marker([st.latitude!, st.longitude!], { icon }).addTo(layer);
        marker.bindPopup(popupHtml, { className: 'pio-map-popup', closeButton: true, maxWidth: 280 });
      }
    }
  }, [data, effectiveLevel, mappedRegions, mappedStores, currencySymbol, focusRegion]);

  const handleUploadFile = async (file: File) => {
    setError(null);
    setUploadSuccess(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/map/upload', {
        method: 'POST',
        body: formData,
      });
      const payload = (await res.json()) as {
        error?: string;
        summary?: MapAnalyticsResponse['locationsSummary'];
      };
      if (!res.ok) {
        setError(payload.error || 'Failed to upload coordinates file.');
        return;
      }
      const s = payload.summary;
      setUploadSuccess(
        s
          ? `Loaded ${formatNumber(s.validRows)} coordinates from "${s.fileName}" (${formatNumber(s.matchedSalesStoreCount)}/${formatNumber(s.totalSalesStoreCount)} sales stores matched). Stock Management transfers now prioritize nearby stores.`
          : 'Store coordinates uploaded.',
      );
      hasAutoFittedRef.current = false;
      await fetchMapData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error uploading coordinates.');
    } finally {
      setUploading(false);
    }
  };

  const handleClearLocations = async () => {
    setClearing(true);
    setError(null);
    setUploadSuccess(null);
    try {
      await apiJson('/api/map/locations', { method: 'DELETE' });
      hasAutoFittedRef.current = false;
      await fetchMapData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear store coordinates.');
    } finally {
      setClearing(false);
    }
  };

  const categoryOptions = useMemo(
    () =>
      (data?.categories || overview?.categories || []).map((c) => {
        const ignored = isDefaultIgnoredCategory(c);
        return {
          value: c,
          label: c,
          badge: ignored ? 'Ignored by default' : undefined,
          muted: ignored,
        };
      }),
    [data?.categories, overview?.categories],
  );

  const subCategoryOptions = useMemo(
    () =>
      (data?.subCategories || overview?.subCategories || []).map((sc) => ({
        value: sc,
        label: sc,
      })),
    [data?.subCategories, overview?.subCategories],
  );

  const productOptions = useMemo(
    () => [
      { value: 'ALL', label: `All Products (${data?.products.length || 0})` },
      ...(data?.products || []).map((p) => ({
        value: p.productId,
        label: p.name,
        hint: `${p.category} · ${formatCurrency(p.revenue, currencySymbol)}`,
      })),
    ],
    [data?.products, currencySymbol],
  );

  const hasLocalFilter =
    categories.length > 0 || subCategories.length > 0 || productId !== 'ALL';
  const locSummary = data?.locationsSummary;

  const filteredTableRegions: MapRegionPoint[] = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = data?.regions || [];
    if (!q) return list;
    return list.filter((r) => r.region.toLowerCase().includes(q));
  }, [data?.regions, tableSearch]);

  const filteredTableStores: MapStorePoint[] = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = data?.stores || [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.storeName.toLowerCase().includes(q) ||
        s.storeCode.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q),
    );
  }, [data?.stores, tableSearch]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (productId !== 'ALL' && data?.filtersApplied.productName) {
      parts.push(`Product: ${data.filtersApplied.productName}`);
    } else {
      if (categories.length > 0) parts.push(`Category: ${categories.join(', ')}`);
      if (subCategories.length > 0) parts.push(`Sub-Category: ${subCategories.join(', ')}`);
    }
    return parts.join(' · ');
  }, [categories, subCategories, productId, data?.filtersApplied.productName]);

  const isSpecificProductSelected = Boolean(
    data?.filtersApplied.productId &&
      data.filtersApplied.productId !== 'ALL' &&
      data.filtersApplied.productName,
  );
  const selectedProductUnit = data?.filtersApplied.productUnit || '';
  const formatProductQty = useCallback(
    (q: number) =>
      `${formatNumber(q, Number.isInteger(q) ? 0 : q < 10 ? 2 : 1)}${selectedProductUnit ? ` ${selectedProductUnit}` : ''}`,
    [selectedProductUnit],
  );

  return (
    <div className="space-y-4">
      {/* Store Coordinates Upload & Status Strip */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#0F766E] shrink-0" />
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#1C1C1A]">
                Store Location Coordinates (Free OpenStreetMap)
              </h2>
            </div>
            {locSummary?.hasLocations ? (
              <p className="text-xs text-[#5E5C56]">
                Loaded <strong className="text-[#1C1C1A]">{locSummary.fileName}</strong> ·{' '}
                <strong className="text-[#1C1C1A]">{formatNumber(locSummary.validRows)}</strong>{' '}
                valid coordinates ·{' '}
                <strong className="text-[#0F766E]">
                  {formatNumber(locSummary.matchedSalesStoreCount)}/
                  {formatNumber(locSummary.totalSalesStoreCount)}
                </strong>{' '}
                sales stores matched.{' '}
                <span className="text-[#0F766E]">
                  Nearby-only internal transfers active in Stock Management.
                </span>
              </p>
            ) : (
              <p className="text-xs text-[#5E5C56]">
                Upload a CSV or Excel file with <strong>Store Name / Code</strong>,{' '}
                <strong>Latitude</strong>, and <strong>Longitude</strong> columns. No paid map API
                key is used. Uploading also limits <strong>Stock Management</strong> internal
                transfer suggestions to nearby stores only.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/map/template"
              download="store-coordinates-template.csv"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#FAF9F5] border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template CSV</span>
            </a>

            {canEdit && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1C1C1A] text-white hover:bg-[#33322E] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{locSummary?.hasLocations ? 'Replace Coordinates' : 'Upload Lat/Lng File'}</span>
                </button>
              </>
            )}

            {locSummary?.hasLocations && (
              <>
                <button
                  type="button"
                  onClick={() => setShowUnmatchedPanel((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
                >
                  <span>
                    {locSummary.missingSalesStores.length > 0
                      ? `${locSummary.missingSalesStores.length} Missing`
                      : 'Match Details'}
                  </span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={() => void handleClearLocations()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#C6C1B5] text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors disabled:opacity-50 cursor-pointer"
                    title="Remove uploaded store coordinates"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Drag-and-drop empty zone when no coordinates are uploaded yet */}
        {!locSummary?.hasLocations && canEdit && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleUploadFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`mt-4 rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-[#0F766E] bg-[#F0FDFA]'
                : 'border-[#C6C1B5] bg-[#FAF9F5] hover:border-[#1C1C1A]'
            }`}
          >
            <MapPin className="w-7 h-7 text-[#0F766E] mx-auto mb-2" />
            <div className="text-sm font-semibold text-[#1C1C1A]">
              Drop your store Latitude &amp; Longitude CSV / Excel file here
            </div>
            <div className="text-xs text-[#5E5C56] mt-1">
              Supports separate <code>Latitude</code> &amp; <code>Longitude</code> columns or a
              combined <code>Coordinates</code> column (e.g. <code>13.0850, 80.2101</code>).
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {uploadSuccess && (
          <div className="mt-3 flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{uploadSuccess}</span>
          </div>
        )}

        {showUnmatchedPanel && locSummary?.hasLocations && (
          <div className="mt-4 pt-3 border-t border-[#ECEAE2] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg bg-[#FAF9F5] border border-[#DDD9CE] p-3">
              <div className="font-semibold text-[#1C1C1A] mb-1.5">
                Sales Stores Missing Coordinates ({locSummary.missingSalesStores.length})
              </div>
              {locSummary.missingSalesStores.length === 0 ? (
                <div className="text-[#0F766E]">Every sales store has coordinates matched.</div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1 text-[#5E5C56]">
                  {locSummary.missingSalesStores.map((st) => (
                    <div key={st.storeKey} className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[#1C1C1A]">{st.storeName}</span>
                      <span className="font-mono text-[11px] shrink-0">
                        {st.region}
                        {st.storeCode ? ` · ${st.storeCode}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg bg-[#FAF9F5] border border-[#DDD9CE] p-3">
              <div className="font-semibold text-[#1C1C1A] mb-1.5">
                Uploaded Rows Not Matched to Sales ({locSummary.unmatchedUploadRows.length})
              </div>
              {locSummary.unmatchedUploadRows.length === 0 ? (
                <div className="text-[#0F766E]">All uploaded coordinates matched sales stores.</div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1 text-[#5E5C56]">
                  {locSummary.unmatchedUploadRows.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[#1C1C1A]">{r.storeName}</span>
                      <span className="font-mono text-[11px] shrink-0">
                        {r.latitude.toFixed(4)}, {r.longitude.toFixed(4)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Filters & KPI Summary Strip */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                Category
              </label>
              <SearchableMultiSelect
                ariaLabel="Filter map by Category"
                values={categories}
                onChange={(next) => {
                  setCategories(next);
                  setSubCategories([]);
                  setProductId('ALL');
                }}
                allLabel="All Categories"
                options={categoryOptions}
                searchPlaceholder="Search category…"
                className="min-w-[190px]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                Sub-Category
              </label>
              <SearchableMultiSelect
                ariaLabel="Filter map by Sub-Category"
                values={subCategories}
                onChange={(next) => {
                  setSubCategories(next);
                  setProductId('ALL');
                }}
                allLabel="All Sub-Categories"
                options={subCategoryOptions}
                searchPlaceholder="Search sub-category…"
                className="min-w-[190px]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                Specific Product
              </label>
              <SearchableSelect
                ariaLabel="Filter map by Product"
                value={productId}
                onChange={(next) => setProductId(next)}
                options={productOptions}
                searchPlaceholder="Search product name…"
                className="min-w-[230px] max-w-[300px]"
              />
            </div>

            {hasLocalFilter && (
              <button
                type="button"
                onClick={() => {
                  setCategories([]);
                  setSubCategories([]);
                  setProductId('ALL');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium bg-[#FAF9F5] border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#C6C1B5] bg-[#FAF9F5] p-0.5 text-xs">
              {(
                [
                  { id: 'auto', label: 'Auto by Zoom' },
                  { id: 'regions', label: 'Regions' },
                  { id: 'stores', label: 'Stores' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    viewMode === mode.id
                      ? 'bg-[#15803D] text-white shadow-xs'
                      : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTileStyle((t) => (t === 'clean' ? 'street' : 'clean'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
              title="Switch between clean map and street map"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{tileStyle === 'clean' ? 'Street Map' : 'Clean Map'}</span>
            </button>

            {mappedStores.length > 0 && (
              <button
                type="button"
                onClick={fitAllVisible}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
                title="Fit all stores in view"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fit All</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPIs */}
        <div
          className={`grid grid-cols-2 ${isSpecificProductSelected ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2.5 pt-1`}
        >
          <div className="rounded-lg perf-card-good px-3 py-2">
            <div className="text-[11px] font-semibold perf-text-good">
              {activeFilterSummary ? 'Filtered Revenue' : 'Total Revenue'}
            </div>
            <div className="text-base font-mono font-bold tabular-nums perf-text-good">
              {formatCurrency(data?.totals.revenue || 0, currencySymbol)}
            </div>
          </div>

          {isSpecificProductSelected && (
            <div className="rounded-lg perf-card-avg px-3 py-2">
              <div className="text-[11px] font-semibold perf-text-avg">Product Qty</div>
              <div className="text-base font-mono font-bold tabular-nums perf-text-avg">
                {formatProductQty(data?.totals.quantity || 0)}
              </div>
            </div>
          )}

          <div className="rounded-lg bg-[#FAF9F5] border border-[#ECEAE2] px-3 py-2">
            <div className="text-[11px] font-medium text-[#5E5C56]">
              {data?.filtersApplied.isItemFiltered ? 'Bills Containing Item' : 'No. of Bills'}
            </div>
            <div className="text-base font-mono font-bold tabular-nums text-[#1C1C1A]">
              {formatNumber(data?.totals.orders || 0)}
            </div>
          </div>

          <div
            className={`rounded-lg px-3 py-2 ${
              (data?.totals.mappedStores || 0) >= (data?.totals.stores || 1)
                ? 'perf-card-good'
                : (data?.totals.mappedStores || 0) > 0
                  ? 'perf-card-avg'
                  : 'perf-card-bad'
            }`}
          >
            <div className="text-[11px] font-medium text-[#5E5C56]">Mapped Stores</div>
            <div
              className={`text-base font-mono font-bold tabular-nums ${
                (data?.totals.mappedStores || 0) >= (data?.totals.stores || 1)
                  ? 'perf-text-good'
                  : (data?.totals.mappedStores || 0) > 0
                    ? 'perf-text-avg'
                    : 'perf-text-bad'
              }`}
            >
              {formatNumber(data?.totals.mappedStores || 0)}
              <span className="text-[#5E5C56] font-normal text-xs">
                {' '}
                / {formatNumber(data?.totals.stores || 0)}
              </span>
            </div>
          </div>

          <div className="rounded-lg bg-[#FAF9F5] border border-[#ECEAE2] px-3 py-2">
            <div className="text-[11px] font-medium text-[#5E5C56]">Current View</div>
            <div className="text-sm font-semibold text-[#1C1C1A] flex items-center gap-1.5 mt-0.5">
              <Navigation className="w-3.5 h-3.5 perf-text-good" />
              <span>
                {effectiveLevel === 'regions'
                  ? `Regions (${mappedRegions.length})`
                  : `Stores (${mappedStores.length})`}
              </span>
              {viewMode === 'auto' && (
                <span className="text-[11px] font-mono text-[#5E5C56] font-normal">
                  z{currentZoom}
                </span>
              )}
            </div>
          </div>
        </div>

        {activeFilterSummary && (
          <div className="text-xs text-[#0F766E] font-medium">
            {isSpecificProductSelected
              ? 'Showing revenue, quantity & bill count exclusively for: '
              : 'Showing revenue & bill count exclusively for: '}
            <strong>{activeFilterSummary}</strong>
          </div>
        )}
      </section>

      {/* Interactive Leaflet Map Canvas */}
      {locSummary?.hasLocations ? (
        <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden relative">
          <div
            ref={mapContainerRef}
            className="w-full h-[540px] sm:h-[600px] z-0 pio-leaflet-host"
          />

          {loading && (
            <div className="absolute top-3 right-3 z-[400] px-3 py-1.5 rounded-full bg-white/95 border border-[#C6C1B5] text-xs font-medium text-[#1C1C1A] shadow-sm inline-flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
              <span>Updating map…</span>
            </div>
          )}

          <div className="absolute top-3 left-14 z-[400] px-3 py-1.5 rounded-lg bg-white/95 border border-[#C6C1B5] text-[11px] shadow-sm flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold perf-text-good">
              <span className="w-2.5 h-2.5 rounded-full perf-dot-good" />
              Top Performers
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold perf-text-avg">
              <span className="w-2.5 h-2.5 rounded-full perf-dot-avg" />
              Average
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold perf-text-bad">
              <span className="w-2.5 h-2.5 rounded-full perf-dot-bad" />
              Needs Attention
            </span>
          </div>

          <div className="absolute bottom-3 left-3 z-[400] px-3 py-1.5 rounded-lg bg-white/95 border border-[#C6C1B5] text-[11px] text-[#5E5C56] shadow-sm">
            {effectiveLevel === 'regions' ? (
              <span>
                Click any <strong>region pin</strong> or zoom in (zoom {STORE_ZOOM_THRESHOLD}+)
                to inspect individual stores.
              </span>
            ) : (
              <span>
                Showing <strong>individual stores</strong>. Click any pin for details, or zoom out
                for region totals.
              </span>
            )}
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#DDD9CE] rounded-xl p-10 text-center space-y-2">
          <MapPin className="w-8 h-8 text-[#5E5C56] mx-auto" />
          <div className="text-sm font-semibold text-[#1C1C1A]">
            Upload your store latitude &amp; longitude file to display the interactive map
          </div>
          <p className="text-xs text-[#5E5C56] max-w-md mx-auto">
            Download the pre-filled Template CSV above if you need a ready-to-fill list of all
            stores currently in your sales data.
          </p>
        </section>
      )}

      {/* Region / Store Breakdown Directory Table */}
      <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#ECEAE2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#1C1C1A]">
              {effectiveLevel === 'regions'
                ? 'Region Revenue & Bill Summary'
                : 'Individual Store Revenue & Bill Summary'}
            </h3>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              {locSummary?.hasLocations
                ? 'Click any row to zoom straight to that location on the map.'
                : 'Revenue & bill totals are ready below — upload coordinates to plot them on the map.'}
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder={effectiveLevel === 'regions' ? 'Search region…' : 'Search store…'}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#C6C1B5] rounded-lg focus:outline-none focus:border-[#1C1C1A]"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          {effectiveLevel === 'regions' ? (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE]">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                  <th className="py-2.5 px-4">Region</th>
                  <th className="py-2.5 px-3 text-right">Stores Mapped</th>
                  <th className="py-2.5 px-3 text-right">
                    {activeFilterSummary ? 'Filtered Revenue' : 'Revenue'}
                  </th>
                  {isSpecificProductSelected && (
                    <th className="py-2.5 px-3 text-right">Quantity</th>
                  )}
                  <th className="py-2.5 px-3 text-right">No. of Bills</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE2] text-xs">
                {(() => {
                  const maxRev = Math.max(1, ...filteredTableRegions.map((x) => x.revenue));
                  return filteredTableRegions.map((r) => {
                    const ratio = r.revenue / maxRev;
                    const tier = classifyRatio(ratio);
                    const cls = PERF_CLASSES[tier];
                    return (
                      <tr
                        key={r.region}
                        onClick={() => focusRegion(r.region)}
                        className={`${cls.row} ${r.latitude !== null ? 'cursor-pointer' : 'opacity-70'}`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${cls.dot}`} />
                            <span className="font-semibold text-[#1C1C1A]">{r.region}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E5C56]">
                          {r.mappedStoreCount} / {r.storeCount}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${cls.text}`}>
                          {formatCurrency(r.revenue, currencySymbol)}
                        </td>
                        {isSpecificProductSelected && (
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold perf-text-avg">
                            {formatProductQty(r.quantity)}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                          {formatNumber(r.orders)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="inline-flex items-center justify-end gap-2">
                            <div className="w-12 h-1.5 rounded-full bg-black/5 overflow-hidden hidden sm:block">
                              <div
                                className={`h-full rounded-full ${cls.bar}`}
                                style={{ width: `${Math.max(6, Math.round(ratio * 100))}%` }}
                              />
                            </div>
                            <span className={`font-semibold ${cls.text}`}>{formatPct(r.sharePct, 1)}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#FAF9F5] border-b border-[#DDD9CE]">
                <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                  <th className="py-2.5 px-4">Store</th>
                  <th className="py-2.5 px-3">Region</th>
                  <th className="py-2.5 px-3 text-right">
                    {activeFilterSummary ? 'Filtered Revenue' : 'Revenue'}
                  </th>
                  {isSpecificProductSelected && (
                    <th className="py-2.5 px-3 text-right">Quantity</th>
                  )}
                  <th className="py-2.5 px-3 text-right">No. of Bills</th>
                  <th className="py-2.5 px-3 text-right">Share</th>
                  <th className="py-2.5 px-3 text-right">Map Pin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE2] text-xs">
                {(() => {
                  const maxRev = Math.max(1, ...filteredTableStores.map((x) => x.revenue));
                  return filteredTableStores.map((st) => {
                    const ratio = st.revenue / maxRev;
                    const tier = st.revenue <= 0 ? 'bad' : classifyRatio(ratio);
                    const cls = PERF_CLASSES[tier];
                    return (
                      <tr
                        key={st.storeKey}
                        onClick={() => st.hasCoords && focusStore(st)}
                        className={`${cls.row} ${st.hasCoords ? 'cursor-pointer' : 'opacity-70'}`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${cls.dot}`} />
                            <div className="font-semibold text-[#1C1C1A]">{st.storeName}</div>
                          </div>
                          {st.storeCode && (
                            <div className="text-[11px] font-mono text-[#5E5C56] pl-4">{st.storeCode}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#5E5C56]">{st.region}</td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${cls.text}`}>
                          {formatCurrency(st.revenue, currencySymbol)}
                        </td>
                        {isSpecificProductSelected && (
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold perf-text-avg">
                            {formatProductQty(st.quantity)}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                          {formatNumber(st.orders)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="inline-flex items-center justify-end gap-2">
                            <div className="w-12 h-1.5 rounded-full bg-black/5 overflow-hidden hidden sm:block">
                              <div
                                className={`h-full rounded-full ${cls.bar}`}
                                style={{ width: `${Math.max(4, Math.round(ratio * 100))}%` }}
                              />
                            </div>
                            <span className={`font-semibold ${cls.text}`}>{formatPct(st.sharePct, 1)}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {st.hasCoords ? (
                            <span className="text-[11px] font-semibold perf-text-good">Mapped</span>
                          ) : (
                            <span className="text-[11px] font-semibold perf-text-bad">Missing</span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
