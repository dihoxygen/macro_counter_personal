import type { PulledChange } from '../api/sync';
import type { ChangedType, Changes } from './changes';
import { syncTransaction, type Db, type OutboxKey, type SyncTransaction } from './db';

const VERSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const KEY_PREFIX = {
  entry: 'entry',
  food: 'food',
  goal: 'goal',
  calorieGoal: 'calorieGoal',
  weighIn: 'weighIn',
  settings: 'settings',
} as const;

/** Each goal kind keeps one record per day in its own store (008 research R4). */
const GOAL_STORE = { goal: 'proteinGoals', calorieGoal: 'calorieGoals' } as const;
type GoalType = keyof typeof GOAL_STORE;

function isPending(tx: SyncTransaction, type: keyof typeof KEY_PREFIX, id: string) {
  return tx
    .objectStore('outbox')
    .getKey(`${KEY_PREFIX[type]}:${id}`)
    .then((key) => key !== undefined);
}

/**
 * Writes one pulled page in one transaction. Nothing here touches the outbox: these changes came from the server. A
 * record with a change of its own waiting is left alone, because the push goes first and the server decides (research
 * R2). Its revision can pass the cursor, so whenever that push loses, the server sends the winner again.
 */
export async function applyPulled(
  db: Db,
  pulled: readonly PulledChange[],
  cursor: number,
  serverNow: string,
  changes: Changes,
): Promise<void> {
  const tx = syncTransaction(db);
  const touched = new Set<ChangedType>();

  for (const change of pulled) {
    if ('deleted' in change) {
      const store = DELETABLE_STORE[change.type as keyof typeof DELETABLE_STORE];
      if (store && !(await isPending(tx, change.type, change.id))) {
        await tx.objectStore(store).delete(change.id);
        touched.add(change.type);
      }
    } else if (change.type === 'version') {
      await tx.objectStore('entryVersions').put(change.record);
      touched.add('version');
    } else if (!(await isPending(tx, change.type, change.record.id))) {
      if (await writePulled(tx, change)) touched.add(change.type);
    }
  }

  await tx.objectStore('meta').put(cursor, 'sync.cursor');
  await tx.objectStore('meta').put(serverNow, 'sync.serverNow');
  await purgeExpiredVersions(tx, serverNow);
  await tx.done;
  if (touched.size > 0) changes.emit(touched, 'remote');
}

/** Kinds a pull can delete: the others are never deleted (feature 011 adds weigh-ins). */
const DELETABLE_STORE = { entry: 'entries', weighIn: 'weighIns' } as const;

type PulledRecord = Exclude<PulledChange, { deleted: true } | { type: 'version' }>;

/** Writes one pulled record. False when a local record still waiting to be pushed keeps its place. */
async function writePulled(tx: SyncTransaction, change: PulledRecord): Promise<boolean> {
  switch (change.type) {
    case 'entry':
      await tx.objectStore('entries').put(change.record);
      return true;
    case 'food':
      await tx.objectStore('savedFoods').put(change.record);
      return true;
    case 'goal':
    case 'calorieGoal':
      if (
        !(await replaceGoalForDay(tx, change.type, change.record.id, change.record.effectiveFrom))
      )
        return false;
      if (change.type === 'goal') await tx.objectStore('proteinGoals').put(change.record);
      else await tx.objectStore('calorieGoals').put(change.record);
      return true;
    case 'weighIn': {
      // One weigh-in a day, as for goals: the server merges a raced day, so its record replaces this device's.
      const local = await tx.objectStore('weighIns').index('dayKey').get(change.record.dayKey);
      if (!(await replaceUnlessPending(tx, 'weighIn', local?.id, change.record.id))) return false;
      await tx.objectStore('weighIns').put(change.record);
      return true;
    }
    case 'settings': {
      // One settings record a person, whatever id the server settled on (research R4).
      const [local] = await tx.objectStore('settings').getAll(undefined, 1);
      if (!(await replaceUnlessPending(tx, 'settings', local?.id, change.record.id))) return false;
      await tx.objectStore('settings').put(change.record);
      return true;
    }
  }
}

