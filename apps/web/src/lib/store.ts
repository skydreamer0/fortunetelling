/** Browser-only persistence for recent queries. No report data leaves the device. */

import { accuracyOf } from '../model/birthInput';
import { cityById, DEFAULT_CITY_ID } from './cities';
import type { BirthInput, TimeAccuracy } from '../model/types';

export const REPORT_STORE_KEY = 'fortunetelling:queries:v1';
export const COMPATIBILITY_STORE_KEY = 'fortunetelling:compatibility:v1';
export const MAX_RECENT_QUERIES = 8;

export interface RecentQuery {
  fingerprint: string;
  savedAt: string;
  asOf: string | null;
  input: BirthInput;
}

const TIME_ACCURACIES: readonly TimeAccuracy[] = ['exact', 'approx15m', 'approx1h', 'unknown'];

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function normalizeInput(input: Partial<BirthInput> = {}): BirthInput {
  const hour = Number(input.hour);
  const minute = Number(input.minute ?? 0);
  const known = input.timeKnown !== false && input.timeAccuracy !== 'unknown' && input.hour != null
    && Number.isInteger(hour) && hour >= 0 && hour < 24 && Number.isInteger(minute) && minute >= 0 && minute < 60;
  const accuracy = known ? input.timeAccuracy : 'unknown';
  const lunar = input.calendarType === 'lunar' && input.lunarInput;
  const place = input.birthplace;
  const birthplace = place && typeof place.label === 'string' && typeof place.timezone === 'string'
    && Number.isFinite(place.lat) && Math.abs(place.lat) <= 90 && Number.isFinite(place.lng) && Math.abs(place.lng) <= 180
    ? { label: place.label, lat: place.lat, lng: place.lng, timezone: place.timezone } : undefined;
  const city = cityById(input.cityId);
  return {
    name: typeof input.name === 'string' ? input.name.slice(0, 120) : '',
    year: Number(input.year),
    month: Number(input.month),
    day: Number(input.day),
    hour: known ? hour : 12,
    minute: known ? minute : 0,
    timeKnown: known,
    gender: input.gender === 'female' ? 'female' : 'male',
    calendarType: input.calendarType === 'lunar' ? 'lunar' : 'solar',
    ...(lunar ? { lunarInput: { year: Number(lunar.year), month: Number(lunar.month), day: Number(lunar.day), isLeap: lunar.isLeap === true } } : {}),
    ...(city && (!birthplace || (city.lat === birthplace.lat && city.lng === birthplace.lng && city.timezone === birthplace.timezone))
      ? { cityId: city.id } : {}),
    ...(birthplace ? { birthplace } : {}),
    ...(typeof input.useTrueSolarTime === 'boolean' ? { useTrueSolarTime: input.useTrueSolarTime } : {}),
    ...(input.ziHourConvention === 'early' || input.ziHourConvention === 'late' ? { ziHourConvention: input.ziHourConvention } : {}),
    ...(accuracy && TIME_ACCURACIES.includes(accuracy) ? { timeAccuracy: accuracy } : {}),
  };
}

// Query identity keeps the source calendar; the calculation snapshot deliberately
// uses the converted civil date. The latest asOf replaces only the same query.
function queryFingerprint(input: BirthInput): string {
  const place = input.birthplace ?? cityById(input.cityId ?? DEFAULT_CITY_ID);
  return JSON.stringify([
    input.name, input.gender, input.year, input.month, input.day, input.calendarType, input.lunarInput,
    input.timeKnown ? [input.hour, input.minute, accuracyOf(input)] : null,
    input.cityId ?? (input.birthplace ? input.birthplace.label : DEFAULT_CITY_ID), place?.lat, place?.lng, place?.timezone,
    input.useTrueSolarTime ?? true, input.ziHourConvention ?? 'late',
  ]);
}

function isUsable(input: BirthInput): boolean {
  return Number.isInteger(input.year) && Number.isInteger(input.month) && Number.isInteger(input.day);
}

export function safeLocalStorage(): KeyValueStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function createReportStore(storage: KeyValueStorage | undefined = safeLocalStorage()) {
  function read(): RecentQuery[] {
    try {
      const parsed = JSON.parse(storage?.getItem(REPORT_STORE_KEY) ?? '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(item => {
          const input = normalizeInput(item.input);
          // Interpret legacy keys in memory only, without rewriting an archive on read.
          return { ...item, input, fingerprint: queryFingerprint(input) };
        })
        .filter(item => isUsable(item.input))
        .slice(0, MAX_RECENT_QUERIES);
    } catch {
      return [];
    }
  }

  function write(items: RecentQuery[]): boolean {
    try {
      storage?.setItem(REPORT_STORE_KEY, JSON.stringify(items.slice(0, MAX_RECENT_QUERIES)));
      return true;
    } catch {
      return false;
    }
  }

  return {
    getRecent: read,
    getLastInput(): BirthInput | null {
      return read()[0]?.input ?? null;
    },
    save(input: Partial<BirthInput>, { asOf = null }: { asOf?: string | null } = {}): boolean {
      const normalized = normalizeInput(input);
      if (!isUsable(normalized)) return false;
      const fingerprint = queryFingerprint(normalized);
      const next = read().filter(item => item.fingerprint !== fingerprint);
      next.unshift({ fingerprint, savedAt: new Date().toISOString(), asOf, input: normalized });
      return write(next);
    },
    getLastCompatibility(): { first: BirthInput; second: BirthInput } | null {
      try {
        const parsed = JSON.parse(storage?.getItem(COMPATIBILITY_STORE_KEY) ?? 'null');
        if (!parsed?.first || !parsed?.second) return null;
        const first = normalizeInput(parsed.first);
        const second = normalizeInput(parsed.second);
        return isUsable(first) && isUsable(second) ? { first, second } : null;
      } catch {
        return null;
      }
    },
    saveCompatibility(first: Partial<BirthInput>, second: Partial<BirthInput>): boolean {
      const pair = { first: normalizeInput(first), second: normalizeInput(second) };
      if (!isUsable(pair.first) || !isUsable(pair.second)) return false;
      try {
        storage?.setItem(COMPATIBILITY_STORE_KEY, JSON.stringify(pair));
        return true;
      } catch {
        return false;
      }
    },
    clear(): boolean {
      try {
        storage?.removeItem(REPORT_STORE_KEY);
        storage?.removeItem(COMPATIBILITY_STORE_KEY);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export type ReportStore = ReturnType<typeof createReportStore>;
