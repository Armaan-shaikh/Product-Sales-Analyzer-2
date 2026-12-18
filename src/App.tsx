import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Box,
  CalendarClock,
  CalendarRange,
  Compass,
  FileCode2,
  Info,
  MapPin,
  Menu,
  PieChart,
  Scale,
  Settings,
  Share2,
  ShieldCheck,
  Store,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AnalysisSettings,
  IngestJob,
  ModuleId,
  WorkspaceOverview,
} from './types/pio.ts';
import { apiJson, buildScopeQuery, formatNumber, formatShortDate } from './lib/format.ts';
import { EmptyDataState } from './components/EmptyDataState.tsx';
import { InfoModal, ResetModal, SettingsModal, ShareModal } from './components/LayoutModals.tsx';
import { TechSpecsModal } from './components/TechSpecsModal.tsx';
import { SearchableSelect } from './components/SearchableSelect.tsx';
import { DateRangePicker } from './components/DateRangePicker.tsx';
import { ImportModule, type UploadTransfer } from './components/ImportModule.tsx';
import { ProductInfoModule } from './components/ProductInfoModule.tsx';
import { ProductSalesModule } from './components/ProductSalesModule.tsx';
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

const SIDEBAR_MODULES: Array<{
  id: ModuleId;
  label: string;
  icon: typeof Box;
}> = [
  { id: 'product-info', label: 'Product Info', icon: Box },
  { id: 'product-sales', label: 'Product Sales', icon: BarChart3 },
  { id: 'product-contribution', label: 'Product Contribution', icon: PieChart },
  { id: 'product-concentration', label: 'Product Concentration', icon: Target },
  { id: 'product-comparison', label: 'Product Assessment Comparison', icon: Scale },
  { id: 'top-of-store', label: 'Top of Each Store', icon: Store },
  { id: 'timing-analysis', label: 'Timing Analysis', icon: CalendarClock },
  { id: 'data-checks', label: 'Product Data Checks', icon: ShieldCheck },
  { id: 'prediction', label: 'Prediction', icon: TrendingUp },
  { id: 'recommendation', label: 'Recommendation', icon: Compass },
  { id: 'cover-days', label: 'Cover Days Requirement', icon: CalendarRange },
  { id: 'stock-transfer', label: 'Opening & Closing Stock', icon: ArrowLeftRight },
];

const MODULE_TITLES: Record<ModuleId, string> = {
  import: 'Import Data',
  'product-info': 'Product Info',
  'product-sales': 'Product Sales',
  'product-contribution': 'Product Contribution',
  'product-concentration': 'Product Concentration',
  'product-comparison': 'Product Assessment Comparison',
  'top-of-store': 'Top of Each Store',
  'timing-analysis': 'Timing Analysis',
  'data-checks': 'Product Data Checks',
  prediction: 'Sales Prediction',
  recommendation: 'Stock Recommendation',
  'cover-days': 'Cover Days Requirement',
  'stock-transfer': 'Opening & Closing Stock & Internal Transfers',
};

const MAX_CLIENT_FILE_BYTES = 300 * 1024 * 1024;
const CHUNK_THRESHOLD_BYTES = 4 * 1024 * 1024;

