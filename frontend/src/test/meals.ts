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

/** Test helper: one food of a meal. */
export function item(name: string, macros: Partial<Macros> = {}, overrides: Partial<MealItem> = {}): MealItem {
  return {
    name,
    quantity: { amount: 100, unit: 'g' },
    macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, ...macros },
    source: 'manual',
    savedFoodId: null,
    ...overrides,
  };
}
