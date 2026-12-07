import { describe, expect, it } from 'vitest';
import { goalForDay } from '../../../src/domain/goals';

const history = [
  { effectiveFrom: '2026-10-08', grams: 150 },
  { effectiveFrom: '2026-10-01', grams: 120 },
  { effectiveFrom: '2026-10-05', grams: null },
  { effectiveFrom: '2026-10-06', grams: 130 },
];

describe('goalForDay', () => {
  it('uses the record with the largest effectiveFrom ≤ the day', () => {
    expect(goalForDay(history, '2026-10-01', 'grams')).toBe(120);
    expect(goalForDay(history, '2026-10-04', 'grams')).toBe(120);
    expect(goalForDay(history, '2026-10-07', 'grams')).toBe(130);
    expect(goalForDay(history, '2026-10-08', 'grams')).toBe(150);
    expect(goalForDay(history, '2027-01-01', 'grams')).toBe(150);
  });

  it('returns null when the goal was cleared for that period', () => {
    expect(goalForDay(history, '2026-10-05', 'grams')).toBeNull();
  });

  it('returns null when no record applies yet', () => {
    expect(goalForDay(history, '2026-09-30', 'grams')).toBeNull();
    expect(goalForDay([], '2026-10-08', 'grams')).toBeNull();
  });

  it('ignores a future-dated record for earlier days', () => {
    expect(goalForDay([{ effectiveFrom: '2026-12-01', grams: 200 }], '2026-10-08', 'grams')).toBeNull();
  });
});

describe('goalForDay with the kcal field (feature 008)', () => {
  const calories = [
    { effectiveFrom: '2026-11-18', kcal: 2200 },
    { effectiveFrom: '2026-11-20', kcal: 2000 },
    { effectiveFrom: '2026-11-22', kcal: null },
  ];

  it('reads kcal, not grams', () => {
    expect(goalForDay(calories, '2026-11-19', 'kcal')).toBe(2200);
    expect(goalForDay(calories, '2026-11-20', 'kcal')).toBe(2000);
    expect(goalForDay(calories, '2026-11-21', 'kcal')).toBe(2000);
  });

  it('returns null after a clear and before the first record', () => {
    expect(goalForDay(calories, '2026-11-22', 'kcal')).toBeNull();
    expect(goalForDay(calories, '2026-11-17', 'kcal')).toBeNull();
  });

  it('treats a record without the requested field as no goal', () => {
    expect(goalForDay([{ effectiveFrom: '2026-11-01', grams: 150 }], '2026-11-20', 'kcal')).toBeNull();
  });
});
