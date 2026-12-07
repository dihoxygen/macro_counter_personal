import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IdbCalorieGoalRepository } from '../../../src/data/calorieGoalRepository';
import { openDb, type Db } from '../../../src/data/db';
import { peek } from '../../../src/data/outbox';
import { IdbProteinGoalRepository } from '../../../src/data/proteinGoalRepository';
import { CalorieGoalSchema } from '../../../src/data/records';
import type { CalorieGoalRepository } from '../../../src/data/repositories';

let db: Db;
let repo: CalorieGoalRepository;
let n = 0;

beforeEach(async () => {
  db = await openDb(`calorie-goals-test-${++n}-${Date.now()}`);
  repo = new IdbCalorieGoalRepository(db);
});

// Feature 008: the calorie goal is its own synced record, beside the protein goal (research R1, data-model.md).
describe('IdbCalorieGoalRepository', () => {
  it('stores a goal with sync-ready metadata and queues it for sync', async () => {
    const goal = await repo.setGoal('2026-11-20', 2200);

    expect(goal).toMatchObject({ effectiveFrom: '2026-11-20', kcal: 2200, schemaVersion: 1 });
    expect(goal.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await repo.listAll()).toEqual([goal]);
    expect((await peek(db, 10)).map((item) => item.key)).toEqual([`calorieGoal:${goal.id}`]);
  });

  it('keeps a decimal goal at full precision', async () => {
    expect((await repo.setGoal('2026-11-20', 2150.5)).kcal).toBe(2150.5);
  });

  it('stores null to record that the goal was cleared', async () => {
    await repo.setGoal('2026-11-20', null);
    expect((await repo.listAll())[0]!.kcal).toBeNull();
  });

  it.each([0, -10, 20000.01, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s kcal and stores nothing', async (bad) => {
    await expect(repo.setGoal('2026-11-20', bad)).rejects.toThrow();
    expect(await repo.listAll()).toEqual([]);
    expect(await peek(db, 10)).toEqual([]);
  });

  it('accepts the limits 1 and 20000', async () => {
    await repo.setGoal('2026-11-19', 1);
    await repo.setGoal('2026-11-20', 20000);
    expect((await repo.listAll()).map((g) => g.kcal)).toEqual([1, 20000]);
  });

  it("setting a goal twice on the same day replaces that day's record", async () => {
    const first = await repo.setGoal('2026-11-20', 2200);
    const second = await repo.setGoal('2026-11-20', 2000);

    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt > first.updatedAt).toBe(true);
    expect(await repo.listAll()).toEqual([second]);
    expect(await peek(db, 10)).toHaveLength(1);
  });

  it('listAll returns the full history, oldest first', async () => {
    await repo.setGoal('2026-11-20', 2000);
    await repo.setGoal('2026-11-18', 2200);
    expect((await repo.listAll()).map((g) => [g.effectiveFrom, g.kcal])).toEqual([
      ['2026-11-18', 2200],
      ['2026-11-20', 2000],
    ]);
  });

  it('never touches the protein goal (FR-004)', async () => {
    const protein = new IdbProteinGoalRepository(db);
    const before = await protein.setGoal('2026-11-20', 150);

    await repo.setGoal('2026-11-20', 2000);
    await repo.setGoal('2026-11-20', null);

    expect(await protein.listAll()).toEqual([before]);
  });

  it('tells the app a write happened', async () => {
    const onWrite = vi.fn();
    await new IdbCalorieGoalRepository(db, onWrite).setGoal('2026-11-20', 2000);
    expect(onWrite).toHaveBeenCalledOnce();
  });
});

describe('CalorieGoalSchema', () => {
  const base = {
    id: 'g1',
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-20T08:00:00.000Z',
    schemaVersion: 1,
    effectiveFrom: '2026-11-20',
  };

  it.each([1, 2150.5, 20000, null])('accepts kcal %s', (kcal) => {
    expect(CalorieGoalSchema.safeParse({ ...base, kcal }).success).toBe(true);
  });

  it.each([0, -1, 20000.01, '2000'])('refuses kcal %s', (kcal) => {
    expect(CalorieGoalSchema.safeParse({ ...base, kcal }).success).toBe(false);
  });
});
