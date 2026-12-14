import { beforeEach, describe, expect, it } from 'vitest';
import { createChanges } from '../../../src/data/changes';
import { openDb, type Db } from '../../../src/data/db';
import { peek } from '../../../src/data/outbox';
import { applyPulled } from '../../../src/data/remoteApply';
import { IdbSettingsRepository } from '../../../src/data/settingsRepository';
import type { SettingsRepository } from '../../../src/data/repositories';

// Feature 011 T014: one settings record per person; no record means pounds (FR-006).

let db: Db;
let repo: SettingsRepository;
let n = 0;

beforeEach(async () => {
  db = await openDb(`settings-test-${++n}-${Date.now()}`);
  repo = new IdbSettingsRepository(db);
});

describe('IdbSettingsRepository', () => {
  it('is pounds with no record', async () => {
    expect(await repo.getWeightUnit()).toBe('lb');
  });

  it('creates the one record and queues it for sync', async () => {
    await repo.setWeightUnit('kg');

    expect(await repo.getWeightUnit()).toBe('kg');
    const [record] = await db.getAll('settings');
    expect(record).toMatchObject({ weightUnit: 'kg', schemaVersion: 1 });
    expect((await peek(db, 10)).map((item) => item.key)).toEqual([`settings:${record!.id}`]);
  });

  it('updates the same record when set again', async () => {
    await repo.setWeightUnit('kg');
    const [first] = await db.getAll('settings');
    await repo.setWeightUnit('lb');
    const all = await db.getAll('settings');

    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: first!.id, createdAt: first!.createdAt, weightUnit: 'lb' });
    expect(all[0]!.updatedAt > first!.updatedAt).toBe(true);
  });

  it('a pulled record replaces the local one', async () => {
    await repo.setWeightUnit('lb');
    await db.clear('outbox');
    const pulled = {
      id: 'server-settings',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:00.000Z',
      schemaVersion: 1,
      weightUnit: 'kg' as const,
    };

    await applyPulled(
      db,
      [{ type: 'settings', revision: 9, record: pulled }],
      9,
      '2026-12-14T00:00:00.000Z',
      createChanges(),
    );

    expect(await db.getAll('settings')).toEqual([pulled]);
    expect(await repo.getWeightUnit()).toBe('kg');
  });
});
