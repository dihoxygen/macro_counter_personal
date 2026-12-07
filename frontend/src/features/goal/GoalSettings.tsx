import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import { MAX_CALORIE_GOAL_KCAL } from '../../data/records';
import { toDayKey } from '../../domain/days';
import { goalForDay, type GoalField, type GoalRecord } from '../../domain/goals';
import type { ChangedType } from '../../data/changes';
import type { DayKey } from '../../domain/types';
import { parseNonNegative } from '../shared/numberField';
import { useRemoteChanges } from '../shared/useRemoteChanges';

const PROTEIN_ERROR = 'Enter a protein goal greater than 0 g';
const CALORIE_ERROR = 'Enter a calorie goal between 1 and 20,000 kcal';

/**
 * Set, change or clear the daily goals. Changes apply from today on (FR-018, FR-020). Protein and calories are two
 * forms, so saving one never resaves the other (feature 008, FR-004).
 */
export function GoalSettings({ onSaved }: { onSaved: () => void }) {
  const services = useServices();
  const today = toDayKey(services.now());

  return (
    <div className="stack">
      <p className="muted">
        This is a protein-focused app: your daily goals are shown on the main screen. Changes apply from today on;
        earlier days keep the goal they had.
      </p>
      <GoalForm
        name="Protein goal"
        label="Daily protein goal (g)"
        today={today}
        field="grams"
        changeType="goal"
        repository={services.goals}
        parse={(value) => (value !== null && value > 0 ? value : null)}
        error={PROTEIN_ERROR}
        onSaved={onSaved}
      />
      <GoalForm
        name="Calorie goal"
        label="Daily calorie goal (kcal)"
        today={today}
        field="kcal"
        changeType="calorieGoal"
        repository={services.calorieGoals}
        parse={(value) => (value !== null && value > 0 && value <= MAX_CALORIE_GOAL_KCAL ? value : null)}
        error={CALORIE_ERROR}
        onSaved={onSaved}
      />
    </div>
  );
}

interface GoalFormProps {
  name: string;
  label: string;
  today: DayKey;
  field: GoalField;
  changeType: ChangedType;
  /** The goal's repository: stable for the signed-in account, so it can drive the load effect. */
  repository: { listAll(): Promise<GoalRecord[]>; setGoal(effectiveFrom: DayKey, value: number | null): Promise<unknown> };
  /** The goal to save, or null when the entry is not allowed. */
  parse: (value: number | null) => number | null;
  error: string;
  onSaved: () => void;
}

function GoalForm({ name, label, today, field, changeType, repository, parse, error: message, onSaved }: GoalFormProps) {
  const [current, setCurrent] = useState<number | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const typing = useRef(false);
  const remote = useRemoteChanges(changeType);
  useEffect(() => {
    let active = true;
    void repository.listAll().then((history) => {
      if (!active) return;
      const goal = goalForDay(history, today, field);
      setCurrent(goal);
      if (goal !== null && !typing.current) setValue(String(goal));
    });
    return () => {
      active = false;
    };
  }, [repository, today, field, remote]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const goal = parse(parseNonNegative(value));
    if (goal === null) {
      setError(message);
      return;
    }
    await repository.setGoal(today, goal);
    onSaved();
  };

  const clear = async () => {
    await repository.setGoal(today, null);
    onSaved();
  };

  return (
    <form className="stack" aria-label={name} onSubmit={submit} noValidate>
      <label>
        {label}
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min={1}
          value={value}
          onChange={(e) => {
            typing.current = true;
            setValue(e.target.value);
            setError(null);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="primary">
          Save
        </button>
        {current !== null && (
          <button type="button" onClick={() => void clear()}>
            Clear goal
          </button>
        )}
      </div>
    </form>
  );
}
