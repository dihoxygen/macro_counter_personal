import type { MealItem } from '../domain/types';

/** The record shape entries and versions have had since feature 009. Foods, goals and calorie goals stay at 1. */
export const ENTRY_SCHEMA_VERSION = 2;

interface SingleFoodFields {
  name: string;
  quantity: MealItem['quantity'];
  macros: MealItem['macros'];
  source: MealItem['source'];
  savedFoodId: string | null;
}

/**
 * A single-food entry or version (schema v1) as the one-item meal it becomes (research R4). The food's fields move
 * into items[0], the meal keeps the name, and nothing else changes, so the server, which converts a v1 push the same
 * way, holds exactly the same record (vectors/meal-conversion.json).
 */
export function toMealRecord<T extends SingleFoodFields>(
  record: T,
): Omit<T, 'quantity' | 'macros' | 'source' | 'savedFoodId' | 'schemaVersion'> & {
  schemaVersion: typeof ENTRY_SCHEMA_VERSION;
  items: MealItem[];
} {
  const { quantity, macros, source, savedFoodId, ...rest } = record;
  // TypeScript cannot follow a generic Omit through the spread; the keys are exactly the ones listed.
  return {
    ...rest,
    schemaVersion: ENTRY_SCHEMA_VERSION,
    items: [{ name: record.name, quantity, macros, source, savedFoodId }],
  } as unknown as ReturnType<typeof toMealRecord<T>>;
}

/** True for a record still in the single-food shape. */
export function isSingleFoodRecord(record: object): record is SingleFoodFields {
  return !('items' in record) && 'quantity' in record && 'macros' in record;
}
