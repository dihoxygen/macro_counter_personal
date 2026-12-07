import { z } from 'zod';

// z.number() rejects NaN and ±Infinity, so "finite" holds for every number below.
const nonNegative = z.number().min(0);

export const UnitSchema = z.enum(['g', 'ml', 'serving']);
export type Unit = z.infer<typeof UnitSchema>;

export const QuantitySchema = z.object({
  amount: nonNegative,
  unit: UnitSchema,
});
export type Quantity = z.infer<typeof QuantitySchema>;

export const MacrosSchema = z.object({
  kcal: nonNegative,
  proteinG: nonNegative,
  carbsG: nonNegative,
  fatG: nonNegative,
});
export type Macros = z.infer<typeof MacrosSchema>;

export const SourceSchema = z.enum(['ai', 'ai-edited', 'manual']);
export type Source = z.infer<typeof SourceSchema>;

export const DayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export type DayKey = z.infer<typeof DayKeySchema>;

/** The fixed set of meals (FR-020). No category at all, on entries from before this feature, is "Uncategorized". */
export const MealCategorySchema = z.enum(['breakfast', 'lunch', 'dinner', 'snacks']);
export type MealCategory = z.infer<typeof MealCategorySchema>;

/** A food or meal name: up to 120 characters, not only spaces. */
export const NameSchema = z
  .string()
  .max(120)
  .refine((s) => s.trim().length > 0, 'Name is required');

/**
 * One food inside a meal (feature 009, data-model.md "MealItem"). It has no id: a meal's items are replaced together,
 * never synced one by one. Strict, so a stray key from an older or newer app never rides along unnoticed.
 */
export const MealItemSchema = z.strictObject({
  name: NameSchema,
  quantity: QuantitySchema,
  macros: MacrosSchema,
  source: SourceSchema,
  savedFoodId: z.string().nullable(),
});
export type MealItem = z.infer<typeof MealItemSchema>;

/** A meal holds 1–30 foods (FR-010). */
export const MAX_MEAL_ITEMS = 30;
export const MealItemsSchema = z.array(MealItemSchema).min(1).max(MAX_MEAL_ITEMS);
