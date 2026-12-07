import type { Macros, MealItem } from '../types';
import { assertMacros } from './validate';

/** Field-wise sum at full precision. Throws RangeError on any invalid value. */
export function sumMacros(list: readonly Macros[]): Macros {
  const total: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const m of list) {
    assertMacros(m);
    total.kcal += m.kcal;
    total.proteinG += m.proteinG;
    total.carbsG += m.carbsG;
    total.fatG += m.fatG;
  }
  return total;
}

/**
 * A meal's total: the sum of its foods, computed and never stored, so it cannot disagree with them (feature 009 FR-003,
 * research R3). Throws RangeError on a meal with no foods, which no valid record has.
 */
export function entryTotal(entry: { items: readonly Pick<MealItem, 'macros'>[] }): Macros {
  if (entry.items.length === 0) throw new RangeError('A meal has at least one food');
  return sumMacros(entry.items.map((item) => item.macros));
}
