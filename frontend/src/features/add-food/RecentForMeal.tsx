import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import type { MealCategory } from '../../domain/types';
import { useRemoteChanges } from '../shared/useRemoteChanges';

interface Props {
  meal: MealCategory;
  limit: number;
  /** Names the list or group: "Recent lunch". */
  label: string;
  /** Changing it reloads the list, e.g. after something was logged. */
  refreshKey: number;
  /** A short row of shortcuts (one tap logs), or the full list. */
  variant: 'shortcuts' | 'list';
  disabled?: boolean;
  onPick: (entry: LogEntry) => void;
}

/**
 * What was eaten before at this meal, one food or a whole meal, newest first (010). Refreshes when another device's
 * changes arrive, so an entry deleted there leaves here too.
 */
export function RecentForMeal({ meal, limit, label, refreshKey, variant, disabled = false, onPick }: Props) {
  const services = useServices();
  const [entries, setEntries] = useState<LogEntry[] | null>(null);
  const remote = useRemoteChanges('entry');

  useEffect(() => {
    let active = true;
    void services.entries.listRecentForMeal(toDayKey(services.now()), meal, limit).then((list) => {
      if (active) setEntries(list);
    });
    return () => {
      active = false;
    };
  }, [services, meal, limit, refreshKey, remote]);

  if (entries === null) return null;

  const detail = (entry: LogEntry) => {
    const total = entryTotal(entry);
    const foods = entry.items.length > 1 ? ` · ${entry.items.length} foods` : '';
    return `${formatKcal(total.kcal)} · ${formatGrams(total.proteinG)} protein${foods}`;
  };

  if (variant === 'shortcuts') {
    if (entries.length === 0) return null;
    return (
      <div role="group" aria-label={label} className="recent-shortcuts">
        <span className="recent-shortcuts-title">{label}</span>
        {entries.map((entry) => (
          <button key={entry.id} type="button" disabled={disabled} onClick={() => onPick(entry)}>
            <span className="recent-text">
              <span className="entry-name">{entry.name}</span>
              <span className="muted">{detail(entry)}</span>
            </span>
            <span className="recent-plus" aria-hidden="true">
              +
            </span>
          </button>
        ))}
      </div>
    );
  }

  if (entries.length === 0) return <p className="muted">Nothing logged at {label.replace('Recent ', '')} yet.</p>;
  return (
    <ul aria-label={label} className="option-list recent-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <button type="button" disabled={disabled} onClick={() => onPick(entry)}>
            <span className="recent-text">
              <span className="entry-name">{entry.name}</span>
              <span className="muted">{detail(entry)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
