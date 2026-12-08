import { useEffect, useState } from 'react';
import { useServices } from '../../app/services';
import { categoryForTime, nextMealBoundary } from '../../domain/meals';
import type { DayKey, MealCategory } from '../../domain/types';
import { useCurrentDayKey } from '../today/useCurrentDayKey';

export interface ComposerMeal {
  /** The meal every logging path starts from: the user's pick, or the time of day. */
  selected: MealCategory;
  /** The user's pick for today, or null while the time of day decides. */
  picked: MealCategory | null;
  pick: (meal: MealCategory) => void;
}

/**
 * The composer's meal choice (feature 009 FR-023 to FR-028, contracts §10). Without a pick it follows the time
 * of day and moves on at each window's start. A pick holds until another pick, a day change or a remount. It is
 * held in React state only: never stored or synced.
 */
export function useComposerMeal(): ComposerMeal {
  const { now } = useServices();
  const dayKey = useCurrentDayKey();
  // Counts boundaries passed: each one re-renders, and the time of day is read again below.
  const [tick, setTick] = useState(0);
  const [pickedOn, setPickedOn] = useState<{ meal: MealCategory; day: DayKey } | null>(null);

  // One timeout to the next window's start, then the next. The clock is read again when it fires, so a timer
  // that fires late (a sleeping device) or early still ends on the right meal.
  useEffect(() => {
    const current = now();
    const timer = setTimeout(
      () => setTick((t) => t + 1),
      Math.max(0, nextMealBoundary(current).getTime() - current.getTime()),
    );
    return () => clearTimeout(timer);
  }, [now, tick]);

  const byTime = categoryForTime(now());

  // A pick made on another day no longer counts.
  const picked = pickedOn && pickedOn.day === dayKey ? pickedOn.meal : null;
  return {
    selected: picked ?? byTime,
    picked,
    pick: (meal) => setPickedOn({ meal, day: dayKey }),
  };
}
