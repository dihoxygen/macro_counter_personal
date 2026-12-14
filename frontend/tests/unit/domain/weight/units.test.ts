import { describe, expect, it } from 'vitest';
import {
  formatWeight,
  formatWeightAmount,
  formatWeightChange,
  fromKg,
  isWithinBounds,
  LB_IN_KG,
  parseWeightInput,
  toKg,
  WEIGHT_BOUNDS,
  weightRangeMessage,
  type WeightUnit,
} from '../../../../src/domain/weight/units';

// Feature 011 research R2 and R5: weights are kept as typed, with their unit, and rounded only for display.

describe('toKg and fromKg', () => {
  it('use the exact international pound', () => {
    expect(LB_IN_KG).toBe(0.45359237);
    expect(toKg({ amount: 1, unit: 'lb' })).toBe(0.45359237);
    expect(toKg({ amount: 80.4, unit: 'kg' })).toBe(80.4);
    expect(fromKg(0.45359237, 'lb')).toBe(1);
    expect(fromKg(80.4, 'kg')).toBe(80.4);
  });

  it('match hand-checked reference values', () => {
    expect(toKg({ amount: 177.3, unit: 'lb' })).toBeCloseTo(80.4219272, 7);
    expect(fromKg(100, 'lb')).toBeCloseTo(220.4622622, 7);
  });

  it('refuse amounts that are not finite numbers', () => {
    for (const amount of [Number.NaN, Infinity, -Infinity]) {
      expect(() => toKg({ amount, unit: 'kg' })).toThrow();
      expect(() => fromKg(amount, 'lb')).toThrow();
    }
  });

  it('refuse units it does not know', () => {
    expect(() => toKg({ amount: 12, unit: 'st' as WeightUnit })).toThrow();
    expect(() => fromKg(12, 'st' as WeightUnit)).toThrow();
  });
});

describe('a weight typed with one decimal shows the same after a round trip through kg', () => {
  const tenths = (from: number, to: number) =>
    Array.from(
      { length: Math.round((to - from) * 10) + 1 },
      (_, i) => Math.round(from * 10 + i) / 10,
    );

  it.each([
    ['lb', 20, 700],
    ['kg', 9.1, 317.5],
  ] as const)('%s', (unit, from, to) => {
    for (const amount of tenths(from, to)) {
      expect(formatWeightAmount(toKg({ amount, unit }), unit)).toBe(amount.toFixed(1));
    }
  });
});

describe('isWithinBounds', () => {
  it('keeps the same range in both units, inclusive at both ends', () => {
    expect(WEIGHT_BOUNDS.lb).toEqual({ min: 20, max: 700 });
    expect(WEIGHT_BOUNDS.kg.min).toBeCloseTo(20 * LB_IN_KG, 12);
    expect(WEIGHT_BOUNDS.kg.max).toBeCloseTo(700 * LB_IN_KG, 12);
    for (const weight of [
      { amount: 20, unit: 'lb' },
      { amount: 700, unit: 'lb' },
      { amount: 9.0718474, unit: 'kg' },
      { amount: 317.514659, unit: 'kg' },
      { amount: 177.3, unit: 'lb' },
    ] as const) {
      expect(isWithinBounds(weight)).toBe(true);
    }
  });

  it('rejects weights outside the range, and values that are not numbers', () => {
    for (const weight of [
      { amount: 19.9, unit: 'lb' },
      { amount: 700.1, unit: 'lb' },
      { amount: 9, unit: 'kg' },
      { amount: 317.6, unit: 'kg' },
      { amount: 0, unit: 'lb' },
      { amount: -5, unit: 'kg' },
      { amount: Number.NaN, unit: 'lb' },
      { amount: Infinity, unit: 'kg' },
    ] as const) {
      expect(isWithinBounds(weight)).toBe(false);
    }
    expect(isWithinBounds({ amount: 70, unit: 'st' as WeightUnit })).toBe(false);
  });
});

describe('parseWeightInput', () => {
  it('reads a number with up to one decimal, with a point or a comma', () => {
    expect(parseWeightInput('177.3', 'lb')).toEqual({ amount: 177.3, unit: 'lb' });
    expect(parseWeightInput('177,3', 'lb')).toEqual({ amount: 177.3, unit: 'lb' });
    expect(parseWeightInput(' 177 ', 'lb')).toEqual({ amount: 177, unit: 'lb' });
    expect(parseWeightInput('80.4', 'kg')).toEqual({ amount: 80.4, unit: 'kg' });
  });

  it('gives null for anything else', () => {
    for (const text of [
      '',
      '   ',
      'abc',
      '177.35',
      '177.',
      '.5',
      '-5',
      '0',
      '1e2',
      'Infinity',
      '17 7',
      '19.9',
      '700.1',
    ]) {
      expect(parseWeightInput(text, 'lb')).toBeNull();
    }
    expect(parseWeightInput('9.0', 'kg')).toBeNull();
    expect(parseWeightInput('9.1', 'kg')).toEqual({ amount: 9.1, unit: 'kg' });
    expect(parseWeightInput('317.5', 'kg')).toEqual({ amount: 317.5, unit: 'kg' });
    expect(parseWeightInput('317.6', 'kg')).toBeNull();
  });

  it('has a message that names the range in the unit being typed', () => {
    expect(weightRangeMessage('lb')).toBe('Enter a weight between 20 and 700 lb');
    expect(weightRangeMessage('kg')).toBe('Enter a weight between 9.1 and 317.5 kg');
  });
});

describe('formatting', () => {
  it('rounds to one decimal only for display', () => {
    expect(formatWeight(toKg({ amount: 177.3, unit: 'lb' }), 'lb')).toBe('177.3 lb');
    expect(formatWeight(toKg({ amount: 177.3, unit: 'lb' }), 'kg')).toBe('80.4 kg');
    expect(formatWeight(80, 'kg')).toBe('80.0 kg');
    expect(formatWeightAmount(80.46, 'kg')).toBe('80.5');
  });

  it('always signs a change, with a true minus, and never shows minus zero', () => {
    expect(formatWeightChange(toKg({ amount: -4, unit: 'lb' }), 'lb')).toBe('−4.0 lb');
    expect(formatWeightChange(toKg({ amount: 0.6, unit: 'lb' }), 'lb')).toBe('+0.6 lb');
    expect(formatWeightChange(-0.04, 'kg')).toBe('0.0 kg');
    expect(formatWeightChange(0, 'kg')).toBe('0.0 kg');
  });

  it('refuses values that are not finite numbers', () => {
    expect(() => formatWeight(Number.NaN, 'kg')).toThrow();
    expect(() => formatWeightChange(Infinity, 'lb')).toThrow();
  });
});