function PioHexLogo() {
  return (
    <svg
      width="74"
      height="62"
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
  const [region, setRegion] = useState<string>('ALL');
  const [store, setStore] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [activeJobs, setActiveJobs] = useState<IngestJob[]>([]);
  const [uploadTransfers, setUploadTransfers] = useState<UploadTransfer[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [focusedTopN, setFocusedTopN] = useState<{ count: number; nonce: number } | null>(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [techSpecsOpen, setTechSpecsOpen] = useState(false);
  const [stockMounted, setStockMounted] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);

  const isViewer = overview?.canEdit === false;
  const canEdit = !isViewer;

  useEffect(() => {
    if (isViewer && activeModule === 'import') {
      setActiveModule('product-info');
    }
  }, [isViewer, activeModule]);

  useEffect(() => {
    if (activeModule === 'stock-transfer') {
      setStockMounted(true);
    }
  }, [activeModule]);

  const [settings, setSettings] = useState<AnalysisSettings>({
    currencySymbol: '₹',
    defaultTopN: 25,
    defaultBottomN: 15,
    discountOutlierThresholdPct: 25,
    flagScientificBarcodes: true,
  });

  const refreshOverview = useCallback(
    async (reg = region, st = store, sDate = startDate, eDate = endDate) => {
      try {
        const data = await apiJson<WorkspaceOverview>(
          `/api/overview${buildScopeQuery(reg, st, { startDate: sDate, endDate: eDate })}`,
        );
        setOverview(data);
      } catch {
        // keep existing state on transient error
      }
    },
    [region, store, startDate, endDate],
  );

  useEffect(() => {
    void refreshOverview(region, store, startDate, endDate);
  }, [region, store, startDate, endDate, refreshOverview]);

  useEffect(() => {
    if (!isViewer || overview?.hasData) return;
    const timer = window.setInterval(() => {
      void refreshOverview(region, store, startDate, endDate);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isViewer, overview?.hasData, region, store, startDate, endDate, refreshOverview]);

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
          void refreshOverview(region, store, startDate, endDate);
        }
      } catch {
        // retry next tick
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [activeJobs, region, store, startDate, endDate, refreshOverview]);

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
    setIsLoadingSample(true);
    try {
      const payload = await apiJson<{ job: IngestJob }>('/api/sample', { method: 'POST' });
      setRegion('ALL');
      setStore('ALL');
      setStartDate('');
      setEndDate('');
      setActiveJobs((prev) => [payload.job, ...prev]);
    } catch (err) {
      setIsLoadingSample(false);
      setUploadError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    }
  };

  const handleRemoveFile = async (fileId: string) => {
    try {
      await apiJson(`/api/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
      setRegion('ALL');
      setStore('ALL');
      setStartDate('');
      setEndDate('');
      await refreshOverview('ALL', 'ALL', '', '');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to remove file.');
    }
  };

  const handleReset = async () => {
    setIsResetting(true);
    try {
      await apiJson('/api/reset', { method: 'POST' });
      setRegion('ALL');
      setStore('ALL');
      setStartDate('');
      setEndDate('');
      setActiveJobs([]);
      setFocusedProductId(null);
      setResetNonce((n) => n + 1);
      setActiveModule('import');
      await refreshOverview('ALL', 'ALL', '', '');
      setResetOpen(false);
    } finally {
      setIsResetting(false);
    }
  };

  const handleInspectProduct = (productId: string) => {
    setFocusedProductId(productId);
    setActiveModule('product-info');
  };

  const visibleStores =
    overview && region !== 'ALL'
      ? overview.stores.filter((s) => s.region === region)
      : overview?.stores || [];

  const hasData = Boolean(overview?.hasData);
  const fullMinDate = overview?.fullDateRange?.min || overview?.dateRange?.min || '';
  const fullMaxDate = overview?.fullDateRange?.max || overview?.dateRange?.max || '';
  const hasDateFilter = Boolean(startDate || endDate);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#FAF9F5] border-r border-[#C6C1B5]">
      {/* Logo Header matching Wireframe */}
      <div className="h-[74px] flex items-center justify-center border-b border-[#C6C1B5] px-4 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveModule(canEdit ? 'import' : 'product-info');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-3 cursor-pointer"
          aria-label={canEdit ? 'Return to Import Data' : 'Return to Product Info'}
        >
          <PioHexLogo />
        </button>
      </div>

      {/* Primary Import Data Button (Host Only) */}
      {canEdit ? (
        <div className="p-3 border-b border-[#DDD9CE]">
          <button
            type="button"
            onClick={() => {
              setActiveModule('import');
              setMobileNavOpen(false);
            }}
            className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors border cursor-pointer ${
              activeModule === 'import'
                ? 'bg-[#EFECE5] text-[#1C1C1A] border-[#1C1C1A]'
                : 'bg-white text-[#1C1C1A] border-[#C6C1B5] hover:bg-[#EFECE5]'
            }`}
          >
            Import Data
          </button>
        </div>
      ) : (
        <div className="px-4 py-2.5 border-b border-[#DDD9CE] bg-[#EFECE5]/60">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
            View-Only Access
          </div>
          <div className="text-[11px] text-[#78756E] mt-0.5">
            Uploads managed by host PC
          </div>
        </div>
      )}

      {/* Module Navigation List */}
      <nav className="flex-1 overflow-y-auto divide-y divide-[#E7E3D9]" aria-label="Analysis Modules">
        {SIDEBAR_MODULES.map((mod) => {
          const Icon = mod.icon;
          const active = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                setActiveModule(mod.id);
                setMobileNavOpen(false);
              }}
              className={`w-full text-left px-4 py-3 flex items-center gap-3 text-[13px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1C1C1A] text-[#F6F5F0] font-medium'
                  : 'text-[#1C1C1A] hover:bg-[#EFECE5]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-[#F6F5F0]' : 'text-[#5E5C56]'}`}
                strokeWidth={1.75}
              />
              <span className="leading-snug">{mod.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom-Left Corner: Tech Stack, APIs, Costs & Formulas */}
      <div className="p-3 border-t border-[#C6C1B5] bg-[#F6F5F0] shrink-0">
        <button
          type="button"
          onClick={() => {
            setTechSpecsOpen(true);
            setMobileNavOpen(false);
          }}
          className="w-full text-left px-3 py-2.5 rounded-lg bg-white border border-[#C6C1B5] hover:border-[#1C1C1A] hover:bg-[#EFECE5] transition-colors flex items-center gap-2.5 cursor-pointer"
        >
          <FileCode2 className="w-4 h-4 text-[#1C1C1A] shrink-0" strokeWidth={1.75} />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1C1C1A] leading-tight truncate">
              Tech, APIs & Formulas
            </div>
            <div className="text-[11px] text-[#5E5C56] leading-tight mt-0.5 truncate">
              Tools, costs & module math
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F5F0] text-[#1C1C1A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[264px] h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            className="flex-1 bg-[#1C1C1A]/40"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar matching Wireframe: PIO ANALYSER + Settings / Reset / Info */}
        <header className="h-[74px] bg-[#FAF9F5] border-b border-[#C6C1B5] px-5 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] cursor-pointer"
              aria-label="Open navigation menu"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <h1 className="text-xl sm:text-2xl font-bold tracking-[0.08em] text-[#1C1C1A] whitespace-nowrap shrink-0">
              PIO ANALYSER
            </h1>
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
              className="w-9 h-9 rounded-full border border-[#C6C1B5] bg-white hover:border-[#1C1C1A] flex items-center justify-center text-[#1C1C1A] transition-colors cursor-pointer"
              title="Analysis preferences"
              aria-label="Analysis preferences"
            >
              <Settings className="w-4 h-4" />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#0F766E] bg-[#F0FDFA] hover:bg-[#0F766E] hover:text-white text-xs sm:text-sm font-medium text-[#0F766E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                className="px-4 py-1.5 rounded-full border border-[#1C1C1A] bg-white hover:bg-[#1C1C1A] hover:text-white text-sm font-medium text-[#1C1C1A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="w-9 h-9 rounded-full border border-[#C6C1B5] bg-white hover:border-[#1C1C1A] flex items-center justify-center text-[#1C1C1A] transition-colors cursor-pointer"
              title="Schema & methodology guide"
              aria-label="Schema and methodology guide"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sub-Toolbar: Active Module Context + Dataset Counters + Searchable Region / Store Filter */}
        <div className="px-5 sm:px-8 pt-5 pb-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-lg font-semibold text-[#1C1C1A]">
              {MODULE_TITLES[activeModule]}
            </div>

            {/* Searchable Global Region, Store & Date Range Filter */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#1C1C1A] shrink-0" />
                <SearchableSelect
                  id="global-region-select"
                  ariaLabel="Set Region"
                  variant="pill"
                  disabled={!hasData}
                  value={region}
                  onChange={(nextReg) => {
                    setRegion(nextReg);
                    setStore('ALL');
                  }}
                  options={[
                    { value: 'ALL', label: 'All Regions' },
                    ...(overview?.regions || []).map((r) => ({ value: r, label: r })),
                  ]}
                  searchPlaceholder="Search region…"
                  className="border-[#1C1C1A] font-medium min-w-[165px]"
                />
              </div>

              {hasData && visibleStores.length > 0 && (
                <SearchableSelect
                  ariaLabel="Filter by Store"
                  variant="pill"
                  value={store}
                  onChange={(nextStore) => setStore(nextStore)}
                  options={[
                    { value: 'ALL', label: `All Stores (${visibleStores.length})` },
                    ...visibleStores.map((st) => ({
                      value: st.storeKey,
                      label: `${st.storeName} (${st.storeCode})`,
                      hint: st.region,
                    })),
                  ]}
                  searchPlaceholder="Type store name or code…"
                  className="min-w-[210px] max-w-[280px]"
                />
              )}
            </div>
          </div>

          {/* Global Date Range Filter Strip */}
          <div className="bg-[#FAF9F5] border border-[#DDD9CE] rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C1C1A]">
                <CalendarRange className="w-3.5 h-3.5 text-[#5E5C56]" />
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
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            <div className="text-[11px] text-[#5E5C56] font-mono">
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
                <span className="text-[#B91C1C] font-medium">No sales data in selected date range</span>
              ) : (
                <span>Load data to filter by dates</span>
              )}
            </div>
          </div>

          {/* Dataset Summary Strip visible at the top of every module */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white border border-[#DDD9CE] rounded-lg px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#5E5C56]">Days of Data</span>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.observedDays) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-lg px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#5E5C56]">No. of Stores</span>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.totals.stores) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-lg px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#5E5C56]">No. of Bills</span>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.totals.orders) : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#DDD9CE] rounded-lg px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#5E5C56]">No. of Products</span>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#1C1C1A]">
                {hasData && overview ? formatNumber(overview.totals.products) : '0'}
              </span>
            </div>
          </div>
        </div>

        {/* Active Module Viewport */}
        <main className="flex-1 px-5 sm:px-8 pb-12 pt-2 max-w-[1440px] w-full">
          {activeModule === 'import' && canEdit && (
            <ImportModule
              overview={overview}
              activeJobs={activeJobs}
              uploadTransfers={uploadTransfers}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              onUploadFiles={handleUploadFiles}
              onLoadSample={handleLoadSample}
              onRemoveFile={handleRemoveFile}
              onNavigate={(m) => setActiveModule(m)}
              isLoadingSample={isLoadingSample}
              uploadError={uploadError}
            />
          )}

          {activeModule !== 'import' &&
            activeModule !== 'stock-transfer' &&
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
                onRefresh={() => void refreshOverview(region, store, startDate, endDate)}
                isLoadingSample={isLoadingSample}
              />
            )}

          {activeModule === 'product-info' && hasData && overview && (
            <ProductInfoModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              initialProductId={focusedProductId}
            />
          )}

          {activeModule === 'product-sales' && hasData && overview && (
            <ProductSalesModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {activeModule === 'product-contribution' && hasData && (
            <ProductContributionModule
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {activeModule === 'product-concentration' && hasData && (
            <ProductConcentrationModule
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              onOpenTopOfStore={(count) => {
                setFocusedTopN({ count, nonce: Date.now() });
                setActiveModule('top-of-store');
              }}
            />
          )}

          {activeModule === 'product-comparison' && hasData && overview && (
            <ProductComparisonModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
            />
          )}

          {activeModule === 'top-of-store' && hasData && overview && (
            <TopOfStoreModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              defaultTopN={settings.defaultTopN}
              defaultBottomN={settings.defaultBottomN}
              initialTopN={focusedTopN}
              currencySymbol={settings.currencySymbol}
              onScopeChange={(nextReg, nextStore) => {
                setRegion(nextReg);
                setStore(nextStore);
              }}
              onSelectProduct={handleInspectProduct}
            />
          )}

          {activeModule === 'timing-analysis' && hasData && (
            <TimingAnalysisModule
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
            />
          )}

          {activeModule === 'data-checks' && hasData && overview && (
            <DataChecksModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              settings={settings}
              currencySymbol={settings.currencySymbol}
            />
          )}

          {activeModule === 'prediction' && hasData && overview && (
            <PredictionModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              initialProductId={focusedProductId}
            />
          )}

          {activeModule === 'recommendation' && hasData && overview && (
            <RecommendationModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              initialProductId={focusedProductId}
            />
          )}

          {activeModule === 'cover-days' && hasData && overview && (
            <CoverDaysModule
              overview={overview}
              region={region}
              store={store}
              startDate={startDate}
              endDate={endDate}
              currencySymbol={settings.currencySymbol}
              initialProductId={focusedProductId}
            />
          )}

          {stockMounted && (
            <div className={activeModule === 'stock-transfer' ? '' : 'hidden'}>
              <StockTransferModule
                overview={overview}
                canEdit={canEdit}
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                currencySymbol={settings.currencySymbol}
                isActive={activeModule === 'stock-transfer'}
                resetNonce={resetNonce}
                onNavigate={(m) => setActiveModule(m)}
              />
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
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
      <TechSpecsModal open={techSpecsOpen} onClose={() => setTechSpecsOpen(false)} />

      {/* Mobile / Tablet Bottom-Left Corner Trigger */}
      <button
        type="button"
        onClick={() => setTechSpecsOpen(true)}
        className="lg:hidden fixed bottom-4 left-4 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-[#1C1C1A] text-xs font-semibold text-[#1C1C1A] shadow-md hover:bg-[#EFECE5] transition-colors whitespace-nowrap cursor-pointer"
        aria-label="Open Tech Stack, APIs, Costs and Formulas"
      >
        <FileCode2 className="w-3.5 h-3.5 shrink-0" />
        <span>Tech, APIs & Formulas</span>
      </button>

      {/* Bottom-Right Developer Watermark across all pages */}
      <div
        className="fixed bottom-2.5 right-3.5 sm:bottom-3 sm:right-5 z-20 pointer-events-none select-none flex items-center gap-1.5 opacity-75"
        aria-label="Developed by Shaikh Armaan"
      >
        <span className="text-[10px] sm:text-[11px] font-medium tracking-wide text-[#5E5C56]">
          Developed by
        </span>
        <img
          src="/assets/developer-signature.png"
          alt="Developer signature"
          className="h-8 sm:h-9 w-auto object-contain"
        />
      </div>
    </div>
  );
}
