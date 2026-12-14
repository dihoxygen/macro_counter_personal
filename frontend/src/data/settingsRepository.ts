import type { WeightUnit } from '../domain/weight/units';
import { RECORD_SCHEMA_VERSION, syncTransaction, type Db } from './db';
import { laterThan } from './entryRepository';
import { newId } from './ids';
import { enqueue } from './outbox';
import { SettingsSchema, type Settings } from './records';
import type { SettingsRepository } from './repositories';

/** No record means pounds (feature 011, FR-006). */
export const DEFAULT_WEIGHT_UNIT: WeightUnit = 'lb';

/** The account's settings (feature 011): one synced record, whatever id the server settles on (research R4). */
export class IdbSettingsRepository implements SettingsRepository {
  private readonly db: Db;
  private readonly onWrite: () => void;

  constructor(db: Db, onWrite: () => void = () => {}) {
    this.db = db;
    this.onWrite = onWrite;
  }

  async get(): Promise<Settings | null> {
    return (await this.db.getAll('settings', undefined, 1))[0] ?? null;
  }

  async getWeightUnit(): Promise<WeightUnit> {
    return (await this.get())?.weightUnit ?? DEFAULT_WEIGHT_UNIT;
  }

  async setWeightUnit(weightUnit: WeightUnit): Promise<Settings> {
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('settings');
    const [existing] = await store.getAll(undefined, 1);
    const now = new Date().toISOString();
    const settings = SettingsSchema.parse({
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: existing ? laterThan(existing.updatedAt) : now,
      schemaVersion: RECORD_SCHEMA_VERSION,
      weightUnit,
    });
    await store.put(settings);
    await enqueue(tx, `settings:${settings.id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return settings;
  }
}
