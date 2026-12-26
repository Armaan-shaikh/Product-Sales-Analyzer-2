import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  CalendarClock,
  CalendarRange,
  Check,
  Cloud,
  Compass,
  Copy,
  Globe,
  Loader2,
  MapPin,
  Moon,
  Palette,
  PieChart,
  RefreshCw,
  RotateCcw,
  Scale,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  Store,
  Target,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/format.ts';
import type { AnalysisSettings, AppThemeId, WorkspaceOverview } from '../types/pio.ts';
import { SearchableSelect } from './SearchableSelect.tsx';

const THEME_OPTIONS: Array<{
  id: AppThemeId;
  name: string;
  tagline: string;
  swatchStyle: string;
  accentDot: string;
}> = [
  {
    id: 'paper',
    name: 'Warm Paper',
    tagline: 'Soft cream classic',
    swatchStyle: 'linear-gradient(135deg, #F6F5F0 0%, #EFECE3 55%, #FFFFFF 100%)',
    accentDot: '#1C1C1A',
  },
  {
    id: 'ocean',
    name: 'Ocean Mist',
    tagline: 'Cool blue & seafoam',
    swatchStyle: 'linear-gradient(135deg, #BAE6FD 0%, #E0F2FE 50%, #99F6E4 100%)',
    accentDot: '#0C4A6E',
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    tagline: 'Pure black & charcoal',
    swatchStyle: 'linear-gradient(135deg, #000000 0%, #141414 55%, #262626 100%)',
    accentDot: '#404040',
  },
  {
    id: 'glass',
    name: 'Glass UI',
    tagline: 'Frosted translucent aurora',
    swatchStyle:
      'linear-gradient(135deg, rgba(147,197,253,0.9) 0%, rgba(216,180,254,0.85) 50%, rgba(153,246,228,0.9) 100%)',
    accentDot: '#334155',
  },
];

