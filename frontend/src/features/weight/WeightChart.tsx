import type { DayKey } from '../../domain/types';
import type { TrendPoint, WeightTrend } from '../../domain/weight/trend';
import {
  formatWeight,
  formatWeightAmount,
  fromKg,
  type WeightUnit,
} from '../../domain/weight/units';

const WIDTH = 320;
const HEIGHT = 120;
const LEFT = 30;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Steps between gridlines, in the display unit: round numbers only. */
const STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200];

interface Props {
  trend: WeightTrend;
  today: DayKey;
  rangeDays: number;
  unit: WeightUnit;
}

function dayIndex(dayKey: DayKey, today: DayKey): number {
  return Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dayKey}T00:00:00Z`)) / DAY_MS,
  );
}

/** 2 or 3 round gridlines that span the values (in the display unit). */
function gridFor(values: readonly number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = STEPS.find((s) => Math.ceil(max / s) - Math.floor(min / s) <= 2) ?? STEPS.at(-1)!;
  let lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (hi === lo) {
    lo -= step;
    hi += step;
  }
  const lines: number[] = [];
  for (let value = lo; value <= hi + step / 2; value += step) lines.push(Number(value.toFixed(1)));
  return lines;
}

function describe(trend: WeightTrend, rangeDays: number, unit: WeightUnit): string {
  const summary = trend.summary!;
  const base = `Weight over ${rangeDays} days: from ${formatWeight(summary.firstKg, unit)} to ${formatWeight(summary.lastKg, unit)}`;
  if (summary.changeKg === null) return base;
  const amount = formatWeightAmount(Math.abs(summary.changeKg), unit);
  if (Number(amount) === 0) return `${base}, 7-day average unchanged`;
  return `${base}, 7-day average ${summary.changeKg < 0 ? 'down' : 'up'} ${amount} ${unit}`;
}

/**
 * Weigh-ins as hollow dots and the 7-day average as an accent line, in inline SVG like TrendChart: no chart library
 * (feature 011, research R8). The dot and the line differ in shape, not only colour.
 */
export function WeightChart({ trend, today, rangeDays, unit }: Props) {
  const shown = (kg: number) => fromKg(kg, unit);
  const values = [...trend.dots, ...trend.lineSegments.flat()].map((p) => shown(p.kg));
  const grid = gridFor(values);
  const lo = grid[0]!;
  const hi = grid.at(-1)!;
  const x = (dayKey: DayKey) =>
    LEFT +
    ((rangeDays - 1 - dayIndex(dayKey, today)) / Math.max(1, rangeDays - 1)) *
      (WIDTH - LEFT - RIGHT);
  const y = (kg: number) => TOP + ((hi - shown(kg)) / (hi - lo)) * (HEIGHT - TOP - BOTTOM);
  const latest = trend.dots.at(-1)!;
  const points = (segment: readonly TrendPoint[]) =>
    segment.map((p) => `${x(p.dayKey)},${y(p.kg)}`).join(' ');

  return (
    <figure className="weight-chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={describe(trend, rangeDays, unit)}
      >
        {grid.map((value) => {
          const gy = TOP + ((hi - value) / (hi - lo)) * (HEIGHT - TOP - BOTTOM);
          return (
            <g key={value}>
              <line className="weight-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={gy} y2={gy} />
              <text
                className="weight-grid-label"
                x={LEFT - 4}
                y={gy}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {value % 1 === 0 ? value.toFixed(0) : value.toFixed(1)}
              </text>
            </g>
          );
        })}
        {trend.lineSegments.map((segment) => (
          <polyline key={segment[0]!.dayKey} className="weight-average" points={points(segment)} />
        ))}
        {trend.dots.map((dot) => (
          <circle
            key={dot.dayKey}
            className="weigh-in-dot"
            cx={x(dot.dayKey)}
            cy={y(dot.kg)}
            r={3.5}
          />
        ))}
        <circle className="weigh-in-latest" cx={x(latest.dayKey)} cy={y(latest.kg)} r={4.5} />
      </svg>
      <figcaption className="weight-legend">
        <span>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <circle className="weigh-in-dot" cx="6" cy="6" r="3.5" />
          </svg>
          Weigh-in
        </span>
        <span>
          <svg viewBox="0 0 20 12" aria-hidden="true">
            <line className="weight-average" x1="1" x2="19" y1="6" y2="6" />
          </svg>
          7-day average
        </span>
      </figcaption>
    </figure>
  );
}
