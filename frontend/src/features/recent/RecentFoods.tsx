import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import type { LogEntry, SavedFood } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { categoryForTime } from '../../domain/meals';
import { formatGrams, formatKcal } from '../../domain/nutrition/format';
import { entryTotal } from '../../domain/nutrition/totals';
import { ReAddSheet } from '../add-food/ReAddSheet';
import { toInputValue } from '../shared/entryForm';
import { useRemoteChanges } from '../shared/useRemoteChanges';
import { RelogForm } from './RelogForm';

/** The full recent meals list (feature 009, contracts §7). */
const MEALS_SHOWN = 50;

/**
 * Re-log a previously confirmed food without asking the AI again (User Story 4), or re-add a recent meal
 * (feature 009 FR-011).
 */
export function RecentFoods({ onLogged }: { onLogged: () => void }) {
  const services = useServices();
  const [foods, setFoods] = useState<SavedFood[] | null>(null);
  const [meals, setMeals] = useState<LogEntry[]>([]);
  const [picked, setPicked] = useState<SavedFood | null>(null);
  const [pickedMeal, setPickedMeal] = useState<LogEntry | null>(null);
  const remote = useRemoteChanges('food', 'entry');

  useEffect(() => {
    let active = true;
    const today = toDayKey(services.now());
    void Promise.all([
      services.savedFoods.listQuickPicks(today),
      services.entries.listRecentMeals(today, MEALS_SHOWN),
    ]).then(([foodList, mealList]) => {
      if (!active) return;
      setFoods(foodList);
      setMeals(mealList);
    });
    return () => {
      active = false;
    };
  }, [services, remote]);

  if (picked) {
    return <RelogForm food={picked} onLogged={onLogged} onBack={() => setPicked(null)} />;
  }
  if (pickedMeal) {
    return (
      <ReAddSheet
        meal={pickedMeal}
        mealCategory={categoryForTime(services.now())}
        onLogged={onLogged}
        onCancel={() => setPickedMeal(null)}
      />
    );
  }
  if (foods === null) return null;
  if (foods.length === 0 && meals.length === 0) {
    return <p className="muted">No saved foods yet. Foods you confirm are remembered here.</p>;
  }

  return (
    <div className="stack">
      {meals.length > 0 && (
        <>
          <h2>Meals</h2>
          <ul aria-label="Recent meals" className="entry-list">
            {meals.map((meal) => (
              <li key={meal.id}>
                <button type="button" className="entry" onClick={() => setPickedMeal(meal)}>
                  <span className="entry-name">{meal.name}</span>
                  <span className="muted">
                    {formatKcal(entryTotal(meal).kcal)} · {formatGrams(entryTotal(meal).proteinG)}{' '}
                    protein · {meal.items.length} foods
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <h2>Foods</h2>
        </>
      )}
      <ul aria-label="Recent foods" className="entry-list">
        {foods.map((food) => (
          <li key={food.id}>
            <button type="button" className="entry" onClick={() => setPicked(food)}>
              <span className="entry-name">{food.name}</span>
              <span className="muted">
                {toInputValue(food.referenceQuantity.amount)} {food.referenceQuantity.unit} ·{' '}
                {formatKcal(food.macros.kcal)} · {formatGrams(food.macros.proteinG)} protein
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
