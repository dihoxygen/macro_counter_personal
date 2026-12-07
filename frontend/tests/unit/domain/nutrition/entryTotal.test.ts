import { describe, expect, it } from 'vitest';
import { entryTotal, sumMacros } from '../../../../src/domain/nutrition/totals';
import type { Macros } from '../../../../src/domain/types';
import { item } from '../../../../src/test/meals';

// Feature 009 T012: a meal's total is always its foods' sum, computed, never stored (FR-003, research R3).

const meal = (...macros: Partial<Macros>[]) => ({ items: macros.map((m, i) => item(`Food ${i}`, m)) });

describe('entryTotal', () => {
  it('gives the contract example meal 540 kcal and 12 g protein', () => {
    const lunch = meal(
      { kcal: 150, proteinG: 2, carbsG: 15, fatG: 9.5 },
      { kcal: 60, proteinG: 1, carbsG: 3, fatG: 5 },
      { kcal: 330, proteinG: 9, carbsG: 40, fatG: 13 },
    );

    expect(entryTotal(lunch)).toEqual({ kcal: 540, proteinG: 12, carbsG: 58, fatG: 27.5 });
  });

  it('gives a one-food meal exactly that food', () => {
    const macros = { kcal: 153.37, proteinG: 9.125, carbsG: 18.0001, fatG: 3.3333333333 };
    expect(entryTotal(meal(macros))).toEqual(macros);
  });

  it('sums 30 foods exactly, without rounding', () => {
    const thirty = meal(...Array.from({ length: 30 }, () => ({ kcal: 0.5, proteinG: 0.25, carbsG: 1.125, fatG: 2 })));
    expect(entryTotal(thirty)).toEqual({ kcal: 15, proteinG: 7.5, carbsG: 33.75, fatG: 60 });
  });

  it('keeps full precision', () => {
    expect(entryTotal(meal({ kcal: 0.1 }, { kcal: 0.2 })).kcal).toBe(0.1 + 0.2);
  });

  it('equals sumMacros over the items', () => {
    const lunch = meal({ kcal: 1, proteinG: 2 }, { kcal: 3, fatG: 4 });
    expect(entryTotal(lunch)).toEqual(sumMacros(lunch.items.map((i) => i.macros)));
  });

  it('refuses a meal with no foods', () => {
    expect(() => entryTotal({ items: [] })).toThrow(RangeError);
  });

  it("makes a day's total the same whether summed by meal or by food", () => {
    // A small seeded generator: the same days on every run, and no extra dependency.
    let seed = 9;
    const next = (max: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % (max + 1);
    for (let run = 0; run < 200; run++) {
      const meals = Array.from({ length: next(12) }, () =>
        meal(...Array.from({ length: 1 + next(29) }, () => ({ kcal: next(5000), proteinG: next(500), carbsG: next(500), fatG: next(500) }))),
      );
      const byMeal = sumMacros(meals.map(entryTotal));
      const byFood = sumMacros(meals.flatMap((m) => m.items.map((i) => i.macros)));
      expect(byMeal).toEqual(byFood);
    }
  });
});
