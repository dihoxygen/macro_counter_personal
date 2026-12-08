import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import { useRemoteChanges } from '../shared/useRemoteChanges';

const SHOWN = 5;

interface Props {
  /** Changing it reloads the list, e.g. after something was logged. */
  refreshKey: number;
  disabled: boolean;
  /** Shown while the chips are unavailable because of an open estimate (contracts §6). */
  blockedReason?: string;
  onPick: (meal: LogEntry) => void;
  onMore: () => void;
}

/**
 * Recent meals of two or more foods, one tap from Today (feature 009, contracts §5). Renders nothing without any.
 * Refreshes when another device's changes arrive, so a meal deleted there leaves here too (§8).
 */
export function RecentMeals({ refreshKey, disabled, blockedReason, onPick, onMore }: Props) {
  const services = useServices();
  const [meals, setMeals] = useState<LogEntry[]>([]);
  const remote = useRemoteChanges('entry');

  useEffect(() => {
    let active = true;
    void services.entries.listRecentMeals(toDayKey(services.now()), SHOWN).then((list) => {
      if (active) setMeals(list);
    });
    return () => {
      active = false;
    };
  }, [services, refreshKey, remote]);

  if (meals.length === 0) return null;

  return (
    <div role="group" aria-label="Recent meals" className="stack">
      <div className="quick-picks">
        {meals.map((meal) => {
          const total = entryTotal(meal);
          return (
            <button key={meal.id} type="button" disabled={disabled} onClick={() => onPick(meal)}>
              <span className="entry-name">{meal.name}</span>{' '}
              <span className="muted">
                {formatKcal(total.kcal)} · {formatGrams(total.proteinG)} protein
              </span>
            </button>
          );
        })}
        <button type="button" disabled={disabled} onClick={onMore}>
          More recent meals
        </button>
      </div>
      {disabled && blockedReason && <p className="muted">{blockedReason}</p>}
    </div>
  );
}
