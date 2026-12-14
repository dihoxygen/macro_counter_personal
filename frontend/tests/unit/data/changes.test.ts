import { saveFoodFrom } from '../../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { createChanges, type ChangedType } from '../../../src/data/changes';
import { openDb } from '../../../src/data/db';
import type { NewEntry } from '../../../src/data/repositories';
import { createUserRepositories } from '../../../src/data/userRepositories';

const banana: NewEntry = {
  dayKey: '2026-11-20',
  loggedAt: '2026-11-20T08:00:00.000Z',
  name: 'Banana',
  items: [
    {
      name: 'Banana',
      quantity: { amount: 120, unit: 'g' },
      macros: { kcal: 107, proteinG: 1.3, carbsG: 27.5, fatG: 0.4 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'breakfast',
};

// Feature 008 (research R6): the pinned calorie bar hears this device's own writes too, through the same bus.
describe('createChanges', () => {
  it('passes on where a change came from, remote by default', () => {
    const changes = createChanges();
    const listener = vi.fn();
    changes.subscribe(listener);

    changes.emit(new Set<ChangedType>(['entry']));
    changes.emit(new Set<ChangedType>(['calorieGoal']), 'local');

    expect(listener.mock.calls.map(([types, source]) => [[...types], source])).toEqual([
      [['entry'], 'remote'],
      [['calorieGoal'], 'local'],
    ]);
  });
});

describe('createUserRepositories', () => {
  async function setup() {
    const changes = createChanges();
    const heard: [ChangedType[], string][] = [];
    changes.subscribe((types, source) => heard.push([[...types], source]));
    const notifySync = vi.fn();
    const db = await openDb(`user-repos-${Math.random()}`);
    return { repos: createUserRepositories(db, changes, notifySync), heard, notifySync };
  }

  it('announces every entry write, restores included, as a local entry change, and nudges sync', async () => {
    const { repos, heard, notifySync } = await setup();

    const entry = await repos.entries.create(banana);
    await repos.entries.update(entry.id, { name: 'Plantain' });
    await repos.entries.delete(entry.id);
    const [deleted] = await repos.entryVersions.listDeletedForDay('2026-11-20');
    await repos.entryVersions.restore(deleted!.id);

    expect(heard).toEqual([
      [['entry'], 'local'],
      [['entry'], 'local'],
      [['entry'], 'local'],
      [['entry'], 'local'],
    ]);
    expect(notifySync).toHaveBeenCalledTimes(4);
  });

  it('announces goal, calorie goal and saved food writes with their own types', async () => {
    const { repos, heard } = await setup();

    await repos.goals.setGoal('2026-11-20', 150);
    await repos.calorieGoals.setGoal('2026-11-20', 2000);
    await saveFoodFrom(repos.savedFoods, banana);

    expect(heard).toEqual([
      [['goal'], 'local'],
      [['calorieGoal'], 'local'],
      [['food'], 'local'],
    ]);
  });

  it('announces weigh-in and settings writes with their own types (feature 011)', async () => {
    const { repos, heard } = await setup();

    await repos.weighIns.saveForDay(
      '2026-11-04',
      { amount: 177.3, unit: 'lb' },
      '2026-11-04T07:00:00.000Z',
    );
    await repos.settings.setWeightUnit('kg');

    expect(heard).toEqual([
      [['weighIn'], 'local'],
      [['settings'], 'local'],
    ]);
  });
});
