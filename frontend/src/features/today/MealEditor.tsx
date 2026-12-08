import { useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import { FieldError } from '../shared/FormBits';
import { MealCategoryField } from '../shared/MealCategoryField';
import { EntryHistory } from './EntryHistory';

interface Props {
  entry: LogEntry;
  onClose: () => void;
  onChanged: () => void;
}

/** A logged meal of several foods: each food with its amount and macros, and the meal's total (feature 009 FR-007). */
export function MealEditor({ entry, onClose, onChanged }: Props) {
  const services = useServices();
  const [name, setName] = useState(entry.name);
  const [meal, setMeal] = useState(entry.mealCategory);
  const [nameError, setNameError] = useState<string | undefined>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const total = entryTotal(entry);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') {
      setNameError('Enter a name.');
      return;
    }
    await services.entries.update(entry.id, {
      name: name.trim(),
      ...(meal !== null && { mealCategory: meal }),
    });
    onChanged();
  };

  const remove = async () => {
    await services.entries.delete(entry.id);
    onChanged();
  };

  if (showingHistory) {
    return (
      <EntryHistory entry={entry} onClose={() => setShowingHistory(false)} onRestored={onChanged} />
    );
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-label={`Edit ${entry.name}`}>
      <label>
        Meal name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      <FieldError message={nameError} />
      <MealCategoryField value={meal} onChange={setMeal} />
      <ul aria-label="Foods in this meal" className="entry-list">
        {entry.items.map((item, index) => (
          <li key={index}>
            <span className="entry-name">{item.name}</span>{' '}
            <span className="muted">
              {item.quantity.amount} {item.quantity.unit} · {formatKcal(item.macros.kcal)} ·{' '}
              {formatGrams(item.macros.proteinG)} protein
            </span>
          </li>
        ))}
      </ul>
      <div role="group" aria-label="Meal total">
        <strong>Total</strong> {formatKcal(total.kcal)} · {formatGrams(total.proteinG)} protein ·{' '}
        {formatGrams(total.carbsG)} carbs · {formatGrams(total.fatG)} fat
      </div>

      {confirmingDelete ? (
        <div className="warning stack">
          <span>Delete this entry? Its values will be removed from that day’s totals.</span>
          <div className="row">
            <button type="button" className="primary" onClick={() => void remove()}>
              Yes, delete
            </button>
            <button type="button" onClick={() => setConfirmingDelete(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" onClick={() => setConfirmingDelete(true)}>
            Delete
          </button>
          <button type="button" onClick={() => setShowingHistory(true)}>
            History
          </button>
        </div>
      )}
    </form>
  );
}
