import { firstItem, foodPatch, item } from '../../../src/test/meals';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../../../src/data/db';
import { IdbEntryRepository } from '../../../src/data/entryRepository';
import type { EntryRepository, NewEntry } from '../../../src/data/repositories';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const banana: NewEntry = {
  dayKey: '2026-10-08',
  loggedAt: '2026-10-08T08:00:00.000Z',
  name: 'Banana',
  items: [
    {
      name: 'Banana',
      quantity: { amount: 118, unit: 'g' },
      macros: { kcal: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4 },
      source: 'ai',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
};

let repo: EntryRepository;
let n = 0;

beforeEach(async () => {
  repo = new IdbEntryRepository(await openDb(`entries-test-${++n}-${Date.now()}`));
});

describe('IdbEntryRepository.create', () => {
  it('assigns a UUID v4 id, ISO UTC timestamps and schemaVersion', async () => {
    const entry = await repo.create(banana);
    expect(entry.id).toMatch(UUID_V4);
    expect(entry.createdAt).toMatch(ISO_UTC);
    expect(entry.updatedAt).toBe(entry.createdAt);
    expect(entry.schemaVersion).toBe(2);
    expect(entry).toMatchObject(banana);
    expect(await repo.get(entry.id)).toEqual(entry);
  });

  it('gives each entry a distinct id', async () => {
    const a = await repo.create(banana);
    const b = await repo.create(banana);
    expect(a.id).not.toBe(b.id);
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a whitespace-only name', { name: '   ' }],
    ['a name over 120 characters', { name: 'x'.repeat(121) }],
    [
      'negative protein',
      foodPatch(banana, { macros: { ...firstItem(banana).macros, proteinG: -1 } }),
    ],
    ['NaN kcal', foodPatch(banana, { macros: { ...firstItem(banana).macros, kcal: Number.NaN } })],
    [
      'an Infinity amount',
      foodPatch(banana, { quantity: { amount: Number.POSITIVE_INFINITY, unit: 'g' } }),
    ],
    ['a bad unit', foodPatch(banana, { quantity: { amount: 1, unit: 'oz' as never } })],
    ['a meal with no foods', { items: [] }],
    ['a meal of 31 foods', { items: Array.from({ length: 31 }, (_, i) => item(`Food ${i}`)) }],
    ['a bad dayKey', { dayKey: '2026-10-8' }],
  ])('rejects %s instead of clamping it', async (_label, patch) => {
    await expect(repo.create({ ...banana, ...patch } as NewEntry)).rejects.toThrow();
    expect(await repo.listByDay(banana.dayKey)).toEqual([]);
  });

  it('accepts a 120-character name', async () => {
    await expect(repo.create({ ...banana, name: 'x'.repeat(120) })).resolves.toBeDefined();
  });
});

describe('IdbEntryRepository.listByDay', () => {
  it('returns only that day, ordered by loggedAt ascending', async () => {
    await repo.create({ ...banana, name: 'Late', loggedAt: '2026-10-08T20:00:00.000Z' });
    await repo.create({ ...banana, name: 'Early', loggedAt: '2026-10-08T06:00:00.000Z' });
    await repo.create({ ...banana, name: 'Other day', dayKey: '2026-10-07' });
    const names = (await repo.listByDay('2026-10-08')).map((e) => e.name);
    expect(names).toEqual(['Early', 'Late']);
  });
});

describe('IdbEntryRepository.update', () => {
  it('applies the patch, bumps updatedAt and never changes dayKey', async () => {
    const entry = await repo.create(banana);
    await new Promise((r) => setTimeout(r, 5));
    const updated = await repo.update(entry.id, {
      ...foodPatch(entry, {
        macros: { ...firstItem(banana).macros, proteinG: 2 },
        source: 'ai-edited',
      }),
      dayKey: '1999-01-01',
    } as never);
    expect(firstItem(updated).macros.proteinG).toBe(2);
    expect(firstItem(updated).source).toBe('ai-edited');
    expect(updated.dayKey).toBe('2026-10-08');
    expect(updated.id).toBe(entry.id);
    expect(updated.createdAt).toBe(entry.createdAt);
    expect(updated.updatedAt > entry.updatedAt).toBe(true);
    expect(await repo.get(entry.id)).toEqual(updated);
  });

  it('rejects invalid values', async () => {
    const entry = await repo.create(banana);
    await expect(
      repo.update(
        entry.id,
        foodPatch(entry, { macros: { ...firstItem(banana).macros, fatG: -2 } }),
      ),
    ).rejects.toThrow();
    expect(await repo.get(entry.id)).toEqual(entry);
  });

  it('rejects an unknown id', async () => {
    await expect(repo.update('missing', { name: 'x' })).rejects.toThrow(/not found/i);
  });
});

describe('IdbEntryRepository.delete', () => {
  it('removes the entry', async () => {
    const entry = await repo.create(banana);
    await repo.delete(entry.id);
    expect(await repo.get(entry.id)).toBeUndefined();
    expect(await repo.listByDay(banana.dayKey)).toEqual([]);
  });
});

// Feature 009 T046 (research R6): recent meals come from the synced entries themselves.
describe('IdbEntryRepository.listRecentMeals', () => {
  const today = '2026-12-08';
  const meal = (
    name: string,
    dayKey: string,
    hour: number,
    foods = ['Chips', 'Dip'],
  ): NewEntry => ({
    ...banana,
    name,
    dayKey,
    loggedAt: `${dayKey}T${String(hour).padStart(2, '0')}:00:00.000Z`,
    items: foods.map((f) => item(f)),
  });
  const names = (list: { name: string }[]) => list.map((e) => e.name);

  it('lists meals newest first by day, then by time, and leaves out one-food entries', async () => {
    await repo.create(meal('Old', '2026-12-01', 12));
    await repo.create(meal('Late', '2026-12-07', 20));
    await repo.create(meal('Early', '2026-12-07', 8));
    await repo.create(banana);
    await repo.create({ ...meal('Single', today, 9), items: [item('Apple')] });

    expect(names(await repo.listRecentMeals(today, 5))).toEqual(['Late', 'Early', 'Old']);
  });

  it('keeps only the newest copy of the same meal', async () => {
    const older = await repo.create(meal('Lunch', '2026-12-05', 12));
    const newer = await repo.create(meal('Lunch', '2026-12-07', 12));
    const other = await repo.create(meal('Lunch', '2026-12-06', 12, ['Chips', 'Salsa']));

    const ids = (await repo.listRecentMeals(today, 5)).map((e) => e.id);
    expect(ids).toEqual([newer.id, other.id]);
    expect(ids).not.toContain(older.id);
  });

  it('drops a deleted meal', async () => {
    const gone = await repo.create(meal('Gone', '2026-12-07', 12));
    await repo.create(meal('Kept', '2026-12-06', 12));
    await repo.delete(gone.id);

    expect(names(await repo.listRecentMeals(today, 5))).toEqual(['Kept']);
  });

  it('respects the limit', async () => {
    for (let day = 1; day <= 9; day++)
      await repo.create(meal(`Meal ${day}`, `2026-12-0${day}`, 12));

    expect(names(await repo.listRecentMeals(today, 5))).toEqual([
      'Meal 9',
      'Meal 8',
      'Meal 7',
      'Meal 6',
      'Meal 5',
    ]);
    expect(await repo.listRecentMeals(today, 50)).toHaveLength(9);
  });

  it('looks back no further than 365 days', async () => {
    await repo.create(meal('A year ago', '2025-12-08', 12));
    await repo.create(meal('Too old', '2025-12-07', 12));

    expect(names(await repo.listRecentMeals(today, 50))).toEqual(['A year ago']);
  });
});

// Interface cleanup (010): the add box lists what was eaten before at the meal being added to.
describe('IdbEntryRepository.listRecentForMeal', () => {
  const today = '2026-12-08';
  const at = (
    name: string,
    dayKey: string,
    hour: number,
    mealCategory: NewEntry['mealCategory'],
    foods = [name],
  ): NewEntry => ({
    ...banana,
    name,
    dayKey,
    mealCategory,
    loggedAt: `${dayKey}T${String(hour).padStart(2, '0')}:00:00.000Z`,
    items: foods.map((f) => item(f)),
  });
  const names = (list: { name: string }[]) => list.map((e) => e.name);

  it('lists one-food entries and meals of that meal only, newest first', async () => {
    await repo.create(at('Oats', '2026-12-06', 8, 'breakfast'));
    await repo.create(at('Rice bowl', '2026-12-07', 12, 'lunch', ['Rice', 'Chicken']));
    await repo.create(at('Soup', '2026-12-05', 12, 'lunch'));
    await repo.create(at('Leftovers', '2026-12-07', 13, null as never));

    expect(names(await repo.listRecentForMeal(today, 'lunch', 5))).toEqual(['Rice bowl', 'Soup']);
  });

  it('keeps only the newest copy of the same food and respects the limit', async () => {
    const older = await repo.create(at('Soup', '2026-12-05', 12, 'lunch'));
    const newer = await repo.create(at('Soup', '2026-12-07', 12, 'lunch'));
    await repo.create(at('Salad', '2026-12-06', 12, 'lunch'));
    await repo.create(at('Wrap', '2026-12-04', 12, 'lunch'));

    const list = await repo.listRecentForMeal(today, 'lunch', 2);
    expect(list.map((e) => e.id)).toEqual([newer.id, expect.any(String)]);
    expect(names(list)).toEqual(['Soup', 'Salad']);
    expect(list.map((e) => e.id)).not.toContain(older.id);
  });
});
