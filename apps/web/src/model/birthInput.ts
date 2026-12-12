/** Shared, lightweight intake contract. Do not load the calculation bundle on the landing page. */
import { cityById, cityLabel, DEFAULT_CITY_ID } from '../lib/cities';
import { lunarToSolarDate, parseIsoDate, toIsoDate } from '../lib/calendar';
import type { BirthInput, Gender, LunarInput, TimeAccuracy } from './types';

export const SHICHEN: { hour: number; name: string; range: string }[] = [
  { hour: 0, name: '子', range: '23–01' }, { hour: 2, name: '丑', range: '01–03' },
  { hour: 4, name: '寅', range: '03–05' }, { hour: 6, name: '卯', range: '05–07' },
  { hour: 8, name: '辰', range: '07–09' }, { hour: 10, name: '巳', range: '09–11' },
  { hour: 12, name: '午', range: '11–13' }, { hour: 14, name: '未', range: '13–15' },
  { hour: 16, name: '申', range: '15–17' }, { hour: 18, name: '酉', range: '17–19' },
  { hour: 20, name: '戌', range: '19–21' }, { hour: 22, name: '亥', range: '21–23' },
];

export function representativeHour(hour = 12): number {
  if (hour >= 23 || hour < 1) return 0;
  return Math.floor((hour + 1) / 2) * 2;
}

export function shichenLabel(hour: number): string {
  const item = SHICHEN.find(entry => entry.hour === representativeHour(hour));
  return item ? `${item.name}時` : '';
}

type TimeFields = Pick<BirthInput, 'hour' | 'minute' | 'timeKnown' | 'timeAccuracy'>;
type Choices = Pick<BirthInput, 'birthplace' | 'useTrueSolarTime' | 'ziHourConvention'>;
export interface BirthFormState extends Choices {
  name: string;
  gender: Gender;
  calendar: 'solar' | 'lunar';
  solarDate: string;
  lunar: LunarInput | null;
  time: { hour: number; timeKnown: boolean };
  accuracy: TimeAccuracy;
  clock: string;
  cityId: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (input: TimeFields) => `${pad(input.hour)}:${pad(input.minute ?? 0)}`;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Legacy web records without accuracy were slot picks, not exact clock observations. */
export function accuracyOf(input: TimeFields): TimeAccuracy {
  return input.timeKnown === false ? 'unknown' : input.timeAccuracy ?? 'approx1h';
}

export function timeLabel(input: TimeFields): string {
  switch (accuracyOf(input)) {
    case 'unknown': return '時辰不確定';
    case 'exact': return `${clockOf(input)}（精確）`;
    case 'approx15m': return `${clockOf(input)}（±15 分鐘）`;
    case 'approx1h': return input.minute || input.hour !== representativeHour(input.hour)
      ? `${clockOf(input)}（±1 小時）` : `${shichenLabel(input.hour)}（只知時辰，±1 小時）`;
  }
}

export function calendarLabel(input: BirthInput): string {
  const l = input.lunarInput;
  const civil = `${input.year}.${pad(input.month)}.${pad(input.day)}`;
  return input.calendarType === 'lunar'
    ? `農曆${l ? ` ${l.year}.${l.isLeap ? '閏' : ''}${pad(l.month)}.${pad(l.day)}` : '輸入'}・國曆 ${civil}`
    : `國曆 ${civil}`;
}

export function placeLabel(input: BirthInput): string {
  const city = cityById(input.cityId);
  const place = input.birthplace;
  const zone = place?.timezone ?? city?.timezone;
  return [city ? cityLabel(city) : place?.label, zone].filter(Boolean).join('・');
}

export function conventionLabel(input: BirthInput): string {
  const clock = input.useTrueSolarTime === undefined ? '' : input.useTrueSolarTime ? '真太陽時' : '民用時間';
  const zi = !input.ziHourConvention ? '' : input.ziHourConvention === 'early' ? '子初換日（23:00）' : '午夜換日（00:00）';
  return [clock, zi].filter(Boolean).join('・');
}

export function initialState(input: BirthInput): BirthFormState {
  const accuracy = accuracyOf(input);
  const slot = representativeHour(input.hour);
  // A historical ±1 h clock may have had a real minute or a non-centre hour.
  // Show it as supplied; only a fresh slot choice may discard those minutes.
  const hasClock = accuracy !== 'unknown' && (accuracy !== 'approx1h' || input.minute !== 0 || input.hour !== slot);
  return {
    name: input.name, gender: input.gender, calendar: input.calendarType,
    solarDate: toIsoDate(input), lunar: input.lunarInput ?? null,
    time: { hour: slot, timeKnown: accuracy !== 'unknown' },
    accuracy, clock: hasClock ? clockOf(input) : '',
    cityId: input.cityId ?? (input.birthplace ? '' : DEFAULT_CITY_ID),
    birthplace: input.birthplace, useTrueSolarTime: input.useTrueSolarTime, ziHourConvention: input.ziHourConvention,
  };
}

export function pickSlot(time: BirthFormState['time']): Pick<BirthFormState, 'time' | 'accuracy' | 'clock'> {
  return { time: { ...time, hour: representativeHour(time.hour) }, accuracy: time.timeKnown ? 'approx1h' : 'unknown', clock: '' };
}

export function pickClock(state: BirthFormState, clock: string): Partial<BirthFormState> {
  if (!clock) return pickSlot(state.time);
  if (!CLOCK.test(clock)) return { clock };
  return {
    time: { hour: representativeHour(Number(clock.slice(0, 2))), timeKnown: true },
    accuracy: state.accuracy === 'approx15m' ? 'approx15m' : 'exact', clock,
  };
}

export function pickAccuracy(state: BirthFormState, accuracy: TimeAccuracy): Partial<BirthFormState> {
  if (accuracy === 'unknown') return pickSlot({ ...state.time, timeKnown: false });
  // Leaving "unknown" is not evidence of a particular branch or clock.
  return accuracy === 'approx1h' ? { accuracy, clock: '' } : { accuracy };
}

/** Convert only an actual observed clock into exact/±15m. A slot centre is never exact. */
export function formToInput(state: BirthFormState): BirthInput {
  if (state.calendar === 'lunar' && !state.lunar) throw new Error('請等農曆日期換算完成。');
  const date = state.calendar === 'lunar' && state.lunar ? lunarToSolarDate(state.lunar) : parseIsoDate(state.solarDate);
  const known = state.accuracy !== 'unknown' && (state.time.timeKnown || !!state.clock);
  const clock = known ? state.clock : '';
  if (clock && !CLOCK.test(clock)) throw new Error('請輸入有效的出生時刻。');
  return {
    name: state.name.trim(), year: date.year, month: date.month, day: date.day,
    // 12:00 is the legacy BirthData placeholder only; unknown becomes null in CalculationSpec.
    hour: clock ? Number(clock.slice(0, 2)) : known ? representativeHour(state.time.hour) : 12,
    minute: clock ? Number(clock.slice(3, 5)) : 0, timeKnown: known,
    timeAccuracy: !known ? 'unknown' : clock ? state.accuracy : 'approx1h',
    gender: state.gender, calendarType: state.calendar,
    ...(state.calendar === 'lunar' && state.lunar ? { lunarInput: { ...state.lunar } } : {}),
    ...(state.cityId ? { cityId: state.cityId } : {}),
    ...(state.birthplace ? { birthplace: { ...state.birthplace } } : {}),
    ...(state.useTrueSolarTime !== undefined ? { useTrueSolarTime: state.useTrueSolarTime } : {}),
    ...(state.ziHourConvention ? { ziHourConvention: state.ziHourConvention } : {}),
  };
}
