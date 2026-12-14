import { z } from 'zod';
import { MealCategorySchema, UnitSchema, SourceSchema } from '../domain/types';
import { ChangeTypeSchema } from './records';
import { WEIGHT_BOUNDS } from '../domain/weight/units';

// The server's validation bounds (data-model.md), checked before a push. Pushes are all or nothing, so one record the
// server would refuse must be set aside here, or it would block every later change (research R6).

/** Foods, goals, calorie goals, weigh-ins and settings are at 1. Entries and versions are meals at 2 since feature 009; 1 is still
 * accepted by the server and converted, so it is accepted here too (research R2). */
const SCHEMA_VERSIONS: Record<string, readonly number[]> = { entry: [1, 2], version: [1, 2] };
const RECORD_SCHEMA_VERSION = 1;

const Timestamp = z
  .string()
  .refine(
    (s) => /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(s) && !Number.isNaN(Date.parse(s)),
    'ISO 8601 with an offset',
  );

const CalendarDate = z.string().refine((s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(s);
}, 'a real calendar date');

const Name = z
  .string()
  .max(120)
  .refine((s) => s.trim().length > 0);

const Quantity = z.strictObject({ amount: z.number().min(0).max(100_000), unit: UnitSchema });

const Macros = z.strictObject({
  kcal: z.number().min(0).max(100_000),
  proteinG: z.number().min(0).max(10_000),
  carbsG: z.number().min(0).max(10_000),
  fatG: z.number().min(0).max(10_000),
});

const BaseMeta = { id: z.uuid(), createdAt: Timestamp, updatedAt: Timestamp };
const Meta = { ...BaseMeta, schemaVersion: z.literal(RECORD_SCHEMA_VERSION) };

const SingleFood = {
  name: Name,
  quantity: Quantity,
  macros: Macros,
  source: SourceSchema,
  savedFoodId: z.uuid().nullable(),
};

const Item = z.strictObject(SingleFood);

const EntryBase = {
  dayKey: CalendarDate,
  loggedAt: Timestamp,
  mealCategory: MealCategorySchema.nullable(),
};
const MealFields = { ...EntryBase, name: Name, items: z.array(Item).min(1).max(30) };
const VersionFields = { entryId: z.uuid(), changeType: ChangeTypeSchema, replacedAt: Timestamp };

/** The single-food shape a stale tab may still push (schema v1). */
const legacy = {
  entry: z.strictObject({
    ...BaseMeta,
    schemaVersion: z.literal(1),
    versionId: z.uuid(),
    ...EntryBase,
    ...SingleFood,
  }),
  version: z.strictObject({
    ...BaseMeta,
    schemaVersion: z.literal(1),
    ...VersionFields,
    ...EntryBase,
    ...SingleFood,
  }),
};

const schemas = {
  entry: z.strictObject({
    ...BaseMeta,
    schemaVersion: z.literal(2),
    versionId: z.uuid(),
    ...MealFields,
  }),
  version: z.strictObject({
    ...BaseMeta,
    schemaVersion: z.literal(2),
    ...VersionFields,
    ...MealFields,
  }),
  food: z.strictObject({
    ...Meta,
    name: Name,
    referenceQuantity: Quantity,
    macros: Macros,
    source: SourceSchema,
    lastUsedAt: Timestamp,
  }),
  goal: z.strictObject({
    ...Meta,
    effectiveFrom: CalendarDate,
    grams: z.number().gt(0).max(10_000).nullable(),
  }),
  calorieGoal: z.strictObject({
    ...Meta,
    effectiveFrom: CalendarDate,
    kcal: z.number().gt(0).max(20_000).nullable(),
  }),
  weighIn: z.strictObject({
    ...Meta,
    dayKey: CalendarDate,
    weighedAt: Timestamp,
    weight: z.discriminatedUnion('unit', [
      z.strictObject({
        unit: z.literal('lb'),
        amount: z.number().min(WEIGHT_BOUNDS.lb.min).max(WEIGHT_BOUNDS.lb.max),
      }),
      z.strictObject({
        unit: z.literal('kg'),
        amount: z.number().min(WEIGHT_BOUNDS.kg.min).max(WEIGHT_BOUNDS.kg.max),
      }),
    ]),
  }),
  settings: z.strictObject({
    ...Meta,
    weightUnit: z.enum(['kg', 'lb']),
  }),
};

export type BoundsType = keyof typeof schemas;

/** Why the server would refuse this record, or undefined if it would not. */
export function refusalFor(
  type: BoundsType,
  record: object,
): 'invalid_record' | 'unknown_schema_version' | undefined {
  const version = (record as { schemaVersion?: unknown }).schemaVersion;
  const known = SCHEMA_VERSIONS[type] ?? [RECORD_SCHEMA_VERSION];
  if (typeof version === 'number' && !known.includes(version)) return 'unknown_schema_version';
  const schema =
    version === 1 && (type === 'entry' || type === 'version') ? legacy[type] : schemas[type];
  return schema.safeParse(record).success ? undefined : 'invalid_record';
}
