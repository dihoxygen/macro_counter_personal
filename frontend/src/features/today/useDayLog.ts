import { useCallback, useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { CalorieGoal, LogEntry, ProteinGoal } from '../../data/records';
import { goalForDay } from '../../domain/goals';
import { entryTotal, sumMacros } from '../../domain/nutrition/totals';
import type { DayKey } from '../../domain/types';
import { useDataChanges } from '../shared/useDataChanges';
import { useRemoteChanges } from '../shared/useRemoteChanges';

/**
 * One day's entries, totals and goal, plus which entry is being edited. Shared by DayLog (history) and Today,
 * which lays the pieces out itself (feature 004). Changing refreshKey reloads the day.
 */
export function useDayLog(dayKey: DayKey, refreshKey = 0) {
  const services = useServices();
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [goals, setGoals] = useState<ProteinGoal[]>([]);
  const [calorieGoals, setCalorieGoals] = useState<CalorieGoal[]>([]);
  const [selected, setSelected] = useState<LogEntry | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const remote = useRemoteChanges('entry', 'goal', 'calorieGoal');
  // Any write reloads the day, local ones too, such as Undo from a confirmation (010).
  const anyChange = useDataChanges('any', 'entry', 'goal', 'calorieGoal');
  const selectedId = selected?.id;

  // Unsaved edits stay when an open entry changes elsewhere; saving resolves that like any edit (contracts/ui-sync.md).
  useEffect(() => {
    if (remote === 0 || selectedId === undefined) return undefined;
    let active = true;
    void services.entries.get(selectedId).then((entry) => {
      if (active && !entry) {
        setSelected(null);
        setNotice('This entry was deleted on another device');
      }
    });
    return () => {
      active = false;
    };
  }, [services, remote, selectedId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      services.entries.listByDay(dayKey),
      services.goals.listAll(),
      services.calorieGoals.listAll(),
    ]).then(([list, history, calorieHistory]) => {
      if (!active) return;
      setEntries(list);
      setGoals(history);
      setCalorieGoals(calorieHistory);
    });
    return () => {
      active = false;
    };
  }, [services, dayKey, version, refreshKey, anyChange]);

  return {
    entries,
    totals: sumMacros(entries.map(entryTotal)),
    goalG: goalForDay(goals, dayKey, 'grams'),
    /** The calorie goal that applied on this day (feature 008), shown against the day's calories. */
    goalKcal: goalForDay(calorieGoals, dayKey, 'kcal'),
    // An editor opened on another day (before a rollover or navigation) is not shown.
    editing: selected?.dayKey === dayKey ? selected : null,
    notice,
    /** Rises after each local change, for pieces that show more of the day. */
    reloads: version,
    select: (entry: LogEntry) => {
      setNotice(null);
      setSelected(entry);
    },
    closeEditor: () => setSelected(null),
    changed: () => {
      setSelected(null);
      reload();
    },
  };
}
