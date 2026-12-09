import { formatGrams, formatGramsOfGoal, formatKcalAmount } from '../../domain/nutrition/format';
import { proteinProgress, proteinSegments } from '../../domain/nutrition/goalProgress';
import { CalorieBar } from '../calories/CalorieBar';
import { useTodayTotals } from './useTodayTotals';

interface Props {
  /** Calories and protein of an open, unconfirmed estimate. Shown as pending, never counted as logged. */
  pendingKcal: number;
  pendingG: number;
  onSetGoal: () => void;
}

/**
 * Today's calories and protein against their goals, side by side above every screen (010; calories from feature 008).
 * Without a goal, the logged amount shows with a prompt to set one.
 */
export function HeaderProgress({ pendingKcal, pendingG, onSetGoal }: Props) {
  const today = useTodayTotals();
  if (!today.loaded) return <div className="header-progress" aria-hidden="true" />;

  return (
    <div className="header-progress">
      {today.goalKcal === null ? (
        <NoGoal label="Calories" amount={formatKcalAmount(today.loggedKcal)} action="Set a calorie goal" onSetGoal={onSetGoal} />
      ) : (
        <CalorieBar loggedKcal={today.loggedKcal} goalKcal={today.goalKcal} pendingKcal={pendingKcal} />
      )}
      {today.goalG === null ? (
        <NoGoal label="Protein" amount={formatGrams(today.loggedG)} action="Set a protein goal" onSetGoal={onSetGoal} />
      ) : (
        <ProteinBar loggedG={today.loggedG} goalG={today.goalG} pendingG={pendingG} />
      )}
    </div>
  );
}

function NoGoal({
  label,
  amount,
  action,
  onSetGoal,
}: {
  label: string;
  amount: string;
  action: string;
  onSetGoal: () => void;
}) {
  return (
    <section aria-label={label} className="meter meter-no-goal">
      <div className="meter-line">
        <span className="meter-label">{label}</span>
        <strong className="meter-amount">{amount}</strong>
      </div>
      <button type="button" className="link-like" onClick={onSetGoal}>
        {action}
      </button>
    </section>
  );
}

/** Protein against the goal, drawn like the calorie bar. Going over is good here: it reads Goal met. */
export function ProteinBar({ loggedG, goalG, pendingG = 0 }: { loggedG: number; goalG: number; pendingG?: number }) {
  const progress = proteinProgress(loggedG, goalG)!;
  const { loggedPct, pendingPct } = proteinSegments(progress.loggedG, pendingG, progress.goalG);
  const status = progress.met ? 'Goal met' : `${formatGrams(progress.remainingG)} left`;

  return (
    <section aria-label="Protein goal" className={progress.met ? 'meter protein-bar met' : 'meter protein-bar'}>
      <div className="meter-line">
        <span className="meter-label">Protein</span>
        <span className="meter-status">{status}</span>
      </div>
      <div className="meter-line">
        <strong className="meter-amount">{formatGramsOfGoal(progress.loggedG, progress.goalG)}</strong>
        {pendingG > 0 && <span className="goal-pending">+{formatGrams(pendingG)} pending</span>}
      </div>
      <div
        role="progressbar"
        aria-label="Protein toward goal"
        aria-valuemin={0}
        aria-valuemax={progress.goalG}
        aria-valuenow={Math.min(progress.loggedG, progress.goalG)}
        aria-valuetext={`${formatGramsOfGoal(progress.loggedG, progress.goalG).replace(' / ', ' of ')}, ${status.toLowerCase()}`}
        className="meter-track"
      >
        <div className="meter-fill" style={{ width: `${loggedPct}%` }} />
        {pendingPct > 0 && <div className="meter-pending" style={{ width: `${pendingPct}%` }} />}
      </div>
    </section>
  );
}
