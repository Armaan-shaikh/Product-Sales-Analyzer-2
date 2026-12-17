import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Cpu,
  DollarSign,
  Download,
  Loader2,
  Search,
  Sigma,
  X,
} from 'lucide-react';
import {
  API_ENDPOINTS,
  EXTERNAL_SERVICES,
  MODULE_FORMULAS,
  TOOLS_CATALOG,
  type ModuleFormulaGroup,
  type ToolItem,
} from '../data/techSpecsData.ts';

interface TechSpecsModalProps {
  open: boolean;
  onClose: () => void;
}

type SpecTab = 'tools' | 'apis' | 'formulas';

export function TechSpecsModal({ open, onClose }: TechSpecsModalProps) {
  const [activeTab, setActiveTab] = useState<SpecTab>('tools');
  const [query, setQuery] = useState('');
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  const [pptxError, setPptxError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleDownloadPptx = async () => {
    if (downloadingPptx) return;
    setDownloadingPptx(true);
    setPptxError(null);
    try {
      const res = await fetch('/api/export/tech-specs-pptx');
      if (!res.ok) {
        throw new Error('Could not generate PowerPoint deck.');
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const fileName = match ? match[1] : 'PIO-Analyser-Tech-Architecture-APIs-Formulas.pptx';

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPptxError(err instanceof Error ? err.message : 'Download failed. Please retry.');
    } finally {
      setDownloadingPptx(false);
    }
  };

  const q = query.trim().toLowerCase();

  const filteredTools = useMemo(() => {
    if (!q) return TOOLS_CATALOG;
    return TOOLS_CATALOG.filter((t) =>
      `${t.name} ${t.version} ${t.layer} ${t.purpose} ${t.whereUsed}`.toLowerCase().includes(q),
    );
  }, [q]);

  const filteredApis = useMemo(() => {
    if (!q) return API_ENDPOINTS;
    return API_ENDPOINTS.filter((a) =>
      `${a.method} ${a.path} ${a.group} ${a.purpose} ${a.params} ${a.costPerUse}`
        .toLowerCase()
        .includes(q),
    );
  }, [q]);

  const filteredExternal = useMemo(() => {
    if (!q) return EXTERNAL_SERVICES;
    return EXTERNAL_SERVICES.filter((e) =>
      `${e.name} ${e.provider} ${e.purpose} ${e.pricingModel} ${e.costPerUse}`
        .toLowerCase()
        .includes(q),
    );
  }, [q]);

  const filteredModules = useMemo(() => {
    if (!q) return MODULE_FORMULAS;
    return MODULE_FORMULAS.map((m) => {
      const moduleMatches = `${m.index} ${m.module} ${m.endpoint} ${m.sourceFile} ${m.summary}`
        .toLowerCase()
        .includes(q);
      if (moduleMatches) return m;
      const matchingFormulas = m.formulas.filter((f) =>
        `${f.name} ${f.expression} ${f.notes}`.toLowerCase().includes(q),
      );
      if (matchingFormulas.length === 0) return null;
      return { ...m, formulas: matchingFormulas };
    }).filter((m): m is ModuleFormulaGroup => m !== null);
  }, [q]);

  if (!open) return null;

  const toolLayers: Array<ToolItem['layer']> = [
    'Frontend UI',
    'Backend & Ingestion',
    'Build & Tooling',
    'Pre-Installed (Inactive)',
  ];

  const totalFormulasCount = MODULE_FORMULAS.reduce((acc, m) => acc + m.formulas.length, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1C1A]/50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Technical Architecture, APIs, Cost & Analysis Formulas"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#FAF9F5] border border-[#C6C1B5] rounded-xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-[#DDD9CE] flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#1C1C1A] tracking-tight">
              Architecture, Tools, API Costs & Analysis Formulas
            </h2>
            <p className="text-xs text-[#5E5C56] mt-0.5 font-mono tabular-nums">
              {TOOLS_CATALOG.length} technologies · {API_ENDPOINTS.length} REST endpoints · $0.00 metered API cost · {MODULE_FORMULAS.length} modules ({totalFormulasCount} formulas)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPptx}
              disabled={downloadingPptx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1C1C1A] text-[#F6F5F0] hover:bg-[#33322E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              title={`Download full ${11 + MODULE_FORMULAS.length}-slide PowerPoint presentation (.pptx)`}
            >
              {downloadingPptx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{downloadingPptx ? 'Building PPTX...' : 'Download PPT (.pptx)'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#5E5C56] hover:bg-[#EFECE5] hover:text-[#1C1C1A] transition-colors cursor-pointer shrink-0"
              aria-label="Close technical specifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pptxError && (
          <div className="px-6 py-2 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#B91C1C] shrink-0">
            {pptxError}
          </div>
        )}

        {/* Navigation Tabs + Filter Bar */}
        <div className="px-6 py-3 bg-[#FAF9F5] border-b border-[#DDD9CE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EFECE5] rounded-lg border border-[#DDD9CE]">
            <button
              type="button"
              onClick={() => setActiveTab('tools')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'tools'
                  ? 'bg-[#1C1C1A] text-[#F6F5F0]'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Tech Stack & Tools ({TOOLS_CATALOG.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('apis')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'apis'
                  ? 'bg-[#1C1C1A] text-[#F6F5F0]'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              APIs & Cost Per Use ({API_ENDPOINTS.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('formulas')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'formulas'
                  ? 'bg-[#1C1C1A] text-[#F6F5F0]'
                  : 'text-[#5E5C56] hover:text-[#1C1C1A]'
              }`}
            >
              <Sigma className="w-3.5 h-3.5" />
              Module Formulas ({MODULE_FORMULAS.length})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#5E5C56] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tools, endpoints, formulas..."
              aria-label="Filter technical details"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6C1B5] rounded-lg text-[#1C1C1A] placeholder:text-[#5E5C56]/70 focus:outline-none focus:border-[#1C1C1A]"
            />
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* TAB 1: TECH STACK & TOOLS */}
          {activeTab === 'tools' && (
            <>
              <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E3D9]">
                  <div className="pt-2 sm:pt-0">
                    <div className="text-xs text-[#5E5C56]">Application Architecture</div>
                    <div className="text-sm font-semibold text-[#1C1C1A] mt-1">
                      React 19 SPA + Express 4
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Full-stack TypeScript on Node 22
                    </div>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-xs text-[#5E5C56]">Data Processing Model</div>
                    <div className="text-sm font-semibold text-[#1C1C1A] mt-1">
                      Streaming + In-Memory
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Up to 300 MB/file via 4 MB chunks
                    </div>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-xs text-[#5E5C56]">Active Runtime Libraries</div>
                    <div className="text-sm font-semibold text-[#1C1C1A] font-mono tabular-nums mt-1">
                      {TOOLS_CATALOG.filter((t) => t.status === 'Active').length} active / {TOOLS_CATALOG.filter((t) => t.status === 'Inactive').length} unused
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Verified directly from package.json
                    </div>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-xs text-[#5E5C56]">External Persistence</div>
                    <div className="text-sm font-semibold text-[#1C1C1A] mt-1">
                      Zero External DB
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Session-scoped RAM indexes
                    </div>
                  </div>
                </div>
              </div>

              {toolLayers.map((layer) => {
                const items = filteredTools.filter((t) => t.layer === layer);
                if (items.length === 0) return null;
                return (
                  <section key={layer} className="space-y-2.5">
                    <div className="flex items-baseline justify-between border-b border-[#DDD9CE] pb-1.5">
                      <h3 className="text-sm font-semibold text-[#1C1C1A]">{layer}</h3>
                      <span className="text-xs text-[#5E5C56] font-mono tabular-nums">
                        {items.length} {items.length === 1 ? 'tool' : 'tools'}
                      </span>
                    </div>
                    <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F6F5F0] border-b border-[#DDD9CE] text-[#5E5C56]">
                              <th className="py-2.5 px-4 font-semibold w-[22%]">Tool / Package</th>
                              <th className="py-2.5 px-3 font-semibold w-[13%]">Version</th>
                              <th className="py-2.5 px-3 font-semibold w-[45%]">Purpose in PIO Analyser</th>
                              <th className="py-2.5 px-4 font-semibold w-[20%]">Where Used</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFECE5]">
                            {items.map((tool) => (
                              <tr key={tool.name} className="hover:bg-[#FAF9F5]">
                                <td className="py-3 px-4 align-top">
                                  <div className="font-semibold text-[#1C1C1A]">{tool.name}</div>
                                  <div
                                    className={`text-[11px] mt-0.5 ${
                                      tool.status === 'Active' ? 'text-[#0F766E]' : 'text-[#B45309]'
                                    }`}
                                  >
                                    {tool.status}
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top font-mono tabular-nums text-[#1C1C1A] whitespace-nowrap">
                                  {tool.version}
                                </td>
                                <td className="py-3 px-3 align-top text-[#5E5C56] leading-relaxed">
                                  {tool.purpose}
                                </td>
                                <td className="py-3 px-4 align-top font-mono text-[11px] text-[#5E5C56]">
                                  {tool.whereUsed}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                );
              })}

              {filteredTools.length === 0 && (
                <div className="text-center py-12 text-sm text-[#5E5C56]">
                  No tools matched &ldquo;{query}&rdquo;.
                </div>
              )}
            </>
          )}

          {/* TAB 2: APIS & COST PER USE */}
          {activeTab === 'apis' && (
            <>
              <div className="bg-white border border-[#DDD9CE] rounded-xl p-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E7E3D9]">
                  <div className="pt-2 sm:pt-0">
                    <div className="text-xs text-[#5E5C56]">Internal Express REST APIs</div>
                    <div className="text-base font-semibold text-[#1C1C1A] font-mono tabular-nums mt-1">
                      {API_ENDPOINTS.length} endpoints · $0.00 / call
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Self-hosted on local Express server (port 3000)
                    </div>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-xs text-[#5E5C56]">Paid External / AI API Calls</div>
                    <div className="text-base font-semibold text-[#0F766E] font-mono tabular-nums mt-1">
                      0 active calls · $0.00 / use
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      100% deterministic TypeScript analytics engine
                    </div>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <div className="text-xs text-[#5E5C56]">Infrastructure Cost Basis</div>
                    <div className="text-base font-semibold text-[#1C1C1A] mt-1">
                      Host Compute Only
                    </div>
                    <div className="text-xs text-[#5E5C56] mt-0.5">
                      Zero per-query, per-row, or per-token third-party fees
                    </div>
                  </div>
                </div>
              </div>

              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between border-b border-[#DDD9CE] pb-1.5">
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    External APIs & Third-Party Services
                  </h3>
                  <span className="text-xs text-[#5E5C56] font-mono tabular-nums">
                    {filteredExternal.length} listed
                  </span>
                </div>
                <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F6F5F0] border-b border-[#DDD9CE] text-[#5E5C56]">
                          <th className="py-2.5 px-4 font-semibold w-[22%]">Service / SDK</th>
                          <th className="py-2.5 px-3 font-semibold w-[14%]">Status</th>
                          <th className="py-2.5 px-3 font-semibold w-[36%]">Purpose & Usage</th>
                          <th className="py-2.5 px-3 font-semibold w-[16%]">Pricing Model</th>
                          <th className="py-2.5 px-4 font-semibold text-right w-[12%]">Cost / Use</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5]">
                        {filteredExternal.map((svc) => (
                          <tr key={svc.name} className="hover:bg-[#FAF9F5]">
                            <td className="py-3 px-4 align-top">
                              <div className="font-semibold text-[#1C1C1A]">{svc.name}</div>
                              <div className="text-[11px] text-[#5E5C56] mt-0.5">{svc.provider}</div>
                            </td>
                            <td className="py-3 px-3 align-top">
                              <span
                                className={
                                  svc.status === 'Active'
                                    ? 'text-[#0F766E] font-medium'
                                    : 'text-[#5E5C56]'
                                }
                              >
                                {svc.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 align-top text-[#5E5C56] leading-relaxed">
                              {svc.purpose}
                            </td>
                            <td className="py-3 px-3 align-top text-[#5E5C56] leading-relaxed">
                              {svc.pricingModel}
                            </td>
                            <td className="py-3 px-4 align-top text-right font-mono tabular-nums font-medium text-[#0F766E] whitespace-nowrap">
                              {svc.costPerUse}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between border-b border-[#DDD9CE] pb-1.5">
                  <h3 className="text-sm font-semibold text-[#1C1C1A]">
                    Internal Backend REST API Directory (server.ts)
                  </h3>
                  <span className="text-xs text-[#5E5C56] font-mono tabular-nums">
                    {filteredApis.length} of {API_ENDPOINTS.length} endpoints
                  </span>
                </div>
                <div className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F6F5F0] border-b border-[#DDD9CE] text-[#5E5C56]">
                          <th className="py-2.5 px-4 font-semibold w-[8%]">Method</th>
                          <th className="py-2.5 px-3 font-semibold w-[24%]">Endpoint Path</th>
                          <th className="py-2.5 px-3 font-semibold w-[36%]">Purpose</th>
                          <th className="py-2.5 px-3 font-semibold w-[20%]">Inputs / Params</th>
                          <th className="py-2.5 px-4 font-semibold text-right w-[12%]">Cost / Use</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5]">
                        {filteredApis.map((api) => (
                          <tr key={`${api.method}-${api.path}`} className="hover:bg-[#FAF9F5]">
                            <td className="py-2.5 px-4 align-top font-mono font-semibold whitespace-nowrap">
                              <span
                                className={
                                  api.method === 'GET'
                                    ? 'text-[#0F766E]'
                                    : api.method === 'POST'
                                      ? 'text-[#B45309]'
                                      : 'text-[#B91C1C]'
                                }
                              >
                                {api.method}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-mono text-[#1C1C1A] break-all">{api.path}</div>
                              <div className="text-[11px] text-[#5E5C56] mt-0.5">{api.group}</div>
                            </td>
                            <td className="py-2.5 px-3 align-top text-[#5E5C56] leading-relaxed">
                              {api.purpose}
                            </td>
                            <td className="py-2.5 px-3 align-top font-mono text-[11px] text-[#5E5C56]">
                              {api.params}
                            </td>
                            <td className="py-2.5 px-4 align-top text-right font-mono tabular-nums text-[#0F766E] whitespace-nowrap">
                              {api.costPerUse}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {filteredApis.length === 0 && filteredExternal.length === 0 && (
                <div className="text-center py-12 text-sm text-[#5E5C56]">
                  No APIs matched &ldquo;{query}&rdquo;.
                </div>
              )}
            </>
          )}

          {/* TAB 3: ANALYSIS FORMULAS OF EVERY MODULE */}
          {activeTab === 'formulas' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#DDD9CE] rounded-xl px-5 py-4 text-xs text-[#5E5C56] leading-relaxed">
                Every metric displayed in PIO Analyser is computed deterministically in TypeScript on the server from your uploaded order lines. All percentage ratios guard against division by zero, and all scope filters (<span className="font-mono text-[#1C1C1A]">region</span>, <span className="font-mono text-[#1C1C1A]">store</span>) are applied consistently before denominators are calculated.
              </div>

              {filteredModules.map((mod) => (
                <section
                  key={mod.index}
                  className="bg-white border border-[#DDD9CE] rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-4 bg-[#F6F5F0] border-b border-[#DDD9CE] flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1C1C1A]">
                        {mod.index}. {mod.module}
                      </h3>
                      <p className="text-xs text-[#5E5C56] mt-0.5">{mod.summary}</p>
                    </div>
                    <div className="text-[11px] font-mono text-[#5E5C56] text-right">
                      <div className="text-[#1C1C1A]">{mod.endpoint}</div>
                      <div>{mod.sourceFile}</div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EFECE5]">
                    {mod.formulas.map((f) => (
                      <div key={f.name} className="px-5 py-3.5 space-y-1.5">
                        <div className="text-xs font-semibold text-[#1C1C1A]">{f.name}</div>
                        <pre className="bg-[#FAF9F5] border border-[#E7E3D9] rounded-lg px-3.5 py-2.5 text-xs font-mono tabular-nums text-[#1C1C1A] whitespace-pre-wrap leading-relaxed overflow-x-auto">
                          {f.expression}
                        </pre>
                        <p className="text-xs text-[#5E5C56] leading-relaxed">{f.notes}</p>
                      </div>
                    ))}
                  </div>
                </section>
              ))}

              {filteredModules.length === 0 && (
                <div className="text-center py-12 text-sm text-[#5E5C56]">
                  No formulas matched &ldquo;{query}&rdquo;.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white border-t border-[#DDD9CE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#5E5C56]">
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>
              Export includes all 22 slides covering frontend, backend, 26 APIs, costs, 24 XLSX lists & all 11 module formulas.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPptx}
              disabled={downloadingPptx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-white border border-[#C6C1B5] text-[#1C1C1A] hover:border-[#1C1C1A] hover:bg-[#EFECE5] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {downloadingPptx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{downloadingPptx ? 'Building PPTX...' : 'Download Full PPT'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1C1A] text-[#F6F5F0] hover:bg-[#33322E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
