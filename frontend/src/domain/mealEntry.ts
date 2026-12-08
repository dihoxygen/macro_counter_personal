import type { NewEntry } from '../data/repositories';
import { toDayKey } from './days';
import { categoryForTime } from './meals';
import { scaleMacros } from './nutrition/scale';
import { assertMacros, assertNonNegative } from './nutrition/validate';
import {
  MAX_MEAL_ITEMS,
  type Macros,
  type MealCategory,
  type MealItem,
  type Quantity,
} from './types';

// Feature 009: a meal's default name, and the list of foods the manual form builds before saving (contracts §2).

const MAX_NAME = 120;

/**
 * The name a meal gets unless the user gives one: its foods' names in order, joined by ", ", cut to 120 characters
 * with an ellipsis (research R5). A one-food meal is named after its food, as an entry always was.
 */
export function defaultMealName(items: readonly { name: string }[]): string {
  if (items.length === 0) throw new RangeError('A meal has at least one food');
  const joined = items.map((item) => item.name.trim()).join(', ');
  return joined.length <= MAX_NAME ? joined : `${joined.slice(0, MAX_NAME - 1)}…`;
}

/** A meal's name: the one the user typed, trimmed, or the default when they typed none. */
export function mealName(typed: string | undefined, items: readonly { name: string }[]): string {
  const name = typed?.trim() ?? '';
  return name === '' ? defaultMealName(items) : name;
}

export interface ManualFood {
  name: string;
  quantity: Quantity;
  macros: Macros;
}

export interface ManualMeal {
  foods: readonly ManualFood[];
}

export const emptyManualMeal: ManualMeal = { foods: [] };

/** The message shown for a 31st food (contracts §2). */
export const TOO_MANY_FOODS = 'A meal can hold up to 30 foods.';

function checked(food: ManualFood): ManualFood {
  if (food.name.trim() === '') throw new RangeError('name is required');
  assertMacros(food.macros);
  assertNonNegative(food.quantity.amount, 'amount');
  return { ...food, name: food.name.trim() };
}

function at(meal: ManualMeal, index: number): void {
  if (index < 0 || index >= meal.foods.length) throw new RangeError(`no food at index ${index}`);
}

export function addManualFood(meal: ManualMeal, food: ManualFood): ManualMeal {
  if (meal.foods.length >= MAX_MEAL_ITEMS) throw new RangeError(TOO_MANY_FOODS);
  return { foods: [...meal.foods, checked(food)] };
}

export function removeManualFood(meal: ManualMeal, index: number): ManualMeal {
  at(meal, index);
  return { foods: meal.foods.filter((_, i) => i !== index) };
}

export function editManualFood(meal: ManualMeal, index: number, food: ManualFood): ManualMeal {
  at(meal, index);
  const next = checked(food);
  return { foods: meal.foods.map((existing, i) => (i === index ? next : existing)) };
}

/** One manual entry holding every food, in the order they were added. */
export function toManualMealEntry(
  meal: ManualMeal,
  { mealCategory, now, name }: { mealCategory: MealCategory; now: Date; name?: string },
): NewEntry {
  return {
    name: mealName(name, meal.foods),
    dayKey: toDayKey(now),
    loggedAt: now.toISOString(),
    mealCategory,
    items: meal.foods.map((food) => ({ ...food, source: 'manual', savedFoodId: null })),
  };
}

const normalize = (name: string) => name.trim().toLowerCase();

/**
 * Identifies a distinct meal for the recent meals list (research R6): its normalized name, then each food's
 * normalized name, amount and unit, in order. JSON keeps a separator typed inside a name from faking another meal.
 */
export function mealSignature(meal: { name: string; items: readonly MealItem[] }): string {
  return JSON.stringify([
    normalize(meal.name),
    ...meal.items.map((item) => [normalize(item.name), item.quantity.amount, item.quantity.unit]),
  ]);
}

export interface ReAddEdits {
  /** The meal it goes in; the time of day decides when none was picked. */
  mealCategory?: MealCategory;
  /** Indexes into the source's items of the foods left out. */
  removed?: readonly number[];
  /** New amounts by index into the source's items, in each food's own unit. */
  amounts?: Readonly<Record<number, number>>;
}

function copyItem(item: MealItem): MealItem {
  return { ...item, quantity: { ...item.quantity }, macros: { ...item.macros } };
}

function withAmount(item: MealItem, amount: number): MealItem {
  assertNonNegative(amount, 'amount');
  const quantity = { amount, unit: item.quantity.unit };
  // A food logged with no amount has nothing to scale from: it keeps its values (scaleMacros refuses 0).
  const macros =
    item.quantity.amount === 0
      ? { ...item.macros }
      : scaleMacros(item.macros, item.quantity, quantity);
  return { ...item, quantity, macros };
}

/**
 * A new, independent copy of a logged meal on today (research R7, FR-013 to FR-016). Each food keeps its source
 * and saved food: the values were confirmed when it was first logged. A default name follows removed foods; a
 * name the user gave is kept.
 */
export function reAddMeal(
  source: { name: string; items: readonly MealItem[] },
  edits: ReAddEdits,
  now: Date,
): NewEntry {
  const removed = new Set(edits.removed ?? []);
  const amounts = edits.amounts ?? {};
  for (const index of [...removed, ...Object.keys(amounts).map(Number)]) {
    if (!Number.isInteger(index) || index < 0 || index >= source.items.length) {
      throw new RangeError(`no food at index ${index}`);
    }
  }
  const items = source.items.flatMap((item, index) => {
    if (removed.has(index)) return [];
    const amount = amounts[index];
    return [amount === undefined ? copyItem(item) : withAmount(item, amount)];
  });
  if (items.length === 0) throw new RangeError('A meal has at least one food');
  const named = source.name !== defaultMealName(source.items);
  return {
    name: named ? source.name : defaultMealName(items),
    items,
    dayKey: toDayKey(now),
    loggedAt: now.toISOString(),
    mealCategory: edits.mealCategory ?? categoryForTime(now),
  };
}
