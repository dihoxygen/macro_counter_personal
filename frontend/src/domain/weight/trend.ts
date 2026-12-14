import { daysBefore } from '../days';
import type { DayKey } from '../types';
import { toKg, type Weight } from './units';

// The weight trend on Trends (feature 011, research R6). Pure, in kg at full precision; rounding is for display only.

/** What the trend needs of a weigh-in. A stored WeighIn fits. */
export interface WeighInReading {
  dayKey: DayKey;
  weight: Weight;
}

export interface TrendPoint {
  dayKey: DayKey;
  kg: number;
}

export interface WeightSummary {
  rangeDays: number;
  firstKg: number;
  lastKg: number;
  changeKg: number | null;
}

export interface WeightTrend<T extends WeighInReading = WeighInReading> {
  /** The most recent weigh-in, even from before the range. */
  latest: T | null;
  /** The 7-day average at the latest weigh-in; null until there are 3 weigh-ins. */
  averageKg: number | null;
  /** The 7-day average at the range's last weigh-in minus that at its first; null with fewer than 2 in range. */
  changeKg: number | null;
  /** One a weigh-in in range. */
  dots: TrendPoint[];
  /** The 7-day average at each weigh-in in range, broken where weigh-ins are more than 7 days apart. */
  lineSegments: TrendPoint[][];
  summary: WeightSummary | null;
}

const AVERAGE_DAYS = 7;
/** The average line and the average stat need this many weigh-ins in all, so one reading is not called a trend. */
const MIN_FOR_AVERAGE = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(dayKey: DayKey): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  const time = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Number.NaN;
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== dayKey) {
    throw new RangeError(`not a day key: ${dayKey}`);
  }
  return time / DAY_MS;
}

interface Reading<T> {
  source: T;
  dayKey: DayKey;
  day: number;
  kg: number;
}

function readingsOf<T extends WeighInReading>(weighIns: readonly T[]): Reading<T>[] {
  return weighIns
    .map((w) => ({ source: w, dayKey: w.dayKey, day: dayNumber(w.dayKey), kg: toKg(w.weight) }))
    .sort((a, b) => a.day - b.day);
}

function averageAt(readings: readonly Reading<unknown>[], day: number): number | null {
  const window = readings.filter((r) => r.day <= day && r.day > day - AVERAGE_DAYS);
  return window.length === 0 ? null : window.reduce((sum, r) => sum + r.kg, 0) / window.length;
}

/** The mean of the weigh-ins in the 7 days ending on `dayKey`, both ends included. Days without one do not count. */
export function sevenDayAverageKg(
  weighIns: readonly WeighInReading[],
  dayKey: DayKey,
): number | null {
  return averageAt(readingsOf(weighIns), dayNumber(dayKey));
}

/** Each weigh-in, oldest day first, with its change from the one before; none for the oldest. In kg. */
export function weighInDeltas<T extends WeighInReading>(
  weighIns: readonly T[],
): { item: T; deltaKg: number | null }[] {
  return readingsOf(weighIns).map((r, i, all) => ({
    item: r.source,
    deltaKg: i === 0 ? null : r.kg - all[i - 1]!.kg,
  }));
}

/** Everything the Weight card and chart show for the range of `rangeDays` ending on `today`. */
export function weightTrend<T extends WeighInReading>(
  weighIns: readonly T[],
  today: DayKey,
  rangeDays: number,
): WeightTrend<T> {
  if (!Number.isInteger(rangeDays) || rangeDays < 1)
    throw new RangeError(`not a range: ${rangeDays}`);
  const readings = readingsOf(weighIns);
  const end = dayNumber(today);
  const start = dayNumber(daysBefore(today, rangeDays - 1));
  const inRange = readings.filter((r) => r.day >= start && r.day <= end);
  const last = readings.at(-1);
  const enough = readings.length >= MIN_FOR_AVERAGE;

  const points = inRange.map((r) => ({ dayKey: r.dayKey, kg: averageAt(readings, r.day)! }));
  const lineSegments: TrendPoint[][] = [];
  if (enough) {
    inRange.forEach((r, i) => {
      if (i === 0 || r.day - inRange[i - 1]!.day > AVERAGE_DAYS) lineSegments.push([]);
      lineSegments.at(-1)!.push(points[i]!);
    });
  }

  const changeKg = inRange.length >= 2 ? points.at(-1)!.kg - points[0]!.kg : null;
  return {
    latest: last?.source ?? null,
    averageKg: enough ? averageAt(readings, last!.day) : null,
    changeKg,
    dots: inRange.map((r) => ({ dayKey: r.dayKey, kg: r.kg })),
    lineSegments,
    summary:
      inRange.length === 0
        ? null
        : { rangeDays, firstKg: inRange[0]!.kg, lastKg: inRange.at(-1)!.kg, changeKg },
  };
}
