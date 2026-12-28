import type { SchemaValidationResult } from '../src/types/pio.ts';

export type CanonicalField =
  | 'storeCode'
  | 'storeName'
  | 'region'
  | 'orderId'
  | 'referenceOrderId'
  | 'invoiceNumber'
  | 'productId'
  | 'orderSubLine'
  | 'orderDate'
  | 'orderTime'
  | 'productName'
  | 'size'
  | 'category'
  | 'brand'
  | 'subCategory'
  | 'division'
  | 'barcode'
  | 'batchVariantId'
  | 'hsn'
  | 'quantity'
  | 'unit'
  | 'grossSale'
  | 'voidAmount'
  | 'mrp'
  | 'voidQty'
  | 'voidDate'
  | 'voidTime'
  | 'voidFlag'
  | 'manufacturerId'
  | 'discount'
  | 'discountRemarks'
  | 'discountCode'
  | 'discountType'
  | 'paymentMode'
  | 'bundleId'
  | 'bundleName';

export const REQUIRED_FIELDS: CanonicalField[] = [
  'storeName',
  'orderId',
  'productId',
  'productName',
  'quantity',
  'grossSale',
];

export const OPTIONAL_FIELDS: CanonicalField[] = [
  'storeCode',
  'region',
  'referenceOrderId',
  'invoiceNumber',
  'orderSubLine',
  'orderDate',
  'orderTime',
  'size',
  'category',
  'brand',
  'subCategory',
  'division',
  'barcode',
  'batchVariantId',
  'hsn',
  'unit',
  'voidAmount',
  'mrp',
  'voidQty',
  'voidDate',
  'voidTime',
  'manufacturerId',
  'discount',
  'discountRemarks',
  'discountCode',
  'discountType',
  'paymentMode',
  'bundleId',
  'bundleName',
];

