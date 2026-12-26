import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Box,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  CloudUpload,
  Compass,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  PieChart,
  RefreshCw,
  Scale,
  ShieldCheck,
  Store,
  Target,
  Trash2,
  TrendingUp,
  Loader2,
  Database,
} from 'lucide-react';
import type {
  IngestJob,
  ModuleId,
  WorkspaceOverview,
} from '../types/pio.ts';
import { apiJson, formatBytes, formatCurrency, formatNumber } from '../lib/format.ts';
import { ExportXlsxButton } from './ExportXlsxButton.tsx';

interface DatabaseStatusResponse {
  sqliteAvailable: boolean;
  disabledReason: string | null;
  dbPath: string;
  fileSizeBytes: number;
  savedSalesFiles: number;
  hasSavedStock: boolean;
  salesInboxDir: string;
  salesInboxFiles: Array<{ fileName: string; fileSizeBytes: number }>;
}

export interface UploadTransfer {
  id: string;
  fileName: string;
  totalBytes: number;
  uploadedBytes: number;
  chunkIndex: number;
  totalChunks: number;
}

interface ImportModuleProps {
  overview: WorkspaceOverview | null;
  activeJobs: IngestJob[];
  uploadTransfers: UploadTransfer[];
  region: string;
  store: string;
  startDate: string;
  endDate: string;
  currencySymbol: string;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadSample: () => void;
  onImportInbox: () => void;
  onRemoveFile: (fileId: string) => void;
  onNavigate: (moduleId: ModuleId) => void;
  isLoadingSample: boolean;
  isImportingInbox: boolean;
  inboxNotice: string | null;
  dbRefreshNonce: number;
  uploadError: string | null;
}

const MODULE_LAUNCHERS: Array<{
  id: ModuleId;
  title: string;
  description: string;
  icon: typeof Box;
  accent: 'good' | 'avg' | 'bad';
  fullWidth?: boolean;
}> = [
  {
    id: 'product-info',
    title: 'Product Info',
    description: 'Browse items by category or brand and check sales, best store, and slowest store.',
    icon: Box,
    accent: 'good',
  },
  {
    id: 'product-sales',
    title: 'Product Sales',
    description: 'Rank items by sales value, quantity sold, or no. of bills with daily trends.',
    icon: BarChart3,
    accent: 'good',
  },
  {
    id: 'product-contribution',
    title: 'Product Contribution',
    description: 'See how much each item and category adds to total sales, quantity, and bills.',
    icon: PieChart,
    accent: 'good',
  },
  {
    id: 'product-concentration',
    title: 'Product Concentration',
    description: 'Click the 50%, 80%, and 90% sales groups to see which top items drive most sales.',
    icon: Target,
    accent: 'avg',
  },
  {
    id: 'product-comparison',
    title: 'Product Assessment Comparison',
    description: 'Compare items side-by-side or check how one item sells across every store in a region.',
    icon: Scale,
    accent: 'avg',
  },
  {
    id: 'top-of-store',
    title: 'Top of Each Store',
    description: 'Pick any store, region, or category to see its top bestsellers and slowest items.',
    icon: Store,
    accent: 'good',
  },
  {
    id: 'timing-analysis',
    title: 'Timing Analysis',
    description: 'Find out which dates, days of the week, and hours bring in the most sales.',
    icon: CalendarClock,
    accent: 'avg',
  },
  {
    id: 'data-checks',
    title: 'Product Data Checks',
    description: 'Click any check box to view missing codes, bad barcodes, price errors, or conflicting item info.',
    icon: ShieldCheck,
    accent: 'bad',
  },
  {
    id: 'prediction',
    title: 'Sales Prediction',
    description: 'Forecast item sales for any number of upcoming days (7d to 90d or custom) with plain English notes.',
    icon: TrendingUp,
    accent: 'good',
  },
  {
    id: 'recommendation',
    title: 'Stock Recommendation',
    description: 'Pick a store to see what to buy more or drop, or pick an item to see where to send more stock.',
    icon: Compass,
    accent: 'avg',
  },
  {
    id: 'cover-days',
    title: 'Cover Days Requirement',
    description: 'Find how much stock quantity each store needs for 30 days (or any custom number of days).',
    icon: CalendarRange,
    accent: 'avg',
  },
  {
    id: 'stock-transfer',
    title: 'Stock Management',
    description: 'Upload a stock sheet, flag low-stock stores in red, and plan nearby store-to-store transfers.',
    icon: ArrowLeftRight,
    accent: 'bad',
    fullWidth: true,
  },
];

