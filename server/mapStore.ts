import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';
import type { MapLocationsSummary, StoreLocationRecord } from '../src/types/pio.ts';
import { analyticsStore } from './store.ts';

const STORE_LOCATIONS_PATH = path.resolve(process.cwd(), 'runtime', 'store-locations.json');

interface PersistedMapPayload {
  fileName: string;
  uploadedAt: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  records: StoreLocationRecord[];
}

export interface SalesStoreRef {
  storeKey: string;
  storeCode: string;
  storeName: string;
  region: string;
}

export interface ResolvedStoreCoord {
  record: StoreLocationRecord;
  lat: number;
  lng: number;
  storeKey?: string;
}

function normHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cleanStr(val: unknown): string {
  if (val == null) return '';
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('text' in obj && typeof obj.text === 'string') return obj.text.trim();
    if ('result' in obj && obj.result != null) return String(obj.result).trim();
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>)
        .map((r) => r.text || '')
        .join('')
        .trim();
    }
    return String(val).trim();
  }
  const s = String(val).trim();
  const eqMatch = s.match(/^="(.*)"$/);
  return eqMatch ? eqMatch[1].trim() : s;
}

function parseCoordNum(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const s = cleanStr(val)
    .replace(/[^\d.,\-+NSEWnsew]/g, '')
    .trim();
  if (!s) return null;

  let sign = 1;
  let numStr = s;
  if (/[SWsw]$/.test(numStr)) {
    sign = -1;
    numStr = numStr.slice(0, -1);
  } else if (/[NEne]$/.test(numStr)) {
    numStr = numStr.slice(0, -1);
  }
  numStr = numStr.replace(/,/g, '');
  const n = Number(numStr);
  return Number.isFinite(n) ? n * sign : null;
}

