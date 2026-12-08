import { describe, expect, it } from 'vitest';
import {
  addManualFood,
  defaultMealName,
  editManualFood,
  emptyManualMeal,
  removeManualFood,
  toManualMealEntry,
  type ManualFood,
} from '../../../src/domain/mealEntry';

// Feature 009 T031, T033: a meal's default name, and the list of foods the manual form builds (contracts §2).

const food = (name: string, kcal = 100): ManualFood => ({
  name,
  quantity: { amount: 100, unit: 'g' },
  macros: { kcal, proteinG: 5, carbsG: 10, fatG: 2 },
});

describe('defaultMealName', () => {
  it('joins the names in order', () => {
    expect(defaultMealName([food('Chips'), food('Dip'), food('Ham sandwich')])).toBe(
      'Chips, Dip, Ham sandwich',
    );
  });

  it("is the food's own name for one food", () => {
    expect(defaultMealName([food('Greek yogurt')])).toBe('Greek yogurt');
  });

  it('is cut to 120 characters, ending with an ellipsis', () => {
    const name = defaultMealName(Array.from({ length: 30 }, (_, i) => food(`Food number ${i}`)));
    expect(name).toHaveLength(120);
    expect(name.endsWith('…')).toBe(true);
    expect(name.startsWith('Food number 0, Food number 1')).toBe(true);
  });

  it('keeps a name of exactly 120 characters whole', () => {
    expect(defaultMealName([food('x'.repeat(120))])).toBe('x'.repeat(120));
  });

  it('trims the names, and is never empty', () => {
    expect(defaultMealName([food('  Tea ')])).toBe('Tea');
    expect(() => defaultMealName([])).toThrow(RangeError);
  });
});

describe('the manual meal', () => {
  it('adds foods in order', () => {
    const meal = addManualFood(addManualFood(emptyManualMeal, food('Rice')), food('Beans'));
    expect(meal.foods.map((f) => f.name)).toEqual(['Rice', 'Beans']);
  });

  it('removes and edits a food in place', () => {
    const meal = [food('Rice'), food('Beans'), food('Salsa')].reduce(
      addManualFood,
      emptyManualMeal,
    );
    expect(removeManualFood(meal, 1).foods.map((f) => f.name)).toEqual(['Rice', 'Salsa']);
    expect(editManualFood(meal, 1, food('Black beans', 120)).foods.map((f) => f.name)).toEqual([
      'Rice',
      'Black beans',
      'Salsa',
    ]);
  });

  it.each([
    ['a blank name', { ...food('x'), name: '  ' }],
    ['negative kcal', food('Rice', -1)],
    ['a NaN amount', { ...food('Rice'), quantity: { amount: Number.NaN, unit: 'g' as const } }],
  ])('refuses %s', (_label, bad) => {
    expect(() => addManualFood(emptyManualMeal, bad)).toThrow(RangeError);
    expect(() => editManualFood(addManualFood(emptyManualMeal, food('Rice')), 0, bad)).toThrow(
      RangeError,
    );
  });

  it('refuses a 31st food', () => {
    const thirty = Array.from({ length: 30 }, (_, i) => food(`Food ${i}`)).reduce(
      addManualFood,
      emptyManualMeal,
    );
    expect(() => addManualFood(thirty, food('One more'))).toThrow(RangeError);
  });

  it('refuses an index that is not there', () => {
    expect(() => removeManualFood(emptyManualMeal, 0)).toThrow(RangeError);
    expect(() => editManualFood(emptyManualMeal, 0, food('Rice'))).toThrow(RangeError);
  });

  it('becomes one manual entry with every food', () => {
    const now = new Date(2026, 10, 4, 12, 30);
    const meal = [food('Rice'), food('Beans')].reduce(addManualFood, emptyManualMeal);

    expect(toManualMealEntry(meal, { mealCategory: 'lunch', now })).toEqual({
      name: 'Rice, Beans',
      dayKey: '2026-11-04',
      loggedAt: now.toISOString(),
      mealCategory: 'lunch',
      items: [
        { ...food('Rice'), source: 'manual', savedFoodId: null },
        { ...food('Beans'), source: 'manual', savedFoodId: null },
      ],
    });
  });

  it('takes a name the user typed, trimmed, and falls back to the default for a blank one', () => {
    const now = new Date(2026, 10, 4, 12, 30);
    const meal = [food('Rice'), food('Beans')].reduce(addManualFood, emptyManualMeal);

    expect(
      toManualMealEntry(meal, { mealCategory: 'lunch', now, name: '  Burrito bowl ' }).name,
    ).toBe('Burrito bowl');
    expect(toManualMealEntry(meal, { mealCategory: 'lunch', now, name: '   ' }).name).toBe(
      'Rice, Beans',
    );
  });

  it('refuses to make an entry with no foods', () => {
    expect(() =>
      toManualMealEntry(emptyManualMeal, { mealCategory: 'lunch', now: new Date() }),
    ).toThrow(RangeError);
  });
});
