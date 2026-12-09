import { item, saveFoodFrom, withFood } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/App';
import { RecentFoods } from '../../src/features/recent/RecentFoods';
import { toDayKey } from '../../src/domain/days';
import type { NewEntry } from '../../src/data/repositories';
import type { MealItem } from '../../src/domain/types';
import { createTestServices, renderWithServices } from './testServices';

const today = () => toDayKey(new Date());

const food = (name: string, loggedAt: string, changes: Partial<MealItem> = {}): NewEntry =>
  withFood(
    {
      dayKey: '2026-10-01',
      loggedAt,
      name,
      items: [
        {
          name,
          quantity: { amount: 170, unit: 'g' },
          macros: { kcal: 100, proteinG: 17, carbsG: 6, fatG: 0.7 },
          source: 'ai',
          savedFoodId: null,
        },
      ],
      mealCategory: 'lunch',
    },
    changes,
  );

async function seeded() {
  const services = await createTestServices();
  await saveFoodFrom(
    services.savedFoods,
    food('Oatmeal', '2026-10-01T07:00:00.000Z', {
      quantity: { amount: 1, unit: 'serving' },
      macros: { kcal: 150, proteinG: 5, carbsG: 27, fatG: 3 },
    }),
  );
  await saveFoodFrom(services.savedFoods, food('Greek yogurt', '2026-10-07T08:00:00.000Z'));
  return services;
}

describe('RecentFoods', () => {
  it('is reachable from More and lists foods most recent first', async () => {
    const user = userEvent.setup();
    await renderWithServices(<App />, await seeded());

    // Feature 010: the full saved-food list lives under More › Recent foods.
    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Recent foods' }));

    const list = await screen.findByRole('list', { name: /recent foods/i });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('Greek yogurt'), expect.stringContaining('Oatmeal')]);
  });

  it('logs a saved food from More › Recent foods: pick → Log, then shows the log', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<App />, services);

    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Recent foods' }));
    await user.click(await screen.findByRole('button', { name: /greek yogurt/i }));
    expect(screen.getByRole('spinbutton', { name: 'Amount' })).toHaveValue(170);
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: /^log$/i }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Log' })).toBeInTheDocument();
    const [logged] = await services.entries.listByDay(today());
    expect(logged).toMatchObject({
      name: 'Greek yogurt',
      items: [
        {
          quantity: { amount: 170, unit: 'g' },
          macros: { kcal: 100, proteinG: 17, carbsG: 6, fatG: 0.7 },
          source: 'ai',
        },
      ],
    });
    const saved = (await services.savedFoods.listAll()).find(
      (food) => food.name === 'Greek yogurt',
    );
    expect(logged!.items[0]!.savedFoodId).toBe(saved!.id);
  });

  it('rescales macros when the amount changes, using scaleMacros', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    const onLogged = vi.fn();
    await renderWithServices(<RecentFoods onLogged={onLogged} />, services);

    await user.click(await screen.findByRole('button', { name: /greek yogurt/i }));
    const amount = screen.getByLabelText(/amount/i);
    await user.clear(amount);
    await user.type(amount, '85');

    const preview = screen.getByRole('group', { name: /will log/i });
    expect(within(preview).getByText('50 kcal')).toBeInTheDocument();
    expect(within(preview).getByText('8.5 g')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^log$/i }));
    await vi.waitFor(() => expect(onLogged).toHaveBeenCalled());
    const [logged] = await services.entries.listByDay(today());
    expect(logged!.items[0]!.quantity).toEqual({ amount: 85, unit: 'g' });
    expect(logged!.items[0]!.macros).toEqual({ kcal: 50, proteinG: 8.5, carbsG: 3, fatG: 0.35 });
  });

  it('keeps the unit fixed to the saved unit', async () => {
    const user = userEvent.setup();
    await renderWithServices(<RecentFoods onLogged={vi.fn()} />, await seeded());
    await user.click(await screen.findByRole('button', { name: /oatmeal/i }));
    expect(screen.getByLabelText(/amount/i)).toBeInTheDocument();
    expect(screen.getByText(/serving/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /unit/i })).not.toBeInTheDocument();
  });

  it('rejects an invalid amount', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<RecentFoods onLogged={vi.fn()} />, services);
    await user.click(await screen.findByRole('button', { name: /greek yogurt/i }));
    await user.clear(screen.getByLabelText(/amount/i));
    await user.click(screen.getByRole('button', { name: /^log$/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/0 or more/i);
    expect(await services.entries.listByDay(today())).toEqual([]);
  });

  it('logs a food with reference amount 0 only at its saved values', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await saveFoodFrom(
      services.savedFoods,
      food('Black coffee', '2026-10-07T08:00:00.000Z', {
        quantity: { amount: 0, unit: 'ml' },
        macros: { kcal: 2, proteinG: 0.3, carbsG: 0, fatG: 0 },
      }),
    );
    const onLogged = vi.fn();
    await renderWithServices(<RecentFoods onLogged={onLogged} />, services);

    await user.click(await screen.findByRole('button', { name: /black coffee/i }));
    expect(screen.getByLabelText(/amount/i)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^log$/i }));
    await vi.waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect((await services.entries.listByDay(today()))[0]!.items[0]!.macros.kcal).toBe(2);
  });

  it('shows an empty state when nothing has been saved', async () => {
    await renderWithServices(<RecentFoods onLogged={vi.fn()} />);
    expect(await screen.findByText(/no saved foods yet/i)).toBeInTheDocument();
  });
});

// Feature 009 T048 (contracts §7): Recent lists meals above foods, and a meal opens the re-add sheet.
describe('RecentFoods meals list', () => {
  const now = new Date(2026, 11, 8, 12, 30);
  const meal = (name: string, day: string): NewEntry => ({
    dayKey: day,
    loggedAt: `${day}T12:00:00.000Z`,
    name,
    mealCategory: 'lunch',
    items: [item('Rice', { kcal: 200 }), item('Beans', { kcal: 120, proteinG: 8 })],
  });

  it('lists meals above foods and opens the re-add sheet for one', async () => {
    const user = userEvent.setup();
    const services = await createTestServices({ now: () => now });
    await services.entries.create(meal('Burrito bowl', '2026-12-07'));
    await saveFoodFrom(services.savedFoods, food('Oatmeal', '2026-12-06T07:00:00.000Z'));
    await renderWithServices(<RecentFoods onLogged={vi.fn()} />, services);

    const meals = await screen.findByRole('list', { name: 'Recent meals' });
    const lists = screen.getAllByRole('list').map((l) => l.getAttribute('aria-label'));
    expect(lists).toEqual(['Recent meals', 'Recent foods']);
    expect(within(meals).getByRole('button')).toHaveTextContent(/Burrito bowl.*320 kcal.*2 foods/);

    await user.click(within(meals).getByRole('button'));
    expect(screen.getByRole('region', { name: 'Re-add Burrito bowl' })).toBeInTheDocument();
  });

  it('shows at most 50 meals', async () => {
    const services = await createTestServices({ now: () => now });
    for (let i = 0; i < 52; i++) {
      const day = new Date(2026, 11, 7 - i);
      await services.entries.create(meal(`Meal ${i}`, toDayKey(day)));
    }
    await renderWithServices(<RecentFoods onLogged={vi.fn()} />, services);

    const meals = await screen.findByRole('list', { name: 'Recent meals' });
    expect(within(meals).getAllByRole('listitem')).toHaveLength(50);
  });
});
