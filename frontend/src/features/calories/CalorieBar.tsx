import { formatKcalAmount, formatKcalOfGoal } from '../../domain/nutrition/format';
import { calorieProgress, calorieSegments } from '../../domain/nutrition/goalProgress';

interface Props {
  loggedKcal: number;
  goalKcal: number | null;
  /** Calories of an open, unconfirmed estimate (FR-011). Never counted as logged. */
  pendingKcal?: number;
}

/**
 * Today's calories against the calorie goal, shown above every screen beside protein (feature 008, contracts/ui-calorie-goal.md; layout 010).
 * Nothing renders without a goal. Over the goal it says so in words and with a striped fill, not by colour alone.
 */
export function CalorieBar({ loggedKcal, goalKcal, pendingKcal = 0 }: Props) {
  const progress = calorieProgress(loggedKcal, goalKcal);
  if (!progress) return null;

  const over = progress.exceededKcal > 0;
  const { loggedPct, pendingPct } = calorieSegments(progress.loggedKcal, pendingKcal, progress.goalKcal);
  const status = over
    ? `${formatKcalAmount(progress.exceededKcal)} over`
    : progress.met
      ? 'Goal met'
      : `${formatKcalAmount(progress.remainingKcal)} left`;
  const spoken = formatKcalOfGoal(progress.loggedKcal, progress.goalKcal).replace(' / ', ' of ');
  const valueText = over
    ? `${spoken}, ${Math.round(progress.exceededKcal).toLocaleString()} over`
    : `${spoken}, ${Math.round(progress.remainingKcal).toLocaleString()} left`;

  return (
    <section aria-label="Calorie goal" className={over ? 'meter calorie-bar over' : 'meter calorie-bar'}>
      <div className="meter-line">
        <span className="meter-label">Calories</span>
        <span className="meter-status calorie-bar-status">{status}</span>
      </div>
      <div className="meter-line">
        <strong className="meter-amount calorie-bar-amount">{formatKcalOfGoal(progress.loggedKcal, progress.goalKcal)}</strong>
        {pendingKcal > 0 && <span className="goal-pending">+{formatKcalAmount(pendingKcal)} pending</span>}
      </div>
      <div
        role="progressbar"
        aria-label="Calories toward goal"
        aria-valuemin={0}
        aria-valuemax={progress.goalKcal}
        aria-valuenow={Math.min(progress.loggedKcal, progress.goalKcal)}
        aria-valuetext={valueText}
        className="meter-track calorie-bar-track"
      >
        <div className="meter-fill calorie-bar-fill" style={{ width: `${loggedPct}%` }} />
        {pendingPct > 0 && <div className="meter-pending calorie-bar-pending" style={{ width: `${pendingPct}%` }} />}
      </div>
    </section>
  );
}
