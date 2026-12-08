// The validation and name-normalization vectors shared with the backend tests (007 T002, T003), so the
// device and the server cannot drift apart.
import bounds from '../../../backend/MacroCounter.Api.Tests/Sync/vectors/bounds.json';
import mealConversion from '../../../backend/MacroCounter.Api.Tests/Sync/vectors/meal-conversion.json';
import normalize from '../../../backend/MacroCounter.Api.Tests/Sync/vectors/normalize.json';

export type VectorType = keyof typeof bounds.base;

export interface BoundsCase {
  name: string;
  type: VectorType;
  /** Merged over the base record of this type. */
  patch: Record<string, unknown>;
  /** Keys taken off the base record before the patch (009: v1 records, a missing meal name). */
  remove?: string[];
  valid: boolean;
  reason?: 'invalid_record' | 'unknown_schema_version';
}

export const boundsCases = bounds.cases as BoundsCase[];

export function recordFor(vector: BoundsCase): Record<string, unknown> {
  const record: Record<string, unknown> = { ...bounds.base[vector.type] };
  for (const key of vector.remove ?? []) delete record[key];
  return { ...record, ...vector.patch };
}

export const normalizeCases = normalize.cases;

/** v1 → v2 pairs (009 research R4): what the IndexedDB v4 upgrade and the server's push conversion must give. */
export interface MealConversionPair {
  name: string;
  type: 'entry' | 'version';
  v1: Record<string, unknown>;
  v2: Record<string, unknown>;
}

export const mealConversionPairs = mealConversion.pairs as MealConversionPair[];
