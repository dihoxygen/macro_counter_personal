import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LogView } from '../../src/features/log/LogView';
import type { NewEntry } from '../../src/data/repositories';
import { createTestServices, renderWithServices } from './testServices';

const now = new Date(2026, 9, 8, 12, 0, 0);

const entry = (dayKey: string, name: string, proteinG: number): NewEntry => ({
  dayKey,
  loggedAt: `${dayKey}T12:00:00.000Z`,
  name,
  items: [
    {
      name: name,
      quantity: { amount: 100, unit: 'g' },
      macros: { kcal: proteinG * 4, proteinG, carbsG: 0, fatG: 0 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
});

async function setup() {
  const user = userEvent.setup();
  const services = await createTestServices({ now: () => now });
  await services.entries.create(entry('2026-10-06', 'Tuesday tuna', 30));
  await services.entries.create(entry('2026-10-07', 'Wednesday steak', 40));
  await services.entries.create(entry('2026-10-08', 'Thursday tofu', 20));
  await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
  // 010: the Log opens on today; earlier days are a step back (formerly the Previous days screen).
  await screen.findByText('Thursday tofu');
  await user.click(screen.getByRole('button', { name: /previous day/i }));
  const protein = () =>
    within(screen.getByRole('region', { name: 'Day totals' })).getByRole('group', { name: 'Protein' });
  return { user, services, protein };
}

describe('Log tab: earlier days', () => {
  it("one step back shows the previous day's entries and totals", async () => {
    const { protein } = await setup();
    expect(await screen.findByText('Wednesday steak')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /wed.*oct.*7/i })).toBeInTheDocument();
    await vi.waitFor(() => expect(protein()).toHaveTextContent('40 g'));
    expect(screen.queryByText('Thursday tofu')).not.toBeInTheDocument();
  });

  it('navigates to previous and next days; next is disabled on today', async () => {
    const { user, protein } = await setup();
    await screen.findByText('Wednesday steak');

    await user.click(screen.getByRole('button', { name: /previous day/i }));
    expect(await screen.findByText('Tuesday tuna')).toBeInTheDocument();
    await vi.waitFor(() => expect(protein()).toHaveTextContent('30 g'));

    await user.click(screen.getByRole('button', { name: /next day/i }));
    await user.click(screen.getByRole('button', { name: /next day/i }));
    expect(await screen.findByText('Thursday tofu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next day/i })).toBeDisabled();
  });

  it("editing or deleting there changes only that day's totals", async () => {
    const { user, services, protein } = await setup();
    await user.click(await screen.findByRole('button', { name: /wednesday steak/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete/i }));

    await vi.waitFor(() => expect(protein()).toHaveTextContent('0 g'));
    expect(await services.entries.listByDay('2026-10-07')).toEqual([]);
    expect(await services.entries.listByDay('2026-10-08')).toHaveLength(1);
    expect(await services.entries.listByDay('2026-10-06')).toHaveLength(1);
  });

  it('shows an empty state for a day with nothing logged', async () => {
    const { user } = await setup();
    await screen.findByText('Wednesday steak');
    await user.click(screen.getByRole('button', { name: /previous day/i }));
    await user.click(screen.getByRole('button', { name: /previous day/i }));
    expect(await screen.findByText(/nothing logged/i)).toBeInTheDocument();
  });
});

// Feature 008: each past day's calories against the calorie goal that applied that day (spec edge case "Past days").
describe('Log tab: calories of an earlier day against its goal', () => {
  const calories = () =>
    within(screen.getByRole('region', { name: 'Day totals' })).getByRole('group', {
      name: 'Calories',
    });
  const showYesterday = async () => {
    await userEvent.setup().click(screen.getByRole('button', { name: /previous day/i }));
  };

  it("shows the day's own calorie goal, not today's", async () => {
    const services = await createTestServices({ now: () => now });
    await services.entries.create(entry('2026-10-07', 'Wednesday steak', 40));
    await services.calorieGoals.setGoal('2026-10-01', 2000);
    await services.calorieGoals.setGoal('2026-10-08', 1800);
    await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
    await showYesterday();

    expect(await screen.findByText('Wednesday steak')).toBeInTheDocument();
    await vi.waitFor(() => expect(calories()).toHaveTextContent('160 / 2,000 kcal'));
  });

  it('shows a plain total on a day with no calorie goal', async () => {
    const services = await createTestServices({ now: () => now });
    await services.entries.create(entry('2026-10-07', 'Wednesday steak', 40));
    await services.calorieGoals.setGoal('2026-10-08', 1800);
    await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
    await showYesterday();

    expect(await screen.findByText('Wednesday steak')).toBeInTheDocument();
    await vi.waitFor(() => expect(calories()).toHaveTextContent('160 kcal'));
    expect(calories()).not.toHaveTextContent('/');
  });
});
