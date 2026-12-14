import type { UserData } from '../app/services';

/**
 * Stand-ins for the data repositories while nobody is signed in: every call fails. Local data is only
 * reachable through the signed-in account's own database (FR-017), which AuthGate opens.
 */
export function lockedRepositories(): Omit<UserData, 'close'> {
  const locked = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, property) => {
          if (property === 'then') return undefined; // not a promise
          return () => Promise.reject(new Error(`${name} is locked until someone signs in.`));
        },
      },
    );
  return {
    entries: locked('entries') as UserData['entries'],
    savedFoods: locked('savedFoods') as UserData['savedFoods'],
    goals: locked('goals') as UserData['goals'],
    calorieGoals: locked('calorieGoals') as UserData['calorieGoals'],
    weighIns: locked('weighIns') as UserData['weighIns'],
    settings: locked('settings') as UserData['settings'],
    log: locked('log') as UserData['log'],
    devicePreferences: locked('devicePreferences') as UserData['devicePreferences'],
    entryVersions: locked('entryVersions') as UserData['entryVersions'],
    changes: locked('changes') as UserData['changes'],
    sync: locked('sync') as UserData['sync'],
    exportData: () => Promise.reject(new Error('exportData is locked until someone signs in.')),
  };
}
