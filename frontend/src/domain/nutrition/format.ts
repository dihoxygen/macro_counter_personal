// The only place in the app where nutrition values are rounded (Principle II).

export function formatKcal(kcal: number): string {
  return `${Math.round(kcal)} kcal`;
}

/** Whole kcal with the browser's thousands separators: 1499.6 → "1,500" (feature 008). */
function wholeKcal(kcal: number): string {
  return Math.round(kcal).toLocaleString();
}

/** "1,500 kcal": an amount of calories on the calorie bar. */
export function formatKcalAmount(kcal: number): string {
  return `${wholeKcal(kcal)} kcal`;
}

/** "1,250 / 2,000 kcal": logged calories against the calorie goal. */
export function formatKcalOfGoal(loggedKcal: number, goalKcal: number): string {
  return `${wholeKcal(loggedKcal)} / ${wholeKcal(goalKcal)} kcal`;
}

/** "90 / 150 g": logged protein against the goal. */
export function formatGramsOfGoal(loggedG: number, goalG: number): string {
  return `${Math.round(loggedG * 10) / 10} / ${formatGrams(goalG)}`;
}

/** Rounds to 1 decimal place and drops a trailing ".0": 90 → "90 g", 9.94 → "9.9 g". */
export function formatGrams(grams: number): string {
  return `${Math.round(grams * 10) / 10} g`;
}
