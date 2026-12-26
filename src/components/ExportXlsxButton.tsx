import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import type { ExportListId } from '../types/pio.ts';
import { buildScopeQuery } from '../lib/format.ts';

interface ExportXlsxButtonProps {
  list: ExportListId;
  region: string | string[];
  store: string | string[];
  startDate?: string;
  endDate?: string;
  label?: string;
  size?: 'sm' | 'md';
  extraParams?: Record<string, string | string[] | number | boolean | undefined>;
}

export function ExportXlsxButton({
  list,
  region,
  store,
  startDate,
  endDate,
  label = 'Download List',
  size = 'sm',
  extraParams = {},
}: ExportXlsxButtonProps) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const qs = buildScopeQuery(region, store, {
        list,
        startDate,
        endDate,
        ...extraParams,
      });
      const res = await fetch(`/api/export/xlsx${qs}`);
      if (!res.ok) {
        throw new Error('Export failed');
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const fileName = match ? match[1] : `${list}.xlsx`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // keep UI clean; user can retry
    } finally {
      setDownloading(false);
    }
  };

  const sizeClass =
    size === 'sm' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-3.5 py-1.5 text-xs gap-1.5';

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className={`inline-flex items-center font-medium rounded-lg border bg-white text-[#1C1C1A] border-[#C6C1B5] hover:border-[#1C1C1A] hover:bg-[#FAF9F5] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer ${sizeClass}`}
    >
      {downloading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Download className="w-3.5 h-3.5" />
      )}
      <span>{downloading ? 'Downloading...' : label}</span>
    </button>
  );
}
