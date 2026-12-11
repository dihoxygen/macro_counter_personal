import { useState } from 'react';
import { nextDay, previousDay } from '../../domain/days';
import { formatGrams, formatGramsOfGoal, formatKcal, formatKcalOfGoal } from '../../domain/nutrition/format';
import type { DayKey, MealCategory } from '../../domain/types';
import type { Logged } from '../add-food/Composer';
import { EntryList } from '../today/EntryList';
import { RecentlyDeleted } from '../today/RecentlyDeleted';
import { useCurrentDayKey } from '../today/useCurrentDayKey';
import { useDayLog } from '../today/useDayLog';

interface Props {
  /** Changing it reloads the day. */
  refreshKey: number;
  /** Opens the add box on that meal's ways to add (today only). */
  onAdd: (meal: MealCategory) => void;
  /** An entry was logged again from its row. */
  onAddedAgain: (logged: Logged) => void;
}

/**
 * The Log tab (010): one day's food by meal, with editing and recently deleted entries. It opens on today; the arrows
 * step through earlier days, which replaced the separate Previous days screen (FR-012).
 */
export function LogView({ refreshKey, onAdd, onAddedAgain }: Props) {
  const today = useCurrentDayKey();
  // Null follows today, also across midnight.
  const [picked, setPicked] = useState<DayKey | null>(null);
  const dayKey = picked !== null && picked < today ? picked : today;
  const isToday = dayKey === today;
  const day = useDayLog(dayKey, refreshKey);

  const step = (to: DayKey) => setPicked(to >= today ? null : to);

  return (
    <div className="stack log-view">
      <div className="day-nav">
        <button type="button" aria-label="Previous day" onClick={() => step(previousDay(dayKey))}>
          ‹
        </button>
        <h2>{isToday ? `Today · ${formatDay(dayKey, false)}` : formatDay(dayKey, true)}</h2>
        <button type="button" aria-label="Next day" disabled={isToday} onClick={() => step(nextDay(dayKey))}>
          ›
        </button>
      </div>
      {/* Today's totals are in the bars above; an earlier day shows its own, against the goals of that day (008). */}
      {!isToday && (
        <section aria-label="Day totals" className="muted day-totals">
          <span role="group" aria-label="Calories">
            {day.goalKcal === null ? formatKcal(day.totals.kcal) : formatKcalOfGoal(day.totals.kcal, day.goalKcal)}
          </span>
          {' · '}
          <span role="group" aria-label="Protein">
            {day.goalG === null ? formatGrams(day.totals.proteinG) : formatGramsOfGoal(day.totals.proteinG, day.goalG)}{' '}
            protein
          </span>
          {` · ${formatGrams(day.totals.carbsG)} carbs · ${formatGrams(day.totals.fatG)} fat`}
        </section>
      )}
      {day.notice && <p role="status">{day.notice}</p>}
      {/* Keyed by day, so stepping to another day does not animate one day's rows into the next's. */}
      <EntryList
        key={dayKey}
        entries={day.entries}
        day={day}
        onAdd={isToday ? onAdd : undefined}
        onAddedAgain={onAddedAgain}
      />
      <RecentlyDeleted dayKey={dayKey} refreshKey={day.reloads + refreshKey} onRestored={day.changed} />
    </div>
  );
}

function formatDay(dayKey: DayKey, withYear: boolean): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(withYear && { year: 'numeric' }),
  });
}
