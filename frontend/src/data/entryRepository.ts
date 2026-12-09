import { daysBefore } from '../domain/days';
import { mealSignature } from '../domain/mealEntry';
import type { DayKey, MealCategory } from '../domain/types';
import { ENTRY_SCHEMA_VERSION, syncTransaction, type Db, type SyncTransaction } from './db';
import { newId } from './ids';
import { enqueue } from './outbox';
import { EntryVersionSchema, LogEntrySchema, type ChangeType, type LogEntry } from './records';
import type { EntryPatch, EntryRepository, NewEntry } from './repositories';

/** How far back recent meals look, so the walk stays bounded on a device with years of history (research R6). */
const RECENT_MEAL_DAYS = 365;

export class IdbEntryRepository implements EntryRepository {
  private readonly db: Db;
  private readonly onWrite: () => void;

  /** `onWrite` runs after a change is saved, so sync can pick it up (research R5). */
  constructor(db: Db, onWrite: () => void = () => {}) {
    this.db = db;
    this.onWrite = onWrite;
  }

  async create(input: NewEntry): Promise<LogEntry> {
    const now = new Date().toISOString();
    const entry = LogEntrySchema.parse({
      ...input,
      id: newId(),
      versionId: newId(),
      createdAt: now,
      updatedAt: now,
      schemaVersion: ENTRY_SCHEMA_VERSION,
    });
    const tx = syncTransaction(this.db);
    await tx.objectStore('entries').add(entry);
    await enqueue(tx, `entry:${entry.id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return entry;
  }

  get(id: string): Promise<LogEntry | undefined> {
    return this.db.get('entries', id);
  }

  async listByDay(dayKey: DayKey): Promise<LogEntry[]> {
    const entries = await this.db.getAllFromIndex('entries', 'dayKey', dayKey);
    return entries.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  }

  listAll(): Promise<LogEntry[]> {
    return this.db.getAll('entries');
  }

  listByDayRange(from: DayKey, to: DayKey): Promise<LogEntry[]> {
    return this.db.getAllFromIndex('entries', 'dayKey', IDBKeyRange.bound(from, to));
  }

  listRecentMeals(today: DayKey, limit: number): Promise<LogEntry[]> {
    return this.recent(today, limit, (entry) => entry.items.length >= 2);
  }

  listRecentForMeal(today: DayKey, mealCategory: MealCategory, limit: number): Promise<LogEntry[]> {
    return this.recent(today, limit, (entry) => entry.mealCategory === mealCategory);
  }

  /** Newest first, one per distinct meal or food (the newest copy), from the 365 days up to `today`. */
  private async recent(
    today: DayKey,
    limit: number,
    keep: (entry: LogEntry) => boolean,
  ): Promise<LogEntry[]> {
    const meals: LogEntry[] = [];
    const seen = new Set<string>();
    const take = (day: LogEntry[]) => {
      day.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
      for (const entry of day) {
        if (meals.length === limit) return;
        if (!keep(entry)) continue;
        const signature = mealSignature(entry);
        if (seen.has(signature)) continue;
        seen.add(signature);
        meals.push(entry);
      }
    };
    // Newest day first, a day at a time, so the walk stops as soon as the list is full.
    const range = IDBKeyRange.lowerBound(daysBefore(today, RECENT_MEAL_DAYS));
    const index = this.db.transaction('entries').store.index('dayKey');
    let cursor = await index.openCursor(range, 'prev');
    let day: LogEntry[] = [];
    while (cursor && meals.length < limit) {
      if (day.length > 0 && day[0]!.dayKey !== cursor.value.dayKey) {
        take(day);
        day = [];
      }
      day.push(cursor.value);
      cursor = await cursor.continue();
    }
    take(day);
    return meals;
  }

  async update(id: string, patch: EntryPatch): Promise<LogEntry> {
    const tx = syncTransaction(this.db);
    const existing = await tx.objectStore('entries').get(id);
    if (!existing) throw new Error(`entry ${id} not found`);
    const { name, items, mealCategory } = patch;
    const changed = {
      ...existing,
      ...(name !== undefined && { name }),
      ...(items !== undefined && { items }),
      ...(mealCategory !== undefined && { mealCategory }),
    };
    // History holds real changes only (research R14). The comparison is deep, so one food's amount is a change.
    if (JSON.stringify(changed) === JSON.stringify(existing)) {
      await tx.done;
      return existing;
    }
    const updatedAt = laterThan(existing.updatedAt);
    const updated = LogEntrySchema.parse({ ...changed, versionId: newId(), updatedAt });
    await keepAsVersion(tx, existing, 'edit', updatedAt);
    await tx.objectStore('entries').put(updated);
    await enqueue(tx, `entry:${id}`, 'upsert');
    await tx.done;
    this.onWrite();
    return updated;
  }

  async delete(id: string): Promise<void> {
    const tx = syncTransaction(this.db);
    const existing = await tx.objectStore('entries').get(id);
    if (!existing) {
      await tx.done;
      return;
    }
    const deletedAt = laterThan(existing.updatedAt);
    await keepAsVersion(tx, existing, 'delete', deletedAt);
    await tx.objectStore('entries').delete(id);
    await enqueue(tx, `entry:${id}`, 'delete', deletedAt);
    await tx.done;
    this.onWrite();
  }
}

/** Keeps a state that is being replaced. Offline, this is the only copy of it anywhere (research R14). */
export async function keepAsVersion(
  tx: SyncTransaction,
  entry: LogEntry,
  changeType: ChangeType,
  replacedAt: string,
): Promise<void> {
  const { versionId, id, ...fields } = entry;
  const version = EntryVersionSchema.parse({
    ...fields,
    id: versionId,
    entryId: id,
    changeType,
    replacedAt,
  });
  await tx.objectStore('entryVersions').put(version);
  await enqueue(tx, `version:${versionId}`, 'insert');
}

/** Current time, nudged forward if needed so updatedAt always increases. */
export function laterThan(previous: string): string {
  const now = Date.now();
  const prev = Date.parse(previous);
  return new Date(now > prev ? now : prev + 1).toISOString();
}
