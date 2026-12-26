import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse';
import ExcelJS from 'exceljs';
import type {
  DeadStockClassification,
  DeadStockProduct,
  ForecastTrendLabel,
  InternalTransferSuggestion,
  MatchedStoreColumnMapping,
  ReviewedStockItem,
  StockAlertStatus,
  StockCoverRow,
  StockIngestJob,
  StockSnapshotMeta,
  StockStoreSummary,
  StockTransferResponse,
} from '../src/types/pio.ts';
import { isClosedStoreName } from './schema.ts';
import { mapStore } from './mapStore.ts';
import { persistenceDb } from './persistenceDb.ts';
import { analyticsStore, type StoreMeta } from './store.ts';

const MERGED_PISTA_CANONICAL_KEY = '__MERGED_PISTA_CALIFORNIA_AKBARI__';
const MERGED_PISTA_DISPLAY_NAME = 'Pista California + Pista Akbari';

function isMergedPistaProductName(name: string): boolean {
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return normalized === 'pista california' || normalized === 'pista akbari';
}

export interface StockRecord {
  rowKey: string;
  productId: string;
  productName: string;
  variantId: string;
  barcode: string;
  categoryId: string;
  brandId: string;
  productType: string;
  categoryName?: string;
  subCategoryName?: string;
  brandName?: string;
  unitName?: string;
  matchedPioStoreKey?: string;
  currentCostPrice: number;
  isActive: boolean;
  key: string;
  sourceId: string;
  sourceType: string;
  sourceName: string;
  stockOpening: number;
  stockOpeningCost: number;
  invoicedStock: number;
  netStockMovement: number;
  netStockValue: number;
  stockClosing: number;
  stockClosingCost: number;
  avgCostPrice: number;
  itr: number;
  dsi: number;
  avgStockLevel: number;
}

interface WideStoreColumn {
  colIndex: number;
  colPos: number;
  rawHeader: string;
  parsedName: string;
  parsedCode: string;
  isClosed: boolean;
}

interface WideProductRow {
  productId: string;
  variantId: string;
  productName: string;
  size: string;
  barcode: string;
  sku: string;
  unit: string;
  category: string;
  brand: string;
  subCategory: string;
  systemCostPrice: number;
  defaultMrp: number;
  quantities: Float64Array;
}

export interface WideStockSnapshot {
  storeColumns: WideStoreColumn[];
  products: WideProductRow[];
}

interface WideStockHeaderMap {
  variantId?: number;
  productId?: number;
  productName?: number;
  size?: number;
  barcode?: number;
  sku?: number;
  unit?: number;
  category?: number;
  brand?: number;
  subCategory?: number;
  systemCostPrice?: number;
  defaultMrp?: number;
  storeColumns: WideStoreColumn[];
}

type StockField =
  | 'productId'
  | 'productName'
  | 'variantId'
  | 'barcode'
  | 'categoryId'
  | 'brandId'
  | 'productType'
  | 'currentCostPrice'
  | 'isActive'
  | 'key'
  | 'sourceId'
  | 'sourceType'
  | 'sourceName'
  | 'stockOpening'
  | 'stockOpeningCost'
  | 'invoicedStock'
  | 'netStockMovement'
  | 'netStockValue'
  | 'stockClosing'
  | 'stockClosingCost'
  | 'avgCostPrice'
  | 'itr'
  | 'dsi'
  | 'avgStockLevel';

const STOCK_HEADER_ALIASES: Record<StockField, string[]> = {
  productId: ['productid', 'product_id', 'product id', 'skuid', 'sku_id', 'sku', 'item id', 'itemid'],
  productName: ['productname', 'product_name', 'product name', 'itemname', 'item name', 'sku name'],
  variantId: ['variantid', 'variant_id', 'variant id'],
  barcode: ['barcode', 'ean', 'upc', 'bar code'],
  categoryId: ['categoryid', 'category_id', 'category id', 'category'],
  brandId: ['brandid', 'brand_id', 'brand id', 'brand'],
  productType: ['producttype', 'product_type', 'product type'],
  currentCostPrice: ['currentcostprice', 'current_cost_price', 'current cost price', 'costprice', 'cost price'],
  isActive: ['isactive', 'is_active', 'is active', 'active'],
  key: ['key', 'rowkey', 'recordkey'],
  sourceId: [
    'inventorysourceid',
    'inventory_source_id',
    'inventory source id',
    'sourceid',
    'storeid',
    'store_id',
    'store id',
    'storecode',
    'store code',
    'locationid',
  ],
  sourceType: [
    'inventorysourcetype',
    'inventory_source_type',
    'inventory source type',
    'sourcetype',
    'locationtype',
  ],
  sourceName: [
    'inventorysourcename',
    'inventory_source_name',
    'inventory source name',
    'sourcename',
    'storename',
    'store_name',
    'store name',
    'locationname',
  ],
  stockOpening: ['stockopening', 'stock_opening', 'openingstock', 'opening stock', 'opening qty', 'opening'],
  stockOpeningCost: ['stockopeningcost', 'stock_opening_cost', 'openingcost', 'opening cost', 'opening value'],
  invoicedStock: ['invoicedstock', 'invoiced_stock', 'invoiced stock', 'invoiced qty'],
  netStockMovement: ['netstockmovement', 'net_stock_movement', 'net stock movement', 'stockmovement', 'movement'],
  netStockValue: ['netstockvalue', 'net_stock_value', 'net stock value', 'movementvalue'],
  stockClosing: ['stockclosing', 'stock_closing', 'closingstock', 'closing stock', 'closing qty', 'closing', 'currentstock', 'onhand', 'stockonhand'],
  stockClosingCost: ['stockclosingcost', 'stock_closing_cost', 'closingcost', 'closing cost', 'closing value'],
  avgCostPrice: ['avgcostprice', 'avg_cost_price', 'avg cost price', 'averagecostprice', 'average cost'],
  itr: ['itr', 'inventoryturnover', 'inventory turnover'],
  dsi: ['dsi', 'dayssalesofinventory', 'days sales of inventory'],
  avgStockLevel: ['avgstocklevel', 'avg_stock_level', 'avg stock level', 'averagestocklevel'],
};

function normHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normStoreName(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, ' ');
}

function cleanStr(val: unknown): string {
  let out = '';
  if (val == null) return '';
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('text' in obj && typeof obj.text === 'string') out = obj.text.trim();
    else if ('result' in obj && obj.result != null) out = String(obj.result).trim();
    else if ('richText' in obj && Array.isArray(obj.richText)) {
      out = (obj.richText as Array<{ text?: string }>)
        .map((r) => r.text || '')
        .join('')
        .trim();
    } else {
      out = String(val).trim();
    }
  } else {
    out = String(val).trim();
  }
  const eqMatch = out.match(/^="(.*)"$/);
  if (eqMatch) out = eqMatch[1].trim();
  return out;
}

function parseNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const s = cleanStr(val);
  if (!s || s === '-' || s === 'N/A' || s === 'null' || s === 'undefined') return 0;
  const cleaned = s.replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseActive(val: unknown): boolean {
  const s = cleanStr(val).toLowerCase();
  if (!s) return true;
  return !(s === '0' || s === 'false' || s === 'no' || s === 'n' || s === 'inactive');
}

function resolveColumnMap(headers: string[]): Partial<Record<StockField, number>> {
  const map: Partial<Record<StockField, number>> = {};
  const normalizedHeaders = headers.map((h) => normHeader(h));

  (Object.keys(STOCK_HEADER_ALIASES) as StockField[]).forEach((field) => {
    const aliases = STOCK_HEADER_ALIASES[field].map((a) => normHeader(a));
    for (let i = 0; i < normalizedHeaders.length; i++) {
      if (aliases.includes(normalizedHeaders[i])) {
        map[field] = i;
        break;
      }
    }
  });

  return map;
}

const WIDE_META_HEADER_FIELD: Record<string, keyof Omit<WideStockHeaderMap, 'storeColumns'>> = {
  variantid: 'variantId',
  productid: 'productId',
  itemid: 'productId',
  name: 'productName',
  productname: 'productName',
  itemname: 'productName',
  size: 'size',
  barcode: 'barcode',
  ean: 'barcode',
  upc: 'barcode',
  sku: 'sku',
  unit: 'unit',
  uom: 'unit',
  category: 'category',
  brand: 'brand',
  subcategory: 'subCategory',
  systemcostprice: 'systemCostPrice',
  costprice: 'systemCostPrice',
  currentcostprice: 'systemCostPrice',
  defaultmrp: 'defaultMrp',
  mrp: 'defaultMrp',
};

const WIDE_SKIP_HEADERS = new Set<string>([
  'variantid',
  'productid',
  'itemid',
  'name',
  'productname',
  'itemname',
  'size',
  'barcode',
  'ean',
  'upc',
  'sku',
  'hsnorsaccode',
  'hsn',
  'sac',
  'unit',
  'uom',
  'category',
  'brand',
  'subcategory',
  'incomehead',
  'systemcostprice',
  'costprice',
  'currentcostprice',
  'defaultmrp',
  'mrp',
  'totalinventory',
  'totalinventorycost',
  'systeminventorycost',
  'totalstock',
  'totalstockcost',
  'totalvalue',
  'totalqty',
  'totalquantity',
  'grandtotal',
]);

function isIgnoredValueColumn(rawHeader: string, allHeadersNormSet: Set<string>): boolean {
  const trimmed = rawHeader.trim();
  if (!trimmed) return true;
  // Explicit " Value" suffix (e.g. "ECR ROAD-83129 Value")
  if (/\s+value$/i.test(trimmed) || /\bvalue$/i.test(trimmed)) return true;
  const nh = normHeader(trimmed);
  if (nh.endsWith('value') && allHeadersNormSet.has(nh.slice(0, -5))) return true;
  if (nh.endsWith('cost') && allHeadersNormSet.has(nh.slice(0, -4))) return true;
  return false;
}

export function detectWideStockLevelHeaders(rawHeaders: string[]): WideStockHeaderMap | null {
  const cleanedHeaders = rawHeaders.map((h) => cleanStr(h).replace(/^\uFEFF/, ''));
  const normSet = new Set<string>(cleanedHeaders.map((h) => normHeader(h)).filter(Boolean));
  const map: WideStockHeaderMap = { storeColumns: [] };

  // Do not treat legacy row-based stock reports as wide matrix
  const hasRowSourceCol = cleanedHeaders.some((h) => {
    const nh = normHeader(h);
    return (
      nh === 'inventorysourceid' ||
      nh === 'inventorysourcename' ||
      nh === 'sourcename' ||
      nh === 'sourceid' ||
      nh === 'storename' ||
      nh === 'storeid'
    );
  });
  if (hasRowSourceCol) return null;

  for (let i = 0; i < cleanedHeaders.length; i++) {
    const raw = cleanedHeaders[i];
    if (!raw) continue;
    const nh = normHeader(raw);
    if (!nh) continue;

    const metaField = WIDE_META_HEADER_FIELD[nh];
    if (metaField) {
      if (map[metaField] === undefined) {
        map[metaField] = i;
      }
      continue;
    }

    if (WIDE_SKIP_HEADERS.has(nh)) {
      continue;
    }

    if (isIgnoredValueColumn(raw, normSet)) {
      continue;
    }

    // Store column header — parse optional trailing "-<storeId>" (e.g. "ECR ROAD-83129")
    const m = raw.match(/^(.*?)\s*-\s*(\d+)\s*$/);
    const parsedName = m ? m[1].trim() : raw;
    const parsedCode = m ? m[2].trim() : '';

    map.storeColumns.push({
      colIndex: i,
      colPos: map.storeColumns.length,
      rawHeader: raw,
      parsedName,
      parsedCode,
      isClosed: isClosedStoreName(raw),
    });
  }

  if ((map.productId === undefined && map.variantId === undefined) || map.storeColumns.length === 0) {
    return null;
  }

  return map;
}

function stripParenthetical(raw: string): string {
  return raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripTrailingCodeSuffix(raw: string): string {
  return raw.replace(/\s*-\s*\d+\s*$/, '').trim();
}

function normCompactAlphaNum(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function tokenizeStoreName(raw: string): string[] {
  const parts = raw
    .toLowerCase()
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Rejoin ordinal markers split by digit-letter separation (e.g. "2 nd" -> "2nd", "6 th" -> "6th")
  const normalizedParts: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (/^\d+$/.test(p) && i + 1 < parts.length && /^(st|nd|rd|th)$/.test(parts[i + 1])) {
      normalizedParts.push(`${p}${parts[i + 1]}`);
      i += 1;
    } else {
      normalizedParts.push(p);
    }
  }

  // Merge consecutive single-letter tokens (e.g. "a s rao" -> "as rao", "s r nagar" -> "sr nagar")
  const merged: string[] = [];
  let buf = '';
  for (const p of normalizedParts) {
    if (p.length === 1 && /^[a-z]$/.test(p)) {
      buf += p;
    } else {
      if (buf) {
        merged.push(buf);
        buf = '';
      }
      merged.push(p);
    }
  }
  if (buf) merged.push(buf);
  return merged;
}

const ADDRESS_NUM_PREFIXES = new Set([
  'rd',
  'road',
  'st',
  'street',
  'sec',
  'sector',
  'phase',
  'ph',
  'stage',
  'block',
  'blk',
  'cross',
  'main',
  'pillar',
  'lane',
  'ave',
  'avenue',
  'dlf',
  'nh',
  'ft',
]);

function extractBranchNumbers(tokens: string[]): string[] {
  // Small branch differentiators (1..15) like "Avadi 1" vs "Avadi 2" or "Tambaram" vs "Tambaram 2"
  // Exclude street/sector/phase/ordinal descriptors such as "RD 12", "2ND AVE", "SECTOR 12", "4TH BLOCK"
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!/^\d+$/.test(t)) continue;
    const n = Number(t);
    if (n < 1 || n > 15) continue;
    const prev = i > 0 ? tokens[i - 1] : '';
    if (ADDRESS_NUM_PREFIXES.has(prev)) continue;
    out.push(t);
  }
  return out;
}

function hasOpposingCardinalDirection(tokensA: string[], tokensB: string[]): boolean {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if ((setA.has('east') && setB.has('west')) || (setA.has('west') && setB.has('east'))) {
    return true;
  }
  if ((setA.has('north') && setB.has('south')) || (setA.has('south') && setB.has('north'))) {
    return true;
  }
  return false;
}

function hasCodeNameAffinity(
  colCompact: string,
  salesCompact: string,
  colCoreTokens: string[],
  salesCoreTokens: string[],
  sim: number,
): boolean {
  if (!colCompact || !salesCompact) return false;
  if (sim >= 0.55) return true;
  const colSet = new Set(colCoreTokens.filter((t) => t.length >= 3));
  for (const t of salesCoreTokens) {
    if (t.length >= 3 && colSet.has(t)) return true;
  }
  const colCoreJoined = colCoreTokens.join('');
  const salesCoreJoined = salesCoreTokens.join('');
  if (colCoreJoined.length >= 4 && salesCoreJoined.length >= 4) {
    for (let i = 0; i <= colCoreJoined.length - 4; i++) {
      const sub = colCoreJoined.slice(i, i + 4);
      if (salesCoreJoined.includes(sub)) return true;
    }
  }
  return false;
}

function levenshteinDist(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function strSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshteinDist(a, b) / maxLen;
}

const GENERIC_PLACE_WORDS = new Set([
  'nagar',
  'colony',
  'road',
  'rd',
  'main',
  'cross',
  'avenue',
  'ave',
  'block',
  'sector',
  'phase',
  'stage',
  'layout',
  'town',
  'park',
  'garden',
  'circle',
  'store',
  'new',
  'west',
  'east',
  'north',
  'south',
  'central',
  'warehouse',
  'ext',
  'extension',
  'pillar',
  'circle',
]);

