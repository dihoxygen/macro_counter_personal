import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { CalorieGoal } from '../../data/records';
import { goalForDay } from '../../domain/goals';
import { entryTotal, sumMacros } from '../../domain/nutrition/totals';
import type { DayKey } from '../../domain/types';
import { useDataChanges } from '../shared/useDataChanges';
import { useCurrentDayKey } from '../today/useCurrentDayKey';

interface TodayCalories {
  /** False until the first read finishes. */
  loaded: boolean;
  loggedKcal: number;
  goalKcal: number | null;
}

interface Loaded {
  dayKey: DayKey;
  loggedKcal: number;
  goals: CalorieGoal[];
}

/**
 * Today's logged calories and calorie goal for the pinned bar (feature 008, research R5). It reloads on any entry or
 * calorie goal change, from this device or another, and when the day rolls over at midnight.
 */
export function useTodayCalories(): TodayCalories {
  const services = useServices();
  const dayKey = useCurrentDayKey();
  const changed = useDataChanges('any', 'entry', 'calorieGoal');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([services.entries.listByDay(dayKey), services.calorieGoals.listAll()]).then(
      ([entries, goals]) => {
        if (active)
          setLoaded({ dayKey, loggedKcal: sumMacros(entries.map(entryTotal)).kcal, goals });
      },
    );
    return () => {
      active = false;
    };
  }, [services, dayKey, changed]);

  if (!loaded) return { loaded: false, loggedKcal: 0, goalKcal: null };
  // Until the new day's entries arrive, show nothing from the old day as today's.
  const current = loaded.dayKey === dayKey;
  return {
    loaded: current,
    loggedKcal: current ? loaded.loggedKcal : 0,
    goalKcal: goalForDay(loaded.goals, dayKey, 'kcal'),
  };
}
