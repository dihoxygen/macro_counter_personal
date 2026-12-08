import { quickPickWindowStart, rankQuickPicks } from '../domain/quickPicks';
import type { DayKey, MealItem } from '../domain/types';
import { RECORD_SCHEMA_VERSION, syncTransaction, type Db } from './db';
import { newId } from './ids';
import { laterThan } from './entryRepository';
import { enqueue } from './outbox';
import { SavedFoodSchema, type SavedFood } from './records';
import type { SavedFoodRepository } from './repositories';

const normalize = (name: string) => name.trim().toLowerCase();

export class IdbSavedFoodRepository implements SavedFoodRepository {
  private readonly db: Db;
  private readonly onWrite: () => void;

  constructor(db: Db, onWrite: () => void = () => {}) {
    this.db = db;
    this.onWrite = onWrite;
  }

  async upsertFromItem(item: MealItem, usedAt: string): Promise<SavedFood> {
    const tx = syncTransaction(this.db);
    const store = tx.objectStore('savedFoods');
    const all = await store.getAll();
    const key = normalize(item.name);
    const existing = all.find(
      (f) => normalize(f.name) === key && f.referenceQuantity.unit === item.quantity.unit,
    );
    const now = new Date().toISOString();
    const food = SavedFoodSchema.parse({
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: existing ? laterThan(existing.updatedAt) : now,
      schemaVersion: RECORD_SCHEMA_VERSION,
      name: existing?.name ?? item.name.trim(),
      referenceQuantity: item.quantity,
      macros: item.macros,
      source: item.source,
      lastUsedAt: usedAt,
    });
    await store.put(food);
    await enqueue(tx, `food:${food.id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return food;
  }

  get(id: string): Promise<SavedFood | undefined> {
    return this.db.get('savedFoods', id);
  }

  listAll(): Promise<SavedFood[]> {
    return this.db.getAll('savedFoods');
  }

  async listQuickPicks(today: DayKey, limit = 20): Promise<SavedFood[]> {
    const tx = this.db.transaction(['savedFoods', 'entries']);
    const [foods, entries] = await Promise.all([
      tx.objectStore('savedFoods').getAll(),
      tx
        .objectStore('entries')
        .index('dayKey')
        .getAll(IDBKeyRange.bound(quickPickWindowStart(today), today)),
    ]);
    return rankQuickPicks(foods, entries, today).slice(0, limit);
  }
}
