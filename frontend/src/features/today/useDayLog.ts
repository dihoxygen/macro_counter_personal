import { useCallback, useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { CalorieGoal, LogEntry, ProteinGoal } from '../../data/records';
import { goalForDay } from '../../domain/goals';
import { entryTotal, sumMacros } from '../../domain/nutrition/totals';
import type { DayKey } from '../../domain/types';
import { useDataChanges } from '../shared/useDataChanges';

/**
 * One day's entries, totals and goal, plus which entry is being edited. Shared by the Log and Today
 * tabs, which lay the pieces out themselves. Changing refreshKey reloads the day.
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
  // Any write reloads the day, local ones too, such as Undo from a confirmation (010).
  const anyChange = useDataChanges('any', 'entry', 'goal', 'calorieGoal');

  // Unsaved edits stay when an open entry changes on another device; saving resolves that like any edit
  // (contracts/ui-sync.md). Changed on this device, from the other tab that lists today (010), it closes instead:
  // saving what is on screen would put the old values back.
  useEffect(() => {
    if (!selected) return undefined;
    let active = true;
    let known = selected.updatedAt;
    const unsubscribe = services.changes.subscribe((types, source) => {
      if (!types.has('entry')) return;
      void services.entries.get(selected.id).then((entry) => {
        if (!active) return;
        if (source === 'local') {
          if (entry?.updatedAt !== known) setSelected(null);
        } else if (entry) {
          known = entry.updatedAt;
        } else {
          setSelected(null);
          setNotice('This entry was deleted on another device');
        }
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [services, selected]);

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

  // An editor opened on another day (before a rollover or navigation) is not shown.
  const editing = selected?.dayKey === dayKey ? selected : null;

  return {
    // An open entry stays in the meal it was opened in, even if another device moves it: its row holds the editor.
    entries: editing
      ? entries.map((e) => (e.id === editing.id ? { ...e, mealCategory: editing.mealCategory } : e))
      : entries,
    totals: sumMacros(entries.map(entryTotal)),
    goalG: goalForDay(goals, dayKey, 'grams'),
    /** The calorie goal that applied on this day (feature 008), shown against the day's calories. */
    goalKcal: goalForDay(calorieGoals, dayKey, 'kcal'),
    editing,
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

export type DayLog = ReturnType<typeof useDayLog>;
