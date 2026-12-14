import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { openDb, SCHEMA_VERSION } from '../../../src/data/db';
import { SettingsSchema, WeighInSchema } from '../../../src/data/records';

// Feature 011 T012: IndexedDB v5 adds the weigh-in and settings stores and pulls everything again once, so a device
// that skipped weigh-ins before it updated receives them (research R11). Nothing else changes.

let n = 0;
const uniqueName = () => `schema-v5-${++n}-${Date.now()}`;

const calorieGoal = {
  id: 'cg-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  schemaVersion: 1,
  effectiveFrom: '2026-11-01',
  kcal: 2000,
};

/** A database as feature 009 left it, at version 4, with a cursor and a queued change. */
async function v4Database() {
  const name = uniqueName();
  const old = await openDB(name, 4, {
    upgrade(db) {
      db.createObjectStore('entries', { keyPath: 'id' }).createIndex('dayKey', 'dayKey');
      db.createObjectStore('savedFoods', { keyPath: 'id' }).createIndex('lastUsedAt', 'lastUsedAt');
      db.createObjectStore('proteinGoals', { keyPath: 'id' }).createIndex(
        'effectiveFrom',
        'effectiveFrom',
        { unique: true },
      );
      db.createObjectStore('meta');
      const versions = db.createObjectStore('entryVersions', { keyPath: 'id' });
      versions.createIndex('entryId', 'entryId');
      versions.createIndex('dayKey', 'dayKey');
      versions.createIndex('replacedAt', 'replacedAt');
      db.createObjectStore('outbox', { keyPath: 'key' }).createIndex('seq', 'seq');
      db.createObjectStore('quarantine', { keyPath: 'key' });
      db.createObjectStore('calorieGoals', { keyPath: 'id' }).createIndex(
        'effectiveFrom',
        'effectiveFrom',
        { unique: true },
      );
    },
  });
  await old.put('calorieGoals', calorieGoal);
  await old.put('outbox', { key: `calorieGoal:${calorieGoal.id}`, op: 'upsert', seq: 7 });
  await old.put('meta', 7, 'outboxSeq');
  await old.put('meta', 42, 'sync.cursor');
  await old.put('meta', 4, 'schemaVersion');
  old.close();
  return name;
}

const weighIn = {
  id: 'w-1',
  createdAt: '2026-12-14T07:12:00.000Z',
  updatedAt: '2026-12-14T07:12:00.000Z',
  schemaVersion: 1,
  dayKey: '2026-12-14',
  weighedAt: '2026-12-14T07:12:00.000Z',
  weight: { amount: 177.3, unit: 'lb' },
};

describe('schema v5', () => {
  it('is the current version', () => {
    expect(SCHEMA_VERSION).toBe(5);
  });

  it('adds the weigh-in store, keyed by id with a non-unique day index', async () => {
    const db = await openDb(await v4Database());
    const tx = db.transaction('weighIns');

    expect(tx.store.keyPath).toBe('id');
    expect(tx.store.index('dayKey').unique).toBe(false);
    expect(db.transaction('settings').store.keyPath).toBe('id');
  });

  it('pulls everything again once, and keeps the queue and other records as they were', async () => {
    const db = await openDb(await v4Database());

    expect(await db.get('meta', 'sync.cursor')).toBe(0);
    expect(await db.getAll('calorieGoals')).toEqual([calorieGoal]);
    expect(await db.getAll('outbox')).toEqual([{ key: 'calorieGoal:cg-1', op: 'upsert', seq: 7 }]);
    expect(await db.get('meta', 'outboxSeq')).toBe(7);
    expect(await db.get('meta', 'schemaVersion')).toBe(5);
  });

  it('opens a new database with both stores empty', async () => {
    const db = await openDb(uniqueName());

    expect(await db.getAll('weighIns')).toEqual([]);
    expect(await db.getAll('settings')).toEqual([]);
  });
});

describe('WeighInSchema', () => {
  it.each([
    [20, 'lb'],
    [700, 'lb'],
    [9.0718474, 'kg'],
    [317.514659, 'kg'],
  ])('accepts %s %s', (amount, unit) => {
    expect(WeighInSchema.safeParse({ ...weighIn, weight: { amount, unit } }).success).toBe(true);
  });

  it.each([
    [19.9, 'lb'],
    [700.1, 'lb'],
    [9, 'kg'],
    [317.6, 'kg'],
    [Number.NaN, 'lb'],
    [80, 'st'],
  ])('refuses %s %s', (amount, unit) => {
    expect(WeighInSchema.safeParse({ ...weighIn, weight: { amount, unit } }).success).toBe(false);
  });

  it('needs a day key and a time', () => {
    expect(WeighInSchema.safeParse({ ...weighIn, dayKey: '2026-02-30' }).success).toBe(false);
    expect(WeighInSchema.safeParse({ ...weighIn, weighedAt: undefined }).success).toBe(false);
  });
});

describe('SettingsSchema', () => {
  const settings = {
    id: 's-1',
    createdAt: weighIn.createdAt,
    updatedAt: weighIn.updatedAt,
    schemaVersion: 1,
  };

  it.each(['kg', 'lb'])('accepts %s', (weightUnit) => {
    expect(SettingsSchema.safeParse({ ...settings, weightUnit }).success).toBe(true);
  });

  it.each(['st', '', 'KG', undefined])('refuses %s', (weightUnit) => {
    expect(SettingsSchema.safeParse({ ...settings, weightUnit }).success).toBe(false);
  });
});