export function ImportModule({
  overview,
  activeJobs,
  uploadTransfers,
  region,
  store,
  startDate,
  endDate,
  currencySymbol,
  onUploadFiles,
  onLoadSample,
  onImportInbox,
  onRemoveFile,
  onNavigate,
  isLoadingSample,
  isImportingInbox,
  inboxNotice,
  dbRefreshNonce,
  uploadError,
}: ImportModuleProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dbStatus, setDbStatus] = useState<DatabaseStatusResponse | null>(null);

  const loadDbStatus = useCallback(async () => {
    try {
      const res = await apiJson<DatabaseStatusResponse>('/api/database/status');
      setDbStatus(res);
    } catch {
      // ignore if older server running
    }
  }, []);

  useEffect(() => {
    void loadDbStatus();
  }, [loadDbStatus, dbRefreshNonce, overview?.files.length]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const runningJobs = activeJobs.filter(
    (j) => j.status === 'queued' || j.status === 'validating' || j.status === 'parsing' || j.status === 'aggregating',
  );
  const failedJobs = activeJobs.filter((j) => j.status === 'failed').slice(0, 3);
  const loadedFiles = overview?.files || [];

  return (
    <div className="space-y-8">
      {/* Wireframe Hero: Drag & Drop Upload Zone */}
      <section>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`relative rounded-2xl border-2 border-dashed px-8 py-11 text-center transition-all duration-150 cursor-pointer ${
            isDragging
              ? 'border-[#16A34A] perf-card-good scale-[1.005]'
              : 'border-[#86EFAC] bg-white hover:border-[#16A34A] hover:shadow-[0_12px_32px_-16px_rgba(22,163,74,0.35)]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="w-16 h-16 mx-auto mb-3.5 rounded-2xl perf-card-good border flex items-center justify-center">
            <CloudUpload className="w-8 h-8 perf-text-good" strokeWidth={1.75} />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[#1C1C1A]">
            Drag &amp; Drop the Data
          </h2>
          <p className="text-sm text-[#5E5C56] mt-1.5">
            or click to browse regional PIO files (.csv, .xlsx — handles 50 MB+ files up to 300 MB via chunked upload &amp; async backend jobs)
          </p>

          <div
            className="mt-5 flex flex-wrap items-center justify-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#16A34A] text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_16px_-6px_rgba(22,163,74,0.5)]"
            >
              Browse CSV / Excel Files
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              disabled={isLoadingSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg perf-badge-avg hover:opacity-90 transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              {isLoadingSample ? 'Generating Sample Dataset...' : 'Load 4-Region Sample PIO Data'}
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="mt-3 p-3.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] text-sm text-[#991B1B] flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Active Chunked Upload Transfers & Async Background Jobs */}
        {(uploadTransfers.length > 0 || runningJobs.length > 0 || failedJobs.length > 0) && (
          <div className="mt-4 space-y-2.5">
            {uploadTransfers.map((tr) => {
              const pct =
                tr.totalBytes > 0 ? Math.min(100, Math.round((tr.uploadedBytes / tr.totalBytes) * 100)) : 0;
              return (
                <div
                  key={tr.id}
                  className="bg-white border border-[#DDD9CE] rounded-xl px-4 py-3.5"
                >
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1C1C1A] shrink-0" />
                      <span className="text-sm font-medium text-[#1C1C1A] truncate">
                        {tr.fileName}
                      </span>
                      <span className="text-xs text-[#5E5C56] font-mono shrink-0">
                        {formatBytes(tr.uploadedBytes)} / {formatBytes(tr.totalBytes)}
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#1C1C1A] shrink-0">
                      Chunk {tr.chunkIndex}/{tr.totalChunks} · {pct}%
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-[#EFECE5] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] transition-all duration-200"
                      style={{ width: `${Math.max(3, pct)}%` }}
                    />
                  </div>
                  <p className="text-xs text-[#5E5C56] mt-1.5">
                    Uploading large file in 4 MB chunks before background indexing...
                  </p>
                </div>
              );
            })}

            {runningJobs.map((job) => (
              <div
                key={job.jobId}
                className="bg-white border border-[#DDD9CE] rounded-xl px-4 py-3.5"
              >
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Loader2 className="w-4 h-4 animate-spin text-[#0F766E] shrink-0" />
                    <span className="text-sm font-medium text-[#1C1C1A] truncate">
                      {job.fileName}
                    </span>
                    <span className="text-xs text-[#5E5C56] font-mono shrink-0">
                      {formatBytes(job.fileSizeBytes)}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#1C1C1A] shrink-0">
                    {job.rowsProcessed > 0 ? `${formatNumber(job.rowsProcessed)} rows · ` : ''}
                    {job.progressPct}%
                  </div>
                </div>
                <div className="w-full h-1.5 bg-[#EFECE5] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1C1C1A] transition-all duration-300"
                    style={{ width: `${Math.max(4, job.progressPct)}%` }}
                  />
                </div>
                <p className="text-xs text-[#5E5C56] mt-1.5">{job.message}</p>
              </div>
            ))}

            {failedJobs.map((job) => (
              <div
                key={job.jobId}
                className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-sm text-[#991B1B] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span className="font-medium">{job.fileName}:</span> {job.error || job.message}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Local SQLite Database & Direct Excel Folder Import */}
      {dbStatus && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#DDD9CE] rounded-xl px-5 py-4 flex items-start gap-3">
            <div
              className={`p-2 rounded-lg border shrink-0 ${
                dbStatus.sqliteAvailable
                  ? 'bg-[#F5FBF9] border-[#0F766E]/25 text-[#0F766E]'
                  : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#B91C1C]'
              }`}
            >
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  {dbStatus.sqliteAvailable
                    ? 'Local SQLite Database Active'
                    : 'Local SQLite Database Inactive'}
                </h3>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    dbStatus.sqliteAvailable
                      ? 'bg-[#E6F4F1] text-[#0F766E]'
                      : 'bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  {dbStatus.sqliteAvailable ? 'Auto-loads on restart' : 'In-memory only'}
                </span>
              </div>
              {dbStatus.sqliteAvailable ? (
                <p className="text-xs text-[#5E5C56] mt-1">
                  Saved:{' '}
                  <strong className="text-[#1C1C1A]">
                    {dbStatus.savedSalesFiles} sales file{dbStatus.savedSalesFiles === 1 ? '' : 's'}
                  </strong>{' '}
                  · Stock snapshot:{' '}
                  <strong className="text-[#1C1C1A]">
                    {dbStatus.hasSavedStock ? 'Saved' : 'Not uploaded yet'}
                  </strong>{' '}
                  · DB Size:{' '}
                  <strong className="font-mono text-[#1C1C1A]">
                    {formatBytes(dbStatus.fileSizeBytes)}
                  </strong>
                </p>
              ) : (
                <p className="text-xs text-[#991B1B] mt-1">
                  {dbStatus.disabledReason || 'Could not initialize SQLite database.'}
                </p>
              )}
              <p className="text-[11px] font-mono text-[#6B6860] mt-1 truncate" title={dbStatus.dbPath}>
                {dbStatus.dbPath}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#DDD9CE] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="p-2 rounded-lg bg-[#F6F5F0] border border-[#DDD9CE] text-[#1C1C1A] shrink-0">
                <FolderOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[#1C1C1A]">
                  Build Database from Local Excel Folder
                </h3>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  Copy your 200+ MB <span className="font-mono">.xlsx</span> /{' '}
                  <span className="font-mono">.csv</span> files once into{' '}
                  <strong className="text-[#1C1C1A]">sales-inbox</strong> ({dbStatus.salesInboxFiles.length}{' '}
                  file{dbStatus.salesInboxFiles.length === 1 ? '' : 's'} found) and index straight
                  into SQLite without browser upload wait.
                </p>
                <p className="text-[11px] font-mono text-[#6B6860] mt-1 truncate" title={dbStatus.salesInboxDir}>
                  {dbStatus.salesInboxDir}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadDbStatus()}
                title="Refresh folder scan"
                className="p-2 rounded-lg border border-[#C6C1B5] bg-[#F6F5F0] text-[#1C1C1A] hover:bg-[#EFECE5] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onImportInbox}
                disabled={isImportingInbox}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#0D655E] transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {isImportingInbox
                  ? 'Indexing Folder...'
                  : 'Build DB from sales-inbox/'}
              </button>
            </div>
          </div>
        </section>
      )}

      {inboxNotice && (
        <div className="p-3 rounded-lg border border-[#0F766E]/30 bg-[#F5FBF9] text-xs text-[#0F766E] font-medium">
          {inboxNotice}
        </div>
      )}

      {/* Loaded Regional Files & Schema Check Table (only shown when files exist) */}
      {loadedFiles.length > 0 && (
        <section className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DDD9CE] flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#1C1C1A]">
                Combined Regional Datasets
              </h3>
              <p className="text-xs text-[#5E5C56] mt-0.5">
                {loadedFiles.length} file{loadedFiles.length === 1 ? '' : 's'} loaded ·{' '}
                {formatNumber(overview?.totals.rows || 0)} order lines ·{' '}
                {formatNumber(overview?.totals.stores || 0)} stores ·{' '}
                {formatNumber(overview?.totals.products || 0)} products ·{' '}
                {formatCurrency(overview?.totals.revenue || 0, currencySymbol)} gross sales
              </p>
            </div>
            <div className="flex items-center gap-3">
              {overview?.dateRange && (
                <div className="text-xs font-mono tabular-nums text-[#5E5C56]">
                  Period: {overview.dateRange.min} to {overview.dateRange.max}
                </div>
              )}
              <ExportXlsxButton
                list="loaded-datasets"
                region={region}
                store={store}
                startDate={startDate}
                endDate={endDate}
                label="Download List"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDD9CE] bg-[#FAF9F5] text-xs font-medium text-[#5E5C56]">
                  <th className="py-2.5 px-4">File</th>
                  <th className="py-2.5 px-4">Regions</th>
                  <th className="py-2.5 px-4 text-right">Rows</th>
                  <th className="py-2.5 px-4 text-right">Stores</th>
                  <th className="py-2.5 px-4 text-right">Products</th>
                  <th className="py-2.5 px-4 text-right">Gross Sales</th>
                  <th className="py-2.5 px-4">Validation &amp; Duplicate Check</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {loadedFiles.map((f) => {
                  const rowTone = f.isDuplicate
                    ? 'perf-row-avg'
                    : f.schemaValidation.matchesBaseline
                      ? 'perf-row-good'
                      : 'perf-row-avg';
                  return (
                  <tr key={f.fileId} className={rowTone}>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <FileSpreadsheet className={`w-4 h-4 shrink-0 ${f.isDuplicate ? 'perf-text-avg' : 'perf-text-good'}`} />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1C1C1A] truncate max-w-[240px]">
                            {f.fileName}
                          </div>
                          <div className="text-xs text-[#5E5C56] font-mono">
                            {formatBytes(f.fileSizeBytes)} · {f.schemaValidation.matchedColumns.length} cols mapped
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#1C1C1A]">
                      {f.regions.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1C1A]">
                      {formatNumber(f.rowCount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1C1A]">
                      {formatNumber(f.storeCount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1C1A]">
                      {formatNumber(f.productCount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold perf-text-good">
                      {formatCurrency(f.totalRevenue, currencySymbol)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="space-y-1">
                        {f.isDuplicate ? (
                          <div className="inline-flex items-center gap-1.5 perf-text-avg font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Duplicate flagged: {f.duplicateReason}</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 perf-text-good font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Valid unique upload</span>
                          </div>
                        )}
                        <div className={f.schemaValidation.matchesBaseline ? 'perf-text-good opacity-90' : 'perf-text-avg font-medium'}>
                          {f.schemaValidation.matchesBaseline
                            ? 'Columns match regional baseline'
                            : `Schema diff: ${f.schemaValidation.baselineMismatchDetails[0] || 'columns differ'}`}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveFile(f.fileId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#5E5C56] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                        title="Remove file from workspace"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Wireframe 3x3 + 1 Full-Width Module Launcher Grid */}
      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h3 className="text-sm font-semibold text-[#1C1C1A]">
            Analysis Modules
          </h3>
          <span className="text-xs text-[#5E5C56]">
            Select any module to run analysis across your active region or store filter
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {MODULE_LAUNCHERS.map((mod) => {
            const Icon = mod.icon;
            const iconTileCls =
              mod.accent === 'good'
                ? 'perf-card-good perf-text-good group-hover:bg-[#16A34A] group-hover:text-white group-hover:border-[#16A34A]'
                : mod.accent === 'bad'
                  ? 'perf-card-bad perf-text-bad group-hover:bg-[#DC2626] group-hover:text-white group-hover:border-[#DC2626]'
                  : 'perf-card-avg perf-text-avg group-hover:bg-[#EAB308] group-hover:text-white group-hover:border-[#EAB308]';
            const arrowCls =
              mod.accent === 'good'
                ? 'group-hover:border-[#16A34A] group-hover:bg-[#16A34A] group-hover:text-white'
                : mod.accent === 'bad'
                  ? 'group-hover:border-[#DC2626] group-hover:bg-[#DC2626] group-hover:text-white'
                  : 'group-hover:border-[#EAB308] group-hover:bg-[#EAB308] group-hover:text-white';
            const cardBorderHover =
              mod.accent === 'good'
                ? 'hover:border-[#16A34A]'
                : mod.accent === 'bad'
                  ? 'hover:border-[#DC2626]'
                  : 'hover:border-[#EAB308]';
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className={`group text-left bg-white border border-[#DDD9CE] ${cardBorderHover} rounded-2xl px-5 py-4 card-interactive flex items-center justify-between gap-4 cursor-pointer ${
                  mod.fullWidth ? 'md:col-span-2 xl:col-span-3' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors mt-0.5 ${iconTileCls}`}>
                    <Icon className="w-5 h-5" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#1C1C1A] leading-snug">
                      {mod.title}
                    </div>
                    <p className="text-xs text-[#5E5C56] mt-1 leading-relaxed line-clamp-2">
                      {mod.description}
                    </p>
                  </div>
                </div>
                <div className={`w-8 h-8 rounded-full border border-[#C6C1B5] flex items-center justify-center shrink-0 transition-colors ${arrowCls}`}>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
