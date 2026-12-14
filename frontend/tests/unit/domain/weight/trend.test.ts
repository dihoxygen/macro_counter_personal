import { describe, expect, it } from 'vitest';
import { sevenDayAverageKg, weighInDeltas, weightTrend } from '../../../../src/domain/weight/trend';
import { LB_IN_KG } from '../../../../src/domain/weight/units';
import { REFERENCE, REFERENCE_SET, REFERENCE_TODAY, weighInOn } from './fixtures';

// Feature 011 T032: the weight trend is pure and in kg at full precision (research R6).

const lb = (kg: number) => kg / LB_IN_KG;

describe('sevenDayAverageKg', () => {
  it('is the mean of the weigh-ins in the 7 days ending on the day', () => {
    for (const [day, expected] of Object.entries(REFERENCE.avg7Lb)) {
      expect(lb(sevenDayAverageKg(REFERENCE_SET, day)!)).toBeCloseTo(expected, 3);
    }
  });

  it('is null with no weigh-in in those days, and never counts a missing day as 0', () => {
    const set = [weighInOn('2026-12-01', 180), weighInOn('2026-12-07', 178)];

    expect(sevenDayAverageKg(set, '2026-11-30')).toBeNull();
    expect(sevenDayAverageKg(set, '2026-12-14')).toBeNull();
    expect(lb(sevenDayAverageKg(set, '2026-12-07')!)).toBeCloseTo(179, 9);
    expect(lb(sevenDayAverageKg(set, '2026-12-08')!)).toBeCloseTo(178, 9);
  });

  it('is the weigh-in itself when there is one', () => {
    expect(sevenDayAverageKg([weighInOn('2026-12-01', 80, 'kg')], '2026-12-03')).toBe(80);
  });

  it('includes both ends of the 7 days', () => {
    const set = [
      weighInOn('2026-12-01', 80, 'kg'),
      weighInOn('2026-12-07', 82, 'kg'),
      weighInOn('2026-12-08', 90, 'kg'),
    ];

    expect(sevenDayAverageKg(set, '2026-12-07')).toBe(81);
  });
});

describe('weighInDeltas', () => {
  it('gives each weigh-in its change from the one before by day, and none for the oldest', () => {
    const a = weighInOn('2026-12-10', 178.1);
    const b = weighInOn('2026-12-12', 177.3);
    const c = weighInOn('2026-12-14', 177.7);

    const deltas = weighInDeltas([c, a, b]);

    expect(deltas.map((d) => d.item)).toEqual([a, b, c]);
    expect(deltas[0]!.deltaKg).toBeNull();
    expect(lb(deltas[1]!.deltaKg!)).toBeCloseTo(-0.8, 9);
    expect(lb(deltas[2]!.deltaKg!)).toBeCloseTo(0.4, 9);
  });

  it('compares weights typed in different units in kg', () => {
    const deltas = weighInDeltas([
      weighInOn('2026-12-10', 80, 'kg'),
      weighInOn('2026-12-11', 80 / LB_IN_KG, 'lb'),
    ]);

    expect(deltas[1]!.deltaKg!).toBeCloseTo(0, 9);
  });

  it('is empty with no weigh-ins', () => {
    expect(weighInDeltas([])).toEqual([]);
  });
});