function isValidLatLng(lat: number | null, lng: number | null): lat is number {
  if (lat === null || lng === null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Reject obvious empty placeholder (0, 0) coordinates
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  // Reject copy-paste typos where latitude was accidentally pasted into longitude (e.g., 17.484, 17.484)
  if (Math.abs(lat - lng) < 0.0001) return false;
  return true;
}

function extractTrailingCode(name: string): string {
  const m = name.trim().match(/(?:[-_\s(]+)(\d{3,8})\)?\s*$/);
  return m ? m[1] : '';
}

function stripNoiseWords(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[-_\s(]+\d{3,8}\)?\s*$/g, '')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(
      /\b(DFH|DRY\s*FRUITS?\s*HUB|DRYFRUITSHUB|STORE|OUTLET|BRANCH|SHOP|ROAD|RD|STREET|ST|MAIN|EXTN|EXTENSION|PVT|LTD|LLP|INDIA|CHENNAI|BANGALORE|BENGALURU|HYDERABAD|COIMBATORE|DELHI|NCR|MUMBAI|PUNE|NORTH|SOUTH|EAST|WEST|NO|NEW)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function normSimple(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const toksA = new Set(a.split(' ').filter((t) => t.length >= 2));
  const toksB = new Set(b.split(' ').filter((t) => t.length >= 2));
  if (toksA.size === 0 || toksB.size === 0) return 0;
  let common = 0;
  for (const t of toksA) {
    if (toksB.has(t)) common += 1;
  }
  if (common === 0) return 0;
  const minSize = Math.min(toksA.size, toksB.size);
  const maxSize = Math.max(toksA.size, toksB.size);
  return 0.65 * (common / minSize) + 0.35 * (common / maxSize);
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const CODE_HEADERS = [
  'storecode',
  'store_code',
  'storeid',
  'store_id',
  'outletcode',
  'outletid',
  'branchcode',
  'branchid',
  'code',
  'locationcode',
  'locationid',
  'id',
];
const NAME_HEADERS = [
  'storename',
  'store_name',
  'store',
  'outletname',
  'outlet',
  'branchname',
  'branch',
  'locationname',
  'location',
  'name',
  'shopname',
  'shop',
];
const REGION_HEADERS = ['region', 'city', 'zone', 'state', 'area', 'cluster', 'territory'];
const LAT_HEADERS = [
  'latitude',
  'lat',
  'storelat',
  'storelatitude',
  'y',
  'coordlat',
  'geolat',
];
const LNG_HEADERS = [
  'longitude',
  'lng',
  'lon',
  'long',
  'storelng',
  'storelon',
  'storelongitude',
  'x',
  'coordlng',
  'geolng',
  'geolon',
];
const COMBINED_HEADERS = ['latlng', 'latlong', 'coordinates', 'coords', 'geolocation', 'gps'];

function findHeaderIndex(normHeaders: string[], aliases: string[]): number {
  const aliasNorms = aliases.map((a) => normHeader(a));
  // Exact match first
  for (const a of aliasNorms) {
    const idx = normHeaders.indexOf(a);
    if (idx >= 0) return idx;
  }
  // Substring match fallback for descriptive headers like "Store Latitude (deg)"
  for (const a of aliasNorms) {
    if (a.length < 3) continue;
    const idx = normHeaders.findIndex((h) => h.includes(a));
    if (idx >= 0) return idx;
  }
  return -1;
}

class MapStore {
  private fileName = '';
  private uploadedAt = '';
  private totalRows = 0;
  private validRows = 0;
  private invalidRows = 0;
  private records: StoreLocationRecord[] = [];
  private version = 0;

  // Match cache invalidated when either map version OR analytics store data version changes
  private matchCacheKey = '';
  private coordByStoreKey = new Map<string, StoreLocationRecord>();
  private coordByCode = new Map<string, StoreLocationRecord>();
  private coordByNormName = new Map<string, StoreLocationRecord>();
  private matchedRecordIds = new Set<string>();

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(STORE_LOCATIONS_PATH)) return;
      const raw = fs.readFileSync(STORE_LOCATIONS_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedMapPayload>;
      if (!Array.isArray(parsed.records) || parsed.records.length === 0) return;

      const valid: StoreLocationRecord[] = [];
      for (const r of parsed.records) {
        if (
          r &&
          typeof r.storeName === 'string' &&
          typeof r.latitude === 'number' &&
          typeof r.longitude === 'number' &&
          isValidLatLng(r.latitude, r.longitude)
        ) {
          valid.push({
            id: typeof r.id === 'string' ? r.id : `loc-${valid.length + 1}`,
            storeCode: typeof r.storeCode === 'string' ? r.storeCode : '',
            storeName: r.storeName,
            region: typeof r.region === 'string' ? r.region : '',
            latitude: r.latitude,
            longitude: r.longitude,
          });
        }
      }

      if (valid.length > 0) {
        this.fileName = typeof parsed.fileName === 'string' ? parsed.fileName : 'store-locations.csv';
        this.uploadedAt = typeof parsed.uploadedAt === 'string' ? parsed.uploadedAt : '';
        this.totalRows = typeof parsed.totalRows === 'number' ? parsed.totalRows : valid.length;
        this.validRows = valid.length;
        this.invalidRows = typeof parsed.invalidRows === 'number' ? parsed.invalidRows : 0;
        this.records = valid;
        this.version += 1;
      }
    } catch {
      // Ignore corrupt persisted file on boot
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(STORE_LOCATIONS_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedMapPayload = {
        fileName: this.fileName,
        uploadedAt: this.uploadedAt,
        totalRows: this.totalRows,
        validRows: this.validRows,
        invalidRows: this.invalidRows,
        records: this.records,
      };
      fs.writeFileSync(STORE_LOCATIONS_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Best-effort persistence
    }
  }

  getVersion(): number {
    return this.version;
  }

  hasLocations(): boolean {
    return this.records.length > 0;
  }

  getRecords(): StoreLocationRecord[] {
    return this.records;
  }

  reset(): void {
    this.fileName = '';
    this.uploadedAt = '';
    this.totalRows = 0;
    this.validRows = 0;
    this.invalidRows = 0;
    this.records = [];
    this.version += 1;
    this.matchCacheKey = '';
    this.coordByStoreKey.clear();
    this.coordByCode.clear();
    this.coordByNormName.clear();
    this.matchedRecordIds.clear();
    try {
      if (fs.existsSync(STORE_LOCATIONS_PATH)) {
        fs.unlinkSync(STORE_LOCATIONS_PATH);
      }
    } catch {
      // ignore
    }
  }

  async ingestFile(
    filePath: string,
    originalName: string,
  ): Promise<{ ok: true; summary: MapLocationsSummary } | { ok: false; error: string }> {
    const ext = path.extname(originalName).toLowerCase();
    let rows: string[][] = [];

    try {
      if (ext === '.csv' || ext === '.txt') {
        const content = fs.readFileSync(filePath, 'utf8');
        const parsed = parse(content, {
          bom: true,
          relax_column_count: true,
          skip_empty_lines: true,
          trim: true,
        }) as unknown[][];
        rows = parsed.map((row) => row.map((c) => cleanStr(c)));
      } else if (ext === '.xlsx' || ext === '.xls') {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(filePath);
        const ws = wb.worksheets[0];
        if (!ws) {
          return { ok: false, error: 'Excel file has no worksheets.' };
        }
        ws.eachRow({ includeEmpty: false }, (row) => {
          const vals: string[] = [];
          const maxCol = Math.max(row.cellCount, 1);
          for (let c = 1; c <= maxCol; c++) {
            vals.push(cleanStr(row.getCell(c).value));
          }
          if (vals.some((v) => v.length > 0)) {
            rows.push(vals);
          }
        });
      } else {
        return {
          ok: false,
          error: 'Unsupported file format. Please upload a .csv or .xlsx file with Store, Latitude, and Longitude columns.',
        };
      }
    } catch {
      return {
        ok: false,
        error: 'Could not read the uploaded coordinates file. Verify it is a valid CSV or Excel (.xlsx) file.',
      };
    }

    if (rows.length < 2) {
      return { ok: false, error: 'The file must include a header row and at least one store row.' };
    }

    // Locate header row within first 10 rows
    let headerIdx = -1;
    let codeCol = -1;
    let nameCol = -1;
    let regionCol = -1;
    let latCol = -1;
    let lngCol = -1;
    let combinedCol = -1;

    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      const nh = rows[r].map((h) => normHeader(h));
      const lc = findHeaderIndex(nh, LAT_HEADERS);
      const gc = findHeaderIndex(nh, LNG_HEADERS);
      const cc = findHeaderIndex(nh, COMBINED_HEADERS);
      if ((lc >= 0 && gc >= 0) || cc >= 0) {
        headerIdx = r;
        latCol = lc;
        lngCol = gc;
        combinedCol = cc;
        codeCol = findHeaderIndex(nh, CODE_HEADERS);
        nameCol = findHeaderIndex(nh, NAME_HEADERS);
        regionCol = findHeaderIndex(nh, REGION_HEADERS);
        break;
      }
    }

    if (headerIdx < 0) {
      return {
        ok: false,
        error:
          'Could not find Latitude and Longitude columns. Include headers such as "Store Name", "Store Code", "Latitude", and "Longitude" (or a combined "Coordinates" column).',
      };
    }

    if (codeCol < 0 && nameCol < 0) {
      return {
        ok: false,
        error:
          'Could not find a Store Name or Store Code column. Add a column named "Store Name" or "Store Code" alongside Latitude and Longitude.',
      };
    }

    const parsedRecords: StoreLocationRecord[] = [];
    let totalRows = 0;
    let invalidRows = 0;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.every((v) => !v)) continue;
      totalRows += 1;

      const rawCode = codeCol >= 0 ? cleanStr(row[codeCol]) : '';
      const rawName = nameCol >= 0 ? cleanStr(row[nameCol]) : '';
      const rawRegion = regionCol >= 0 ? cleanStr(row[regionCol]) : '';

      let lat: number | null = null;
      let lng: number | null = null;

      if (latCol >= 0 && lngCol >= 0) {
        lat = parseCoordNum(row[latCol]);
        lng = parseCoordNum(row[lngCol]);
      } else if (combinedCol >= 0) {
        const combo = cleanStr(row[combinedCol]);
        const parts = combo.split(/[,\s;/|]+/).filter(Boolean);
        if (parts.length >= 2) {
          lat = parseCoordNum(parts[0]);
          lng = parseCoordNum(parts[1]);
        }
      }

      const displayName = rawName || rawCode;
      if (!displayName || !isValidLatLng(lat, lng)) {
        invalidRows += 1;
        continue;
      }

      const derivedCode = rawCode || extractTrailingCode(rawName);
      parsedRecords.push({
        id: `loc-${parsedRecords.length + 1}`,
        storeCode: derivedCode,
        storeName: displayName,
        region: rawRegion,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng!.toFixed(6)),
      });
    }

    if (parsedRecords.length === 0) {
      return {
        ok: false,
        error: `No valid latitude/longitude rows found (${invalidRows} invalid or blank rows skipped). Check that latitudes are between -90 and 90 and longitudes between -180 and 180.`,
      };
    }

    this.fileName = originalName;
    this.uploadedAt = new Date().toISOString();
    this.totalRows = totalRows;
    this.validRows = parsedRecords.length;
    this.invalidRows = invalidRows;
    this.records = parsedRecords;
    this.version += 1;
    this.matchCacheKey = '';
    this.saveToDisk();

    return { ok: true, summary: this.getSummary() };
  }

  private ensureMatched(): void {
    const dataVersion = analyticsStore.getDataVersion();
    const key = `${this.version}|${dataVersion}`;
    if (this.matchCacheKey === key) return;

    this.matchCacheKey = key;
    this.coordByStoreKey.clear();
    this.coordByCode.clear();
    this.coordByNormName.clear();
    this.matchedRecordIds.clear();

    for (const rec of this.records) {
      const code = rec.storeCode.trim().toLowerCase();
      if (code && !this.coordByCode.has(code)) {
        this.coordByCode.set(code, rec);
      }
      const trailing = extractTrailingCode(rec.storeName).toLowerCase();
      if (trailing && !this.coordByCode.has(trailing)) {
        this.coordByCode.set(trailing, rec);
      }
      const nName = normSimple(rec.storeName);
      if (nName && !this.coordByNormName.has(nName)) {
        this.coordByNormName.set(nName, rec);
      }
      const stripped = stripNoiseWords(rec.storeName);
      if (stripped && !this.coordByNormName.has(stripped)) {
        this.coordByNormName.set(stripped, rec);
      }
    }

    const salesStores = analyticsStore.getAllStoreRefs();
    if (salesStores.length === 0 || this.records.length === 0) return;

    const usedRecordIds = new Set<string>();
    const usedStoreKeys = new Set<string>();

    // Pass 1: Exact store code match
    for (const st of salesStores) {
      const code = (st.storeCode || extractTrailingCode(st.storeName)).trim().toLowerCase();
      if (!code) continue;
      const rec = this.records.find(
        (r) =>
          !usedRecordIds.has(r.id) &&
          ((r.storeCode && r.storeCode.trim().toLowerCase() === code) ||
            extractTrailingCode(r.storeName).toLowerCase() === code),
      );
      if (rec) {
        this.coordByStoreKey.set(st.storeKey, rec);
        usedRecordIds.add(rec.id);
        usedStoreKeys.add(st.storeKey);
        this.matchedRecordIds.add(rec.id);
      }
    }

    // Pass 2: Exact normalized name match
    for (const st of salesStores) {
      if (usedStoreKeys.has(st.storeKey)) continue;
      const stNorm = normSimple(st.storeName);
      const stStripped = stripNoiseWords(st.storeName);
      const rec = this.records.find((r) => {
        if (usedRecordIds.has(r.id)) return false;
        const rNorm = normSimple(r.storeName);
        const rStripped = stripNoiseWords(r.storeName);
        return (
          (stNorm && rNorm && stNorm === rNorm) ||
          (stStripped && rStripped && stStripped === rStripped)
        );
      });
      if (rec) {
        this.coordByStoreKey.set(st.storeKey, rec);
        usedRecordIds.add(rec.id);
        usedStoreKeys.add(st.storeKey);
        this.matchedRecordIds.add(rec.id);
      }
    }

    // Pass 3: Fuzzy substring / token overlap match
    const candidates: Array<{ st: SalesStoreRef; rec: StoreLocationRecord; score: number }> = [];
    for (const st of salesStores) {
      if (usedStoreKeys.has(st.storeKey)) continue;
      const stClean = stripNoiseWords(st.storeName) || normSimple(st.storeName);
      if (stClean.length < 3) continue;
      for (const rec of this.records) {
        if (usedRecordIds.has(rec.id)) continue;
        const rClean = stripNoiseWords(rec.storeName) || normSimple(rec.storeName);
        if (rClean.length < 3) continue;
        let score = tokenSimilarity(stClean, rClean);
        if (stClean.includes(rClean) || rClean.includes(stClean)) {
          score = Math.max(score, 0.8);
        }
        if (score >= 0.62) {
          candidates.push({ st, rec, score });
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const c of candidates) {
      if (usedStoreKeys.has(c.st.storeKey) || usedRecordIds.has(c.rec.id)) continue;
      this.coordByStoreKey.set(c.st.storeKey, c.rec);
      usedRecordIds.add(c.rec.id);
      usedStoreKeys.add(c.st.storeKey);
      this.matchedRecordIds.add(c.rec.id);
    }
  }

  getCoordsForStoreKey(storeKey: string): StoreLocationRecord | null {
    if (this.records.length === 0) return null;
    this.ensureMatched();
    return this.coordByStoreKey.get(storeKey) || null;
  }

  getCoordsForRef(ref: {
    storeKey?: string;
    storeCode?: string;
    storeName?: string;
  }): StoreLocationRecord | null {
    if (this.records.length === 0) return null;
    this.ensureMatched();
    if (ref.storeKey) {
      const byKey = this.coordByStoreKey.get(ref.storeKey);
      if (byKey) return byKey;
    }
    const code = (ref.storeCode || (ref.storeName ? extractTrailingCode(ref.storeName) : ''))
      .trim()
      .toLowerCase();
    if (code) {
      const byCode = this.coordByCode.get(code);
      if (byCode) return byCode;
    }
    if (ref.storeName) {
      const nName = normSimple(ref.storeName);
      const byName = this.coordByNormName.get(nName);
      if (byName) return byName;
      const stripped = stripNoiseWords(ref.storeName);
      if (stripped) {
        const byStripped = this.coordByNormName.get(stripped);
        if (byStripped) return byStripped;
      }
    }
    return null;
  }

  getDistanceBetweenStores(
    a: { storeKey?: string; storeCode?: string; storeName?: string },
    b: { storeKey?: string; storeCode?: string; storeName?: string },
  ): number | null {
    const coordA = this.getCoordsForRef(a);
    const coordB = this.getCoordsForRef(b);
    if (!coordA || !coordB) return null;
    return Number(haversineKm(coordA.latitude, coordA.longitude, coordB.latitude, coordB.longitude).toFixed(2));
  }

  getMatchedSalesStoreCount(): number {
    if (this.records.length === 0) return 0;
    this.ensureMatched();
    return this.coordByStoreKey.size;
  }

  getSummary(): MapLocationsSummary {
    this.ensureMatched();
    const salesStores = analyticsStore.getAllStoreRefs();
    const missingSalesStores = salesStores
      .filter((s) => !this.coordByStoreKey.has(s.storeKey))
      .map((s) => ({
        storeKey: s.storeKey,
        storeCode: s.storeCode,
        storeName: s.storeName,
        region: s.region,
      }));
    const unmatchedUploadRows = this.records
      .filter((r) => !this.matchedRecordIds.has(r.id))
      .map((r) => ({
        id: r.id,
        storeCode: r.storeCode,
        storeName: r.storeName,
        region: r.region,
        latitude: r.latitude,
        longitude: r.longitude,
      }));

    return {
      hasLocations: this.records.length > 0,
      fileName: this.fileName || null,
      uploadedAt: this.uploadedAt || null,
      totalRows: this.totalRows,
      validRows: this.validRows,
      invalidRows: this.invalidRows,
      matchedSalesStoreCount: this.coordByStoreKey.size,
      totalSalesStoreCount: salesStores.length,
      missingSalesStores,
      unmatchedUploadRows,
    };
  }

  buildTemplateCsv(): string {
    const salesStores = analyticsStore.getAllStoreRefs();
    const header = ['Store Code', 'Store Name', 'Region', 'Latitude', 'Longitude'].join(',');
    if (salesStores.length === 0) {
      return [
        header,
        ['83135', 'ANNA NAGAR', 'Chennai', '13.0850', '80.2101'].map(csvCell).join(','),
        ['83136', 'ASHOK NAGAR', 'Chennai', '13.0373', '80.2123'].map(csvCell).join(','),
      ].join('\n');
    }
    this.ensureMatched();
    const lines = salesStores.map((st) => {
      const existing = this.coordByStoreKey.get(st.storeKey);
      return [
        st.storeCode,
        st.storeName,
        st.region,
        existing ? existing.latitude : '',
        existing ? existing.longitude : '',
      ]
        .map(csvCell)
        .join(',');
    });
    return [header, ...lines].join('\n');
  }
}

export const mapStore = new MapStore();
