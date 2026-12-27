import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Download,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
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
const INDIA_BOUNDS: L.LatLngBoundsExpression = [
  [6.8, 68.0],
  [35.6, 97.4],
];
type CalloutDensity = 'normal' | 'compact' | 'dense';

const INDIA_WEST_COAST: ReadonlyArray<readonly [number, number]> = [
  [35.5, 72.5],
  [31.5, 74.0],
  [27.0, 70.0],
  [23.5, 68.1],
  [20.5, 72.5],
  [16.0, 73.4],
  [12.5, 74.8],
  [8.0, 77.4],
];

const INDIA_EAST_COAST: ReadonlyArray<readonly [number, number]> = [
  [35.5, 78.8],
  [32.5, 79.8],
  [30.2, 81.2],
  [28.2, 84.4],
  [27.3, 88.2],
  [26.7, 96.2],
  [24.0, 95.0],
  [22.2, 89.2],
  [19.8, 86.2],
  [17.0, 82.6],
  [13.0, 80.3],
  [8.0, 77.6],
];

function interpolateCoastLng(
  lat: number,
  polyline: ReadonlyArray<readonly [number, number]>,
): number {
  if (lat >= polyline[0][0]) return polyline[0][1];
  const last = polyline[polyline.length - 1];
  if (lat <= last[0]) return last[1];
  for (let i = 0; i < polyline.length - 1; i++) {
    const [latA, lngA] = polyline[i];
    const [latB, lngB] = polyline[i + 1];
    if (lat <= latA && lat >= latB) {
      const span = latA - latB;
      const t = span === 0 ? 0 : (latA - lat) / span;
      return lngA + (lngB - lngA) * t;
    }
  }
  return last[1];
}

function indiaWestCoastLng(lat: number): number {
  return interpolateCoastLng(lat, INDIA_WEST_COAST);
}

function indiaEastCoastLng(lat: number): number {
  return interpolateCoastLng(lat, INDIA_EAST_COAST);
}

interface RegionCalloutLayout {
  region: MapRegionPoint;
  tier: 'good' | 'avg' | 'bad';
  side: 'left' | 'right';
  density: CalloutDensity;
  anchorX: number;
  anchorY: number;
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  edgeX: number;
  edgeY: number;
  elbowX: number;
}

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

function tierColorHex(tier: 'good' | 'avg' | 'bad', isDark: boolean): string {
  if (tier === 'good') return isDark ? '#4ade80' : '#16a34a';
  if (tier === 'avg') return isDark ? '#facc15' : '#ca8a04';
  return isDark ? '#f87171' : '#dc2626';
}

