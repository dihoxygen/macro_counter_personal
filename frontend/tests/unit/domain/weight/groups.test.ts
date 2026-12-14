import { describe, expect, it } from 'vitest';
import { groupByMonth } from '../../../../src/domain/weight/groups';

// Feature 011 T042: the Weigh-ins screen lists weigh-ins by calendar month, newest first.

const on = (dayKey: string) => ({ dayKey });

describe('groupByMonth', () => {
  it('groups by calendar month, newest month and newest day first', () => {
    const groups = groupByMonth([
      on('2026-11-30'),
      on('2026-12-14'),
      on('2026-10-02'),
      on('2026-12-01'),
      on('2026-11-01'),
    ]);

    expect(groups.map((g) => g.month)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(groups[0]!.items.map((i) => i.dayKey)).toEqual(['2026-12-14', '2026-12-01']);
    expect(groups[1]!.items.map((i) => i.dayKey)).toEqual(['2026-11-30', '2026-11-01']);
  });

  it('keeps years apart', () => {
    expect(groupByMonth([on('2025-12-31'), on('2026-01-01')]).map((g) => g.month)).toEqual([
      '2026-01',
      '2025-12',
    ]);
  });

  it('is empty with nothing to group', () => {
    expect(groupByMonth([])).toEqual([]);
  });

  it('throws on a malformed day key', () => {
    expect(() => groupByMonth([on('December')])).toThrow();
  });
});
