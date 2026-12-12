import { describe, expect, test } from 'vitest';
import { EXAMPLE_INPUT, submittedInput } from '../src/components/input/BirthForm';
import { loadCore, solarToLunarDate } from '../src/lib/calendar';
import { analyze, analyzeCompatibility, birthTimeSnapshot, createReportReplaySession } from '../src/lib/core';
import { createReportStore, REPORT_STORE_KEY } from '../src/lib/store';
import {
  calendarLabel, formToInput, initialState, pickAccuracy, pickClock, pickSlot, placeLabel, timeLabel,
} from '../src/model/birthInput';
import { chartCandidates, proposedTime } from '../src/model/chartCandidates';
import type { BirthInput } from '../src/model/types';

const exact: BirthInput = { ...EXAMPLE_INPUT, name: 'Synthetic A', hour: 16, minute: 0, timeAccuracy: 'exact' };
const slot: BirthInput = { ...exact, timeAccuracy: 'approx1h' };
const unknown: BirthInput = { ...exact, timeKnown: false, timeAccuracy: 'unknown', hour: 12 };
const local: BirthInput = {
  ...exact, cityId: undefined, birthplace: { label: 'Synthetic', lat: 35, lng: 139, timezone: 'Asia/Tokyo' },
  ziHourConvention: 'early', useTrueSolarTime: false,
};

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