function distributeVerticalSlots(
  items: Array<{ desiredY: number; height: number }>,
  minY: number,
  maxY: number,
  gap: number,
): number[] {
  if (items.length === 0) return [];
  const positions = items.map((it) => it.desiredY - it.height / 2);

  // Forward pass: prevent overlap top -> bottom
  for (let i = 0; i < positions.length; i++) {
    if (positions[i] < minY) positions[i] = minY;
    if (i > 0) {
      const minAllowed = positions[i - 1] + items[i - 1].height + gap;
      if (positions[i] < minAllowed) positions[i] = minAllowed;
    }
  }

  // Backward pass: clamp bottom and push back up cleanly
  const lastIdx = positions.length - 1;
  const maxLast = maxY - items[lastIdx].height;
  if (positions[lastIdx] > maxLast) {
    positions[lastIdx] = Math.max(minY, maxLast);
  }
  for (let i = lastIdx - 1; i >= 0; i--) {
    const maxAllowed = positions[i + 1] - items[i].height - gap;
    if (positions[i] > maxAllowed) positions[i] = Math.max(minY, maxAllowed);
  }

  return positions;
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
  const [isMaximized, setIsMaximized] = useState(false);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [projectionTick, setProjectionTick] = useState(0);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const [data, setData] = useState<MapAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [clearing, setClearing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mapWrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const anchorMarkerMapRef = useRef<Map<string, L.Marker>>(new Map());
  const hasAutoFittedRef = useRef(false);
  const pendingFocusRegionRef = useRef<string | null>(null);
  const pendingFocusStoreRef = useRef<MapStorePoint | null>(null);
  const rafProjectionRef = useRef<number | null>(null);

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

  const fitIndiaView = useCallback((animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const size = map.getSize();
    const hasOuterMargins = size.x >= 760;
    const padX = hasOuterMargins ? Math.min(250, Math.round(size.x * 0.19)) : 24;
    const padTop = hasOuterMargins ? 68 : 28;
    const padBottom = hasOuterMargins ? 56 : 28;

    if (animate) {
      map.flyToBounds(INDIA_BOUNDS, {
        paddingTopLeft: [padX, padTop],
        paddingBottomRight: [padX, padBottom],
        maxZoom: hasOuterMargins ? 6 : 5,
        duration: 0.55,
      });
    } else {
      map.fitBounds(INDIA_BOUNDS, {
        paddingTopLeft: [padX, padTop],
        paddingBottomRight: [padX, padBottom],
        maxZoom: hasOuterMargins ? 6 : 5,
        animate: false,
      });
    }
  }, []);

  const fitAllVisible = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (effectiveLevel === 'regions') {
      fitIndiaView(true);
      return;
    }
    if (mappedStores.length === 0) return;
    if (mappedStores.length === 1) {
      const s = mappedStores[0];
      map.setView([s.latitude!, s.longitude!], 13, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(mappedStores.map((s) => [s.latitude!, s.longitude!] as [number, number]));
    map.fitBounds(bounds, { padding: [52, 52], maxZoom: 14, animate: true });
  }, [mappedStores, effectiveLevel, fitIndiaView]);

  const applyFocusRegion = useCallback(
    (regionName: string) => {
      const map = mapRef.current;
      if (!map) return;
      const inRegion = mappedStores.filter((s) => s.region === regionName);
      if (inRegion.length === 0) return;
      setHoveredRegion(null);
      if (inRegion.length === 1) {
        map.flyTo([inRegion[0].latitude!, inRegion[0].longitude!], 13, { duration: 0.65 });
      } else {
        const bounds = L.latLngBounds(inRegion.map((s) => [s.latitude!, s.longitude!] as [number, number]));
        map.flyToBounds(bounds, { padding: [64, 64], maxZoom: 14, duration: 0.65 });
      }
      if (viewMode === 'regions') {
        setViewMode('auto');
      }
    },
    [mappedStores, viewMode],
  );

  const focusRegion = useCallback(
    (regionName: string, autoMaximize = false) => {
      if (autoMaximize && !isMaximized) {
        pendingFocusRegionRef.current = regionName;
        setIsMaximized(true);
        return;
      }
      applyFocusRegion(regionName);
    },
    [isMaximized, applyFocusRegion],
  );

  const applyFocusStore = useCallback(
    (st: MapStorePoint) => {
      const map = mapRef.current;
      if (!map || st.latitude === null || st.longitude === null) return;
      if (viewMode === 'regions') setViewMode('stores');
      map.flyTo([st.latitude, st.longitude], Math.max(map.getZoom(), 14), { duration: 0.65 });
    },
    [viewMode],
  );

  const focusStore = useCallback(
    (st: MapStorePoint, autoMaximize = false) => {
      if (autoMaximize && !isMaximized) {
        pendingFocusStoreRef.current = st;
        setIsMaximized(true);
        return;
      }
      applyFocusStore(st);
    },
    [isMaximized, applyFocusStore],
  );

  const handleBackToIndia = useCallback(() => {
    setHoveredRegion(null);
    setViewMode('regions');
    window.setTimeout(() => {
      fitIndiaView(true);
    }, 30);
  }, [fitIndiaView]);

  // Escape key exits maximized view & locks background page scroll while maximized
  useEffect(() => {
    if (!isMaximized) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMaximized(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMaximized]);

  // Track container dimensions cleanly for responsive outer callout cards
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setContainerSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      setProjectionTick((t) => t + 1);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [data?.hasLocations, isMaximized]);

  // Schedule smooth callout re-projection during map moves/zooms
  const scheduleProjection = useCallback(() => {
    if (rafProjectionRef.current !== null) return;
    rafProjectionRef.current = window.requestAnimationFrame(() => {
      rafProjectionRef.current = null;
      setProjectionTick((t) => t + 1);
    });
  }, []);

  // Initialize Leaflet map once container mounts (interactive inline & maximized)
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [21.5, 79.0],
      zoom: 5,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: true,
      scrollWheelZoom: false,
      dragging: true,
      doubleClickZoom: true,
      boxZoom: true,
      keyboard: true,
      touchZoom: true,
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
      scheduleProjection();
    });
    map.on('move', scheduleProjection);
    map.on('zoom', scheduleProjection);
    map.on('resize', scheduleProjection);
    setCurrentZoom(map.getZoom());

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      scheduleProjection();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      if (rafProjectionRef.current !== null) {
        window.cancelAnimationFrame(rafProjectionRef.current);
        rafProjectionRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
      anchorMarkerMapRef.current.clear();
      hasAutoFittedRef.current = false;
    };
  }, [data?.hasLocations, scheduleProjection]);

  // Only capture wheel zoom when maximized so inline page scrolling stays smooth
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isMaximized) {
      map.scrollWheelZoom.enable();
    } else {
      map.scrollWheelZoom.disable();
      setHoveredRegion(null);
    }

    const t = window.setTimeout(() => {
      map.invalidateSize();
      const pendingReg = pendingFocusRegionRef.current;
      const pendingSt = pendingFocusStoreRef.current;
      if (pendingReg) {
        pendingFocusRegionRef.current = null;
        applyFocusRegion(pendingReg);
      } else if (pendingSt) {
        pendingFocusStoreRef.current = null;
        applyFocusStore(pendingSt);
      } else if (storeList.length === 1 && mappedStores.length === 1) {
        const s = mappedStores[0];
        map.setView([s.latitude!, s.longitude!], 13, { animate: false });
      } else if (effectiveLevel === 'regions') {
        fitIndiaView(false);
      }
      scheduleProjection();
    }, 80);

    return () => window.clearTimeout(t);
  }, [isMaximized, effectiveLevel, applyFocusRegion, applyFocusStore, fitIndiaView, mappedStores, storeList.length, scheduleProjection]);

  // Swap keyless free tile layers when theme or tileStyle changes (NO API key required)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!tileGroupRef.current) {
      tileGroupRef.current = L.layerGroup().addTo(map);
    }
    const group = tileGroupRef.current;
    group.clearLayers();

    const showReferenceLabels = effectiveLevel === 'stores';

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
      if (showReferenceLabels) {
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
          {
            maxNativeZoom: 16,
            maxZoom: 19,
            zIndex: 2,
          },
        ).addTo(group);
      }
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
      if (showReferenceLabels) {
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
          {
            maxNativeZoom: 16,
            maxZoom: 19,
            zIndex: 2,
          },
        ).addTo(group);
      }
    }

    // Ensure markers stay on top of reference labels
    if (markersLayerRef.current) {
      markersLayerRef.current.eachLayer((layer) => {
        if ('bringToFront' in layer && typeof layer.bringToFront === 'function') {
          layer.bringToFront();
        }
      });
    }
  }, [theme, tileStyle, effectiveLevel, data?.hasLocations]);

  // Auto-fit India once when coordinates first load or scope region/store changes
  useEffect(() => {
    hasAutoFittedRef.current = false;
  }, [regionKey, storeKey, data?.locationsSummary.fileName, data?.locationsSummary.validRows]);

  useEffect(() => {
    if (hasAutoFittedRef.current) return;
    if (!mapRef.current || mappedStores.length === 0) return;
    if (storeList.length === 1 && mappedStores.length === 1) {
      const s = mappedStores[0];
      mapRef.current.setView([s.latitude!, s.longitude!], 13, { animate: false });
    } else {
      fitIndiaView(false);
    }
    hasAutoFittedRef.current = true;
    scheduleProjection();
  }, [mappedStores, storeList.length, fitIndiaView, scheduleProjection]);

  // Sync hover state class onto Leaflet anchor dots so hovering an outer card pulses its dot
  useEffect(() => {
    anchorMarkerMapRef.current.forEach((marker, regName) => {
      const el = marker.getElement();
      if (!el) return;
      const wrap = el.querySelector('.pio-map-anchor-wrap');
      if (wrap) {
        wrap.classList.toggle('is-hovered', hoveredRegion === regName);
      }
    });
  }, [hoveredRegion]);

  // Render crisp Region Anchor Dots inside India OR Individual Store pins
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer || !data) return;

    layer.clearLayers();
    anchorMarkerMapRef.current.clear();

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
      const isNarrow = containerSize.width > 0 && containerSize.width < 760;
      const sortedByLng = [...mappedRegions].sort((a, b) => (a.longitude ?? 0) - (b.longitude ?? 0));
      const leftCount = Math.ceil(sortedByLng.length / 2);
      const leftSet = new Set(sortedByLng.slice(0, leftCount).map((r) => r.region));

      for (const r of mappedRegions) {
        const ratio = Math.max(0, Math.min(1, r.revenue / maxRev));
        const tier = classifyRatio(ratio);
        const regionLabel = escapeHtml(r.region);
        const revShort = compactMoney(r.revenue, currencySymbol);
        const isLeft = leftSet.has(r.region);

        const html = `
          <div class="pio-map-anchor-wrap pio-tier-${tier}">
            <span class="pio-map-anchor-ring"></span>
            <span class="pio-map-anchor-dot"></span>
            ${
              isNarrow
                ? `<span class="pio-map-mini-tag ${isLeft ? 'is-left' : ''}">${regionLabel} · ${escapeHtml(revShort)}</span>`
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

        const marker = L.marker([r.latitude!, r.longitude!], { icon }).addTo(layer);
        anchorMarkerMapRef.current.set(r.region, marker);

        marker.on('mouseover', () => setHoveredRegion(r.region));
        marker.on('mouseout', () =>
          setHoveredRegion((prev) => (prev === r.region ? null : prev)),
        );
        marker.on('click', () => {
          focusRegion(r.region, false);
        });
      }
      scheduleProjection();
    } else {
      const maxRev = Math.max(1, ...mappedStores.map((s) => s.revenue));
      for (const st of mappedStores) {
        const ratio = Math.max(0, Math.min(1, st.revenue / maxRev));
        const revShort = compactMoney(st.revenue, currencySymbol);
        const dotSize = Math.round(14 + ratio * 12);
        const showInlineLabel = mappedStores.length <= 220 || currentZoom >= 12;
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
  }, [data, effectiveLevel, mappedRegions, mappedStores, currencySymbol, focusRegion, containerSize.width, currentZoom, scheduleProjection]);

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

  // Compute live pixel-accurate outer callout positions hugging India's contour (both inline & maximized)
  const regionCallouts = useMemo<RegionCalloutLayout[]>(() => {
    const map = mapRef.current;
    if (
      effectiveLevel !== 'regions' ||
      !map ||
      mappedRegions.length === 0 ||
      containerSize.width < 760 ||
      containerSize.height < 360
    ) {
      return [];
    }
    // Dependency marker so projection updates smoothly on pan/zoom/resize
    void projectionTick;

    const maxRev = Math.max(1, ...mappedRegions.map((r) => r.revenue));
    const width = containerSize.width;
    const height = containerSize.height;
    const edgePad = 14;
    const topSafe = 68;
    const bottomSafe = 58;
    const coastGap = 20;

    type ProjectedEntry = {
      r: MapRegionPoint;
      ax: number;
      ay: number;
      lat: number;
      lng: number;
      spineLng: number;
      tier: 'good' | 'avg' | 'bad';
    };

    const leftItems: ProjectedEntry[] = [];
    const rightItems: ProjectedEntry[] = [];

    for (const r of mappedRegions) {
      const lat = r.latitude!;
      const lng = r.longitude!;
      const pt = map.latLngToContainerPoint([lat, lng]);
      const tier = classifyRatio(Math.max(0, Math.min(1, r.revenue / maxRev)));
      const spineLng = lat >= 25.5 ? 76.5 : 77.7;
      const entry: ProjectedEntry = { r, ax: pt.x, ay: pt.y, lat, lng, spineLng, tier };
      if (lng < spineLng) leftItems.push(entry);
      else rightItems.push(entry);
    }

    // Rebalance gracefully so neither side crowds as region count grows (15-25+ regions)
    while (leftItems.length - rightItems.length > 2) {
      leftItems.sort((a, b) => (b.lng - b.spineLng) - (a.lng - a.spineLng));
      const moved = leftItems.shift();
      if (!moved) break;
      rightItems.push(moved);
    }
    while (rightItems.length - leftItems.length > 2) {
      rightItems.sort((a, b) => (a.lng - a.spineLng) - (b.lng - b.spineLng));
      const moved = rightItems.shift();
      if (!moved) break;
      leftItems.push(moved);
    }

    // Strict top-to-bottom sort prevents leader lines from crossing
    leftItems.sort((a, b) => a.ay - b.ay);
    rightItems.sort((a, b) => a.ay - b.ay);

    const maxPerSide = Math.max(leftItems.length, rightItems.length);
    const availableHeight = Math.max(120, height - topSafe - bottomSafe);

    let density: CalloutDensity = maxPerSide <= 5 ? 'normal' : maxPerSide <= 8 ? 'compact' : 'dense';
    const dimsFor = (d: CalloutDensity) => {
      if (d === 'normal') {
        return { w: 196, h: isSpecificProductSelected ? 100 : 80, gap: 12 };
      }
      if (d === 'compact') {
        return { w: 176, h: isSpecificProductSelected ? 72 : 56, gap: 8 };
      }
      return { w: 158, h: 36, gap: 5 };
    };

    // Auto step down density if vertical room is tight on smaller laptop screens
    if (density === 'normal') {
      const d = dimsFor('normal');
      if (maxPerSide * d.h + Math.max(0, maxPerSide - 1) * d.gap > availableHeight) {
        density = 'compact';
      }
    }
    if (density === 'compact') {
      const d = dimsFor('compact');
      if (maxPerSide * d.h + Math.max(0, maxPerSide - 1) * d.gap > availableHeight) {
        density = 'dense';
      }
    }

    const { w: cardWidth, h: cardHeight, gap: vGap } = dimsFor(density);

    // Sample India's coastline across the card's vertical band so cards hug the border without overlapping
    const coastXForBand = (side: 'left' | 'right', cardY: number): number => {
      const sampleSteps = [0, 0.25, 0.5, 0.75, 1];
      let extreme = side === 'left' ? Infinity : -Infinity;
      for (const s of sampleSteps) {
        const sampleY = cardY + s * cardHeight;
        const sampleLat = map.containerPointToLatLng([width / 2, sampleY]).lat;
        const coastLng = side === 'left' ? indiaWestCoastLng(sampleLat) : indiaEastCoastLng(sampleLat);
        const coastX = map.latLngToContainerPoint([sampleLat, coastLng]).x;
        if (side === 'left') {
          if (coastX < extreme) extreme = coastX;
        } else {
          if (coastX > extreme) extreme = coastX;
        }
      }
      return extreme;
    };

    const layouts: RegionCalloutLayout[] = [];

    const leftSlots = distributeVerticalSlots(
      leftItems.map((it) => ({ desiredY: it.ay, height: cardHeight })),
      topSafe,
      height - bottomSafe,
      vGap,
    );
    leftItems.forEach((it, idx) => {
      const cardY = leftSlots[idx];
      const coastX = coastXForBand('left', cardY);
      const cardX = Math.max(edgePad, Math.min(width - cardWidth - edgePad, coastX - coastGap - cardWidth));
      const edgeX = cardX + cardWidth;
      const edgeY = cardY + cardHeight / 2;
      const elbowX = edgeX + Math.min(34, Math.max(12, (it.ax - edgeX) * 0.32));
      layouts.push({
        region: it.r,
        tier: it.tier,
        side: 'left',
        density,
        anchorX: it.ax,
        anchorY: it.ay,
        cardX,
        cardY,
        cardWidth,
        cardHeight,
        edgeX,
        edgeY,
        elbowX,
      });
    });

    const rightSlots = distributeVerticalSlots(
      rightItems.map((it) => ({ desiredY: it.ay, height: cardHeight })),
      topSafe,
      height - bottomSafe,
      vGap,
    );
    rightItems.forEach((it, idx) => {
      const cardY = rightSlots[idx];
      const coastX = coastXForBand('right', cardY);
      const cardX = Math.max(edgePad, Math.min(width - cardWidth - edgePad, coastX + coastGap));
      const edgeX = cardX;
      const edgeY = cardY + cardHeight / 2;
      const elbowX = edgeX - Math.min(34, Math.max(12, (edgeX - it.ax) * 0.32));
      layouts.push({
        region: it.r,
        tier: it.tier,
        side: 'right',
        density,
        anchorX: it.ax,
        anchorY: it.ay,
        cardX,
        cardY,
        cardWidth,
        cardHeight,
        edgeX,
        edgeY,
        elbowX,
      });
    });

    return layouts;
  }, [
    effectiveLevel,
    mappedRegions,
    containerSize.width,
    containerSize.height,
    projectionTick,
    isSpecificProductSelected,
  ]);

  const isDarkTheme = theme === 'dark';
  const showOuterCallouts = effectiveLevel === 'regions' && regionCallouts.length > 0;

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
                onClick={() => setIsMaximized(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#15803D] text-white hover:bg-[#166534] transition-colors cursor-pointer"
                title="Expand India map full screen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full Screen Map</span>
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

      {/* Full-Width Hero India Callout Map shown immediately on open */}
      <div className="space-y-4">
        {locSummary?.hasLocations ? (
          <>
            {/* Placeholder preserves page height when map is expanded full-screen */}
            {isMaximized && (
              <div className="w-full h-[600px] sm:h-[660px] xl:h-[720px] rounded-xl border border-dashed border-[#C6C1B5] bg-[#FAF9F5] flex flex-col items-center justify-center gap-2 text-xs text-[#5E5C56]">
                <Maximize2 className="w-5 h-5 perf-text-good" />
                <span>India map is open in full-screen view</span>
              </div>
            )}

            <section
              ref={mapWrapperRef}
              className={
                isMaximized
                  ? `fixed inset-0 z-[1000] overflow-hidden ${isDarkTheme ? 'bg-[#0a0a0a]' : 'bg-[#e8edf1]'}`
                  : `relative w-full h-[600px] sm:h-[660px] xl:h-[720px] rounded-xl border border-[#DDD9CE] overflow-hidden shadow-xs ${
                      isDarkTheme ? 'bg-[#0a0a0a]' : 'bg-[#eef2f5]'
                    }`
              }
            >
              <div
                ref={mapContainerRef}
                className="w-full h-full z-0 pio-leaflet-host"
              />

              {/* Live SVG Leader Lines connecting region dots inside India to outer cards */}
              {showOuterCallouts && (
                <svg
                  className="absolute inset-0 z-[410] w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  {regionCallouts.map((c) => {
                    const stroke = tierColorHex(c.tier, isDarkTheme);
                    const isHov = hoveredRegion === c.region.region;
                    const isDimmed = hoveredRegion !== null && !isHov;
                    const d = `M ${c.anchorX} ${c.anchorY} L ${c.elbowX} ${c.edgeY} L ${c.edgeX} ${c.edgeY}`;
                    return (
                      <g
                        key={c.region.region}
                        style={{
                          opacity: isDimmed ? 0.35 : 1,
                          transition: 'opacity 140ms ease',
                        }}
                      >
                        <path
                          d={d}
                          fill="none"
                          stroke={isDarkTheme ? '#000000' : '#ffffff'}
                          strokeWidth={isHov ? 5.5 : 4.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.9}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={isHov ? 3 : 2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx={c.edgeX}
                          cy={c.edgeY}
                          r={isHov ? 4.5 : 3.5}
                          fill={stroke}
                          stroke={isDarkTheme ? '#000000' : '#ffffff'}
                          strokeWidth={1.5}
                        />
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Outer Region Detail Cards hugging India's coastline contour */}
              {showOuterCallouts && (
                <div className="absolute inset-0 z-[420] pointer-events-none">
                  {regionCallouts.map((c) => {
                    const isHov = hoveredRegion === c.region.region;
                    const isDimmed = hoveredRegion !== null && !isHov;
                    const cls = PERF_CLASSES[c.tier];
                    const r = c.region;
                    const storeSummary = `${r.mappedStoreCount}${r.mappedStoreCount !== r.storeCount ? `/${r.storeCount}` : ''} stores`;
                    const fullTitle = `${r.region} · ${formatCurrency(r.revenue, currencySymbol)} · ${formatNumber(r.orders)} bills · ${storeSummary}${
                      isSpecificProductSelected ? ` · Qty ${formatProductQty(r.quantity)}` : ''
                    }`;

                    return (
                      <button
                        key={r.region}
                        type="button"
                        title={fullTitle}
                        onClick={() => focusRegion(r.region, false)}
                        onMouseEnter={() => setHoveredRegion(r.region)}
                        onMouseLeave={() =>
                          setHoveredRegion((prev) => (prev === r.region ? null : prev))
                        }
                        style={{
                          left: `${Math.round(c.cardX)}px`,
                          top: `${Math.round(c.cardY)}px`,
                          width: `${c.cardWidth}px`,
                          minHeight: `${c.cardHeight}px`,
                          opacity: isDimmed ? 0.52 : 1,
                        }}
                        className={`pio-callout-card pio-tier-${c.tier} is-side-${c.side} ${
                          c.density === 'compact' ? 'is-compact' : c.density === 'dense' ? 'is-dense' : ''
                        } ${isHov ? 'is-hovered' : ''}`}
                      >
                        {c.density === 'dense' ? (
                          <div className="flex items-center justify-between gap-1.5 h-[26px]">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cls.dot}`} />
                              <span className="pio-callout-title text-[11px] font-bold text-[#1C1C1A] truncate">
                                {r.region}
                              </span>
                            </span>
                            <span className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${cls.text}`}>
                              {compactMoney(r.revenue, currencySymbol)}
                            </span>
                          </div>
                        ) : c.density === 'compact' ? (
                          <>
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="pio-callout-title text-[11px] font-bold text-[#1C1C1A] truncate">
                                {r.region}
                              </span>
                              <span className={`text-xs font-mono font-bold tabular-nums shrink-0 ${cls.text}`}>
                                {compactMoney(r.revenue, currencySymbol)}
                              </span>
                            </div>
                            <div className="pio-callout-meta flex items-center justify-between gap-1.5 text-[10px] text-[#5E5C56] mt-0.5">
                              <span className="font-mono tabular-nums font-semibold">
                                {formatNumber(r.orders)} bills
                              </span>
                              <span className="font-mono tabular-nums">{storeSummary}</span>
                            </div>
                            {isSpecificProductSelected && (
                              <div className="text-[10px] font-mono font-bold perf-text-avg mt-0.5 truncate">
                                Qty: {formatProductQty(r.quantity)}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="pio-callout-title text-xs font-bold text-[#1C1C1A] truncate">
                                {r.region}
                              </span>
                              <span className={`w-2 h-2 rounded-full shrink-0 ${cls.dot}`} />
                            </div>
                            <div className={`text-base font-mono font-bold tabular-nums leading-tight mt-0.5 ${cls.text}`}>
                              {compactMoney(r.revenue, currencySymbol)}
                            </div>
                            <div className="pio-callout-meta flex items-center justify-between gap-2 text-[11px] text-[#5E5C56] mt-0.5">
                              <span className="font-mono tabular-nums font-semibold">
                                {formatNumber(r.orders)} bills
                              </span>
                              <span className="font-mono tabular-nums">{storeSummary}</span>
                            </div>
                            {isSpecificProductSelected && (
                              <div className="text-[11px] font-mono font-bold perf-text-avg mt-0.5">
                                Qty: {formatProductQty(r.quantity)}
                              </div>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {loading && (
                <div className="absolute top-14 right-3 z-[450] px-3 py-1.5 rounded-full bg-white/95 border border-[#C6C1B5] text-xs font-medium text-[#1C1C1A] shadow-sm inline-flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
                  <span>Updating…</span>
                </div>
              )}

              {/* Floating top controls bar (available both inline and maximized) */}
              <div className="absolute top-3 left-14 right-3 z-[460] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                  {effectiveLevel === 'stores' && (
                    <button
                      type="button"
                      onClick={handleBackToIndia}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold shadow-md hover:bg-[#166534] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to India</span>
                    </button>
                  )}

                  {isMaximized && (
                    <div className="inline-flex rounded-lg border border-[#C6C1B5] bg-white/95 p-0.5 text-xs shadow-md backdrop-blur-xs">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'regions', label: 'Regions' },
                          { id: 'stores', label: 'Stores' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            setViewMode(mode.id);
                            if (mode.id === 'regions') {
                              window.setTimeout(() => fitIndiaView(true), 20);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                            viewMode === mode.id
                              ? 'bg-[#15803D] text-white'
                              : 'text-[#5E5C56] hover:text-[#1C1C1A]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={fitAllVisible}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/95 border border-[#C6C1B5] text-[#1C1C1A] shadow-md hover:border-[#1C1C1A] cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{effectiveLevel === 'regions' ? 'Center India' : 'Fit Stores'}</span>
                  </button>

                  {isMaximized && (
                    <button
                      type="button"
                      onClick={() => setTileStyle((t) => (t === 'clean' ? 'street' : 'clean'))}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/95 border border-[#C6C1B5] text-[#1C1C1A] shadow-md hover:border-[#1C1C1A] cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{tileStyle === 'clean' ? 'Street Map' : 'Clean Map'}</span>
                    </button>
                  )}

                  {activeFilterSummary && (
                    <span className="px-2.5 py-1.5 rounded-lg bg-white/95 border border-[#16A34A]/50 text-[11px] font-semibold perf-text-good shadow-md max-w-[260px] truncate">
                      {activeFilterSummary}
                    </span>
                  )}
                </div>

                {isMaximized ? (
                  <button
                    type="button"
                    onClick={() => setIsMaximized(false)}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1C1C1A] text-white text-xs font-semibold shadow-lg hover:bg-[#33322E] cursor-pointer"
                    aria-label="Exit full-screen map"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Exit Full Map</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsMaximized(true)}
                    className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold shadow-md hover:bg-[#166534] cursor-pointer"
                    aria-label="Open full-screen India map"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Full Screen</span>
                  </button>
                )}
              </div>

              {/* Legend chip at bottom-left */}
              <div className="absolute bottom-3 left-3 z-[460] px-3 py-1.5 rounded-lg bg-white/95 border border-[#C6C1B5] text-[11px] shadow-md flex flex-wrap items-center gap-3 backdrop-blur-xs">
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
                <span className="text-[#5E5C56] hidden sm:inline">
                  · {effectiveLevel === 'regions'
                    ? 'Click any region dot or card to zoom into stores'
                    : isMaximized
                      ? 'Click any pin for details · Press Esc to exit'
                      : 'Click any store pin for details'}
                </span>
              </div>
            </section>
          </>
        ) : (
          <section className="bg-white border border-[#DDD9CE] rounded-xl p-10 text-center space-y-2 h-[320px] flex flex-col items-center justify-center">
            <MapPin className="w-8 h-8 text-[#5E5C56] mx-auto" />
            <div className="text-sm font-semibold text-[#1C1C1A]">
              Upload coordinates to display the India region callout map
            </div>
            <p className="text-xs text-[#5E5C56] max-w-md mx-auto">
              Download the pre-filled Template CSV above if you need a ready-to-fill list of all
              stores in your sales data.
            </p>
          </section>
        )}

        {/* Full-Width Region / Store Breakdown Directory Table below the map */}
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
                  ? 'Click any row to zoom the India map directly to that region or store.'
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

          <div className="overflow-x-auto max-h-[460px]">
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
                          onClick={() => {
                            if (r.latitude === null) return;
                            focusRegion(r.region, false);
                            mapWrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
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
                              <div className="w-16 h-1.5 rounded-full bg-black/5 overflow-hidden hidden sm:block">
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
                          onClick={() => {
                            if (!st.hasCoords) return;
                            focusStore(st, false);
                            mapWrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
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
                              <div className="w-16 h-1.5 rounded-full bg-black/5 overflow-hidden hidden sm:block">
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
    </div>
  );
}
