import type { Estimate, Flag } from '../api/estimates';
import type { NewEntry } from '../data/repositories';
import { toDayKey } from './days';
import { mealName } from './mealEntry';
import { categoryForTime } from './meals';
import { isCalorieMismatch, isLargePortion } from './nutrition/plausibility';
import { sumMacros } from './nutrition/totals';
import { assertMacros, assertNonNegative } from './nutrition/validate';
import type { Macros, MealCategory, Quantity } from './types';

// Pure review-and-confirm state for an AI estimate (data-model.md, estimate lifecycle).

export interface ReviewItem {
  name: string;
  portion: Quantity;
  portionDescription: string;
  macros: Macros;
  flags: Flag[];
  /** Where the item came from: the AI, or added by hand during review. */
  origin: 'ai' | 'manual';
  /** True once the user changed any value of an AI item. */
  edited: boolean;
  /** True once the user explicitly accepted this item's warnings (constitution VI). */
  accepted: boolean;
}

/** One estimate becomes one meal (feature 009 FR-004): its category and name belong to the whole card. */
export interface ReviewState {
  items: ReviewItem[];
  /** The composer's meal, or the user's pick on the card; until either, the time of day decides (FR-021). */
  mealCategory?: MealCategory;
  /** True once the card's own Meal field is set by hand: it then stops following the composer (009 §10). */
  mealTouched?: boolean;
  /** Set once the user types a name; until then the meal is named after its foods (research R5). */
  name?: string;
}

export type ItemPatch = Partial<Pick<ReviewItem, 'name' | 'portion' | 'macros'>>;

export function startReview(estimate: Estimate): ReviewState {
  return {
    items: estimate.items.map((item) => ({
      ...item,
      flags: [...item.flags],
      origin: 'ai',
      edited: false,
      accepted: false,
    })),
  };
}

/** Applies an edit, re-checks the consistency flags, and requires fresh acceptance. */
export function editItem(state: ReviewState, index: number, patch: ItemPatch): ReviewState {
  const current = itemAt(state, index);
  const next = { ...current, ...patch };
  assertMacros(next.macros);
  assertNonNegative(next.portion.amount, 'portion amount');
  return replace(state, index, {
    ...next,
    flags: flagsFor(next.portion, next.macros),
    edited: true,
    accepted: false,
  });
}

export function removeItem(state: ReviewState, index: number): ReviewState {
  itemAt(state, index);
  return { ...state, items: state.items.filter((_, i) => i !== index) };
}

/** Adds an item the user entered by hand during review; it is logged with source 'manual'. */
export function addItem(
  state: ReviewState,
  item: Pick<ReviewItem, 'name' | 'portion' | 'macros'>,
): ReviewState {
  if (item.name.trim() === '') throw new RangeError('name is required');
  assertMacros(item.macros);
  assertNonNegative(item.portion.amount, 'portion amount');
  return {
    ...state,
    items: [
      ...state.items,
      {
        ...item,
        name: item.name.trim(),
        portionDescription: '',
        flags: flagsFor(item.portion, item.macros),
        origin: 'manual',
        edited: false,
        accepted: false,
      },
    ],
  };
}

/** Not a value edit: nothing about the foods' nutrition changes, so sources and acceptance stand. */
export function setMeal(state: ReviewState, mealCategory: MealCategory): ReviewState {
  return { ...state, mealCategory, mealTouched: true };
}

/** The composer's meal changed while the card is open: the card follows it unless set by hand (009 FR-025). */
export function followComposerMeal(state: ReviewState, mealCategory: MealCategory): ReviewState {
  return state.mealTouched ? state : { ...state, mealCategory };
}

/** The name the user typed. A blank one goes back to the default name when the meal is logged. */
export function setMealName(state: ReviewState, name: string): ReviewState {
  return { ...state, name };
}

export function acceptWarning(state: ReviewState, index: number): ReviewState {
  return replace(state, index, { ...itemAt(state, index), accepted: true });
}

export function needsAcceptance(item: ReviewItem): boolean {
  return item.flags.length > 0 && !item.accepted;
}

export function canConfirm(state: ReviewState): boolean {
  return state.items.length > 0 && !state.items.some(needsAcceptance);
}

export function reviewTotal(state: ReviewState): Macros {
  return sumMacros(state.items.map((i) => i.macros));
}

/** The whole estimate as one meal (feature 009 FR-004), its items in the order shown. */
export function toMealEntry(state: ReviewState, now: Date): NewEntry {
  return {
    name: mealName(state.name, state.items),
    items: state.items.map((item) => ({
      name: item.name,
      quantity: item.portion,
      macros: item.macros,
      source: item.origin === 'manual' ? 'manual' : item.edited ? 'ai-edited' : 'ai',
      savedFoodId: null,
    })),
    dayKey: toDayKey(now),
    loggedAt: now.toISOString(),
    mealCategory: state.mealCategory ?? categoryForTime(now),
  };
}

function flagsFor(portion: Quantity, macros: Macros): Flag[] {
  const flags: Flag[] = [];
  if (isCalorieMismatch(macros)) flags.push('calorie_macro_mismatch');
  if (isLargePortion(portion)) flags.push('large_portion');
  return flags;
}

function itemAt(state: ReviewState, index: number): ReviewItem {
  const item = state.items[index];
  if (!item) throw new RangeError(`no review item at index ${index}`);
  return item;
}

function replace(state: ReviewState, index: number, item: ReviewItem): ReviewState {
  return { ...state, items: state.items.map((existing, i) => (i === index ? item : existing)) };
}
