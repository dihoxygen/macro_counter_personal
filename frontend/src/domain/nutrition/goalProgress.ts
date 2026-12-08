import { assertNonNegative } from './validate';

// Progress toward a daily goal (data-model.md). One unit-free calculation shared by the protein and calorie
// goals (feature 008, research R7); the typed wrappers below keep units explicit where it is used. Full precision.

export interface GoalProgress {
  logged: number;
  goal: number;
  remaining: number;
  exceeded: number;
  met: boolean;
}

function assertGoal(goal: number): void {
  if (!Number.isFinite(goal) || goal <= 0) {
    throw new RangeError(`goal must be a finite number > 0 (got ${goal})`);
  }
}

/** Logged against the goal. Null when there is no goal. */
export function goalProgress(logged: number, goal: number | null): GoalProgress | null {
  assertNonNegative(logged, 'logged');
  if (goal === null) return null;
  assertGoal(goal);
  return {
    logged,
    goal,
    remaining: Math.max(goal - logged, 0),
    exceeded: Math.max(logged - goal, 0),
    met: logged >= goal,
  };
}

/**
 * Widths of a goal bar's logged and pending segments, in percent of the goal (feature 004, data-model.md).
 * Pending is an estimate not yet confirmed. The two never add up to more than 100.
 */
export function goalSegments(
  logged: number,
  pending: number,
  goal: number | null,
): { loggedPct: number; pendingPct: number } {
  assertNonNegative(logged, 'logged');
  assertNonNegative(pending, 'pending');
  if (goal === null) return { loggedPct: 0, pendingPct: 0 };
  assertGoal(goal);
  const loggedPct = Math.min(logged / goal, 1) * 100;
  const pendingPct = Math.min((logged + pending) / goal, 1) * 100 - loggedPct;
  return { loggedPct, pendingPct };
}

export interface ProteinProgress {
  loggedG: number;
  goalG: number;
  remainingG: number;
  exceededG: number;
  met: boolean;
}

/** Today's protein against the goal, in grams. */
export function proteinProgress(loggedG: number, goalG: number | null): ProteinProgress | null {
  const p = goalProgress(loggedG, goalG);
  return p && { loggedG: p.logged, goalG: p.goal, remainingG: p.remaining, exceededG: p.exceeded, met: p.met };
}

/** Protein bar segments; grams in, percent out. */
export function proteinSegments(loggedG: number, pendingG: number, goalG: number | null) {
  return goalSegments(loggedG, pendingG, goalG);
}

export interface CalorieProgress {
  loggedKcal: number;
  goalKcal: number;
  remainingKcal: number;
  exceededKcal: number;
  met: boolean;
}

/** Today's calories against the goal, in kcal (feature 008). */
export function calorieProgress(loggedKcal: number, goalKcal: number | null): CalorieProgress | null {
  const p = goalProgress(loggedKcal, goalKcal);
  return (
    p && { loggedKcal: p.logged, goalKcal: p.goal, remainingKcal: p.remaining, exceededKcal: p.exceeded, met: p.met }
  );
}

/** Calorie bar segments; kcal in, percent out. */
export function calorieSegments(loggedKcal: number, pendingKcal: number, goalKcal: number | null) {
  return goalSegments(loggedKcal, pendingKcal, goalKcal);
}
