import type { LogEntry } from '../../data/records';
import { groupByCategory, MEAL_CATEGORIES, MEAL_LABELS, type MealGroup } from '../../domain/meals';
import type { MealCategory } from '../../domain/types';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import type { Logged } from '../add-food/Composer';
import { EntryRows, type OpenEntry } from './EntryRows';

/**
 * The day by meal, each with a subtotal (FR-023). The day's own total is in the progress bars above. On today (010)
 * every meal shows, an empty one with an Add button; earlier days list only meals with food in them.
 */
export function EntryList({
  entries,
  day,
  onAdd,
  onAddedAgain,
}: {
  entries: LogEntry[];
  day: OpenEntry;
  onAddedAgain: (logged: Logged) => void;
  /** When given, all four meals show and each empty one offers to add to it. */
  onAdd?: (meal: MealCategory) => void;
}) {
  const groups = onAdd ? withEmptyMeals(groupByCategory(entries)) : groupByCategory(entries);
  if (groups.length === 0) {
    return <p className="muted">Nothing logged yet.</p>;
  }
  return (
    <ul aria-label="Entries" className="meal-groups">
      {groups.map((group) => (
        <li key={group.label} className="meal-group">
          <h3 className="meal-heading">
            <span>{group.label}</span>
            {group.entries.length > 0 && (
              <span className="muted">
                {formatKcal(group.subtotal.kcal)} · {formatGrams(group.subtotal.proteinG)} protein
              </span>
            )}
          </h3>
          {group.entries.length > 0 ? (
            <EntryRows entries={group.entries} day={day} onAddedAgain={onAddedAgain} />
          ) : (
            <div className="meal-empty">
              <span className="muted">Nothing logged</span>
              {onAdd && group.category && (
                <button
                  type="button"
                  className="link-like"
                  aria-label={`Add to ${group.label}`}
                  onClick={() => onAdd(group.category!)}
                >
                  + Add
                </button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The four meals in order, empty ones included, then Uncategorized when it has entries. */
function withEmptyMeals(groups: MealGroup<LogEntry>[]): MealGroup<LogEntry>[] {
  const empty = (category: MealCategory): MealGroup<LogEntry> => ({
    category,
    label: MEAL_LABELS[category],
    entries: [],
    subtotal: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  });
  return [
    ...MEAL_CATEGORIES.map((category) => groups.find((g) => g.category === category) ?? empty(category)),
    ...groups.filter((g) => g.category === null),
  ];
}
