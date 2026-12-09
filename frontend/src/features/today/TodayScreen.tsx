import { groupByCategory, MEAL_CATEGORIES, MEAL_LABELS, UNCATEGORIZED_LABEL } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { useCurrentDayKey } from './useCurrentDayKey';
import { useDayLog } from './useDayLog';

interface Props {
  /** Changing it reloads the day. */
  refreshKey: number;
  /** Opens the Log tab, where the day's food is listed in full. */
  onOpenLog: () => void;
}

/**
 * The Today tab (010): carbs and fat beside the calorie and protein bars above, and one line per meal. The food
 * itself is on the Log tab, so this screen stays short.
 */
export function TodayScreen({ refreshKey, onOpenLog }: Props) {
  const dayKey = useCurrentDayKey();
  const day = useDayLog(dayKey, refreshKey);
  const groups = groupByCategory(day.entries);
  const rows = [
    ...MEAL_CATEGORIES.map((category) => ({
      label: MEAL_LABELS[category],
      group: groups.find((g) => g.category === category),
    })),
    ...groups.filter((g) => g.category === null).map((group) => ({ label: UNCATEGORIZED_LABEL, group })),
  ];

  return (
    <div className="stack today">
      <div className="macro-tiles">
        <div role="group" aria-label="Carbs" className="tile">
          <span className="tile-label">Carbs</span>
          <span className="tile-value">{formatGrams(day.totals.carbsG)}</span>
        </div>
        <div role="group" aria-label="Fat" className="tile">
          <span className="tile-label">Fat</span>
          <span className="tile-value">{formatGrams(day.totals.fatG)}</span>
        </div>
      </div>
      <ul aria-label="Meals today" className="meal-summary">
        {rows.map(({ label, group }) => (
          <li key={label}>
            <button type="button" onClick={onOpenLog}>
              <span className="meal-summary-name">{label}</span>
              <span className="muted">
                {group
                  ? `${formatKcal(group.subtotal.kcal)} · ${formatGrams(group.subtotal.proteinG)} protein`
                  : 'Not logged yet'}
              </span>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
