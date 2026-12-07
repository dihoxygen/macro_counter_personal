import type { DayKey } from '../domain/types';
import { RECORD_SCHEMA_VERSION, syncTransaction, type Db } from './db';
import { laterThan } from './entryRepository';
import { newId } from './ids';
import { enqueue } from './outbox';
import { CalorieGoalSchema, type CalorieGoal } from './records';
import type { CalorieGoalRepository } from './repositories';

/** The calorie goal (feature 008): the protein goal's rules, in its own store (research R1, R4). */
export class IdbCalorieGoalRepository implements CalorieGoalRepository {
  private readonly db: Db;
  private readonly onWrite: () => void;

  constructor(db: Db, onWrite: () => void = () => {}) {
    this.db = db;
    this.onWrite = onWrite;
  }

  /** Records the goal from `effectiveFrom` on; a second change on the same day replaces the first. */
  async setGoal(effectiveFrom: DayKey, kcal: number | null): Promise<CalorieGoal> {
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('calorieGoals');
    const existing = await store.index('effectiveFrom').get(effectiveFrom);
    const now = new Date().toISOString();
    const goal = CalorieGoalSchema.parse({
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: existing ? laterThan(existing.updatedAt) : now,
      schemaVersion: RECORD_SCHEMA_VERSION,
      effectiveFrom,
      kcal,
    });
    await store.put(goal);
    await enqueue(tx, `calorieGoal:${goal.id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return goal;
  }

  /** The full history, oldest first. */
  listAll(): Promise<CalorieGoal[]> {
    return this.db.getAllFromIndex('calorieGoals', 'effectiveFrom');
  }
}
