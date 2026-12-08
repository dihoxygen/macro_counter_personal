import type { DayKey } from './types';

/** A goal from `effectiveFrom` on: the protein goal carries `grams`, the calorie goal `kcal` (feature 008). */
export interface GoalRecord {
  effectiveFrom: DayKey;
  grams?: number | null;
  kcal?: number | null;
}

export type GoalField = 'grams' | 'kcal';

/**
 * The goal on a day: the record with the largest effectiveFrom ≤ day, read in the unit `field` names.
 * Null when none applies yet or the goal was cleared (FR-020). Day keys compare as strings.
 */
export function goalForDay(history: readonly GoalRecord[], dayKey: DayKey, field: GoalField): number | null {
  let best: GoalRecord | null = null;
  for (const record of history) {
    if (record.effectiveFrom <= dayKey && (best === null || record.effectiveFrom > best.effectiveFrom)) {
      best = record;
    }
  }
  return best?.[field] ?? null;
}