// Exact canonical PIO headers (34-column workbook export) + flexible fallback patterns
const FIELD_PATTERNS: Array<{ field: CanonicalField; patterns: RegExp[] }> = [
  {
    field: 'storeCode',
    patterns: [/^store\s*id$/i, /^store\s*(code|no|number)$/i, /^storeid$/i, /^storecode$/i],
  },
  {
    field: 'storeName',
    patterns: [/^store\s*name$/i, /^storename$/i, /^outlet(\s*name)?$/i, /^branch(\s*name)?$/i, /^store$/i],
  },
  {
    field: 'region',
    patterns: [/^region$/i, /^zone$/i, /^city$/i, /^territory$/i, /^area$/i],
  },
  {
    field: 'referenceOrderId',
    patterns: [/^reference\s*order\s*id$/i, /^ref(\.|erence)?\s*order(\s*id)?$/i],
  },
  {
    field: 'orderId',
    patterns: [/^order\s*id$/i, /^orderid$/i, /^order\s*(no|number)$/i, /^bill\s*(id|no|number)$/i],
  },
  {
    field: 'invoiceNumber',
    patterns: [/^invoice\s*number$/i, /^invoice\s*(no|num|id)?$/i, /^invoicenumber$/i, /^inv\s*no$/i],
  },
  {
    field: 'productId',
    patterns: [/^product\s*id$/i, /^product\s*(code|no|number)$/i, /^productid$/i, /^sku(\s*code|\s*id)?$/i, /^item\s*(id|code)$/i],
  },
  {
    field: 'orderSubLine',
    patterns: [/^order\s*sub\s*id$/i, /^order\s*sub/i, /^line\s*(no|num|number|id)$/i, /^sub\s*order/i],
  },
  {
    field: 'orderDate',
    patterns: [/^order\s*date$/i, /^orderdate$/i, /^date$/i, /^bill\s*date$/i, /^sale\s*date$/i],
  },
  {
    field: 'orderTime',
    patterns: [/^order\s*time$/i, /^ordertime$/i, /^time$/i, /^bill\s*time$/i],
  },
  {
    field: 'productName',
    patterns: [/^product$/i, /^product\s*name$/i, /^productname$/i, /^item(\s*name)?$/i, /^sku\s*name$/i],
  },
  {
    field: 'size',
    patterns: [/^size$/i, /^pack\s*size$/i, /^variant$/i, /^weight\s*size$/i],
  },
  {
    field: 'category',
    patterns: [/^category$/i, /^cat$/i, /^department$/i, /^product\s*category$/i],
  },
  {
    field: 'brand',
    patterns: [/^brand(\s*name)?$/i],
  },
  {
    field: 'subCategory',
    patterns: [/^sub\s*[-]?\s*category$/i, /^subcategory$/i, /^sub\s*cat$/i],
  },
  {
    field: 'division',
    patterns: [
      /^division$/i,
      /^sub\s*[-]?\s*sub\s*[-]?\s*category$/i,
      /^sub\s*[-]?\s*division$/i,
      /^category\s*l3$/i,
      /^level\s*3$/i,
      /^segment$/i,
      /^class$/i,
    ],
  },
  {
    field: 'barcode',
    patterns: [/^bar\s*code$/i, /^barcode$/i, /^ean$/i, /^upc$/i],
  },
  {
    field: 'batchVariantId',
    patterns: [/^batch\s*variant\s*id$/i, /^batch\s*id$/i, /^variant\s*id$/i],
  },
  {
    field: 'hsn',
    patterns: [/^hsn\s*\/\s*sac\s*code$/i, /^hsn/i, /^sac/i],
  },
  {
    field: 'quantity',
    patterns: [
      /^quantity\s*ordered$/i,
      /^quantityordered$/i,
      /^quantity$/i,
      /^qty\s*ordered$/i,
      /^qty$/i,
      /^order\s*qty$/i,
      /^sold\s*qty$/i,
      /^units?\s*sold$/i,
    ],
  },
  {
    field: 'unit',
    patterns: [/^unit$/i, /^order\s*unit$/i, /^uom$/i, /^measure$/i],
  },
  {
    field: 'grossSale',
    patterns: [
      /^gross\s*sale$/i,
      /^gross\s*sales$/i,
      /^grosssale$/i,
      /^grosssales$/i,
      /^total\s*gross\s*sales?$/i,
      /^gross\s*sales?\s*(value|amount|amt|total|inr|rs\.?|₹)?$/i,
      /^(?!.*(void|disc|return|avg|mean|tax\s*only|gst\s*only|%|pct|rate)).*gross\s*sales?/i,
      /^sales?\s*(value|amount|amt)?$/i,
      /^net\s*sales?$/i,
      /^revenue$/i,
      /^total\s*amount$/i,
      /^amount$/i,
    ],
  },
  {
    field: 'voidAmount',
    patterns: [/^void\s*amount$/i, /^void\s*(amt|value|sale)$/i],
  },
  {
    field: 'mrp',
    patterns: [/^mrp$/i, /^unit\s*price$/i, /^list\s*price$/i, /^price$/i, /^rate$/i],
  },
  {
    field: 'voidQty',
    patterns: [/^void\s*quantity$/i, /^void\s*qty$/i],
  },
  {
    field: 'voidDate',
    patterns: [/^void\s*date$/i],
  },
  {
    field: 'voidTime',
    patterns: [/^void\s*time$/i],
  },
  {
    field: 'voidFlag',
    patterns: [/^void$/i, /^is\s*void$/i, /^void\s*(status|flag|count)$/i],
  },
  {
    field: 'manufacturerId',
    patterns: [/^manufacturer\s*id$/i, /^manufacturer$/i, /^mfg\s*id$/i],
  },
  {
    field: 'discount',
    patterns: [
      /^discount\s*total\s*value$/i,
      /^discounttotalvalue$/i,
      /^(manual\s*)?discount(\s*(amt|amount|value))?$/i,
      /^disc(\s*amt)?$/i,
      /^total\s*discount$/i,
    ],
  },
  {
    field: 'discountRemarks',
    patterns: [/^discount\s*remarks?$/i, /^promo\s*remarks?$/i],
  },
  {
    field: 'discountCode',
    patterns: [/^discount\s*ids?$/i, /^discount\s*code$/i, /^promo\s*(code|id)$/i],
  },
  {
    field: 'discountType',
    patterns: [
      /^discount\s*names?$/i,
      /^discount\s*(type|reason|category)$/i,
      /^promo\s*(type|name)$/i,
    ],
  },
  {
    field: 'paymentMode',
    patterns: [/^payment\s*mode$/i, /^payment(\s*(type|method))?$/i, /^pay\s*mode$/i, /^tender$/i],
  },
  {
    field: 'bundleId',
    patterns: [/^bundle\s*id$/i, /^bundleid$/i, /^combo\s*id$/i],
  },
  {
    field: 'bundleName',
    patterns: [/^bundle\s*name$/i, /^bundlename$/i, /^bundle(\s*(title|type))?$/i, /^combo(\s*name)?$/i, /^hamper$/i],
  },
];

