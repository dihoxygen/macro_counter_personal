import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { weightTrend } from '../../src/domain/weight/trend';
import { WeightChart } from '../../src/features/weight/WeightChart';
import { REFERENCE_SET, REFERENCE_TODAY, weighInOn } from '../unit/domain/weight/fixtures';

// Feature 011 T033: dots for weigh-ins, an accent line for the 7-day average, and a text alternative.

const chart = (
  set = REFERENCE_SET,
  range = 30,
  unit: 'kg' | 'lb' = 'lb',
  today = REFERENCE_TODAY,
) =>
  render(
    <WeightChart
      trend={weightTrend(set, today, range)}
      today={today}
      rangeDays={range}
      unit={unit}
    />,
  );

describe('WeightChart', () => {
  it('draws one dot a weigh-in in range', () => {
    const { container } = chart();

    expect(container.querySelectorAll('svg[role="img"] circle.weigh-in-dot')).toHaveLength(13);
    expect(container.querySelectorAll('circle.weigh-in-latest')).toHaveLength(1);
  });

  it('draws one line a segment, and no line with fewer than 3 weigh-ins', () => {
    const gapped = ['2026-11-20', '2026-11-22', '2026-12-05', '2026-12-07'].map((d) =>
      weighInOn(d, 180),
    );

    expect(
      chart(gapped).container.querySelectorAll('svg[role="img"] polyline.weight-average'),
    ).toHaveLength(2);
    expect(
      chart(REFERENCE_SET.slice(-2)).container.querySelectorAll(
        'svg[role="img"] polyline.weight-average',
      ),
    ).toHaveLength(0);
  });

  it('describes the range, the first and last weight and the average change', () => {
    chart();

    expect(
      screen.getByRole('img', {
        name: 'Weight over 30 days: from 181.7 lb to 177.3 lb, 7-day average down 4.0 lb',
      }),
    ).toBeInTheDocument();
  });

  it('describes it in kilograms, and says when there is too little for a change', () => {
    chart([weighInOn('2026-12-14', 80, 'kg')], 7, 'kg');

    expect(
      screen.getByRole('img', { name: 'Weight over 7 days: from 80.0 kg to 80.0 kg' }),
    ).toBeInTheDocument();
  });

  it('labels 2 or 3 gridlines in the display unit', () => {
    for (const unit of ['lb', 'kg'] as const) {
      const { container, unmount } = chart(REFERENCE_SET, 30, unit);
      const labels = [...container.querySelectorAll('text.weight-grid-label')].map(
        (t) => t.textContent ?? '',
      );

      expect(labels.length).toBeGreaterThanOrEqual(2);
      expect(labels.length).toBeLessThanOrEqual(3);
      for (const label of labels) expect(label).toMatch(/^\d+(\.\d)?$/);
      unmount();
    }
  });

  it('keeps gridlines apart when every weigh-in is the same', () => {
    const flat = ['2026-12-10', '2026-12-12', '2026-12-14'].map((d) => weighInOn(d, 180));
    const labels = [...chart(flat).container.querySelectorAll('text.weight-grid-label')].map(
      (t) => t.textContent,
    );

    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.length).toBeGreaterThanOrEqual(2);
  });

  it('names the dot and the line in a legend', () => {
    chart();

    expect(screen.getByText('Weigh-in')).toBeInTheDocument();
    expect(screen.getByText('7-day average')).toBeInTheDocument();
  });
});
