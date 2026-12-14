import { toDayKey } from '../domain/days';
import type { DayKey } from '../domain/types';
import type { Weight } from '../domain/weight/units';
import { RECORD_SCHEMA_VERSION, syncTransaction, type Db } from './db';
import { laterThan } from './entryRepository';
import { newId } from './ids';
import { enqueue } from './outbox';
import { WeighInSchema, type WeighIn } from './records';
import type { WeighInPatch, WeighInRepository } from './repositories';

/** Moving a weigh-in onto a day another one holds (FR-016). Nothing was changed. */
export class DayTakenError extends Error {
  readonly dayKey: DayKey;

  constructor(dayKey: DayKey) {
    super(`There is already a weigh-in on ${dayKey}.`);
    this.name = 'DayTakenError';
    this.dayKey = dayKey;
  }
}

/** Weigh-ins (feature 011): one a day, stored as typed and queued for sync (data-model.md "WeighIn"). */
export class IdbWeighInRepository implements WeighInRepository {
  private readonly db: Db;
  private readonly onWrite: () => void;
  private readonly now: () => Date;

  constructor(db: Db, onWrite: () => void = () => {}, now: () => Date = () => new Date()) {
    this.db = db;
    this.onWrite = onWrite;
    this.now = now;
  }

  /** Records the day's weight; a second save on the same day replaces the first (FR-003). Never for a future day. */
  async saveForDay(dayKey: DayKey, weight: Weight, weighedAt: string): Promise<WeighIn> {
    if (dayKey > toDayKey(this.now())) throw new Error('A weigh-in cannot be for a future day.');
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('weighIns');
    const existing = await store.index('dayKey').get(dayKey);
    const now = this.now().toISOString();
    const weighIn = WeighInSchema.parse({
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: existing ? laterThan(existing.updatedAt) : now,
      schemaVersion: RECORD_SCHEMA_VERSION,
      dayKey,
      weighedAt,
      weight,
    });
    await store.put(weighIn);
    await enqueue(tx, `weighIn:${weighIn.id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return weighIn;
  }

  /** Changes a weigh-in's weight, day and time. Never onto a day another weigh-in holds, or into the future. */
  async update(id: string, patch: WeighInPatch): Promise<WeighIn> {
    const now = this.now();
    if (patch.dayKey > toDayKey(now)) throw new Error('A weigh-in cannot be for a future day.');
    if (!(Date.parse(patch.weighedAt) <= now.getTime()))
      throw new Error('A weigh-in cannot be in the future.');
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('weighIns');
    const existing = await store.get(id);
    if (!existing) throw new Error('That weigh-in is gone.');
    const holder = await store.index('dayKey').get(patch.dayKey);
    if (holder && holder.id !== id) throw new DayTakenError(patch.dayKey);
    const weighIn = WeighInSchema.parse({
      ...existing,
      ...patch,
      updatedAt: laterThan(existing.updatedAt),
    });
    await store.put(weighIn);
    await enqueue(tx, `weighIn:${id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return weighIn;
  }

  /** Removes a weigh-in here and, once synced, everywhere. It never comes back (research R3). */
  async delete(id: string): Promise<void> {
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('weighIns');
    const existing = await store.get(id);
    if (!existing) {
      await tx.done;
      return;
    }
    await store.delete(id);
    await enqueue(tx, `weighIn:${id}`, 'delete', laterThan(existing.updatedAt));
    await tx.done;
    this.onWrite();
  }

  async forDay(dayKey: DayKey): Promise<WeighIn | null> {
    return (await this.db.getFromIndex('weighIns', 'dayKey', dayKey)) ?? null;
  }

  /** Every weigh-in, oldest day first. */
  listAll(): Promise<WeighIn[]> {
    return this.db.getAllFromIndex('weighIns', 'dayKey');
  }
}
