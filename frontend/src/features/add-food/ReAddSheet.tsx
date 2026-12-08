import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry } from '../../data/records';
import { reAddMeal } from '../../domain/mealEntry';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import type { MealCategory, MealItem } from '../../domain/types';
import { toInputValue } from '../shared/entryForm';
import { FieldError, NumberInput } from '../shared/FormBits';
import { MealCategoryField } from '../shared/MealCategoryField';
import { NUMBER_ERROR, parseNonNegative } from '../shared/numberField';

interface Props {
  meal: LogEntry;
  /** The meal it goes in to start with: the composer's selection (contracts §10). */
  mealCategory: MealCategory;
  onLogged: () => void;
  onCancel: () => void;
}

/**
 * Re-add a logged meal to today as a new, independent entry (feature 009, contracts §6). Foods can be left out or
 * their amounts changed first (US3). No AI request is made, so it works offline.
 */
export function ReAddSheet({ meal, mealCategory, onLogged, onCancel }: Props) {
  const services = useServices();
  const [category, setCategory] = useState(mealCategory);
  const [removed, setRemoved] = useState<number[]>([]);
  const [amounts, setAmounts] = useState<string[]>(() =>
    meal.items.map((item) => toInputValue(item.quantity.amount)),
  );
  const [saving, setSaving] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);

  // Focus moves into the sheet when it opens, as it does for a review card: the chip that opened it is now
  // unavailable, and focusing scrolls the sheet into view.
  useEffect(() => {
    sheetRef.current?.focus();
  }, []);

  const parsed = amounts.map(parseNonNegative);
  const kept = meal.items.map((_, index) => index).filter((index) => !removed.includes(index));
  const valid = kept.length > 0 && kept.every((index) => parsed[index] !== null);
  const changed = Object.fromEntries(
    kept
      .filter((index) => parsed[index] !== meal.items[index]!.quantity.amount)
      .map((index) => [index, parsed[index]!]),
  );
  const preview = valid ? reAddMeal(meal, { removed, amounts: changed }, services.now()) : null;

  const log = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      await services.log.confirmMeal(
        reAddMeal(meal, { mealCategory: category, removed, amounts: changed }, services.now()),
      );
      onLogged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section ref={sheetRef} tabIndex={-1} className="card stack" aria-label={`Re-add ${meal.name}`}>
      <h2>{preview?.name ?? meal.name}</h2>
      <MealCategoryField value={category} onChange={setCategory} />
      <ul aria-label="Foods in this meal" className="entry-list">
        {meal.items.map((item, index) =>
          removed.includes(index) ? null : (
            <FoodRow
              key={index}
              item={item}
              amount={amounts[index]!}
              invalid={parsed[index] === null}
              onAmount={(value) =>
                setAmounts((all) => all.map((a, i) => (i === index ? value : a)))
              }
              onRemove={() => setRemoved((all) => [...all, index])}
            />
          ),
        )}
      </ul>
      {preview && (
        <div role="group" aria-label="Meal total">
          <strong>Total</strong> {formatKcal(entryTotal(preview).kcal)} ·{' '}
          {formatGrams(entryTotal(preview).proteinG)} protein
        </div>
      )}
      {kept.length === 0 && <p className="muted">Keep at least one food to log this meal.</p>}
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={!valid || saving}
          onClick={() => void log()}
        >
          Log
        </button>
        <button type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function FoodRow({
  item,
  amount,
  invalid,
  onAmount,
  onRemove,
}: {
  item: MealItem;
  amount: string;
  invalid: boolean;
  onAmount: (value: string) => void;
  onRemove: () => void;
}) {
  return (
    <li role="group" aria-label={item.name} className="stack">
      <span className="entry-name">{item.name}</span>
      <div className="row">
        <NumberInput label={`Amount (${item.quantity.unit})`} value={amount} onChange={onAmount} />
        <button type="button" onClick={onRemove} aria-label={`Remove ${item.name}`}>
          Remove
        </button>
      </div>
      <FieldError message={invalid ? NUMBER_ERROR : undefined} />
    </li>
  );
}