export function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchHeaders(
  rawHeaders: string[],
  baselineHeaders: string[] | null,
): {
  headerIndex: Partial<Record<CanonicalField, number>>;
  validation: SchemaValidationResult;
  normalizedHeaders: string[];
} {
  const normalizedHeaders = rawHeaders.map(normalizeHeader);
  const headerIndex: Partial<Record<CanonicalField, number>> = {};
  const columnMapping: Record<string, string> = {};
  const usedIndices = new Set<number>();

  // Match by field pattern priority first so exact columns (e.g. "Gross Sale")
  // always win over broader fallback aliases (e.g. "Net Sale" or "Amount")
  // even when the fallback column appears earlier in the sheet.
  for (const entry of FIELD_PATTERNS) {
    if (headerIndex[entry.field] !== undefined) continue;
    for (const pattern of entry.patterns) {
      const idx = normalizedHeaders.findIndex(
        (header, colIdx) => Boolean(header) && !usedIndices.has(colIdx) && pattern.test(header),
      );
      if (idx >= 0) {
        headerIndex[entry.field] = idx;
        columnMapping[entry.field] = normalizedHeaders[idx];
        usedIndices.add(idx);
        break;
      }
    }
  }

  // Secondary fallback pass for truncated/repeated ERP headers
  for (let i = 0; i < normalizedHeaders.length; i++) {
    if (usedIndices.has(i)) continue;
    const h = normalizedHeaders[i].toLowerCase();

    if (h.startsWith('quantity') && headerIndex.quantity === undefined) {
      headerIndex.quantity = i;
      columnMapping.quantity = normalizedHeaders[i];
      usedIndices.add(i);
    } else if (h.startsWith('product') && headerIndex.productId === undefined) {
      headerIndex.productId = i;
      columnMapping.productId = normalizedHeaders[i];
      usedIndices.add(i);
    } else if (h.startsWith('product') && headerIndex.productName === undefined) {
      headerIndex.productName = i;
      columnMapping.productName = normalizedHeaders[i];
      usedIndices.add(i);
    } else if (h.startsWith('store') && headerIndex.storeCode === undefined) {
      headerIndex.storeCode = i;
      columnMapping.storeCode = normalizedHeaders[i];
      usedIndices.add(i);
    } else if (h.startsWith('store') && headerIndex.storeName === undefined) {
      headerIndex.storeName = i;
      columnMapping.storeName = normalizedHeaders[i];
      usedIndices.add(i);
    } else if (h.startsWith('void')) {
      if (headerIndex.voidAmount === undefined) {
        headerIndex.voidAmount = i;
        columnMapping.voidAmount = normalizedHeaders[i];
        usedIndices.add(i);
      } else if (headerIndex.voidQty === undefined) {
        headerIndex.voidQty = i;
        columnMapping.voidQty = normalizedHeaders[i];
        usedIndices.add(i);
      } else if (headerIndex.voidFlag === undefined) {
        headerIndex.voidFlag = i;
        columnMapping.voidFlag = normalizedHeaders[i];
        usedIndices.add(i);
      }
    } else if (h.startsWith('disc')) {
      if (headerIndex.discount === undefined) {
        headerIndex.discount = i;
        columnMapping.discount = normalizedHeaders[i];
        usedIndices.add(i);
      } else if (headerIndex.discountCode === undefined) {
        headerIndex.discountCode = i;
        columnMapping.discountCode = normalizedHeaders[i];
        usedIndices.add(i);
      } else if (headerIndex.discountType === undefined) {
        headerIndex.discountType = i;
        columnMapping.discountType = normalizedHeaders[i];
        usedIndices.add(i);
      }
    } else if (h.startsWith('bundle') && headerIndex.bundleName === undefined) {
      headerIndex.bundleName = i;
      columnMapping.bundleName = normalizedHeaders[i];
      usedIndices.add(i);
    }
  }

  const matchedColumns = Object.values(columnMapping);
  const missingRequired = REQUIRED_FIELDS.filter((f) => headerIndex[f] === undefined);
  const missingOptional = OPTIONAL_FIELDS.filter((f) => headerIndex[f] === undefined);
  const extraColumns = normalizedHeaders.filter((h, idx) => h && !usedIndices.has(idx));

  let matchesBaseline = true;
  const baselineMismatchDetails: string[] = [];

  if (baselineHeaders && baselineHeaders.length > 0) {
    const baseSet = new Set(baselineHeaders.map((h) => h.toLowerCase()));
    const currSet = new Set(normalizedHeaders.map((h) => h.toLowerCase()));

    for (const bh of baselineHeaders) {
      if (bh && !currSet.has(bh.toLowerCase())) {
        matchesBaseline = false;
        baselineMismatchDetails.push(`Missing column from baseline: "${bh}"`);
      }
    }
    for (const ch of normalizedHeaders) {
      if (ch && !baseSet.has(ch.toLowerCase())) {
        matchesBaseline = false;
        baselineMismatchDetails.push(`Extra column not in baseline: "${ch}"`);
      }
    }
  }

  return {
    headerIndex,
    normalizedHeaders,
    validation: {
      matchedColumns,
      missingRequired,
      missingOptional,
      extraColumns,
      matchesBaseline,
      baselineMismatchDetails: baselineMismatchDetails.slice(0, 12),
      columnMapping,
    },
  };
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const dateStringCache = new Map<string, string>();
const hourStringCache = new Map<string, number | null>();
const weekdayCache = new Map<string, { index: number; label: string }>();

export function parseOrderDate(raw: unknown): string {
  if (raw == null || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    // Handle IST-midnight Date objects serialized as 18:30:00Z of the previous UTC day
    // so e.g. 2025-11-01 00:00:00+05:30 does not shift back to 2025-10-31.
    const utcH = raw.getUTCHours();
    const utcM = raw.getUTCMinutes();
    if ((utcH === 18 && utcM === 30) || (utcH === 18 && utcM === 29)) {
      const shifted = new Date(raw.getTime() + 6 * 3600 * 1000);
      return shifted.toISOString().slice(0, 10);
    }
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }

  const s = String(raw).trim();
  if (!s) return '';

  const cached = dateStringCache.get(s);
  if (cached !== undefined) return cached;

  let result = '';
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    result = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  } else {
    const dmyText = s.match(/^(\d{1,2})[-\s/.]([A-Za-z]{3,9})[-\s/.](\d{2,4})/);
    if (dmyText) {
      const day = dmyText[1].padStart(2, '0');
      const mon = MONTH_MAP[dmyText[2].slice(0, 3).toLowerCase()];
      const yr = dmyText[3].length === 2 ? `20${dmyText[3]}` : dmyText[3];
      if (mon) result = `${yr}-${mon}-${day}`;
    } else {
      const dmyNum = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
      if (dmyNum) {
        const a = Number(dmyNum[1]);
        const b = Number(dmyNum[2]);
        const yr = dmyNum[3].length === 2 ? `20${dmyNum[3]}` : dmyNum[3];
        const day = b > 12 ? String(b).padStart(2, '0') : String(a).padStart(2, '0');
        const mon = b > 12 ? String(a).padStart(2, '0') : String(b).padStart(2, '0');
        result = `${yr}-${mon}-${day}`;
      } else {
        const parsed = new Date(s);
        if (!Number.isNaN(parsed.getTime())) {
          const utcH = parsed.getUTCHours();
          const utcM = parsed.getUTCMinutes();
          if ((utcH === 18 && utcM === 30) || (utcH === 18 && utcM === 29)) {
            result = new Date(parsed.getTime() + 6 * 3600 * 1000).toISOString().slice(0, 10);
          } else {
            result = parsed.toISOString().slice(0, 10);
          }
        }
      }
    }
  }

  if (dateStringCache.size < 2000) dateStringCache.set(s, result);
  return result;
}

