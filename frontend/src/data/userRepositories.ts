import { IdbCalorieGoalRepository } from './calorieGoalRepository';
import type { ChangedType, Changes } from './changes';
import type { Db } from './db';
import { IdbEntryRepository } from './entryRepository';
import { IdbEntryVersionRepository } from './entryVersionRepository';
import { IdbProteinGoalRepository } from './proteinGoalRepository';
import { IdbSavedFoodRepository } from './savedFoodRepository';
import { IdbSettingsRepository } from './settingsRepository';
import { IdbWeighInRepository } from './weighInRepository';

/**
 * One account's repositories over its database. Every write nudges sync and is announced on `changes` as a local
 * change of its type, so the calorie bar above every screen hears writes made anywhere (feature 008, research R6).
 */
export function createUserRepositories(db: Db, changes: Changes, notifySync: () => void) {
  const wrote = (type: ChangedType) => () => {
    notifySync();
    changes.emit(new Set([type]), 'local');
  };
  return {
    entries: new IdbEntryRepository(db, wrote('entry')),
    savedFoods: new IdbSavedFoodRepository(db, wrote('food')),
    goals: new IdbProteinGoalRepository(db, wrote('goal')),
    calorieGoals: new IdbCalorieGoalRepository(db, wrote('calorieGoal')),
    // A restore brings an entry back, so it counts as an entry change.
    entryVersions: new IdbEntryVersionRepository(db, wrote('entry')),
    weighIns: new IdbWeighInRepository(db, wrote('weighIn')),
    settings: new IdbSettingsRepository(db, wrote('settings')),
  };
}
