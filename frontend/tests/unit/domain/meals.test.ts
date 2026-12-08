import { describe, expect, it } from 'vitest';
import { categoryForTime, nextMealBoundary } from '../../../src/domain/meals';

const at = (hour: number, minute = 0) => new Date(2026, 10, 4, hour, minute);

describe('categoryForTime', () => {
  it.each([
    [4, 0, 'breakfast'],
    [8, 30, 'breakfast'],
    [10, 59, 'breakfast'],
    [11, 0, 'lunch'],
    [14, 59, 'lunch'],
    // Feature 009 FR-024: lunch runs to 4 pm, so a 3:30 pm lunch is Lunch, and dinner starts at 4 pm.
    [15, 30, 'lunch'],
    [15, 59, 'lunch'],
    [16, 0, 'dinner'],
    [17, 0, 'dinner'],
    [21, 59, 'dinner'],
    [22, 0, 'snacks'],
    [0, 0, 'snacks'],
    [3, 59, 'snacks'],
  ] as const)('at %i:%i is %s', (hour, minute, category) => {
    expect(categoryForTime(at(hour, minute))).toBe(category);
  });
});

// Feature 009 T076: the composer's default moves to the next meal at each window's start.
describe('nextMealBoundary', () => {
  it.each([
    [
      [3, 59],
      [2026, 10, 4, 4, 0],
    ],
    [
      [4, 0],
      [2026, 10, 4, 11, 0],
    ],
    [
      [10, 59],
      [2026, 10, 4, 11, 0],
    ],
    [
      [15, 59],
      [2026, 10, 4, 16, 0],
    ],
    [
      [16, 0],
      [2026, 10, 4, 22, 0],
    ],
    [
      [21, 59],
      [2026, 10, 4, 22, 0],
    ],
    [
      [22, 0],
      [2026, 10, 5, 4, 0],
    ],
    [
      [23, 0],
      [2026, 10, 5, 4, 0],
    ],
    [
      [0, 0],
      [2026, 10, 4, 4, 0],
    ],
  ] as const)('after %j comes %j', ([hour, minute], [y, mo, d, h, mi]) => {
    expect(nextMealBoundary(at(hour, minute))).toEqual(new Date(y, mo, d, h, mi));
  });

  it('starts a different meal, and nothing changes before it', () => {
    for (let minute = 0; minute < 24 * 60; minute += 7) {
      const now = at(0, minute);
      const boundary = nextMealBoundary(now);
      expect(boundary.getTime()).toBeGreaterThan(now.getTime());
      expect(categoryForTime(new Date(boundary.getTime() - 1))).toBe(categoryForTime(now));
      expect(categoryForTime(boundary)).not.toBe(categoryForTime(now));
    }
  });
});
