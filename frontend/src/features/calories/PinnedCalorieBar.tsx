import { CalorieBar } from './CalorieBar';
import { useTodayCalories } from './useTodayCalories';

/** The calorie bar fed with today's numbers, for the top of the app (feature 008, FR-007). */
export function PinnedCalorieBar({ pendingKcal }: { pendingKcal: number }) {
  const { loaded, loggedKcal, goalKcal } = useTodayCalories();
  if (!loaded) return null;
  return <CalorieBar loggedKcal={loggedKcal} goalKcal={goalKcal} pendingKcal={pendingKcal} />;
}