/** Removes a local record a pulled one takes the place of, unless the local one is still waiting to be pushed. */
async function replaceUnlessPending(
  tx: SyncTransaction,
  type: 'weighIn' | 'settings',
  localId: string | undefined,
  pulledId: string,
): Promise<boolean> {
  if (localId === undefined || localId === pulledId) return true;
  if (await isPending(tx, type, localId)) return false;
  await tx.objectStore(type === 'weighIn' ? 'weighIns' : 'settings').delete(localId);
  return true;
}

/**
 * A day holds one goal, and the index enforces it. A pulled goal replaces a local one under another id, unless that
 * one is still waiting to be pushed: the push merges them first (research R4).
 */
async function replaceGoalForDay(
  tx: SyncTransaction,
  type: GoalType,
  id: string,
  effectiveFrom: string,
): Promise<boolean> {
  const goals = tx.objectStore(GOAL_STORE[type]);
  const local = await goals.index('effectiveFrom').get(effectiveFrom);
  if (!local || local.id === id) return true;
  if (await isPending(tx, type, local.id)) return false;
  await goals.delete(local.id);
  return true;
}

/** Judged by the server's clock, so a wrong device clock cannot change what is listed (research R16). */
async function purgeExpiredVersions(tx: SyncTransaction, serverNow: string): Promise<void> {
  const cutoff = new Date(Date.parse(serverNow) - VERSION_DAYS * DAY_MS).toISOString();
  const expired = tx.objectStore('entryVersions').index('replacedAt');
  let cursor = await expired.openCursor(IDBKeyRange.upperBound(cutoff, true));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
}

/** Records merged by natural key move to their canonical id. Foods also repoint the meals that link to them. */
const MOVED_STORE = {
  goal: 'proteinGoals',
  calorieGoal: 'calorieGoals',
  weighIn: 'weighIns',
  settings: 'settings',
} as const;

export interface Merge {
  type: 'food' | keyof typeof MOVED_STORE;
  id: string;
  canonicalId: string;
}

/** The server merged records by natural key: this device moves to the canonical ids, in one transaction (research R4). */
export async function applyMerges(
  db: Db,
  merges: readonly Merge[],
  changes: Changes,
): Promise<void> {
  if (merges.length === 0) return;
  const tx = syncTransaction(db);
  const foodIds = new Map<string, string>();

  for (const { type, id, canonicalId } of merges) {
    if (type === 'food') {
      foodIds.set(id, canonicalId);
      const foods = tx.objectStore('savedFoods');
      const local = await foods.get(id);
      await foods.delete(id);
      if (local && !(await foods.get(canonicalId))) await foods.put({ ...local, id: canonicalId });
    } else {
      const store = tx.objectStore(MOVED_STORE[type]);
      const local = await store.get(id);
      await store.delete(id);
      if (local && !(await store.get(canonicalId)))
        await store.put({ ...local, id: canonicalId } as never);
    }
    const key: OutboxKey = `${type}:${id}`;
    await tx.objectStore('outbox').delete(key);
  }

  if (foodIds.size > 0) {
    for (const store of ['entries', 'entryVersions'] as const) {
      const records = tx.objectStore(store);
      for (const record of await records.getAll()) {
        // Each food of a meal links on its own (feature 009).
        let changed = false;
        const items = record.items.map((item) => {
          const canonical = item.savedFoodId === null ? undefined : foodIds.get(item.savedFoodId);
          if (canonical === undefined) return item;
          changed = true;
          return { ...item, savedFoodId: canonical };
        });
        if (changed) await records.put({ ...record, items } as never);
      }
    }
  }

  await tx.done;
  changes.emit(new Set(merges.map((m) => m.type)), 'remote');
}
