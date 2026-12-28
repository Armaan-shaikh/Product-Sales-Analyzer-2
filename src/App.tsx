import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Box,
  CalendarClock,
  CalendarRange,
  Compass,
  Info,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  MoreVertical,
  PieChart,
  Scale,
  Settings,
  Share2,
  ShieldCheck,
  Store,
  Target,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type {
  AnalysisSettings,
  AppThemeId,
  IngestJob,
  ModuleId,
  WorkspaceOverview,
} from './types/pio.ts';
import { apiJson, buildScopeQuery, formatNumber, formatShortDate } from './lib/format.ts';
import { multiCacheKey } from './lib/filters.ts';
import { EmptyDataState } from './components/EmptyDataState.tsx';
import { InfoModal, ResetModal, SettingsModal, ShareModal } from './components/LayoutModals.tsx';
import { SearchableMultiSelect } from './components/SearchableMultiSelect.tsx';
import { DateRangePicker } from './components/DateRangePicker.tsx';
import { ImportModule, type UploadTransfer } from './components/ImportModule.tsx';
import { ProductInfoModule } from './components/ProductInfoModule.tsx';
import {
  ProductConcentrationModule,
  ProductContributionModule,
} from './components/ContributionConcentrationModules.tsx';
import {
  ProductComparisonModule,
  TopOfStoreModule,
} from './components/ComparisonTopStoreModules.tsx';
import {
  DataChecksModule,
  TimingAnalysisModule,
} from './components/PriceBasketTimingChecksModules.tsx';
import { PredictionModule } from './components/PredictionModule.tsx';
import { RecommendationModule } from './components/RecommendationModule.tsx';
import { CoverDaysModule } from './components/CoverDaysModule.tsx';
import { StockTransferModule } from './components/StockTransferModule.tsx';
import { ViewOnMapModule } from './components/ViewOnMapModule.tsx';
import { OverallReviewModule } from './components/OverallReviewModule.tsx';

const SIDEBAR_MODULES: Array<{
  id: ModuleId;
  label: string;
  icon: typeof Box;
}> = [
  { id: 'overall-review', label: 'Overall Review', icon: LayoutDashboard },
  { id: 'product-info', label: 'Product Info & Sales', icon: Box },
  { id: 'product-contribution', label: 'Product Contribution', icon: PieChart },
  { id: 'product-concentration', label: 'Product Concentration', icon: Target },
  { id: 'product-comparison', label: 'Product Assessment Comparison', icon: Scale },
  { id: 'top-of-store', label: 'Top of Each Store', icon: Store },
  { id: 'timing-analysis', label: 'Timing Analysis', icon: CalendarClock },
  { id: 'data-checks', label: 'Product Data Checks', icon: ShieldCheck },
  { id: 'prediction', label: 'Prediction', icon: TrendingUp },
  { id: 'recommendation', label: 'Recommendation', icon: Compass },
  { id: 'cover-days', label: 'Cover Days Requirement', icon: CalendarRange },
  { id: 'stock-transfer', label: 'Stock Management', icon: ArrowLeftRight },
  { id: 'view-on-map', label: 'View on Map', icon: MapIcon },
];

const MODULE_TITLES: Record<ModuleId, string> = {
  import: 'Import Data',
  'overall-review': 'Overall Review',
  'product-info': 'Product Info & Sales',
  'product-sales': 'Product Info & Sales',
  'product-contribution': 'Product Contribution',
  'product-concentration': 'Product Concentration',
  'product-comparison': 'Product Assessment Comparison',
  'top-of-store': 'Top of Each Store',
  'timing-analysis': 'Timing Analysis',
  'data-checks': 'Product Data Checks',
  prediction: 'Sales Prediction',
  recommendation: 'Stock Recommendation',
  'cover-days': 'Cover Days Requirement',
  'stock-transfer': 'Stock Management',
  'view-on-map': 'View on Map',
};

const MAX_CLIENT_FILE_BYTES = 300 * 1024 * 1024;
const CHUNK_THRESHOLD_BYTES = 4 * 1024 * 1024;
const SETTINGS_STORAGE_KEY = 'pio_analyser_settings_v1';
const VALID_THEMES = new Set<AppThemeId>(['paper', 'ocean', 'dark', 'glass']);

const DEFAULT_SETTINGS: AnalysisSettings = {
  currencySymbol: '₹',
  defaultTopN: 25,
  defaultBottomN: 15,
  discountOutlierThresholdPct: 25,
  flagScientificBarcodes: true,
  theme: 'paper',
  defaultRegion: 'ALL',
  defaultStore: 'ALL',
  defaultCategory: 'ALL',
  defaultSubCategory: 'ALL',
};

