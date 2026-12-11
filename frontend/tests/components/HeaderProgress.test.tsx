import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LogView } from '../../src/features/log/LogView';
import { HeaderProgress, ProteinBar } from '../../src/features/shell/HeaderProgress';
import type { NewEntry } from '../../src/data/repositories';
import { createTestServices, renderWithServices } from './testServices';

// 010: protein against the goal, drawn like the calorie bar above every screen (formerly ProteinProgress on Today).

const now = new Date(2026, 9, 8, 12, 0);

const protein = (dayKey: string, proteinG: number): NewEntry => ({
  dayKey,
  loggedAt: `${dayKey}T12:00:00.000Z`,
  name: `Protein ${proteinG}`,
  items: [
    {
      name: `Protein ${proteinG}`,
      quantity: { amount: 100, unit: 'g' },
      macros: { kcal: proteinG * 4, proteinG, carbsG: 0, fatG: 0 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
});

const bar = () => screen.getByRole('progressbar', { name: 'Protein toward goal' });

describe('ProteinBar', () => {
  // Feature 004: the protein an open estimate card would add (FR-004).
  it('shows pending protein without counting it as logged', async () => {
    await renderWithServices(<ProteinBar loggedG={90} goalG={150} pendingG={20} />);
    expect(screen.getByText('+20 g pending')).toBeInTheDocument();
    expect(screen.getByText('90 / 150 g')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuenow', '90');
  });

  it('shows logged of goal and the amount left', async () => {
    await renderWithServices(<ProteinBar loggedG={90} goalG={150} />);
    expect(screen.getByText('90 / 150 g')).toBeInTheDocument();
    expect(screen.getByText('60 g left')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuemax', '150');
    expect(bar()).toHaveAttribute('aria-valuetext', '90 of 150 g, 60 g left');
  });

  it('when exceeded or exactly met, shows Goal met and a full bar', async () => {
    await renderWithServices(<ProteinBar loggedG={170} goalG={150} />);
    expect(screen.getByText('Goal met')).toBeInTheDocument();
    expect(bar()).toHaveAttribute('aria-valuenow', '150');
    expect(screen.getByRole('region', { name: 'Protein goal' })).toHaveClass('met');
  });
});

describe('HeaderProgress', () => {
  it("shows today's protein against the current goal", async () => {
    const services = await createTestServices({ now: () => now });
    await services.goals.setGoal('2026-10-01', 150);
    await services.entries.create(protein('2026-10-08', 90));
    await renderWithServices(<HeaderProgress pendingKcal={0} pendingG={0} onSetGoal={vi.fn()} />, services);

    const region = await screen.findByRole('region', { name: 'Protein goal' });
    expect(await within(region).findByText('90 / 150 g')).toBeInTheDocument();
    expect(within(region).getByText('60 g left')).toBeInTheDocument();
  });

  it('without a goal shows the protein logged and offers to set one', async () => {
    const user = userEvent.setup();
    const onSetGoal = vi.fn();
    const services = await createTestServices({ now: () => now });
    await services.entries.create(protein('2026-10-08', 42));
    await renderWithServices(<HeaderProgress pendingKcal={0} pendingG={0} onSetGoal={onSetGoal} />, services);

    const region = await screen.findByRole('region', { name: 'Protein' });
    expect(await within(region).findByText('42 g')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Set a protein goal' }));
    expect(onSetGoal).toHaveBeenCalled();
  });
});

describe('an earlier day on the Log', () => {
  it('uses the protein goal in effect on that day (FR-020)', async () => {
    const user = userEvent.setup();
    const services = await createTestServices({ now: () => now });
    await services.goals.setGoal('2026-10-01', 120);
    await services.goals.setGoal('2026-10-08', 150);
    await services.entries.create(protein('2026-10-07', 100));
    await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
    await user.click(screen.getByRole('button', { name: 'Previous day' }));

    const totals = await screen.findByRole('region', { name: 'Day totals' });
    await vi.waitFor(() => expect(within(totals).getByRole('group', { name: 'Protein' })).toHaveTextContent('100 / 120 g'));
  });
});
