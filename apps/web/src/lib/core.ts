/** Typed bridge to `@fortune/core` — the only place the UI calls the calculation library. */

import * as core from '@fortune/core';
import type { BirthInput, CompatibilityResult, LunarInput, Report } from '../model/types';

type YMD = { year: number; month: number; day: number };

/**
 * Keep presentation metadata separate from Report8.input. The latter is a strict
 * legacy replay anchor; appending web fields there breaks questions and backtests.
 * Use the effective clock, location and settings, not current UI defaults.
 */
function recordedInput(input: BirthInput, spec: core.CalculationSpec): BirthInput {
  const { input: effective, settings } = spec.identity;
  const { cityId, birthplace } = spec.source.input;
  const city = cityId ? core.findCity(cityId) : null;
  const [year, month, day] = effective.date.split('-').map(Number);
  const [hour, minute] = effective.time?.split(':').map(Number) ?? [12, 0];
  const lunar = input.calendarType === 'lunar' ? input.lunarInput : undefined;
  if (lunar && core.lunarToSolarDate(lunar).iso !== effective.date) throw new Error('農曆與國曆日期不一致，請重新確認。');
  const label = birthplace?.label ?? (city ? core.cityToBirthplace(city).label : core.DEFAULT_BIRTHPLACE.label);
  return {
    name: effective.name, gender: effective.gender, year, month, day, hour, minute,
    timeKnown: effective.time !== null, timeAccuracy: effective.timeAccuracy,
    calendarType: input.calendarType,
    ...(lunar ? { lunarInput: { year: lunar.year, month: lunar.month, day: lunar.day, isLeap: lunar.isLeap } } : {}),
    ...(city && city.lat === effective.lat && city.lng === effective.lng && city.timezone === effective.timezone
      ? { cityId: city.id } : {}),
    birthplace: { label, lat: effective.lat, lng: effective.lng, timezone: effective.timezone },
    useTrueSolarTime: settings.bazi.clock === 'trueSolar', ziHourConvention: settings.bazi.ziHourConvention,
  };
}

export function analyze(input: BirthInput): Report {
  const report = core.analyzeReplayReport(input);
  const dst = report.timeContext.flags.find(flag => flag.code === 'dst_gap' || flag.code === 'dst_overlap');
  // Preserve the object identity of the live, snapshot-bound replay session.
  return Object.assign(report, {
    intake: recordedInput(input, report.replay.spec), ...(dst ? { timeNotice: dst.detail } : {}),
  }) as unknown as Report;
}

/** Reuse the current replay path for an in-memory birth-time hypothesis. */
export const birthTimeSnapshot = (input: Parameters<typeof core.analyzeReplayReport>[0], asOf: string) =>
  core.analyzeReplayReport(input, { asOf }).replay.snapshot;

export function analyzeCompatibility(first: BirthInput, second: BirthInput): CompatibilityResult {
  // Compatibility v1 only echoes legacy birth fields. Resolve the same two
  // specs for display without building two additional reports or natal charts.
  const result = core.analyzeCompatibility(first, second) as unknown as CompatibilityResult;
  result.people[0].input = { ...result.people[0].input, ...recordedInput(first, core.createCalculationSpec(first)) };
  result.people[1].input = { ...result.people[1].input, ...recordedInput(second, core.createCalculationSpec(second)) };
  return result;
}

export { createReportReplaySession } from '@fortune/core';
export type { ReportCalculation, ReplayReport } from '@fortune/core';

// V4 life events + backtesting: pure core functions, re-exported so components keep one bridge.
export {
  BACKTEST_METHOD, INSUFFICIENT_SAMPLE, LIFE_EVENT_CATEGORIES, LIFE_EVENT_CATEGORY_LABELS,
  buildBacktestTimeline, hashString, proposeWeights, runBacktest, suggestedDomains, validateLifeEvent,
} from '@fortune/core';
export type {
  BacktestGroup, BacktestMetrics, BacktestResult, BacktestTimeline, LifeEvent, LifeEventCategory, TimeContext,
} from '@fortune/core';

// V5 Question Engine (deterministic, no AI) + the timeline it reads month signals from.
export { answerQuestionV4, answerQuestion, buildTimeline, buildTimelineCooperatively, TimelineEnvironmentChangedError, getQuestionCategory, listQuestionCategories, TIMELINE_SYSTEMS } from '@fortune/core';
export type { QuestionAnswerV4, QuestionAnswer, QuestionRange, Signal as CoreSignal, SignalWindow, TimelineOptions } from '@fortune/core';

// 短訊號編號（sig_ + 8 位）：輸出可縮短，輸入接受完整編號或 ≥ 8 位前綴（前綴要唯一才解析）。
export { resolveSignalId, shortSignalId } from '@fortune/core';
export { directionalVotes, evidenceMatchesContext, validAgreementThresholds } from '@fortune/core';
export type { DirectionalEvidence } from '@fortune/core';
export type { SignalIdResolution } from '@fortune/core';

// M4-02: `.fortune.json` profile file (shared with the local MCP server).
export {
  PROFILE_FILE_EXTENSION, PROFILE_ID_RE, chartFingerprint, createProfileFile, createProfileFileV2, validateProfileSettings, isValidProfileId, serializeProfileFile,
} from '@fortune/core';
export type { BirthProfile } from '@fortune/core';

// 歷史時區不確定的警告文字，與各計算器共用同一份。
export const HISTORICAL_ZONE_WARNING_TEXT: string = core.HISTORICAL_ZONE_WARNING_TEXT;

export const parseIsoDate =(value: string): YMD => core.parseIsoDate(value);
export const toIsoDate = (date: YMD): string => core.toIsoDate(date);
export const solarToLunarDate = (date: YMD): LunarInput => core.solarToLunarDate(date);
export const lunarToSolarDate = (date: LunarInput): YMD & { iso: string } => core.lunarToSolarDate(date);