describe('weightTrend', () => {
  it('matches the reference set at 30 and 90 days', () => {
    for (const range of [30, 90]) {
      const trend = weightTrend(REFERENCE_SET, REFERENCE_TODAY, range);

      expect(trend.latest?.dayKey).toBe('2026-12-14');
      expect(trend.dots).toHaveLength(13);
      expect(trend.changeKg!).toBeCloseTo(REFERENCE.change30Kg, 5);
      expect(lb(trend.changeKg!)).toBeCloseTo(REFERENCE.change30Lb, 3);
      expect(lb(trend.averageKg!)).toBeCloseTo(177.7, 3);
    }
  });

  it('matches the reference set at 7 days, with only those days', () => {
    const trend = weightTrend(REFERENCE_SET, REFERENCE_TODAY, 7);

    expect(trend.dots.map((d) => d.dayKey)).toEqual(['2026-12-08', '2026-12-12', '2026-12-14']);
    expect(trend.changeKg!).toBeCloseTo(REFERENCE.change7Kg, 5);
    expect(lb(trend.changeKg!)).toBeCloseTo(REFERENCE.change7Lb, 3);
  });

  it('includes the first and last day of the range', () => {
    const set = [
      weighInOn('2026-12-07', 180),
      weighInOn('2026-12-06', 181),
      weighInOn('2026-12-14', 179),
    ];

    expect(weightTrend(set, '2026-12-14', 8).dots.map((d) => d.dayKey)).toEqual([
      '2026-12-07',
      '2026-12-14',
    ]);
  });

  it('takes the latest weigh-in even from before the range', () => {
    const trend = weightTrend([weighInOn('2026-10-01', 180)], '2026-12-14', 7);

    expect(trend.latest?.dayKey).toBe('2026-10-01');
    expect(trend.dots).toEqual([]);
    expect(trend.changeKg).toBeNull();
    expect(trend.summary).toBeNull();
  });

  it('has no average or line with fewer than 3 weigh-ins', () => {
    const trend = weightTrend(
      [weighInOn('2026-12-10', 180), weighInOn('2026-12-14', 179)],
      '2026-12-14',
      30,
    );

    expect(trend.averageKg).toBeNull();
    expect(trend.lineSegments).toEqual([]);
    expect(trend.changeKg).not.toBeNull();
  });

  it('has no change with fewer than 2 weigh-ins in range', () => {
    const set = [
      weighInOn('2026-10-01', 182),
      weighInOn('2026-10-02', 181),
      weighInOn('2026-12-14', 179),
    ];

    expect(weightTrend(set, '2026-12-14', 7).changeKg).toBeNull();
  });

  it('draws one line point a weigh-in, and breaks the line across a gap of more than 7 days', () => {
    const set = [
      '2026-11-01',
      '2026-11-03',
      '2026-11-05',
      '2026-11-13',
      '2026-11-20',
      '2026-11-28',
    ].map((d) => weighInOn(d, 180));

    const segments = weightTrend(set, '2026-11-30', 30).lineSegments;

    expect(segments.map((s) => s.map((p) => p.dayKey))).toEqual([
      ['2026-11-01', '2026-11-03', '2026-11-05'],
      ['2026-11-13', '2026-11-20'],
      ['2026-11-28'],
    ]);
    expect(segments[0]![1]!.kg).toBeCloseTo(180 * LB_IN_KG, 9);
  });

  it('gives the same results for weights typed in kg and lb', () => {
    const mixed = REFERENCE_SET.map((w, i) =>
      i % 2 ? w : { ...w, weight: { amount: w.weight.amount * LB_IN_KG, unit: 'kg' as const } },
    );
    const a = weightTrend(REFERENCE_SET, REFERENCE_TODAY, 30);
    const b = weightTrend(mixed, REFERENCE_TODAY, 30);

    expect(b.changeKg!).toBeCloseTo(a.changeKg!, 9);
    expect(b.averageKg!).toBeCloseTo(a.averageKg!, 9);
    b.dots.forEach((dot, i) => expect(dot.kg).toBeCloseTo(a.dots[i]!.kg, 9));
  });

  it('summarises the range, the first and last weight, and the change', () => {
    const summary = weightTrend(REFERENCE_SET, REFERENCE_TODAY, 30).summary!;

    expect(summary.rangeDays).toBe(30);
    expect(lb(summary.firstKg)).toBeCloseTo(181.7, 9);
    expect(lb(summary.lastKg)).toBeCloseTo(177.3, 9);
    expect(summary.changeKg!).toBeCloseTo(REFERENCE.change30Kg, 5);
  });

  it('takes the weigh-ins in any order', () => {
    const shuffled = [...REFERENCE_SET].reverse();

    expect(weightTrend(shuffled, REFERENCE_TODAY, 30)).toEqual(
      weightTrend(REFERENCE_SET, REFERENCE_TODAY, 30),
    );
  });

  it('is empty with no weigh-ins', () => {
    expect(weightTrend([], REFERENCE_TODAY, 30)).toEqual({
      latest: null,
      averageKg: null,
      changeKg: null,
      dots: [],
      lineSegments: [],
      summary: null,
    });
  });

  it.each([
    ['a malformed day key', [weighInOn('2026-12-1', 180)], REFERENCE_TODAY],
    ['an impossible day', [weighInOn('2026-02-30', 180)], REFERENCE_TODAY],
    ['a non-finite weight', [weighInOn('2026-12-01', Number.NaN)], REFERENCE_TODAY],
    ['a malformed today', [], '14/12/2026'],
  ])('throws on %s', (_name, set, today) => {
    expect(() => weightTrend(set, today, 30)).toThrow();
  });

  it('throws on a range that is not a whole number of days', () => {
    expect(() => weightTrend(REFERENCE_SET, REFERENCE_TODAY, 0)).toThrow();
    expect(() => weightTrend(REFERENCE_SET, REFERENCE_TODAY, 1.5)).toThrow();
  });

  it('throws on a malformed day for the average', () => {
    expect(() => sevenDayAverageKg(REFERENCE_SET, 'today')).toThrow();
  });
});
