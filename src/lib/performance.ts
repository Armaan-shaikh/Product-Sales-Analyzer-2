/**
 * Semantic Traffic-Light (Green / Yellow / Red) Performance Helpers
 *
 * Green  (good) = Doing good: top performers, strong growth, healthy stock, clean data
 * Yellow (avg)  = Average: mid-tier, steady trend, watchlist, moderate risk
 * Red    (bad)  = Needs attention: bottom performers, slowing demand, critical stock, errors
 */

export type PerfTier = 'good' | 'avg' | 'bad';

/** Hex colors matched to light themes (tuned dark-mode overrides live in index.css) */
export const PERF_HEX = {
  good: {
    solid: '#16A34A',
    strong: '#15803D',
    soft: '#DCFCE7',
    tint: '#F0FDF4',
    border: '#86EFAC',
    darkSolid: '#22C55E',
    darkText: '#4ADE80',
  },
  avg: {
    solid: '#EAB308',
    strong: '#B45309',
    soft: '#FEF9C3',
    tint: '#FEFCE8',
    border: '#FDE047',
    darkSolid: '#FACC15',
    darkText: '#FACC15',
  },
  bad: {
    solid: '#DC2626',
    strong: '#B91C1C',
    soft: '#FEE2E2',
    tint: '#FEF2F2',
    border: '#FCA5A5',
    darkSolid: '#EF4444',
    darkText: '#F87171',
  },
} as const;

export const PERF_LABEL: Record<PerfTier, string> = {
  good: 'Good',
  avg: 'Average',
  bad: 'Needs Attention',
};

export const PERF_CLASSES: Record<
  PerfTier,
  {
    text: string;
    card: string;
    row: string;
    bar: string;
    badge: string;
    dot: string;
    border: string;
  }
> = {
  good: {
    text: 'perf-text-good',
    card: 'perf-card-good',
    row: 'perf-row-good',
    bar: 'perf-bar-good',
    badge: 'perf-badge-good',
    dot: 'perf-dot-good',
    border: 'perf-border-good',
  },
  avg: {
    text: 'perf-text-avg',
    card: 'perf-card-avg',
    row: 'perf-row-avg',
    bar: 'perf-bar-avg',
    badge: 'perf-badge-avg',
    dot: 'perf-dot-avg',
    border: 'perf-border-avg',
  },
  bad: {
    text: 'perf-text-bad',
    card: 'perf-card-bad',
    row: 'perf-row-bad',
    bar: 'perf-bar-bad',
    badge: 'perf-badge-bad',
    dot: 'perf-dot-bad',
    border: 'perf-border-bad',
  },
};

export function tierHex(tier: PerfTier, isDark = false): string {
  if (isDark) {
    return tier === 'good'
      ? PERF_HEX.good.darkSolid
      : tier === 'avg'
        ? PERF_HEX.avg.darkSolid
        : PERF_HEX.bad.darkSolid;
  }
  return PERF_HEX[tier].solid;
}

export function tierStrongHex(tier: PerfTier, isDark = false): string {
  if (isDark) {
    return tier === 'good'
      ? PERF_HEX.good.darkText
      : tier === 'avg'
        ? PERF_HEX.avg.darkText
        : PERF_HEX.bad.darkText;
  }
  return PERF_HEX[tier].strong;
}

/** Classify a ratio (e.g. value / average or value / max) into good / avg / bad */
export function classifyRatio(ratio: number, goodMin = 1.0, avgMin = 0.65): PerfTier {
  if (!Number.isFinite(ratio)) return 'avg';
  if (ratio >= goodMin) return 'good';
  if (ratio >= avgMin) return 'avg';
  return 'bad';
}

/** Classify a value against a list's values using relative position vs max/average */
export function classifyAgainstAvg(value: number, avgValue: number, goodFactor = 1.05, badFactor = 0.7): PerfTier {
  if (!Number.isFinite(value) || !Number.isFinite(avgValue) || avgValue <= 0) return 'avg';
  if (value >= avgValue * goodFactor) return 'good';
  if (value <= avgValue * badFactor) return 'bad';
  return 'avg';
}

/** Classify an item by rank index in a descending-sorted list (top 30% good, mid 40% avg, bottom 30% bad) */
export function classifyPercentile(index: number, total: number): PerfTier {
  if (total <= 0) return 'avg';
  if (total === 1) return 'good';
  if (total === 2) return index === 0 ? 'good' : 'bad';
  const pct = index / total;
  if (pct < 0.34) return 'good';
  if (pct < 0.67) return 'avg';
  return 'bad';
}

