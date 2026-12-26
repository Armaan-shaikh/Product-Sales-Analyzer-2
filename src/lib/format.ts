export function formatCurrency(value: number, symbol = '₹'): string {
  if (!Number.isFinite(value)) return `${symbol}0`;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10_000_000) {
    return `${sign}${symbol}${(abs / 10_000_000).toFixed(2)} Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}${symbol}${(abs / 100_000).toFixed(2)} L`;
  }
  return `${sign}${symbol}${abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs < 100 ? 2 : 0,
    maximumFractionDigits: abs < 100 ? 2 : 0,
  })}`;
}

export function formatCurrencyExact(value: number, symbol = '₹'): string {
  if (!Number.isFinite(value)) return `${symbol}0.00`;
  return `${value < 0 ? '-' : ''}${symbol}${Math.abs(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatQuantity(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '0';
  const isDecimal = Math.abs(value % 1) > 0.0001 || unit?.toLowerCase().includes('kilo');
  const formatted = value.toLocaleString('en-IN', {
    minimumFractionDigits: isDecimal ? 2 : 0,
    maximumFractionDigits: isDecimal ? 2 : 0,
  });
  if (!unit) return formatted;
  const shortUnit =
    unit.toLowerCase() === 'kilogram'
      ? 'kg'
      : unit.toLowerCase() === 'piece'
        ? 'pcs'
        : unit;
  return `${formatted} ${shortUnit}`;
}

export function formatPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(decimals)}%`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  return `${parts[2]} ${months[m] || parts[1]}`;
}

export function buildScopeQuery(
  region: string | string[],
  store: string | string[],
  extra: Record<string, string | string[] | number | boolean | undefined> = {},
): string {
  const params = new URLSearchParams();
  const appendList = (key: string, value: string | string[] | number | boolean | undefined) => {
    if (value === undefined || value === '' || value === 'ALL') return;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== '' && item !== 'ALL') {
          params.append(key, String(item));
        }
      }
      return;
    }
    params.append(key, String(value));
  };

  appendList('region', region);
  appendList('store', store);
  for (const [k, v] of Object.entries(extra)) {
    appendList(k, v);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}