export function parseOrderHour(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.getUTCHours();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const frac = raw >= 1 ? raw % 1 : raw;
    if (frac >= 0 && frac < 1) {
      return Math.min(23, Math.max(0, Math.floor(frac * 24)));
    }
  }
  const s = String(raw).trim();
  if (!s) return null;

  if (hourStringCache.has(s)) return hourStringCache.get(s) ?? null;

  let result: number | null = null;
  const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (m) {
    let hour = Number(m[1]);
    const ampm = m[3]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23) result = hour;
  }

  if (hourStringCache.size < 3000) hourStringCache.set(s, result);
  return result;
}

export function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw == null || raw === '') return 0;
  const s = String(raw).trim();
  if (!s) return 0;
  // Fast path for clean numeric strings (99% of PIO rows)
  const direct = Number(s);
  if (Number.isFinite(direct)) return direct;
  let cleaned = s.replace(/\u00A0/g, ' ').trim();
  const isParenNeg = /^\(.*\)$/.test(cleaned);
  if (isParenNeg) cleaned = cleaned.slice(1, -1).trim();
  cleaned = cleaned
    .replace(/^(rs\.?|inr)\s*/i, '')
    .replace(/\/-$/, '')
    .replace(/[₹$,\s]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return isParenNeg ? -Math.abs(n) : n;
}

const MON_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function getWeekdayInfo(isoDate: string): { index: number; label: string } {
  const cached = weekdayCache.get(isoDate);
  if (cached) return cached;

  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { index: 0, label: 'Unknown' };
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const monFirst = (d.getUTCDay() + 6) % 7;
  const info = { index: monFirst, label: MON_LABELS[monFirst] || 'Mon' };
  if (weekdayCache.size < 1000) weekdayCache.set(isoDate, info);
  return info;
}

export function isClosedStoreName(name: string): boolean {
  return /\(\s*closed\s*\)/i.test(name);
}

export function isRefVoidOrderId(orderId: string): boolean {
  const trimmed = String(orderId ?? '').trim().toUpperCase();
  if (!trimmed) return false;
  return trimmed.startsWith('REF') || /(?:^|[^A-Z])REF/.test(trimmed);
}

