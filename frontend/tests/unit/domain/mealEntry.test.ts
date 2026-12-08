import { describe, expect, it } from 'vitest';
import {
  addManualFood,
  defaultMealName,
  editManualFood,
  emptyManualMeal,
  mealSignature,
  reAddMeal,
  removeManualFood,
  toManualMealEntry,
  type ManualFood,
} from '../../../src/domain/mealEntry';
import { item } from '../../../src/test/meals';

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

// Feature 009 T045 (research R6): one recent meal per distinct meal.
describe('mealSignature', () => {
  const lunch = { name: 'Lunch', items: [item('Chips'), item('Dip')] };

  it('normalizes names and keeps amounts, units and order', () => {
    const same = { name: '  LUNCH ', items: [item(' chips'), item('DIP ')] };
    expect(mealSignature(same)).toBe(mealSignature(lunch));
  });

  it('differs for another amount, unit, order or name', () => {
    const variants = [
      {
        ...lunch,
        items: [item('Chips', {}, { quantity: { amount: 50, unit: 'g' } }), item('Dip')],
      },
      {
        ...lunch,
        items: [item('Chips', {}, { quantity: { amount: 100, unit: 'ml' } }), item('Dip')],
      },
      { ...lunch, items: [item('Dip'), item('Chips')] },
      { ...lunch, name: 'Supper' },
      { ...lunch, items: [item('Chips'), item('Dip'), item('Salsa')] },
    ];
    for (const variant of variants) expect(mealSignature(variant)).not.toBe(mealSignature(lunch));
  });

  it('cannot be fooled by separators inside names', () => {
    const a = { name: 'A', items: [item('b|100|g'), item('c')] };
    const b = { name: 'A', items: [item('b'), item('100|g|c')] };
    expect(mealSignature(a)).not.toBe(mealSignature(b));
  });
});

// Feature 009 T045 (research R7) and T057: re-adding a meal is a new, independent copy.
describe('reAddMeal', () => {
  const now = new Date(2026, 11, 8, 12, 30);
  const source = {
    id: 'old',
    dayKey: '2026-12-07',
    loggedAt: '2026-12-07T19:00:00.000Z',
    name: 'Chips, Dip, Ham sandwich',
    mealCategory: 'dinner' as const,
    items: [
      item('Chips', { kcal: 150, proteinG: 2 }, { source: 'ai', savedFoodId: 'f1' }),
      item('Dip', { kcal: 60, proteinG: 1 }, { source: 'ai-edited', savedFoodId: 'f2' }),
      item(
        'Ham sandwich',
        { kcal: 330, proteinG: 9, carbsG: 40, fatG: 13 },
        {
          source: 'manual',
          savedFoodId: 'f3',
          quantity: { amount: 1, unit: 'serving' },
        },
      ),
    ],
  };

  it('copies the name and items onto today, keeping sources and saved foods', () => {
    expect(reAddMeal(source, {}, now)).toEqual({
      name: source.name,
      items: source.items,
      dayKey: '2026-12-08',
      loggedAt: now.toISOString(),
      mealCategory: 'lunch',
    });
  });

  it('takes the meal that was picked', () => {
    expect(reAddMeal(source, { mealCategory: 'snacks' }, now).mealCategory).toBe('snacks');
  });

  it('shares no object with the source', () => {
    const copy = reAddMeal(source, {}, now);
    expect(copy.items).not.toBe(source.items);
    copy.items.forEach((copied, i) => {
      expect(copied).not.toBe(source.items[i]);
      expect(copied.quantity).not.toBe(source.items[i]!.quantity);
      expect(copied.macros).not.toBe(source.items[i]!.macros);
    });
  });

  it('leaves out removed foods, and a default name follows them', () => {
    const copy = reAddMeal(source, { removed: [1] }, now);
    expect(copy.items.map((i) => i.name)).toEqual(['Chips', 'Ham sandwich']);
    expect(copy.name).toBe('Chips, Ham sandwich');
  });

  it('keeps a name the user gave, whatever is removed', () => {
    const copy = reAddMeal({ ...source, name: 'Pub lunch' }, { removed: [0, 1] }, now);
    expect(copy.name).toBe('Pub lunch');
    expect(copy.items).toHaveLength(1);
  });

  it('scales a changed amount in proportion and keeps its source', () => {
    const copy = reAddMeal(source, { amounts: { 2: 0.5 } }, now);
    expect(copy.items[2]).toEqual({
      ...source.items[2],
      quantity: { amount: 0.5, unit: 'serving' },
      macros: { kcal: 165, proteinG: 4.5, carbsG: 20, fatG: 6.5 },
    });
    expect(copy.items[0]).toEqual(source.items[0]);
  });

  it('refuses to remove every food, and a bad index or amount', () => {
    expect(() => reAddMeal(source, { removed: [0, 1, 2] }, now)).toThrow(RangeError);
    expect(() => reAddMeal(source, { removed: [3] }, now)).toThrow(RangeError);
    expect(() => reAddMeal(source, { amounts: { 5: 1 } }, now)).toThrow(RangeError);
    expect(() => reAddMeal(source, { amounts: { 0: -1 } }, now)).toThrow(RangeError);
  });

  it('gives a food that had no amount the new amount without scaling from zero', () => {
    const zero = {
      ...source,
      items: [item('Water', {}, { quantity: { amount: 0, unit: 'ml' } }), item('Ice')],
    };
    const copy = reAddMeal(zero, { amounts: { 0: 250 } }, now);
    expect(copy.items[0]!.quantity.amount).toBe(250);
    expect(copy.items[0]!.macros).toEqual(zero.items[0]!.macros);
  });
});