export function matchWideColumnsToSalesStores(
  storeColumns: WideStoreColumn[],
  pioStores: Map<string, StoreMeta>,
): {
  matchedColumns: Array<{
    col: WideStoreColumn;
    pioStore: StoreMeta;
    matchType: 'code' | 'exact-name' | 'fuzzy-name';
  }>;
  mappings: MatchedStoreColumnMapping[];
  ignoredCount: number;
} {
  if (pioStores.size === 0 || storeColumns.length === 0) {
    return { matchedColumns: [], mappings: [], ignoredCount: storeColumns.length };
  }

  interface CandidateMatch {
    col: WideStoreColumn;
    pioStore: StoreMeta;
    score: number;
    matchType: 'code' | 'exact-name' | 'fuzzy-name';
  }

  const salesList = Array.from(pioStores.values()).filter((s) => !isClosedStoreName(s.storeName));
  const prepSales = salesList.map((st) => {
    const cleanName = stripTrailingCodeSuffix(st.storeName);
    const noParen = stripParenthetical(cleanName);
    const tokens = tokenizeStoreName(noParen);
    const coreTokens = tokens.filter((t) => !GENERIC_PLACE_WORDS.has(t) && !/^\d+$/.test(t));
    const nums = extractBranchNumbers(tokens);
    return {
      st,
      codeNorm:
        st.storeCode && st.storeCode.toUpperCase() !== 'NA'
          ? st.storeCode.trim().replace(/^0+/, '').toLowerCase()
          : '',
      compactFull: normCompactAlphaNum(cleanName),
      compactNoParen: normCompactAlphaNum(noParen),
      tokens,
      coreTokens,
      sortedTokensKey: [...tokens].sort().join(' '),
      numsKey: nums.join(','),
    };
  });

  const candidates: CandidateMatch[] = [];

  for (const col of storeColumns) {
    if (col.isClosed) continue;
    const colLower = col.parsedName.trim().toLowerCase();
    if (
      colLower === 'invalid' ||
      colLower === 'demo store' ||
      colLower === 'stock management' ||
      /\bwarehouse\b/i.test(col.parsedName)
    ) {
      continue;
    }

    const colCodeNorm = col.parsedCode ? col.parsedCode.replace(/^0+/, '').toLowerCase() : '';
    const colNoParen = stripParenthetical(col.parsedName);
    const colTokens = tokenizeStoreName(colNoParen);
    const colCoreTokens = colTokens.filter((t) => !GENERIC_PLACE_WORDS.has(t) && !/^\d+$/.test(t));
    const colNums = extractBranchNumbers(colTokens);
    const colNumsKey = colNums.join(',');
    const colCompactFull = normCompactAlphaNum(col.parsedName);
    const colCompactNoParen = normCompactAlphaNum(colNoParen);
    const colSortedTokensKey = [...colTokens].sort().join(' ');

    for (const s of prepSales) {
      const codeMatches = Boolean(colCodeNorm && s.codeNorm && colCodeNorm === s.codeNorm);
      const exactCompact =
        (colCompactFull && colCompactFull === s.compactFull) ||
        (colCompactNoParen && colCompactNoParen === s.compactNoParen);
      const exactTokenSet = Boolean(colSortedTokensKey && colSortedTokensKey === s.sortedTokensKey);
      const sim = Math.max(
        strSimilarity(colCompactNoParen, s.compactNoParen),
        strSimilarity(colCompactFull, s.compactFull),
      );
      const dedupCol = colCompactNoParen.replace(/(.)\1+/g, '$1');
      const dedupSales = s.compactNoParen.replace(/(.)\1+/g, '$1');
      const dedupSim = strSimilarity(dedupCol, dedupSales);
      const bestSim = Math.max(sim, dedupSim);

      if (
        codeMatches &&
        hasCodeNameAffinity(colCompactNoParen, s.compactNoParen, colCoreTokens, s.coreTokens, bestSim)
      ) {
        // Authoritative Store ID match
        const score = exactCompact ? 12000 : exactTokenSet ? 11500 : 10000 + bestSim * 500;
        candidates.push({ col, pioStore: s.st, score, matchType: 'code' });
        continue;
      }

      if (exactCompact) {
        candidates.push({ col, pioStore: s.st, score: 8500, matchType: 'exact-name' });
        continue;
      }

      if (exactTokenSet) {
        candidates.push({ col, pioStore: s.st, score: 8000, matchType: 'exact-name' });
        continue;
      }

      // Guard against branch-number mismatches (e.g. "Tambaram" vs "Tambaram 2", "Avadi 1" vs "Avadi 2")
      if (colNumsKey !== s.numsKey) continue;

      // Guard against opposing directions (e.g. "West Mogappair" vs "Mogappair East")
      if (hasOpposingCardinalDirection(colTokens, s.tokens)) continue;

      // Guard against short 2-letter code prefixes differing (e.g. "M R Nagar" vs "S R Nagar")
      const colFirst = colTokens[0] || '';
      const sFirst = s.tokens[0] || '';
      if (colFirst.length <= 2 && sFirst.length <= 2 && colFirst !== sFirst) continue;

      // High-similarity fuzzy match (handles minor spelling variants like MOGGAPAIR vs MOGAPPAIR, BOUDUPALL vs BODUPPAL)
      if (
        bestSim >= 0.81 &&
        colCompactNoParen.length >= 5 &&
        s.compactNoParen.length >= 5 &&
        colCompactNoParen[0] === s.compactNoParen[0]
      ) {
        candidates.push({
          col,
          pioStore: s.st,
          score: 3000 + bestSim * 1000,
          matchType: 'fuzzy-name',
        });
        continue;
      }

      // Token / core-token / compact prefix containment match
      // Handles "GOMTINAGAR" <-> "GOMTI NAGAR PATRAKARPURAM", "ASHOK NAGAR" <-> "ASHOK NAGAR PILLAR",
      // "KPHB COLONY" <-> "KUKATPALLY KPHB", "A S RAO NAGAR" <-> "SAINIKPURI AS RAO"
      const shorterCompact =
        colCompactNoParen.length <= s.compactNoParen.length ? colCompactNoParen : s.compactNoParen;
      const longerCompact =
        colCompactNoParen.length <= s.compactNoParen.length ? s.compactNoParen : colCompactNoParen;
      const shorterTokens = colTokens.length <= s.tokens.length ? colTokens : s.tokens;
      const longerTokensSet = new Set(colTokens.length <= s.tokens.length ? s.tokens : colTokens);

      const allShortTokensInLong =
        shorterTokens.length >= 2 &&
        shorterTokens.every((t) => longerTokensSet.has(t)) &&
        shorterTokens.some((t) => !GENERIC_PLACE_WORDS.has(t));

      const shorterCore = colCoreTokens.length <= s.coreTokens.length ? colCoreTokens : s.coreTokens;
      const longerCoreSet = new Set(
        colCoreTokens.length <= s.coreTokens.length ? s.coreTokens : colCoreTokens,
      );
      const allShortCoreInLong =
        shorterCore.length >= 1 &&
        shorterCore.every((t) => longerCoreSet.has(t)) &&
        (shorterCore.length >= 2 || shorterCore[0].length >= 4);

      const strongPrefixCompact =
        shorterCompact.length >= 7 &&
        longerCompact.startsWith(shorterCompact) &&
        !GENERIC_PLACE_WORDS.has(shorterCompact);

      if (allShortTokensInLong || allShortCoreInLong || strongPrefixCompact) {
        const overlapRatio = shorterCompact.length / Math.max(1, longerCompact.length);
        const tokenBonus = allShortTokensInLong ? 300 : strongPrefixCompact ? 200 : 0;
        candidates.push({
          col,
          pioStore: s.st,
          score: 1800 + tokenBonus + overlapRatio * 600,
          matchType: 'fuzzy-name',
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const usedCols = new Set<number>();
  const usedStores = new Set<string>();
  const matchedColumns: Array<{
    col: WideStoreColumn;
    pioStore: StoreMeta;
    matchType: 'code' | 'exact-name' | 'fuzzy-name';
  }> = [];

  for (const c of candidates) {
    if (usedCols.has(c.col.colPos) || usedStores.has(c.pioStore.storeKey)) continue;
    usedCols.add(c.col.colPos);
    usedStores.add(c.pioStore.storeKey);
    matchedColumns.push({ col: c.col, pioStore: c.pioStore, matchType: c.matchType });
  }

  matchedColumns.sort((a, b) => a.pioStore.storeName.localeCompare(b.pioStore.storeName));

  const mappings: MatchedStoreColumnMapping[] = matchedColumns.map((m) => ({
    stockColumn: m.col.rawHeader,
    salesStoreKey: m.pioStore.storeKey,
    salesStoreName: m.pioStore.storeName,
    salesStoreCode: m.pioStore.storeCode,
    region: m.pioStore.region,
    matchType: m.matchType,
  }));

  return {
    matchedColumns,
    mappings,
    ignoredCount: Math.max(0, storeColumns.length - matchedColumns.length),
  };
}

function isDecimalUnit(unit: string): boolean {
  const u = unit.trim().toLowerCase();
  return u === 'kg' || u === 'kgs' || u === 'g' || u === 'gm' || u === 'l' || u === 'ltr' || u === 'ml';
}

function roundQty(qty: number, unit: string): number {
  if (qty <= 0) return 0;
  if (isDecimalUnit(unit)) return Number(qty.toFixed(2));
  return Math.ceil(qty);
}

function formatQtyShort(qty: number, unit: string): string {
  const formatted = isDecimalUnit(unit)
    ? Number(qty.toFixed(2)).toString()
    : Number.isInteger(qty)
      ? qty.toString()
      : Number(qty.toFixed(2)).toString();
  return unit ? `${formatted} ${unit}` : formatted;
}

function sanitizeIsoDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

interface DonorPoolEntry {
  storeKey: string;
  sourceId: string;
  sourceName: string;
  sourceType: string;
  region: string;
  closingStock: number;
  dailyDemand: number;
  targetCoverQty: number;
  availableSurplus: number;
  remainingSurplus: number;
  unitCost: number;
  isWarehouse: boolean;
}

interface EvaluatedStockCache {
  cacheKey: string;
  hasPioData: boolean;
  pioDateRange: { min: string; max: string; days: number } | null;
  matchedStoreCount: number;
  matchedProductCount: number;
  allRows: StockCoverRow[];
  allTransfers: InternalTransferSuggestion[];
  allDeadStock: DeadStockProduct[];
  categories: string[];
  subCategoriesAll: string[];
  subCategoriesByCategory: Map<string, string[]>;
  snapshotOverrides?: Partial<StockSnapshotMeta>;
  mapProximity: {
    hasLocations: boolean;
    matchedStores: number;
    maxDistanceKm: number;
    nearbyTransfersCount: number;
    filteredOutFarCount: number;
  };
}

const STATUS_SORT_ORDER: Record<StockAlertStatus, number> = {
  IMMEDIATE_TRANSFER: 0,
  NEEDS_ATTENTION: 1,
  OVERSTOCK_DONOR: 2,
  NO_SALES_STOCK: 3,
  HEALTHY: 4,
};

function makeReviewKey(storeKey: string, productId: string): string {
  return `${storeKey}\x1f${productId}`;
}

const VALID_REVIEW_STATUSES = new Set<StockAlertStatus>([
  'IMMEDIATE_TRANSFER',
  'NEEDS_ATTENTION',
  'HEALTHY',
  'OVERSTOCK_DONOR',
  'NO_SALES_STOCK',
]);

class StockStore {
  private records = new Map<string, StockRecord>();
  private wideSnapshot: WideStockSnapshot | null = null;
  private meta: StockSnapshotMeta | null = null;
  private stockVersion = 0;
  private evaluatedCache: EvaluatedStockCache | null = null;
  private queryCache = new Map<string, StockTransferResponse>();
  private reviewedItems = new Map<string, ReviewedStockItem>();
  private readonly reviewFilePath = path.resolve(process.cwd(), 'runtime', 'reviewed-stock.json');

  constructor() {
    this.loadReviewsFromDisk();
  }

  private loadReviewsFromDisk() {
    try {
      if (!fs.existsSync(this.reviewFilePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.reviewFilePath, 'utf8'));
      if (!Array.isArray(raw)) return;
      for (const entry of raw) {
        if (!entry || typeof entry !== 'object') continue;
        const reviewKey = typeof entry.reviewKey === 'string' ? entry.reviewKey.trim() : '';
        const remark = typeof entry.remark === 'string' ? entry.remark.trim() : '';
        if (!reviewKey || !remark) continue;
        const origStatus: StockAlertStatus = VALID_REVIEW_STATUSES.has(entry.originalStatus)
          ? entry.originalStatus
          : 'IMMEDIATE_TRANSFER';
        this.reviewedItems.set(reviewKey, {
          reviewKey,
          rowKey: typeof entry.rowKey === 'string' ? entry.rowKey : reviewKey,
          storeKey: typeof entry.storeKey === 'string' ? entry.storeKey : '',
          storeId: typeof entry.storeId === 'string' ? entry.storeId : '',
          storeName: typeof entry.storeName === 'string' ? entry.storeName : '',
          sourceType: typeof entry.sourceType === 'string' ? entry.sourceType : 'STORE',
          region: typeof entry.region === 'string' ? entry.region : '',
          productId: typeof entry.productId === 'string' ? entry.productId : '',
          productName: typeof entry.productName === 'string' ? entry.productName : '',
          category: typeof entry.category === 'string' ? entry.category : 'Uncategorized',
          subCategory: typeof entry.subCategory === 'string' ? entry.subCategory : 'Uncategorized',
          unit: typeof entry.unit === 'string' ? entry.unit : 'Unit',
          barcode: typeof entry.barcode === 'string' ? entry.barcode : '',
          originalStatus: origStatus,
          stockOpening: Number(entry.stockOpening) || 0,
          stockClosing: Number(entry.stockClosing) || 0,
          currentCoverDays:
            entry.currentCoverDays === null || entry.currentCoverDays === undefined
              ? null
              : Number(entry.currentCoverDays),
          targetCoverQty: Number(entry.targetCoverQty) || 0,
          shortageQty: Number(entry.shortageQty) || 0,
          surplusQty: Number(entry.surplusQty) || 0,
          shortageCost: Number(entry.shortageCost) || 0,
          actionLabel: typeof entry.actionLabel === 'string' ? entry.actionLabel : '',
          remark,
          reviewedAt: typeof entry.reviewedAt === 'string' ? entry.reviewedAt : new Date().toISOString(),
          updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
          inCurrentSnapshot: false,
        });
      }
    } catch {
      // ignore unreadable persisted reviews file
    }
  }

  private saveReviewsToDisk() {
    try {
      fs.mkdirSync(path.dirname(this.reviewFilePath), { recursive: true });
      const payload = Array.from(this.reviewedItems.values()).map(({ inCurrentSnapshot: _ignore, ...rest }) => rest);
      fs.writeFileSync(this.reviewFilePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    } catch {
      // keep in-memory state if disk write fails
    }
  }

  markReviewed(params: {
    reviewKey?: string;
    storeKey?: string;
    productId?: string;
    remark: string;
    fallback?: Partial<ReviewedStockItem>;
  }): { ok: true; item: ReviewedStockItem } | { ok: false; status: number; error: string } {
    const trimmedRemark = typeof params.remark === 'string' ? params.remark.trim() : '';
    if (!trimmedRemark) {
      return {
        ok: false,
        status: 400,
        error: 'A remark is mandatory before marking stock as Review Done.',
      };
    }
    if (trimmedRemark.length > 1000) {
      return {
        ok: false,
        status: 400,
        error: 'Remark is too long (maximum 1,000 characters).',
      };
    }

    const storeKey = (params.storeKey || params.fallback?.storeKey || '').trim();
    const productId = (params.productId || params.fallback?.productId || '').trim();
    const reviewKey = (params.reviewKey || '').trim() || (storeKey && productId ? makeReviewKey(storeKey, productId) : '');
    if (!reviewKey) {
      return { ok: false, status: 400, error: 'Missing store/product identifier for review.' };
    }

    // Prefer live evaluated row data if available in cache
    const liveRow = this.evaluatedCache?.allRows.find(
      (r) => makeReviewKey(r.storeKey, r.productId) === reviewKey,
    );
    const existing = this.reviewedItems.get(reviewKey);
    const now = new Date().toISOString();
    const fb = params.fallback || {};

    const origStatus: StockAlertStatus =
      existing?.originalStatus ||
      (liveRow && VALID_REVIEW_STATUSES.has(liveRow.status) ? liveRow.status : undefined) ||
      (fb.originalStatus && VALID_REVIEW_STATUSES.has(fb.originalStatus) ? fb.originalStatus : 'IMMEDIATE_TRANSFER');

    const item: ReviewedStockItem = {
      reviewKey,
      rowKey: liveRow?.rowKey || fb.rowKey || existing?.rowKey || reviewKey,
      storeKey: liveRow?.storeKey || storeKey || existing?.storeKey || '',
      storeId: liveRow?.storeId || fb.storeId || existing?.storeId || '',
      storeName: liveRow?.storeName || fb.storeName || existing?.storeName || '',
      sourceType: liveRow?.sourceType || fb.sourceType || existing?.sourceType || 'STORE',
      region: liveRow?.region || fb.region || existing?.region || '',
      productId: liveRow?.productId || productId || existing?.productId || '',
      productName: liveRow?.productName || fb.productName || existing?.productName || '',
      category: liveRow?.category || fb.category || existing?.category || 'Uncategorized',
      subCategory: liveRow?.subCategory || fb.subCategory || existing?.subCategory || 'Uncategorized',
      unit: liveRow?.unit || fb.unit || existing?.unit || 'Unit',
      barcode: liveRow?.barcode || fb.barcode || existing?.barcode || '',
      originalStatus: origStatus,
      stockOpening: liveRow?.stockOpening ?? fb.stockOpening ?? existing?.stockOpening ?? 0,
      stockClosing: liveRow?.stockClosing ?? fb.stockClosing ?? existing?.stockClosing ?? 0,
      currentCoverDays: liveRow ? liveRow.currentCoverDays : (fb.currentCoverDays ?? existing?.currentCoverDays ?? null),
      targetCoverQty: liveRow?.targetCoverQty ?? fb.targetCoverQty ?? existing?.targetCoverQty ?? 0,
      shortageQty: liveRow?.shortageQty ?? fb.shortageQty ?? existing?.shortageQty ?? 0,
      surplusQty: liveRow?.surplusQty ?? fb.surplusQty ?? existing?.surplusQty ?? 0,
      shortageCost: liveRow?.shortageCost ?? fb.shortageCost ?? existing?.shortageCost ?? 0,
      actionLabel: liveRow?.actionLabel || fb.actionLabel || existing?.actionLabel || '',
      remark: trimmedRemark,
      reviewedAt: existing?.reviewedAt || now,
      updatedAt: now,
      inCurrentSnapshot: Boolean(liveRow),
    };

    this.reviewedItems.set(reviewKey, item);
    this.saveReviewsToDisk();
    this.queryCache.clear();
    return { ok: true, item };
  }

  updateReviewRemark(
    reviewKey: string,
    remark: string,
  ): { ok: true; item: ReviewedStockItem } | { ok: false; status: number; error: string } {
    const key = typeof reviewKey === 'string' ? reviewKey.trim() : '';
    const existing = this.reviewedItems.get(key);
    if (!existing) {
      return { ok: false, status: 404, error: 'Reviewed stock entry not found.' };
    }
    const trimmedRemark = typeof remark === 'string' ? remark.trim() : '';
    if (!trimmedRemark) {
      return {
        ok: false,
        status: 400,
        error: 'A remark is mandatory and cannot be blank.',
      };
    }
    if (trimmedRemark.length > 1000) {
      return {
        ok: false,
        status: 400,
        error: 'Remark is too long (maximum 1,000 characters).',
      };
    }
    const updated: ReviewedStockItem = {
      ...existing,
      remark: trimmedRemark,
      updatedAt: new Date().toISOString(),
    };
    this.reviewedItems.set(key, updated);
    this.saveReviewsToDisk();
    this.queryCache.clear();
    return { ok: true, item: updated };
  }

  unmarkReviewed(reviewKey: string): boolean {
    const key = typeof reviewKey === 'string' ? reviewKey.trim() : '';
    const deleted = this.reviewedItems.delete(key);
    if (deleted) {
      this.saveReviewsToDisk();
      this.queryCache.clear();
    }
    return deleted;
  }

  clearAllReviews(): number {
    const count = this.reviewedItems.size;
    if (count > 0) {
      this.reviewedItems.clear();
      this.saveReviewsToDisk();
      this.queryCache.clear();
    }
    return count;
  }

  hasSnapshot(): boolean {
    return this.meta !== null && (this.records.size > 0 || this.wideSnapshot !== null);
  }

  getSnapshotMeta(): StockSnapshotMeta | null {
    return this.meta ? { ...this.meta } : null;
  }

  public notifyMapLocationsChanged() {
    this.invalidateCaches();
  }

  private invalidateCaches() {
    this.stockVersion += 1;
    this.evaluatedCache = null;
    this.queryCache.clear();
  }

  updateReportDate(reportDate: string): StockSnapshotMeta | null {
    if (!this.meta) return null;
    this.meta.reportDate = sanitizeIsoDate(reportDate);
    this.invalidateCaches();
    persistenceDb.updateStockReportDate(this.meta);
    return { ...this.meta };
  }

  reset() {
    this.records.clear();
    this.wideSnapshot = null;
    this.meta = null;
    this.invalidateCaches();
    persistenceDb.clearStockSnapshot();
  }

  hydrateFromDatabase(): { hasStock: boolean; fileName?: string; format?: string } {
    const saved = persistenceDb.loadStockSnapshot();
    if (!saved) return { hasStock: false };
    this.records.clear();
    this.wideSnapshot = null;
    if (saved.format === 'wide') {
      this.wideSnapshot = saved.wide;
    } else {
      this.records = saved.records;
    }
    this.meta = saved.meta;
    this.invalidateCaches();
    return { hasStock: true, fileName: saved.meta.fileName, format: saved.format };
  }

  setWideSnapshot(
    wide: WideStockSnapshot,
    info: {
      reportDate: string;
      fileName: string;
      fileSizeBytes: number;
      isSample?: boolean;
    },
  ): StockSnapshotMeta {
    this.records.clear();
    this.wideSnapshot = wide;

    const pio = analyticsStore.getStoreProductDemandIndex();
    const matchRes = pio.hasData
      ? matchWideColumnsToSalesStores(wide.storeColumns, pio.stores)
      : { matchedColumns: [], mappings: [], ignoredCount: wide.storeColumns.length };

    const productIds = new Set<string>();
    let totalClosingCost = 0;
    let negativeStockRows = 0;
    let zeroStockRows = 0;
    const matchedProducts = new Set<string>();

    for (const prod of wide.products) {
      const canonPid = isMergedPistaProductName(prod.productName)
        ? MERGED_PISTA_CANONICAL_KEY
        : prod.productId;
      productIds.add(canonPid);
      if (pio.hasData && pio.products.has(prod.productId)) {
        matchedProducts.add(canonPid);
      }
      for (const mc of matchRes.matchedColumns) {
        const qty = prod.quantities[mc.col.colPos] ?? 0;
        if (qty < 0) negativeStockRows += 1;
        else if (qty === 0) zeroStockRows += 1;
        else if (prod.systemCostPrice > 0) {
          totalClosingCost += qty * prod.systemCostPrice;
        }
      }
    }

    this.meta = {
      snapshotId: crypto.randomUUID(),
      reportDate: sanitizeIsoDate(info.reportDate),
      fileName: info.fileName,
      fileSizeBytes: info.fileSizeBytes,
      uploadedAt: new Date().toISOString(),
      format: 'stock-level',
      rowCount: wide.products.length * matchRes.matchedColumns.length,
      storeCount: matchRes.matchedColumns.length,
      warehouseCount: 0,
      productCount: productIds.size,
      matchedStoreCount: matchRes.matchedColumns.length,
      matchedProductCount: matchedProducts.size,
      totalFileStoreColumns: wide.storeColumns.length,
      ignoredStoreColumns: matchRes.ignoredCount,
      matchedStoreMappings: matchRes.mappings,
      totalOpeningCost: Number(totalClosingCost.toFixed(2)),
      totalClosingCost: Number(totalClosingCost.toFixed(2)),
      negativeStockRows,
      zeroStockRows,
      isSample: info.isSample,
    };

    this.invalidateCaches();
    persistenceDb.saveWideStockSnapshot(wide, this.meta);
    return { ...this.meta };
  }

  setSnapshot(
    records: Map<string, StockRecord>,
    info: {
      reportDate: string;
      fileName: string;
      fileSizeBytes: number;
      isSample?: boolean;
    },
  ): StockSnapshotMeta {
    this.wideSnapshot = null;
    // Exclude any stores with "(closed)" in their name
    const activeRecords = new Map<string, StockRecord>();
    for (const [k, rec] of records.entries()) {
      if (isClosedStoreName(rec.sourceName)) continue;
      activeRecords.set(k, rec);
    }
    this.records = activeRecords;

    const storeIds = new Set<string>();
    const warehouseIds = new Set<string>();
    const productIds = new Set<string>();
    let totalOpeningCost = 0;
    let totalClosingCost = 0;
    let negativeStockRows = 0;
    let zeroStockRows = 0;

    for (const rec of activeRecords.values()) {
      productIds.add(isMergedPistaProductName(rec.productName) ? MERGED_PISTA_CANONICAL_KEY : rec.productId);
      const isWh = rec.sourceType.toUpperCase() !== 'STORE';
      if (isWh) warehouseIds.add(rec.sourceId);
      else storeIds.add(rec.sourceId);
      totalOpeningCost += rec.stockOpeningCost;
      totalClosingCost += rec.stockClosingCost;
      if (rec.stockClosing < 0) negativeStockRows += 1;
      else if (rec.stockClosing === 0) zeroStockRows += 1;
    }

    // Compute live PIO matches for metadata badge
    const pio = analyticsStore.getStoreProductDemandIndex();
    const matchedStores = new Set<string>();
    const matchedProducts = new Set<string>();
    if (pio.hasData) {
      const byCode = new Map<string, string>();
      const byName = new Map<string, string>();
      for (const st of pio.stores.values()) {
        if (st.storeCode) byCode.set(st.storeCode.trim().toLowerCase(), st.storeKey);
        byName.set(normStoreName(st.storeName), st.storeKey);
      }
      for (const rec of activeRecords.values()) {
        const sk =
          byCode.get(rec.sourceId.trim().toLowerCase()) ||
          byName.get(normStoreName(rec.sourceName));
        if (sk) matchedStores.add(sk);
        if (pio.products.has(rec.productId)) {
          matchedProducts.add(
            isMergedPistaProductName(rec.productName) ? MERGED_PISTA_CANONICAL_KEY : rec.productId,
          );
        }
      }
    }

    this.meta = {
      snapshotId: crypto.randomUUID(),
      reportDate: sanitizeIsoDate(info.reportDate),
      fileName: info.fileName,
      fileSizeBytes: info.fileSizeBytes,
      uploadedAt: new Date().toISOString(),
      format: 'opening-closing',
      rowCount: activeRecords.size,
      storeCount: storeIds.size,
      warehouseCount: warehouseIds.size,
      productCount: productIds.size,
      matchedStoreCount: matchedStores.size,
      matchedProductCount: matchedProducts.size,
      totalOpeningCost: Number(totalOpeningCost.toFixed(2)),
      totalClosingCost: Number(totalClosingCost.toFixed(2)),
      negativeStockRows,
      zeroStockRows,
      isSample: info.isSample,
    };

    this.invalidateCaches();
    persistenceDb.saveRecordStockSnapshot(activeRecords, this.meta);
    return { ...this.meta };
  }

  private getOrBuildEvaluatedCache(
    coverDays: number,
    urgentDays: number,
    startDate?: string,
    endDate?: string,
    maxDistanceKm = 50,
  ): EvaluatedStockCache {
    let sDate = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) ? startDate.trim() : '';
    let eDate = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate.trim()) ? endDate.trim() : '';
    if (sDate && eDate && sDate > eDate) {
      const tmp = sDate;
      sDate = eDate;
      eDate = tmp;
    }
    const pioVersion = analyticsStore.getDataVersion();
    const mapVersion = mapStore.getVersion();
    const cacheKey = `${this.stockVersion}|${pioVersion}|${mapVersion}|${coverDays}|${urgentDays}|${sDate}|${eDate}|${maxDistanceKm}`;
    if (this.evaluatedCache && this.evaluatedCache.cacheKey === cacheKey) {
      return this.evaluatedCache;
    }

    const pio = analyticsStore.getStoreProductDemandIndex({
      startDate: sDate || undefined,
      endDate: eDate || undefined,
    });

    // Build PIO store lookup maps (exact storeCode first, normalized storeName fallback)
    const pioStoreByCode = new Map<string, { storeKey: string; storeName: string; storeCode: string; region: string }>();
    const pioStoreByName = new Map<string, { storeKey: string; storeName: string; storeCode: string; region: string }>();
    for (const st of pio.stores.values()) {
      const info = {
        storeKey: st.storeKey,
        storeName: st.storeName,
        storeCode: st.storeCode,
        region: st.region,
      };
      if (st.storeCode) pioStoreByCode.set(st.storeCode.trim().toLowerCase(), info);
      pioStoreByName.set(normStoreName(st.storeName), info);
    }

    // Also infer region for warehouses whose name contains a known PIO region
    const knownRegions = Array.from(new Set(Array.from(pio.stores.values()).map((s) => s.region)));
    const inferRegionFromName = (name: string): string => {
      const upper = name.toUpperCase();
      for (const r of knownRegions) {
        if (r && upper.includes(r.toUpperCase())) return r;
      }
      return 'Unmapped';
    };

    const matchedStoreIds = new Set<string>();
    const matchedProductIds = new Set<string>();
    const seenStoreProductKeys = new Set<string>();

    const allRows: StockCoverRow[] = [];
    const donorPoolsByProduct = new Map<string, DonorPoolEntry[]>();

    // Track per-product opening & closing quantity across all stores to detect Dead Stock
    const deadStockAccMap = new Map<
      string,
      {
        productId: string;
        productName: string;
        category: string;
        subCategory: string;
        brand: string;
        unit: string;
        barcode: string;
        isActiveAny: boolean;
        storeIds: Set<string>;
        regions: Set<string>;
        storeOpeningQty: number;
        storeClosingQty: number;
        storeOpeningCost: number;
        storeClosingCost: number;
        storeHasPositiveQty: boolean;
        storeHasNegativeQty: boolean;
        warehouseClosingQty: number;
        anySourceCount: number;
        anyOpeningQty: number;
        anyClosingQty: number;
        anyOpeningCost: number;
        anyClosingCost: number;
        anyHasPositiveQty: boolean;
        anyHasNegativeQty: boolean;
        costPriceSum: number;
        costPriceCount: number;
      }
    >();

    const pushDonor = (productId: string, entry: DonorPoolEntry) => {
      if (entry.availableSurplus <= 0) return;
      let list = donorPoolsByProduct.get(productId);
      if (!list) {
        list = [];
        donorPoolsByProduct.set(productId, list);
      }
      list.push(entry);
    };

    // Identify all product IDs representing "Pista California" or "Pista Akbari" across PIO & Stock
    // so Stock Management treats them as a single unified product unit.
    const mergedPistaOrigIds = new Set<string>();
    let mergedPistaPioMeta:
      | {
          name: string;
          category: string;
          subCategory: string;
          brand: string;
          unit: string;
          barcode: string;
        }
      | undefined;

    for (const p of pio.products.values()) {
      if (isMergedPistaProductName(p.name)) {
        mergedPistaOrigIds.add(p.productId);
        // Prefer Pista California metadata if present, else Pista Akbari
        if (
          !mergedPistaPioMeta ||
          p.name.trim().toLowerCase().replace(/\s+/g, ' ') === 'pista california'
        ) {
          mergedPistaPioMeta = {
            name: MERGED_PISTA_DISPLAY_NAME,
            category: p.category,
            subCategory: p.subCategory,
            brand: p.brand,
            unit: p.unit,
            barcode: p.barcode,
          };
        }
      }
    }
    // Build source records list:
    // If Wide Stock Level snapshot is loaded, filter strictly to stores present in the sales report
    // and ignore all other store columns, warehouses, and Value columns.
    const isWideStockLevel = this.wideSnapshot !== null;
    let sourceRecords: Iterable<StockRecord>;
    let snapshotOverrides: Partial<StockSnapshotMeta> | undefined;

    if (this.wideSnapshot) {
      const matchRes = pio.hasData
        ? matchWideColumnsToSalesStores(this.wideSnapshot.storeColumns, pio.stores)
        : { matchedColumns: [], mappings: [], ignoredCount: this.wideSnapshot.storeColumns.length };

      const wideRecs: StockRecord[] = [];
      const wideProductIds = new Set<string>();
      let totalClosingCostWide = 0;
      let negRowsWide = 0;
      let zeroRowsWide = 0;

      for (const prod of this.wideSnapshot.products) {
        wideProductIds.add(
          isMergedPistaProductName(prod.productName)
            ? MERGED_PISTA_CANONICAL_KEY
            : prod.productId,
        );
        for (const mc of matchRes.matchedColumns) {
          const qty = prod.quantities[mc.col.colPos] ?? 0;
          if (qty < 0) negRowsWide += 1;
          else if (qty === 0) zeroRowsWide += 1;
          const costAmt =
            qty > 0 && prod.systemCostPrice > 0 ? Number((qty * prod.systemCostPrice).toFixed(2)) : 0;
          totalClosingCostWide += costAmt;
          const sourceId = mc.pioStore.storeCode || mc.col.parsedCode || mc.pioStore.storeName;

          wideRecs.push({
            rowKey: `${mc.pioStore.storeKey}\x1f${prod.productId}`,
            productId: prod.productId,
            productName: prod.productName,
            variantId: prod.variantId,
            barcode: prod.barcode,
            categoryId: prod.category,
            brandId: prod.brand,
            productType: prod.unit || 'OTHER',
            categoryName: prod.category,
            subCategoryName: prod.subCategory,
            brandName: prod.brand,
            unitName: prod.unit,
            matchedPioStoreKey: mc.pioStore.storeKey,
            currentCostPrice: prod.systemCostPrice,
            isActive: true,
            key: `WL_${sourceId}_${prod.productId}`,
            sourceId,
            sourceType: 'STORE',
            sourceName: mc.pioStore.storeName,
            stockOpening: qty,
            stockOpeningCost: costAmt,
            invoicedStock: 0,
            netStockMovement: 0,
            netStockValue: 0,
            stockClosing: qty,
            stockClosingCost: costAmt,
            avgCostPrice: prod.systemCostPrice,
            itr: 0,
            dsi: 0,
            avgStockLevel: Math.max(0, qty),
          });
        }
      }

      sourceRecords = wideRecs;
      snapshotOverrides = {
        format: 'stock-level',
        rowCount: wideRecs.length,
        storeCount: matchRes.matchedColumns.length,
        warehouseCount: 0,
        productCount: wideProductIds.size,
        totalOpeningCost: Number(totalClosingCostWide.toFixed(2)),
        totalClosingCost: Number(totalClosingCostWide.toFixed(2)),
        negativeStockRows: negRowsWide,
        zeroStockRows: zeroRowsWide,
        totalFileStoreColumns: this.wideSnapshot.storeColumns.length,
        ignoredStoreColumns: matchRes.ignoredCount,
        matchedStoreMappings: matchRes.mappings,
      };
    } else {
      sourceRecords = Array.from(this.records.values());
    }

    for (const rec of sourceRecords) {
      if (isClosedStoreName(rec.sourceName)) continue;
      const pioProd = pio.products.get(rec.productId);
      if (
        isMergedPistaProductName(rec.productName) ||
        (pioProd && isMergedPistaProductName(pioProd.name))
      ) {
        mergedPistaOrigIds.add(rec.productId);
      }
    }

    const mergedPistaDisplayId =
      mergedPistaOrigIds.size > 0
        ? Array.from(mergedPistaOrigIds)
            .sort((a, b) => a.localeCompare(b))
            .join(' + ')
        : 'PISTA-COMBINED';

    // Combine PIO demand for Pista California + Pista Akbari per store
    const mergedPistaDemandByStore = new Map<
      string,
      {
        storeKey: string;
        storeCode: string;
        storeName: string;
        region: string;
        observedDays: number;
        observedQty: number;
        observedRevenue: number;
        dailyAvgQty: number;
        adjustedDailyQty: number;
        momentumWeightedSum: number;
        momentumWeight: number;
        safetyWeightedSum: number;
        safetyWeight: number;
      }
    >();
    if (pio.hasData && mergedPistaOrigIds.size > 0) {
      for (const d of pio.demand.values()) {
        if (!mergedPistaOrigIds.has(d.productId)) continue;
        if (isClosedStoreName(d.storeName)) continue;
        let acc = mergedPistaDemandByStore.get(d.storeKey);
        if (!acc) {
          acc = {
            storeKey: d.storeKey,
            storeCode: d.storeCode,
            storeName: d.storeName,
            region: d.region,
            observedDays: d.observedDays,
            observedQty: 0,
            observedRevenue: 0,
            dailyAvgQty: 0,
            adjustedDailyQty: 0,
            momentumWeightedSum: 0,
            momentumWeight: 0,
            safetyWeightedSum: 0,
            safetyWeight: 0,
          };
          mergedPistaDemandByStore.set(d.storeKey, acc);
        }
        acc.observedDays = Math.max(acc.observedDays, d.observedDays);
        acc.observedQty += d.observedQty;
        acc.observedRevenue += d.observedRevenue;
        acc.dailyAvgQty += d.dailyAvgQty;
        acc.adjustedDailyQty += d.dailyAvgQty * d.trendFactor;
        const mWeight = d.observedRevenue > 0 ? d.observedRevenue : Math.max(0.001, d.observedQty);
        acc.momentumWeightedSum += d.momentumPct * mWeight;
        acc.momentumWeight += mWeight;
        const sWeight = Math.max(0.001, d.observedQty);
        acc.safetyWeightedSum += d.safetyBufferPct * sWeight;
        acc.safetyWeight += sWeight;
      }
    }

    // Build effective stock records: exclude (closed) stores and merge Pista California + Pista Akbari per store/warehouse
    const effectiveRecords: Array<StockRecord & { isMergedPista?: boolean }> = [];
    const mergedPistaStockBySource = new Map<
      string,
      {
        rec: StockRecord & { isMergedPista: true };
        barcodes: Set<string>;
        costWeightedSum: number;
        costWeight: number;
        posCostSum: number;
        posCostCount: number;
        currCostSum: number;
        currCostCount: number;
      }
    >();

    for (const rec of sourceRecords) {
      if (isClosedStoreName(rec.sourceName)) continue;

      if (!mergedPistaOrigIds.has(rec.productId)) {
        effectiveRecords.push(rec);
        continue;
      }

      const sourceBucketKey = rec.matchedPioStoreKey
        ? `PIO\x1f${rec.matchedPioStoreKey}`
        : `${rec.sourceType.toUpperCase()}\x1f${rec.sourceId || normStoreName(rec.sourceName)}`;
      let bucket = mergedPistaStockBySource.get(sourceBucketKey);
      if (!bucket) {
        const cloned: StockRecord & { isMergedPista: true } = {
          ...rec,
          rowKey: `${rec.sourceId || normStoreName(rec.sourceName)}\x1f${MERGED_PISTA_CANONICAL_KEY}`,
          productId: mergedPistaDisplayId,
          productName: MERGED_PISTA_DISPLAY_NAME,
          variantId: mergedPistaDisplayId,
          key: `MERGED_PISTA_${rec.sourceId || normStoreName(rec.sourceName)}`,
          isMergedPista: true,
        };
        const barcodes = new Set<string>();
        if (rec.barcode) barcodes.add(rec.barcode);
        const w = rec.stockClosing > 0 ? rec.stockClosing : 0;
        const unitC =
          rec.avgCostPrice > 0
            ? rec.avgCostPrice
            : rec.currentCostPrice > 0
              ? rec.currentCostPrice
              : 0;
        bucket = {
          rec: cloned,
          barcodes,
          costWeightedSum: w > 0 && unitC > 0 ? unitC * w : 0,
          costWeight: w > 0 && unitC > 0 ? w : 0,
          posCostSum: unitC > 0 ? unitC : 0,
          posCostCount: unitC > 0 ? 1 : 0,
          currCostSum: rec.currentCostPrice > 0 ? rec.currentCostPrice : 0,
          currCostCount: rec.currentCostPrice > 0 ? 1 : 0,
        };
        mergedPistaStockBySource.set(sourceBucketKey, bucket);
      } else {
        const target = bucket.rec;
        target.isActive = target.isActive || rec.isActive;
        target.stockOpening += rec.stockOpening;
        target.stockOpeningCost += rec.stockOpeningCost;
        target.invoicedStock += rec.invoicedStock;
        target.netStockMovement += rec.netStockMovement;
        target.netStockValue += rec.netStockValue;
        target.stockClosing += rec.stockClosing;
        target.stockClosingCost += rec.stockClosingCost;
        target.avgStockLevel += rec.avgStockLevel;
        if (rec.barcode) bucket.barcodes.add(rec.barcode);
        const w = rec.stockClosing > 0 ? rec.stockClosing : 0;
        const unitC =
          rec.avgCostPrice > 0
            ? rec.avgCostPrice
            : rec.currentCostPrice > 0
              ? rec.currentCostPrice
              : 0;
        if (w > 0 && unitC > 0) {
          bucket.costWeightedSum += unitC * w;
          bucket.costWeight += w;
        }
        if (unitC > 0) {
          bucket.posCostSum += unitC;
          bucket.posCostCount += 1;
        }
        if (rec.currentCostPrice > 0) {
          bucket.currCostSum += rec.currentCostPrice;
          bucket.currCostCount += 1;
        }
      }
    }

    for (const bucket of mergedPistaStockBySource.values()) {
      const r = bucket.rec;
      r.barcode = Array.from(bucket.barcodes).join(', ');
      r.avgCostPrice =
        r.stockClosing > 0 && r.stockClosingCost > 0
          ? r.stockClosingCost / r.stockClosing
          : bucket.costWeight > 0
            ? bucket.costWeightedSum / bucket.costWeight
            : bucket.posCostCount > 0
              ? bucket.posCostSum / bucket.posCostCount
              : 0;
      r.currentCostPrice =
        bucket.currCostCount > 0 ? bucket.currCostSum / bucket.currCostCount : r.avgCostPrice;
      r.itr =
        r.avgStockLevel > 0 && r.invoicedStock < 0
          ? Math.abs(r.invoicedStock) / r.avgStockLevel
          : 0;
      r.dsi = r.itr > 0 ? 1 / r.itr : 0;
      effectiveRecords.push(r);
    }

    // 1. Evaluate every record present in the Stock report
    for (const rec of effectiveRecords) {
      const isWarehouse = rec.sourceType.toUpperCase() !== 'STORE';
      let pioStore: { storeKey: string; storeName: string; storeCode: string; region: string } | undefined;
      if (!isWarehouse) {
        if (rec.matchedPioStoreKey) {
          const st = pio.stores.get(rec.matchedPioStoreKey);
          if (st) {
            pioStore = {
              storeKey: st.storeKey,
              storeName: st.storeName,
              storeCode: st.storeCode,
              region: st.region,
            };
          }
        }
        if (!pioStore) {
          pioStore =
            pioStoreByCode.get(rec.sourceId.trim().toLowerCase()) ||
            pioStoreByName.get(normStoreName(rec.sourceName));
        }
      }

      const storeKey = pioStore
        ? pioStore.storeKey
        : `STOCK||${rec.sourceId || normStoreName(rec.sourceName)}`;
      const storeName = pioStore ? pioStore.storeName : rec.sourceName || rec.sourceId;
      const storeId = rec.sourceId || pioStore?.storeCode || '';
      const region = pioStore ? pioStore.region : inferRegionFromName(storeName);

      if (pioStore) matchedStoreIds.add(pioStore.storeKey);

      const isMergedPista = Boolean(rec.isMergedPista);
      const pioProd = isMergedPista ? mergedPistaPioMeta : pio.products.get(rec.productId);
      if (pioProd) matchedProductIds.add(rec.productId);

      const demandKey = `${storeKey}\x1f${isMergedPista ? MERGED_PISTA_CANONICAL_KEY : rec.productId}`;
      seenStoreProductKeys.add(demandKey);

      let demand:
        | {
            observedDays: number;
            observedQty: number;
            observedRevenue: number;
            dailyAvgQty: number;
            trendFactor: number;
            momentumPct: number;
            trend: ForecastTrendLabel;
            safetyBufferPct: number;
            avgPricePerUnit: number;
          }
        | undefined;

      if (pioStore) {
        if (isMergedPista) {
          const mp = mergedPistaDemandByStore.get(storeKey);
          if (mp) {
            const momentumPct = mp.momentumWeight > 0 ? mp.momentumWeightedSum / mp.momentumWeight : 0;
            const trend: ForecastTrendLabel =
              momentumPct >= 8 ? 'Growing' : momentumPct <= -8 ? 'Softening' : 'Stable';
            const safetyBufferPct =
              mp.safetyWeight > 0 ? Math.round(mp.safetyWeightedSum / mp.safetyWeight) : 12;
            const trendFactor = mp.dailyAvgQty > 0 ? mp.adjustedDailyQty / mp.dailyAvgQty : 1;
            const avgPricePerUnit = mp.observedQty > 0 ? mp.observedRevenue / mp.observedQty : 0;
            demand = {
              observedDays: mp.observedDays,
              observedQty: mp.observedQty,
              observedRevenue: mp.observedRevenue,
              dailyAvgQty: mp.dailyAvgQty,
              trendFactor,
              momentumPct,
              trend,
              safetyBufferPct,
              avgPricePerUnit,
            };
          }
        } else {
          demand = pio.demand.get(demandKey);
        }
      }

      const unit =
        pioProd?.unit ||
        rec.unitName ||
        (rec.productType && rec.productType !== 'OTHER' ? rec.productType : 'PCS');
      const productName = isMergedPista
        ? MERGED_PISTA_DISPLAY_NAME
        : rec.productName || pioProd?.name || `Product ${rec.productId}`;
      const category =
        pioProd?.category ||
        rec.categoryName ||
        (rec.categoryId ? `Category ${rec.categoryId}` : 'Uncategorized');
      const subCategory = pioProd?.subCategory || rec.subCategoryName || 'Uncategorized';
      const brand =
        pioProd?.brand ||
        rec.brandName ||
        (rec.brandId ? `Brand ${rec.brandId}` : 'Unbranded');

      const unitCost =
        rec.avgCostPrice > 0
          ? rec.avgCostPrice
          : rec.currentCostPrice > 0
            ? rec.currentCostPrice
            : rec.stockClosing > 0 && rec.stockClosingCost > 0
              ? rec.stockClosingCost / rec.stockClosing
              : demand && demand.avgPricePerUnit > 0
                ? demand.avgPricePerUnit * 0.72
                : 0;

      // Accumulate Dead Stock stats (zero opening & closing quantity — not a single store has stock)
      let dsAcc = deadStockAccMap.get(rec.productId);
      if (!dsAcc) {
        dsAcc = {
          productId: rec.productId,
          productName,
          category,
          subCategory,
          brand,
          unit,
          barcode: rec.barcode || pioProd?.barcode || '',
          isActiveAny: rec.isActive,
          storeIds: new Set<string>(),
          regions: new Set<string>(),
          storeOpeningQty: 0,
          storeClosingQty: 0,
          storeOpeningCost: 0,
          storeClosingCost: 0,
          storeHasPositiveQty: false,
          storeHasNegativeQty: false,
          warehouseClosingQty: 0,
          anySourceCount: 0,
          anyOpeningQty: 0,
          anyClosingQty: 0,
          anyOpeningCost: 0,
          anyClosingCost: 0,
          anyHasPositiveQty: false,
          anyHasNegativeQty: false,
          costPriceSum: 0,
          costPriceCount: 0,
        };
        deadStockAccMap.set(rec.productId, dsAcc);
      }
      if (rec.isActive) dsAcc.isActiveAny = true;
      if (!dsAcc.barcode && rec.barcode) dsAcc.barcode = rec.barcode;
      const recUnitCost = rec.avgCostPrice > 0 ? rec.avgCostPrice : rec.currentCostPrice;
      if (recUnitCost > 0) {
        dsAcc.costPriceSum += recUnitCost;
        dsAcc.costPriceCount += 1;
      }

      const rowHasPositiveQty = rec.stockOpening > 0.0001 || rec.stockClosing > 0.0001;
      const rowHasNegativeQty = rec.stockOpening < -0.0001 || rec.stockClosing < -0.0001;

      dsAcc.anySourceCount += 1;
      dsAcc.anyOpeningQty += rec.stockOpening;
      dsAcc.anyClosingQty += rec.stockClosing;
      dsAcc.anyOpeningCost += rec.stockOpeningCost;
      dsAcc.anyClosingCost += rec.stockClosingCost;
      if (rowHasPositiveQty) dsAcc.anyHasPositiveQty = true;
      if (rowHasNegativeQty) dsAcc.anyHasNegativeQty = true;

      if (isWarehouse) {
        if (rec.stockClosing > 0) dsAcc.warehouseClosingQty += rec.stockClosing;
      } else {
        dsAcc.storeIds.add(storeKey);
        if (region) dsAcc.regions.add(region);
        dsAcc.storeOpeningQty += rec.stockOpening;
        dsAcc.storeClosingQty += rec.stockClosing;
        dsAcc.storeOpeningCost += rec.stockOpeningCost;
        dsAcc.storeClosingCost += rec.stockClosingCost;
        if (rowHasPositiveQty) dsAcc.storeHasPositiveQty = true;
        if (rowHasNegativeQty) dsAcc.storeHasNegativeQty = true;
      }

      const observedDays = demand?.observedDays ?? (pioStore ? pio.storeObservedDays.get(pioStore.storeKey) ?? 0 : 0);
      const observedQty = demand?.observedQty ?? 0;
      const observedRevenue = demand?.observedRevenue ?? 0;
      const dailyAvgQty = demand?.dailyAvgQty ?? 0;
      const trendFactor = demand?.trendFactor ?? 1;
      const momentumPct = demand?.momentumPct ?? 0;
      const trend: ForecastTrendLabel = demand?.trend ?? 'Stable';
      const safetyBufferPct = demand?.safetyBufferPct ?? 12;
      const adjustedDailyQty = dailyAvgQty * trendFactor;

      const effectiveClosing = Math.max(0, rec.stockClosing);
      const targetCoverQty =
        adjustedDailyQty > 0
          ? roundQty(adjustedDailyQty * coverDays * (1 + safetyBufferPct / 100), unit)
          : 0;
      const currentCoverDays =
        adjustedDailyQty > 0 ? Number((effectiveClosing / adjustedDailyQty).toFixed(1)) : null;

      let status: StockAlertStatus = 'HEALTHY';
      let shortageQty = 0;
      let surplusQty = 0;

      if (isWarehouse) {
        if (rec.stockClosing > 0) {
          status = 'OVERSTOCK_DONOR';
          surplusQty = Number(rec.stockClosing.toFixed(2));
        } else {
          status = 'HEALTHY';
        }
      } else if (adjustedDailyQty > 0) {
        shortageQty = Math.max(0, Number((targetCoverQty - effectiveClosing).toFixed(2)));
        if (rec.stockClosing <= 0 || (currentCoverDays !== null && currentCoverDays <= urgentDays)) {
          status = 'IMMEDIATE_TRANSFER';
        } else if (currentCoverDays !== null && currentCoverDays < coverDays * 0.6) {
          status = 'NEEDS_ATTENTION';
        } else if (currentCoverDays !== null && currentCoverDays > coverDays * 1.5 && effectiveClosing > targetCoverQty) {
          status = 'OVERSTOCK_DONOR';
          surplusQty = Number(Math.max(0, effectiveClosing - targetCoverQty).toFixed(2));
        } else {
          status = 'HEALTHY';
        }
      } else {
        if (rec.stockClosing > 0) {
          status = 'NO_SALES_STOCK';
          surplusQty = Number(rec.stockClosing.toFixed(2));
        } else {
          status = 'HEALTHY';
        }
      }

      const shortageCost = Number((shortageQty * unitCost).toFixed(2));

      if (surplusQty > 0 && (status === 'OVERSTOCK_DONOR' || status === 'NO_SALES_STOCK')) {
        pushDonor(rec.productId, {
          storeKey,
          sourceId: storeId,
          sourceName: storeName,
          sourceType: rec.sourceType || 'STORE',
          region,
          closingStock: effectiveClosing,
          dailyDemand: adjustedDailyQty,
          targetCoverQty,
          availableSurplus: surplusQty,
          remainingSurplus: surplusQty,
          unitCost,
          isWarehouse,
        });
      }

      allRows.push({
        rowKey: rec.rowKey,
        storeKey,
        storeId,
        storeName,
        sourceType: rec.sourceType || 'STORE',
        region,
        productId: rec.productId,
        productName,
        category,
        subCategory,
        brand,
        unit,
        barcode: rec.barcode,
        isActive: rec.isActive,
        stockOpening: Number(rec.stockOpening.toFixed(3)),
        stockOpeningCost: Number(rec.stockOpeningCost.toFixed(2)),
        invoicedStock: Number(rec.invoicedStock.toFixed(3)),
        netStockMovement: Number(rec.netStockMovement.toFixed(3)),
        netStockValue: Number(rec.netStockValue.toFixed(2)),
        stockClosing: Number(rec.stockClosing.toFixed(3)),
        stockClosingCost: Number(rec.stockClosingCost.toFixed(2)),
        avgCostPrice: Number(unitCost.toFixed(2)),
        itr: Number(rec.itr.toFixed(4)),
        dsi: Number(rec.dsi.toFixed(2)),
        avgStockLevel: Number(rec.avgStockLevel.toFixed(3)),
        observedDays,
        observedQty: Number(observedQty.toFixed(3)),
        observedRevenue: Number(observedRevenue.toFixed(2)),
        dailyAvgQty: Number(dailyAvgQty.toFixed(3)),
        adjustedDailyQty: Number(adjustedDailyQty.toFixed(3)),
        momentumPct: Number(momentumPct.toFixed(1)),
        trend,
        safetyBufferPct,
        targetCoverQty,
        currentCoverDays,
        shortageQty,
        surplusQty,
        shortageCost,
        status,
        bestDonorStoreName: null,
        bestDonorRegion: null,
        bestDonorAvailableQty: 0,
        suggestedTransferQty: 0,
        actionLabel:
          status === 'OVERSTOCK_DONOR'
            ? isWarehouse
              ? 'Central Stock Available'
              : 'Available Donor Surplus'
            : status === 'NO_SALES_STOCK'
              ? 'Idle Stock — Can Transfer Out'
              : 'Healthy Cover',
        reason:
          status === 'OVERSTOCK_DONOR'
            ? isWarehouse
              ? `${formatQtyShort(surplusQty, unit)} held at ${storeName} ready to dispatch to low-cover stores.`
              : `Holds ${currentCoverDays?.toFixed(1) ?? '—'} cover days vs ${coverDays}d target — ${formatQtyShort(surplusQty, unit)} safe surplus available to transfer.`
            : status === 'NO_SALES_STOCK'
              ? `${formatQtyShort(rec.stockClosing, unit)} on hand with zero PIO sales in the observed period; redeploy to active stores.`
              : currentCoverDays !== null
                ? `${isWideStockLevel ? 'Current stock' : 'Closing stock'} covers ${currentCoverDays.toFixed(1)} days against the ${coverDays}-day target.`
                : 'No active PIO demand recorded for this store-product pair.',
      });
    }

    // 2. Catch PIO-sold store×product pairs missing completely from the Stock Snapshot (treated as 0 closing stock)
    if (pio.hasData && matchedStoreIds.size > 0) {
      for (const [demandKey, d] of pio.demand.entries()) {
        if (!matchedStoreIds.has(d.storeKey)) continue;
        if (isClosedStoreName(d.storeName)) continue;
        if (mergedPistaOrigIds.has(d.productId)) continue; // handled as unified single unit below
        if (seenStoreProductKeys.has(demandKey)) continue;
        if (d.dailyAvgQty <= 0) continue;

        const pioProd = pio.products.get(d.productId);
        const unit = pioProd?.unit || 'PCS';
        const adjustedDailyQty = d.dailyAvgQty * d.trendFactor;
        const targetCoverQty = roundQty(adjustedDailyQty * coverDays * (1 + d.safetyBufferPct / 100), unit);
        const unitCost = d.avgPricePerUnit > 0 ? d.avgPricePerUnit * 0.72 : 0;
        const shortageCost = Number((targetCoverQty * unitCost).toFixed(2));

        allRows.push({
          rowKey: `MISSING\x1f${d.storeKey}\x1f${d.productId}`,
          storeKey: d.storeKey,
          storeId: d.storeCode,
          storeName: d.storeName,
          sourceType: 'STORE',
          region: d.region,
          productId: d.productId,
          productName: pioProd?.name || `Product ${d.productId}`,
          category: pioProd?.category || 'Uncategorized',
          subCategory: pioProd?.subCategory || 'Uncategorized',
          brand: pioProd?.brand || 'Unbranded',
          unit,
          barcode: pioProd?.barcode || '',
          isActive: true,
          stockOpening: 0,
          stockOpeningCost: 0,
          invoicedStock: 0,
          netStockMovement: 0,
          netStockValue: 0,
          stockClosing: 0,
          stockClosingCost: 0,
          avgCostPrice: Number(unitCost.toFixed(2)),
          itr: 0,
          dsi: 0,
          avgStockLevel: 0,
          observedDays: d.observedDays,
          observedQty: Number(d.observedQty.toFixed(3)),
          observedRevenue: Number(d.observedRevenue.toFixed(2)),
          dailyAvgQty: Number(d.dailyAvgQty.toFixed(3)),
          adjustedDailyQty: Number(adjustedDailyQty.toFixed(3)),
          momentumPct: Number(d.momentumPct.toFixed(1)),
          trend: d.trend,
          safetyBufferPct: d.safetyBufferPct,
          targetCoverQty,
          currentCoverDays: 0,
          shortageQty: targetCoverQty,
          surplusQty: 0,
          shortageCost,
          status: 'IMMEDIATE_TRANSFER',
          bestDonorStoreName: null,
          bestDonorRegion: null,
          bestDonorAvailableQty: 0,
          suggestedTransferQty: 0,
          actionLabel: 'Vendor PO Needed',
          reason: `Active PIO seller (${formatQtyShort(d.dailyAvgQty, unit)}/day over ${d.observedDays}d) is absent from the closing stock file (0 stock on hand).`,
        });
      }

      // Check unified Pista California + Pista Akbari demand missing completely from a matched store's stock file
      for (const mp of mergedPistaDemandByStore.values()) {
        if (!matchedStoreIds.has(mp.storeKey)) continue;
        const mergedKey = `${mp.storeKey}\x1f${MERGED_PISTA_CANONICAL_KEY}`;
        if (seenStoreProductKeys.has(mergedKey)) continue;
        if (mp.dailyAvgQty <= 0) continue;

        const unit = mergedPistaPioMeta?.unit || 'Kilogram';
        const momentumPct = mp.momentumWeight > 0 ? mp.momentumWeightedSum / mp.momentumWeight : 0;
        const trend: ForecastTrendLabel =
          momentumPct >= 8 ? 'Growing' : momentumPct <= -8 ? 'Softening' : 'Stable';
        const safetyBufferPct =
          mp.safetyWeight > 0 ? Math.round(mp.safetyWeightedSum / mp.safetyWeight) : 12;
        const adjustedDailyQty = mp.adjustedDailyQty;
        const targetCoverQty = roundQty(
          adjustedDailyQty * coverDays * (1 + safetyBufferPct / 100),
          unit,
        );
        const avgPrice = mp.observedQty > 0 ? mp.observedRevenue / mp.observedQty : 0;
        const unitCost = avgPrice > 0 ? avgPrice * 0.72 : 0;
        const shortageCost = Number((targetCoverQty * unitCost).toFixed(2));

        allRows.push({
          rowKey: `MISSING\x1f${mp.storeKey}\x1f${MERGED_PISTA_CANONICAL_KEY}`,
          storeKey: mp.storeKey,
          storeId: mp.storeCode,
          storeName: mp.storeName,
          sourceType: 'STORE',
          region: mp.region,
          productId: mergedPistaDisplayId,
          productName: MERGED_PISTA_DISPLAY_NAME,
          category: mergedPistaPioMeta?.category || 'Uncategorized',
          subCategory: mergedPistaPioMeta?.subCategory || 'Uncategorized',
          brand: mergedPistaPioMeta?.brand || 'Unbranded',
          unit,
          barcode: mergedPistaPioMeta?.barcode || '',
          isActive: true,
          stockOpening: 0,
          stockOpeningCost: 0,
          invoicedStock: 0,
          netStockMovement: 0,
          netStockValue: 0,
          stockClosing: 0,
          stockClosingCost: 0,
          avgCostPrice: Number(unitCost.toFixed(2)),
          itr: 0,
          dsi: 0,
          avgStockLevel: 0,
          observedDays: mp.observedDays,
          observedQty: Number(mp.observedQty.toFixed(3)),
          observedRevenue: Number(mp.observedRevenue.toFixed(2)),
          dailyAvgQty: Number(mp.dailyAvgQty.toFixed(3)),
          adjustedDailyQty: Number(adjustedDailyQty.toFixed(3)),
          momentumPct: Number(momentumPct.toFixed(1)),
          trend,
          safetyBufferPct,
          targetCoverQty,
          currentCoverDays: 0,
          shortageQty: targetCoverQty,
          surplusQty: 0,
          shortageCost,
          status: 'IMMEDIATE_TRANSFER',
          bestDonorStoreName: null,
          bestDonorRegion: null,
          bestDonorAvailableQty: 0,
          suggestedTransferQty: 0,
          actionLabel: 'Vendor PO Needed',
          reason: `Active PIO seller (${formatQtyShort(mp.dailyAvgQty, unit)}/day combined over ${mp.observedDays}d) is absent from the closing stock file (0 stock on hand).`,
        });
      }
    }

    // Update live matched counts on meta in case PIO files were uploaded after stock file
    if (this.meta) {
      this.meta.matchedStoreCount = matchedStoreIds.size;
      this.meta.matchedProductCount = matchedProductIds.size;
    }

    // 3. Greedy Internal Transfer Matcher (Network-wide so donor pools are never double-allocated)
    const needingRows = allRows
      .filter(
        (r) =>
          (r.status === 'IMMEDIATE_TRANSFER' || r.status === 'NEEDS_ATTENTION') &&
          r.shortageQty > 0,
      )
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'IMMEDIATE_TRANSFER' ? -1 : 1;
        }
        const covA = a.currentCoverDays ?? 9999;
        const covB = b.currentCoverDays ?? 9999;
        if (covA !== covB) return covA - covB;
        return b.shortageCost - a.shortageCost;
      });

    const hasMapLocations = mapStore.hasLocations();
    const matchedMapStoresCount = hasMapLocations ? mapStore.getMatchedSalesStoreCount() : 0;
    let filteredOutFarPairs = 0;
    let nearbyTransfersCount = 0;

    const allTransfers: InternalTransferSuggestion[] = [];
    let transferSeq = 1;

    for (const row of needingRows) {
      const pool = donorPoolsByProduct.get(row.productId);
      let remainingNeed = row.shortageQty;
      let totalAllocatedForRow = 0;
      const recipCoord = hasMapLocations
        ? mapStore.getCoordsForRef({
            storeKey: row.storeKey,
            storeCode: row.storeId,
            storeName: row.storeName,
          })
        : null;

      if (pool && pool.length > 0) {
        const candidatesWithDist: Array<{ donor: DonorPoolEntry; distanceKm: number | null }> = [];
        for (const d of pool) {
          if (d.remainingSurplus <= 0.01) continue;
          if (d.sourceName === row.storeName || d.sourceId === row.storeId) continue;

          let distanceKm: number | null = null;
          if (hasMapLocations && recipCoord) {
            distanceKm = mapStore.getDistanceBetweenStores(
              { storeKey: d.storeKey, storeCode: d.sourceId, storeName: d.sourceName },
              { storeKey: row.storeKey, storeCode: row.storeId, storeName: row.storeName },
            );
            // When lat/lng file is uploaded, restrict store-to-store transfers strictly to nearby stores within maxDistanceKm
            if (!d.isWarehouse) {
              if (distanceKm === null || distanceKm > maxDistanceKm) {
                filteredOutFarPairs += 1;
                continue;
              }
            }
          }
          candidatesWithDist.push({ donor: d, distanceKm });
        }

        candidatesWithDist.sort((a, b) => {
          // Prioritize central warehouses first
          if (a.donor.isWarehouse !== b.donor.isWarehouse) {
            return a.donor.isWarehouse ? -1 : 1;
          }
          // When coordinates are available, strictly prefer the closest store first
          if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
            return a.distanceKm - b.distanceKm;
          }
          if (a.distanceKm !== null && b.distanceKm === null) return -1;
          if (a.distanceKm === null && b.distanceKm !== null) return 1;

          const aSameReg = a.donor.region === row.region && row.region !== 'Unmapped' ? 1 : 0;
          const bSameReg = b.donor.region === row.region && row.region !== 'Unmapped' ? 1 : 0;
          if (aSameReg !== bSameReg) return bSameReg - aSameReg;
          return b.donor.remainingSurplus - a.donor.remainingSurplus;
        });

        let recipientRunningStock = Math.max(0, row.stockClosing);

        for (const { donor, distanceKm } of candidatesWithDist) {
          if (remainingNeed <= 0.01) break;
          const rawTake = Math.min(remainingNeed, donor.remainingSurplus);
          const takeQty = isDecimalUnit(row.unit)
            ? Number(rawTake.toFixed(2))
            : Math.floor(rawTake);
          if (takeQty <= 0) continue;

          const donorBeforeStock = donor.closingStock - (donor.availableSurplus - donor.remainingSurplus);
          const donorAfterStock = Math.max(0, donorBeforeStock - takeQty);
          const donorCoverBefore =
            donor.dailyDemand > 0 ? Number((donorBeforeStock / donor.dailyDemand).toFixed(1)) : null;
          const donorCoverAfter =
            donor.dailyDemand > 0 ? Number((donorAfterStock / donor.dailyDemand).toFixed(1)) : null;

          const recipBeforeDays =
            row.adjustedDailyQty > 0
              ? Number((recipientRunningStock / row.adjustedDailyQty).toFixed(1))
              : 0;
          recipientRunningStock += takeQty;
          const recipAfterDays =
            row.adjustedDailyQty > 0
              ? Number((recipientRunningStock / row.adjustedDailyQty).toFixed(1))
              : 0;

          donor.remainingSurplus = Number(Math.max(0, donor.remainingSurplus - takeQty).toFixed(2));
          remainingNeed = Number(Math.max(0, remainingNeed - takeQty).toFixed(2));
          totalAllocatedForRow = Number((totalAllocatedForRow + takeQty).toFixed(2));

          if (!row.bestDonorStoreName) {
            row.bestDonorStoreName = donor.sourceName;
            row.bestDonorRegion = donor.region;
            row.bestDonorAvailableQty = Number((donor.remainingSurplus + takeQty).toFixed(2));
          }

          const unitCost = row.avgCostPrice > 0 ? row.avgCostPrice : donor.unitCost;
          const sameRegion = donor.region === row.region && row.region !== 'Unmapped';
          const distLabel = distanceKm !== null ? ` (${distanceKm.toFixed(1)} km away)` : '';
          if (distanceKm !== null && distanceKm <= maxDistanceKm) {
            nearbyTransfersCount += 1;
          }

          allTransfers.push({
            transferId: `TRF-${String(transferSeq++).padStart(4, '0')}`,
            priority: row.status === 'IMMEDIATE_TRANSFER' ? 'Immediate' : 'Replenish',
            productId: row.productId,
            productName: row.productName,
            category: row.category,
            subCategory: row.subCategory,
            unit: row.unit,
            fromStoreId: donor.sourceId,
            fromStoreName: donor.sourceName,
            fromSourceType: donor.sourceType,
            fromRegion: donor.region,
            toStoreKey: row.storeKey,
            toStoreId: row.storeId,
            toStoreName: row.storeName,
            toRegion: row.region,
            sameRegion,
            donorClosingStock: Number(donorBeforeStock.toFixed(2)),
            donorCoverDaysBefore: donorCoverBefore,
            donorCoverDaysAfter: donorCoverAfter,
            recipientClosingStock: row.stockClosing,
            recipientCoverDaysBefore: recipBeforeDays,
            recipientCoverDaysAfter: recipAfterDays,
            recipientShortageQty: row.shortageQty,
            transferQty: takeQty,
            unitCost: Number(unitCost.toFixed(2)),
            transferValue: Number((takeQty * unitCost).toFixed(2)),
            distanceKm,
            reason: donor.isWarehouse
              ? `Dispatch ${formatQtyShort(takeQty, row.unit)} from ${donor.sourceName}${distLabel} to lift ${row.storeName} from ${recipBeforeDays}d to ${recipAfterDays}d cover.`
              : `Rebalance ${formatQtyShort(takeQty, row.unit)} from nearby ${donor.sourceName}${distLabel} (${donorCoverBefore !== null ? `${donorCoverBefore}d → ${donorCoverAfter}d cover` : 'idle stock'}) to lift ${row.storeName} from ${recipBeforeDays}d to ${recipAfterDays}d cover.`,
          });

          // Cap at 2 donor splits per store-SKU to keep transfer orders operational
          if (totalAllocatedForRow >= row.shortageQty * 0.98) break;
        }
      }

      row.suggestedTransferQty = totalAllocatedForRow;

      if (totalAllocatedForRow > 0) {
        const pctFilled = (totalAllocatedForRow / Math.max(0.01, row.shortageQty)) * 100;
        row.actionLabel =
          pctFilled >= 95
            ? `Transfer ${formatQtyShort(totalAllocatedForRow, row.unit)} from ${row.bestDonorStoreName}`
            : `Transfer ${formatQtyShort(totalAllocatedForRow, row.unit)} from ${row.bestDonorStoreName} + PO`;
      } else {
        row.actionLabel = 'Immediate Vendor PO Needed';
      }

      const stockNoun = isWideStockLevel ? 'current stock' : 'closing stock';
      const closingText =
        row.stockClosing < 0
          ? `negative ${stockNoun} (${formatQtyShort(row.stockClosing, row.unit)})`
          : row.stockClosing === 0
            ? `zero stock on hand (0 ${row.unit})`
            : `only ${formatQtyShort(row.stockClosing, row.unit)} (${row.currentCoverDays?.toFixed(1) ?? '0'}d cover)`;

      const reportDateLabel = this.meta?.reportDate || '';
      row.reason =
        row.status === 'IMMEDIATE_TRANSFER'
          ? `URGENT: ${row.storeName} has ${closingText} on ${reportDateLabel} while selling ${formatQtyShort(row.dailyAvgQty, row.unit)}/day over ${row.observedDays}d PIO. Needs ${formatQtyShort(row.shortageQty, row.unit)} to reach ${coverDays}d cover.`
          : `Low cover: ${row.storeName} has ${closingText} against ${coverDays}d target (${formatQtyShort(row.targetCoverQty, row.unit)} needed). Top up ${formatQtyShort(row.shortageQty, row.unit)} soon.`;
    }

    // Pre-sort allRows ONCE in urgency order so subsequent filter queries do zero re-sorting
    allRows.sort((a, b) => {
      if (STATUS_SORT_ORDER[a.status] !== STATUS_SORT_ORDER[b.status]) {
        return STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
      }
      if (a.status === 'IMMEDIATE_TRANSFER' || a.status === 'NEEDS_ATTENTION') {
        const covA = a.currentCoverDays ?? 9999;
        const covB = b.currentCoverDays ?? 9999;
        if (covA !== covB) return covA - covB;
        return b.shortageCost - a.shortageCost;
      }
      if (a.status === 'OVERSTOCK_DONOR') {
        return b.surplusQty * b.avgCostPrice - a.surplusQty * a.avgCostPrice;
      }
      return b.observedRevenue - a.observedRevenue;
    });

    // Build category & sub-category facet maps once
    const catSet = new Set<string>();
    const allSubSet = new Set<string>();
    const subByCatSets = new Map<string, Set<string>>();
    for (const r of allRows) {
      if (r.category) {
        catSet.add(r.category);
        if (r.subCategory) {
          allSubSet.add(r.subCategory);
          let subSet = subByCatSets.get(r.category);
          if (!subSet) {
            subSet = new Set();
            subByCatSets.set(r.category, subSet);
          }
          subSet.add(r.subCategory);
        }
      }
    }

    const categories = Array.from(catSet).sort((a, b) => a.localeCompare(b));
    const subCategoriesAll = Array.from(allSubSet).sort((a, b) => a.localeCompare(b));
    const subCategoriesByCategory = new Map<string, string[]>();
    for (const [cat, set] of subByCatSets.entries()) {
      subCategoriesByCategory.set(
        cat,
        Array.from(set).sort((a, b) => a.localeCompare(b)),
      );
    }

    // Build PIO per-product totals once for Dead Stock sales context
    const pioByProduct = new Map<string, { qty: number; revenue: number; storeKeys: Set<string> }>();
    if (pio.hasData) {
      for (const d of pio.demand.values()) {
        if (isClosedStoreName(d.storeName)) continue;
        const pid = mergedPistaOrigIds.has(d.productId) ? mergedPistaDisplayId : d.productId;
        let entry = pioByProduct.get(pid);
        if (!entry) {
          entry = { qty: 0, revenue: 0, storeKeys: new Set<string>() };
          pioByProduct.set(pid, entry);
        }
        entry.qty += d.observedQty;
        entry.revenue += d.observedRevenue;
        if (d.observedQty > 0 || d.observedRevenue > 0) entry.storeKeys.add(d.storeKey);
      }
    }

    // Build Dead Stock product list: products in the data where NOT A SINGLE STORE has positive opening or closing quantity
    const allDeadStock: DeadStockProduct[] = [];
    for (const acc of deadStockAccMap.values()) {
      const hasStoreRows = acc.storeIds.size > 0;
      const noStoreHasStock = hasStoreRows
        ? !acc.storeHasPositiveQty
        : acc.anySourceCount > 0 && !acc.anyHasPositiveQty;
      if (!noStoreHasStock) continue;

      const totalOpeningQty = hasStoreRows ? acc.storeOpeningQty : acc.anyOpeningQty;
      const totalClosingQty = hasStoreRows ? acc.storeClosingQty : acc.anyClosingQty;
      const totalOpeningCost = hasStoreRows ? acc.storeOpeningCost : acc.anyOpeningCost;
      const totalClosingCost = hasStoreRows ? acc.storeClosingCost : acc.anyClosingCost;
      const hasNeg = hasStoreRows ? acc.storeHasNegativeQty : acc.anyHasNegativeQty;

      const classification: DeadStockClassification = hasNeg
        ? 'NEGATIVE_ONLY_NO_STOCK'
        : 'ZERO_OPENING_AND_CLOSING';

      const pioTotals = pioByProduct.get(acc.productId);
      const avgCostPrice =
        acc.costPriceCount > 0 ? Number((acc.costPriceSum / acc.costPriceCount).toFixed(2)) : 0;

      allDeadStock.push({
        productId: acc.productId,
        productName: acc.productName,
        category: acc.category,
        subCategory: acc.subCategory,
        brand: acc.brand,
        unit: acc.unit,
        barcode: acc.barcode,
        isActive: acc.isActiveAny,
        storeCount: hasStoreRows ? acc.storeIds.size : acc.anySourceCount,
        regions: Array.from(acc.regions).sort((a, b) => a.localeCompare(b)),
        totalOpeningQty: Number(totalOpeningQty.toFixed(3)),
        totalClosingQty: Number(totalClosingQty.toFixed(3)),
        warehouseClosingQty: Number(acc.warehouseClosingQty.toFixed(3)),
        totalOpeningCost: Number(totalOpeningCost.toFixed(2)),
        totalClosingCost: Number(totalClosingCost.toFixed(2)),
        avgCostPrice,
        pioObservedQty: Number((pioTotals?.qty ?? 0).toFixed(3)),
        pioObservedRevenue: Number((pioTotals?.revenue ?? 0).toFixed(2)),
        pioActiveStores: pioTotals?.storeKeys.size ?? 0,
        classification,
      });
    }

    allDeadStock.sort((a, b) => {
      if (b.pioObservedRevenue !== a.pioObservedRevenue) {
        return b.pioObservedRevenue - a.pioObservedRevenue;
      }
      if (b.storeCount !== a.storeCount) return b.storeCount - a.storeCount;
      return a.productName.localeCompare(b.productName);
    });

    const built: EvaluatedStockCache = {
      cacheKey,
      hasPioData: pio.hasData,
      pioDateRange: pio.pioDateRange,
      matchedStoreCount: matchedStoreIds.size,
      matchedProductCount: matchedProductIds.size,
      allRows,
      allTransfers,
      allDeadStock,
      categories,
      subCategoriesAll,
      subCategoriesByCategory,
      snapshotOverrides,
      mapProximity: {
        hasLocations: hasMapLocations,
        matchedStores: matchedMapStoresCount,
        maxDistanceKm,
        nearbyTransfersCount,
        filteredOutFarCount: filteredOutFarPairs,
      },
    };

    this.evaluatedCache = built;
    this.queryCache.clear();
    return built;
  }

  getAnalysis(params: {
    region?: string;
    store?: string;
    startDate?: string;
    endDate?: string;
    category?: string;
    subCategory?: string;
    coverDays?: number;
    urgentDays?: number;
    maxDistanceKm?: number;
    status?: string;
    search?: string;
    limit?: number;
  }): StockTransferResponse {
    const coverDays = Math.round(Math.min(365, Math.max(1, params.coverDays ?? 30)));
    const urgentDays = Math.round(
      Math.min(Math.max(1, coverDays - 1), Math.max(1, params.urgentDays ?? 7)),
    );
    const maxDistanceKm = Math.round(Math.min(2000, Math.max(1, params.maxDistanceKm ?? 50)));
    const limit = Math.min(20000, Math.max(25, params.limit ?? 500));

    let sDate =
      params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate.trim())
        ? params.startDate.trim()
        : undefined;
    let eDate =
      params.endDate && /^\d{4}-\d{2}-\d{2}$/.test(params.endDate.trim())
        ? params.endDate.trim()
        : undefined;
    if (sDate && eDate && sDate > eDate) {
      const tmp = sDate;
      sDate = eDate;
      eDate = tmp;
    }

    if (!this.meta || (this.records.size === 0 && !this.wideSnapshot)) {
      const pio = analyticsStore.getStoreProductDemandIndex({ startDate: sDate, endDate: eDate });
      return {
        hasSnapshot: false,
        hasPioData: pio.hasData,
        pioDateRange: pio.pioDateRange,
        snapshot: null,
        coverDays,
        urgentDays,
        summary: {
          totalEvaluatedRows: 0,
          immediateTransferCount: 0,
          needsAttentionCount: 0,
          healthyCount: 0,
          overstockCount: 0,
          noSalesStockCount: 0,
          negativeStockCount: 0,
          zeroStockWithDemandCount: 0,
          deadStockCount: 0,
          reviewedCount: this.reviewedItems.size,
          totalClosingCost: 0,
          totalShortageCost: 0,
          totalTransferableValue: 0,
          suggestedTransferCount: 0,
          vendorPoRequiredCount: 0,
        },
        categories: [],
        subCategories: [],
        storeSummaries: [],
        items: [],
        totalFilteredItems: 0,
        transferPlan: [],
        deadStock: [],
        totalDeadStockCount: 0,
        reviewedItems: Array.from(this.reviewedItems.values()).sort((a, b) =>
          b.reviewedAt.localeCompare(a.reviewedAt),
        ),
      };
    }

    const regionFilter = params.region && params.region !== 'ALL' ? params.region : undefined;
    const storeFilter = params.store && params.store !== 'ALL' ? params.store : undefined;
    const categoryFilter = params.category && params.category !== 'ALL' ? params.category : undefined;
    const subCategoryFilter =
      params.subCategory && params.subCategory !== 'ALL' ? params.subCategory : undefined;
    const statusFilter = params.status && params.status !== 'ALL' ? params.status : undefined;
    const searchLower = params.search ? params.search.trim().toLowerCase() : '';

    const evaluated = this.getOrBuildEvaluatedCache(coverDays, urgentDays, sDate, eDate, maxDistanceKm);

    const queryKey = `${evaluated.cacheKey}|${regionFilter || ''}|${storeFilter || ''}|${categoryFilter || ''}|${subCategoryFilter || ''}|${statusFilter || ''}|${searchLower}|${limit}`;
    const cachedResponse = this.queryCache.get(queryKey);
    if (cachedResponse) {
      return cachedResponse;
    }

    // Single linear pass over pre-sorted allRows for KPI summary, Store Summaries, and filtered items
    let totalEvaluatedRows = 0;
    let immediateTransferCount = 0;
    let needsAttentionCount = 0;
    let healthyCount = 0;
    let overstockCount = 0;
    let noSalesStockCount = 0;
    let negativeStockCount = 0;
    let zeroStockWithDemandCount = 0;
    let totalClosingCost = 0;
    let totalShortageCost = 0;
    let vendorPoRequiredCount = 0;

    const storeMap = new Map<string, StockStoreSummary>();
    const items: StockCoverRow[] = [];
    const reviewedItems: ReviewedStockItem[] = [];
    const seenReviewKeys = new Set<string>();
    let totalFilteredItems = 0;

    for (const r of evaluated.allRows) {
      if (regionFilter && r.region !== regionFilter) continue;
      if (storeFilter && r.storeKey !== storeFilter) continue;
      if (categoryFilter && r.category !== categoryFilter) continue;
      if (subCategoryFilter && r.subCategory !== subCategoryFilter) continue;

      const reviewKey = makeReviewKey(r.storeKey, r.productId);
      const savedReview = this.reviewedItems.get(reviewKey);

      // Keep physical stock valuation accurate across all lines
      totalClosingCost += r.stockClosingCost;

      if (savedReview) {
        seenReviewKeys.add(reviewKey);
        let matchesRevSearch = true;
        if (searchLower) {
          matchesRevSearch =
            r.productName.toLowerCase().includes(searchLower) ||
            r.productId.toLowerCase().includes(searchLower) ||
            r.storeName.toLowerCase().includes(searchLower) ||
            r.storeId.toLowerCase().includes(searchLower) ||
            r.category.toLowerCase().includes(searchLower) ||
            r.subCategory.toLowerCase().includes(searchLower) ||
            r.barcode.toLowerCase().includes(searchLower) ||
            r.region.toLowerCase().includes(searchLower) ||
            savedReview.remark.toLowerCase().includes(searchLower);
        }
        if (matchesRevSearch) {
          reviewedItems.push({
            ...savedReview,
            rowKey: r.rowKey,
            storeKey: r.storeKey,
            storeId: r.storeId,
            storeName: r.storeName,
            sourceType: r.sourceType,
            region: r.region,
            productId: r.productId,
            productName: r.productName,
            category: r.category,
            subCategory: r.subCategory,
            unit: r.unit,
            barcode: r.barcode,
            stockOpening: r.stockOpening,
            stockClosing: r.stockClosing,
            currentCoverDays: r.currentCoverDays,
            targetCoverQty: r.targetCoverQty,
            shortageQty: r.shortageQty,
            surplusQty: r.surplusQty,
            shortageCost: r.shortageCost,
            actionLabel: r.actionLabel,
            inCurrentSnapshot: true,
          });
        }
        // Exclude reviewed rows from active flagged/immediate transfer counts, tables, and store risk tallies
        continue;
      }

      totalEvaluatedRows += 1;
      totalShortageCost += r.shortageCost;
      if (r.stockClosing < 0) negativeStockCount += 1;
      if (r.stockClosing <= 0 && r.adjustedDailyQty > 0) zeroStockWithDemandCount += 1;

      if (r.status === 'IMMEDIATE_TRANSFER') {
        immediateTransferCount += 1;
        if (r.suggestedTransferQty <= 0) vendorPoRequiredCount += 1;
      } else if (r.status === 'NEEDS_ATTENTION') {
        needsAttentionCount += 1;
        if (r.suggestedTransferQty <= 0) vendorPoRequiredCount += 1;
      } else if (r.status === 'OVERSTOCK_DONOR') {
        overstockCount += 1;
      } else if (r.status === 'NO_SALES_STOCK') {
        noSalesStockCount += 1;
      } else {
        healthyCount += 1;
      }

      let st = storeMap.get(r.storeKey);
      if (!st) {
        st = {
          storeKey: r.storeKey,
          storeId: r.storeId,
          storeName: r.storeName,
          sourceType: r.sourceType,
          region: r.region,
          totalSkus: 0,
          immediateTransferCount: 0,
          needsAttentionCount: 0,
          healthyCount: 0,
          overstockCount: 0,
          negativeStockCount: 0,
          totalClosingCost: 0,
          totalShortageCost: 0,
          totalSurplusCost: 0,
        };
        storeMap.set(r.storeKey, st);
      }
      st.totalSkus += 1;
      if (r.status === 'IMMEDIATE_TRANSFER') st.immediateTransferCount += 1;
      else if (r.status === 'NEEDS_ATTENTION') st.needsAttentionCount += 1;
      else if (r.status === 'OVERSTOCK_DONOR') st.overstockCount += 1;
      else if (r.status === 'HEALTHY') st.healthyCount += 1;
      if (r.stockClosing < 0) st.negativeStockCount += 1;
      st.totalClosingCost += r.stockClosingCost;
      st.totalShortageCost += r.shortageCost;
      st.totalSurplusCost += r.surplusQty * r.avgCostPrice;

      // Apply status + search filter (already pre-sorted!)
      let matchesTable = true;
      if (statusFilter === 'FLAGGED') {
        if (r.status !== 'IMMEDIATE_TRANSFER' && r.status !== 'NEEDS_ATTENTION') {
          matchesTable = false;
        }
      } else if (statusFilter && r.status !== statusFilter) {
        matchesTable = false;
      }
      if (matchesTable && searchLower) {
        const match =
          r.productName.toLowerCase().includes(searchLower) ||
          r.productId.toLowerCase().includes(searchLower) ||
          r.storeName.toLowerCase().includes(searchLower) ||
          r.storeId.toLowerCase().includes(searchLower) ||
          r.category.toLowerCase().includes(searchLower) ||
          r.subCategory.toLowerCase().includes(searchLower) ||
          r.barcode.toLowerCase().includes(searchLower) ||
          r.region.toLowerCase().includes(searchLower);
        if (!match) matchesTable = false;
      }
      if (matchesTable) {
        totalFilteredItems += 1;
        if (items.length < limit) {
          items.push(r);
        }
      }
    }

    // Include previously reviewed items not present in the current snapshot (still matching filters)
    for (const [key, saved] of this.reviewedItems.entries()) {
      if (seenReviewKeys.has(key)) continue;
      if (regionFilter && saved.region !== regionFilter) continue;
      if (storeFilter && saved.storeKey !== storeFilter) continue;
      if (categoryFilter && saved.category !== categoryFilter) continue;
      if (subCategoryFilter && saved.subCategory !== subCategoryFilter) continue;
      if (searchLower) {
        const match =
          saved.productName.toLowerCase().includes(searchLower) ||
          saved.productId.toLowerCase().includes(searchLower) ||
          saved.storeName.toLowerCase().includes(searchLower) ||
          saved.storeId.toLowerCase().includes(searchLower) ||
          saved.category.toLowerCase().includes(searchLower) ||
          saved.subCategory.toLowerCase().includes(searchLower) ||
          saved.barcode.toLowerCase().includes(searchLower) ||
          saved.region.toLowerCase().includes(searchLower) ||
          saved.remark.toLowerCase().includes(searchLower);
        if (!match) continue;
      }
      reviewedItems.push({ ...saved, inCurrentSnapshot: false });
    }
    reviewedItems.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));

    // Filter transfer plan by region, store, category, subCategory, and exclude reviewed items
    let totalTransferableValue = 0;
    let suggestedTransferCount = 0;
    const transferPlan: InternalTransferSuggestion[] = [];
    for (const t of evaluated.allTransfers) {
      if (this.reviewedItems.has(makeReviewKey(t.toStoreKey, t.productId))) continue;
      if (regionFilter && t.toRegion !== regionFilter && t.fromRegion !== regionFilter) continue;
      if (storeFilter && t.toStoreKey !== storeFilter) continue;
      if (categoryFilter && t.category !== categoryFilter) continue;
      if (subCategoryFilter && t.subCategory !== subCategoryFilter) continue;
      suggestedTransferCount += 1;
      totalTransferableValue += t.transferValue;
      if (transferPlan.length < limit) {
        transferPlan.push(t);
      }
    }

    const storeSummaries = Array.from(storeMap.values())
      .map((s) => ({
        ...s,
        totalClosingCost: Number(s.totalClosingCost.toFixed(2)),
        totalShortageCost: Number(s.totalShortageCost.toFixed(2)),
        totalSurplusCost: Number(s.totalSurplusCost.toFixed(2)),
      }))
      .sort((a, b) => {
        if (b.immediateTransferCount !== a.immediateTransferCount) {
          return b.immediateTransferCount - a.immediateTransferCount;
        }
        if (b.needsAttentionCount !== a.needsAttentionCount) {
          return b.needsAttentionCount - a.needsAttentionCount;
        }
        return b.totalShortageCost - a.totalShortageCost;
      });

    const subCategories = categoryFilter
      ? evaluated.subCategoriesByCategory.get(categoryFilter) || []
      : evaluated.subCategoriesAll;

    // Filter Dead Stock (evaluated across all stores) by region, category, subCategory, and search
    const deadStock: DeadStockProduct[] = [];
    let totalDeadStockCount = 0;
    const deadStockCap = Math.max(limit, 1000);
    for (const d of evaluated.allDeadStock) {
      if (regionFilter && d.regions.length > 0 && !d.regions.includes(regionFilter)) continue;
      if (categoryFilter && d.category !== categoryFilter) continue;
      if (subCategoryFilter && d.subCategory !== subCategoryFilter) continue;
      if (searchLower) {
        const matches =
          d.productName.toLowerCase().includes(searchLower) ||
          d.productId.toLowerCase().includes(searchLower) ||
          d.category.toLowerCase().includes(searchLower) ||
          d.subCategory.toLowerCase().includes(searchLower) ||
          d.brand.toLowerCase().includes(searchLower) ||
          d.barcode.toLowerCase().includes(searchLower);
        if (!matches) continue;
      }
      totalDeadStockCount += 1;
      if (deadStock.length < deadStockCap) {
        deadStock.push(d);
      }
    }

    const response: StockTransferResponse = {
      hasSnapshot: true,
      hasPioData: evaluated.hasPioData,
      pioDateRange: evaluated.pioDateRange,
      snapshot: {
        ...this.meta,
        ...(evaluated.snapshotOverrides || {}),
        matchedStoreCount: evaluated.matchedStoreCount,
        matchedProductCount: evaluated.matchedProductCount,
      },
      coverDays,
      urgentDays,
      summary: {
        totalEvaluatedRows,
        immediateTransferCount,
        needsAttentionCount,
        healthyCount,
        overstockCount,
        noSalesStockCount,
        negativeStockCount,
        zeroStockWithDemandCount,
        deadStockCount: totalDeadStockCount,
        reviewedCount: reviewedItems.length,
        totalClosingCost: Number(totalClosingCost.toFixed(2)),
        totalShortageCost: Number(totalShortageCost.toFixed(2)),
        totalTransferableValue: Number(totalTransferableValue.toFixed(2)),
        suggestedTransferCount,
        vendorPoRequiredCount,
      },
      categories: evaluated.categories,
      subCategories,
      storeSummaries,
      items,
      totalFilteredItems,
      transferPlan,
      deadStock,
      totalDeadStockCount,
      reviewedItems,
      mapProximity: evaluated.mapProximity,
    };

    // Keep bounded LRU cache of last 16 filter combinations for instant switching
    if (this.queryCache.size >= 16) {
      const oldestKey = this.queryCache.keys().next().value;
      if (oldestKey !== undefined) this.queryCache.delete(oldestKey);
    }
    this.queryCache.set(queryKey, response);

    return response;
  }
}

