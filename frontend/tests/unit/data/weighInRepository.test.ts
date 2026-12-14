import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../../src/data/db';
import { peek } from '../../../src/data/outbox';
import { DayTakenError, IdbWeighInRepository } from '../../../src/data/weighInRepository';
import type { WeighInRepository } from '../../../src/data/repositories';

// Feature 011 T013: one weigh-in a day, stored as typed and queued for sync (data-model.md "WeighIn").

let db: Db;
let repo: WeighInRepository;
let writes: number;
let n = 0;
const now = new Date('2026-12-14T15:00:00');
const at = (time: string) => new Date(`2026-12-14T${time}`).toISOString();

beforeEach(async () => {
  db = await openDb(`weigh-ins-test-${++n}-${Date.now()}`);
  writes = 0;
  repo = new IdbWeighInRepository(
    db,
    () => writes++,
    () => now,
  );
});

describe('IdbWeighInRepository', () => {
  it('stores a weigh-in as typed and queues it for sync', async () => {
    const saved = await repo.saveForDay(
      '2026-12-14',
      { amount: 177.3, unit: 'lb' },
      at('07:12:00'),
    );

    expect(saved).toMatchObject({
      dayKey: '2026-12-14',
      weighedAt: at('07:12:00'),
      weight: { amount: 177.3, unit: 'lb' },
      schemaVersion: 1,
    });
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await peek(db, 10)).toEqual([
      expect.objectContaining({ key: `weighIn:${saved.id}`, op: 'upsert' }),
    ]);
    expect(writes).toBe(1);
  });

  it('a second save on the same day replaces the weight and time and keeps the id', async () => {
    const first = await repo.saveForDay(
      '2026-12-14',
      { amount: 177.3, unit: 'lb' },
      at('07:12:00'),
    );
    const second = await repo.saveForDay(
      '2026-12-14',
      { amount: 80.1, unit: 'kg' },
      at('08:00:00'),
    );

    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt > first.updatedAt).toBe(true);
    expect(second).toMatchObject({
      weighedAt: at('08:00:00'),
      weight: { amount: 80.1, unit: 'kg' },
    });
    expect(await repo.listAll()).toEqual([second]);
    expect(await peek(db, 10)).toHaveLength(1);
  });

  it('finds the weigh-in for a day, or null', async () => {
    const saved = await repo.saveForDay(
      '2026-12-13',
      { amount: 177.7, unit: 'lb' },
      at('07:00:00'),
    );

    expect(await repo.forDay('2026-12-13')).toEqual(saved);
    expect(await repo.forDay('2026-12-14')).toBeNull();
  });

  it('lists weigh-ins oldest day first', async () => {
    await repo.saveForDay('2026-12-14', { amount: 177.3, unit: 'lb' }, at('07:00:00'));
    await repo.saveForDay('2026-12-01', { amount: 180, unit: 'lb' }, at('07:00:00'));
    await repo.saveForDay('2026-12-07', { amount: 179, unit: 'lb' }, at('07:00:00'));

    expect((await repo.listAll()).map((w) => w.dayKey)).toEqual([
      '2026-12-01',
      '2026-12-07',
      '2026-12-14',
    ]);
  });

  it.each([
    [{ amount: 19.9, unit: 'lb' as const }, '2026-12-14'],
    [{ amount: 317.6, unit: 'kg' as const }, '2026-12-14'],
    [{ amount: Number.NaN, unit: 'lb' as const }, '2026-12-14'],
    [{ amount: 177.3, unit: 'lb' as const }, '2026-12-15'],
    [{ amount: 177.3, unit: 'lb' as const }, '2026-13-01'],
  ])('refuses %o on %s and stores nothing', async (weight, day) => {
    await expect(repo.saveForDay(day, weight, at('07:00:00'))).rejects.toThrow();
    expect(await repo.listAll()).toEqual([]);
    expect(await peek(db, 10)).toEqual([]);
    expect(writes).toBe(0);
  });

  describe('changing and deleting (US3)', () => {
    it('changes the weight, day and time, and queues it', async () => {
      const saved = await repo.saveForDay(
        '2026-12-13',
        { amount: 177.3, unit: 'lb' },
        at('07:00:00'),
      );
      await db.clear('outbox');

      const changed = await repo.update(saved.id, {
        weight: { amount: 80.2, unit: 'kg' },
        dayKey: '2026-12-12',
        weighedAt: new Date('2026-12-12T06:45:00').toISOString(),
      });

      expect(changed).toMatchObject({
        id: saved.id,
        dayKey: '2026-12-12',
        weight: { amount: 80.2, unit: 'kg' },
      });
      expect(changed.updatedAt > saved.updatedAt).toBe(true);
      expect(await repo.listAll()).toEqual([changed]);
      expect(await peek(db, 10)).toEqual([
        expect.objectContaining({ key: `weighIn:${saved.id}`, op: 'upsert' }),
      ]);
    });

    it('refuses to move onto a day another weigh-in holds, and changes nothing', async () => {
      const moving = await repo.saveForDay(
        '2026-12-13',
        { amount: 177.3, unit: 'lb' },
        at('07:00:00'),
      );
      await repo.saveForDay('2026-12-10', { amount: 178.1, unit: 'lb' }, at('07:00:00'));
      await db.clear('outbox');

      const attempt = repo.update(moving.id, {
        weight: moving.weight,
        dayKey: '2026-12-10',
        weighedAt: moving.weighedAt,
      });

      await expect(attempt).rejects.toBeInstanceOf(DayTakenError);
      await expect(attempt).rejects.toMatchObject({ dayKey: '2026-12-10' });
      expect(await repo.forDay('2026-12-13')).toEqual(moving);
      expect(await peek(db, 10)).toEqual([]);
    });

    it('refuses a future day or time', async () => {
      const saved = await repo.saveForDay(
        '2026-12-14',
        { amount: 177.3, unit: 'lb' },
        at('07:00:00'),
      );

      await expect(
        repo.update(saved.id, {
          weight: saved.weight,
          dayKey: '2026-12-15',
          weighedAt: saved.weighedAt,
        }),
      ).rejects.toThrow();
      await expect(
        repo.update(saved.id, {
          weight: saved.weight,
          dayKey: '2026-12-14',
          weighedAt: at('18:00:00'),
        }),
      ).rejects.toThrow();
      expect(await repo.listAll()).toEqual([saved]);
    });

    it('refuses to change a weigh-in that is not there', async () => {
      await expect(
        repo.update('nope', {
          weight: { amount: 177.3, unit: 'lb' },
          dayKey: '2026-12-14',
          weighedAt: at('07:00:00'),
        }),
      ).rejects.toThrow();
    });

    it('deletes, queueing the delete with its time', async () => {
      const saved = await repo.saveForDay(
        '2026-12-14',
        { amount: 177.3, unit: 'lb' },
        at('07:00:00'),
      );
      writes = 0;

      await repo.delete(saved.id);

      expect(await repo.listAll()).toEqual([]);
      const [item] = await peek(db, 10);
      expect(item).toMatchObject({ key: `weighIn:${saved.id}`, op: 'delete' });
      expect(item!.deletedAt! > saved.updatedAt).toBe(true);
      expect(writes).toBe(1);
    });

    it('does nothing when deleting a weigh-in that is already gone', async () => {
      await repo.delete('gone');

      expect(await peek(db, 10)).toEqual([]);
      expect(writes).toBe(0);
    });
  });
});
