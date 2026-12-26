import { Database, RefreshCw, Upload } from 'lucide-react';

interface EmptyDataStateProps {
  title: string;
  description: string;
  canEdit?: boolean;
  onGoToImport: () => void;
  onLoadSample: () => void;
  onRefresh?: () => void;
  isLoadingSample: boolean;
}

export function EmptyDataState({
  title,
  description,
  canEdit = true,
  onGoToImport,
  onLoadSample,
  onRefresh,
  isLoadingSample,
}: EmptyDataStateProps) {
  return (
    <div className="bg-white border border-[#DDD9CE] rounded-2xl p-10 text-center max-w-2xl mx-auto my-10 shadow-sm">
      <div className="w-14 h-14 rounded-2xl perf-card-good border flex items-center justify-center mx-auto mb-5 perf-text-good">
        <Database className="w-6 h-6" />
      </div>
      <h2 className="text-xl font-bold text-[#1C1C1A] mb-2">{title}</h2>
      <p className="text-sm text-[#5E5C56] leading-relaxed mb-7 max-w-lg mx-auto">{description}</p>
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToImport}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#16A34A] text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_16px_-6px_rgba(22,163,74,0.45)]"
          >
            <Upload className="w-4 h-4" />
            Import Regional Files
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            disabled={isLoadingSample}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg perf-badge-avg hover:opacity-90 transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoadingSample ? 'Loading Sample Dataset...' : 'Load 4-Region Sample Dataset'}
          </button>
        </div>
      ) : (
        onRefresh && (
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:bg-[#EFECE5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Check for Data
            </button>
          </div>
        )
      )}
    </div>
  );
}
