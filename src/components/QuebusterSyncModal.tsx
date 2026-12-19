import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/format.ts';

interface QuebusterStatusResponse {
  config: {
    reportUrl: string;
    exportSelector: string;
    intervalMinutes: number;
    enabled: boolean;
    headless: boolean;
  };
  state: 'idle' | 'login-open' | 'syncing' | 'needs-login' | 'error';
  profileExists: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  nextRunAt: string | null;
  lastDownloadedFile: string | null;
  lastError: string | null;
  lastVisitedUrl: string | null;
  hasErrorScreenshot: boolean;
  watcher: {
    watchDir: string;
    active: boolean;
    lastFileName: string | null;
    lastIngestedAt: string | null;
    lastJobId: string | null;
    lastError: string | null;
  };
}

interface QuebusterSyncModalProps {
  open: boolean;
  onClose: () => void;
  onSnapshotUpdated: () => void;
}

function formatTs(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function QuebusterSyncModal({
  open,
  onClose,
  onSnapshotUpdated,
}: QuebusterSyncModalProps) {
  const [status, setStatus] = useState<QuebusterStatusResponse | null>(null);
  const [reportUrl, setReportUrl] = useState('');
  const [exportSelector, setExportSelector] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [enabled, setEnabled] = useState(false);
  const [headless, setHeadless] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (syncForm = false) => {
      try {
        const res = await apiJson<QuebusterStatusResponse>('/api/quebuster/status');
        if (!res || typeof res !== 'object' || !('config' in res)) {
          throw new Error(
            'The running PIO Analyser server is from an older session. Close the "PIO Analyser - Local Server" window and run Start PIO Analyser.bat again.',
          );
        }
        setStatus((prev) => {
          if (
            prev?.lastSuccessAt &&
            res.lastSuccessAt &&
            prev.lastSuccessAt !== res.lastSuccessAt
          ) {
            onSnapshotUpdated();
          } else if (!prev?.lastSuccessAt && res.lastSuccessAt) {
            onSnapshotUpdated();
          }
          return res;
        });
        if (syncForm || !hydrated) {
          setReportUrl(res.config.reportUrl);
          setExportSelector(res.config.exportSelector);
          setIntervalMinutes(res.config.intervalMinutes);
          setEnabled(res.config.enabled);
          setHeadless(res.config.headless);
          setHydrated(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load QueueBuster sync status.';
        if (msg.includes('404') || msg.includes('Unexpected token')) {
          setError(
            'The running PIO Analyser server is from an older session without QueueBuster Sync. Close the "PIO Analyser - Local Server" window and re-run Start PIO Analyser.bat.',
          );
        } else {
          setError(msg);
        }
      }
    },
    [hydrated, onSnapshotUpdated],
  );

  useEffect(() => {
    if (!open) {
      setHydrated(false);
      setMessage(null);
      setError(null);
      return;
    }
    void loadStatus(true);
  }, [open, loadStatus]);

  const currentState = status?.state;
  useEffect(() => {
    if (!open || (currentState !== 'syncing' && currentState !== 'login-open')) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadStatus(false);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [open, currentState, loadStatus]);

  if (!open) return null;

  const saveConfig = async (overrides?: Partial<QuebusterStatusResponse['config']>) => {
    const res = await apiJson<QuebusterStatusResponse>('/api/quebuster/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reportUrl: overrides?.reportUrl ?? reportUrl,
        exportSelector: overrides?.exportSelector ?? exportSelector,
        intervalMinutes: overrides?.intervalMinutes ?? intervalMinutes,
        enabled: overrides?.enabled ?? enabled,
        headless: overrides?.headless ?? headless,
      }),
    });
    setStatus(res);
    return res;
  };

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await saveConfig();
      setMessage('QueueBuster sync settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenLogin = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await saveConfig();
      const res = await apiJson<QuebusterStatusResponse>('/api/quebuster/login/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportUrl }),
      });
      setStatus(res);
      setMessage(
        'Chrome opened with a persistent QueueBuster profile. Log in, go to your Stock Level report, then close that browser window.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open login browser.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseLogin = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<QuebusterStatusResponse>('/api/quebuster/login/close', {
        method: 'POST',
      });
      setStatus(res);
      if (res.lastVisitedUrl && !reportUrl.trim()) {
        setReportUrl(res.lastVisitedUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close login browser.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await saveConfig();
      const res = await apiJson<QuebusterStatusResponse>('/api/quebuster/sync', {
        method: 'POST',
      });
      setStatus(res);
      setMessage('Sync started — opening QueueBuster in the background and downloading stock file...');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start sync.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="QueueBuster Hourly Stock Sync"
    >
      <div className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#DDD9CE] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0F766E]" />
            <h2 className="text-base font-semibold text-[#1C1C1A]">
              QueueBuster Hourly Stock Auto-Sync
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Close QueueBuster sync dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#B91C1C]/35 text-xs text-[#B91C1C] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="p-3 rounded-lg bg-[#F0FDFA] border border-[#0F766E]/30 text-xs text-[#134E4A] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          {/* Step 1: Persistent Login Session */}
          <div className="p-4 rounded-xl bg-[#FAF9F5] border border-[#DDD9CE] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C1C1A]">
                  Step 1 — Sign In Once (Persistent Chrome Profile)
                </h3>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  Your QueueBuster cookies are saved locally in{' '}
                  <span className="font-mono text-[#1C1C1A]">runtime/quebuster-browser-profile</span>.
                </p>
              </div>
              {status?.state === 'login-open' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCloseLogin()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#B91C1C]/40 text-[#B91C1C] bg-white hover:bg-[#FEF2F2] cursor-pointer"
                >
                  Close Login Browser
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || status?.state === 'syncing'}
                  onClick={() => void handleOpenLogin()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] disabled:opacity-50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Login Browser</span>
                </button>
              )}
            </div>

            {status?.lastVisitedUrl && status.lastVisitedUrl !== reportUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-[#C6C1B5] text-xs">
                <div className="min-w-0 truncate">
                  <span className="text-[#5E5C56]">Last visited: </span>
                  <span className="font-mono text-[#1C1C1A]">{status.lastVisitedUrl}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReportUrl(status.lastVisitedUrl!)}
                  className="px-2.5 py-1 rounded bg-[#F0FDFA] border border-[#0F766E]/40 text-[#0F766E] font-medium shrink-0 cursor-pointer"
                >
                  Use This URL
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Report URL & Schedule */}
          <div className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="qb-report-url"
                  className="block text-xs font-semibold text-[#1C1C1A]"
                >
                  QueueBuster Store Wise Stock Level URL
                </label>
                {reportUrl.trim() !== 'https://report.queuebuster.co/reports/storeWiseStockLevel' && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportUrl('https://report.queuebuster.co/reports/storeWiseStockLevel')
                    }
                    className="text-[11px] font-medium text-[#0F766E] hover:underline cursor-pointer"
                  >
                    Use Store Wise Stock Level URL
                  </button>
                )}
              </div>
              <input
                id="qb-report-url"
                type="url"
                value={reportUrl}
                onChange={(e) => setReportUrl(e.target.value)}
                placeholder="https://report.queuebuster.co/reports/storeWiseStockLevel"
                className="w-full px-3 py-2 text-xs font-mono border border-[#C6C1B5] rounded-lg bg-white focus:outline-none focus:border-[#1C1C1A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="qb-export-selector"
                  className="block text-xs font-semibold text-[#1C1C1A] mb-1"
                >
                  Export Button Text or CSS Selector (Optional)
                </label>
                <input
                  id="qb-export-selector"
                  type="text"
                  value={exportSelector}
                  onChange={(e) => setExportSelector(e.target.value)}
                  placeholder="Leave blank to auto-detect Export/Excel"
                  className="w-full px-3 py-2 text-xs font-mono border border-[#C6C1B5] rounded-lg bg-white focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>

              <div>
                <label
                  htmlFor="qb-interval"
                  className="block text-xs font-semibold text-[#1C1C1A] mb-1"
                >
                  Sync Interval (Minutes)
                </label>
                <input
                  id="qb-interval"
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  value={intervalMinutes}
                  onChange={(e) =>
                    setIntervalMinutes(Math.min(720, Math.max(15, Number(e.target.value) || 60)))
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-[#C6C1B5] rounded-lg bg-white focus:outline-none focus:border-[#1C1C1A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C1C1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                <span>Enable automatic scheduled sync</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C1C1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={headless}
                  onChange={(e) => setHeadless(e.target.checked)}
                  className="accent-[#1C1C1A]"
                />
                <span>Run browser silently in background (headless)</span>
              </label>
            </div>
          </div>

          {/* Live Status & Error Screenshot */}
          {status && (
            <div className="p-4 rounded-xl bg-[#FAF9F5] border border-[#DDD9CE] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1C1C1A]">Sync &amp; Watch Folder Status</span>
                <button
                  type="button"
                  onClick={() => void loadStatus(false)}
                  className="inline-flex items-center gap-1 text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${status.state === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[#5E5C56]">
                <div>
                  State:{' '}
                  <strong className="font-mono text-[#1C1C1A]">{status.state.toUpperCase()}</strong>
                </div>
                <div>
                  Last Success:{' '}
                  <strong className="text-[#1C1C1A]">{formatTs(status.lastSuccessAt)}</strong>
                </div>
                <div>
                  Next Scheduled:{' '}
                  <strong className="text-[#1C1C1A]">
                    {status.config.enabled ? formatTs(status.nextRunAt) : 'Disabled'}
                  </strong>
                </div>
                <div>
                  Last File:{' '}
                  <strong className="font-mono text-[#1C1C1A]">
                    {status.watcher.lastFileName || status.lastDownloadedFile || 'None'}
                  </strong>
                </div>
              </div>

              <div className="pt-1 border-t border-[#E5E2D9] flex items-start gap-1.5 text-[11px] text-[#5E5C56]">
                <FolderOpen className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0F766E]" />
                <span>
                  Auto-watch folder:{' '}
                  <span className="font-mono text-[#1C1C1A] break-all">
                    {status.watcher.watchDir}
                  </span>{' '}
                  (any <span className="font-mono">.csv</span> /{' '}
                  <span className="font-mono">.xlsx</span> saved here auto-updates the dashboard).
                </span>
              </div>

              {status.lastError && (
                <div className="p-2.5 rounded bg-[#FEF2F2] border border-[#B91C1C]/30 text-[#B91C1C] space-y-1.5">
                  <div>{status.lastError}</div>
                  {status.hasErrorScreenshot && (
                    <a
                      href="/api/quebuster/error-screenshot"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline font-medium"
                    >
                      View last browser screenshot
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={busy || status?.state === 'syncing' || status?.state === 'login-open'}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F766E] text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
          >
            {status?.state === 'syncing' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{status?.state === 'syncing' ? 'Syncing Now...' : 'Save & Sync Now'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#1C1C1A] hover:border-[#1C1C1A] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Settings</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1C1A] text-white hover:bg-[#33322E] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
