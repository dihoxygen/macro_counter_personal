import { useState } from 'react';
import type { WeighIn } from '../../data/records';
import { groupByMonth } from '../../domain/weight/groups';
import { weighInDeltas } from '../../domain/weight/trend';
import { formatWeight, toKg } from '../../domain/weight/units';
import { Chevron } from '../shared/Chevron';
import { Expand } from '../shared/Expand';
import { useCurrentDayKey } from '../today/useCurrentDayKey';
import { formatDelta, formatMonth, formatWeighInDay, formatWeighInTime } from './format';
import { useWeighIns } from './useWeighIns';
import { useWeightUnit } from './useWeightUnit';
import { WeighInEditor } from './WeighInEditor';

/**
 * The Weigh-ins screen (feature 011, contracts/ui-weight.md): every weigh-in by month, newest first, with its change
 * from the one before. A row opens its editor right under it, as entries do (010).
 */
export function WeighInList({ onBack }: { onBack: () => void }) {
  const weighIns = useWeighIns();
  const [unit, setUnit] = useWeightUnit();
  const today = useCurrentDayKey();
  const [openId, setOpenId] = useState<string | null>(null);

  if (!weighIns) return null;
  if (weighIns.length === 0) {
    return (
      <div className="stack">
        <p className="muted">No weigh-ins yet.</p>
        <button type="button" className="link-like" onClick={onBack}>
          Back to Trends
        </button>
      </div>
    );
  }

  const deltas = new Map(weighInDeltas(weighIns).map(({ item, deltaKg }) => [item.id, deltaKg]));
  const row = (weighIn: WeighIn) => {
    const open = openId === weighIn.id;
    const delta = deltas.get(weighIn.id);
    return (
      <li key={weighIn.id}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpenId(open ? null : weighIn.id)}
        >
          <span className="weigh-in-when">
            <span>{weighIn.dayKey === today ? 'Today' : formatWeighInDay(weighIn.dayKey)}</span>
            <span className="muted">{formatWeighInTime(weighIn.weighedAt)}</span>
          </span>
          <span className="weigh-in-delta muted">
            {delta === null || delta === undefined ? '' : formatDelta(delta, unit)}
          </span>
          <span className="weigh-in-weight">{formatWeight(toKg(weighIn.weight), unit)}</span>
          <Chevron />
        </button>
        <Expand open={open}>
          <WeighInEditor
            weighIn={weighIn}
            today={today}
            unit={unit}
            onUnit={setUnit}
            onClose={() => setOpenId(null)}
          />
        </Expand>
      </li>
    );
  };

  return (
    <div className="stack">
      {groupByMonth(weighIns).map(({ month, items }) => (
        <section key={month} className="stack">
          <h2 id={`weigh-ins-${month}`}>{formatMonth(month)}</h2>
          <ul className="weigh-in-list" aria-labelledby={`weigh-ins-${month}`}>
            {items.map(row)}
          </ul>
        </section>
      ))}
    </div>
  );
}
