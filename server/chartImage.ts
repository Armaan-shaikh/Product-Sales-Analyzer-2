import { Resvg } from '@resvg/resvg-js';

const CHART_WIDTH = 960;
const CHART_HEIGHT = 480;

function escXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateLabel(str: string, maxLen: number): string {
  const clean = String(str ?? '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function formatCompactNum(val: number, suffix = ''): string {
  if (!Number.isFinite(val)) return `0${suffix}`;
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  let text = '';
  if (abs >= 1e7) text = `${(abs / 1e7).toFixed(2)}Cr`;
  else if (abs >= 1e5) text = `${(abs / 1e5).toFixed(2)}L`;
  else if (abs >= 1e3) text = `${(abs / 1e3).toFixed(1)}K`;
  else if (abs >= 10) text = Math.round(abs).toLocaleString('en-IN');
  else if (abs > 0) text = abs.toFixed(2).replace(/\.?0+$/, '');
  else text = '0';
  return `${sign}${text}${suffix}`;
}

function niceScale(minRaw: number, maxRaw: number, ticks = 5): { min: number; max: number; step: number } {
  const minVal = Math.min(0, minRaw);
  let maxVal = Math.max(maxRaw, minVal + 1);
  if (maxRaw <= 100 && maxRaw > 80 && minVal >= 0) {
    maxVal = 100;
    return { min: 0, max: 100, step: 25 };
  }
  const range = maxVal - minVal;
  const roughStep = range / Math.max(2, ticks - 1);
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep || 1)));
  const frac = roughStep / pow10;
  let niceFrac = 10;
  if (frac <= 1) niceFrac = 1;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 5) niceFrac = 5;
  const step = niceFrac * pow10;
  const min = Math.floor(minVal / step) * step;
  const max = Math.ceil(maxVal / step) * step;
  return { min, max: Math.max(max, min + step), step };
}

function svgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1440 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'DejaVu Sans',
    },
    background: '#FAF9F5',
  });
  return Buffer.from(resvg.render().asPng());
}