export const stockStore = new StockStore();

function buildStockRecordFromCells(
  rowCells: unknown[],
  colMap: Partial<Record<StockField, number>>,
  rowNum: number,
): StockRecord | null {
  const get = (field: StockField): unknown => {
    const idx = colMap[field];
    return idx === undefined ? undefined : rowCells[idx];
  };

  const productId = cleanStr(get('productId'));
  const sourceId = cleanStr(get('sourceId'));
  const sourceName = cleanStr(get('sourceName'));
  if (!productId || (!sourceId && !sourceName)) return null;
  if (isClosedStoreName(sourceName)) return null;

  const keyStr = cleanStr(get('key')) || `S${sourceId || normStoreName(sourceName)}P${productId}`;
  const rowKey = `${sourceId || normStoreName(sourceName)}\x1f${productId}`;

  return {
    rowKey,
    productId,
    productName: cleanStr(get('productName')) || `Product ${productId}`,
    variantId: cleanStr(get('variantId')) || productId,
    barcode: cleanStr(get('barcode')),
    categoryId: cleanStr(get('categoryId')),
    brandId: cleanStr(get('brandId')),
    productType: cleanStr(get('productType')) || 'OTHER',
    currentCostPrice: parseNum(get('currentCostPrice')),
    isActive: parseActive(get('isActive')),
    key: keyStr || `ROW-${rowNum}`,
    sourceId: sourceId || normStoreName(sourceName),
    sourceType: (cleanStr(get('sourceType')) || 'STORE').toUpperCase(),
    sourceName: sourceName || sourceId,
    stockOpening: parseNum(get('stockOpening')),
    stockOpeningCost: parseNum(get('stockOpeningCost')),
    invoicedStock: parseNum(get('invoicedStock')),
    netStockMovement: parseNum(get('netStockMovement')),
    netStockValue: parseNum(get('netStockValue')),
    stockClosing: parseNum(get('stockClosing')),
    stockClosingCost: parseNum(get('stockClosingCost')),
    avgCostPrice: parseNum(get('avgCostPrice')),
    itr: parseNum(get('itr')),
    dsi: parseNum(get('dsi')),
    avgStockLevel: parseNum(get('avgStockLevel')),
  };
}

