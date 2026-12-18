import { useCallback, useEffect, useState } from 'react';
import { Check, Cloud, Copy, Globe, Loader2, RefreshCw, Shield, Square, X } from 'lucide-react';
import { apiJson } from '../lib/format.ts';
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

interface CloudflareTunnelStatus {
  status: 'stopped' | 'downloading' | 'starting' | 'running' | 'error';
  url: string | null;
  error: string | null;
  startedAt: string | null;
  binaryReady: boolean;
}

interface ShareInfoResponse {
  port: number;
  hostUrl: string;
  lanUrls: string[];
  cloudflare: CloudflareTunnelStatus;
}

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareModal({ open, onClose }: ShareModalProps) {
  const [info, setInfo] = useState<ShareInfoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [togglingTunnel, setTogglingTunnel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const loadShareInfo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<ShareInfoResponse>('/api/share-info');
      setInfo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch sharing status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadShareInfo();
  }, [open, loadShareInfo]);

  const cfStatus = info?.cloudflare.status;
  useEffect(() => {
    if (!open || (cfStatus !== 'downloading' && cfStatus !== 'starting')) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadShareInfo();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, cfStatus, loadShareInfo]);

  if (!open) return null;

  const startCloudflare = async () => {
    setTogglingTunnel(true);
    setError(null);
    try {
      const data = await apiJson<ShareInfoResponse>('/api/share/cloudflare/start', {
        method: 'POST',
      });
      setInfo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Cloudflare link.');
    } finally {
      setTogglingTunnel(false);
    }
  };

  const stopCloudflare = async () => {
    setTogglingTunnel(true);
    setError(null);
    try {
      const data = await apiJson<ShareInfoResponse>('/api/share/cloudflare/stop', {
        method: 'POST',
      });
      setInfo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop Cloudflare link.');
    } finally {
      setTogglingTunnel(false);
    }
  };

  const copyText = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((prev) => (prev === url ? null : prev)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const isStarting = cfStatus === 'downloading' || cfStatus === 'starting';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share View-Only Access"
    >
      <div className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#DDD9CE] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0F766E]" />
            <h2 className="text-base font-semibold text-[#1C1C1A]">
              Share View-Only Access (Mobiles &amp; Other PCs)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          <div className="p-3.5 rounded-lg bg-[#F0FDFA] border border-[#0F766E]/25 flex items-start gap-2.5 text-xs text-[#134E4A]">
            <Shield className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">View-Only Protection Active:</span> Only this host PC (
              <span className="font-mono">localhost</span>) can upload, modify, or reset data. All
              Cloudflare and LAN viewer links are strictly read-only.
            </div>
          </div>

          {loading && !info && (
            <div className="text-xs text-[#5E5C56] py-4 text-center">
              Checking Cloudflare Tunnel and LAN status...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#B91C1C]/30 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          {info && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1C1A]">
                    Cloudflare HTTPS Link (Phones &amp; Remote PCs)
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadShareInfo()}
                    disabled={loading}
                    className="inline-flex items-center gap-1 text-xs text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {info.cloudflare.status === 'running' && info.cloudflare.url ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#FAF9F5] border border-[#0F766E]">
                      <span className="font-mono text-xs text-[#1C1C1A] truncate">
                        {info.cloudflare.url}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyText(info.cloudflare.url!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white border border-[#C6C1B5] hover:border-[#1C1C1A] text-[#1C1C1A] cursor-pointer"
                        >
                          {copiedUrl === info.cloudflare.url ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void stopCloudflare()}
                          disabled={togglingTunnel}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white border border-[#B91C1C]/40 text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Square className="w-3 h-3" />
                          Stop
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#5E5C56]">
                      Anyone with this HTTPS link can view the dashboard on mobile or desktop
                      browsers—no app, VPN, or firewall setup required.
                    </p>
                  </div>
                ) : isStarting ? (
                  <div className="p-4 rounded-lg bg-[#FAF9F5] border border-[#DDD9CE] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-xs text-[#1C1C1A]">
                      <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin shrink-0" />
                      <span>
                        {info.cloudflare.status === 'downloading'
                          ? 'Downloading portable Cloudflare Tunnel (first time only)...'
                          : 'Creating secure HTTPS Cloudflare link...'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void stopCloudflare()}
                      className="px-2.5 py-1 text-xs font-medium rounded border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg bg-[#FAF9F5] border border-[#DDD9CE] space-y-3">
                    {info.cloudflare.status === 'error' && info.cloudflare.error && (
                      <div className="p-2.5 rounded bg-[#FEF2F2] border border-[#B91C1C]/30 text-xs text-[#B91C1C]">
                        {info.cloudflare.error}
                      </div>
                    )}
                    <p className="text-xs text-[#5E5C56]">
                      Generate a secure HTTPS link through Cloudflare so phones and remote laptops
                      can view your analytics anywhere without installing any app or opening firewall
                      ports.
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCloudflare()}
                      disabled={togglingTunnel}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] disabled:opacity-60 cursor-pointer"
                    >
                      <Cloud className="w-4 h-4" />
                      <span>
                        {info.cloudflare.status === 'error'
                          ? 'Retry Cloudflare Link'
                          : 'Start Cloudflare Link'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1C1A]">
                  Same-Wi-Fi / Office LAN Viewers
                </h3>
                {info.lanUrls.length > 0 ? (
                  <div className="space-y-2">
                    {info.lanUrls.map((url) => (
                      <div
                        key={url}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F5] border border-[#C6C1B5]"
                      >
                        <span className="font-mono text-xs text-[#1C1C1A] truncate">{url}</span>
                        <button
                          type="button"
                          onClick={() => void copyText(url)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white border border-[#C6C1B5] hover:border-[#1C1C1A] text-[#1C1C1A] shrink-0 cursor-pointer"
                        >
                          {copiedUrl === url ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                    <p className="text-[11px] text-[#5E5C56]">
                      For LAN links (without Cloudflare), run{' '}
                      <span className="font-mono text-[#1C1C1A]">
                        Enable Network Sharing (Firewall).bat
                      </span>{' '}
                      once if devices on the same Wi-Fi cannot connect.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#5E5C56]">No active LAN IPv4 address detected.</p>
                )}
              </div>
            </>
          )}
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