interface SettingsModalProps {
  open: boolean;
  settings: AnalysisSettings;
  overview: WorkspaceOverview | null;
  onChange: (next: AnalysisSettings) => void;
  onApplyDefaults: (next: {
    region: string;
    store: string;
    category: string;
    subCategory: string;
  }) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  settings,
  overview,
  onChange,
  onApplyDefaults,
  onClose,
}: SettingsModalProps) {
  const defaultRegion = settings.defaultRegion || 'ALL';
  const defaultStore = settings.defaultStore || 'ALL';
  const defaultCategory = settings.defaultCategory || 'ALL';
  const defaultSubCategory = settings.defaultSubCategory || 'ALL';

  const regionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Regions' },
      ...(overview?.regions || []).map((r) => ({ value: r, label: r })),
    ],
    [overview?.regions],
  );

  const visibleStores = useMemo(() => {
    const all = overview?.stores || [];
    return defaultRegion !== 'ALL' ? all.filter((s) => s.region === defaultRegion) : all;
  }, [overview?.stores, defaultRegion]);

  const storeOptions = useMemo(
    () => [
      { value: 'ALL', label: `All Stores (${visibleStores.length})` },
      ...visibleStores.map((st) => ({
        value: st.storeKey,
        label: `${st.storeName} (${st.storeCode})`,
        hint: st.region,
      })),
    ],
    [visibleStores],
  );

  const categoryOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Categories' },
      ...(overview?.categories || []).map((c) => ({ value: c, label: c })),
    ],
    [overview?.categories],
  );

  const availableSubCategories = useMemo(() => {
    if (defaultCategory !== 'ALL' && overview?.categorySubCategories?.[defaultCategory]) {
      return overview.categorySubCategories[defaultCategory];
    }
    return overview?.subCategories || [];
  }, [defaultCategory, overview?.categorySubCategories, overview?.subCategories]);

  const subCategoryOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Sub-Categories' },
      ...availableSubCategories.map((sc) => ({ value: sc, label: sc })),
    ],
    [availableSubCategories],
  );

  if (!open) return null;

  const hasData = Boolean(overview?.hasData);
  const hasAnyDefault =
    defaultRegion !== 'ALL' ||
    defaultStore !== 'ALL' ||
    defaultCategory !== 'ALL' ||
    defaultSubCategory !== 'ALL';

  const updateDefaults = (patch: Partial<{
    region: string;
    store: string;
    category: string;
    subCategory: string;
  }>) => {
    const nextRegion = patch.region ?? defaultRegion;
    const nextStore = patch.store ?? defaultStore;
    const nextCategory = patch.category ?? defaultCategory;
    const nextSubCategory = patch.subCategory ?? defaultSubCategory;
    onChange({
      ...settings,
      defaultRegion: nextRegion,
      defaultStore: nextStore,
      defaultCategory: nextCategory,
      defaultSubCategory: nextSubCategory,
    });
    onApplyDefaults({
      region: nextRegion,
      store: nextStore,
      category: nextCategory,
      subCategory: nextSubCategory,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Analysis Settings"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDD9CE] shrink-0">
          <h2 className="text-base font-semibold text-[#1C1C1A]">Settings &amp; Defaults</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] hover:text-[#1C1C1A] cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Theme Picker */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-sm font-semibold text-[#1C1C1A]">Appearance Theme</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {THEME_OPTIONS.map((t) => {
                const selected = (settings.theme || 'paper') === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChange({ ...settings, theme: t.id })}
                    className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer ${
                      selected
                        ? 'border-[#16A34A] ring-2 ring-[#16A34A]/25 bg-[#FAF9F5]'
                        : 'border-[#DDD9CE] bg-white hover:border-[#C6C1B5]'
                    }`}
                  >
                    <div
                      className="h-12 rounded-lg border border-black/10 relative overflow-hidden mb-2"
                      style={{ background: t.swatchStyle }}
                    >
                      {t.id === 'glass' && (
                        <div className="absolute inset-2 rounded-md bg-white/55 border border-white/80 flex items-center justify-center">
                          <Sparkles className="w-3.5 h-3.5 text-slate-700" />
                        </div>
                      )}
                      {t.id === 'dark' && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Moon className="w-4 h-4 text-neutral-200" />
                        </div>
                      )}
                      {selected && (
                        <span
                          className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: t.accentDot }}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-[#1C1C1A] leading-tight">
                      {t.name}
                    </div>
                    <div className="text-[11px] text-[#5E5C56] leading-tight mt-0.5">
                      {t.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Default Filters across all modules */}
          <section className="space-y-3 pt-4 border-t border-[#ECEAE2]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#0F766E]" />
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Default Filter Settings (All Modules)
                  </h3>
                </div>
                <p className="text-xs text-[#5E5C56] mt-0.5">
                  Choose your default Region, Store, Category, and Sub-Category. They stay saved
                  and apply automatically across every module in the software.
                </p>
              </div>
              {hasAnyDefault && (
                <button
                  type="button"
                  onClick={() =>
                    updateDefaults({
                      region: 'ALL',
                      store: 'ALL',
                      category: 'ALL',
                      subCategory: 'ALL',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-[#C6C1B5] bg-white text-[#5E5C56] hover:text-[#1C1C1A] hover:border-[#1C1C1A] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Clear Defaults
                </button>
              )}
            </div>

            {!hasData && (
              <div className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#F59E0B]/30 rounded-lg px-3 py-2">
                Load sales data under Import Data to pick specific Regions, Stores, Categories, or
                Sub-Categories. Saved defaults will still be remembered for next time.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#1C1C1A] mb-1">
                  Default Region
                </label>
                <SearchableSelect
                  ariaLabel="Default Region"
                  value={defaultRegion}
                  disabled={!hasData && defaultRegion === 'ALL'}
                  onChange={(val) => updateDefaults({ region: val, store: 'ALL' })}
                  options={regionOptions}
                  searchPlaceholder="Search region..."
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1C1A] mb-1">
                  Default Store
                </label>
                <SearchableSelect
                  ariaLabel="Default Store"
                  value={defaultStore}
                  disabled={!hasData && defaultStore === 'ALL'}
                  onChange={(val) => updateDefaults({ store: val })}
                  options={storeOptions}
                  searchPlaceholder="Search store name or code..."
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1C1A] mb-1">
                  Default Category
                </label>
                <SearchableSelect
                  ariaLabel="Default Category"
                  value={defaultCategory}
                  disabled={!hasData && defaultCategory === 'ALL'}
                  onChange={(val) => updateDefaults({ category: val, subCategory: 'ALL' })}
                  options={categoryOptions}
                  searchPlaceholder="Search category..."
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1C1A] mb-1">
                  Default Sub-Category
                </label>
                <SearchableSelect
                  ariaLabel="Default Sub-Category"
                  value={defaultSubCategory}
                  disabled={!hasData && defaultSubCategory === 'ALL'}
                  onChange={(val) => updateDefaults({ subCategory: val })}
                  options={subCategoryOptions}
                  searchPlaceholder="Search sub-category..."
                  className="w-full"
                />
              </div>
            </div>
          </section>

          {/* Existing Analysis Preferences */}
          <section className="space-y-4 pt-4 border-t border-[#ECEAE2]">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">Display &amp; Check Preferences</h3>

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
                Items discounted more than this percentage are highlighted under Product Data Checks.
              </p>
            </div>

            <label className="flex items-start gap-3 pt-1 cursor-pointer">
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
                  Flag Shortened Excel Barcodes
                </div>
                <div className="text-xs text-[#5E5C56]">
                  Catch barcodes that Excel accidentally turned into numbers like 8.30611E+12.
                </div>
              </div>
            </label>
          </section>
        </div>

        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex items-center justify-between shrink-0">
          <span className="text-xs text-[#5E5C56]">
            Theme and default filters are saved automatically on this browser.
          </span>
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

const MODULE_GUIDE_GROUPS: Array<{
  heading: string;
  items: Array<{
    name: string;
    icon: typeof Box;
    summary: string;
    whenToUse: string;
  }>;
}> = [
  {
    heading: 'Getting Started',
    items: [
      {
        name: 'Import Data',
        icon: Upload,
        summary:
          'This is where you upload your store sales reports (CSV or Excel files). You can add reports for different cities or regions at the same time, and the software combines them automatically.',
        whenToUse: 'Use this first whenever you get a fresh sales report or want to load sample data.',
      },
    ],
  },
  {
    heading: 'Understanding Your Products',
    items: [
      {
        name: 'Product Info & Sales',
        icon: Box,
        summary:
          'One combined workspace with two tabs: Product Info (full catalog, average selling price, bills, daily chart, and top stores for any item) and Sales Rankings & Trends (products ranked by sales value, quantity, or bills plus daily trend and regional comparison).',
        whenToUse: 'Use to check everything about one specific product or spot your overall bestsellers and top regions.',
      },
      {
        name: 'Product Contribution',
        icon: PieChart,
        summary:
          'Shows what share (percentage) of your total business comes from each product, category, and sub-category — for example, "Almonds bring in 18% of all store sales."',
        whenToUse: 'Use to understand which product groups drive most of your revenue or orders.',
      },
      {
        name: 'Product Concentration',
        icon: Target,
        summary:
          'Answers the simple question: "Do a few star items make most of my money?" It groups products into the top 50%, 80%, and 90% of sales so you can see where to focus shelf space.',
        whenToUse: 'Use to find your small group of must-stock hero products versus slow-moving tail items.',
      },
    ],
  },
  {
    heading: 'Comparing Items & Stores',
    items: [
      {
        name: 'Product Assessment Comparison',
        icon: Scale,
        summary:
          'Lets you put two or more products side by side to compare their sales, quantity sold, bill count, average price, and discounts fairly — even if one is sold by weight (kg) and another by piece.',
        whenToUse: 'Use when deciding between two similar items, brands, or pack sizes.',
      },
      {
        name: 'Top of Each Store',
        icon: Store,
        summary:
          'Shows the best-selling and slowest-selling items inside your chosen region or store. You can adjust how many top and bottom items you want to see.',
        whenToUse: 'Use before store visits to see what each store is great at selling and what barely moves.',
      },
    ],
  },
  {
    heading: 'Time Patterns & Checking Mistakes',
    items: [
      {
        name: 'Timing Analysis',
        icon: CalendarClock,
        summary:
          'Shows when customers buy the most — which days of the week are busiest, which hours have rush crowds, and a colour grid showing peak shopping times.',
        whenToUse: 'Use for planning staff shifts, deliveries, and peak-hour promotions.',
      },
      {
        name: 'Product Data Checks',
        icon: ShieldCheck,
        summary:
          'Automatically checks your sales file for mistakes like missing barcodes, shortened Excel barcodes, unusually high discounts, negative amounts, or mismatched names and prices.',
        whenToUse: 'Use right after uploading data so billing or catalogue errors get fixed early.',
      },
    ],
  },
  {
    heading: 'Planning Ahead & Managing Stock',
    items: [
      {
        name: 'Prediction',
        icon: TrendingUp,
        summary:
          'Estimates how much of each product you are likely to sell in the coming days based on recent daily sales. Clearly labels whether demand is Going Up, Steady, or Slowing Down.',
        whenToUse: 'Use to prepare stock before busy weeks or spot items losing customer interest.',
      },
      {
        name: 'Recommendation',
        icon: Compass,
        summary:
          'Gives clear, simple action advice — which items to buy more of for a store, which slow items to reduce, and which stores sell a particular product best.',
        whenToUse: 'Use when making everyday buying and assortment decisions without guessing.',
      },
      {
        name: 'Cover Days Requirement',
        icon: CalendarRange,
        summary:
          'Helps you answer: "How much stock should I keep so I do not run out for the next 7, 15, or 30 days?" Type in your current stock on hand and it tells you how much extra to order.',
        whenToUse: 'Use when placing supplier orders or setting target stock levels.',
      },
      {
        name: 'Stock Management',
        icon: ArrowLeftRight,
        summary:
          'Compares your live store stock report against actual daily sales to flag urgent low-stock items (Immediate Transfer in red) and items that need attention soon. It suggests moving extra stock from warehouses or overstocked stores (restricted to nearby stores when you upload store coordinates in View on Map), tracks Dead Stock (zero everywhere), and lets you mark flagged items as Review Done with a required remark so they move into a separate Reviewed Stock section.',
        whenToUse: 'Use every day to prevent stockouts, plan store-to-store transfers, and track items your team has already checked.',
      },
      {
        name: 'View on Map',
        icon: MapPin,
        summary:
          'Lets you upload a CSV or Excel file with each store’s latitude and longitude on a free interactive map. Zoom out to see total revenue and bill counts for each region, or click a region / zoom in to inspect every individual store. Filter by category, sub-category, or a specific product to see sales just for that item. Uploading coordinates also automatically restricts Stock Management internal transfers to nearby stores only.',
        whenToUse: 'Use to see where your sales are strongest geographically and to plan short-distance store transfers.',
      },
    ],
  },
];

export function InfoModal({ open, onClose }: InfoModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="PIO Analyser Guide"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#DDD9CE] rounded-xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#DDD9CE] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[#1C1C1A]">
              How to Use PIO Analyser (Simple Guide)
            </h2>
            <p className="text-xs text-[#5E5C56] mt-0.5">
              Plain-language explanation of every section in the software.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] cursor-pointer"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm text-[#5E5C56] leading-relaxed">
          {/* Color Key */}
          <div className="p-4 rounded-xl bg-[#FAF9F5] border border-[#DDD9CE] space-y-2.5">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">
              Easy Colour Guide (Used Across Every Page)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="perf-card-good rounded-lg p-3">
                <div className="font-bold perf-text-good flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full perf-dot-good" />
                  Green — Doing Good
                </div>
                <p className="text-[#5E5C56] mt-1">
                  Top products, strong stores &amp; regions, growing demand, healthy stock, and clean checks.
                </p>
              </div>
              <div className="perf-card-avg rounded-lg p-3">
                <div className="font-bold perf-text-avg flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full perf-dot-avg" />
                  Yellow — Average
                </div>
                <p className="text-[#5E5C56] mt-1">
                  Mid-tier performers, steady trends, safety cushions, moderate risks, and minor warnings.
                </p>
              </div>
              <div className="perf-card-bad rounded-lg p-3">
                <div className="font-bold perf-text-bad flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full perf-dot-bad" />
                  Red — Needs Attention
                </div>
                <p className="text-[#5E5C56] mt-1">
                  Slow movers, declining sales, urgent stockouts, high discounts/voids, and serious errors.
                </p>
              </div>
            </div>
          </div>

          {/* Quick tips */}
          <div className="p-4 rounded-xl bg-[#F6F5F0] border border-[#DDD9CE] space-y-2">
            <h3 className="text-sm font-semibold text-[#1C1C1A]">Quick Everyday Tips</h3>
            <ul className="space-y-1.5 text-xs text-[#5E5C56]">
              <li>
                <strong className="text-[#1C1C1A]">Region &amp; Store (Center Top Bar):</strong>{' '}
                Pick a city or one store here and every page updates right away.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Date Range:</strong> Pick custom dates if you
                only want to look at a week, weekend, or festival period.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Settings (Gear Icon):</strong> Switch between 4
                colour themes (including Glass UI) and save a default Region, Store, Category, and
                Sub-Category so you do not have to pick them again every time.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Excel Downloads:</strong> Most tables and charts
                have an Export button so you can save the exact view you are looking at.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Multi-Select Filters:</strong> In every Region,
                Store, Category, Sub-Category, and Division dropdown, tick multiple checkboxes to
                analyse any group together — leave empty to include all.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Ignored-by-Default Categories:</strong>{' '}
                Non-chargeable items, Gift hamper, and Bags &amp; luggage&apos;s are excluded from
                overall totals by default so they do not skew sales — click the banner chip in the
                date bar or pick them directly inside any Category dropdown whenever you want to
                inspect them.
              </li>
              <li>
                <strong className="text-[#1C1C1A]">Share View:</strong> Share a view-only link so
                teammates on phones or other computers can check reports safely without changing data.
              </li>
            </ul>
          </div>

          {/* All modules explained simply */}
          {MODULE_GUIDE_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                {group.heading}
              </h3>
              <div className="grid grid-cols-1 gap-2.5">
                {group.items.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <div
                      key={mod.name}
                      className="p-3.5 rounded-xl bg-[#FAF9F5] border border-[#E7E3D9] flex items-start gap-3"
                    >
                      <div className="w-8 h-8 rounded-lg bg-white border border-[#DDD9CE] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4 text-[#1C1C1A]" strokeWidth={1.75} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1C1C1A]">{mod.name}</div>
                        <p className="text-xs text-[#5E5C56] mt-0.5 leading-relaxed">
                          {mod.summary}
                        </p>
                        <p className="text-[11px] text-[#0F766E] font-medium mt-1">
                          When to use: {mod.whenToUse}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 bg-[#F6F5F0] border-t border-[#DDD9CE] flex justify-end shrink-0">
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
