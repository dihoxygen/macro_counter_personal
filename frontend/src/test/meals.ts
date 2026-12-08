import type { SavedFood } from '../data/records';
import type { Macros, MealItem, Quantity, Source } from '../domain/types';

interface FlatFood {
  name: string;
  quantity: Quantity;
  macros: Macros;
  source: Source;
  savedFoodId: string | null;
}

/**
 * Test helper: a fixture written as one food (the pre-009 shape) as the one-item meal the app now stores. Keeps the
 * existing tests' values exactly as they were.
 */
export function oneItemMeal<T extends FlatFood>(
  flat: T,
): Omit<T, 'quantity' | 'macros' | 'source' | 'savedFoodId'> & { items: MealItem[] } {
  const { quantity, macros, source, savedFoodId, ...rest } = flat;
  return { ...rest, items: [{ name: flat.name, quantity, macros, source, savedFoodId }] };
}

/** Test helper: a meal's first food, the only one in a one-item meal. */
export function firstItem(meal: { items: readonly MealItem[] }): MealItem {
  const [first] = meal.items;
  if (!first) throw new Error('a meal has at least one food');
  return first;
}

/** Test helper: a patch that changes the only food of a one-item meal. */
export function foodPatch(
  meal: { items: readonly MealItem[] },
  changes: Partial<MealItem>,
): { items: MealItem[] } {
  return { items: [{ ...firstItem(meal), ...changes }] };
}

/**
 * Test helper: a one-item meal with its food changed, as `{ ...entry, macros }` read before meals. A new name renames
 * the meal too, as a one-food meal is named after its food.
 */
export function withFood<T extends { name: string; items: readonly MealItem[] }>(
  meal: T,
  changes: Partial<MealItem>,
): T {
  return { ...meal, name: changes.name ?? meal.name, items: [{ ...firstItem(meal), ...changes }] };
}

/**
 * Test helper: a one-item meal's food saved as a saved food, as confirming it does. Food fields given at the top level
 * (`{ ...meal, name: 'Egg', macros }`, as the pre-009 tests wrote them) override the food's own.
 */
export function saveFoodFrom(
  foods: { upsertFromItem(item: MealItem, usedAt: string): Promise<SavedFood> },
  meal: { loggedAt: string; items: readonly MealItem[] } & Partial<Omit<MealItem, 'savedFoodId'>>,
): Promise<SavedFood> {
  const { name, quantity, macros, source } = meal;
  const food = {
    ...firstItem(meal),
    ...(name !== undefined && { name }),
    ...(quantity !== undefined && { quantity }),
    ...(macros !== undefined && { macros }),
    ...(source !== undefined && { source }),
  };
  return foods.upsertFromItem(food, meal.loggedAt);
}

/** Test helper: one food of a meal. */
export function item(
  name: string,
  macros: Partial<Macros> = {},
  overrides: Partial<MealItem> = {},
): MealItem {
  return {
    name,
    quantity: { amount: 100, unit: 'g' },
    macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, ...macros },
    source: 'manual',
    savedFoodId: null,
    ...overrides,
  };
}
