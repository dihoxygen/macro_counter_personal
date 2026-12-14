import { useId, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services';
import type { WeighIn } from '../../data/records';
import { DayTakenError } from '../../data/weighInRepository';
import type { DayKey } from '../../domain/types';
import {
  formatWeightAmount,
  parseWeightInput,
  toKg,
  weightRangeMessage,
  WEIGHT_UNITS,
  type WeightUnit,
} from '../../domain/weight/units';
import { formatWeighInDay } from './format';

interface Props {
  weighIn: WeighIn;
  today: DayKey;
  unit: WeightUnit;
  onUnit: (unit: WeightUnit) => void;
  onClose: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

function localTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Change a weigh-in's weight, day and time, or delete it at once, with no confirmation, as entries do. */
export function WeighInEditor({ weighIn, today, unit, onUnit, onClose }: Props) {
  const { weighIns } = useServices();
  const id = useId();
  // Untouched fields keep the stored values exactly: no rounding through the display unit or the minute.
  const [typed, setTyped] = useState<string | null>(null);
  const [day, setDay] = useState(weighIn.dayKey);
  const [time, setTime] = useState(localTime(weighIn.weighedAt));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const text = typed ?? formatWeightAmount(toKg(weighIn.weight), unit);

  async function save(event: FormEvent) {
    event.preventDefault();
    const weight = typed === null ? weighIn.weight : parseWeightInput(typed, unit);
    if (!weight) {
      setError(weightRangeMessage(unit));
      return;
    }
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const [h, min] = time.split(':').map(Number) as [number, number];
    const moved = day !== weighIn.dayKey || time !== localTime(weighIn.weighedAt);
    const weighedAt = moved ? new Date(y, m - 1, d, h, min).toISOString() : weighIn.weighedAt;
    setBusy(true);
    try {
      await weighIns.update(weighIn.id, { weight, dayKey: day, weighedAt });
      onClose();
    } catch (failure) {
      setError(
        failure instanceof DayTakenError
          ? `There's already a weigh-in on ${formatWeighInDay(failure.dayKey)}.`
          : 'That day and time is in the future.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await weighIns.delete(weighIn.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card stack weigh-in-editor"
      role="group"
      aria-label="Edit weigh-in"
      onSubmit={(e) => void save(e)}
      noValidate
    >
      <label htmlFor={`${id}-weight`}>Weight</label>
      <div className="weight-log-row">
        <input
          id={`${id}-weight`}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
        />
        <div className="unit-toggle" role="group" aria-label="Unit">
          {WEIGHT_UNITS.map((u) => (
            <button key={u} type="button" aria-pressed={u === unit} onClick={() => onUnit(u)}>
              {u}
            </button>
          ))}
        </div>
      </div>
      <div className="weigh-in-when-fields">
        <label>
          Day
          <input
            type="date"
            max={today}
            value={day}
            required
            onChange={(event) => {
              setDay(event.target.value);
              setError(null);
            }}
          />
        </label>
        <label>
          Time
          <input
            type="time"
            value={time}
            required
            onChange={(event) => {
              setTime(event.target.value);
              setError(null);
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="primary" disabled={busy || day === '' || time === ''}>
          Save
        </button>
        <button type="button" disabled={busy} onClick={() => void remove()}>
          Delete
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
