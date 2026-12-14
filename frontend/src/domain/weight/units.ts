// Body weight (feature 011, research R2 and R5). A weight is kept as it was typed, with its unit; conversions use the
// exact international pound, and rounding happens only in the format functions (Principle II).

export type WeightUnit = 'kg' | 'lb';

export interface Weight {
  amount: number;
  unit: WeightUnit;
}

export const WEIGHT_UNITS: readonly WeightUnit[] = ['lb', 'kg'];

/** The exact international pound, in kilograms. */
export const LB_IN_KG = 0.45359237;

/** 20–700 lb, and the same weights in kg. Both ends are allowed. */
export const WEIGHT_BOUNDS: Readonly<Record<WeightUnit, { min: number; max: number }>> = {
  lb: { min: 20, max: 700 },
  kg: { min: 9.0718474, max: 317.514659 },
};

/** The range as a person types it: whole tenths, so 9.1–317.5 kg. */
const RANGE_TEXT: Record<WeightUnit, string> = { lb: '20 and 700 lb', kg: '9.1 and 317.5 kg' };

function isUnit(unit: unknown): unit is WeightUnit {
  return unit === 'kg' || unit === 'lb';
}

function checked(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite weight: ${value}`);
  return value;
}

function checkedUnit(unit: WeightUnit): WeightUnit {
  if (!isUnit(unit)) throw new RangeError(`Unknown weight unit: ${String(unit)}`);
  return unit;
}

export function toKg(weight: Weight): number {
  const amount = checked(weight.amount);
  return checkedUnit(weight.unit) === 'kg' ? amount : amount * LB_IN_KG;
}

export function fromKg(kg: number, unit: WeightUnit): number {
  const value = checked(kg);
  return checkedUnit(unit) === 'kg' ? value : value / LB_IN_KG;
}

export function isWithinBounds(weight: Weight): boolean {
  if (!isUnit(weight.unit) || !Number.isFinite(weight.amount)) return false;
  const { min, max } = WEIGHT_BOUNDS[weight.unit];
  return weight.amount >= min && weight.amount <= max;
}

const INPUT = /^\d+(?:[.,]\d)?$/;

/** A weight as typed: digits with at most one decimal (point or comma), inside the range. Anything else is null. */
export function parseWeightInput(text: string, unit: WeightUnit): Weight | null {
  const trimmed = text.trim();
  if (!INPUT.test(trimmed)) return null;
  const weight = { amount: Number(trimmed.replace(',', '.')), unit };
  return isWithinBounds(weight) ? weight : null;
}

export function weightRangeMessage(unit: WeightUnit): string {
  return `Enter a weight between ${RANGE_TEXT[checkedUnit(unit)]}`;
}

/** The number alone, to one decimal, in `unit`: what goes back into an input. */
export function formatWeightAmount(kg: number, unit: WeightUnit): string {
  return fromKg(kg, unit).toFixed(1);
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${formatWeightAmount(kg, unit)} ${unit}`;
}

/** A change, always signed (− is U+2212), and 0.0 when it rounds to nothing. */
export function formatWeightChange(kgDelta: number, unit: WeightUnit): string {
  const rounded = Math.round(fromKg(kgDelta, unit) * 10) / 10;
  if (rounded === 0) return `0.0 ${unit}`;
  return `${rounded < 0 ? '−' : '+'}${Math.abs(rounded).toFixed(1)} ${unit}`;
}
