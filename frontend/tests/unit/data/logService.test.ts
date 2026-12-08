import { beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../../../src/data/db';
import { IdbEntryRepository } from '../../../src/data/entryRepository';
import { LogService } from '../../../src/data/logService';
import { IdbSavedFoodRepository } from '../../../src/data/savedFoodRepository';
import type { NewEntry } from '../../../src/data/repositories';
import type { MealItem } from '../../../src/domain/types';
import { item, oneItemMeal } from '../../../src/test/meals';

const food = {
  dayKey: '2026-10-08',
  loggedAt: '2026-10-08T08:00:00.000Z',
  name: 'Greek yogurt',
  quantity: { amount: 170, unit: 'g' as const },
  macros: { kcal: 100, proteinG: 17, carbsG: 6, fatG: 0.7 },
  source: 'ai' as 'ai' | 'ai-edited' | 'manual',
  savedFoodId: null as string | null,
  mealCategory: 'lunch' as const,
};

/** A one-food meal, written the way the pre-009 tests wrote an entry. */
const entry = (overrides: Partial<typeof food> = {}): NewEntry =>
  oneItemMeal({ ...food, ...overrides });

const meal = (items: MealItem[], overrides: Partial<NewEntry> = {}): NewEntry => ({
  dayKey: '2026-10-08',
  loggedAt: '2026-10-08T12:00:00.000Z',
  name: 'Lunch',
  mealCategory: 'lunch',
  items,
  ...overrides,
});

let entries: IdbEntryRepository;
let savedFoods: IdbSavedFoodRepository;
let log: LogService;
let n = 0;

beforeEach(async () => {
  const db = await openDb(`log-service-test-${++n}-${Date.now()}`);
  entries = new IdbEntryRepository(db);
  savedFoods = new IdbSavedFoodRepository(db);
  log = new LogService(entries, savedFoods);
});

describe('LogService.confirmMeal', () => {
  it('creates one entry for a meal of several foods, in their order', async () => {
    const created = await log.confirmMeal(
      meal([item('Chips', { kcal: 150 }), item('Dip', { kcal: 60 }), item('Ham sandwich')]),
    );

    const day = await entries.listByDay('2026-10-08');
    expect(day).toHaveLength(1);
    expect(day[0]).toEqual(created);
    expect(created.items.map((i) => i.name)).toEqual(['Chips', 'Dip', 'Ham sandwich']);
  });

  it('saves one food per item and links each item to it', async () => {
    const created = await log.confirmMeal(meal([item('Chips'), item('Dip')]));

    const foods = await savedFoods.listAll();
    expect(foods.map((f) => f.name).sort()).toEqual(['Chips', 'Dip']);
    const idByName = new Map(foods.map((f) => [f.name, f.id]));
    expect(created.items.map((i) => i.savedFoodId)).toEqual([
      idByName.get('Chips'),
      idByName.get('Dip'),
    ]);
  });

  it('marks each saved food used at the meal time', async () => {
    await log.confirmMeal(meal([item('Chips')]));
    const [saved] = await savedFoods.listAll();
    expect(saved!.lastUsedAt).toBe('2026-10-08T12:00:00.000Z');
  });

  it('saves nothing when the meal is invalid', async () => {
    await expect(log.confirmMeal(meal([]))).rejects.toThrow();
    expect(await entries.listByDay('2026-10-08')).toEqual([]);
  });
});

describe('LogService.confirmEntries', () => {
  it('writes every meal in order and upserts one saved food for each food', async () => {
    const created = await log.confirmEntries([
      entry({ name: 'Egg', loggedAt: '2026-10-08T08:00:00.000Z' }),
      entry({ name: 'Toast', loggedAt: '2026-10-08T08:00:00.001Z' }),
    ]);

    expect(created.map((e) => e.name)).toEqual(['Egg', 'Toast']);
    expect((await entries.listByDay('2026-10-08')).map((e) => e.name)).toEqual(['Egg', 'Toast']);
    expect((await savedFoods.listAll()).map((f) => f.name).sort()).toEqual(['Egg', 'Toast']);
  });

  it('saves manual foods too, with their source', async () => {
    await log.confirmEntries([entry({ name: 'Homemade soup', source: 'manual' })]);
    const [saved] = await savedFoods.listAll();
    expect(saved).toMatchObject({ name: 'Homemade soup', source: 'manual' });
  });

  it('links each food to its saved food, and logging it again refreshes that food', async () => {
    const [first] = await log.confirmEntries([entry()]);
    const [saved] = await savedFoods.listAll();
    expect(first!.items[0]!.savedFoodId).toBe(saved!.id);

    const [relogged] = await log.confirmEntries([
      entry({
        savedFoodId: saved!.id,
        loggedAt: '2026-10-09T08:00:00.000Z',
        dayKey: '2026-10-09',
        quantity: { amount: 85, unit: 'g' },
        macros: { kcal: 50, proteinG: 8.5, carbsG: 3, fatG: 0.35 },
      }),
    ]);

    expect(relogged!.items[0]!.savedFoodId).toBe(saved!.id);
    const recent = await savedFoods.listAll();
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ id: saved!.id, lastUsedAt: '2026-10-09T08:00:00.000Z' });
  });

  it('writes nothing for an empty list', async () => {
    expect(await log.confirmEntries([])).toEqual([]);
    expect(await savedFoods.listAll()).toEqual([]);
  });
});