function loadInitialSettings(): AnalysisSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AnalysisSettings>;
    const theme = parsed.theme && VALID_THEMES.has(parsed.theme) ? parsed.theme : 'paper';
    return {
      currencySymbol:
        typeof parsed.currencySymbol === 'string' && parsed.currencySymbol.trim()
          ? parsed.currencySymbol
          : '₹',
      defaultTopN:
        typeof parsed.defaultTopN === 'number'
          ? Math.min(100, Math.max(10, parsed.defaultTopN))
          : 25,
      defaultBottomN:
        typeof parsed.defaultBottomN === 'number'
          ? Math.min(25, Math.max(5, parsed.defaultBottomN))
          : 15,
      discountOutlierThresholdPct:
        typeof parsed.discountOutlierThresholdPct === 'number'
          ? Math.min(60, Math.max(15, parsed.discountOutlierThresholdPct))
          : 25,
      flagScientificBarcodes:
        typeof parsed.flagScientificBarcodes === 'boolean' ? parsed.flagScientificBarcodes : true,
      theme,
      defaultRegion:
        typeof parsed.defaultRegion === 'string' && parsed.defaultRegion.trim()
          ? parsed.defaultRegion
          : 'ALL',
      defaultStore:
        typeof parsed.defaultStore === 'string' && parsed.defaultStore.trim()
          ? parsed.defaultStore
          : 'ALL',
      defaultCategory:
        typeof parsed.defaultCategory === 'string' && parsed.defaultCategory.trim()
          ? parsed.defaultCategory
          : 'ALL',
      defaultSubCategory:
        typeof parsed.defaultSubCategory === 'string' && parsed.defaultSubCategory.trim()
          ? parsed.defaultSubCategory
          : 'ALL',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function PioHexLogo({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      width={compact ? 52 : 74}
      height={compact ? 44 : 62}
      viewBox="0 0 88 74"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="DFH Eat Healthy Emblem"
      className="shrink-0"
    >
      <polygon points="44,4 80,17 80,57 44,70 8,57 8,17" fill="#FFFFFF" />
      <path
        d="M8 27V17L44 4L80 17V27"
        stroke="#1C1C1A"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 47V57L44 70L80 57V47"
        stroke="#1C1C1A"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M44 18C39 16 33 17 29 19C33 21.5 39 21.5 44 19Z"
        fill="#0F766E"
        fillOpacity="0.22"
        stroke="#0F766E"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M44 18C49 16 55 17 59 19C55 21.5 49 21.5 44 19Z"
        fill="#0F766E"
        fillOpacity="0.22"
        stroke="#0F766E"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M45 16.5C42 12.5 37.5 11.5 36.5 13C35.5 14.5 38.5 18 43 18.5"
        fill="#EFECE5"
        stroke="#1C1C1A"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M43 19.5C46 21 50.5 19.5 51.5 16.8C52 15.2 49.5 13.5 46.5 14.2C43.8 14.8 41.5 17.5 43 19.5Z"
        fill="#FFFFFF"
        stroke="#1C1C1A"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <text
        x="44"
        y="42.5"
        textAnchor="middle"
        fill="#1C1C1A"
        fontFamily="Georgia, 'Times New Roman', serif"
        fontWeight="900"
        fontSize="21"
        letterSpacing="1.2"
      >
        DFH
      </text>
      <text
        x="44"
        y="54"
        textAnchor="middle"
        fill="#5E5C56"
        fontFamily="Plus Jakarta Sans, DM Sans, sans-serif"
        fontWeight="700"
        fontSize="6.4"
        letterSpacing="1.2"
      >
        EAT HEALTHY
      </text>
    </svg>
  );
}

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('import');
  const [productInfoTab, setProductInfoTab] = useState<'info' | 'sales'>('info');
  const [settings, setSettings] = useState<AnalysisSettings>(() => loadInitialSettings());
  const [regions, setRegions] = useState<string[]>(() => {
    const def = loadInitialSettings().defaultRegion;
    return def && def !== 'ALL' ? [def] : [];
  });
  const [stores, setStores] = useState<string[]>(() => {
    const def = loadInitialSettings().defaultStore;
    return def && def !== 'ALL' ? [def] : [];
  });
  const [includeIgnored, setIncludeIgnored] = useState<boolean>(false);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [activeJobs, setActiveJobs] = useState<IngestJob[]>([]);
  const [uploadTransfers, setUploadTransfers] = useState<UploadTransfer[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isImportingInbox, setIsImportingInbox] = useState(false);
  const [inboxNotice, setInboxNotice] = useState<string | null>(null);
  const [dbRefreshNonce, setDbRefreshNonce] = useState(0);
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [focusedTopN, setFocusedTopN] = useState<{ count: number; nonce: number } | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [stockMounted, setStockMounted] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);

  const isViewer = overview?.canEdit === false;
  const canEdit = !isViewer;

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme || 'paper';
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // If saved default regions/stores are no longer in the loaded dataset, prune gracefully
  const regionsKey = multiCacheKey(regions);
  const storesKey = multiCacheKey(stores);

  useEffect(() => {
    if (!overview?.hasData) return;
    if (regions.length > 0) {
      const validRegs = regions.filter((r) => overview.regions.includes(r));
      if (validRegs.length !== regions.length) {
        setRegions(validRegs);
        setStores([]);
        return;
      }
    }
    if (stores.length > 0) {
      const validStores = stores.filter((st) => overview.stores.some((s) => s.storeKey === st));
      if (validStores.length !== stores.length) {
        setStores(validStores);
      }
    }
  }, [overview?.hasData, overview?.regions, overview?.stores, regionsKey, storesKey]);

  useEffect(() => {
    if (isViewer && activeModule === 'import') {
      setActiveModule('overall-review');
    }
  }, [isViewer, activeModule]);

  useEffect(() => {
    if (activeModule === 'stock-transfer') {
      setStockMounted(true);
    }
  }, [activeModule]);

  const refreshOverview = useCallback(
    async (
      regs: string[] = regions,
      sts: string[] = stores,
      sDate = startDate,
      eDate = endDate,
      incIgn = includeIgnored,
    ) => {
      try {
        const data = await apiJson<WorkspaceOverview>(
          `/api/overview${buildScopeQuery(regs, sts, {
            startDate: sDate,
            endDate: eDate,
            includeIgnored: incIgn ? 'true' : undefined,
          })}`,
        );
        setOverview(data);
      } catch {
        // keep existing state on transient error
      }
    },
    [regionsKey, storesKey, startDate, endDate, includeIgnored],
  );

  useEffect(() => {
    void refreshOverview(regions, stores, startDate, endDate, includeIgnored);
  }, [regionsKey, storesKey, startDate, endDate, includeIgnored, refreshOverview]);

  useEffect(() => {
    if (!isViewer || overview?.hasData) return;
    const timer = window.setInterval(() => {
      void refreshOverview(regions, stores, startDate, endDate, includeIgnored);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isViewer, overview?.hasData, regionsKey, storesKey, startDate, endDate, includeIgnored, refreshOverview]);

  // Poll running background jobs until completion
  useEffect(() => {
    const hasRunning = activeJobs.some(
      (j) =>
        j.status === 'queued' ||
        j.status === 'validating' ||
        j.status === 'parsing' ||
        j.status === 'aggregating',
    );
    if (!hasRunning) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await apiJson<{ jobs: IngestJob[] }>('/api/jobs');
        setActiveJobs(res.jobs);
        const stillRunning = res.jobs.some(
          (j) =>
            j.status === 'queued' ||
            j.status === 'validating' ||
            j.status === 'parsing' ||
            j.status === 'aggregating',
        );
        if (!stillRunning) {
          setIsLoadingSample(false);
          setIsImportingInbox(false);
          setDbRefreshNonce((n) => n + 1);
          void refreshOverview(regions, stores, startDate, endDate, includeIgnored);
        }
      } catch {
        // retry next tick
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [activeJobs, regionsKey, storesKey, startDate, endDate, includeIgnored, refreshOverview]);

  const uploadLargeFileChunked = async (file: File) => {
    const transferId = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setUploadTransfers((prev) => [
      {
        id: transferId,
        fileName: file.name,
        totalBytes: file.size,
        uploadedBytes: 0,
        chunkIndex: 0,
        totalChunks: Math.max(1, Math.ceil(file.size / CHUNK_THRESHOLD_BYTES)),
      },
      ...prev,
    ]);

    let uploadId = '';
    try {
      const initPayload = await apiJson<{ uploadId: string; chunkSizeBytes: number }>(
        '/api/upload/init',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, totalSizeBytes: file.size }),
        },
      );
      uploadId = initPayload.uploadId;
      const chunkSize = initPayload.chunkSizeBytes || CHUNK_THRESHOLD_BYTES;
      const totalChunks = Math.ceil(file.size / chunkSize);

      let offset = 0;
      let chunkIndex = 0;
      while (offset < file.size) {
        const slice = file.slice(offset, Math.min(offset + chunkSize, file.size));
        const res = await fetch('/api/upload/chunk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-upload-id': uploadId,
            'x-chunk-index': String(chunkIndex),
          },
          body: slice,
        });
        if (!res.ok) {
          let errMsg = `Chunk upload failed (${res.status})`;
          try {
            const body = (await res.json()) as { error?: string };
            if (body.error) errMsg = body.error;
          } catch {
            // ignore
          }
          throw new Error(errMsg);
        }

        offset += slice.size;
        chunkIndex += 1;
        setUploadTransfers((prev) =>
          prev.map((t) =>
            t.id === transferId
              ? { ...t, uploadedBytes: offset, chunkIndex, totalChunks }
              : t,
          ),
        );
      }

      const completePayload = await apiJson<{ job: IngestJob }>('/api/upload/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId }),
      });

      setUploadTransfers((prev) => prev.filter((t) => t.id !== transferId));
      setActiveJobs((prev) => [completePayload.job, ...prev]);
    } catch (err) {
      setUploadTransfers((prev) => prev.filter((t) => t.id !== transferId));
      if (uploadId) {
        fetch('/api/upload/abort', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadId }),
        }).catch(() => {});
      }
      throw err;
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    setUploadError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const oversized = files.find((f) => f.size > MAX_CLIENT_FILE_BYTES);
    if (oversized) {
      setUploadError(
        `"${oversized.name}" exceeds the 300 MB per-file limit.`,
      );
      return;
    }

    const smallFiles = files.filter((f) => f.size <= CHUNK_THRESHOLD_BYTES);
    const largeFiles = files.filter((f) => f.size > CHUNK_THRESHOLD_BYTES);

    try {
      if (smallFiles.length > 0) {
        const formData = new FormData();
        for (const f of smallFiles) {
          formData.append('files', f);
        }
        const res = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });
        const payload = (await res.json()) as { jobs?: IngestJob[]; error?: string };
        if (!res.ok) {
          setUploadError(payload.error || 'Upload failed.');
          return;
        }
        if (payload.jobs) {
          setActiveJobs((prev) => [...payload.jobs!, ...prev]);
        }
      }

      for (const lf of largeFiles) {
        await uploadLargeFileChunked(lf);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Network error during upload.');
    }
  };

  const handleLoadSample = async () => {
    setUploadError(null);
    setInboxNotice(null);
    setIsLoadingSample(true);
    try {
      const payload = await apiJson<{ job: IngestJob }>('/api/sample', { method: 'POST' });
      setRegions([]);
      setStores([]);
      setStartDate('');
      setEndDate('');
      setActiveJobs((prev) => [payload.job, ...prev]);
    } catch (err) {
      setIsLoadingSample(false);
      setUploadError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    }
  };

  const handleImportInbox = async () => {
    setUploadError(null);
    setInboxNotice(null);
    setIsImportingInbox(true);
    try {
      const payload = await apiJson<{
        queuedCount: number;
        skippedFiles: string[];
        jobs: IngestJob[];
      }>('/api/database/import-inbox', { method: 'POST' });

      if (payload.queuedCount > 0) {
        setRegions([]);
        setStores([]);
        setStartDate('');
        setEndDate('');
        setActiveJobs((prev) => [...payload.jobs.reverse(), ...prev]);
        if (payload.skippedFiles.length > 0) {
          setInboxNotice(
            `Queued ${payload.queuedCount} new file(s) from sales-inbox. Skipped ${payload.skippedFiles.length} duplicate(s) already in the database.`,
          );
        }
      } else {
        setIsImportingInbox(false);
        setDbRefreshNonce((n) => n + 1);
        setInboxNotice(
          payload.skippedFiles.length > 0
            ? `All ${payload.skippedFiles.length} file(s) in sales-inbox are already saved in the SQLite database.`
            : 'No .csv or .xlsx files found inside sales-inbox/. Drop your monthly Excel files there first.',
        );
      }
    } catch (err) {
      setIsImportingInbox(false);
      setUploadError(
        err instanceof Error ? err.message : 'Failed to scan sales-inbox folder.',
      );
    }
  };

  const handleRemoveFile = async (fileId: string) => {
    try {
      await apiJson(`/api/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
      setRegions([]);
      setStores([]);
      setStartDate('');
      setEndDate('');
      setDbRefreshNonce((n) => n + 1);
      await refreshOverview([], [], '', '', includeIgnored);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to remove file.');
    }
  };

  const handleReset = async () => {
    setIsResetting(true);
    try {
      await apiJson('/api/reset', { method: 'POST' });
      setRegions([]);
      setStores([]);
      setStartDate('');
      setEndDate('');
      setActiveJobs([]);
      setFocusedProductId(null);
      setResetNonce((n) => n + 1);
      setDbRefreshNonce((n) => n + 1);
      setInboxNotice(null);
      setActiveModule('import');
      await refreshOverview([], [], '', '', includeIgnored);
      setResetOpen(false);
    } finally {
      setIsResetting(false);
    }
  };

  const handleNavigateModule = (m: ModuleId) => {
    if (m === 'product-sales') {
      setProductInfoTab('sales');
      setActiveModule('product-info');
    } else if (m === 'product-info') {
      setProductInfoTab('info');
      setActiveModule('product-info');
    } else {
      setActiveModule(m);
    }
  };

  const handleInspectProduct = (productId: string) => {
    setFocusedProductId(productId);
    setProductInfoTab('info');
    setActiveModule('product-info');
  };

  const visibleStores =
    overview && regions.length > 0
      ? overview.stores.filter((s) => regions.includes(s.region))
      : overview?.stores || [];

  const hasData = Boolean(overview?.hasData);
  const fullMinDate = overview?.fullDateRange?.min || overview?.dateRange?.min || '';
  const fullMaxDate = overview?.fullDateRange?.max || overview?.dateRange?.max || '';
  const hasDateFilter = Boolean(startDate || endDate);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] text-[#1C1C1A] app-shell">
      {/* Subtle click-away backdrop when floating Menu blocks are open (no enclosing panel!) */}
      {menuOpen && (
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          aria-label="Close floating menu"
          className="fixed inset-0 z-40 bg-black/15 backdrop-blur-[1px] cursor-default"
        />
      )}

      {/* Floating Three-Dot "Menu" Trigger + Separate Floating Module Blocks */}
      <div className="fixed top-[15px] left-4 sm:left-5 z-50 flex flex-col items-start gap-2.5 pointer-events-none">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className={`pointer-events-auto inline-flex items-center gap-2 h-11 px-4 rounded-2xl text-sm font-semibold tracking-wide transition-all duration-150 cursor-pointer select-none ${
            menuOpen ? 'floating-menu-block-active' : 'floating-menu-block'
          }`}
        >
          {menuOpen ? (
            <X className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          ) : (
            <MoreVertical className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          )}
          <span>Menu</span>
        </button>

        {menuOpen && (
          <nav
            aria-label="Analysis Modules"
            className="pointer-events-auto flex flex-col items-start gap-2 max-h-[calc(100vh-84px)] overflow-y-auto pb-4 pr-2"
          >
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setActiveModule('import');
                  setMenuOpen(false);
                }}
                style={{ animationDelay: '0ms' }}
                className={`floating-block-enter inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-[13px] font-semibold transition-all duration-150 hover:-translate-y-0.5 cursor-pointer whitespace-nowrap ${
                  activeModule === 'import' ? 'floating-menu-block-active' : 'floating-menu-block'
                }`}
              >
                <Upload className="w-4 h-4 shrink-0 opacity-85" strokeWidth={1.85} />
                <span>Import Data</span>
              </button>
            ) : (
              <div
                style={{ animationDelay: '0ms' }}
                className="floating-block-enter floating-menu-block px-4 py-2 rounded-2xl text-[11px] font-semibold uppercase tracking-wider opacity-85"
              >
                View-Only Access
              </div>
            )}

            {SIDEBAR_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              const active = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(mod.id);
                    setMenuOpen(false);
                  }}
                  style={{ animationDelay: `${Math.min(idx + 1, 12) * 18}ms` }}
                  className={`floating-block-enter inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-[13px] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'floating-menu-block-active font-semibold'
                      : 'floating-menu-block font-medium'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-85" strokeWidth={1.85} />
                  <span>{mod.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Main Content Area (Full Width) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Floating Menu spacing + Logo + PIO ANALYSER | Settings / Share / Reset / Info */}
        <header className="h-[74px] bg-[#FAF9F5] border-b border-[#C6C1B5] pl-[124px] sm:pl-[136px] pr-4 sm:pr-8 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-[0_2px_12px_-6px_rgba(24,24,27,0.12)]">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveModule(canEdit ? 'import' : 'overall-review');
                setMenuOpen(false);
              }}
              className="hidden sm:flex items-center shrink-0 cursor-pointer transition-transform duration-150 hover:scale-[1.03]"
              aria-label={canEdit ? 'Return to Import Data' : 'Return to Overall Review'}
            >
              <PioHexLogo compact />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold tracking-[0.07em] text-[#1C1C1A] whitespace-nowrap shrink-0 leading-none">
                PIO ANALYSER
              </h1>
              <div className="hidden md:flex items-center gap-2 mt-1 text-[10px] font-semibold tracking-wider uppercase text-[#5E5C56]">
                <span className="inline-flex items-center gap-1 perf-text-good">
                  <span className="w-1.5 h-1.5 rounded-full perf-dot-good" />
                  Good
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 perf-text-avg">
                  <span className="w-1.5 h-1.5 rounded-full perf-dot-avg" />
                  Average
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 perf-text-bad">
                  <span className="w-1.5 h-1.5 rounded-full perf-dot-bad" />
                  Needs Attention
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isViewer && (
              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EFECE5] border border-[#C6C1B5] text-[#5E5C56] whitespace-nowrap">
                View-Only
              </span>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="w-9 h-9 rounded-full border border-[#C6C1B5] bg-white hover:border-[#16A34A] hover:text-[#15803D] flex items-center justify-center text-[#1C1C1A] transition-colors cursor-pointer"
              title="Themes, defaults & settings"
              aria-label="Themes, defaults and settings"
            >
              <Settings className="w-4 h-4" />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#16A34A] perf-card-good hover:bg-[#16A34A] hover:text-white text-xs sm:text-sm font-semibold perf-text-good transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Get Cloudflare and LAN view-only links"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share View</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                disabled={!hasData}
                className="px-4 py-1.5 rounded-full border border-[#FCA5A5] bg-white perf-text-bad hover:bg-[#DC2626] hover:border-[#DC2626] hover:text-white text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="w-9 h-9 rounded-full border border-[#C6C1B5] bg-white hover:border-[#EAB308] hover:text-[#A16207] flex items-center justify-center text-[#1C1C1A] transition-colors cursor-pointer"
              title="Simple guide to all modules"
              aria-label="Simple guide to all modules"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sub-Toolbar: Module Title | Centered Enlarged Region & Store Filters | Active Default Chip */}
        <div className="px-5 sm:px-8 pt-5 pb-3 space-y-3 max-w-[1600px] mx-auto w-full">
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto_1fr] items-center gap-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full perf-dot-good shrink-0 shadow-[0_0_0_4px_var(--perf-good-bg-strong)]" />
              <div className="text-lg font-bold text-[#1C1C1A] truncate">
                {MODULE_TITLES[activeModule]}
              </div>
            </div>

            {/* Centered & Enlarged Searchable Multi-Select Global Region and Store Filters */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <div className="inline-flex items-center gap-2">
                <MapPin className="w-5 h-5 perf-text-good shrink-0" />
                <SearchableMultiSelect
                  id="global-region-select"
                  ariaLabel="Set Regions"
                  variant="pill-lg"
                  disabled={!hasData}
                  values={regions}
                  onChange={(nextRegs) => {
                    setRegions(nextRegs);
                    if (nextRegs.length > 0 && overview) {
                      const allowed = new Set(
                        overview.stores
                          .filter((s) => nextRegs.includes(s.region))
                          .map((s) => s.storeKey),
                      );
                      setStores((prev) => prev.filter((st) => allowed.has(st)));
                    }
                  }}
                  allLabel="All Regions"
                  options={(overview?.regions || []).map((r) => ({ value: r, label: r }))}
                  searchPlaceholder="Search region…"
                  className="border-[#16A34A]/60 min-w-[215px] sm:min-w-[235px]"
                />
              </div>

              {hasData && visibleStores.length > 0 && (
                <div className="inline-flex items-center gap-2">
                  <Store className="w-5 h-5 perf-text-good shrink-0" />
                  <SearchableMultiSelect
                    ariaLabel="Filter by Stores"
                    variant="pill-lg"
                    values={stores}
                    onChange={(nextStores) => setStores(nextStores)}
                    allLabel={`All Stores (${visibleStores.length})`}
                    options={visibleStores.map((st) => ({
                      value: st.storeKey,
                      label: `${st.storeName} (${st.storeCode})`,
                      hint: st.region,
                    }))}
                    searchPlaceholder="Type store name or code…"
                    className="border-[#16A34A]/60 min-w-[260px] sm:min-w-[310px] max-w-[360px]"
                  />
                </div>
              )}
            </div>

            {/* Right balance column showing saved Category / Sub-Category default when set */}
            <div className="hidden xl:flex justify-end min-w-0">
              {(settings.defaultCategory !== 'ALL' || settings.defaultSubCategory !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium perf-badge-avg hover:opacity-90 transition-opacity max-w-[260px] cursor-pointer"
                  title="Saved default Category / Sub-Category — click to change in Settings"
                >
                  <span className="shrink-0 opacity-80">Default:</span>
                  <span className="truncate font-semibold">
                    {settings.defaultCategory !== 'ALL' ? settings.defaultCategory : 'All'}
                    {settings.defaultSubCategory !== 'ALL'
                      ? ` / ${settings.defaultSubCategory}`
                      : ''}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Global Date Range Filter Strip + Compact Traffic-Light Performance Guide */}
          <div className="bg-[#FAF9F5] border border-[#DDD9CE] rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 shadow-[0_1px_6px_rgba(24,24,27,0.03)]">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C1C1A]">
                <CalendarRange className="w-3.5 h-3.5 perf-text-good" />
                <span>Date Range</span>
              </div>

              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                minDate={fullMinDate}
                maxDate={fullMaxDate}
                disabled={!hasData}
                onApply={(nextStart, nextEnd) => {
                  setStartDate(nextStart);
                  setEndDate(nextEnd);
                }}
              />

              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium perf-badge-bad hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}

              {hasData && (overview?.ignoredCategories?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setIncludeIgnored((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    includeIgnored ? 'perf-badge-good' : 'perf-badge-avg'
                  }`}
                  title={
                    includeIgnored
                      ? `Currently including: ${overview?.ignoredCategories?.join(', ')}. Click to exclude again.`
                      : `Excluded from overall totals by default: ${overview?.ignoredCategories?.join(', ')}. Click to include them, or select them inside any Category dropdown.`
                  }
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      includeIgnored ? 'perf-dot-good' : 'perf-dot-avg'
                    }`}
                  />
                  {includeIgnored
                    ? `Including ${overview?.ignoredCategories?.length} default-ignored`
                    : `Excluded: ${overview?.ignoredCategories?.length} categories`}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <div className="flex md:hidden items-center gap-2.5 font-semibold">
                <span className="inline-flex items-center gap-1 perf-text-good">
                  <span className="w-2 h-2 rounded-full perf-dot-good" />
                  Good
                </span>
                <span className="inline-flex items-center gap-1 perf-text-avg">
                  <span className="w-2 h-2 rounded-full perf-dot-avg" />
                  Avg
                </span>
                <span className="inline-flex items-center gap-1 perf-text-bad">
                  <span className="w-2 h-2 rounded-full perf-dot-bad" />
                  Attn
                </span>
              </div>

              <div className="text-[#5E5C56] font-mono">
                {hasData && overview?.dateRange ? (
                  <>
                    Showing{' '}
                    <span className="font-semibold text-[#1C1C1A]">
                      {formatShortDate(overview.dateRange.min)} – {formatShortDate(overview.dateRange.max)}
                    </span>
                    {hasDateFilter && fullMinDate && fullMaxDate && (
                      <span className="text-[#78756E]">
                        {' '}
                        (of {formatShortDate(fullMinDate)} – {formatShortDate(fullMaxDate)})
                      </span>
                    )}
                  </>
                ) : hasData && hasDateFilter ? (
                  <span className="perf-text-bad font-semibold">No sales data in selected date range</span>
                ) : (
                  <span>Load data to filter by dates</span>
                )}
              </div>
            </div>
          </div>

          {/* Dataset Summary Strip visible at the top of every module */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white border border-[#DDD9CE] rounded-xl px-3.5 py-2.5 flex items-center justify-between card-interactive">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg perf-card-avg border flex items-center justify-center shrink-0">
                  <CalendarRange className="w-3.5 h-3.5 perf-text-avg" />
                </span>
                <span className="text-[11px] font-semibold text-[#5E5C56] truncate">Days of Data</span>
              </div>
              <span className="text-sm font-mono font-bold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.observedDays) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-xl px-3.5 py-2.5 flex items-center justify-between card-interactive">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg perf-card-good border flex items-center justify-center shrink-0">
                  <Store className="w-3.5 h-3.5 perf-text-good" />
                </span>
                <span className="text-[11px] font-semibold text-[#5E5C56] truncate">No. of Stores</span>
              </div>
              <span className="text-sm font-mono font-bold tabular-nums perf-text-good">
                {hasData && overview ? formatNumber(overview.totals.stores) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-xl px-3.5 py-2.5 flex items-center justify-between card-interactive">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg perf-card-good border flex items-center justify-center shrink-0">
                  <BarChart3 className="w-3.5 h-3.5 perf-text-good" />
                </span>
                <span className="text-[11px] font-semibold text-[#5E5C56] truncate">No. of Bills</span>
              </div>
              <span className="text-sm font-mono font-bold tabular-nums perf-text-good">
                {hasData && overview ? formatNumber(overview.totals.orders) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-xl px-3.5 py-2.5 flex items-center justify-between card-interactive">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg perf-card-avg border flex items-center justify-center shrink-0">
                  <Box className="w-3.5 h-3.5 perf-text-avg" />
                </span>
                <span className="text-[11px] font-semibold text-[#5E5C56] truncate">No. of Products</span>
              </div>
              <span className="text-sm font-mono font-bold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.totals.products) : '0'}
              </span>
            </div>
          </div>
        </div>

        {/* Active Module Viewport */}
        <main className="flex-1 px-5 sm:px-8 pb-12 pt-2 max-w-[1600px] mx-auto w-full">
          {activeModule === 'import' && canEdit && (
            <ImportModule
              overview={overview}
              activeJobs={activeJobs}
              uploadTransfers={uploadTransfers}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              onUploadFiles={handleUploadFiles}
              onLoadSample={handleLoadSample}
              onImportInbox={handleImportInbox}
              onRemoveFile={handleRemoveFile}
              onNavigate={handleNavigateModule}
              isLoadingSample={isLoadingSample}
              isImportingInbox={isImportingInbox}
              inboxNotice={inboxNotice}
              dbRefreshNonce={dbRefreshNonce}
              uploadError={uploadError}
            />
          )}

          {activeModule !== 'import' &&
            activeModule !== 'stock-transfer' &&
            activeModule !== 'view-on-map' &&
            (!hasData || !overview) && (
              <EmptyDataState
                title={
                  canEdit
                    ? `Load PIO Data to Run ${MODULE_TITLES[activeModule]}`
                    : 'Waiting for Host Data'
                }
                description={
                  canEdit
                    ? 'Upload your regional CSV or Excel files under Import Data, or load the 4-region sample dataset (104 stores across Bangalore, Chennai/Coimbatore, Hyderabad, and North) to explore this module immediately.'
                    : 'This session is in view-only mode. Once the host computer uploads the regional sales reports, all analytics will appear here automatically.'
                }
                canEdit={canEdit}
                onGoToImport={() => setActiveModule('import')}
                onLoadSample={handleLoadSample}
                onRefresh={() =>
                  void refreshOverview(regions, stores, startDate, endDate, includeIgnored)
                }
                isLoadingSample={isLoadingSample}
              />
            )}

          {activeModule === 'overall-review' && hasData && (
            <OverallReviewModule
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              theme={settings.theme}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {(activeModule === 'product-info' || activeModule === 'product-sales') &&
            hasData &&
            overview && (
              <ProductInfoModule
                overview={overview}
                region={regions}
                store={stores}
                startDate={startDate}
                endDate={endDate}
                currencySymbol={settings.currencySymbol}
                includeIgnored={includeIgnored}
                initialProductId={focusedProductId}
                initialTab={activeModule === 'product-sales' ? 'sales' : productInfoTab}
                defaultCategory={settings.defaultCategory}
                defaultSubCategory={settings.defaultSubCategory}
              />
            )}

          {activeModule === 'product-contribution' && hasData && overview && (
            <ProductContributionModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {activeModule === 'product-concentration' && hasData && overview && (
            <ProductConcentrationModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
              onOpenTopOfStore={(count) => {
                setFocusedTopN({ count, nonce: Date.now() });
                setActiveModule('top-of-store');
              }}
            />
          )}

          {activeModule === 'product-comparison' && hasData && overview && (
            <ProductComparisonModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {activeModule === 'top-of-store' && hasData && overview && (
            <TopOfStoreModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              defaultTopN={settings.defaultTopN}
              defaultBottomN={settings.defaultBottomN}
              initialTopN={focusedTopN}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
              onScopeChange={(nextRegs, nextStores) => {
                setRegions(nextRegs);
                setStores(nextStores);
              }}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {activeModule === 'timing-analysis' && hasData && (
            <TimingAnalysisModule
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
            />
          )}

          {activeModule === 'data-checks' && hasData && overview && (
            <DataChecksModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              settings={settings}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {activeModule === 'prediction' && hasData && overview && (
            <PredictionModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              initialProductId={focusedProductId}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {activeModule === 'recommendation' && hasData && overview && (
            <RecommendationModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              initialProductId={focusedProductId}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {activeModule === 'cover-days' && hasData && overview && (
            <CoverDaysModule
              overview={overview}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              initialProductId={focusedProductId}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {activeModule === 'view-on-map' && (
            <ViewOnMapModule
              overview={overview}
              canEdit={canEdit}
              region={regions}
              store={stores}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              includeIgnored={includeIgnored}
              theme={settings.theme || 'paper'}
              defaultCategory={settings.defaultCategory}
              defaultSubCategory={settings.defaultSubCategory}
            />
          )}

          {stockMounted && (
            <div className={activeModule === 'stock-transfer' ? '' : 'hidden'}>
              <StockTransferModule
                overview={overview}
                canEdit={canEdit}
                region={regions}
                store={stores}
                startDate={startDate}
                endDate={endDate}
                currencySymbol={settings.currencySymbol}
                isActive={activeModule === 'stock-transfer'}
                resetNonce={resetNonce}
                defaultCategory={settings.defaultCategory}
                defaultSubCategory={settings.defaultSubCategory}
                onNavigate={handleNavigateModule}
              />
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        overview={overview}
        onChange={setSettings}
        onApplyDefaults={({ region: nextReg, store: nextStore }) => {
          setRegions(nextReg && nextReg !== 'ALL' ? [nextReg] : []);
          setStores(nextStore && nextStore !== 'ALL' ? [nextStore] : []);
        }}
        onClose={() => setSettingsOpen(false)}
      />
      {canEdit && (
        <ResetModal
          open={resetOpen}
          fileCount={overview?.files.length || 0}
          isResetting={isResetting}
          onConfirm={handleReset}
          onClose={() => setResetOpen(false)}
        />
      )}
      {canEdit && (
        <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} />
      )}
      <InfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />

      {/* Bottom-Right Developer Watermark across all pages */}
      <div
        className="fixed bottom-3 right-4 sm:bottom-4 sm:right-6 z-20 pointer-events-none select-none flex flex-col items-end gap-1 opacity-80"
        aria-label="Developed by Armaan Shaikh"
      >
        <span className="text-xs sm:text-[13px] font-medium tracking-wide text-[#5E5C56] whitespace-nowrap">
          Developed by Armaan Shaikh
        </span>
        <img
          src="/assets/developer-signature.png"
          alt="Developer signature"
          className="h-12 sm:h-14 w-auto object-contain developer-signature-img"
        />
      </div>
    </div>
  );
}
