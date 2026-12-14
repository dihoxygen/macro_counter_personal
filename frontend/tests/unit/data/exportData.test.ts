import { saveFoodFrom } from '../../../src/test/meals';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../../src/data/db';
import { IdbDevicePreferences } from '../../../src/data/devicePreferences';
import { IdbEntryRepository } from '../../../src/data/entryRepository';
import { IdbEntryVersionRepository } from '../../../src/data/entryVersionRepository';
import { buildExport, exportFileName, readExport } from '../../../src/data/exportData';
import { IdbCalorieGoalRepository } from '../../../src/data/calorieGoalRepository';
import { IdbProteinGoalRepository } from '../../../src/data/proteinGoalRepository';
import type { NewEntry } from '../../../src/data/repositories';
import { IdbSavedFoodRepository } from '../../../src/data/savedFoodRepository';
import { IdbSettingsRepository } from '../../../src/data/settingsRepository';
import { IdbWeighInRepository } from '../../../src/data/weighInRepository';

const banana: NewEntry = {
  dayKey: '2026-11-04',
  loggedAt: '2026-11-04T08:00:00.000Z',
  name: 'Banana',
  items: [
    {
      name: 'Banana',
      quantity: { amount: 33.333333333333336, unit: 'g' },
      macros: { kcal: 123.456789, proteinG: 1.3, carbsG: 27.5, fatG: 0.4 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'breakfast',
};

let db: Db;
let n = 0;

const sourcesFor = (database: Db) => ({
  entries: new IdbEntryRepository(database),
  savedFoods: new IdbSavedFoodRepository(database),
  goals: new IdbProteinGoalRepository(database),
  calorieGoals: new IdbCalorieGoalRepository(database),
  entryVersions: new IdbEntryVersionRepository(database),
  weighIns: new IdbWeighInRepository(
    database,
    () => {},
    () => new Date('2026-11-04T12:00:00'),
  ),
  settings: new IdbSettingsRepository(database),
});

let sources: ReturnType<typeof sourcesFor>;

beforeEach(async () => {
  db = await openDb(`export-test-${++n}-${Date.now()}`);
  sources = sourcesFor(db);
});

describe('buildExport', () => {
  it('holds every record type under a versioned header', () => {
    const file = buildExport(
      {
        entries: [],
        savedFoods: [],
        proteinGoals: [],
        calorieGoals: [],
        entryVersions: [],
        weighIns: [],
        settings: null,
      },
      new Date('2026-11-04T09:00:00.000Z'),
    );

    expect(file).toEqual({
      format: 'macro-counter-export',
      formatVersion: 4,
      exportedAt: '2026-11-04T09:00:00.000Z',
      entries: [],
      savedFoods: [],
      proteinGoals: [],
      calorieGoals: [],
      entryVersions: [],
      weighIns: [],
      settings: null,
    });
  });
});

describe('readExport', () => {
  it('collects everything on the device, at full precision', async () => {
    const entry = await sources.entries.create(banana);
    await sources.entries.update(entry.id, { name: 'Plantain' });
    await saveFoodFrom(sources.savedFoods, banana);
    await sources.goals.setGoal('2026-11-04', 150);
    await sources.calorieGoals.setGoal('2026-11-03', 2150.5);
    await sources.calorieGoals.setGoal('2026-11-04', null);

    const file = await readExport(sources, new Date());

    expect(file.entries).toHaveLength(1);
    expect(file.entries[0]!.items[0]!.macros.kcal).toBe(123.456789);
    expect(file.entries[0]!.items[0]!.quantity.amount).toBe(33.333333333333336);
    expect(file.entryVersions.map((v) => v.name)).toEqual(['Banana']);
    expect(file.savedFoods).toHaveLength(1);
    expect(file.proteinGoals).toHaveLength(1);
    expect(file.calorieGoals.map((g) => [g.effectiveFrom, g.kcal])).toEqual([
      ['2026-11-03', 2150.5],
      ['2026-11-04', null],
    ]);
  });

  it('holds weigh-ins as typed and the settings record (feature 011)', async () => {
    await sources.weighIns.saveForDay(
      '2026-11-03',
      { amount: 80.45, unit: 'kg' },
      '2026-11-03T07:00:00.000Z',
    );
    await sources.weighIns.saveForDay(
      '2026-11-04',
      { amount: 177.3, unit: 'lb' },
      '2026-11-04T07:00:00.000Z',
    );

    const before = await readExport(sources, new Date());
    await sources.settings.setWeightUnit('kg');
    const after = await readExport(sources, new Date());

    expect(before.weighIns.map((w) => w.weight)).toEqual([
      { amount: 80.45, unit: 'kg' },
      { amount: 177.3, unit: 'lb' },
    ]);
    expect(before.settings).toBeNull();
    expect(after.settings).toMatchObject({ weightUnit: 'kg' });
  });

  it('leaves out what only makes sense on this device', async () => {
    await sources.entries.create(banana);
    await new IdbDevicePreferences(db).setCameraId('camera-secret');

    const text = JSON.stringify(await readExport(sources, new Date()));

    expect(text).not.toContain('camera-secret');
    expect(text).not.toContain('outbox');
    expect(text).not.toContain('quarantine');
    expect(text).not.toContain('sync.cursor');
  });

  it('reads only the database it was given', async () => {
    await sources.entries.create(banana);
    const other = await openDb(`export-other-${++n}-${Date.now()}`);

    expect((await readExport(sourcesFor(other), new Date())).entries).toEqual([]);
  });
});

describe('exportFileName', () => {
  it('names the local day', () => {
    expect(exportFileName(new Date(2026, 10, 4, 23, 30))).toBe(
      'macro-counter-export-2026-11-04.json',
    );
  });
});
