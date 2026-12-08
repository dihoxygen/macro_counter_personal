import { entryTotal, sumMacros } from './nutrition/totals';
import type { Macros, MealCategory, MealItem } from './types';

export const MEAL_LABELS: Record<MealCategory, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snacks: 'Snacks',
};

export const UNCATEGORIZED_LABEL = 'Uncategorized';

/** The order of the day (FR-023). Null, for entries from before categories existed, comes last. */
const GROUP_ORDER: readonly (MealCategory | null)[] = [
  'breakfast',
  'lunch',
  'dinner',
  'snacks',
  null,
];

export const MEAL_CATEGORIES = GROUP_ORDER.filter((category) => category !== null);

/** Where each meal's window starts, in local hours (009 FR-024). Snacks covers the night, 22:00 to 4:00. */
const WINDOWS: readonly { start: number; category: MealCategory }[] = [
  { start: 4, category: 'breakfast' },
  { start: 11, category: 'lunch' },
  { start: 16, category: 'dinner' },
  { start: 22, category: 'snacks' },
];

/**
 * The meal a new entry is pre-filled with, from the device's local time (FR-021): Breakfast [4, 11), Lunch
 * [11, 16), Dinner [16, 22), Snacks otherwise (feature 009 FR-024, so a 3:30 pm lunch is Lunch).
 */
export function categoryForTime(date: Date): MealCategory {
  const hour = date.getHours();
  return [...WINDOWS].reverse().find((window) => hour >= window.start)?.category ?? 'snacks';
}

/** When the next meal window starts after `now`, in local time, so a default can move on (009 FR-026). */
export function nextMealBoundary(now: Date): Date {
  const next = WINDOWS.find((window) => now.getHours() < window.start);
  const boundary = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    next?.start ?? WINDOWS[0]!.start,
  );
  if (!next) boundary.setDate(boundary.getDate() + 1);
  return boundary;
}

export interface MealGroup<T> {
  category: MealCategory | null;
  label: string;
  entries: T[];
  subtotal: Macros;
}

/** A day's entries by meal, with a subtotal each. Empty meals are left out (FR-023). */
export function groupByCategory<
  T extends { mealCategory: MealCategory | null; items: readonly MealItem[] },
>(entries: readonly T[]): MealGroup<T>[] {
  return GROUP_ORDER.flatMap((category) => {
    const inMeal = entries.filter((entry) => entry.mealCategory === category);
    if (inMeal.length === 0) return [];
    const label = category === null ? UNCATEGORIZED_LABEL : MEAL_LABELS[category];
    return [{ category, label, entries: inMeal, subtotal: sumMacros(inMeal.map(entryTotal)) }];
  });
}
