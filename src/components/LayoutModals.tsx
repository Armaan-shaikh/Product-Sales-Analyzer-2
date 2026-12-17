import { X } from 'lucide-react';
import type { AnalysisSettings } from '../types/pio.ts';

interface SettingsModalProps {
  open: boolean;
  settings: AnalysisSettings;
  onChange: (next: AnalysisSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ open, settings, onChange, onClose }: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Analysis Settings"
    >
      <div className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-lg overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD9CE]">
          <h2 className="text-base font-semibold text-[#1C1C1A]">Analysis Preferences</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] hover:text-[#1C1C1A] cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-[#1C1C1A] mb-1.5">
              Currency Symbol
            </label>
            <div className="flex gap-2">
              {['₹', '$', '€', '£'].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onChange({ ...settings, currencySymbol: sym })}
                  className={`px-4 py-2 text-sm font-mono rounded-lg border transition-colors cursor-pointer ${
                    settings.currencySymbol === sym
                      ? 'bg-[#1C1C1A] text-white border-[#1C1C1A]'
                      : 'bg-white text-[#1C1C1A] border-[#DDD9CE] hover:bg-[#EFECE5]'
                  }`}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pref-topn"
                className="block text-sm font-medium text-[#1C1C1A] mb-1.5"
              >
                Default Top-N (Store View)
              </label>
              <input
                id="pref-topn"
                type="number"
                min={10}
                max={100}
                value={settings.defaultTopN}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    defaultTopN: Math.min(100, Math.max(10, Number(e.target.value) || 25)),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-[#DDD9CE] rounded-lg bg-white focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>
            <div>
              <label
                htmlFor="pref-bottomn"
                className="block text-sm font-medium text-[#1C1C1A] mb-1.5"
              >
                Default Bottom-N (Store View)
              </label>
              <input
                id="pref-bottomn"
                type="number"
                min={5}
                max={25}
                value={settings.defaultBottomN}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    defaultBottomN: Math.min(25, Math.max(5, Number(e.target.value) || 15)),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-[#DDD9CE] rounded-lg bg-white focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="pref-disc-threshold"
                className="text-sm font-medium text-[#1C1C1A]"
              >
                Discount Outlier Threshold (Data Checks)
              </label>
              <span className="text-sm font-mono tabular-nums text-[#1C1C1A]">
                {settings.discountOutlierThresholdPct}%
              </span>
            </div>
            <input
              id="pref-disc-threshold"
              type="range"
              min={15}
              max={60}
              step={5}
              value={settings.discountOutlierThresholdPct}
              onChange={(e) =>
                onChange({
                  ...settings,
                  discountOutlierThresholdPct: Number(e.target.value),
                })
              }
              className="w-full accent-[#1C1C1A]"
            />
            <p className="text-xs text-[#5E5C56] mt-1">
              Lines discounted above this percentage are flagged under Product Data Checks.
            </p>
          </div>

          <label className="flex items-start gap-3 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.flagScientificBarcodes}
              onChange={(e) =>
                onChange({ ...settings, flagScientificBarcodes: e.target.checked })
              }
              className="mt-1 accent-[#1C1C1A]"
            />
            <div>
              <div className="text-sm font-medium text-[#1C1C1A]">
                Flag Scientific-Notation Barcodes
              </div>
              <div className="text-xs text-[#5E5C56]">
                Detect spreadsheet-truncated barcodes such as 8.30611E+12 during data quality audits.
              </div>
            </div>
          </label>
        </div>

        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResetModalProps {
  open: boolean;
  fileCount: number;
  isResetting: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ResetModal({
  open,
  fileCount,
  isResetting,
  onConfirm,
  onClose,
}: ResetModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Reset Workspace"
    >
      <div className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-md overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#DDD9CE] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#1C1C1A]">Reset Loaded Data</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Cancel reset"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">
          <p className="text-sm text-[#5E5C56] leading-relaxed">
            This will clear all{' '}
            <span className="font-mono font-medium text-[#1C1C1A]">{fileCount}</span> loaded
            regional dataset{fileCount === 1 ? '' : 's'} and reset active region/store filters. You
            can upload fresh regional files at any time.
          </p>
        </div>
        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:bg-[#EFECE5] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isResetting}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#B91C1C] text-white hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer"
          >
            {isResetting ? 'Resetting...' : 'Reset All Data'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface InfoModalProps {
  open: boolean;
  onClose: () => void;
}

export function InfoModal({ open, onClose }: InfoModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="PIO Analyser Guide"
    >
      <div className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#DDD9CE] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#1C1C1A]">
            PIO Analyser — Supported Schema & Architecture
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-5 text-sm text-[#5E5C56] leading-relaxed">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A] mb-1.5">
              Large Multi-Region File Ingestion
            </h3>
            <p>
              Upload one or more regional PIO exports (.csv or .xlsx) — handles 50 MB+ files up to
              300 MB per file via 4 MB chunked streaming uploads and asynchronous backend jobs so
              103+ stores and 5,000+ products are indexed without freezing your browser. Each upload
              computes a SHA-256 signature to catch duplicate uploads, validates column alignment
              against your first loaded file, and every analysis module supports direct Excel
              (.xlsx) workbook downloads.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A] mb-1.5">
              Expected PIO Columns
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-[#F6F5F0] border border-[#DDD9CE]">
                <div className="font-semibold text-[#1C1C1A] mb-1">Required Columns</div>
                <p className="font-mono text-[#5E5C56]">
                  Store Name, Order ID, Product ID, Product, Quantity Ordered, Gross Sale
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F6F5F0] border border-[#DDD9CE]">
                <div className="font-semibold text-[#1C1C1A] mb-1">Supported Enriched Columns (34-Col PIO)</div>
                <p className="font-mono text-[#5E5C56]">
                  Store ID, Region, Reference Order ID, Invoice Number, Order Sub ID, Order Date,
                  Order Time, Size, Category, Brand, Sub Category, Barcode, Batch Variant ID, HSN /
                  SAC Code, Unit, Void Amount, MRP, Void Quantity, Void Date, Void Time,
                  Manufacturer ID, Discount Total Value, Discount Remarks, Discount IDs, Discount
                  Names, Payment Mode, Bundle ID, Bundle Name
                </p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#1C1C1A] mb-1.5">
              Analytical Methodology Notes
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-[#1C1C1A]">Unit-Aware Comparison:</strong> Because PIO data
                mixes weighted items (Kilogram) and counted items (Piece), comparisons highlight
                unit differences and normalize realized price per unit, order reach %, and discount
                rate %.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Order-Grouped Baskets:</strong> Co-purchase pairs
                group all order lines by Order ID before counting combinations, alongside separate
                reporting for explicit Bundle Name fields (such as Gift Hamper).
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Single-Month Timing Scope:</strong> Date,
                weekday, and hourly views expose intra-month operational peaks and do not project
                multi-month seasonality.
              </li>
            </ul>
          </div>
        </div>
        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
