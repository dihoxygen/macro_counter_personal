import { useState } from 'react';
import { groupByCategory, MEAL_CATEGORIES, MEAL_LABELS, UNCATEGORIZED_LABEL } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import type { MealCategory } from '../../domain/types';
import type { Logged } from '../add-food/Composer';
import { Chevron } from '../shared/Chevron';
import { Expand } from '../shared/Expand';
import { EntryRows } from './EntryRows';
import { useCurrentDayKey } from './useCurrentDayKey';
import { useDayLog } from './useDayLog';

interface Props {
  /** Changing it reloads the day. */
  refreshKey: number;
  /** Opens the add box on that meal's ways to add. */
  onAdd: (meal: MealCategory) => void;
  /** An entry was logged again from its row. */
  onAddedAgain: (logged: Logged) => void;
}

/**
 * The Today tab (010): carbs and fat beside the calorie and protein bars above, and one line per meal. A
 * meal opens in place to its food, one at a time, so this screen stays short.
 */
export function TodayScreen({ refreshKey, onAdd, onAddedAgain }: Props) {
  const dayKey = useCurrentDayKey();
  const day = useDayLog(dayKey, refreshKey);
  /** The meal that is open, by its label. */
  const [openMeal, setOpenMeal] = useState<string | null>(null);
  const groups = groupByCategory(day.entries);
  const rows = [
    ...MEAL_CATEGORIES.map((category) => ({
      label: MEAL_LABELS[category],
      category,
      group: groups.find((g) => g.category === category),
    })),
    ...groups.filter((g) => g.category === null).map((group) => ({
      label: UNCATEGORIZED_LABEL,
      category: null,
      group,
    })),
  ];

  const toggle = (label: string) => {
    day.closeEditor();
    setOpenMeal(openMeal === label ? null : label);
  };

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
      {day.notice && <p role="status">{day.notice}</p>}
      <ul aria-label="Meals today" className="meal-summary">
        {rows.map(({ label, category, group }) => (
          <li key={label}>
            <button
              type="button"
              className="meal-row"
              aria-expanded={openMeal === label}
              onClick={() => toggle(label)}
            >
              <span className="meal-summary-name">{label}</span>
              <span className="muted">
                {group
                  ? `${formatKcal(group.subtotal.kcal)} · ${formatGrams(group.subtotal.proteinG)} protein`
                  : 'Not logged yet'}
              </span>
              <Chevron />
            </button>
            <Expand open={openMeal === label}>
              <div className="meal-open">
                {group && (
                  <EntryRows
                    entries={group.entries}
                    label={`${label} entries`}
                    day={day}
                    onAddedAgain={onAddedAgain}
                  />
                )}
                {category && (
                  <button type="button" className="link-like" onClick={() => onAdd(category)}>
                    + Add to {label}
                  </button>
                )}
              </div>
            </Expand>
          </li>
        ))}
      </ul>
    </div>
  );
}