describe('one contract for both the single form and each side of a pair', () => {
  test('changing 14:25 to 申 resets the clock and checks the whole branch', () => {
    const start = initialState({ ...exact, hour: 14, minute: 25 });
    const next = { ...start, ...pickSlot({ hour: 16, timeKnown: true }) };
    expect(next.clock).toBe('');
    expect(submittedInput(next)).toEqual(slot);
    expect(timeLabel(slot)).toContain('申時');
    expect(timeLabel(slot)).not.toContain('16:00');
    expect(timeLabel(exact)).toContain('16:00（精確）');
  });

  test.each(['exact', 'approx15m'] as const)('clearing %s never creates a precise representative time', accuracy => {
    const start = initialState({ ...slot, timeAccuracy: accuracy, hour: 15, minute: 45 });
    const next = { ...start, ...pickClock(start, '') };
    expect(submittedInput(next)).toEqual(slot);
    expect(formToInput({ ...next, accuracy })).toEqual(slot);
    expect(() => submittedInput({ ...next, accuracy })).toThrow('請填寫出生時刻');
    expect(() => submittedInput({ ...next, clock: '24:00' })).toThrow('出生時刻');
  });

  test('unknown never silently becomes noon, 子 or the last selected time', () => {
    const start = initialState(exact);
    const blank = { ...start, ...pickAccuracy(start, 'unknown') };
    expect(submittedInput(blank)).toEqual(unknown);
    expect(timeLabel(unknown)).not.toMatch(/12:00|午時/);
    expect(() => submittedInput({ ...blank, ...pickAccuracy(blank, 'approx1h') })).toThrow('請選擇出生時辰');
    const restored = { ...blank, ...pickClock(blank, '23:30') };
    expect(restored.time).toEqual({ hour: 0, timeKnown: true });
    expect(submittedInput(restored)).toMatchObject({ hour: 23, minute: 30, timeAccuracy: 'exact' });
    expect(submittedInput({ ...restored, ...pickClock(restored, '') })).toMatchObject({ hour: 0, minute: 0, timeAccuracy: 'approx1h' });
  });

  test('legacy ±1h clocks keep their actual minute until the user explicitly picks a new slot', () => {
    const old = { ...slot, hour: 15, minute: 48 };
    expect(submittedInput(initialState(old))).toEqual(old);
    expect(timeLabel(old)).toContain('15:48');
    expect(initialState({ ...slot, timeAccuracy: undefined }).accuracy).toBe('approx1h');
  });

  test('exact, slot and unknown lead to distinct real snapshots and the expected candidates', () => {
    const a = analyze(exact), b = analyze(slot), c = analyze(unknown);
    expect(chartCandidates(a.replay!.snapshot)).toEqual([]);
    expect(chartCandidates(b.replay!.snapshot).map(x => x.label)).toEqual(['八字｜時辰交界', '紫微｜時辰交界']);
    expect(c.replay!.spec.identity.input.time).toBeNull();
    expect(c.replay!.snapshot.natal.bazi.status).not.toBe('computed');
    expect(c.replay!.snapshot.natal.ziwei.status).not.toBe('computed');
    expect(new Set([a, b, c].map(r => r.calculation!.snapshotId)).size).toBe(3);
    expect(new Set([a, b, c].map(r => r.calculation!.specHash)).size).toBe(3);
    expect(createReportReplaySession(JSON.parse(JSON.stringify(b))).calculation).toEqual(b.calculation);
  });

  test('lunar provenance is separate from calculation identity; two people retain independent options', async () => {
    await loadCore();
    const lunar: BirthInput = { ...slot, calendarType: 'lunar', lunarInput: solarToLunarDate(slot) };
    const report = analyze(lunar);
    expect(report.intake).toMatchObject(lunar);
    expect(calendarLabel(report.intake!)).toContain('農曆');
    expect(report.calculation).toEqual(analyze(slot).calculation);
    expect(() => analyze({ ...lunar, day: 6 })).toThrow('農曆與國曆日期不一致');
    const pair = analyzeCompatibility(lunar, local);
    expect(pair.people[0].input).toMatchObject(lunar);
    expect(pair.people[1].input).toMatchObject({ birthplace: local.birthplace, ziHourConvention: 'early', useTrueSolarTime: false });
    expect(pair.people[1].input.cityId).toBeUndefined();
    expect(placeLabel(pair.people[1].input)).toContain('Asia/Tokyo');
    const store = createReportStore(memory());
    store.saveCompatibility(pair.people[0].input, pair.people[1].input);
    const { first, second } = store.getLastCompatibility()!;
    expect(submittedInput(initialState(first))).toMatchObject(lunar);
    expect(submittedInput(initialState(second))).toEqual(local);
  });

  test('history keys include precision, calendar, time zone and calculation choices; read is non-destructive', async () => {
    await loadCore();
    const storage = memory();
    const old = JSON.stringify([{ input: exact, asOf: '2026-01-01', fingerprint: 'old' }]);
    storage.setItem(REPORT_STORE_KEY, old);
    const store = createReportStore(storage);
    expect(store.getRecent()).toHaveLength(1);
    expect(storage.getItem(REPORT_STORE_KEY)).toBe(old);
    const cases: BirthInput[] = [
      exact, slot, { ...exact, timeAccuracy: 'approx15m' }, { ...exact, calendarType: 'lunar', lunarInput: solarToLunarDate(exact) },
      { ...exact, useTrueSolarTime: false }, { ...exact, ziHourConvention: 'early' }, local,
      { ...local, birthplace: { ...local.birthplace!, timezone: 'Asia/Taipei' } },
    ];
    for (const input of cases) expect(store.save(input)).toBe(true);
    expect(new Set(store.getRecent().map(r => r.fingerprint)).size).toBe(8);
    store.save({ ...unknown, hour: 22, minute: 30 });
    store.save(unknown);
    expect(store.getRecent().filter(r => !r.input.timeKnown)).toHaveLength(1);
  });

  test('hypothetical clocks retain the recorded conventions and fixed birthplace', () => {
    const base = analyze(local);
    const input = proposedTime(base.replay!, '23:05');
    const chosen = birthTimeSnapshot(input, base.asOf);
    expect(chosen.identity.input).toMatchObject({ time: '23:05', timeAccuracy: 'exact', timezone: 'Asia/Tokyo', lat: 35, lng: 139 });
    expect(chosen.identity.settings).toEqual(base.replay!.snapshot.identity.settings);
    expect(base.replay!.snapshot.identity.input.time).toBe('16:00');
  });

  test('DST gaps and repeated times show the same confirmation notices for single and paired reports', () => {
    const gap = { ...exact, year: 1974, month: 4, day: 1, hour: 0, minute: 30 };
    const fold = { ...exact, year: 1974, month: 9, day: 30, hour: 23, minute: 30 };
    const pair = analyzeCompatibility(gap, fold);
    expect(pair.people[0].timeNotice).toContain('順延 60 分鐘');
    expect(pair.people[1].timeNotice).toContain('較早');
    expect(analyze(gap).timeNotice).toContain(pair.people[0].timeNotice!);
    expect(analyze(fold).timeNotice).toContain(pair.people[1].timeNotice!);
  });

  test('true-solar, Zi and seasonal boundaries are checked against the selected convention', () => {
    const moment = { ...exact, hour: 14, minute: 50 };
    const civil = analyze({ ...moment, useTrueSolarTime: false });
    const solar = analyze({ ...moment, useTrueSolarTime: true });
    expect(chartCandidates(solar.replay!.snapshot).map(c => c.label)).toContain('紫微｜改用出生地的民用時間');
    expect(chartCandidates(civil.replay!.snapshot)).toEqual([]);
    const zi = { ...exact, hour: 23, minute: 30, useTrueSolarTime: false };
    expect(analyze({ ...zi, ziHourConvention: 'early' }).calculation!.specHash)
      .not.toBe(analyze({ ...zi, ziHourConvention: 'late' }).calculation!.specHash);
    const jie = analyze({ ...exact, year: 2026, month: 2, day: 4, hour: 4, minute: 10, timeAccuracy: 'approx15m' });
    expect(chartCandidates(jie.replay!.snapshot).map(c => c.label)).toContain('八字｜交節交界');
  });
});
