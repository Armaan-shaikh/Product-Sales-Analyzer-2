import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Database,
  FileSpreadsheet,
  Loader2,
  PackageCheck,
  PackageX,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Store,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ModuleId,
  ReviewedStockItem,
  StockAlertStatus,
  StockCoverRow,
  StockIngestJob,
  StockTransferResponse,
  WorkspaceOverview,
} from '../types/pio.ts';
import {
  apiJson,
  buildScopeQuery,
  formatBytes,
  formatCurrency,
  formatNumber,
  formatQuantity,
  formatShortDate,
} from '../lib/format.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';
import { QuebusterSyncModal } from './QuebusterSyncModal.tsx';
import { SearchableSelect } from './SearchableSelect.tsx';
import { multiCacheKey, toMultiList } from '../lib/filters.ts';

interface StockTransferModuleProps {
  overview: WorkspaceOverview | null;
  canEdit?: boolean;
  region: string | string[];
  store: string | string[];
  startDate: string;
  endDate: string;
  currencySymbol: string;
  isActive: boolean;
  resetNonce: number;
  defaultCategory?: string;
  defaultSubCategory?: string;
  onNavigate: (mod: ModuleId) => void;
}

const MAX_STOCK_FILE_BYTES = 300 * 1024 * 1024;
const DIRECT_UPLOAD_THRESHOLD = 4 * 1024 * 1024;
const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024;

const COVER_PRESETS = [7, 15, 30, 45, 60, 90];
const URGENT_PRESETS = [3, 5, 7, 10, 14];

type ActiveViewTab = 'alerts' | 'reviewed' | 'transfers' | 'stores' | 'dead-stock';
type DeadStockFilterMode =
  | 'ALL'
  | 'ZERO_OPENING_AND_CLOSING'
  | 'NEGATIVE_ONLY_NO_STOCK'
  | 'HAD_PIO_SALES'
  | 'ZERO_PIO_SALES';
type ReviewedStatusFilter = 'ALL' | 'IMMEDIATE_TRANSFER' | 'NEEDS_ATTENTION';
type ReviewModalState =
  | { mode: 'create'; row: StockCoverRow }
  | { mode: 'edit'; item: ReviewedStockItem }
  | null;

interface UploadProgressState {
  fileName: string;
  totalBytes: number;
  sentBytes: number;
  pct: number;
  stage: string;
}

function formatReviewTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StockTransferModule({
  overview,
  canEdit = true,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  isActive,
  resetNonce,
  defaultCategory = 'ALL',
  defaultSubCategory = 'ALL',
  onNavigate,
}: StockTransferModuleProps) {
  const regionList = useMemo(() => toMultiList(region), [region]);
  const storeList = useMemo(() => toMultiList(store), [store]);
  const regionStr = regionList.length === 1 ? regionList[0] : 'ALL';
  const storeStr = storeList.length === 1 ? storeList[0] : 'ALL';
  const regionKey = multiCacheKey(regionList);
  const storeKey = multiCacheKey(storeList);

  const defaultReportDate = useMemo(
    () => overview?.dateRange?.max || new Date().toISOString().slice(0, 10),
    [overview?.dateRange?.max],
  );

  const [reportDateInput, setReportDateInput] = useState<string>(defaultReportDate);
  const [coverDays, setCoverDays] = useState<number>(30);
  const [customDaysInput, setCustomDaysInput] = useState<string>('30');
  const [urgentDays, setUrgentDays] = useState<number>(7);
  const [maxDistanceKm, setMaxDistanceKm] = useState<number>(50);
  const [localStoreFilter, setLocalStoreFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>(defaultCategory);
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>(defaultSubCategory);

  useEffect(() => {
    setCategoryFilter(defaultCategory || 'ALL');
    setSubCategoryFilter(defaultSubCategory || 'ALL');
  }, [defaultCategory, defaultSubCategory]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveViewTab>('alerts');
  const [deadStockFilter, setDeadStockFilter] = useState<DeadStockFilterMode>('ALL');
  const [deadStockSearch, setDeadStockSearch] = useState<string>('');
  const [showUploadPanel, setShowUploadPanel] = useState<boolean>(false);
  const [showMatchedStores, setShowMatchedStores] = useState<boolean>(false);
  const [quebusterOpen, setQuebusterOpen] = useState<boolean>(false);

  const [data, setData] = useState<StockTransferResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [activeJob, setActiveJob] = useState<StockIngestJob | null>(null);
  const [loadingSample, setLoadingSample] = useState<boolean>(false);
  const [updatingDate, setUpdatingDate] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);

  const [reviewModal, setReviewModal] = useState<ReviewModalState>(null);
  const [remarkInput, setRemarkInput] = useState<string>('');
  const [remarkError, setRemarkError] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState<boolean>(false);
  const [unmarkingKey, setUnmarkingKey] = useState<string | null>(null);
  const [reviewedSearch, setReviewedSearch] = useState<string>('');
  const [reviewedStatusFilter, setReviewedStatusFilter] = useState<ReviewedStatusFilter>('ALL');
  const [clearingReviews, setClearingReviews] = useState<boolean>(false);
  const [confirmClearReviews, setConfirmClearReviews] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastFetchedSignatureRef = useRef<string>('');
  const requestSeqRef = useRef<number>(0);
  const hasDataRef = useRef<boolean>(false);

  const pioFingerprint = `${overview?.files.length ?? 0}:${overview?.totals.rows ?? 0}`;

  // Sync default report date when PIO data loads if user hasn't uploaded yet
  useEffect(() => {
    if (overview?.dateRange?.max && !data?.hasSnapshot) {
      setReportDateInput(overview.dateRange.max);
    }
  }, [overview?.dateRange?.max, data?.hasSnapshot]);

  // Keep local store filter aligned if global top-bar store changes
  useEffect(() => {
    setLocalStoreFilter(storeStr);
  }, [storeStr, storeKey]);

  // Clear local snapshot state when workspace Reset is confirmed in top bar
  useEffect(() => {
    if (resetNonce === 0) return;
    lastFetchedSignatureRef.current = '';
    hasDataRef.current = false;
    setActiveJob(null);
    setCategoryFilter('ALL');
    setSubCategoryFilter('ALL');
    setStatusFilter('ALL');
    setSearchInput('');
    setDebouncedSearch('');
    setDeadStockFilter('ALL');
    setDeadStockSearch('');
    setShowUploadPanel(false);
    setShowMatchedStores(false);
    setData(null);
  }, [resetNonce]);

  // Debounce search text
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  const effectiveStore = localStoreFilter !== 'ALL' ? localStoreFilter : storeStr;

  const querySignature = useMemo(
    () =>
      `${regionKey}|${effectiveStore}|${startDate}|${endDate}|${categoryFilter}|${subCategoryFilter}|${coverDays}|${urgentDays}|${maxDistanceKm}|${statusFilter}|${debouncedSearch}|${pioFingerprint}|${resetNonce}`,
    [
      regionKey,
      effectiveStore,
      startDate,
      endDate,
      categoryFilter,
      subCategoryFilter,
      coverDays,
      urgentDays,
      maxDistanceKm,
      statusFilter,
      debouncedSearch,
      pioFingerprint,
      resetNonce,
    ],
  );

  const fetchAnalysis = useCallback(
    async (force = false) => {
      if (!force && lastFetchedSignatureRef.current === querySignature) {
        return;
      }
      const seq = ++requestSeqRef.current;
      if (!hasDataRef.current) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const qs = buildScopeQuery(regionStr, effectiveStore, {
          startDate,
          endDate,
          category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
          subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
          coverDays,
          urgentDays,
          maxDistanceKm,
          status: statusFilter,
          search: debouncedSearch || undefined,
          limit: 500,
        });
        const res = await apiJson<StockTransferResponse>(`/api/stock/analysis${qs}`);
        if (seq !== requestSeqRef.current) return;
        lastFetchedSignatureRef.current = querySignature;
        hasDataRef.current = true;
        setData(res);
        if (res.snapshot?.reportDate) {
          setReportDateInput(res.snapshot.reportDate);
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load stock transfer analysis.');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      regionStr,
      effectiveStore,
      startDate,
      endDate,
      categoryFilter,
      subCategoryFilter,
      coverDays,
      urgentDays,
      maxDistanceKm,
      statusFilter,
      debouncedSearch,
      querySignature,
    ],
  );

  // Refresh when module becomes visible so newly uploaded map coordinates immediately update transfer suggestions
  useEffect(() => {
    if (!isActive) return;
    void fetchAnalysis(true);
  }, [isActive, fetchAnalysis]);

  // Periodically check for updated hourly stock snapshots while tab is active
  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => {
      if (uploadProgress !== null) return;
      lastFetchedSignatureRef.current = '';
      void fetchAnalysis(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isActive, uploadProgress, fetchAnalysis]);

  const isJobRunning = (job: StockIngestJob | null): boolean =>
    job !== null &&
    (job.status === 'queued' ||
      job.status === 'validating' ||
      job.status === 'parsing' ||
      job.status === 'aggregating');

  // Poll active stock ingestion job while running
  useEffect(() => {
    if (!isJobRunning(activeJob) || !activeJob) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await apiJson<{ job: StockIngestJob }>(`/api/stock/jobs/${activeJob.jobId}`);
        setActiveJob(res.job);
        if (res.job.status === 'completed') {
          setShowUploadPanel(false);
          lastFetchedSignatureRef.current = '';
          void fetchAnalysis(true);
        } else if (res.job.status === 'failed') {
          setError(res.job.error || 'Stock file ingestion failed.');
        }
      } catch {
        // retry on next interval
      }
    }, 650);
    return () => clearInterval(timer);
  }, [activeJob, fetchAnalysis]);

  const handleUploadFile = async (file: File) => {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setError('Unsupported format. Please upload a .csv or .xlsx Stock Level or Opening & Closing Stock report.');
      return;
    }
    if (file.size > MAX_STOCK_FILE_BYTES) {
      setError('File exceeds the 300 MB limit. Please upload a file up to 300 MB.');
      return;
    }
    const chosenDate = /^\d{4}-\d{2}-\d{2}$/.test(reportDateInput)
      ? reportDateInput
      : new Date().toISOString().slice(0, 10);

    try {
      if (file.size <= DIRECT_UPLOAD_THRESHOLD) {
        setUploadProgress({
          fileName: file.name,
          totalBytes: file.size,
          sentBytes: 0,
          pct: 25,
          stage: 'Uploading stock report…',
        });
        const form = new FormData();
        form.append('file', file);
        form.append('reportDate', chosenDate);
        const res = await apiJson<{ job: StockIngestJob }>('/api/stock/upload', {
          method: 'POST',
          body: form,
        });
        setUploadProgress(null);
        setActiveJob(res.job);
        return;
      }

      // 4 MB sequential binary chunked upload for large (> 4 MB, 100 MB–300 MB) stock files
      setUploadProgress({
        fileName: file.name,
        totalBytes: file.size,
        sentBytes: 0,
        pct: 1,
        stage: 'Initializing 4 MB chunked transfer…',
      });

      const init = await apiJson<{ uploadId: string; chunkSizeBytes: number }>('/api/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, totalSizeBytes: file.size }),
      });

      const chunkSize = init.chunkSizeBytes || DEFAULT_CHUNK_BYTES;
      let offset = 0;
      let chunkIndex = 0;

      try {
        while (offset < file.size) {
          const end = Math.min(file.size, offset + chunkSize);
          const slice = file.slice(offset, end);
          const buf = await slice.arrayBuffer();

          const chunkRes = await fetch('/api/upload/chunk', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Upload-Id': init.uploadId,
              'X-Chunk-Index': String(chunkIndex),
            },
            body: buf,
          });
          if (!chunkRes.ok) {
            let msg = `Chunk ${chunkIndex + 1} failed (${chunkRes.status})`;
            try {
              const errBody = (await chunkRes.json()) as { error?: string };
              if (errBody.error) msg = errBody.error;
            } catch {
              // ignore
            }
            throw new Error(msg);
          }

          offset = end;
          chunkIndex += 1;
          const pct = Math.min(99, Math.round((offset / file.size) * 100));
          setUploadProgress({
            fileName: file.name,
            totalBytes: file.size,
            sentBytes: offset,
            pct,
            stage: `Uploading chunk ${chunkIndex} (${formatBytes(offset)} / ${formatBytes(file.size)})…`,
          });
        }

        setUploadProgress({
          fileName: file.name,
          totalBytes: file.size,
          sentBytes: file.size,
          pct: 100,
          stage: 'Finalizing file and starting streaming stock parser…',
        });

        const done = await apiJson<{ job: StockIngestJob }>('/api/stock/upload/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadId: init.uploadId, reportDate: chosenDate }),
        });

        setUploadProgress(null);
        setActiveJob(done.job);
      } catch (chunkErr) {
        await fetch('/api/upload/abort', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadId: init.uploadId }),
        }).catch(() => {});
        throw chunkErr;
      }
    } catch (err) {
      setUploadProgress(null);
      setError(err instanceof Error ? err.message : 'Stock upload failed.');
    }
  };

  const handleLoadSampleSnapshot = async () => {
    setError(null);
    setLoadingSample(true);
    try {
      const res = await apiJson<{ job: StockIngestJob }>('/api/stock/sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportDate: reportDateInput || defaultReportDate }),
      });
      setActiveJob(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample stock snapshot.');
    } finally {
      setLoadingSample(false);
    }
  };

  const handleUpdateSnapshotDate = async (newDate: string) => {
    setReportDateInput(newDate);
    if (!data?.hasSnapshot || !/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return;
    setUpdatingDate(true);
    try {
      await apiJson('/api/stock/date', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportDate: newDate }),
      });
      lastFetchedSignatureRef.current = '';
      void fetchAnalysis(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report date.');
    } finally {
      setUpdatingDate(false);
    }
  };

  const handleClearSnapshot = async () => {
    setClearing(true);
    try {
      await apiJson('/api/stock', { method: 'DELETE' });
      setActiveJob(null);
      setShowUploadPanel(false);
      setCategoryFilter('ALL');
      setSubCategoryFilter('ALL');
      lastFetchedSignatureRef.current = '';
      void fetchAnalysis(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear stock snapshot.');
    } finally {
      setClearing(false);
    }
  };

  const applyCustomCoverDays = () => {
    const parsed = Math.round(Number(customDaysInput));
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 365) {
      setCoverDays(parsed);
      if (urgentDays >= parsed) {
        setUrgentDays(Math.max(1, Math.min(7, parsed - 1)));
      }
    } else {
      setCustomDaysInput(String(coverDays));
    }
  };

  const isBusy = uploadProgress !== null || isJobRunning(activeJob);
  const isStockLevelFormat = data?.snapshot?.format === 'stock-level';

  const storeChartData = useMemo(() => {
    if (!data?.storeSummaries) return [];
    return data.storeSummaries
      .filter((s) => s.sourceType === 'STORE' && (s.immediateTransferCount > 0 || s.needsAttentionCount > 0))
      .slice(0, 14)
      .map((s) => ({
        name: s.storeName.length > 18 ? `${s.storeName.slice(0, 17)}…` : s.storeName,
        fullName: s.storeName,
        storeKey: s.storeKey,
        immediate: s.immediateTransferCount,
        attention: s.needsAttentionCount,
        shortageCost: s.totalShortageCost,
      }));
  }, [data?.storeSummaries]);

  const deadStockStats = useMemo(() => {
    const list = data?.deadStock ?? [];
    let zeroBoth = 0;
    let negativeOnly = 0;
    let hadPioSales = 0;
    let zeroPioSales = 0;
    for (const d of list) {
      if (d.classification === 'NEGATIVE_ONLY_NO_STOCK') negativeOnly += 1;
      else zeroBoth += 1;
      if (d.pioObservedQty > 0 || d.pioObservedRevenue > 0) hadPioSales += 1;
      else zeroPioSales += 1;
    }
    return {
      total: list.length,
      zeroBoth,
      negativeOnly,
      hadPioSales,
      zeroPioSales,
    };
  }, [data?.deadStock]);

  const filteredDeadStock = useMemo(() => {
    const list = data?.deadStock ?? [];
    const q = deadStockSearch.trim().toLowerCase();
    return list.filter((d) => {
      if (
        deadStockFilter === 'ZERO_OPENING_AND_CLOSING' &&
        d.classification !== 'ZERO_OPENING_AND_CLOSING'
      ) {
        return false;
      }
      if (
        deadStockFilter === 'NEGATIVE_ONLY_NO_STOCK' &&
        d.classification !== 'NEGATIVE_ONLY_NO_STOCK'
      ) {
        return false;
      }
      if (
        deadStockFilter === 'HAD_PIO_SALES' &&
        d.pioObservedQty <= 0 &&
        d.pioObservedRevenue <= 0
      ) {
        return false;
      }
      if (
        deadStockFilter === 'ZERO_PIO_SALES' &&
        (d.pioObservedQty > 0 || d.pioObservedRevenue > 0)
      ) {
        return false;
      }
      if (q) {
        return (
          d.productName.toLowerCase().includes(q) ||
          d.productId.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q) ||
          d.subCategory.toLowerCase().includes(q) ||
          d.brand.toLowerCase().includes(q) ||
          d.barcode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.deadStock, deadStockFilter, deadStockSearch]);

  const reviewedStats = useMemo(() => {
    const list = data?.reviewedItems ?? [];
    let immediate = 0;
    let attention = 0;
    for (const item of list) {
      if (item.originalStatus === 'IMMEDIATE_TRANSFER') immediate += 1;
      else if (item.originalStatus === 'NEEDS_ATTENTION') attention += 1;
    }
    return { total: list.length, immediate, attention };
  }, [data?.reviewedItems]);

  const filteredReviewedItems = useMemo(() => {
    const list = data?.reviewedItems ?? [];
    const q = reviewedSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (reviewedStatusFilter !== 'ALL' && item.originalStatus !== reviewedStatusFilter) {
        return false;
      }
      if (q) {
        return (
          item.productName.toLowerCase().includes(q) ||
          item.productId.toLowerCase().includes(q) ||
          item.storeName.toLowerCase().includes(q) ||
          item.storeId.toLowerCase().includes(q) ||
          item.region.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.subCategory.toLowerCase().includes(q) ||
          item.barcode.toLowerCase().includes(q) ||
          item.remark.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.reviewedItems, reviewedStatusFilter, reviewedSearch]);

  const openCreateReviewModal = (row: StockCoverRow) => {
    setReviewModal({ mode: 'create', row });
    setRemarkInput('');
    setRemarkError(null);
  };

  const openEditReviewModal = (item: ReviewedStockItem) => {
    setReviewModal({ mode: 'edit', item });
    setRemarkInput(item.remark);
    setRemarkError(null);
  };

  const closeReviewModal = useCallback(() => {
    if (savingReview) return;
    setReviewModal(null);
    setRemarkInput('');
    setRemarkError(null);
  }, [savingReview]);

  useEffect(() => {
    if (!reviewModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeReviewModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reviewModal, closeReviewModal]);

  const handleSaveReview = async () => {
    if (!reviewModal) return;
    const trimmed = remarkInput.trim();
    if (!trimmed) {
      setRemarkError('A remark is mandatory. Please enter a reason before saving to Reviewed Stock.');
      return;
    }
    if (trimmed.length > 1000) {
      setRemarkError('Remark must be 1,000 characters or fewer.');
      return;
    }
    setSavingReview(true);
    setRemarkError(null);
    try {
      if (reviewModal.mode === 'create') {
        const { row } = reviewModal;
        await apiJson<{ item: ReviewedStockItem }>('/api/stock/review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storeKey: row.storeKey,
            productId: row.productId,
            remark: trimmed,
            fallback: {
              rowKey: row.rowKey,
              storeKey: row.storeKey,
              storeId: row.storeId,
              storeName: row.storeName,
              sourceType: row.sourceType,
              region: row.region,
              productId: row.productId,
              productName: row.productName,
              category: row.category,
              subCategory: row.subCategory,
              unit: row.unit,
              barcode: row.barcode,
              originalStatus:
                row.status === 'IMMEDIATE_TRANSFER' || row.status === 'NEEDS_ATTENTION'
                  ? row.status
                  : 'IMMEDIATE_TRANSFER',
              stockOpening: row.stockOpening,
              stockClosing: row.stockClosing,
              currentCoverDays: row.currentCoverDays,
              targetCoverQty: row.targetCoverQty,
              shortageQty: row.shortageQty,
              surplusQty: row.surplusQty,
              shortageCost: row.shortageCost,
              actionLabel: row.actionLabel,
            },
          }),
        });
      } else {
        await apiJson<{ item: ReviewedStockItem }>('/api/stock/review', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reviewKey: reviewModal.item.reviewKey,
            remark: trimmed,
          }),
        });
      }
      setReviewModal(null);
      setRemarkInput('');
      setRemarkError(null);
      lastFetchedSignatureRef.current = '';
      await fetchAnalysis(true);
    } catch (err) {
      setRemarkError(
        err instanceof Error ? err.message : 'Unable to save review remark. Please try again.',
      );
    } finally {
      setSavingReview(false);
    }
  };

  const handleUnmarkReview = async (reviewKey: string) => {
    setUnmarkingKey(reviewKey);
    setError(null);
    try {
      await apiJson<{ removed: boolean }>('/api/stock/review', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewKey }),
      });
      lastFetchedSignatureRef.current = '';
      await fetchAnalysis(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to move item back to active stock flags.',
      );
    } finally {
      setUnmarkingKey(null);
    }
  };

  const handleClearAllReviews = async () => {
    if (!confirmClearReviews) {
      setConfirmClearReviews(true);
      return;
    }
    setClearingReviews(true);
    setError(null);
    try {
      await apiJson<{ clearedCount: number }>('/api/stock/reviews', {
        method: 'DELETE',
      });
      setConfirmClearReviews(false);
      lastFetchedSignatureRef.current = '';
      await fetchAnalysis(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to clear reviewed stock entries.',
      );
    } finally {
      setClearingReviews(false);
    }
  };

  const statusMeta = (
    status: StockAlertStatus,
  ): { label: string; textClass: string; rowClass: string; dotClass: string } => {
    switch (status) {
      case 'IMMEDIATE_TRANSFER':
        return {
          label: 'IMMEDIATE TRANSFER',
          textClass: 'perf-text-bad font-bold',
          rowClass: 'perf-row-bad',
          dotClass: 'perf-dot-bad',
        };
      case 'NEEDS_ATTENTION':
        return {
          label: 'NEEDS ATTENTION',
          textClass: 'perf-text-avg font-bold',
          rowClass: 'perf-row-avg',
          dotClass: 'perf-dot-avg',
        };
      case 'OVERSTOCK_DONOR':
        return {
          label: 'DONOR SURPLUS',
          textClass: 'perf-text-good font-bold',
          rowClass: 'perf-row-good',
          dotClass: 'perf-dot-good',
        };
      case 'NO_SALES_STOCK':
        return {
          label: 'IDLE STOCK',
          textClass: 'perf-text-avg font-medium',
          rowClass: 'bg-white hover:bg-[#FAF9F5]',
          dotClass: 'perf-dot-avg',
        };
      default:
        return {
          label: 'HEALTHY',
          textClass: 'perf-text-good font-bold',
          rowClass: 'perf-row-good',
          dotClass: 'perf-dot-good',
        };
    }
  };

  const renderUploadCard = () => (
    <section className="bg-white border border-[#DDD9CE] rounded-xl p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
            Drop Store-Wise Stock Level (or Opening &amp; Closing Stock) Report
          </h2>
          <p className="text-sm text-[#5E5C56] mt-1 max-w-2xl">
            Upload your current Store-Wise Stock Level matrix (.csv or .xlsx, store names in columns
            with paired quantity and <span className="font-mono text-[#1C1C1A]">Value</span> columns)
            or a daily Opening &amp; Closing Stock file. For Stock Level files, only stores present in
            your PIO sales reports are analyzed; all{' '}
            <span className="font-mono text-[#1C1C1A]">Value</span> columns and non-sales stores are
            ignored.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && (
            <button
              type="button"
              onClick={() => setQuebusterOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] transition-colors cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>QueueBuster Auto-Sync</span>
            </button>
          )}
          {overview && overview.hasData && (
            <button
              type="button"
              disabled={isBusy || loadingSample}
              onClick={handleLoadSampleSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#0F766E] text-[#0F766E] bg-white hover:bg-[#F0FDFA] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loadingSample ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Load Sample Stock Snapshot</span>
            </button>
          )}
          {data?.hasSnapshot && (
            <button
              type="button"
              onClick={() => setShowUploadPanel(false)}
              className="px-3 py-2 text-xs font-medium text-[#5E5C56] hover:text-[#1C1C1A] border border-[#DDD9CE] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Step 1: Mandatory Report Date Picker */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-4 bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg">
        <div className="md:col-span-7">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1C1A]">
            <Calendar className="w-4 h-4 text-[#0F766E]" />
            <span>Step 1 — Select Stock Report Date</span>
          </div>
          <p className="text-xs text-[#5E5C56] mt-1">
            Tell the analyser which closing day this file represents (e.g., if you uploaded 4 months of
            PIO through 11 Dec, pick <span className="font-mono text-[#1C1C1A]">11 Dec</span>).
          </p>
        </div>
        <div className="md:col-span-5 flex flex-wrap items-center md:justify-end gap-2">
          <input
            type="date"
            value={reportDateInput}
            onChange={(e) => setReportDateInput(e.target.value)}
            aria-label="Opening and Closing Stock Report Date"
            className="px-3 py-2 text-sm font-mono bg-white border border-[#C6C1B5] rounded-lg text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A]"
          />
          {overview?.dateRange?.max && (
            <button
              type="button"
              onClick={() => setReportDateInput(overview.dateRange!.max)}
              className="px-2.5 py-2 text-xs font-medium text-[#0F766E] border border-[#DDD9CE] bg-white hover:border-[#0F766E] rounded-lg transition-colors cursor-pointer"
            >
              Match Latest PIO ({formatShortDate(overview.dateRange.max)})
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Large-file Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (isBusy) return;
          const file = e.dataTransfer.files?.[0];
          if (file) void handleUploadFile(file);
        }}
        onClick={() => {
          if (!isBusy) fileInputRef.current?.click();
        }}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-[#0F766E] bg-[#F0FDFA]'
            : 'border-[#C6C1B5] bg-[#FAF9F5]/60 hover:border-[#1C1C1A] hover:bg-[#FAF9F5]'
        } ${isBusy ? 'opacity-65 pointer-events-none' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUploadFile(file);
            e.target.value = '';
          }}
        />
        <UploadCloud className="w-8 h-8 mx-auto text-[#1C1C1A] mb-2.5" />
        <p className="text-sm font-semibold text-[#1C1C1A]">
          Drop your Store-Wise Stock Level or Opening &amp; Closing Stock file here, or click to browse
        </p>
        <p className="text-xs text-[#5E5C56] mt-1">
          Supports <span className="font-mono text-[#1C1C1A]">.csv</span> and{' '}
          <span className="font-mono text-[#1C1C1A]">.xlsx</span> up to{' '}
          <span className="font-mono text-[#1C1C1A]">300 MB</span> — matches sales-report stores automatically
        </p>
        <p className="text-[11px] text-[#5E5C56] mt-3 font-mono">
          Stock Level columns: productID · Name · Category · SubCategory · SystemCostPrice · &lt;Store&gt;
          (qty analyzed) · &lt;Store&gt; Value (ignored)
        </p>
      </div>
    </section>
  );

  return (
    <div className="space-y-6">
      {/* PIO Readiness Notice (non-blocking — user can upload stock before or after PIO) */}
      {overview && !overview.hasData && (
        <div className="bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#1C1C1A]">
                Upload PIO Sales Reports to activate Store Matching &amp; Cover-Days Comparison
              </p>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                Store-Wise Stock Level files only analyze the stores present in your uploaded PIO sales
                reports. Upload your sales reports so store columns are matched and checked against
                real daily sales velocity.
              </p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1C1C1A] text-[#F6F5F0] hover:bg-[#333330] transition-colors shrink-0 cursor-pointer"
            >
              Go to Import PIO Data
            </button>
          )}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="bg-[#FEF2F2] border border-[#B91C1C]/35 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-medium text-[#B91C1C] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Upload / Streaming Parse Progress */}
      {(uploadProgress || isJobRunning(activeJob)) && (
        <div className="bg-white border border-[#C6C1B5] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1C1A] truncate">
                  {uploadProgress ? uploadProgress.fileName : activeJob?.fileName}
                </p>
                <p className="text-xs text-[#5E5C56]">
                  {uploadProgress ? uploadProgress.stage : activeJob?.stageMessage}
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-semibold text-[#1C1C1A] tabular-nums shrink-0">
              {uploadProgress ? `${uploadProgress.pct}%` : `${activeJob?.progressPct ?? 0}%`}
            </span>
          </div>
          <div className="w-full h-2 bg-[#ECEAE2] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F766E] transition-all duration-200"
              style={{
                width: `${uploadProgress ? uploadProgress.pct : activeJob?.progressPct ?? 0}%`,
              }}
            />
          </div>
          {activeJob && activeJob.rowsProcessed > 0 && (
            <p className="text-xs font-mono text-[#5E5C56] tabular-nums">
              Indexed {formatNumber(activeJob.rowsProcessed)} store-product stock lines for{' '}
              {activeJob.reportDate}
            </p>
          )}
        </div>
      )}

      {/* Upload Dropzone (Host only; viewers see read-only waiting notice when no snapshot exists) */}
      {canEdit && (!data?.hasSnapshot || showUploadPanel) && renderUploadCard()}
      {!canEdit && !data?.hasSnapshot && !loading && (
        <section className="bg-white border border-[#DDD9CE] rounded-xl p-8 text-center max-w-2xl mx-auto my-6 space-y-3">
          <Database className="w-7 h-7 mx-auto text-[#5E5C56]" />
          <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
            Waiting for Host Stock Snapshot
          </h2>
          <p className="text-sm text-[#5E5C56] max-w-lg mx-auto">
            This session is in view-only mode. Once the host computer uploads a Store-Wise Stock
            Level or Opening &amp; Closing Stock file, cover-days and transfer insights will appear here.
          </p>
          <button
            type="button"
            onClick={() => void fetchAnalysis(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:bg-[#EFECE5] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Check for Stock Data</span>
          </button>
        </section>
      )}

      {/* Main Stock vs Cover Days Analysis Workspace */}
      {data?.hasSnapshot && data.snapshot && (
        <>
          {/* Snapshot Context Bar with Editable Report Date */}
          <section className="bg-white border border-[#DDD9CE] rounded-xl p-5 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
                  <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
                    {data.snapshot.fileName}
                  </h2>
                  {isStockLevelFormat && (
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#0F766E] bg-[#F0FDFA] border border-[#0F766E]/30 px-2 py-0.5 rounded">
                      Stock Level Matrix
                    </span>
                  )}
                  <span className="text-xs font-mono text-[#5E5C56] tabular-nums">
                    {formatBytes(data.snapshot.fileSizeBytes)} ·{' '}
                    {formatNumber(data.snapshot.rowCount)} lines ·{' '}
                    {formatNumber(data.snapshot.storeCount)}{' '}
                    {isStockLevelFormat ? 'sales stores analyzed' : 'stores'}
                    {data.snapshot.warehouseCount > 0
                      ? ` · ${formatNumber(data.snapshot.warehouseCount)} warehouses`
                      : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E5C56]">
                  <span>
                    PIO Sales Window:{' '}
                    <strong className="font-mono text-[#1C1C1A]">
                      {data.pioDateRange
                        ? `${formatShortDate(data.pioDateRange.min)} – ${formatShortDate(data.pioDateRange.max)} (${data.pioDateRange.days}d)`
                        : 'Not loaded'}
                    </strong>
                  </span>
                  <span>
                    Matched to PIO:{' '}
                    <strong className="font-mono text-[#1C1C1A]">
                      {formatNumber(data.snapshot.matchedStoreCount)} stores ·{' '}
                      {formatNumber(data.snapshot.matchedProductCount)} products
                    </strong>
                  </span>
                  {isStockLevelFormat && (
                    <>
                      <span>
                        Ignored Columns:{' '}
                        <strong className="font-mono text-[#1C1C1A]">
                          {formatNumber(data.snapshot.ignoredStoreColumns ?? 0)} non-sales stores ·
                          Value columns skipped
                        </strong>
                      </span>
                      {(data.snapshot.matchedStoreMappings?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowMatchedStores((v) => !v)}
                          className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline cursor-pointer"
                        >
                          <span>
                            {showMatchedStores
                              ? 'Hide matched store columns'
                              : `View matched store columns (${data.snapshot.matchedStoreMappings!.length})`}
                          </span>
                          {showMatchedStores ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </>
                  )}
                  {data.snapshot.negativeStockRows > 0 && (
                    <span className="text-[#B91C1C] font-medium">
                      {formatNumber(data.snapshot.negativeStockRows)} negative-stock lines detected
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {canEdit ? (
                  <>
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FAF9F5] border border-[#C6C1B5] rounded-lg text-xs">
                      <Calendar className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span className="text-[#5E5C56] font-medium">Report Day:</span>
                      <input
                        type="date"
                        value={reportDateInput}
                        disabled={updatingDate}
                        onChange={(e) => void handleUpdateSnapshotDate(e.target.value)}
                        className="font-mono font-semibold text-[#1C1C1A] bg-transparent focus:outline-none cursor-pointer"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setQuebusterOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#0F766E] hover:text-white transition-colors cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>QueueBuster Sync</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowUploadPanel((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Upload New File</span>
                    </button>

                    <button
                      type="button"
                      disabled={clearing}
                      onClick={handleClearSnapshot}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DDD9CE] text-[#B91C1C] bg-white hover:bg-[#FEF2F2] hover:border-[#B91C1C]/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  </>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FAF9F5] border border-[#DDD9CE] rounded-lg text-xs">
                    <Calendar className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span className="text-[#5E5C56] font-medium">Report Day:</span>
                    <span className="font-mono font-semibold text-[#1C1C1A]">
                      {formatShortDate(data.snapshot.reportDate)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {isStockLevelFormat && (!data.hasPioData || data.snapshot.storeCount === 0) && (
              <div className="bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-lg p-3.5 text-xs text-[#78350F] flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#1C1C1A]">
                    {!data.hasPioData
                      ? 'Waiting for PIO sales report stores:'
                      : 'No Stock Level columns matched your loaded PIO sales stores:'}
                  </span>{' '}
                  {!data.hasPioData
                    ? `Indexed ${formatNumber(data.snapshot.productCount)} products and ${formatNumber(data.snapshot.totalFileStoreColumns ?? 0)} store quantity columns (all Value columns ignored). Import your PIO sales report so the analyser knows which stores to evaluate.`
                    : `Scanned ${formatNumber(data.snapshot.totalFileStoreColumns ?? 0)} store columns in ${data.snapshot.fileName}, but none matched the stores present in your current PIO sales report.`}
                </div>
              </div>
            )}

            {isStockLevelFormat &&
              showMatchedStores &&
              (data.snapshot.matchedStoreMappings?.length ?? 0) > 0 && (
                <div className="border border-[#ECEAE2] rounded-lg bg-[#FAF9F5] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1C1C1A]">
                      Matched Sales-Report Stores ({data.snapshot.matchedStoreMappings!.length} of{' '}
                      {data.snapshot.totalFileStoreColumns ?? data.snapshot.matchedStoreMappings!.length}{' '}
                      file store columns · quantity only, Value columns ignored)
                    </span>
                  </div>
                  <div className="max-h-56 overflow-y-auto border border-[#DDD9CE] rounded-md bg-white">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#ECEAE2] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                          <th className="py-1.5 px-2.5">Sales Report Store</th>
                          <th className="py-1.5 px-2.5">Region</th>
                          <th className="py-1.5 px-2.5">Stock Level Column (Qty)</th>
                          <th className="py-1.5 px-2.5">Match Method</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEAE2]">
                        {data.snapshot.matchedStoreMappings!.map((m) => (
                          <tr key={m.salesStoreKey}>
                            <td className="py-1.5 px-2.5 font-medium text-[#1C1C1A]">
                              {m.salesStoreName}
                              {m.salesStoreCode ? (
                                <span className="ml-1.5 font-mono text-[11px] text-[#5E5C56]">
                                  #{m.salesStoreCode}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-1.5 px-2.5 text-[#5E5C56]">{m.region}</td>
                            <td className="py-1.5 px-2.5 font-mono text-[#0F766E]">
                              {m.stockColumn}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono text-[11px] text-[#5E5C56]">
                              {m.matchType === 'code'
                                ? 'Store ID'
                                : m.matchType === 'exact-name'
                                  ? 'Exact Name'
                                  : 'Fuzzy Name'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {/* Cover Days Target, Red Alert Threshold & Store Filter Controls */}
            <div className="pt-4 border-t border-[#ECEAE2] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              {/* Target Cover Days */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5E5C56] mr-1">
                  Cover Target
                </span>
                {COVER_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setCoverDays(d);
                      setCustomDaysInput(String(d));
                      if (urgentDays >= d) setUrgentDays(Math.max(1, Math.min(7, d - 1)));
                    }}
                    className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                      coverDays === d
                        ? 'bg-[#1C1C1A] text-[#F6F5F0] border-[#1C1C1A]'
                        : 'bg-white text-[#1C1C1A] border-[#DDD9CE] hover:border-[#1C1C1A]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
                <div className="inline-flex items-center border border-[#C6C1B5] rounded-md bg-white overflow-hidden">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={customDaysInput}
                    onChange={(e) => setCustomDaysInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyCustomCoverDays();
                    }}
                    className="w-14 px-2 py-1 text-xs font-mono text-[#1C1C1A] focus:outline-none tabular-nums"
                    aria-label="Custom cover days"
                  />
                  <button
                    type="button"
                    onClick={applyCustomCoverDays}
                    className="px-2 py-1 text-xs font-medium bg-[#FAF9F5] border-l border-[#DDD9CE] text-[#1C1C1A] hover:bg-[#ECEAE2] cursor-pointer"
                  >
                    Set
                  </button>
                </div>
              </div>

              {/* Red Immediate Alert Threshold */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
                    Red Alert ≤
                  </span>
                  {URGENT_PRESETS.filter((u) => u < coverDays).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUrgentDays(u)}
                      className={`px-2 py-1 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                        urgentDays === u
                          ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                          : 'bg-white text-[#B91C1C] border-[#B91C1C]/35 hover:border-[#B91C1C]'
                      }`}
                    >
                      {u}d
                    </button>
                  ))}
                </div>

                {refreshing && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#5E5C56]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
                    <span>Updating…</span>
                  </span>
                )}
              </div>
            </div>

            {/* Store, Category & Sub-Category Filters */}
            <div className="pt-3 border-t border-[#ECEAE2] flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5E5C56]">
                Filter Scope
              </span>

              <SearchableSelect
                ariaLabel="Filter stock by store"
                value={localStoreFilter}
                onChange={setLocalStoreFilter}
                options={[
                  { value: 'ALL', label: `All Stores (${data.storeSummaries.length})` },
                  ...data.storeSummaries.map((st) => ({
                    value: st.storeKey,
                    label: st.storeName,
                    hint:
                      st.immediateTransferCount > 0
                        ? `${st.immediateTransferCount} RED`
                        : undefined,
                  })),
                ]}
                searchPlaceholder="Search store..."
                variant="compact"
                className="w-[230px]"
              />

              <SearchableSelect
                ariaLabel="Filter stock by category"
                value={categoryFilter}
                onChange={(nextCat) => {
                  setCategoryFilter(nextCat);
                  setSubCategoryFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: `All Categories (${data.categories.length})` },
                  ...data.categories.map((cat) => ({ value: cat, label: cat })),
                ]}
                searchPlaceholder="Search category..."
                variant="compact"
                className="w-[215px]"
              />

              <SearchableSelect
                ariaLabel="Filter stock by sub-category"
                value={subCategoryFilter}
                onChange={setSubCategoryFilter}
                disabled={data.subCategories.length === 0}
                options={[
                  { value: 'ALL', label: `All Sub-Categories (${data.subCategories.length})` },
                  ...data.subCategories.map((sub) => ({ value: sub, label: sub })),
                ]}
                searchPlaceholder="Search sub-category..."
                variant="compact"
                className="w-[225px]"
              />

              {(localStoreFilter !== 'ALL' ||
                categoryFilter !== 'ALL' ||
                subCategoryFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalStoreFilter('ALL');
                    setCategoryFilter('ALL');
                    setSubCategoryFilter('ALL');
                  }}
                  className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          </section>

          {/* 4 KPI Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="perf-card-bad rounded-xl p-5 card-interactive">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider perf-text-bad">
                  Immediate Transfer (Red)
                </span>
                <AlertTriangle className="w-4 h-4 perf-text-bad" />
              </div>
              <p className="mt-2 font-mono text-3xl font-bold perf-text-bad tabular-nums">
                {formatNumber(data.summary.immediateTransferCount)}
              </p>
              <p className="mt-1.5 text-xs text-[#5E5C56]">
                {formatNumber(data.summary.zeroStockWithDemandCount)} stockouts/negative · ≤{' '}
                {data.urgentDays}d cover · Shortage{' '}
                <span className="font-mono font-semibold perf-text-bad">
                  {formatCurrency(data.summary.totalShortageCost, currencySymbol)}
                </span>
                {data.summary.reviewedCount > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('reviewed')}
                      className="font-semibold perf-text-good hover:underline cursor-pointer"
                    >
                      {formatNumber(data.summary.reviewedCount)} moved to Reviewed Stock
                    </button>
                  </>
                )}
              </p>
            </div>

            <div className="perf-card-avg rounded-xl p-5 card-interactive">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider perf-text-avg">
                  Needs Attention Soon
                </span>
                <Store className="w-4 h-4 perf-text-avg" />
              </div>
              <p className="mt-2 font-mono text-3xl font-bold perf-text-avg tabular-nums">
                {formatNumber(data.summary.needsAttentionCount)}
              </p>
              <p className="mt-1.5 text-xs text-[#5E5C56]">
                Between {data.urgentDays}d and {Math.round(data.coverDays * 0.6)}d cover (below 60%
                of {data.coverDays}d target)
              </p>
            </div>

            <div className="perf-card-good rounded-xl p-5 card-interactive">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider perf-text-good">
                  Internal Transfers Ready
                </span>
                <ArrowLeftRight className="w-4 h-4 perf-text-good" />
              </div>
              <p className="mt-2 font-mono text-3xl font-bold perf-text-good tabular-nums">
                {formatNumber(data.summary.suggestedTransferCount)}
              </p>
              <p className="mt-1.5 text-xs text-[#5E5C56]">
                Transferable value{' '}
                <span className="font-mono font-semibold text-[#1C1C1A]">
                  {formatCurrency(data.summary.totalTransferableValue, currencySymbol)}
                </span>{' '}
                · {formatNumber(data.summary.vendorPoRequiredCount)} need Vendor PO
              </p>
            </div>

            <div className="perf-card-good rounded-xl p-5 card-interactive">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider perf-text-good">
                  {isStockLevelFormat ? 'Current Stock & Donors' : 'Closing Stock & Donors'}
                </span>
                <PackageCheck className="w-4 h-4 perf-text-good" />
              </div>
              <p className="mt-2 font-mono text-3xl font-bold text-[#1C1C1A] tabular-nums">
                {formatCurrency(data.summary.totalClosingCost, currencySymbol)}
              </p>
              <p className="mt-1.5 text-xs text-[#5E5C56]">
                <span className="perf-text-good font-semibold">
                  {formatNumber(data.summary.healthyCount)} healthy
                </span>{' '}
                · {formatNumber(data.summary.overstockCount)} overstock/WH donors ·{' '}
                {formatNumber(data.summary.noSalesStockCount)} idle SKUs
              </p>
            </div>
          </section>

          {/* View Navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD9CE]">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'alerts'
                    ? 'border-[#DC2626] perf-text-bad'
                    : 'border-transparent text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                Flagged Stock &amp; Cover Check
                {data.summary.immediateTransferCount > 0 && (
                  <span className="ml-2 font-mono text-xs font-bold perf-text-bad">
                    ({formatNumber(data.summary.immediateTransferCount)} RED)
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmClearReviews(false);
                  setActiveTab('reviewed');
                }}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'reviewed'
                    ? 'border-[#16A34A] perf-text-good'
                    : 'border-transparent text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                Reviewed Stock
                <span
                  className={`ml-2 font-mono text-xs ${
                    data.summary.reviewedCount > 0
                      ? 'font-bold perf-text-good'
                      : 'text-[#5E5C56]'
                  }`}
                >
                  ({formatNumber(data.summary.reviewedCount)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('transfers')}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'transfers'
                    ? 'border-[#16A34A] perf-text-good'
                    : 'border-transparent text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                Internal Transfer Plan
                <span className="ml-2 font-mono text-xs font-bold perf-text-good">
                  ({formatNumber(data.summary.suggestedTransferCount)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('stores')}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'stores'
                    ? 'border-[#EAB308] perf-text-avg'
                    : 'border-transparent text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                Store Risk Overview
                <span className="ml-2 font-mono text-xs text-[#5E5C56]">
                  ({formatNumber(data.storeSummaries.length)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('dead-stock')}
                className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'dead-stock'
                    ? 'border-[#DC2626] perf-text-bad'
                    : 'border-transparent text-[#5E5C56] hover:text-[#1C1C1A]'
                }`}
              >
                Dead Stock
                <span className="ml-2 font-mono text-xs font-semibold perf-text-bad">
                  ({formatNumber(data.summary.deadStockCount)})
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 pb-2">
              {activeTab === 'alerts' && (
                <>
                  <ExportXlsxButton
                    list="stock-alerts"
                    region={region}
                    store={effectiveStore}
                    startDate={startDate}
                    endDate={endDate}
                    label="Export Flagged (.xlsx)"
                    extraParams={{
                      category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                      subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                      coverDays,
                      urgentDays,
                      status: statusFilter === 'ALL' ? 'FLAGGED' : statusFilter,
                      search: debouncedSearch || undefined,
                    }}
                  />
                  <ExportXlsxButton
                    list="stock-full-snapshot"
                    region={region}
                    store={effectiveStore}
                    startDate={startDate}
                    endDate={endDate}
                    label="Export Full Audit"
                    extraParams={{
                      category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                      subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                      coverDays,
                      urgentDays,
                      status: 'ALL',
                      search: debouncedSearch || undefined,
                    }}
                  />
                </>
              )}
              {activeTab === 'reviewed' && (
                <ExportXlsxButton
                  list="stock-reviewed"
                  region={region}
                  store={effectiveStore}
                  startDate={startDate}
                  endDate={endDate}
                  label="Export Reviewed (.xlsx)"
                  extraParams={{
                    category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                    subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                    coverDays,
                    urgentDays,
                    status: reviewedStatusFilter !== 'ALL' ? reviewedStatusFilter : undefined,
                    search: reviewedSearch.trim() || debouncedSearch || undefined,
                  }}
                />
              )}
              {activeTab === 'transfers' && (
                <ExportXlsxButton
                  list="stock-transfer-plan"
                  region={region}
                  store={effectiveStore}
                  startDate={startDate}
                  endDate={endDate}
                  label="Download Transfer Plan (.xlsx)"
                  extraParams={{
                    category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                    subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                    coverDays,
                    urgentDays,
                    maxDistanceKm,
                  }}
                />
              )}
              {activeTab === 'dead-stock' && (
                <ExportXlsxButton
                  list="stock-dead-stock"
                  region={region}
                  store="ALL"
                  startDate={startDate}
                  endDate={endDate}
                  label="Export Dead Stock (.xlsx)"
                  extraParams={{
                    category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                    subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                    coverDays,
                    urgentDays,
                    search: deadStockSearch.trim() || undefined,
                  }}
                />
              )}
            </div>
          </div>

          {/* TAB 1: FLAGGED STOCK & COVER CHECK */}
          {activeTab === 'alerts' && (
            <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#ECEAE2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'ALL', label: `All (${formatNumber(data.summary.totalEvaluatedRows)})`, tone: 'neutral' as const },
                    {
                      id: 'IMMEDIATE_TRANSFER',
                      label: `Immediate Transfer (${formatNumber(data.summary.immediateTransferCount)})`,
                      tone: 'bad' as const,
                    },
                    {
                      id: 'NEEDS_ATTENTION',
                      label: `Needs Attention (${formatNumber(data.summary.needsAttentionCount)})`,
                      tone: 'avg' as const,
                    },
                    {
                      id: 'OVERSTOCK_DONOR',
                      label: `Donor Surplus (${formatNumber(data.summary.overstockCount)})`,
                      tone: 'good' as const,
                    },
                    {
                      id: 'HEALTHY',
                      label: `Healthy (${formatNumber(data.summary.healthyCount)})`,
                      tone: 'good' as const,
                    },
                    {
                      id: 'NO_SALES_STOCK',
                      label: `Idle Stock (${formatNumber(data.summary.noSalesStockCount)})`,
                      tone: 'avg' as const,
                    },
                  ].map((f) => {
                    const isActive = statusFilter === f.id;
                    const cls =
                      f.tone === 'bad'
                        ? isActive
                          ? 'bg-[#DC2626] text-white border-[#DC2626]'
                          : 'perf-card-bad perf-text-bad'
                        : f.tone === 'avg'
                          ? isActive
                            ? 'bg-[#CA8A04] text-white border-[#CA8A04]'
                            : 'perf-card-avg perf-text-avg'
                          : f.tone === 'good'
                            ? isActive
                              ? 'bg-[#15803D] text-white border-[#15803D]'
                              : 'perf-card-good perf-text-good'
                            : isActive
                              ? 'bg-[#1C1C1A] text-[#F6F5F0] border-[#1C1C1A]'
                              : 'bg-white text-[#5E5C56] border-[#DDD9CE] hover:border-[#1C1C1A] hover:text-[#1C1C1A]';
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${cls}`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full lg:w-72">
                  <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search store, product, ID, barcode…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#C6C1B5] rounded-lg text-[#1C1C1A] focus:outline-none focus:bg-white focus:border-[#1C1C1A]"
                  />
                </div>
              </div>

              {loading && !data ? (
                <div className="p-12 text-center text-sm text-[#5E5C56] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Evaluating closing stock against {coverDays}-day cover requirement…</span>
                </div>
              ) : data.items.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-[#0F766E] mx-auto" />
                  <p className="text-sm font-medium text-[#1C1C1A]">
                    No stock lines match this filter.
                  </p>
                  <p className="text-xs text-[#5E5C56]">
                    Switch status filter or clear category/search filters to inspect all evaluated products.
                  </p>
                </div>
              ) : (
                <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-70' : 'opacity-100'}`}>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                        <th className="py-2.5 px-3">Flag</th>
                        <th className="py-2.5 px-3">Store / Source</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3 text-right">
                          {isStockLevelFormat ? 'Current Stock' : 'Opening → Closing'}
                        </th>
                        <th className="py-2.5 px-3 text-right">PIO Pace / Day</th>
                        <th className="py-2.5 px-3 text-right">Cover Left</th>
                        <th className="py-2.5 px-3 text-right">Target ({coverDays}d)</th>
                        <th className="py-2.5 px-3 text-right">Gap / Surplus</th>
                        <th className="py-2.5 px-3">Internal Transfer Action</th>
                        {canEdit && <th className="py-2.5 px-3 text-right">Review</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] text-xs">
                      {data.items.map((row) => {
                        const meta = statusMeta(row.status);
                        const isRed = row.status === 'IMMEDIATE_TRANSFER';
                        const isFlagged =
                          row.status === 'IMMEDIATE_TRANSFER' || row.status === 'NEEDS_ATTENTION';
                        return (
                          <tr key={row.rowKey} className={`${meta.rowClass} transition-colors`}>
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                                <span className={`text-[11px] tracking-wide ${meta.textClass}`}>
                                  {meta.label}
                                </span>
                              </div>
                              {row.stockClosing < 0 && (
                                <div className="text-[10px] font-mono text-[#B91C1C] mt-0.5 pl-3.5">
                                  Negative stock
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top">
                              <div className="font-semibold text-[#1C1C1A]">{row.storeName}</div>
                              <div className="text-[11px] text-[#5E5C56] font-mono">
                                {row.region} · {row.sourceType} #{row.storeId}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top max-w-[230px]">
                              <div className="font-semibold text-[#1C1C1A] truncate" title={row.productName}>
                                {row.productName}
                              </div>
                              <div className="text-[11px] text-[#5E5C56] font-mono truncate">
                                ID {row.productId} · {row.category}
                                {row.subCategory && row.subCategory !== 'Uncategorized'
                                  ? ` / ${row.subCategory}`
                                  : ''}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {!isStockLevelFormat && (
                                <div className="text-[#5E5C56] text-[11px]">
                                  {formatQuantity(row.stockOpening, row.unit)} →
                                </div>
                              )}
                              <div
                                className={`font-semibold ${
                                  row.stockClosing <= 0 && row.adjustedDailyQty > 0
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#1C1C1A]'
                                }`}
                              >
                                {formatQuantity(row.stockClosing, row.unit)}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {row.adjustedDailyQty > 0 ? (
                                <>
                                  <div className="text-[#1C1C1A]">
                                    {formatQuantity(row.dailyAvgQty, row.unit)}/d
                                  </div>
                                  <div className="text-[11px] text-[#5E5C56]">
                                    {row.observedDays}d PIO ({row.trend})
                                  </div>
                                </>
                              ) : (
                                <span className="text-[#8A877F]">No PIO sales</span>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {row.currentCoverDays !== null ? (
                                <span
                                  className={`font-bold ${
                                    isRed
                                      ? 'text-[#B91C1C]'
                                      : row.status === 'NEEDS_ATTENTION'
                                        ? 'text-[#B45309]'
                                        : row.status === 'OVERSTOCK_DONOR'
                                          ? 'text-[#0F766E]'
                                          : 'text-[#1C1C1A]'
                                  }`}
                                >
                                  {row.currentCoverDays.toFixed(1)}d
                                </span>
                              ) : (
                                <span className="text-[#8A877F]">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {row.targetCoverQty > 0 ? (
                                <span className="text-[#1C1C1A]">
                                  {formatQuantity(row.targetCoverQty, row.unit)}
                                </span>
                              ) : (
                                <span className="text-[#8A877F]">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {row.shortageQty > 0 ? (
                                <>
                                  <div className={isRed ? 'font-bold text-[#B91C1C]' : 'font-semibold text-[#B45309]'}>
                                    -{formatQuantity(row.shortageQty, row.unit)}
                                  </div>
                                  <div className="text-[11px] text-[#5E5C56]">
                                    {formatCurrency(row.shortageCost, currencySymbol)}
                                  </div>
                                </>
                              ) : row.surplusQty > 0 ? (
                                <div className="font-semibold text-[#0F766E]">
                                  +{formatQuantity(row.surplusQty, row.unit)}
                                </div>
                              ) : (
                                <span className="text-[#5E5C56]">Balanced</span>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top max-w-[290px]">
                              <div
                                className={`font-semibold ${
                                  isRed
                                    ? 'text-[#B91C1C]'
                                    : row.suggestedTransferQty > 0
                                      ? 'text-[#0F766E]'
                                      : 'text-[#1C1C1A]'
                                }`}
                              >
                                {row.actionLabel}
                              </div>
                              <p className="text-[11px] text-[#5E5C56] mt-0.5 leading-snug">
                                {row.reason}
                              </p>
                            </td>

                            {canEdit && (
                              <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                                {isFlagged ? (
                                  <button
                                    type="button"
                                    onClick={() => openCreateReviewModal(row)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-[#0F766E]/40 bg-white text-[#0F766E] hover:bg-[#0F766E] hover:text-white hover:border-[#0F766E] transition-colors cursor-pointer"
                                    title="Mark as Review Done with a mandatory remark and move out of Immediate Transfer"
                                  >
                                    <ClipboardCheck className="w-3.5 h-3.5" />
                                    <span>Review Done</span>
                                  </button>
                                ) : (
                                  <span className="text-[#8A877F]">—</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {data.totalFilteredItems > data.items.length && (
                <div className="px-4 py-2.5 bg-[#FAF9F5] border-t border-[#ECEAE2] text-xs text-[#5E5C56] flex items-center justify-between">
                  <span>
                    Showing top {formatNumber(data.items.length)} of{' '}
                    {formatNumber(data.totalFilteredItems)} matching store-product lines (sorted by
                    highest urgency first).
                  </span>
                  <span className="font-mono">Use Export (.xlsx) to download up to 20,000 rows</span>
                </div>
              )}
            </section>
          )}

          {/* TAB: REVIEWED STOCK (SEPARATE FROM IMMEDIATE TRANSFER) */}
          {activeTab === 'reviewed' && (
            <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#ECEAE2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#1C1C1A] flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#0F766E]" />
                    <span>Reviewed Stock ({formatNumber(data.summary.reviewedCount)})</span>
                  </h3>
                  <p className="text-xs text-[#5E5C56] mt-0.5">
                    Flagged items marked <strong className="text-[#1C1C1A]">Review Done</strong>{' '}
                    with a mandatory remark. They are kept here separately and excluded from{' '}
                    <strong className="text-[#B91C1C]">Immediate Transfer</strong>, active risk
                    counts, and suggested transfer plans.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEdit && data.reviewedItems.length > 0 && (
                    confirmClearReviews ? (
                      <div className="inline-flex items-center gap-1.5 bg-[#FEF2F2] border border-[#B91C1C]/35 rounded-md px-2.5 py-1">
                        <span className="text-[11px] font-medium text-[#B91C1C]">
                          Move all back?
                        </span>
                        <button
                          type="button"
                          disabled={clearingReviews}
                          onClick={() => void handleClearAllReviews()}
                          className="text-[11px] font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] px-2 py-0.5 rounded cursor-pointer disabled:opacity-60"
                        >
                          {clearingReviews ? 'Clearing…' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          disabled={clearingReviews}
                          onClick={() => setConfirmClearReviews(false)}
                          className="text-[11px] font-medium text-[#5E5C56] hover:text-[#1C1C1A] px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleClearAllReviews()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DDD9CE] bg-white text-[#5E5C56] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {debouncedSearch.trim() !== '' && (
                <div className="px-4 py-2 bg-[#FFFBEB] border-b border-[#F59E0B]/30 text-xs text-[#92400E] flex items-center justify-between gap-2">
                  <span>
                    Filtered by Flagged Stock search query:{' '}
                    <strong className="font-mono">{debouncedSearch}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedSearch('');
                    }}
                    className="font-semibold underline hover:text-[#78350F] cursor-pointer"
                  >
                    Clear search
                  </button>
                </div>
              )}

              <div className="p-4 border-b border-[#ECEAE2] bg-[#FAF9F5]/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All Reviewed (${formatNumber(reviewedStats.total)})` },
                      {
                        id: 'IMMEDIATE_TRANSFER',
                        label: `Was Immediate (${formatNumber(reviewedStats.immediate)})`,
                      },
                      {
                        id: 'NEEDS_ATTENTION',
                        label: `Was Needs Attention (${formatNumber(reviewedStats.attention)})`,
                      },
                    ] as Array<{ id: ReviewedStatusFilter; label: string }>
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setReviewedStatusFilter(btn.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        reviewedStatusFilter === btn.id
                          ? 'bg-[#1C1C1A] text-[#F6F5F0] border-[#1C1C1A]'
                          : 'bg-white text-[#5E5C56] border-[#DDD9CE] hover:border-[#1C1C1A] hover:text-[#1C1C1A]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full lg:w-80">
                  <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={reviewedSearch}
                    onChange={(e) => setReviewedSearch(e.target.value)}
                    placeholder="Search store, product, or remark…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A]"
                  />
                </div>
              </div>

              {filteredReviewedItems.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <ClipboardCheck className="w-7 h-7 text-[#0F766E] mx-auto" />
                  <p className="text-sm font-medium text-[#1C1C1A]">
                    {data.reviewedItems.length === 0
                      ? 'No stock items have been marked as Review Done yet.'
                      : 'No reviewed stock items match your filter or search.'}
                  </p>
                  <p className="text-xs text-[#5E5C56]">
                    {data.reviewedItems.length === 0
                      ? 'Open Flagged Stock & Cover Check and click Review Done on any flagged row to enter a mandatory remark and move it here.'
                      : 'Clear the search or switch the original-flag filter to view all reviewed items.'}
                  </p>
                </div>
              ) : (
                <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-70' : 'opacity-100'}`}>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                        <th className="py-2.5 px-3">Original Flag</th>
                        <th className="py-2.5 px-3">Store / Source</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3 text-right">Stock &amp; Cover</th>
                        <th className="py-2.5 px-3 min-w-[260px]">Remark</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Reviewed</th>
                        {canEdit && <th className="py-2.5 px-3 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] text-xs">
                      {filteredReviewedItems.map((item) => {
                        const wasImmediate = item.originalStatus === 'IMMEDIATE_TRANSFER';
                        const isBusy = unmarkingKey === item.reviewKey;
                        const wasEdited = item.updatedAt && item.updatedAt !== item.reviewedAt;
                        return (
                          <tr
                            key={item.reviewKey}
                            className="perf-row-good transition-colors"
                          >
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    wasImmediate ? 'perf-dot-bad' : 'perf-dot-avg'
                                  }`}
                                />
                                <span
                                  className={`text-[11px] font-semibold tracking-wide ${
                                    wasImmediate ? 'perf-text-bad' : 'perf-text-avg'
                                  }`}
                                >
                                  {wasImmediate ? 'WAS IMMEDIATE' : 'WAS ATTENTION'}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono font-bold perf-text-good mt-1 pl-3.5">
                                REVIEW DONE
                              </div>
                              {!item.inCurrentSnapshot && (
                                <div className="text-[10px] font-mono text-[#8A877F] mt-0.5 pl-3.5">
                                  Not in current snapshot
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top">
                              <div className="font-semibold text-[#1C1C1A]">{item.storeName}</div>
                              <div className="text-[11px] text-[#5E5C56] font-mono">
                                {item.region} · {item.sourceType} #{item.storeId}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top max-w-[230px]">
                              <div
                                className="font-semibold text-[#1C1C1A] truncate"
                                title={item.productName}
                              >
                                {item.productName}
                              </div>
                              <div className="text-[11px] text-[#5E5C56] font-mono truncate">
                                ID {item.productId} · {item.category}
                                {item.subCategory && item.subCategory !== 'Uncategorized'
                                  ? ` / ${item.subCategory}`
                                  : ''}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-[#1C1C1A]">
                                {formatQuantity(item.stockClosing, item.unit)}
                              </div>
                              <div className="text-[11px] text-[#5E5C56]">
                                {item.currentCoverDays !== null
                                  ? `${item.currentCoverDays.toFixed(1)}d cover`
                                  : '— cover'}
                                {item.shortageQty > 0
                                  ? ` · -${formatQuantity(item.shortageQty, item.unit)}`
                                  : ''}
                              </div>
                              {item.shortageCost > 0 && (
                                <div className="text-[10px] text-[#8A877F]">
                                  {formatCurrency(item.shortageCost, currencySymbol)} gap
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top max-w-[360px]">
                              <div className="bg-[#FAF9F5] border border-[#E5E2D9] rounded-lg px-3 py-2 text-xs text-[#1C1C1A] whitespace-pre-wrap break-words leading-relaxed">
                                {item.remark}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top whitespace-nowrap text-[11px] text-[#5E5C56] font-mono">
                              <div>{formatReviewTimestamp(item.reviewedAt)}</div>
                              {wasEdited && (
                                <div className="text-[10px] text-[#8A877F] mt-0.5">
                                  Edited {formatReviewTimestamp(item.updatedAt)}
                                </div>
                              )}
                            </td>

                            {canEdit && (
                              <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => openEditReviewModal(item)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:border-[#1C1C1A] hover:bg-[#FAF9F5] transition-colors cursor-pointer disabled:opacity-50"
                                    title="Edit review remark"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleUnmarkReview(item.reviewKey)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-[#DDD9CE] bg-white text-[#5E5C56] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors cursor-pointer disabled:opacity-50"
                                    title="Move back to active flagged stock"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <RotateCcw className="w-3 h-3" />
                                    )}
                                    <span>Move Back</span>
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 2: INTERNAL TRANSFER PLAN */}
          {activeTab === 'transfers' && (
            <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#ECEAE2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#1C1C1A]">
                    Ready-to-Invoke Internal Stock Transfers ({data.snapshot.reportDate})
                  </h3>
                  <p className="text-xs text-[#5E5C56] mt-0.5">
                    {data.mapProximity?.hasLocations ? (
                      <>
                        Using your uploaded store coordinates — store-to-store transfers are
                        strictly restricted to nearby stores within{' '}
                        <strong className="text-[#0F766E]">
                          {data.mapProximity.maxDistanceKm} km
                        </strong>{' '}
                        ({formatNumber(data.mapProximity.matchedStores)} stores mapped
                        {data.mapProximity.filteredOutFarCount > 0
                          ? ` · ${formatNumber(data.mapProximity.filteredOutFarCount)} far pair(s) skipped`
                          : ''}
                        ).
                      </>
                    ) : (
                      <>
                        Matches red-flagged &amp; low-cover stores against central warehouses and
                        overstocked donor stores (same region prioritized first) without dropping any
                        donor store below its own {coverDays}-day target. Upload coordinates in{' '}
                        <strong>View on Map</strong> to restrict transfers to nearby stores only.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {data.mapProximity?.hasLocations && (
                    <div className="inline-flex items-center gap-1.5 text-xs">
                      <span className="text-[#5E5C56] font-medium">Max Distance:</span>
                      <select
                        aria-label="Maximum distance for nearby internal transfers"
                        value={maxDistanceKm}
                        onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                        className="px-2 py-1 rounded-lg bg-[#FAF9F5] border border-[#C6C1B5] text-[#1C1C1A] font-mono text-xs cursor-pointer focus:outline-none focus:border-[#1C1C1A]"
                      >
                        {[5, 10, 15, 25, 50, 100].map((km) => (
                          <option key={km} value={km}>
                            ≤ {km} km
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="text-xs font-mono text-[#1C1C1A] tabular-nums">
                    {formatNumber(data.transferPlan.length)} transfer orders ·{' '}
                    {formatCurrency(data.summary.totalTransferableValue, currencySymbol)}
                  </div>
                </div>
              </div>

              {data.transferPlan.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <ArrowLeftRight className="w-7 h-7 text-[#5E5C56] mx-auto" />
                  <p className="text-sm font-medium text-[#1C1C1A]">
                    No internal transfer matches found in the current scope.
                  </p>
                  <p className="text-xs text-[#5E5C56]">
                    Either all stores are healthy, or shortages require fresh Vendor Purchase Orders
                    because no donor store/warehouse holds excess stock for those SKUs.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                        <th className="py-2.5 px-3">ID &amp; Priority</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">From Donor → To Receiving Store</th>
                        <th className="py-2.5 px-3 text-right">Transfer Qty</th>
                        <th className="py-2.5 px-3 text-right">Recipient Cover</th>
                        <th className="py-2.5 px-3 text-right">Donor Cover</th>
                        <th className="py-2.5 px-3 text-right">Est. Cost</th>
                        <th className="py-2.5 px-3">Dispatch Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] text-xs">
                      {data.transferPlan.map((tr) => {
                        const isImmediate = tr.priority === 'Immediate';
                        return (
                          <tr
                            key={tr.transferId}
                            className={
                              isImmediate ? 'perf-row-bad' : 'perf-row-avg'
                            }
                          >
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#1C1C1A]">
                                {tr.transferId}
                              </div>
                              <div
                                className={`text-[11px] font-bold mt-0.5 ${
                                  isImmediate ? 'perf-text-bad' : 'perf-text-avg'
                                }`}
                              >
                                {isImmediate ? 'IMMEDIATE' : 'REPLENISH'}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top max-w-[200px]">
                              <div className="font-semibold text-[#1C1C1A] truncate" title={tr.productName}>
                                {tr.productName}
                              </div>
                              <div className="text-[11px] text-[#5E5C56] font-mono truncate">
                                ID {tr.productId} · {tr.category}
                                {tr.subCategory && tr.subCategory !== 'Uncategorized'
                                  ? ` / ${tr.subCategory}`
                                  : ''}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold perf-text-good">
                                  {tr.fromStoreName}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#5E5C56] shrink-0" />
                                <span className="font-semibold text-[#1C1C1A]">
                                  {tr.toStoreName}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#5E5C56] mt-0.5">
                                {tr.fromSourceType} ({tr.fromRegion}) → {tr.toRegion}
                                {tr.distanceKm != null ? (
                                  <span className="font-mono font-semibold perf-text-good">
                                    {' '}
                                    · {tr.distanceKm.toFixed(1)} km away
                                  </span>
                                ) : !tr.sameRegion ? (
                                  ' · Cross-Region'
                                ) : (
                                  ' · Same Region'
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono font-bold text-[#1C1C1A] tabular-nums whitespace-nowrap">
                              {formatQuantity(tr.transferQty, tr.unit)}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              <span className={isImmediate ? 'perf-text-bad font-bold' : 'perf-text-avg font-semibold'}>
                                {tr.recipientCoverDaysBefore.toFixed(1)}d
                              </span>
                              <span className="text-[#5E5C56] mx-1">→</span>
                              <span className="perf-text-good font-bold">
                                {tr.recipientCoverDaysAfter.toFixed(1)}d
                              </span>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap text-[#5E5C56]">
                              {tr.donorCoverDaysBefore !== null && tr.donorCoverDaysAfter !== null
                                ? `${tr.donorCoverDaysBefore.toFixed(1)}d → ${tr.donorCoverDaysAfter.toFixed(1)}d`
                                : tr.fromSourceType === 'WAREHOUSE'
                                  ? 'Central WH'
                                  : 'Idle Stock'}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap text-[#1C1C1A]">
                              {formatCurrency(tr.transferValue, currencySymbol)}
                            </td>

                            <td className="py-3 px-3 align-top max-w-[260px] text-[11px] text-[#5E5C56] leading-snug">
                              {tr.reason}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: STORE RISK OVERVIEW */}
          {activeTab === 'stores' && (
            <div className="space-y-5">
              {storeChartData.length > 0 && (
                <section className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#1C1C1A]">
                        Top Stores Requiring Immediate Transfer (Red) vs Attention (Amber)
                      </h3>
                      <p className="text-xs text-[#5E5C56] mt-0.5">
                        Count of active products at each store falling below ≤ {urgentDays}d cover
                        (Red) or below {Math.round(coverDays * 0.6)}d cover (Amber) as of{' '}
                        {data.snapshot.reportDate}.
                      </p>
                    </div>
                    <ExportXlsxButton
                      list="stock-store-risk"
                      region={region}
                      store={effectiveStore}
                      startDate={startDate}
                      endDate={endDate}
                      label="Download Graph"
                      extraParams={{
                        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
                        subCategory: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
                        coverDays,
                        urgentDays,
                      }}
                    />
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={storeChartData}
                        margin={{ top: 8, right: 16, left: 0, bottom: 28 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECEAE2" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: '#5E5C56' }}
                          interval={0}
                          angle={-22}
                          textAnchor="end"
                          height={56}
                        />
                        <YAxis tick={{ fontSize: 11, fill: '#5E5C56' }} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            borderColor: '#C6C1B5',
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                          formatter={(value, name) => [
                            formatNumber(Number(value)),
                            name === 'immediate'
                              ? 'Immediate Transfer (Red)'
                              : 'Needs Attention (Amber)',
                          ]}
                        />
                        <Bar
                          dataKey="immediate"
                          stackId="risk"
                          fill="#DC2626"
                          radius={[0, 0, 0, 0]}
                          name="immediate"
                        />
                        <Bar
                          dataKey="attention"
                          stackId="risk"
                          fill="#EAB308"
                          radius={[4, 4, 0, 0]}
                          name="attention"
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                <div className="p-4 border-b border-[#ECEAE2]">
                  <h3 className="font-display text-sm font-semibold text-[#1C1C1A]">
                    Store-by-Store Stock Health &amp; Transfer Readiness
                  </h3>
                  <p className="text-xs text-[#5E5C56] mt-0.5">
                    Click any store row to drill directly into that store&apos;s red-flagged products.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                        <th className="py-2.5 px-3">Store / Source</th>
                        <th className="py-2.5 px-3">Region</th>
                        <th className="py-2.5 px-3 text-right">Total SKUs</th>
                        <th className="py-2.5 px-3 text-right perf-text-bad">Immediate (Red)</th>
                        <th className="py-2.5 px-3 text-right perf-text-avg">Attention</th>
                        <th className="py-2.5 px-3 text-right perf-text-good">Healthy</th>
                        <th className="py-2.5 px-3 text-right perf-text-good">Donor Surplus</th>
                        <th className="py-2.5 px-3 text-right">Negative Rows</th>
                        <th className="py-2.5 px-3 text-right">Shortage Cost</th>
                        <th className="py-2.5 px-3 text-right">
                          {isStockLevelFormat ? 'Stock Value' : 'Closing Value'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] text-xs">
                      {data.storeSummaries.map((st) => (
                        <tr
                          key={st.storeKey}
                          onClick={() => {
                            setLocalStoreFilter(st.storeKey);
                            setStatusFilter(
                              st.immediateTransferCount > 0 ? 'IMMEDIATE_TRANSFER' : 'ALL',
                            );
                            setActiveTab('alerts');
                          }}
                          className={`cursor-pointer transition-colors ${
                            st.immediateTransferCount > 0
                              ? 'perf-row-bad'
                              : st.needsAttentionCount > 0
                                ? 'perf-row-avg'
                                : 'perf-row-good'
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#1C1C1A]">{st.storeName}</div>
                            <div className="text-[11px] font-mono text-[#5E5C56]">
                              {st.sourceType} #{st.storeId}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[#5E5C56]">{st.region}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {formatNumber(st.totalSkus)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold tabular-nums perf-text-bad">
                            {formatNumber(st.immediateTransferCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums perf-text-avg">
                            {formatNumber(st.needsAttentionCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums perf-text-good">
                            {formatNumber(st.healthyCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums perf-text-good">
                            {formatNumber(st.overstockCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums perf-text-bad">
                            {st.negativeStockCount > 0 ? formatNumber(st.negativeStockCount) : '0'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums perf-text-bad font-semibold">
                            {formatCurrency(st.totalShortageCost, currencySymbol)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1C1C1A]">
                            {formatCurrency(st.totalClosingCost, currencySymbol)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: DEAD STOCK (ZERO OPENING & CLOSING QUANTITY ACROSS ALL STORES) */}
          {activeTab === 'dead-stock' && (
            <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#ECEAE2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#1C1C1A]">
                    {isStockLevelFormat
                      ? `Dead Stock — Zero Current Quantity Across All Matched Stores (${data.snapshot.reportDate})`
                      : `Dead Stock — Zero Opening & Closing Quantity Across All Stores (${data.snapshot.reportDate})`}
                  </h3>
                  <p className="text-xs text-[#5E5C56] mt-0.5">
                    Products present in the stock data that{' '}
                    <strong className="text-[#1C1C1A]">not a single store</strong> has in stock (
                    {isStockLevelFormat ? (
                      <span className="font-mono text-[#1C1C1A]">currentStock ≤ 0</span>
                    ) : (
                      <>
                        <span className="font-mono text-[#1C1C1A]">stockOpening ≤ 0</span> and{' '}
                        <span className="font-mono text-[#1C1C1A]">stockClosing ≤ 0</span>
                      </>
                    )}{' '}
                    across every {isStockLevelFormat ? 'matched sales store' : 'store'}).
                    {effectiveStore !== 'ALL' && (
                      <span className="ml-1 text-[#0F766E] font-medium">
                        (Evaluated network-wide across all stores.)
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#5E5C56] tabular-nums shrink-0">
                  <span>
                    Total: <strong className="text-[#1C1C1A]">{formatNumber(data.totalDeadStockCount)}</strong> SKUs
                  </span>
                  <span>·</span>
                  <span>
                    Zero Qty:{' '}
                    <strong className="text-[#1C1C1A]">{formatNumber(deadStockStats.zeroBoth)}</strong>
                  </span>
                  {deadStockStats.negativeOnly > 0 && (
                    <>
                      <span>·</span>
                      <span>
                        Neg Only:{' '}
                        <strong className="text-[#B91C1C]">{formatNumber(deadStockStats.negativeOnly)}</strong>
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>
                    Had PIO Sales:{' '}
                    <strong className="text-[#B45309]">{formatNumber(deadStockStats.hadPioSales)}</strong>
                  </span>
                </div>
              </div>

              {/* Dead Stock Sub-Filters & Instant Search */}
              <div className="p-4 border-b border-[#ECEAE2] bg-[#FAF9F5]/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All (${formatNumber(deadStockStats.total)})` },
                      {
                        id: 'ZERO_OPENING_AND_CLOSING',
                        label: `${isStockLevelFormat ? 'Zero Stock Qty' : 'Zero Opening & Closing Qty'} (${formatNumber(deadStockStats.zeroBoth)})`,
                      },
                      ...(deadStockStats.negativeOnly > 0
                        ? [
                            {
                              id: 'NEGATIVE_ONLY_NO_STOCK' as DeadStockFilterMode,
                              label: `Negative Qty Only (${formatNumber(deadStockStats.negativeOnly)})`,
                            },
                          ]
                        : []),
                      {
                        id: 'HAD_PIO_SALES',
                        label: `Had PIO Sales (${formatNumber(deadStockStats.hadPioSales)})`,
                      },
                      {
                        id: 'ZERO_PIO_SALES',
                        label: `Zero PIO Sales (${formatNumber(deadStockStats.zeroPioSales)})`,
                      },
                    ] as Array<{ id: DeadStockFilterMode; label: string }>
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setDeadStockFilter(btn.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        deadStockFilter === btn.id
                          ? 'bg-[#1C1C1A] text-[#F6F5F0] border-[#1C1C1A]'
                          : 'bg-white text-[#5E5C56] border-[#DDD9CE] hover:border-[#1C1C1A] hover:text-[#1C1C1A]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full lg:w-72">
                  <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={deadStockSearch}
                    onChange={(e) => setDeadStockSearch(e.target.value)}
                    placeholder="Search dead stock product, ID, barcode…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A]"
                  />
                </div>
              </div>

              {filteredDeadStock.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <PackageX className="w-7 h-7 text-[#5E5C56] mx-auto" />
                  <p className="text-sm font-medium text-[#1C1C1A]">
                    No dead stock products match the current filters.
                  </p>
                  <p className="text-xs text-[#5E5C56]">
                    {data.totalDeadStockCount === 0
                      ? 'Every product in this stock snapshot has positive opening or closing quantity in at least one store.'
                      : 'Clear the category, sub-category, or search filters to view all zero-quantity products across all stores.'}
                  </p>
                </div>
              ) : (
                <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-70' : 'opacity-100'}`}>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-[11px] font-semibold uppercase tracking-wider text-[#5E5C56]">
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">Category / Sub-Category</th>
                        <th className="py-2.5 px-3 text-right">Stores Checked</th>
                        {isStockLevelFormat ? (
                          <th className="py-2.5 px-3 text-right">Current Qty</th>
                        ) : (
                          <>
                            <th className="py-2.5 px-3 text-right">Opening Qty</th>
                            <th className="py-2.5 px-3 text-right">Closing Qty</th>
                            <th className="py-2.5 px-3 text-right">Warehouse Qty</th>
                          </>
                        )}
                        <th className="py-2.5 px-3 text-right">PIO Sales (Observed)</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2] text-xs">
                      {filteredDeadStock.map((item) => {
                        const isNegOnly = item.classification === 'NEGATIVE_ONLY_NO_STOCK';
                        return (
                          <tr
                            key={item.productId}
                            className={`${isNegOnly ? 'perf-row-bad' : 'perf-row-avg'} transition-colors`}
                          >
                            <td className="py-3 px-3 align-top max-w-[260px]">
                              <div className="font-semibold text-[#1C1C1A] truncate" title={item.productName}>
                                {item.productName}
                              </div>
                              <div className="text-[11px] text-[#5E5C56] font-mono truncate">
                                ID {item.productId}
                                {item.barcode ? ` · ${item.barcode}` : ''}
                                {!item.isActive ? ' · Inactive' : ''}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top max-w-[220px]">
                              <div className="font-medium text-[#1C1C1A] truncate">{item.category}</div>
                              <div className="text-[11px] text-[#5E5C56] truncate">
                                {item.subCategory}
                                {item.brand && item.brand !== 'Unbranded' ? ` · ${item.brand}` : ''}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-[#1C1C1A]">
                                {formatNumber(item.storeCount)}{' '}
                                {item.storeCount === 1 ? 'store' : 'stores'} (0 in stock)
                              </div>
                              {item.regions.length > 0 && (
                                <div
                                  className="text-[11px] text-[#5E5C56] font-sans max-w-[170px] truncate ml-auto"
                                  title={item.regions.join(', ')}
                                >
                                  {item.regions.join(', ')}
                                </div>
                              )}
                            </td>

                            {isStockLevelFormat ? (
                              <td className="py-3 px-3 align-top text-right font-mono font-bold tabular-nums whitespace-nowrap text-[#B91C1C]">
                                {formatQuantity(item.totalClosingQty, item.unit)}
                              </td>
                            ) : (
                              <>
                                <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap text-[#5E5C56]">
                                  {formatQuantity(item.totalOpeningQty, item.unit)}
                                </td>

                                <td className="py-3 px-3 align-top text-right font-mono font-bold tabular-nums whitespace-nowrap text-[#B91C1C]">
                                  {formatQuantity(item.totalClosingQty, item.unit)}
                                </td>

                                <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                                  {item.warehouseClosingQty > 0 ? (
                                    <span className="font-semibold text-[#0F766E]">
                                      {formatQuantity(item.warehouseClosingQty, item.unit)}
                                    </span>
                                  ) : (
                                    <span className="text-[#8A877F]">0</span>
                                  )}
                                </td>
                              </>
                            )}

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                              {item.pioObservedQty > 0 || item.pioObservedRevenue > 0 ? (
                                <>
                                  <div className="text-[#1C1C1A] font-medium">
                                    {formatQuantity(item.pioObservedQty, item.unit)}
                                  </div>
                                  <div className="text-[11px] text-[#5E5C56]">
                                    {formatCurrency(item.pioObservedRevenue, currencySymbol)} ·{' '}
                                    {item.pioActiveStores} st
                                  </div>
                                </>
                              ) : (
                                <span className="text-[#8A877F]">No PIO sales</span>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    isNegOnly ? 'bg-[#B91C1C]' : 'bg-[#5E5C56]'
                                  }`}
                                />
                                <span
                                  className={`text-[11px] font-semibold tracking-wide ${
                                    isNegOnly ? 'text-[#B91C1C]' : 'text-[#1C1C1A]'
                                  }`}
                                >
                                  {isNegOnly ? 'NEGATIVE QTY ONLY' : 'ZERO QTY ALL STORES'}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {data.totalDeadStockCount > data.deadStock.length && (
                <div className="px-4 py-2.5 bg-[#FAF9F5] border-t border-[#ECEAE2] text-xs text-[#5E5C56] flex items-center justify-between">
                  <span>
                    Showing {formatNumber(data.deadStock.length)} of{' '}
                    {formatNumber(data.totalDeadStockCount)} dead stock products.
                  </span>
                  <span className="font-mono">Use Export Dead Stock (.xlsx) to download full list</span>
                </div>
              )}
            </section>
          )}
        </>
      )}
      {canEdit && (
        <QuebusterSyncModal
          open={quebusterOpen}
          onClose={() => setQuebusterOpen(false)}
          onSnapshotUpdated={() => {
            lastFetchedSignatureRef.current = '';
            void fetchAnalysis(true);
          }}
        />
      )}

      {/* Mandatory Remark Modal for Review Done / Edit Remark */}
      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1C1A]/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
          onClick={closeReviewModal}
        >
          <div
            className="w-full max-w-lg bg-white border border-[#DDD9CE] rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#ECEAE2] flex items-start justify-between gap-3">
              <div>
                <h3
                  id="review-modal-title"
                  className="font-display text-base font-semibold text-[#1C1C1A] flex items-center gap-2"
                >
                  <ClipboardCheck className="w-4 h-4 text-[#0F766E]" />
                  <span>
                    {reviewModal.mode === 'create'
                      ? 'Mark as Review Done'
                      : 'Edit Review Remark'}
                  </span>
                </h3>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  {reviewModal.mode === 'create'
                    ? 'Enter a mandatory remark to move this item out of Immediate Transfer and into Reviewed Stock.'
                    : 'Update the remark saved with this reviewed stock item. Remarks cannot be left blank.'}
                </p>
              </div>
              <button
                type="button"
                disabled={savingReview}
                onClick={closeReviewModal}
                aria-label="Close modal"
                className="p-1 rounded-md text-[#5E5C56] hover:text-[#1C1C1A] hover:bg-[#FAF9F5] transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Item context summary */}
              {(() => {
                const ctx =
                  reviewModal.mode === 'create'
                    ? {
                        productName: reviewModal.row.productName,
                        productId: reviewModal.row.productId,
                        storeName: reviewModal.row.storeName,
                        region: reviewModal.row.region,
                        status: reviewModal.row.status,
                        stockClosing: reviewModal.row.stockClosing,
                        unit: reviewModal.row.unit,
                        currentCoverDays: reviewModal.row.currentCoverDays,
                      }
                    : {
                        productName: reviewModal.item.productName,
                        productId: reviewModal.item.productId,
                        storeName: reviewModal.item.storeName,
                        region: reviewModal.item.region,
                        status: reviewModal.item.originalStatus,
                        stockClosing: reviewModal.item.stockClosing,
                        unit: reviewModal.item.unit,
                        currentCoverDays: reviewModal.item.currentCoverDays,
                      };
                const isRed = ctx.status === 'IMMEDIATE_TRANSFER';
                return (
                  <div className="bg-[#FAF9F5] border border-[#E5E2D9] rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#1C1C1A]">{ctx.productName}</span>
                      <span
                        className={`font-mono text-[10px] font-bold shrink-0 ${
                          isRed ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {isRed ? 'IMMEDIATE TRANSFER' : 'NEEDS ATTENTION'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5E5C56] font-mono">
                      {ctx.storeName} ({ctx.region}) · ID {ctx.productId} · Stock{' '}
                      {formatQuantity(ctx.stockClosing, ctx.unit)} ·{' '}
                      {ctx.currentCoverDays !== null
                        ? `${ctx.currentCoverDays.toFixed(1)}d cover`
                        : '— cover'}
                    </div>
                  </div>
                );
              })()}

              {/* Mandatory remark input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="review-remark-input"
                    className="text-xs font-semibold text-[#1C1C1A]"
                  >
                    Remark <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#8A877F] tabular-nums">
                    {remarkInput.length} / 1000
                  </span>
                </div>
                <textarea
                  id="review-remark-input"
                  autoFocus
                  rows={4}
                  maxLength={1000}
                  value={remarkInput}
                  onChange={(e) => {
                    setRemarkInput(e.target.value);
                    if (remarkError && e.target.value.trim()) {
                      setRemarkError(null);
                    }
                  }}
                  placeholder="Example: Stock already dispatched via DC truck #14, or verified store shelf count — no transfer needed."
                  className={`w-full px-3 py-2 text-xs rounded-lg border bg-white text-[#1C1C1A] placeholder:text-[#8A877F] focus:outline-none resize-y ${
                    remarkError
                      ? 'border-[#B91C1C] focus:border-[#B91C1C]'
                      : 'border-[#C6C1B5] focus:border-[#1C1C1A]'
                  }`}
                />
                {remarkError ? (
                  <p className="text-xs text-[#B91C1C] font-medium">{remarkError}</p>
                ) : (
                  <p className="text-[11px] text-[#5E5C56]">
                    Mandatory — items cannot be saved to Reviewed Stock without a remark.
                  </p>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF9F5] border-t border-[#ECEAE2] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingReview}
                onClick={closeReviewModal}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:bg-[#FAF9F5] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!remarkInput.trim() || savingReview}
                onClick={() => void handleSaveReview()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#0D625C] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {savingReview ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>
                      {reviewModal.mode === 'create'
                        ? 'Save & Move to Reviewed'
                        : 'Save Remark'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
