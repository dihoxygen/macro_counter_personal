import type { LogEntry } from '../../data/records';
import { groupByCategory } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';

/** The day by meal, each with a subtotal (FR-023). The day's own total stays in the totals panel. */
export function EntryList({
  entries,
  onSelect,
}: {
  entries: LogEntry[];
  onSelect: (entry: LogEntry) => void;
}) {
  if (entries.length === 0) {
    return <p className="muted">Nothing logged yet.</p>;
  }
  return (
    <ul aria-label="Entries" className="meal-groups">
      {groupByCategory(entries).map((group) => (
        <li key={group.label} className="stack">
          <h3 className="meal-heading">
            <span>{group.label}</span>
            <span className="muted">
              {formatKcal(group.subtotal.kcal)} · {formatGrams(group.subtotal.proteinG)} protein
            </span>
          </h3>
          <ul className="entry-list">
            {group.entries.map((entry) => (
              <li key={entry.id}>
                <button type="button" className="entry" onClick={() => onSelect(entry)}>
                  <span className="entry-name">{entry.name}</span>
                  <span className="muted">{rowDetail(entry)}</span>
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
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
