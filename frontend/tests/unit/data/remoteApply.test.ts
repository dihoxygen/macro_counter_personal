import { item } from '../../../src/test/meals';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PulledChange } from '../../../src/api/sync';
import { createChanges } from '../../../src/data/changes';
import { openDb, type Db } from '../../../src/data/db';
import { IdbEntryRepository } from '../../../src/data/entryRepository';
import { peek } from '../../../src/data/outbox';
import { IdbProteinGoalRepository } from '../../../src/data/proteinGoalRepository';
import { IdbCalorieGoalRepository } from '../../../src/data/calorieGoalRepository';
import type {
  CalorieGoal,
  EntryVersion,
  LogEntry,
  ProteinGoal,
  SavedFood,
  WeighIn,
} from '../../../src/data/records';
import { applyMerges, applyPulled } from '../../../src/data/remoteApply';

const NOW = '2026-11-04T09:00:00.000Z';
const macros = { kcal: 107, proteinG: 1.3, carbsG: 27.5, fatG: 0.4 };

const entry = (id: string, overrides: Partial<LogEntry> = {}): LogEntry => ({
  id,
  versionId: `state-${id}`,
  createdAt: NOW,
  updatedAt: NOW,
  schemaVersion: 1,
  dayKey: '2026-11-04',
  loggedAt: NOW,
  name: 'Banana',
  items: [
    {
      name: 'Banana',
      quantity: { amount: 120, unit: 'g' },
      macros,
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'breakfast',
  ...overrides,
});

const version = (
  id: string,
  replacedAt: string,
  overrides: Partial<EntryVersion> = {},
): EntryVersion => {
  const fields: Partial<LogEntry> = entry('e1');
  delete fields.versionId;
  return {
    ...(fields as LogEntry),
    id,
    entryId: 'e1',
    changeType: 'edit',
    replacedAt,
    ...overrides,
  };
};

const food = (id: string): SavedFood => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  schemaVersion: 1,
  name: 'Oats',
  referenceQuantity: { amount: 100, unit: 'g' },
  macros,
  source: 'ai',
  lastUsedAt: NOW,
});

const goal = (id: string, effectiveFrom = '2026-11-04'): ProteinGoal => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  schemaVersion: 1,
  effectiveFrom,
  grams: 150,
});

const calorieGoal = (
  id: string,
  effectiveFrom = '2026-11-04',
  kcal: number | null = 2000,
): CalorieGoal => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  schemaVersion: 1,
  effectiveFrom,
  kcal,
});

// Feature 011: weigh-ins are one a day, like goals, and can be deleted, like entries.
const weighIn = (id: string, dayKey = '2026-11-04', amount = 177.3): WeighIn => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  schemaVersion: 1,
  dayKey,
  weighedAt: NOW,
  weight: { amount, unit: 'lb' },
});

let db: Db;
let changes: ReturnType<typeof createChanges>;
let n = 0;

beforeEach(async () => {
  db = await openDb(`remote-apply-test-${++n}-${Date.now()}`);
  changes = createChanges();
});

const apply = (pulled: PulledChange[], cursor = 9, serverNow = NOW) =>
  applyPulled(db, pulled, cursor, serverNow, changes);

