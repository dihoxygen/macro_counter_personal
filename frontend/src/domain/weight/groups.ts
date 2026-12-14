import type { DayKey } from '../types';

export interface MonthGroup<T> {
  /** YYYY-MM */
  month: string;
  /** Newest day first. */
  items: T[];
}

/** By calendar month, newest month first (the Weigh-ins screen, feature 011). */
export function groupByMonth<T extends { dayKey: DayKey }>(items: readonly T[]): MonthGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => b.dayKey.localeCompare(a.dayKey))) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dayKey))
      throw new RangeError(`not a day key: ${item.dayKey}`);
    const month = item.dayKey.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), item]);
  }
  return [...groups].map(([month, grouped]) => ({ month, items: grouped }));
}
