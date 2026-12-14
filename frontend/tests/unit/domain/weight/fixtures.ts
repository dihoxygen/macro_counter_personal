import type { WeighIn } from '../../../../src/data/records';

// Feature 011 T031: the reference set. 13 weigh-ins over the 30 days ending 2026-12-14, typed in lb, falling from
// 181.7 to 177.3. The values below were computed by hand (and checked with a separate script), not by trend.ts.
//
//  dayKey      lb     avg7 (lb)   avg7 (kg)
//  2026-11-15  181.7  181.7       82.417734
//  2026-11-17  181.2  181.45      82.304336
//  2026-11-19  181.0  181.3       82.236297
//  2026-11-22  180.4  180.8667    82.039740
//  2026-11-24  180.1  180.5       81.873423
//  2026-11-26  179.8  180.1       81.691986
//  2026-11-29  179.6  179.8333    81.571028
//  2026-12-01  179.0  179.4667    81.404711
//  2026-12-03  178.9  179.1667    81.268633
//  2026-12-06  178.4  178.7667    81.087196
//  2026-12-08  178.1  178.4667    80.951118
//  2026-12-12  177.7  178.0667    80.769681
//  2026-12-14  177.3  177.7       80.603364
//
//  30-day change: 177.7 − 181.7 = −4.0 lb (−1.814369 kg); 90 days is the same, the set starts inside it.
//  7-day change (2026-12-08 to 2026-12-14, 3 weigh-ins): 177.7 − 178.4667 = −0.7667 lb (−0.347754 kg).

export const REFERENCE_TODAY = '2026-12-14';

const readings: [string, number][] = [
  ['2026-11-15', 181.7],
  ['2026-11-17', 181.2],
  ['2026-11-19', 181.0],
  ['2026-11-22', 180.4],
  ['2026-11-24', 180.1],
  ['2026-11-26', 179.8],
  ['2026-11-29', 179.6],
  ['2026-12-01', 179.0],
  ['2026-12-03', 178.9],
  ['2026-12-06', 178.4],
  ['2026-12-08', 178.1],
  ['2026-12-12', 177.7],
  ['2026-12-14', 177.3],
];

export function weighInOn(dayKey: string, amount: number, unit: 'kg' | 'lb' = 'lb'): WeighIn {
  return {
    id: `w-${dayKey}`,
    createdAt: `${dayKey}T07:00:00.000Z`,
    updatedAt: `${dayKey}T07:00:00.000Z`,
    schemaVersion: 1,
    dayKey,
    weighedAt: `${dayKey}T07:00:00.000Z`,
    weight: { amount, unit },
  };
}

export const REFERENCE_SET: WeighIn[] = readings.map(([day, lb]) => weighInOn(day, lb));

export const REFERENCE = {
  avg7Lb: {
    '2026-11-15': 181.7,
    '2026-11-22': 180.8667,
    '2026-12-08': 178.4667,
    '2026-12-14': 177.7,
  },
  change30Kg: -1.814369,
  change30Lb: -4.0,
  change7Kg: -0.347754,
  change7Lb: -0.7667,
} as const;
