import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { CalorieGoal, ProteinGoal } from '../../data/records';
import { goalForDay } from '../../domain/goals';
import { entryTotal, sumMacros } from '../../domain/nutrition/totals';
import type { DayKey } from '../../domain/types';
import { useDataChanges } from '../shared/useDataChanges';
import { useCurrentDayKey } from '../today/useCurrentDayKey';

interface TodayTotals {
  /** False until the first read finishes. */
  loaded: boolean;
  loggedKcal: number;
  loggedG: number;
  goalKcal: number | null;
  goalG: number | null;
}

interface Loaded {
  dayKey: DayKey;
  loggedKcal: number;
  loggedG: number;
  calorieGoals: CalorieGoal[];
  proteinGoals: ProteinGoal[];
}

/**
 * Today's calories and protein with their goals, for the progress bars above every screen (feature 008, research R5;
 * protein added by 010). It reloads on any entry or goal change, from this device or another, and when the day rolls
 * over at midnight.
 */
export function useTodayTotals(): TodayTotals {
  const services = useServices();
  const dayKey = useCurrentDayKey();
  const changed = useDataChanges('any', 'entry', 'goal', 'calorieGoal');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      services.entries.listByDay(dayKey),
      services.calorieGoals.listAll(),
      services.goals.listAll(),
    ]).then(([entries, calorieGoals, proteinGoals]) => {
      if (!active) return;
      const total = sumMacros(entries.map(entryTotal));
      setLoaded({ dayKey, loggedKcal: total.kcal, loggedG: total.proteinG, calorieGoals, proteinGoals });
    });
    return () => {
      active = false;
    };
  }, [services, dayKey, changed]);

  if (!loaded) return { loaded: false, loggedKcal: 0, loggedG: 0, goalKcal: null, goalG: null };
  // Until the new day's entries arrive, show nothing from the old day as today's.
  const current = loaded.dayKey === dayKey;
  return {
    loaded: current,
    loggedKcal: current ? loaded.loggedKcal : 0,
    loggedG: current ? loaded.loggedG : 0,
    goalKcal: goalForDay(loaded.calorieGoals, dayKey, 'kcal'),
    goalG: goalForDay(loaded.proteinGoals, dayKey, 'grams'),
  };
}
