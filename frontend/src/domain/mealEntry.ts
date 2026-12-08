import type { NewEntry } from '../data/repositories';
import { toDayKey } from './days';
import { assertMacros, assertNonNegative } from './nutrition/validate';
import { MAX_MEAL_ITEMS, type Macros, type MealCategory, type Quantity } from './types';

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
