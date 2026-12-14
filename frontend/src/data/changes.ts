export type ChangedType =
  'entry' | 'food' | 'goal' | 'calorieGoal' | 'version' | 'weighIn' | 'settings';

/** Where a change came from: a pull from another device, or a write on this one (feature 008, research R6). */
export type ChangeSource = 'remote' | 'local';

export type ChangesListener = (types: ReadonlySet<ChangedType>, source: ChangeSource) => void;

export interface Changes {
  subscribe(listener: ChangesListener): () => void;
  emit(types: ReadonlySet<ChangedType>, source?: ChangeSource): void;
}

/**
 * Tells open screens that data changed, so they reload without a remount (007 FR-005). Screens that already refresh
 * after their own writes listen to remote changes only; the pinned calorie bar hears both (feature 008).
 */
export function createChanges(): Changes {
  const listeners = new Set<ChangesListener>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(types, source = 'remote') {
      for (const listener of listeners) listener(types, source);
    },
  };
}
