import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { openDb, SCHEMA_VERSION } from '../../../src/data/db';
import { toMealRecord } from '../../../src/data/mealConversion';
import { mealConversionPairs } from '../../../src/test/syncVectors';

// Feature 009 T011: the IndexedDB v4 upgrade turns every entry and version into a one-item meal, in place, and queues
// nothing: the server converts its own copy, so sending them again would only add work (research R4).

let n = 0;
const uniqueName = () => `schema-v4-${++n}-${Date.now()}`;

const pair = (type: 'entry' | 'version') => mealConversionPairs.find((p) => p.type === type)!;
const calorieGoal = {
  id: 'cg-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  schemaVersion: 1,
  effectiveFrom: '2026-11-01',
  kcal: 2000,
};
const food = {
  id: 'food-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  schemaVersion: 1,
  name: 'Toast',
  referenceQuantity: { amount: 1, unit: 'serving' },
  macros: { kcal: 80, proteinG: 3, carbsG: 15, fatG: 1 },
  source: 'manual',
  lastUsedAt: '2026-11-01T00:00:00.000Z',
};

/** A database as feature 008 left it, at version 3, holding single-food entries. */
async function v3Database() {
  const name = uniqueName();
  const old = await openDB(name, 3, {
    upgrade(db) {
      db.createObjectStore('entries', { keyPath: 'id' }).createIndex('dayKey', 'dayKey');
      db.createObjectStore('savedFoods', { keyPath: 'id' }).createIndex('lastUsedAt', 'lastUsedAt');
      db.createObjectStore('proteinGoals', { keyPath: 'id' }).createIndex('effectiveFrom', 'effectiveFrom', { unique: true });
      db.createObjectStore('meta');
      const versions = db.createObjectStore('entryVersions', { keyPath: 'id' });
      versions.createIndex('entryId', 'entryId');
      versions.createIndex('dayKey', 'dayKey');
      versions.createIndex('replacedAt', 'replacedAt');
      db.createObjectStore('outbox', { keyPath: 'key' }).createIndex('seq', 'seq');
      db.createObjectStore('quarantine', { keyPath: 'key' });
      db.createObjectStore('calorieGoals', { keyPath: 'id' }).createIndex('effectiveFrom', 'effectiveFrom', { unique: true });
    },
  });
  const entry = pair('entry').v1 as { id: string };
  const quarantined = { ...entry, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Set aside' };
  await old.put('entries', entry);
  await old.put('entries', quarantined);
  await old.put('entryVersions', pair('version').v1);
  await old.put('savedFoods', food);
  await old.put('calorieGoals', calorieGoal);
  await old.put('outbox', { key: `entry:${entry.id}`, op: 'upsert', seq: 1 });
  await old.put('quarantine', { key: `entry:${quarantined.id}`, reason: 'invalid_record', at: '2026-11-01T00:00:00.000Z' });
  await old.put('meta', 1, 'outboxSeq');
  await old.put('meta', 3, 'schemaVersion');
  old.close();
  return { name, entry, quarantined };
}

describe('schema v4', () => {
  it('is the current version', () => {
    expect(SCHEMA_VERSION).toBe(4);
  });

  it('converts each entry and version exactly as the shared vectors say', async () => {
    const { name, entry } = await v3Database();
    const db = await openDb(name);

    expect(await db.get('entries', entry.id)).toEqual(pair('entry').v2);
    expect(await db.get('entryVersions', (pair('version').v1 as { id: string }).id)).toEqual(pair('version').v2);
  });

  it('keeps every id, version id and time', async () => {
    const { name, entry } = await v3Database();
    const db = await openDb(name);
    const stored = await db.get('entries', entry.id);
    const v1 = pair('entry').v1 as Record<string, unknown>;

    expect(stored).toMatchObject({ id: v1.id, versionId: v1.versionId, updatedAt: v1.updatedAt, createdAt: v1.createdAt });
  });

  it('queues nothing new', async () => {
    const { name, entry } = await v3Database();
    const db = await openDb(name);

    expect(await db.getAll('outbox')).toEqual([{ key: `entry:${entry.id}`, op: 'upsert', seq: 1 }]);
    expect(await db.get('meta', 'outboxSeq')).toBe(1);
  });

  it('converts a record set aside, and leaves it set aside', async () => {
    const { name, quarantined } = await v3Database();
    const db = await openDb(name);

    expect(await db.get('entries', quarantined.id)).toEqual(toMealRecord(quarantined as never));
    expect(await db.count('quarantine')).toBe(1);
  });

  it('leaves calorie goals and saved foods as they were', async () => {
    const { name } = await v3Database();
    const db = await openDb(name);

    expect(await db.getAll('calorieGoals')).toEqual([calorieGoal]);
    expect(await db.getAll('savedFoods')).toEqual([food]);
    expect(await db.get('meta', 'schemaVersion')).toBe(4);
  });
});
