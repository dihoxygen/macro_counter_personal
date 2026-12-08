import { formatGrams, formatKcal, formatKcalOfGoal } from '../../domain/nutrition/format';
import type { Macros } from '../../domain/types';
import { ProteinProgress } from './ProteinProgress';

interface Props {
  totals: Macros;
  goalG: number | null;
  /** The day's calorie goal (feature 008): Calories reads "1,850 / 2,000 kcal" when one applied. */
  goalKcal?: number | null;
  onSetGoal?: () => void;
  /** Protein of an open estimate card, shown as pending (feature 004). */
  pendingG?: number;
}

/** Protein comes first and largest, with goal progress on top; this is a protein-focused app (FR-009). */
export function TotalsPanel({ totals, goalG, goalKcal = null, onSetGoal, pendingG }: Props) {
  return (
    <section aria-label="Totals" className="totals card">
      <ProteinProgress loggedG={totals.proteinG} goalG={goalG} onSetGoal={onSetGoal} pendingG={pendingG} />
      {onSetGoal && goalKcal === null && (
        <div className="goal-prompt row">
          <button type="button" onClick={onSetGoal}>
            Set a calorie goal
          </button>
        </div>
      )}
      <Total label="Protein" value={formatGrams(totals.proteinG)} primary />
      <div className="totals-secondary">
        <Total
          label="Calories"
          value={goalKcal === null ? formatKcal(totals.kcal) : formatKcalOfGoal(totals.kcal, goalKcal)}
        />
        <Total label="Carbs" value={formatGrams(totals.carbsG)} />
        <Total label="Fat" value={formatGrams(totals.fatG)} />
      </div>
    </section>
  );
}

function Total({ label, value, primary = false }: { label: string; value: string; primary?: boolean }) {
  return (
    <div role="group" aria-label={label} className={primary ? 'total primary' : 'total'}>
      <span className="total-label">{label}</span>
      <span className="total-value">{value}</span>
    </div>
  );
}
