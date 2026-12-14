import { useId, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import type { WeighIn } from '../../data/records';
import type { TrendRange } from '../../domain/nutrition/trends';
import { weightTrend } from '../../domain/weight/trend';
import {
  formatWeight,
  formatWeightAmount,
  formatWeightChange,
  parseWeightInput,
  toKg,
  weightRangeMessage,
  WEIGHT_UNITS,
  type WeightUnit,
} from '../../domain/weight/units';
import { Chevron } from '../shared/Chevron';
import { useCurrentDayKey } from '../today/useCurrentDayKey';
import { formatWeighInDay } from './format';
import { WeightChart } from './WeightChart';
import { useWeighIns } from './useWeighIns';
import { useWeightUnit } from './useWeightUnit';

export interface WeightCardProps {
  /** The shared Trends range in days. */
  range: TrendRange;
  /** Opens the Weigh-ins screen. */
  onOpenWeighIns?: () => void;
}

const NONE = '–';

/**
 * The Weight card on Trends (feature 011, contracts/ui-weight.md): the latest weight, the 7-day average, the change
 * over the shared range and a chart, then the row to log today's weight.
 */
export function WeightCard({ range, onOpenWeighIns }: WeightCardProps) {
  const weighIns = useWeighIns();
  const [unit, setUnit] = useWeightUnit();
  const today = useCurrentDayKey();
  const trend = weighIns && weighIns.length > 0 ? weightTrend(weighIns, today, range) : null;
  const latest = trend?.latest;
  const earlier = weighIns?.filter((w) => w.dayKey < today).at(-1);
  const todays = weighIns?.find((w) => w.dayKey === today);

  return (
    <section className="card stack weight-card" aria-labelledby="weight-heading">
      <div className="weight-card-head">
        <h2 id="weight-heading">Weight</h2>
        {onOpenWeighIns && weighIns && weighIns.length > 0 && (
          <button type="button" className="link-like weight-card-link" onClick={onOpenWeighIns}>
            Weigh-ins
            <Chevron />
          </button>
        )}
      </div>
      {weighIns && weighIns.length === 0 && (
        <p className="muted">
          Weigh in a few times a week, at the same time of day. The average line appears after your
          third weigh-in.
        </p>
      )}
      {trend && latest && (
        <>
          <dl className="weight-stats">
            <div>
              <dt>Latest</dt>
              <dd>{formatWeight(toKg(latest.weight), unit)}</dd>
            </div>
            <div>
              <dt>7-day average</dt>
              <dd>{trend.averageKg === null ? NONE : formatWeight(trend.averageKg, unit)}</dd>
            </div>
            <div>
              <dt>{range}-day change</dt>
              <dd>{trend.changeKg === null ? NONE : formatWeightChange(trend.changeKg, unit)}</dd>
            </div>
          </dl>
          {trend.dots.length > 0 ? (
            <WeightChart trend={trend} today={today} rangeDays={range} unit={unit} />
          ) : (
            <p className="muted">No weigh-ins in these days.</p>
          )}
        </>
      )}
      {weighIns && (
        // A new key after each save starts the field again from the stored weight.
        <LogRow
          key={`${today}:${todays?.updatedAt ?? ''}`}
          today={today}
          todays={todays}
          unit={unit}
          onUnit={setUnit}
        />
      )}
      {earlier && (
        <p className="muted">
          Last weighed {formatWeighInDay(earlier.dayKey)},{' '}
          {formatWeight(toKg(earlier.weight), unit)}.
        </p>
      )}
    </section>
  );
}

interface LogRowProps {
  today: string;
  todays: WeighIn | undefined;
  unit: WeightUnit;
  onUnit: (unit: WeightUnit) => void;
}

/** "Today's weight": the field, the unit switch and Save. Saving again on the same day replaces that day's weight. */
function LogRow({ today, todays, unit, onUnit }: LogRowProps) {
  const { weighIns, now } = useServices();
  const id = useId();
  // Until the person types, the field shows today's stored weight in the chosen unit.
  const [typed, setTyped] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const text = typed ?? (todays ? formatWeightAmount(toKg(todays.weight), unit) : '');

  const weight = parseWeightInput(text, unit);
  const invalid = text.trim() !== '' && weight === null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setChecked(true);
    if (!weight || saving) return;
    setSaving(true);
    try {
      await weighIns.saveForDay(today, weight, now().toISOString());
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="weight-log" onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={id}>Today&apos;s weight</label>
      <div className="weight-log-row">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={checked && invalid}
          aria-describedby={checked && invalid ? `${id}-error` : undefined}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => setChecked(true)}
        />
        <div className="unit-toggle" role="group" aria-label="Unit">
          {WEIGHT_UNITS.map((u) => (
            <button key={u} type="button" aria-pressed={u === unit} onClick={() => onUnit(u)}>
              {u}
            </button>
          ))}
        </div>
        <button type="submit" className="primary" disabled={!weight || saving}>
          Save
        </button>
      </div>
      {checked && invalid && (
        <p id={`${id}-error`} role="alert" className="error">
          {weightRangeMessage(unit)}
        </p>
      )}
    </form>
  );
}
