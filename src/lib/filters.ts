/**
 * Shared filter utilities used by both the Express backend and React frontend.
 *
 * Handles:
 *  - Default-ignored categories (Non-chargeable items, Gift hamper, Bags & luggage's)
 *    which are excluded from overall analyses by default while remaining explicitly selectable.
 *  - Multi-value selection helpers for Region, Store, Category, Sub-Category, and Division.
 */

export const DEFAULT_IGNORED_CATEGORY_LABELS = [
  'Non-chargeable items',
  'Gift hamper',
  "Bags & luggage's",
] as const;

function normalizeCategoryKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true if a category name matches any of the 3 default-ignored groups:
 * - Non-chargeable items (e.g. "Non-chargeable items", "Non Chargeable", "Nonchargeable")
 * - Gift hamper (e.g. "Gift hamper", "Gift hampers")
 * - Bags & luggage's (e.g. "Bags & luggage's", "Bags & luggages", "Bags and luggage", "Luggage")
 */
export function isDefaultIgnoredCategory(category: string): boolean {
  const n = normalizeCategoryKey(category);
  if (!n) return false;
  if (
    n.includes('non chargeable') ||
    n.includes('nonchargeable') ||
    n === 'nc items' ||
    n.includes('no charge item')
  ) {
    return true;
  }
  if (n.includes('gift hamper')) {
    return true;
  }
  if (
    (n.includes('bag') && n.includes('luggage')) ||
    n === 'bags and luggages' ||
    n === 'bags luggages' ||
    n === 'bags luggage' ||
    n === 'luggages' ||
    n === 'luggage'
  ) {
    return true;
  }
  return false;
}

/**
 * Splits a query parameter (repeated array or comma/pipe-delimited string) into a clean array.
 * Filters out empty strings and 'ALL'.
 */
export function parseMultiParam(raw: unknown): string[] {
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (item == null) continue;
    const s = String(item).trim();
    if (!s || s === 'ALL') continue;
    // Support legacy comma-joined lists only when not containing storeKey separator '||'
    // and only if caller sent a single param containing known multi separators ';;'
    if (s.includes(';;')) {
      for (const part of s.split(';;')) {
        const t = part.trim();
        if (t && t !== 'ALL' && !seen.has(t)) {
          seen.add(t);
          out.push(t);
        }
      }
    } else if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/**
 * Normalizes a string or string[] into a deduplicated string[] (empty = ALL).
 */
export function toMultiList(val?: string | string[] | null): string[] {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : [val];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of arr) {
    const t = String(v || '').trim();
    if (t && t !== 'ALL' && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

/**
 * Serializes a multi-value filter list into a single legacy-compatible string for display/cache keys.
 */
export function multiCacheKey(list?: string[]): string {
  if (!list || list.length === 0) return '';
  return [...list].sort().join('\x1e');
}

/**
 * Checks whether a value matches a multi-select allowlist (empty list = allow all).
 */
export function matchesMultiValue(value: string, selected?: string[]): boolean {
  if (!selected || selected.length === 0) return true;
  return selected.includes(value);
}

/**
 * Determines whether a product category should be included under the current filter.
 * - If the user explicitly selected one or more categories, ONLY those categories match
 *   (so default-ignored categories become analyzable the moment the user selects them).
 * - If NO category is selected and `includeIgnored` is false/undefined, default-ignored
 *   categories are excluded.
 */
export function shouldIncludeCategory(
  category: string,
  selectedCategories?: string[],
  includeIgnored?: boolean,
): boolean {
  if (selectedCategories && selectedCategories.length > 0) {
    return selectedCategories.includes(category);
  }
  if (includeIgnored) return true;
  return !isDefaultIgnoredCategory(category);
}