describe('applyPulled', () => {
  it('writes records without queueing them', async () => {
    await apply([
      { type: 'entry', revision: 1, record: entry('e1') },
      { type: 'food', revision: 2, record: food('f1') },
      { type: 'goal', revision: 3, record: goal('g1') },
      { type: 'version', revision: 4, record: version('v1', NOW) },
    ]);

    expect(await db.get('entries', 'e1')).toEqual(entry('e1'));
    expect(await db.get('savedFoods', 'f1')).toEqual(food('f1'));
    expect(await db.get('proteinGoals', 'g1')).toEqual(goal('g1'));
    expect(await db.get('entryVersions', 'v1')).toEqual(version('v1', NOW));
    expect(await peek(db, 10)).toEqual([]);
  });

  it('saves the cursor and server time', async () => {
    await apply([{ type: 'entry', revision: 7, record: entry('e1') }], 7, NOW);

    expect(await db.get('meta', 'sync.cursor')).toBe(7);
    expect(await db.get('meta', 'sync.serverNow')).toBe(NOW);
  });

  it('removes a deleted entry', async () => {
    await db.put('entries', entry('e1'));

    await apply([{ type: 'entry', revision: 1, id: 'e1', deleted: true }]);

    expect(await db.get('entries', 'e1')).toBeUndefined();
  });

  it('leaves a record with a pending change for the push to settle', async () => {
    const repository = new IdbEntryRepository(db);
    const mine = await repository.create({ ...entry('x'), mealCategory: 'lunch' });

    await apply([
      { type: 'entry', revision: 1, record: entry(mine.id, { name: 'Theirs' }) },
      { type: 'entry', revision: 2, id: 'other', deleted: true },
    ]);

    expect((await db.get('entries', mine.id))!.name).toBe('Banana');
  });

  it('also leaves a pending entry alone when the pulled change is a deletion', async () => {
    const repository = new IdbEntryRepository(db);
    const mine = await repository.create({ ...entry('x'), mealCategory: 'lunch' });

    await apply([{ type: 'entry', revision: 1, id: mine.id, deleted: true }]);

    expect(await db.get('entries', mine.id)).toBeDefined();
  });

  it('always writes versions, which never change', async () => {
    await db.put('entryVersions', version('v1', NOW, { changeType: 'delete' }));
    await db.put('outbox', { key: 'version:v1', op: 'insert', seq: 1 });

    await apply([
      { type: 'version', revision: 1, record: version('v1', NOW, { changeType: 'edit' }) },
    ]);

    expect((await db.get('entryVersions', 'v1'))!.changeType).toBe('edit');
  });

  it('removes versions past 90 days by server time, however wrong this device clock is', async () => {
    await db.put('entryVersions', version('old', '2026-08-05T08:59:59.000Z'));
    await db.put('entryVersions', version('kept', '2026-08-06T09:00:01.000Z'));

    await apply([], 0, NOW);

    expect((await db.getAll('entryVersions')).map((v) => v.id)).toEqual(['kept']);
  });

  it('replaces a local goal for the same day under another id', async () => {
    await db.put('proteinGoals', goal('mine'));

    await apply([{ type: 'goal', revision: 1, record: goal('canonical') }]);

    expect((await db.getAll('proteinGoals')).map((g) => g.id)).toEqual(['canonical']);
  });

  it('keeps a pending local goal for the same day, for the push to merge', async () => {
    const goals = new IdbProteinGoalRepository(db);
    const mine = await goals.setGoal('2026-11-04', 140);

    await apply([{ type: 'goal', revision: 1, record: goal('canonical') }]);

    expect((await db.getAll('proteinGoals')).map((g) => g.id)).toEqual([mine.id]);
  });

  it('writes a pulled calorie goal without queueing it, and says so', async () => {
    const listener = vi.fn();
    changes.subscribe(listener);

    await apply([{ type: 'calorieGoal', revision: 1, record: calorieGoal('c1') }]);

    expect(await db.get('calorieGoals', 'c1')).toEqual(calorieGoal('c1'));
    expect(await db.get('proteinGoals', 'c1')).toBeUndefined();
    expect(await peek(db, 10)).toEqual([]);
    expect([...listener.mock.calls[0]![0]]).toEqual(['calorieGoal']);
  });

  it('replaces a local calorie goal for the same day under another id', async () => {
    await db.put('calorieGoals', calorieGoal('mine'));

    await apply([
      { type: 'calorieGoal', revision: 1, record: calorieGoal('canonical', '2026-11-04', 1800) },
    ]);

    expect(await db.getAll('calorieGoals')).toEqual([calorieGoal('canonical', '2026-11-04', 1800)]);
  });

  it('keeps a pending local calorie goal for the same day, for the push to merge', async () => {
    const mine = await new IdbCalorieGoalRepository(db).setGoal('2026-11-04', 2200);

    await apply([{ type: 'calorieGoal', revision: 1, record: calorieGoal('canonical') }]);

    expect((await db.getAll('calorieGoals')).map((g) => g.id)).toEqual([mine.id]);
  });

  it('leaves a protein goal for the same day alone', async () => {
    await db.put('proteinGoals', goal('protein'));

    await apply([{ type: 'calorieGoal', revision: 1, record: calorieGoal('calories') }]);

    expect((await db.getAll('proteinGoals')).map((g) => g.id)).toEqual(['protein']);
  });

  it('tells subscribers once a page, with what changed', async () => {
    const listener = vi.fn();
    changes.subscribe(listener);

    await apply([
      { type: 'entry', revision: 1, record: entry('e1') },
      { type: 'entry', revision: 2, record: entry('e2') },
      { type: 'food', revision: 3, record: food('f1') },
    ]);

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith(new Set(['entry', 'food']), 'remote');
  });

  it('says nothing about an empty page', async () => {
    const listener = vi.fn();
    changes.subscribe(listener);

    await apply([]);

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('applyPulled: weigh-ins and settings', () => {
  it('writes pulled weigh-ins and settings without queueing them, and says so', async () => {
    const listener = vi.fn();
    changes.subscribe(listener);
    const settings = {
      id: 's1',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
      weightUnit: 'kg' as const,
    };

    await apply([
      { type: 'weighIn', revision: 1, record: weighIn('w1') },
      { type: 'settings', revision: 2, record: settings },
    ]);

    expect(await db.getAll('weighIns')).toEqual([weighIn('w1')]);
    expect(await db.getAll('settings')).toEqual([settings]);
    expect(await peek(db, 10)).toEqual([]);
    expect([...listener.mock.calls[0]![0]].sort()).toEqual(['settings', 'weighIn']);
  });

  it('replaces a local weigh-in for the same day under another id', async () => {
    await db.put('weighIns', weighIn('mine'));

    await apply([
      { type: 'weighIn', revision: 1, record: weighIn('canonical', '2026-11-04', 176) },
    ]);

    expect(await db.getAll('weighIns')).toEqual([weighIn('canonical', '2026-11-04', 176)]);
  });

  it('keeps a pending local weigh-in for the same day, for the push to merge', async () => {
    await db.put('weighIns', weighIn('mine'));
    await db.put('outbox', { key: 'weighIn:mine', op: 'upsert', seq: 1 });

    await apply([{ type: 'weighIn', revision: 1, record: weighIn('canonical') }]);

    expect((await db.getAll('weighIns')).map((w) => w.id)).toEqual(['mine']);
  });

  it('removes a deleted weigh-in, unless a change of its own is waiting', async () => {
    await db.put('weighIns', weighIn('gone'));
    await db.put('weighIns', weighIn('edited', '2026-11-05'));
    await db.put('outbox', { key: 'weighIn:edited', op: 'upsert', seq: 1 });

    await apply([
      { type: 'weighIn', revision: 1, id: 'gone', deleted: true },
      { type: 'weighIn', revision: 2, id: 'edited', deleted: true },
    ]);

    expect((await db.getAll('weighIns')).map((w) => w.id)).toEqual(['edited']);
  });

  it('keeps one settings record: a pulled one replaces a local one under another id', async () => {
    await db.put('settings', {
      id: 'mine',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
      weightUnit: 'lb',
    });
    const server = {
      id: 'server',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
      weightUnit: 'kg' as const,
    };

    await apply([{ type: 'settings', revision: 1, record: server }]);

    expect(await db.getAll('settings')).toEqual([server]);
  });

  it('keeps pending local settings, for the push to merge', async () => {
    const mine = {
      id: 'mine',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
      weightUnit: 'lb' as const,
    };
    await db.put('settings', mine);
    await db.put('outbox', { key: 'settings:mine', op: 'upsert', seq: 1 });

    await apply([
      { type: 'settings', revision: 1, record: { ...mine, id: 'server', weightUnit: 'kg' } },
    ]);

    expect(await db.getAll('settings')).toEqual([mine]);
  });
});

describe('changes', () => {
  it('stops telling a listener that unsubscribed', () => {
    const listener = vi.fn();
    const unsubscribe = changes.subscribe(listener);

    unsubscribe();
    changes.emit(new Set(['entry']));

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('applyMerges', () => {
  it('moves a merged food to its canonical id and repoints what links to it', async () => {
    await db.put('savedFoods', food('alias'));
    // Feature 009: each food of a meal links on its own, so only the aliased food moves.
    await db.put(
      'entries',
      entry('e1', {
        items: [
          item('Oats', {}, { savedFoodId: 'alias' }),
          item('Milk', {}, { savedFoodId: 'other' }),
        ],
      }),
    );
    await db.put('entries', entry('e2', { items: [item('Rice', {}, { savedFoodId: 'other' })] }));
    await db.put(
      'entryVersions',
      version('v1', NOW, { items: [item('Oats', {}, { savedFoodId: 'alias' })] }),
    );

    await applyMerges(db, [{ type: 'food', id: 'alias', canonicalId: 'canonical' }], changes);

    expect(await db.get('savedFoods', 'alias')).toBeUndefined();
    expect(await db.get('savedFoods', 'canonical')).toMatchObject({
      id: 'canonical',
      name: 'Oats',
    });
    expect((await db.get('entries', 'e1'))!.items.map((i) => i.savedFoodId)).toEqual([
      'canonical',
      'other',
    ]);
    expect((await db.get('entries', 'e2'))!.items[0]!.savedFoodId).toBe('other');
    expect((await db.get('entryVersions', 'v1'))!.items[0]!.savedFoodId).toBe('canonical');
  });

  it('moves a merged goal to its canonical id', async () => {
    await db.put('proteinGoals', goal('alias'));

    await applyMerges(db, [{ type: 'goal', id: 'alias', canonicalId: 'canonical' }], changes);

    expect((await db.getAll('proteinGoals')).map((g) => g.id)).toEqual(['canonical']);
  });

  it('moves a merged calorie goal to its canonical id and drops its queued change', async () => {
    await db.put('calorieGoals', calorieGoal('alias'));
    await db.put('outbox', { key: 'calorieGoal:alias', op: 'upsert', seq: 1 });

    await applyMerges(
      db,
      [{ type: 'calorieGoal', id: 'alias', canonicalId: 'canonical' }],
      changes,
    );

    expect((await db.getAll('calorieGoals')).map((g) => g.id)).toEqual(['canonical']);
    expect(await peek(db, 10)).toEqual([]);
  });

  it('moves a merged weigh-in to its canonical id and drops its queued change', async () => {
    await db.put('weighIns', weighIn('alias'));
    await db.put('outbox', { key: 'weighIn:alias', op: 'upsert', seq: 1 });

    await applyMerges(db, [{ type: 'weighIn', id: 'alias', canonicalId: 'canonical' }], changes);

    expect(await db.getAll('weighIns')).toEqual([weighIn('canonical')]);
    expect(await peek(db, 10)).toEqual([]);
  });

  it('moves merged settings to the canonical id', async () => {
    await db.put('settings', {
      id: 'alias',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
      weightUnit: 'kg',
    });

    await applyMerges(db, [{ type: 'settings', id: 'alias', canonicalId: 'canonical' }], changes);

    expect((await db.getAll('settings')).map((s) => [s.id, s.weightUnit])).toEqual([
      ['canonical', 'kg'],
    ]);
  });

  it('drops a queued change for the old id', async () => {
    await db.put('savedFoods', food('alias'));
    await db.put('outbox', { key: 'food:alias', op: 'upsert', seq: 1 });

    await applyMerges(db, [{ type: 'food', id: 'alias', canonicalId: 'canonical' }], changes);

    expect(await peek(db, 10)).toEqual([]);
  });

  it('keeps the canonical record when it is already here', async () => {
    await db.put('savedFoods', food('alias'));
    await db.put('savedFoods', { ...food('canonical'), name: 'Rolled oats' });

    await applyMerges(db, [{ type: 'food', id: 'alias', canonicalId: 'canonical' }], changes);

    expect((await db.getAll('savedFoods')).map((f) => f.name)).toEqual(['Rolled oats']);
  });
});
