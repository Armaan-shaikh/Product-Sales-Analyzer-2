import { Database, Upload } from 'lucide-react';

interface EmptyDataStateProps {
  title: string;
  description: string;
  onGoToImport: () => void;
  onLoadSample: () => void;
  isLoadingSample: boolean;
}

export function EmptyDataState({
  title,
  description,
  onGoToImport,
  onLoadSample,
  isLoadingSample,
}: EmptyDataStateProps) {
  return (
    <div className="bg-white border border-[#DDD9CE] rounded-xl p-10 text-center max-w-2xl mx-auto my-10">
      <div className="w-12 h-12 rounded-xl bg-[#EFECE5] border border-[#DDD9CE] flex items-center justify-center mx-auto mb-5 text-[#1C1C1A]">
        <Database className="w-5 h-5" />
      </div>
      <h2 className="text-xl font-semibold text-[#1C1C1A] mb-2">{title}</h2>
      <p className="text-sm text-[#5E5C56] leading-relaxed mb-7 max-w-lg mx-auto">{description}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onGoToImport}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#1C1C1A] text-[#F6F5F0] hover:bg-[#33322E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Import Regional Files
        </button>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isLoadingSample}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:bg-[#EFECE5] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isLoadingSample ? 'Loading Sample Dataset...' : 'Load 4-Region Sample Dataset'}
        </button>
      </div>
    </div>
  );
}