class StockIngestJobManager {
  private jobs = new Map<string, StockIngestJob>();
  private queue: Array<{
    jobId: string;
    filePath: string;
    fileName: string;
    fileSizeBytes: number;
    reportDate: string;
  }> = [];
  private active = false;

  getJob(jobId: string): StockIngestJob | undefined {
    return this.jobs.get(jobId);
  }

  getAllJobs(): StockIngestJob[] {
    return Array.from(this.jobs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  enqueueFileJob(
    filePath: string,
    fileName: string,
    fileSizeBytes: number,
    reportDate: string,
  ): StockIngestJob {
    const cleanDate = sanitizeIsoDate(reportDate);
    const job: StockIngestJob = {
      jobId: crypto.randomUUID(),
      fileName,
      fileSizeBytes,
      reportDate: cleanDate,
      status: 'queued',
      stageMessage: 'Queued for streaming stock ingestion…',
      progressPct: 3,
      rowsProcessed: 0,
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.jobId, job);
    this.queue.push({ jobId: job.jobId, filePath, fileName, fileSizeBytes, reportDate: cleanDate });
    this.drain();
    return job;
  }

  enqueueSampleSnapshotJob(reportDate?: string): StockIngestJob {
    const pio = analyticsStore.getStoreProductDemandIndex();
    const resolvedDate = sanitizeIsoDate(reportDate || pio.pioDateRange?.max);
    const job: StockIngestJob = {
      jobId: crypto.randomUUID(),
      fileName: `Opening_Closing_Stock_${resolvedDate}.csv`,
      fileSizeBytes: 0,
      reportDate: resolvedDate,
      status: 'parsing',
      stageMessage: 'Generating realistic Opening & Closing Stock snapshot matching loaded PIO stores…',
      progressPct: 30,
      rowsProcessed: 0,
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.jobId, job);

    setImmediate(() => {
      try {
        if (!pio.hasData) {
          throw new Error('Please load PIO sales data first so sample stock can match your stores and products.');
        }

        const records = new Map<string, StockRecord>();
        const regions = Array.from(new Set(Array.from(pio.stores.values()).map((s) => s.region)));
        const storesList = Array.from(pio.stores.values());
        const productsList = Array.from(pio.products.values());

        // Deterministic pseudo-random helper so sample results are reproducible & realistic
        const hashFloat = (seed: string): number => {
          let h = 2166136261;
          for (let i = 0; i < seed.length; i++) {
            h ^= seed.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          return ((h >>> 0) % 10000) / 10000;
        };

        // Designate ~7% of catalog products as realistic Dead Stock (0 opening & 0 closing cost across all stores)
        const deadStockProductIds = new Set<string>();
        for (const prod of productsList) {
          if (hashFloat(`DEAD|${prod.productId}`) < 0.07) {
            deadStockProductIds.add(prod.productId);
          }
        }
        if (deadStockProductIds.size < 4 && productsList.length >= 12) {
          for (let i = productsList.length - 1; i >= 0 && deadStockProductIds.size < 5; i--) {
            deadStockProductIds.add(productsList[i].productId);
          }
        }

        // 1. Add a Central Warehouse per region carrying buffer stock for ~65% of products
        regions.forEach((region, rIdx) => {
          const whId = `WH${900 + rIdx + 1}`;
          const whName = `${region.toUpperCase()} CENTRAL WAREHOUSE`;
          for (const prod of productsList) {
            if (deadStockProductIds.has(prod.productId)) continue;
            const h = hashFloat(`WH|${region}|${prod.productId}`);
            if (h > 0.68) continue; // ~32% require inter-store transfer or vendor PO
            const prodAvgMrp = prod.mrpCount > 0 ? prod.mrpSum / prod.mrpCount : 0;
            const unitCost = prodAvgMrp > 0 ? prodAvgMrp * 0.68 : 120;
            const qty = Math.round(40 + h * 180);
            const rowKey = `${whId}\x1f${prod.productId}`;
            records.set(rowKey, {
              rowKey,
              productId: prod.productId,
              productName: prod.name,
              variantId: prod.productId,
              barcode: prod.barcode || '',
              categoryId: prod.category,
              brandId: prod.brand,
              productType: 'OTHER',
              currentCostPrice: Number(unitCost.toFixed(2)),
              isActive: true,
              key: `W${whId}P${prod.productId}`,
              sourceId: whId,
              sourceType: 'WAREHOUSE',
              sourceName: whName,
              stockOpening: qty,
              stockOpeningCost: Number((qty * unitCost).toFixed(2)),
              invoicedStock: 0,
              netStockMovement: 0,
              netStockValue: 0,
              stockClosing: qty,
              stockClosingCost: Number((qty * unitCost).toFixed(2)),
              avgCostPrice: Number(unitCost.toFixed(2)),
              itr: 0,
              dsi: 0,
              avgStockLevel: qty,
            });
          }
        });

        // 2. Generate realistic single-day store Opening & Closing stock across all PIO store×product pairs
        for (const st of storesList) {
          for (const prod of productsList) {
            const dKey = `${st.storeKey}\x1f${prod.productId}`;
            const demand = pio.demand.get(dKey);
            const h = hashFloat(`${st.storeKey}|${prod.productId}`);
            const isDeadSample = deadStockProductIds.has(prod.productId);

            // Skip some zero-demand store×product combinations (keep dead stock listed across stores with 0 opening & 0 closing qty)
            if (isDeadSample) {
              if (h > 0.72) continue;
              const prodAvgMrp = prod.mrpCount > 0 ? prod.mrpSum / prod.mrpCount : 0;
              const refCost = prodAvgMrp > 0 ? Number((prodAvgMrp * 0.68).toFixed(2)) : 0;
              const sourceId = st.storeCode || st.storeName;
              const rowKey = `${sourceId}\x1f${prod.productId}`;
              records.set(rowKey, {
                rowKey,
                productId: prod.productId,
                productName: prod.name,
                variantId: prod.productId,
                barcode: prod.barcode || '',
                categoryId: prod.category,
                brandId: prod.brand,
                productType: 'OTHER',
                currentCostPrice: refCost,
                isActive: true,
                key: `S${sourceId}P${prod.productId}`,
                sourceId,
                sourceType: 'STORE',
                sourceName: st.storeName,
                stockOpening: 0,
                stockOpeningCost: 0,
                invoicedStock: 0,
                netStockMovement: 0,
                netStockValue: 0,
                stockClosing: 0,
                stockClosingCost: 0,
                avgCostPrice: refCost,
                itr: 0,
                dsi: 0,
                avgStockLevel: 0,
              });
              continue;
            }

            if (!demand && h > 0.14) continue;

            const prodAvgMrp = prod.mrpCount > 0 ? prod.mrpSum / prod.mrpCount : 0;
            const unitCost =
              demand && demand.avgPricePerUnit > 0
                ? demand.avgPricePerUnit * 0.72
                : prodAvgMrp > 0
                  ? prodAvgMrp * 0.7
                  : 100;

            const daily = demand ? demand.dailyAvgQty * demand.trendFactor : 0;
            const invoiced = daily > 0 ? Number((-Math.max(0.25, daily * (0.6 + h * 0.8))).toFixed(2)) : 0;

            let stockClosing = 0;
            if (daily > 0) {
              if (h < 0.05) {
                // Negative closing stock (just like screenshot -3, -6)
                stockClosing = -Math.max(1, Math.round(1 + h * 80));
              } else if (h < 0.14) {
                // Zero stockout
                stockClosing = 0;
              } else if (h < 0.30) {
                // Urgent red alert: 1 to 6 cover days
                const coverD = 1 + ((h - 0.14) / 0.16) * 5.2;
                stockClosing = Number((daily * coverD).toFixed(2));
              } else if (h < 0.46) {
                // Needs attention: 8 to 16 cover days
                const coverD = 8 + ((h - 0.30) / 0.16) * 8.5;
                stockClosing = Number((daily * coverD).toFixed(2));
              } else if (h < 0.78) {
                // Healthy: 20 to 42 cover days
                const coverD = 20 + ((h - 0.46) / 0.32) * 22;
                stockClosing = Number((daily * coverD).toFixed(2));
              } else {
                // Overstock Donor: 55 to 110 cover days
                const coverD = 55 + ((h - 0.78) / 0.22) * 55;
                stockClosing = Number((daily * coverD).toFixed(2));
              }
            } else {
              // Idle no-sales stock at store
              stockClosing = Math.round(4 + h * 24);
            }

            const stockOpening = Number((stockClosing - invoiced).toFixed(2));
            const avgStock = Number(((stockOpening + stockClosing) / 2).toFixed(2));
            const itr = avgStock > 0 && invoiced < 0 ? Number((Math.abs(invoiced) / avgStock).toFixed(4)) : 0;
            const dsi = itr > 0 ? Number((1 / itr).toFixed(2)) : 0;

            const sourceId = st.storeCode || st.storeName;
            const rowKey = `${sourceId}\x1f${prod.productId}`;
            records.set(rowKey, {
              rowKey,
              productId: prod.productId,
              productName: prod.name,
              variantId: prod.productId,
              barcode: prod.barcode || '',
              categoryId: prod.category,
              brandId: prod.brand,
              productType: 'OTHER',
              currentCostPrice: Number(unitCost.toFixed(2)),
              isActive: true,
              key: `S${sourceId}P${prod.productId}`,
              sourceId,
              sourceType: 'STORE',
              sourceName: st.storeName,
              stockOpening,
              stockOpeningCost: Number((stockOpening * unitCost).toFixed(2)),
              invoicedStock: invoiced,
              netStockMovement: invoiced,
              netStockValue: Number((invoiced * unitCost).toFixed(2)),
              stockClosing,
              stockClosingCost: Number((Math.max(0, stockClosing) * unitCost).toFixed(2)),
              avgCostPrice: Number(unitCost.toFixed(2)),
              itr,
              dsi,
              avgStockLevel: avgStock,
            });
          }
        }

        const approxBytes = records.size * 145;
        const meta = stockStore.setSnapshot(records, {
          reportDate: resolvedDate,
          fileName: job.fileName,
          fileSizeBytes: approxBytes,
          isSample: true,
        });

        // Pre-warm default 30d / 7d analysis & transfer cache while job completes
        stockStore.getAnalysis({ coverDays: 30, urgentDays: 7, limit: 500 });

        job.fileSizeBytes = approxBytes;
        job.rowsProcessed = records.size;
        job.progressPct = 100;
        job.status = 'completed';
        job.stageMessage = `Loaded sample stock snapshot (${records.size.toLocaleString()} store-SKU lines) for ${resolvedDate}.`;
        job.snapshot = meta;
        job.completedAt = new Date().toISOString();
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Failed to generate sample stock snapshot.';
        job.stageMessage = job.error;
        job.completedAt = new Date().toISOString();
      }
    });

    return job;
  }

  private drain() {
    if (this.active) return;
    const next = this.queue.shift();
    if (!next) return;
    this.active = true;
    void this.processFileJob(next).finally(() => {
      this.active = false;
      this.drain();
    });
  }

  private async processFileJob(task: {
    jobId: string;
    filePath: string;
    fileName: string;
    fileSizeBytes: number;
    reportDate: string;
  }) {
    const job = this.jobs.get(task.jobId);
    if (!job) return;

    job.status = 'parsing';
    job.stageMessage = 'Opening stock data stream…';
    job.progressPct = 8;

    const ext = path.extname(task.fileName).toLowerCase();
    const records = new Map<string, StockRecord>();
    let wideResult: WideStockSnapshot | null = null;

    try {
      if (ext === '.csv') {
        wideResult = await this.parseCsvStream(task.filePath, task.fileSizeBytes, records, job);
      } else if (ext === '.xlsx') {
        wideResult = await this.parseXlsxStream(task.filePath, records, job);
      } else {
        throw new Error('Unsupported stock file format. Please upload .csv or .xlsx.');
      }

      if (wideResult) {
        if (wideResult.products.length === 0) {
          throw new Error('No valid product rows found in the Stock Level file.');
        }

        job.status = 'aggregating';
        job.stageMessage = 'Matching store columns against sales report & ignoring non-sales stores…';
        job.progressPct = 95;

        const meta = stockStore.setWideSnapshot(wideResult, {
          reportDate: task.reportDate,
          fileName: task.fileName,
          fileSizeBytes: task.fileSizeBytes,
        });

        job.stageMessage = 'Pre-computing 30-day cover check & internal transfer plan…';
        job.progressPct = 98;
        stockStore.getAnalysis({ coverDays: 30, urgentDays: 7, limit: 500 });

        job.status = 'completed';
        job.progressPct = 100;
        job.rowsProcessed = wideResult.products.length;
        job.stageMessage = `Completed: ${wideResult.products.length.toLocaleString()} products indexed across ${meta.storeCount} matched sales stores (${meta.ignoredStoreColumns ?? 0} non-sales columns ignored).`;
        job.snapshot = meta;
        job.completedAt = new Date().toISOString();
        return;
      }

      if (records.size === 0) {
        throw new Error(
          'No valid stock rows found. Upload a Store-Wise Stock Level matrix (productID, Name, <Store> qty columns) or an Opening & Closing Stock report.',
        );
      }

      job.status = 'aggregating';
      job.stageMessage = 'Indexing stock snapshot & matching against PIO cover days…';
      job.progressPct = 95;

      const meta = stockStore.setSnapshot(records, {
        reportDate: task.reportDate,
        fileName: task.fileName,
        fileSizeBytes: task.fileSizeBytes,
      });

      // Pre-warm default 30d / 7d analysis & transfer cache so UI opens instantaneously
      job.stageMessage = 'Pre-computing 30-day cover check & internal transfer plan…';
      job.progressPct = 98;
      stockStore.getAnalysis({ coverDays: 30, urgentDays: 7, limit: 500 });

      job.status = 'completed';
      job.progressPct = 100;
      job.rowsProcessed = records.size;
      job.stageMessage = `Completed: ${records.size.toLocaleString()} stock rows indexed for ${meta.reportDate}.`;
      job.snapshot = meta;
      job.completedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Stock ingestion failed.';
      job.stageMessage = job.error;
      job.completedAt = new Date().toISOString();
    } finally {
      await fs.promises.unlink(task.filePath).catch(() => {});
    }
  }

  private buildWideProductFromCells(
    cells: unknown[],
    wideMap: WideStockHeaderMap,
  ): WideProductRow | null {
    const productId =
      (wideMap.productId !== undefined ? cleanStr(cells[wideMap.productId]) : '') ||
      (wideMap.variantId !== undefined ? cleanStr(cells[wideMap.variantId]) : '');
    if (!productId) return null;

    const variantId =
      (wideMap.variantId !== undefined ? cleanStr(cells[wideMap.variantId]) : '') || productId;
    const productName =
      (wideMap.productName !== undefined ? cleanStr(cells[wideMap.productName]) : '') ||
      `Product ${productId}`;
    const size = wideMap.size !== undefined ? cleanStr(cells[wideMap.size]) : '';
    const barcode = wideMap.barcode !== undefined ? cleanStr(cells[wideMap.barcode]) : '';
    const sku = wideMap.sku !== undefined ? cleanStr(cells[wideMap.sku]) : '';
    const unit = wideMap.unit !== undefined ? cleanStr(cells[wideMap.unit]) : '';
    const category = wideMap.category !== undefined ? cleanStr(cells[wideMap.category]) : '';
    const brand = wideMap.brand !== undefined ? cleanStr(cells[wideMap.brand]) : '';
    const subCategory = wideMap.subCategory !== undefined ? cleanStr(cells[wideMap.subCategory]) : '';
    const systemCostPrice =
      wideMap.systemCostPrice !== undefined ? parseNum(cells[wideMap.systemCostPrice]) : 0;
    const defaultMrp = wideMap.defaultMrp !== undefined ? parseNum(cells[wideMap.defaultMrp]) : 0;

    const quantities = new Float64Array(wideMap.storeColumns.length);
    for (let i = 0; i < wideMap.storeColumns.length; i++) {
      const col = wideMap.storeColumns[i];
      quantities[i] = parseNum(cells[col.colIndex]);
    }

    return {
      productId,
      variantId,
      productName,
      size,
      barcode,
      sku,
      unit,
      category,
      brand,
      subCategory,
      systemCostPrice,
      defaultMrp,
      quantities,
    };
  }

  private async parseCsvStream(
    filePath: string,
    fileSizeBytes: number,
    records: Map<string, StockRecord>,
    job: StockIngestJob,
  ): Promise<WideStockSnapshot | null> {
    let bytesRead = 0;
    const readStream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
    readStream.on('data', (chunk: Buffer | string) => {
      bytesRead += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
    });

    const parser = parse({
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
    });

    readStream.pipe(parser);

    let colMap: Partial<Record<StockField, number>> | null = null;
    let wideMap: WideStockHeaderMap | null = null;
    const wideProducts: WideProductRow[] = [];
    let rowNum = 0;

    for await (const rawRow of parser) {
      const cells = rawRow as string[];
      rowNum += 1;

      if (!colMap && !wideMap) {
        const headerStrings = cells.map((c) => String(c ?? ''));
        const candidateMap = resolveColumnMap(headerStrings);
        if (
          candidateMap.productId !== undefined &&
          (candidateMap.stockClosing !== undefined || candidateMap.stockOpening !== undefined) &&
          (candidateMap.sourceId !== undefined || candidateMap.sourceName !== undefined)
        ) {
          colMap = candidateMap;
          job.stageMessage = 'Streaming Opening & Closing Stock rows from CSV…';
          continue;
        }
        const candidateWide = detectWideStockLevelHeaders(headerStrings);
        if (candidateWide) {
          wideMap = candidateWide;
          job.stageMessage = `Detected Store-Wise Stock Level matrix (${candidateWide.storeColumns.length} store qty columns, Value columns ignored)…`;
          continue;
        }
        if (rowNum > 10) {
          throw new Error(
            'Could not locate required Stock Level headers (productID, Name, store quantity columns) or Opening & Closing Stock headers.',
          );
        }
        continue;
      }

      if (wideMap) {
        const wp = this.buildWideProductFromCells(cells, wideMap);
        if (wp) wideProducts.push(wp);
        if (rowNum % 2000 === 0) {
          job.rowsProcessed = wideProducts.length;
          const pct =
            fileSizeBytes > 0
              ? Math.min(92, Math.max(10, Math.round((bytesRead / fileSizeBytes) * 84) + 8))
              : Math.min(92, 15 + Math.floor(rowNum / 20000));
          job.progressPct = pct;
          job.stageMessage = `Streaming Stock Level products… ${wideProducts.length.toLocaleString()} SKUs read`;
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        continue;
      }

      const rec = buildStockRecordFromCells(cells, colMap!, rowNum);
      if (rec) {
        records.set(rec.rowKey, rec);
      }

      if (rowNum % 5000 === 0) {
        job.rowsProcessed = records.size;
        const pct =
          fileSizeBytes > 0
            ? Math.min(92, Math.max(10, Math.round((bytesRead / fileSizeBytes) * 84) + 8))
            : Math.min(92, 15 + Math.floor(rowNum / 20000));
        job.progressPct = pct;
        job.stageMessage = `Streaming CSV stock rows… ${records.size.toLocaleString()} store-SKU lines indexed`;
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }

    if (wideMap) {
      job.rowsProcessed = wideProducts.length;
      return { storeColumns: wideMap.storeColumns, products: wideProducts };
    }

    job.rowsProcessed = records.size;
    return null;
  }

  private async parseXlsxStream(
    filePath: string,
    records: Map<string, StockRecord>,
    job: StockIngestJob,
  ): Promise<WideStockSnapshot | null> {
    const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
      sharedStrings: 'cache',
      hyperlinks: 'ignore',
      styles: 'ignore',
      worksheets: 'emit',
    });

    let colMap: Partial<Record<StockField, number>> | null = null;
    let wideMap: WideStockHeaderMap | null = null;
    const wideProducts: WideProductRow[] = [];
    let rowNum = 0;

    for await (const worksheetReader of workbookReader) {
      for await (const row of worksheetReader) {
        rowNum += 1;
        // ExcelJS row.values is 1-indexed (index 0 is empty)
        const rawVals = Array.isArray(row.values) ? row.values.slice(1) : [];

        if (!colMap && !wideMap) {
          const headerStrings = rawVals.map((c) => cleanStr(c));
          const candidateMap = resolveColumnMap(headerStrings);
          if (
            candidateMap.productId !== undefined &&
            (candidateMap.stockClosing !== undefined || candidateMap.stockOpening !== undefined) &&
            (candidateMap.sourceId !== undefined || candidateMap.sourceName !== undefined)
          ) {
            colMap = candidateMap;
            job.stageMessage = 'Streaming stock rows from Excel workbook…';
            continue;
          }
          const candidateWide = detectWideStockLevelHeaders(headerStrings);
          if (candidateWide) {
            wideMap = candidateWide;
            job.stageMessage = `Detected Store-Wise Stock Level Excel matrix (${candidateWide.storeColumns.length} store qty columns, Value columns ignored)…`;
            continue;
          }
          if (rowNum > 15) {
            throw new Error(
              'Could not locate required Stock Level headers or Opening & Closing Stock headers in Excel sheet.',
            );
          }
          continue;
        }

        if (wideMap) {
          const wp = this.buildWideProductFromCells(rawVals, wideMap);
          if (wp) wideProducts.push(wp);
          if (rowNum % 2000 === 0) {
            job.rowsProcessed = wideProducts.length;
            job.progressPct = Math.min(92, 12 + Math.floor(Math.log10(rowNum + 10) * 20));
            job.stageMessage = `Streaming Excel Stock Level products… ${wideProducts.length.toLocaleString()} SKUs read`;
            await new Promise<void>((resolve) => setImmediate(resolve));
          }
          continue;
        }

        const rec = buildStockRecordFromCells(rawVals, colMap!, rowNum);
        if (rec) {
          records.set(rec.rowKey, rec);
        }

        if (rowNum % 5000 === 0) {
          job.rowsProcessed = records.size;
          job.progressPct = Math.min(92, 12 + Math.floor(Math.log10(rowNum + 10) * 20));
          job.stageMessage = `Streaming Excel stock rows… ${records.size.toLocaleString()} store-SKU lines indexed`;
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
      // Only read the first worksheet containing stock headers
      if (colMap || wideMap) break;
    }

    if (wideMap) {
      job.rowsProcessed = wideProducts.length;
      return { storeColumns: wideMap.storeColumns, products: wideProducts };
    }

    job.rowsProcessed = records.size;
    return null;
  }
}

export const stockJobManager = new StockIngestJobManager();
