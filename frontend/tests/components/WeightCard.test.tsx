import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Services } from '../../src/app/services';
import { createChanges } from '../../src/data/changes';
import { WeightCard } from '../../src/features/weight/WeightCard';
import { REFERENCE_SET } from '../unit/domain/weight/fixtures';
import { createTestServices, renderWithServices } from './testServices';

// Feature 011 T018: the Weight card's log row, latest weight and empty state (contracts/ui-weight.md).

const now = new Date(2026, 11, 14, 8, 30);
const TODAY = '2026-12-14';

async function setup(): Promise<Services> {
  return createTestServices({ changes: createChanges(), now: () => now });
}

const card = () => screen.getByRole('region', { name: 'Weight' });
const field = () => screen.getByLabelText("Today's weight");
const save = () => screen.getByRole('button', { name: 'Save' });
const latest = () => within(card()).getByText('Latest').nextElementSibling;

describe('WeightCard', () => {
  it('starts with a tip and the log row, and nothing to show yet', async () => {
    await renderWithServices(<WeightCard range={30} />, await setup());

    await screen.findByLabelText("Today's weight");
    expect(screen.getByRole('heading', { name: 'Weight' })).toBeInTheDocument();
    expect(card()).toHaveTextContent(/weigh in a few times a week, at the same time of day/i);
    expect(card()).toHaveTextContent(/the average line appears after your third weigh-in/i);
    expect(field()).toHaveAttribute('inputmode', 'decimal');
    expect(
      within(screen.getByRole('group', { name: 'Unit' })).getByRole('button', { name: 'lb' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(save()).toBeDisabled();
    expect(within(card()).queryByText('Latest')).toBeNull();
    expect(within(card()).queryByRole('img')).toBeNull();
    expect(within(card()).queryByRole('button', { name: /weigh-ins/i })).toBeNull();
  });

  it('saves a weight and shows it as the latest', async () => {
    const user = userEvent.setup();
    const services = await setup();
    await renderWithServices(<WeightCard range={30} />, services);

    await user.type(await screen.findByLabelText("Today's weight"), '177.3');
    await user.click(save());

    expect(await within(card()).findByText('Latest')).toBeInTheDocument();
    expect(latest()).toHaveTextContent('177.3 lb');
    expect(await services.weighIns.forDay(TODAY)).toMatchObject({
      weight: { amount: 177.3, unit: 'lb' },
    });
    expect(card()).not.toHaveTextContent(/weigh in a few times a week/i);
  });

  it.each(['19', 'abc'])('explains the range for %s and stores nothing', async (text) => {
    const user = userEvent.setup();
    const services = await setup();
    await renderWithServices(<WeightCard range={30} />, services);

    await user.type(await screen.findByLabelText("Today's weight"), text);
    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a weight between 20 and 700 lb');
    expect(save()).toBeDisabled();
    await user.type(field(), '{Enter}');
    expect(await services.weighIns.listAll()).toEqual([]);
  });

  it("shows today's weight in the field, and Save replaces it", async () => {
    const user = userEvent.setup();
    const services = await setup();
    await services.weighIns.saveForDay(TODAY, { amount: 177.3, unit: 'lb' }, now.toISOString());
    await renderWithServices(<WeightCard range={30} />, services);

    expect(await screen.findByDisplayValue('177.3')).toBe(field());
    await user.clear(field());
    await user.type(field(), '176.9{Enter}');

    expect(await within(card()).findByText('176.9 lb')).toBeInTheDocument();
    expect(await services.weighIns.listAll()).toHaveLength(1);
  });

  it('switches the unit, remembers it, and shows every weight in it', async () => {
    const user = userEvent.setup();
    const services = await setup();
    await services.weighIns.saveForDay(TODAY, { amount: 177.3, unit: 'lb' }, now.toISOString());
    await renderWithServices(<WeightCard range={30} />, services);
    await within(card()).findByText('Latest');

    await user.click(screen.getByRole('button', { name: 'kg' }));

    expect(await within(card()).findByText('80.4 kg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'kg' })).toHaveAttribute('aria-pressed', 'true');
    expect(field()).toHaveValue('80.4');
    expect(await services.settings.getWeightUnit()).toBe('kg');
  });

  it('offers the Weigh-ins list once there is a weigh-in (US3)', async () => {
    const user = userEvent.setup();
    const services = await setup();
    const opened: string[] = [];
    await renderWithServices(
      <WeightCard range={30} onOpenWeighIns={() => opened.push('weighIns')} />,
      services,
    );
    await screen.findByLabelText("Today's weight");
    expect(within(card()).queryByRole('button', { name: /weigh-ins/i })).toBeNull();

    await user.type(field(), '177.3{Enter}');
    await user.click(await within(card()).findByRole('button', { name: /weigh-ins/i }));

    expect(opened).toEqual(['weighIns']);
  });

  it('says when the last earlier weigh-in was', async () => {
    const services = await setup();
    await services.weighIns.saveForDay(
      '2026-12-10',
      { amount: 178.1, unit: 'lb' },
      new Date(2026, 11, 10, 7).toISOString(),
    );
    await services.weighIns.saveForDay(
      '2026-12-12',
      { amount: 177.7, unit: 'lb' },
      new Date(2026, 11, 12, 7).toISOString(),
    );
    await renderWithServices(<WeightCard range={30} />, services);

    expect(
      await within(card()).findByText('Last weighed Sat 12 Dec, 177.7 lb.'),
    ).toBeInTheDocument();
  });

  it('refreshes when another device adds a weigh-in or changes the unit', async () => {
    const services = await setup();
    await renderWithServices(<WeightCard range={30} />, services);
    await screen.findByLabelText("Today's weight");

    await act(async () => {
      await services.weighIns.saveForDay(TODAY, { amount: 80, unit: 'kg' }, now.toISOString());
      await services.settings.setWeightUnit('kg');
      services.changes.emit(new Set(['weighIn', 'settings']), 'remote');
    });

    expect(await within(card()).findByText('80.0 kg')).toBeInTheDocument();
  });

  describe('the trend (US2)', () => {
    async function seeded(set = REFERENCE_SET) {
      const services = await setup();
      for (const w of set) await services.weighIns.saveForDay(w.dayKey, w.weight, w.weighedAt);
      return services;
    }
    const stat = (name: string) =>
      within(card()).getByText(name, { selector: 'dt' }).nextElementSibling;

    it.each([
      [30, '30-day change', '−4.0 lb'],
      [7, '7-day change', '−0.8 lb'],
      [90, '90-day change', '−4.0 lb'],
    ] as const)(
      'at %s days shows the 7-day average and the signed change',
      async (range, label, change) => {
        await renderWithServices(<WeightCard range={range} />, await seeded());

        expect(await within(card()).findByText(label)).toBeInTheDocument();
        expect(stat(label)).toHaveTextContent(change);
        expect(stat('7-day average')).toHaveTextContent('177.7 lb');
        expect(latest()).toHaveTextContent('177.3 lb');
        expect(
          within(card()).getByRole('img', { name: new RegExp(`^Weight over ${range} days`) }),
        ).toBeInTheDocument();
      },
    );

    it('signs a gain with a plus', async () => {
      const rising = REFERENCE_SET.slice(-3).map((w, i) => ({
        ...w,
        weight: { amount: 170 + i, unit: 'lb' as const },
      }));
      await renderWithServices(<WeightCard range={7} />, await seeded(rising));

      expect(await within(card()).findByText('7-day change')).toBeInTheDocument();
      expect(stat('7-day change')!.textContent).toMatch(/^\+/);
    });

    it('shows – with too few weigh-ins', async () => {
      await renderWithServices(<WeightCard range={30} />, await seeded(REFERENCE_SET.slice(-1)));

      expect(await within(card()).findByText('30-day change')).toBeInTheDocument();
      expect(stat('7-day average')).toHaveTextContent('–');
      expect(stat('30-day change')).toHaveTextContent('–');
    });

    it('says so when the range holds no weigh-ins', async () => {
      await renderWithServices(<WeightCard range={7} />, await seeded(REFERENCE_SET.slice(0, 2)));

      expect(await within(card()).findByText('No weigh-ins in these days.')).toBeInTheDocument();
      expect(within(card()).queryByRole('img')).toBeNull();
      expect(latest()).toHaveTextContent('181.2 lb');
    });
  });
});
