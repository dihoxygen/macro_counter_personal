import { useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import type { SavedFood } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { categoryForTime } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { scaleMacros } from '../../domain/nutrition/scale';
import type { Macros, MealCategory } from '../../domain/types';
import { toInputValue } from '../shared/entryForm';
import { FieldError } from '../shared/FormBits';
import { MealCategoryField } from '../shared/MealCategoryField';
import { NUMBER_ERROR, parseNonNegative } from '../shared/numberField';

interface Props {
  food: SavedFood;
  /** The Meal it opens with: the composer's selection on Today (009 §10); the time of day elsewhere. */
  meal?: MealCategory;
  onLogged: () => void;
  onBack: () => void;
  /** "Back to list" on the Recent screen, "Cancel" from Today's quick picks (feature 004). */
  backLabel?: string;
}

/** Re-log a saved food at its saved amount or a scaled one, without asking the AI again (User Story 4). */
export function RelogForm({
  food,
  meal: initialMeal,
  onLogged,
  onBack,
  backLabel = 'Back to list',
}: Props) {
  const services = useServices();
  const reference = food.referenceQuantity;
  // A reference amount of 0 cannot be scaled; such foods are logged at their saved values.
  const scalable = reference.amount > 0;
  const [amount, setAmount] = useState(toInputValue(reference.amount));
  const [error, setError] = useState<string | null>(null);
  const [meal, setMeal] = useState<MealCategory>(
    () => initialMeal ?? categoryForTime(services.now()),
  );

  const parsed = parseNonNegative(amount);
  const macros: Macros | null = !scalable
    ? food.macros
    : parsed === null
      ? null
      : scaleMacros(food.macros, reference, { amount: parsed, unit: reference.unit });

  const log = async (event: FormEvent) => {
    event.preventDefault();
    if (macros === null || parsed === null) {
      setError(NUMBER_ERROR);
      return;
    }
    const now = services.now();
    await services.log.confirmEntries([
      {
        name: food.name,
        items: [
          {
            name: food.name,
            quantity: scalable ? { amount: parsed, unit: reference.unit } : reference,
            macros,
            source: food.source,
            savedFoodId: food.id,
          },
        ],
        dayKey: toDayKey(now),
        loggedAt: now.toISOString(),
        mealCategory: meal,
      },
    ]);
    onLogged();
  };

  return (
    <form className="card stack" onSubmit={log} noValidate>
      <strong>{food.name}</strong>
      <div className="row">
        <label>
          Amount
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min={0}
            value={amount}
            disabled={!scalable}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
          />
        </label>
        <span className="unit">{reference.unit}</span>
      </div>
      <FieldError message={error ?? undefined} />
      <MealCategoryField value={meal} onChange={setMeal} />
      {macros && (
        <div role="group" aria-label="Will log" className="macro-list">
          <div>
            <span className="total-label">Protein</span>{' '}
            <strong>{formatGrams(macros.proteinG)}</strong>
          </div>
          <div>
            <span className="total-label">Calories</span> <strong>{formatKcal(macros.kcal)}</strong>
          </div>
          <div>
            <span className="total-label">Carbs</span> <strong>{formatGrams(macros.carbsG)}</strong>
          </div>
          <div>
            <span className="total-label">Fat</span> <strong>{formatGrams(macros.fatG)}</strong>
          </div>
        </div>
      )}
      <div className="row">
        <button type="submit" className="primary">
          Log
        </button>
        <button type="button" onClick={onBack}>
          {backLabel}
        </button>
      </div>
    </form>
  );
}
