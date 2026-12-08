import { describe, expect, it } from 'vitest';
import {
  acceptWarning,
  addItem,
  editItem,
  followComposerMeal,
  removeItem,
  setMeal,
  setMealName,
  startReview,
  toMealEntry,
} from '../../../src/domain/review';

// Feature 009 T032: confirming an estimate logs one meal, in one category, with every item (FR-004, FR-006).

const estimate = {
  items: [
    {
      name: 'Egg',
      portion: { amount: 50, unit: 'g' as const },
      portionDescription: '',
      macros: { kcal: 70, proteinG: 6, carbsG: 0, fatG: 5 },
      flags: [],
    },
    {
      name: 'Toast',
      portion: { amount: 30, unit: 'g' as const },
      portionDescription: '',
      macros: { kcal: 80, proteinG: 3, carbsG: 15, fatG: 1 },
      flags: [],
    },
  ],
};

const lunchTime = new Date(2026, 10, 4, 12, 0);
const start = () => startReview(estimate as never);
const salad = {
  name: 'Salad',
  portion: { amount: 80, unit: 'g' as const },
  macros: { kcal: 17, proteinG: 1, carbsG: 3, fatG: 0 },
};

describe('toMealEntry', () => {
  it('makes one entry with every item in order', () => {
    const entry = toMealEntry(start(), lunchTime);

    expect(entry).toEqual({
      name: 'Egg, Toast',
      dayKey: '2026-11-04',
      loggedAt: lunchTime.toISOString(),
      mealCategory: 'lunch',
      items: [
        {
          name: 'Egg',
          quantity: { amount: 50, unit: 'g' },
          macros: estimate.items[0]!.macros,
          source: 'ai',
          savedFoodId: null,
        },
        {
          name: 'Toast',
          quantity: { amount: 30, unit: 'g' },
          macros: estimate.items[1]!.macros,
          source: 'ai',
          savedFoodId: null,
        },
      ],
    });
  });

  it("marks each item's source: ai, ai-edited, or manual for one added by hand", () => {
    const state = addItem(editItem(start(), 1, { name: 'Rye toast' }), salad);

    expect(toMealEntry(state, lunchTime).items.map((i) => i.source)).toEqual([
      'ai',
      'ai-edited',
      'manual',
    ]);
  });

  it('pre-fills the meal from the time, until one is set', () => {
    expect(toMealEntry(start(), new Date(2026, 10, 4, 8, 0)).mealCategory).toBe('breakfast');
    expect(toMealEntry(setMeal(start(), 'snacks'), lunchTime).mealCategory).toBe('snacks');
  });

  it('takes a name the user set, and the default name otherwise', () => {
    expect(toMealEntry(setMealName(start(), '  Breakfast plate '), lunchTime).name).toBe(
      'Breakfast plate',
    );
    expect(toMealEntry(setMealName(start(), '  '), lunchTime).name).toBe('Egg, Toast');
  });

  it('follows the items in the default name', () => {
    expect(toMealEntry(removeItem(start(), 0), lunchTime).name).toBe('Toast');
  });

  it('refuses a review with no items', () => {
    expect(() => toMealEntry(removeItem(removeItem(start(), 0), 0), lunchTime)).toThrow(RangeError);
  });
});

describe('setMeal', () => {
  it('is not a value edit: items stay unedited and accepted', () => {
    const state = setMeal(acceptWarning(start(), 0), 'dinner');

    expect(state.items[0]).toMatchObject({ edited: false, accepted: true });
    expect(state.mealCategory).toBe('dinner');
  });

  it('survives item edits, removals and additions', () => {
    const state = addItem(
      removeItem(
        editItem(setMeal(setMealName(start(), 'Brunch'), 'dinner'), 0, { name: 'Boiled egg' }),
        1,
      ),
      salad,
    );

    expect(state).toMatchObject({ mealCategory: 'dinner', name: 'Brunch' });
  });
});

// Feature 009 T080 (contracts §10): an open card follows the composer's meal until its own Meal is set by hand.
describe('followComposerMeal', () => {
  it('sets the meal while the card has not been touched', () => {
    const state = followComposerMeal(followComposerMeal(start(), 'dinner'), 'snacks');
    expect(state.mealCategory).toBe('snacks');
    expect(state.mealTouched).toBeFalsy();
  });

  it('leaves a meal set by hand alone', () => {
    const touched = setMeal(start(), 'breakfast');
    expect(touched.mealTouched).toBe(true);
    expect(followComposerMeal(touched, 'dinner').mealCategory).toBe('breakfast');
  });

  it('keeps everything else', () => {
    const state = setMealName(acceptWarning(start(), 0), 'Brunch');
    expect(followComposerMeal(state, 'lunch')).toEqual({ ...state, mealCategory: 'lunch' });
  });
});
