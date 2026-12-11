import { useRef, useState } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { reAddMeal } from '../../domain/mealEntry';
import { MEAL_LABELS } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import type { Logged } from '../add-food/Composer';
import { Chevron } from '../shared/Chevron';
import { Expand } from '../shared/Expand';
import { EntryEditor } from './EntryEditor';
import type { DayLog } from './useDayLog';

/** Which entry is open, and how to open and close one. */
export type OpenEntry = Pick<DayLog, 'editing' | 'select' | 'closeEditor' | 'changed'>;

interface Props {
  entries: LogEntry[];
  /** Names the list for assistive technology, where no heading does. */
  label?: string;
  day: OpenEntry;
  /** An entry was logged again from its row. */
  onAddedAgain: (logged: Logged) => void;
}

/** A meal's entries. Tapping one opens it right there, under its row; tapping it again closes it (010). */
export function EntryRows({ entries, label, day, onAddedAgain }: Props) {
  return (
    <ul className="entry-list" aria-label={label}>
      {entries.map((entry) => {
        const open = day.editing?.id === entry.id;
        return (
          <li key={entry.id} className="entry-item">
            <button
              type="button"
              className="entry"
              aria-expanded={open}
              onClick={() => (open ? day.closeEditor() : day.select(entry))}
            >
              <span className="entry-text">
                <span className="entry-name">{entry.name}</span>
                <span className="muted">{rowDetail(entry)}</span>
              </span>
              <Chevron />
            </button>
            <Expand open={open}>
              <EntryPanel entry={entry} onClose={day.closeEditor} onChanged={day.changed} onAddedAgain={onAddedAgain} />
            </Expand>
          </li>
        );
      })}
    </ul>
  );
}

function EntryPanel({
  entry,
  onClose,
  onChanged,
  onAddedAgain,
}: {
  entry: LogEntry;
  onClose: () => void;
  onChanged: () => void;
  onAddedAgain: (logged: Logged) => void;
}) {
  const services = useServices();
  // The entry as it was when opened: a change from another device does not disturb unsaved edits (ui-sync.md).
  const [opened] = useState(entry);
  const [adding, setAdding] = useState(false);
  /** Set once the editor below has been used, so adding again does not throw away unsaved edits. */
  const touched = useRef(false);
  const touch = () => {
    touched.current = true;
  };

  /** Logs a fresh copy to today, in the same meal, with Undo in the confirmation. */
  const addAgain = async () => {
    setAdding(true);
    try {
      const { mealCategory } = entry;
      const now = services.now();
      const created = await services.log.confirmMeal(reAddMeal(entry, { ...(mealCategory && { mealCategory }) }, now));
      const meal = created.mealCategory ? MEAL_LABELS[created.mealCategory] : 'the log';
      onAddedAgain({
        text: entry.dayKey === toDayKey(now) ? `Added again to ${meal}` : `Added to today’s ${meal}`,
        undo: () => services.entries.delete(created.id),
      });
      if (!touched.current) onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="entry-panel stack">
      <button type="button" disabled={adding} onClick={() => void addAgain()}>
        Add again
      </button>
      <div onClick={touch} onChange={touch}>
        <EntryEditor entry={opened} onClose={onClose} onChanged={onChanged} />
      </div>
    </div>
  );
}

/**
 * A one-food entry shows its amount and macros, as always. A meal shows its total and how many foods it holds
 * (feature 009, contracts §3).
 */
function rowDetail(entry: LogEntry): string {
  const total = entryTotal(entry);
  const macros = `${formatKcal(total.kcal)} · ${formatGrams(total.proteinG)} protein`;
  if (entry.items.length > 1) return `${macros} · ${entry.items.length} foods`;
  const { amount, unit } = entry.items[0]!.quantity;
  return `${formatQuantity(amount, unit)} · ${macros}`;
}

function formatQuantity(amount: number, unit: string): string {
  const rounded = Math.round(amount * 10) / 10;
  return unit === 'serving'
    ? `${rounded} serving${rounded === 1 ? '' : 's'}`
    : `${rounded} ${unit}`;
}
