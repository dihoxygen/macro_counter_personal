import type { DayKey } from '../../domain/types';
import { formatWeightChange, type WeightUnit } from '../../domain/weight/units';

function dateOf(dayKey: DayKey): Date {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** "Sat 12 Dec", as on the canvas. */
export function formatWeighInDay(dayKey: DayKey): string {
  return dateOf(dayKey)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(',', '');
}

/** "December 2026" */
export function formatMonth(month: string): string {
  return dateOf(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/** "07:05", in this device's time zone. */
export function formatWeighInTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** "−0.4": signed, in the display unit, without the unit (the row's weight carries it). */
export function formatDelta(kg: number, unit: WeightUnit): string {
  return formatWeightChange(kg, unit).replace(` ${unit}`, '');
}