function renderEmptyChartSvg(title: string, subtitle?: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">
  <rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#FAF9F5" rx="12"/>
  <rect x="16" y="16" width="${CHART_WIDTH - 32}" height="${CHART_HEIGHT - 32}" fill="#FFFFFF" stroke="#DDD9CE" stroke-width="1.5" rx="10"/>
  <text x="40" y="54" font-family="DejaVu Sans, sans-serif" font-size="18" font-weight="700" fill="#1C1C1A">${escXml(title)}</text>
  ${subtitle ? `<text x="40" y="76" font-family="DejaVu Sans, sans-serif" font-size="12" fill="#5E5C56">${escXml(subtitle)}</text>` : ''}
  <text x="${CHART_WIDTH / 2}" y="${CHART_HEIGHT / 2 + 12}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="14" fill="#5E5C56">No data points available for this selection.</text>
</svg>`;
}

export interface VerticalBarItem {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
  secondaryColor?: string;
}

export function renderVerticalBarChartPng(opts: {
  title: string;
  subtitle?: string;
  items: VerticalBarItem[];
  valueSuffix?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  referenceLine?: { value: number; label: string; color?: string };
  maxBars?: number;
}): Buffer {
  const items = opts.items.slice(0, opts.maxBars ?? 24);
  if (items.length === 0) {
    return svgToPng(renderEmptyChartSvg(opts.title, opts.subtitle));
  }

  const hasSecondary = items.some((i) => (i.secondaryValue ?? 0) > 0);
  const maxVal = Math.max(
    opts.referenceLine?.value ?? 0,
    ...items.map((i) => i.value + (i.secondaryValue ?? 0)),
  );
  const scale = niceScale(0, maxVal || 1, 5);

  const margin = { top: 96, right: 36, bottom: 96, left: 82 };
  const plotW = CHART_WIDTH - margin.left - margin.right;
  const plotH = CHART_HEIGHT - margin.top - margin.bottom;

  const yPos = (v: number) => margin.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;

  let gridSvg = '';
  for (let v = scale.min; v <= scale.max + scale.step * 0.01; v += scale.step) {
    const y = yPos(v);
    gridSvg += `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${margin.left + plotW}" y2="${y.toFixed(1)}" stroke="#EFECE5" stroke-width="1"/>`;
    gridSvg += `<text x="${margin.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${escXml(formatCompactNum(v, opts.valueSuffix || ''))}</text>`;
  }

  const slotW = plotW / items.length;
  const barW = Math.max(10, Math.min(48, slotW * 0.62));
  const rotateLabels = items.length > 8 || items.some((i) => i.label.length > 9);

  let barsSvg = '';
  items.forEach((item, idx) => {
    const cx = margin.left + idx * slotW + slotW / 2;
    const x = cx - barW / 2;
    const baseColor = item.color || '#1C1C1A';
    const secVal = item.secondaryValue ?? 0;
    const secColor = item.secondaryColor || '#D97706';

    const y1 = yPos(item.value);
    const h1 = Math.max(0, yPos(0) - y1);
    const totalVal = item.value + secVal;

    if (secVal > 0) {
      const y2 = yPos(totalVal);
      const h2 = Math.max(0, y1 - y2);
      barsSvg += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${barW.toFixed(1)}" height="${h1.toFixed(1)}" fill="${baseColor}"/>`;
      barsSvg += `<rect x="${x.toFixed(1)}" y="${y2.toFixed(1)}" width="${barW.toFixed(1)}" height="${h2.toFixed(1)}" fill="${secColor}" rx="3"/>`;
    } else {
      barsSvg += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${barW.toFixed(1)}" height="${h1.toFixed(1)}" fill="${baseColor}" rx="3"/>`;
    }

    const labelY = yPos(totalVal) - 6;
    if (items.length <= 16) {
      barsSvg += `<text x="${cx.toFixed(1)}" y="${Math.max(margin.top + 10, labelY).toFixed(1)}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="10" font-weight="600" fill="#1C1C1A">${escXml(formatCompactNum(totalVal, opts.valueSuffix || ''))}</text>`;
    }

    const xLabel = truncateLabel(item.label, rotateLabels ? 16 : 14);
    if (rotateLabels) {
      barsSvg += `<text x="${cx.toFixed(1)}" y="${(margin.top + plotH + 14).toFixed(1)}" text-anchor="end" transform="rotate(-26 ${cx.toFixed(1)} ${(margin.top + plotH + 14).toFixed(1)})" font-family="DejaVu Sans, sans-serif" font-size="10.5" fill="#1C1C1A">${escXml(xLabel)}</text>`;
    } else {
      barsSvg += `<text x="${cx.toFixed(1)}" y="${(margin.top + plotH + 18).toFixed(1)}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#1C1C1A">${escXml(xLabel)}</text>`;
    }
  });

  let refSvg = '';
  if (opts.referenceLine) {
    const ry = yPos(opts.referenceLine.value);
    const rColor = opts.referenceLine.color || '#B45309';
    refSvg = `<line x1="${margin.left}" y1="${ry.toFixed(1)}" x2="${margin.left + plotW}" y2="${ry.toFixed(1)}" stroke="${rColor}" stroke-width="1.5" stroke-dasharray="5 4"/>
    <text x="${margin.left + plotW - 4}" y="${(ry - 6).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="10.5" font-weight="600" fill="${rColor}">${escXml(opts.referenceLine.label)}</text>`;
  }

  let legendSvg = '';
  if (hasSecondary || opts.primaryLabel) {
    const pLab = opts.primaryLabel || 'Value';
    legendSvg += `<rect x="${CHART_WIDTH - 320}" y="46" width="10" height="10" rx="2" fill="${items[0]?.color || '#1C1C1A'}"/>`;
    legendSvg += `<text x="${CHART_WIDTH - 305}" y="55" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${escXml(pLab)}</text>`;
    if (hasSecondary && opts.secondaryLabel) {
      legendSvg += `<rect x="${CHART_WIDTH - 190}" y="46" width="10" height="10" rx="2" fill="${items[0]?.secondaryColor || '#D97706'}"/>`;
      legendSvg += `<text x="${CHART_WIDTH - 175}" y="55" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${escXml(opts.secondaryLabel)}</text>`;
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">
  <rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#FAF9F5"/>
  <rect x="16" y="16" width="${CHART_WIDTH - 32}" height="${CHART_HEIGHT - 32}" fill="#FFFFFF" stroke="#DDD9CE" stroke-width="1.5" rx="10"/>
  <text x="38" y="48" font-family="DejaVu Sans, sans-serif" font-size="17" font-weight="700" fill="#1C1C1A">${escXml(truncateLabel(opts.title, 74))}</text>
  ${opts.subtitle ? `<text x="38" y="68" font-family="DejaVu Sans, sans-serif" font-size="11.5" fill="#5E5C56">${escXml(truncateLabel(opts.subtitle, 96))}</text>` : ''}
  ${legendSvg}
  ${gridSvg}
  <line x1="${margin.left}" y1="${margin.top + plotH}" x2="${margin.left + plotW}" y2="${margin.top + plotH}" stroke="#C6C1B5" stroke-width="1.2"/>
  ${barsSvg}
  ${refSvg}
</svg>`;
  return svgToPng(svg);
}

export interface HorizontalBarItem {
  label: string;
  value: number;
  valueLabel?: string;
  color?: string;
}

export function renderHorizontalBarChartPng(opts: {
  title: string;
  subtitle?: string;
  items: HorizontalBarItem[];
  valueSuffix?: string;
  maxBars?: number;
  domainMax?: number;
}): Buffer {
  const items = opts.items.slice(0, opts.maxBars ?? 15);
  if (items.length === 0) {
    return svgToPng(renderEmptyChartSvg(opts.title, opts.subtitle));
  }

  const rowHeight = Math.max(22, Math.min(34, Math.floor(330 / items.length)));
  const dynamicHeight = Math.max(CHART_HEIGHT, 118 + items.length * rowHeight + 36);
  const maxVal = opts.domainMax ?? Math.max(1, ...items.map((i) => i.value));
  const scale = niceScale(0, maxVal, 5);

  const margin = { top: 92, right: 98, bottom: 42, left: 230 };
  const plotW = CHART_WIDTH - margin.left - margin.right;
  const plotH = dynamicHeight - margin.top - margin.bottom;

  const xPos = (v: number) => margin.left + (Math.max(0, v) / scale.max) * plotW;

  let gridSvg = '';
  for (let v = 0; v <= scale.max + scale.step * 0.01; v += scale.step) {
    const x = xPos(v);
    gridSvg += `<line x1="${x.toFixed(1)}" y1="${margin.top}" x2="${x.toFixed(1)}" y2="${margin.top + plotH}" stroke="#EFECE5" stroke-width="1"/>`;
    gridSvg += `<text x="${x.toFixed(1)}" y="${margin.top + plotH + 18}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="10.5" fill="#5E5C56">${escXml(formatCompactNum(v, opts.valueSuffix || ''))}</text>`;
  }

  const slotH = plotH / items.length;
  const barH = Math.max(10, Math.min(22, slotH * 0.64));

  let barsSvg = '';
  items.forEach((item, idx) => {
    const cy = margin.top + idx * slotH + slotH / 2;
    const y = cy - barH / 2;
    const w = Math.max(2, xPos(item.value) - margin.left);
    const color = item.color || (idx % 2 === 0 ? '#1C1C1A' : '#0F766E');

    barsSvg += `<text x="${margin.left - 10}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#1C1C1A">${escXml(truncateLabel(item.label, 30))}</text>`;
    barsSvg += `<rect x="${margin.left}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${barH.toFixed(1)}" fill="${color}" rx="3"/>`;
    const valTxt = item.valueLabel || formatCompactNum(item.value, opts.valueSuffix || '');
    barsSvg += `<text x="${(margin.left + w + 8).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-family="DejaVu Sans, sans-serif" font-size="10.5" font-weight="600" fill="#1C1C1A">${escXml(valTxt)}</text>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${dynamicHeight}" viewBox="0 0 ${CHART_WIDTH} ${dynamicHeight}">
  <rect width="${CHART_WIDTH}" height="${dynamicHeight}" fill="#FAF9F5"/>
  <rect x="16" y="16" width="${CHART_WIDTH - 32}" height="${dynamicHeight - 32}" fill="#FFFFFF" stroke="#DDD9CE" stroke-width="1.5" rx="10"/>
  <text x="38" y="48" font-family="DejaVu Sans, sans-serif" font-size="17" font-weight="700" fill="#1C1C1A">${escXml(truncateLabel(opts.title, 76))}</text>
  ${opts.subtitle ? `<text x="38" y="68" font-family="DejaVu Sans, sans-serif" font-size="11.5" fill="#5E5C56">${escXml(truncateLabel(opts.subtitle, 96))}</text>` : ''}
  ${gridSvg}
  <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="#C6C1B5" stroke-width="1.2"/>
  ${barsSvg}
</svg>`;
  return svgToPng(svg);
}

export interface LineChartPoint {
  label: string;
  primary: number | null;
  secondary?: number | null;
  bandLow?: number | null;
  bandHigh?: number | null;
}

export function renderAreaLineChartPng(opts: {
  title: string;
  subtitle?: string;
  points: LineChartPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  bandLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  secondaryDashed?: boolean;
  fillPrimaryArea?: boolean;
  valueSuffix?: string;
  domainMax?: number;
  referenceLine?: { value: number; label: string; color?: string };
}): Buffer {
  const pts = opts.points;
  if (pts.length === 0) {
    return svgToPng(renderEmptyChartSvg(opts.title, opts.subtitle));
  }

  const allVals: number[] = [];
  for (const p of pts) {
    if (p.primary != null) allVals.push(p.primary);
    if (p.secondary != null) allVals.push(p.secondary);
    if (p.bandLow != null) allVals.push(p.bandLow);
    if (p.bandHigh != null) allVals.push(p.bandHigh);
  }
  if (opts.referenceLine) allVals.push(opts.referenceLine.value);
  const maxRaw = opts.domainMax ?? Math.max(1, ...allVals);
  const scale = niceScale(0, maxRaw, 5);

  const margin = { top: 96, right: 36, bottom: 70, left: 82 };
  const plotW = CHART_WIDTH - margin.left - margin.right;
  const plotH = CHART_HEIGHT - margin.top - margin.bottom;

  const xPos = (idx: number) =>
    pts.length === 1 ? margin.left + plotW / 2 : margin.left + (idx / (pts.length - 1)) * plotW;
  const yPos = (v: number) => margin.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;

  let gridSvg = '';
  for (let v = scale.min; v <= scale.max + scale.step * 0.01; v += scale.step) {
    const y = yPos(v);
    gridSvg += `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${margin.left + plotW}" y2="${y.toFixed(1)}" stroke="#EFECE5" stroke-width="1"/>`;
    gridSvg += `<text x="${margin.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${escXml(formatCompactNum(v, opts.valueSuffix || ''))}</text>`;
  }

  // X ticks (up to 9 evenly spaced)
  const tickCount = Math.min(9, pts.length);
  let xTicksSvg = '';
  for (let t = 0; t < tickCount; t++) {
    const idx = tickCount === 1 ? 0 : Math.round((t / (tickCount - 1)) * (pts.length - 1));
    const x = xPos(idx);
    xTicksSvg += `<text x="${x.toFixed(1)}" y="${margin.top + plotH + 20}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="10.5" fill="#5E5C56">${escXml(truncateLabel(pts[idx].label, 12))}</text>`;
  }

  // Shaded confidence band polygon
  let bandSvg = '';
  const bandPts: Array<{ x: number; lowY: number; highY: number }> = [];
  pts.forEach((p, idx) => {
    if (p.bandLow != null && p.bandHigh != null) {
      bandPts.push({ x: xPos(idx), lowY: yPos(p.bandLow), highY: yPos(p.bandHigh) });
    }
  });
  if (bandPts.length >= 2) {
    const upper = bandPts.map((pt) => `${pt.x.toFixed(1)},${pt.highY.toFixed(1)}`);
    const lower = [...bandPts].reverse().map((pt) => `${pt.x.toFixed(1)},${pt.lowY.toFixed(1)}`);
    bandSvg = `<polygon points="${[...upper, ...lower].join(' ')}" fill="#0F766E" fill-opacity="0.16"/>`;
  }

  const pColor = opts.primaryColor || '#1C1C1A';
  const sColor = opts.secondaryColor || '#0F766E';

  const buildPath = (getter: (p: LineChartPoint) => number | null | undefined) => {
    const segs: string[] = [];
    const coordList: Array<{ x: number; y: number }> = [];
    let open = false;
    pts.forEach((p, idx) => {
      const val = getter(p);
      if (val == null || !Number.isFinite(val)) {
        open = false;
        return;
      }
      const x = xPos(idx);
      const y = yPos(val);
      coordList.push({ x, y });
      segs.push(`${open ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`);
      open = true;
    });
    return { d: segs.join(' '), coords: coordList };
  };

  const primaryPath = buildPath((p) => p.primary);
  const secondaryPath = buildPath((p) => p.secondary);

  let areaSvg = '';
  if (opts.fillPrimaryArea && primaryPath.coords.length >= 2) {
    const first = primaryPath.coords[0];
    const last = primaryPath.coords[primaryPath.coords.length - 1];
    const baseY = yPos(0);
    areaSvg = `<path d="${primaryPath.d} L${last.x.toFixed(1)},${baseY.toFixed(1)} L${first.x.toFixed(1)},${baseY.toFixed(1)} Z" fill="${pColor}" fill-opacity="0.10"/>`;
  }

  let refSvg = '';
  if (opts.referenceLine) {
    const ry = yPos(opts.referenceLine.value);
    const rColor = opts.referenceLine.color || '#B45309';
    refSvg = `<line x1="${margin.left}" y1="${ry.toFixed(1)}" x2="${margin.left + plotW}" y2="${ry.toFixed(1)}" stroke="${rColor}" stroke-width="1.5" stroke-dasharray="5 4"/>
    <text x="${margin.left + plotW - 4}" y="${(ry - 6).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="10.5" font-weight="600" fill="${rColor}">${escXml(opts.referenceLine.label)}</text>`;
  }

  // Legend
  let legendX = margin.left;
  let legendSvg = `<line x1="${legendX}" y1="84" x2="${legendX + 16}" y2="84" stroke="${pColor}" stroke-width="2.5"/>`;
  legendSvg += `<text x="${legendX + 22}" y="88" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#1C1C1A">${escXml(opts.primaryLabel)}</text>`;
  legendX += 28 + opts.primaryLabel.length * 6.5 + 18;

  if (opts.secondaryLabel && secondaryPath.coords.length > 0) {
    legendSvg += `<line x1="${legendX}" y1="84" x2="${legendX + 16}" y2="84" stroke="${sColor}" stroke-width="2.5"${opts.secondaryDashed ? ' stroke-dasharray="4 3"' : ''}/>`;
    legendSvg += `<text x="${legendX + 22}" y="88" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#0F766E">${escXml(opts.secondaryLabel)}</text>`;
    legendX += 28 + opts.secondaryLabel.length * 6.5 + 18;
  }

  if (opts.bandLabel && bandPts.length >= 2) {
    legendSvg += `<rect x="${legendX}" y="78" width="14" height="11" rx="2" fill="#0F766E" fill-opacity="0.2" stroke="#0F766E" stroke-opacity="0.4"/>`;
    legendSvg += `<text x="${legendX + 20}" y="88" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${escXml(opts.bandLabel)}</text>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">
  <rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#FAF9F5"/>
  <rect x="16" y="16" width="${CHART_WIDTH - 32}" height="${CHART_HEIGHT - 32}" fill="#FFFFFF" stroke="#DDD9CE" stroke-width="1.5" rx="10"/>
  <text x="38" y="46" font-family="DejaVu Sans, sans-serif" font-size="17" font-weight="700" fill="#1C1C1A">${escXml(truncateLabel(opts.title, 76))}</text>
  ${opts.subtitle ? `<text x="38" y="64" font-family="DejaVu Sans, sans-serif" font-size="11.5" fill="#5E5C56">${escXml(truncateLabel(opts.subtitle, 96))}</text>` : ''}
  ${legendSvg}
  ${gridSvg}
  <line x1="${margin.left}" y1="${margin.top + plotH}" x2="${margin.left + plotW}" y2="${margin.top + plotH}" stroke="#C6C1B5" stroke-width="1.2"/>
  ${bandSvg}
  ${areaSvg}
  ${refSvg}
  ${primaryPath.d ? `<path d="${primaryPath.d}" fill="none" stroke="${pColor}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
  ${secondaryPath.d ? `<path d="${secondaryPath.d}" fill="none" stroke="${sColor}" stroke-width="2.4"${opts.secondaryDashed ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>` : ''}
  ${xTicksSvg}
</svg>`;
  return svgToPng(svg);
}

export function renderHeatmapPng(opts: {
  title: string;
  subtitle?: string;
  hours: number[];
  weekdays: string[];
  cells: Array<{ weekdayIndex: number; hour: number; revenue: number; orders: number }>;
}): Buffer {
  if (opts.cells.length === 0 || opts.hours.length === 0) {
    return svgToPng(renderEmptyChartSvg(opts.title, opts.subtitle));
  }

  const maxRev = Math.max(1, ...opts.cells.map((c) => c.revenue));
  const margin = { top: 96, right: 36, bottom: 54, left: 78 };
  const plotW = CHART_WIDTH - margin.left - margin.right;
  const plotH = CHART_HEIGHT - margin.top - margin.bottom;

  const colW = plotW / opts.hours.length;
  const rowH = plotH / opts.weekdays.length;

  let cellsSvg = '';
  opts.hours.forEach((hr, cIdx) => {
    const label = hr === 12 ? '12p' : hr > 12 ? `${hr - 12}p` : `${hr}a`;
    const cx = margin.left + cIdx * colW + colW / 2;
    cellsSvg += `<text x="${cx.toFixed(1)}" y="${margin.top - 10}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="11" fill="#5E5C56">${label}</text>`;
  });

  opts.weekdays.forEach((wd, wIdx) => {
    const y = margin.top + wIdx * rowH;
    cellsSvg += `<text x="${margin.left - 12}" y="${(y + rowH / 2 + 4).toFixed(1)}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="12" font-weight="600" fill="#1C1C1A">${wd}</text>`;

    opts.hours.forEach((hr, cIdx) => {
      const cell = opts.cells.find((c) => c.weekdayIndex === wIdx && c.hour === hr);
      const rev = cell?.revenue || 0;
      const intensity = rev > 0 ? Math.min(0.92, Math.max(0.08, rev / maxRev)) : 0;
      const fill = intensity === 0 ? '#F6F5F0' : '#0F766E';
      const fillOpacity = intensity === 0 ? 1 : intensity;
      const x = margin.left + cIdx * colW + 2;
      const cy = y + 2;
      const w = Math.max(4, colW - 4);
      const h = Math.max(4, rowH - 4);
      cellsSvg += `<rect x="${x.toFixed(1)}" y="${cy.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}" fill-opacity="${fillOpacity.toFixed(2)}"/>`;
    });
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">
  <rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#FAF9F5"/>
  <rect x="16" y="16" width="${CHART_WIDTH - 32}" height="${CHART_HEIGHT - 32}" fill="#FFFFFF" stroke="#DDD9CE" stroke-width="1.5" rx="10"/>
  <text x="38" y="48" font-family="DejaVu Sans, sans-serif" font-size="17" font-weight="700" fill="#1C1C1A">${escXml(opts.title)}</text>
  ${opts.subtitle ? `<text x="38" y="66" font-family="DejaVu Sans, sans-serif" font-size="11.5" fill="#5E5C56">${escXml(opts.subtitle)}</text>` : ''}
  ${cellsSvg}
</svg>`;
  return svgToPng(svg);
}