/** Classify a value relative to max (e.g. chart bars) */
export function classifyShare(value: number, maxValue: number, goodRatio = 0.66, avgRatio = 0.33): PerfTier {
  if (!Number.isFinite(value) || !Number.isFinite(maxValue) || maxValue <= 0) return 'avg';
  const r = value / maxValue;
  if (r >= goodRatio) return 'good';
  if (r >= avgRatio) return 'avg';
  return 'bad';
}

/** Classify a sorted numeric distribution by tercile thresholds */
export function computeTerciles(values: number[]): { high: number; low: number } {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return { high: 0, low: 0 };
  if (clean.length === 1) return { high: clean[0], low: clean[0] };
  const lowIdx = Math.floor(clean.length * 0.33);
  const highIdx = Math.min(clean.length - 1, Math.floor(clean.length * 0.67));
  return {
    low: clean[lowIdx],
    high: clean[highIdx],
  };
}

export function classifyByTercile(value: number, terciles: { high: number; low: number }): PerfTier {
  if (terciles.high === terciles.low) return value > 0 ? 'good' : 'bad';
  if (value >= terciles.high) return 'good';
  if (value <= terciles.low) return 'bad';
  return 'avg';
}

/** Trend direction helper */
export function classifyTrend(trend?: string): PerfTier {
  if (!trend) return 'avg';
  const t = trend.toLowerCase();
  if (t.includes('grow') || t.includes('up') || t.includes('rise') || t.includes('strong')) return 'good';
  if (t.includes('soft') || t.includes('down') || t.includes('drop') || t.includes('fall') || t.includes('slow')) return 'bad';
  return 'avg';
}

/** Forecast reliability % */
export function classifyReliability(pct: number): PerfTier {
  if (pct >= 75) return 'good';
  if (pct >= 55) return 'avg';
  return 'bad';
}

/** Discount % (lower is better) */
export function classifyDiscount(pct: number, highThreshold = 25): PerfTier {
  if (pct <= Math.max(5, highThreshold * 0.35)) return 'good';
  if (pct < highThreshold) return 'avg';
  return 'bad';
}

/** Void / cancel % (lower is better) */
export function classifyVoid(pct: number): PerfTier {
  if (pct < 1) return 'good';
  if (pct < 3) return 'avg';
  return 'bad';
}

/** Recommendation / score 0-100 */
export function classifyScore(score: number): PerfTier {
  if (score >= 65) return 'good';
  if (score >= 40) return 'avg';
  return 'bad';
}

/** Stock management status classification */
export function classifyStockStatus(status: string): PerfTier {
  const s = status.toUpperCase();
  if (s === 'IMMEDIATE_TRANSFER' || s === 'CRITICAL' || s === 'STOCKOUT' || s === 'DEAD') return 'bad';
  if (s === 'NEEDS_ATTENTION' || s === 'LOW' || s === 'REORDER' || s === 'WATCH') return 'avg';
  return 'good';
}

/** Data check severity classification */
export function classifySeverity(severity: string): PerfTier {
  const s = severity.toLowerCase();
  if (s === 'high' || s === 'error' || s === 'critical') return 'bad';
  if (s === 'medium' || s === 'warn' || s === 'warning') return 'avg';
  return 'good';
}

/** Recommendation action classification */
export function classifyAction(action: string): PerfTier {
  const a = action.toLowerCase();
  if (a.includes('buy') || a.includes('increase') || a.includes('introduce') || a.includes('allocate more') || a.includes('push') || a.includes('expand') || a.includes('add')) {
    return 'good';
  }
  if (a.includes('cut') || a.includes('reduce') || a.includes('drop') || a.includes('stop') || a.includes('remove') || a.includes('less') || a.includes('delist') || a.includes('phase')) {
    return 'bad';
  }
  return 'avg';
}

/** Get a short human-readable tier tag */
export function getTierTag(tier: PerfTier, mode: 'perf' | 'trend' | 'stock' | 'health' = 'perf'): string {
  if (mode === 'trend') {
    return tier === 'good' ? 'Growing' : tier === 'avg' ? 'Steady' : 'Slowing';
  }
  if (mode === 'stock') {
    return tier === 'good' ? 'Healthy' : tier === 'avg' ? 'Watch' : 'Attention';
  }
  if (mode === 'health') {
    return tier === 'good' ? 'Clean' : tier === 'avg' ? 'Check' : 'Fix Now';
  }
  return tier === 'good' ? 'Good' : tier === 'avg' ? 'Average' : 'Needs Attn';
}

/** CSS class helper for numeric trend color based on delta */
export function classifyDelta(delta: number, neutralBand = 2): PerfTier {
  if (delta > neutralBand) return 'good';
  if (delta < -neutralBand) return 'bad';
  return 'avg';
}
