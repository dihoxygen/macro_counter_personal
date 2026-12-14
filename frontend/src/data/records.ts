import { z } from 'zod';
import {
  DayKeySchema,
  MacrosSchema,
  MealCategorySchema,
  MealItemsSchema,
  NameSchema,
  QuantitySchema,
  SourceSchema,
} from '../domain/types';
import { WEIGHT_BOUNDS } from '../domain/weight/units';

export { NameSchema };

// Persisted record shapes (data-model.md). Every record carries sync-ready metadata (Principle III).
const RecordMeta = {
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  schemaVersion: z.number().int(),
};

/**
 * An entry is a meal (feature 009, record schema v2): a name, a meal category and 1–30 foods. Its total is never stored;
 * entryTotal computes it from the items (research R3).
 */
const EntryFields = {
  dayKey: DayKeySchema,
  loggedAt: z.string(),
  name: NameSchema,
  items: MealItemsSchema,
  /** Null is "Uncategorized": entries from before categories existed (FR-022). */
  mealCategory: MealCategorySchema.nullable(),
  /** Set by the server, and only ever read here: a device never sends it (research R15). */
  restoredAt: z.string().nullable().optional(),
};

export const LogEntrySchema = z.object({
  ...RecordMeta,
  /** Identifies this saved state of the entry; every change gets a new one (research R14). */
  versionId: z.string().min(1),
  ...EntryFields,
});
export type LogEntry = z.infer<typeof LogEntrySchema>;

export const ChangeTypeSchema = z.enum(['edit', 'delete', 'restore']);
export type ChangeType = z.infer<typeof ChangeTypeSchema>;

/** A replaced state of an entry, kept for 90 days. `id` is that state's versionId (research R14). */
export const EntryVersionSchema = z.object({
  ...RecordMeta,
  entryId: z.string().min(1),
  changeType: ChangeTypeSchema,
  replacedAt: z.string(),
  ...EntryFields,
});
export type EntryVersion = z.infer<typeof EntryVersionSchema>;

export const SavedFoodSchema = z.object({
  ...RecordMeta,
  name: NameSchema,
  referenceQuantity: QuantitySchema,
  macros: MacrosSchema,
  source: SourceSchema,
  lastUsedAt: z.string(),
});
export type SavedFood = z.infer<typeof SavedFoodSchema>;

export const ProteinGoalSchema = z.object({
  ...RecordMeta,
  effectiveFrom: DayKeySchema,
  grams: z.number().gt(0).nullable(),
});
export type ProteinGoal = z.infer<typeof ProteinGoalSchema>;

/** Feature 008: the daily calorie goal, in kcal, stored apart from the protein goal (research R1). */
export const MAX_CALORIE_GOAL_KCAL = 20_000;

export const CalorieGoalSchema = z.object({
  ...RecordMeta,
  effectiveFrom: DayKeySchema,
  kcal: z.number().gt(0).max(MAX_CALORIE_GOAL_KCAL).nullable(),
});
export type CalorieGoal = z.infer<typeof CalorieGoalSchema>;

/** A day key that names a real day: 2026-02-30 is refused. */
const CalendarDaySchema = DayKeySchema.refine((s) => {
  const date = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(s);
}, 'a real calendar date');

const weightIn = (unit: 'kg' | 'lb') =>
  z.object({
    amount: z.number().min(WEIGHT_BOUNDS[unit].min).max(WEIGHT_BOUNDS[unit].max),
    unit: z.literal(unit),
  });

/** Feature 011: one body-weight reading, kept in the unit it was typed in (data-model.md "WeighIn"). */
export const WeighInSchema = z.object({
  ...RecordMeta,
  dayKey: CalendarDaySchema,
  weighedAt: z.string(),
  weight: z.discriminatedUnion('unit', [weightIn('lb'), weightIn('kg')]),
});
export type WeighIn = z.infer<typeof WeighInSchema>;

/** Feature 011: the account's display settings, one record per person. No record means pounds. */
export const SettingsSchema = z.object({
  ...RecordMeta,
  weightUnit: z.enum(['kg', 'lb']),
});
export type Settings = z.infer<typeof SettingsSchema>;
