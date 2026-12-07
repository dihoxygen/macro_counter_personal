import { describe, expect, it } from 'vitest';
import {
  calorieProgress,
  calorieSegments,
  goalProgress,
  goalSegments,
} from '../../../../src/domain/nutrition/goalProgress';
import { sumMacros } from '../../../../src/domain/nutrition/totals';

// Feature 008 (research R7): one unit-free progress calculation, shared by the protein and calorie goals.
describe('goalProgress', () => {
  it('returns null when there is no goal', () => {
    expect(goalProgress(500, null)).toBeNull();
  });

  it('500 of 2000 → 1500 remaining, not met', () => {
    expect(goalProgress(500, 2000)).toEqual({ logged: 500, goal: 2000, remaining: 1500, exceeded: 0, met: false });
  });

  it('exactly met → met with nothing remaining or exceeded', () => {
    expect(goalProgress(2000, 2000)).toEqual({ logged: 2000, goal: 2000, remaining: 0, exceeded: 0, met: true });
  });

  it('2200 of 2000 → exceeded by 200', () => {
    expect(goalProgress(2200, 2000)).toEqual({ logged: 2200, goal: 2000, remaining: 0, exceeded: 200, met: true });
  });

  it('far over: 6000 of 2000 → exceeded by 4000', () => {
    expect(goalProgress(6000, 2000)).toMatchObject({ remaining: 0, exceeded: 4000, met: true });
  });

  it('a goal of 1 is met by any food', () => {
    expect(goalProgress(0.5, 1)).toMatchObject({ met: false, remaining: 0.5 });
    expect(goalProgress(1, 1)).toMatchObject({ met: true });
  });

  it('keeps full precision', () => {
    expect(goalProgress(1234.56, 2150.5)!.remaining).toBeCloseTo(915.94, 10);
  });

  it.each([
    [0, 2000],
    [500, 2000],
    [1999.9, 2000],
    [2000, 2000],
    [2600.25, 2000],
  ])('remaining − exceeded = goal − logged for %s of %s', (logged, goal) => {
    const p = goalProgress(logged, goal)!;
    expect(p.remaining - p.exceeded).toBeCloseTo(goal - logged, 10);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('throws RangeError for logged %s', (bad) => {
    expect(() => goalProgress(bad, 2000)).toThrow(RangeError);
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])('throws RangeError for goal %s', (bad) => {
    expect(() => goalProgress(100, bad)).toThrow(RangeError);
  });
});

describe('goalSegments', () => {
  it('returns 0 / 0 when there is no goal', () => {
    expect(goalSegments(500, 300, null)).toEqual({ loggedPct: 0, pendingPct: 0 });
  });

  it('500 of 2000 → 25 % logged', () => {
    expect(goalSegments(500, 0, 2000)).toEqual({ loggedPct: 25, pendingPct: 0 });
  });

  it('500 logged + 300 pending of 2000 → 25 % + 15 %', () => {
    expect(goalSegments(500, 300, 2000)).toEqual({ loggedPct: 25, pendingPct: 15 });
  });

  it('caps pending so the two never pass 100 %', () => {
    expect(goalSegments(1800, 900, 2000)).toEqual({ loggedPct: 90, pendingPct: 10 });
  });

  it('over the goal → logged 100 %, no room for pending', () => {
    expect(goalSegments(2200, 300, 2000)).toEqual({ loggedPct: 100, pendingPct: 0 });
  });

  it.each([
    [0, 0, 2000],
    [700, 2500, 2000],
    [5000, 10, 2000],
    [0.1, 0.2, 1],
  ])('stays within 0–100 for %s + %s of %s', (logged, pending, goal) => {
    const { loggedPct, pendingPct } = goalSegments(logged, pending, goal);
    expect(loggedPct).toBeGreaterThanOrEqual(0);
    expect(pendingPct).toBeGreaterThanOrEqual(0);
    expect(loggedPct + pendingPct).toBeLessThanOrEqual(100);
  });

  it.each([-1, Number.NaN])('throws RangeError for logged or pending %s', (bad) => {
    expect(() => goalSegments(bad, 0, 2000)).toThrow(RangeError);
    expect(() => goalSegments(0, bad, 2000)).toThrow(RangeError);
  });

  it.each([0, -1, Number.POSITIVE_INFINITY])('throws RangeError for goal %s', (bad) => {
    expect(() => goalSegments(100, 0, bad)).toThrow(RangeError);
  });
});

describe('calorieProgress / calorieSegments (kcal)', () => {
  it('names its fields in kcal', () => {
    expect(calorieProgress(500, 2000)).toEqual({
      loggedKcal: 500,
      goalKcal: 2000,
      remainingKcal: 1500,
      exceededKcal: 0,
      met: false,
    });
  });

  it('returns null without a goal', () => {
    expect(calorieProgress(500, null)).toBeNull();
  });

  it('matches a hand-verified meal: oats 389 + milk 122 + banana 105 = 616 of 2000 → 1384 left, 30.8 %', () => {
    const logged = sumMacros([
      { kcal: 389, proteinG: 16.9, carbsG: 66.3, fatG: 6.9 },
      { kcal: 122, proteinG: 8.1, carbsG: 11.7, fatG: 4.8 },
      { kcal: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4 },
    ]).kcal;
    expect(calorieProgress(logged, 2000)).toMatchObject({ loggedKcal: 616, remainingKcal: 1384 });
    expect(calorieSegments(logged, 0, 2000).loggedPct).toBeCloseTo(30.8, 10);
  });

  it('segments include pending kcal', () => {
    expect(calorieSegments(500, 300, 2000)).toEqual({ loggedPct: 25, pendingPct: 15 });
  });
});
