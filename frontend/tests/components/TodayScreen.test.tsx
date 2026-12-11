import { withFood } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/App';
import { TodayScreen } from '../../src/features/today/TodayScreen';
import { LogView } from '../../src/features/log/LogView';
import { toDayKey } from '../../src/domain/days';
import type { NewEntry } from '../../src/data/repositories';
import type { MealItem } from '../../src/domain/types';
import { createTestServices, renderWithServices } from './testServices';
import { bananaItem, estimateOf } from './fixtures';

const today = () => toDayKey(new Date());

/** A one-food meal; a name or food fields among the overrides apply to the food as well. */
const entry = (
  overrides: Partial<NewEntry> & Partial<Pick<MealItem, 'quantity' | 'macros' | 'source'>>,
): NewEntry => {
  const { quantity, macros, source, ...meal } = overrides;
  const base: NewEntry = {
    dayKey: today(),
    loggedAt: new Date().toISOString(),
    name: 'Food',
    items: [
      {
        name: 'Food',
        quantity: { amount: 100, unit: 'g' },
        macros: { kcal: 100, proteinG: 10, carbsG: 10, fatG: 1 },
        source: 'manual',
        savedFoodId: null,
      },
    ],
    mealCategory: 'lunch',
    ...meal,
  };
  return withFood(base, {
    name: base.name,
    ...(quantity && { quantity }),
    ...(macros && { macros }),
    ...(source && { source }),
  });
};

// 010: the Today tab is a short summary (carbs, fat and one line per meal); the food itself is on the Log tab.
describe('Today tab', () => {
  it("shows today's carbs and fat, and each meal's calories and protein", async () => {
    const services = await createTestServices();
    await services.entries.create(
      entry({ name: 'Eggs', mealCategory: 'breakfast', macros: { kcal: 300, proteinG: 20, carbsG: 30, fatG: 10.1 } }),
    );
    await services.entries.create(
      entry({ name: 'Pasta', mealCategory: 'dinner', macros: { kcal: 600.4, proteinG: 40.26, carbsG: 50, fatG: 20 } }),
    );

    await renderWithServices(<TodayScreen refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);

    expect(await within(await screen.findByRole('group', { name: 'Carbs' })).findByText('80 g')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Fat' })).getByText('30.1 g')).toBeInTheDocument();
    const meals = within(screen.getByRole('list', { name: 'Meals today' }));
    expect(meals.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Breakfast300 kcal · 20 g protein',
      'LunchNot logged yet',
      'Dinner600 kcal · 40.3 g protein',
      'SnacksNot logged yet',
    ]);
  });

  it('adds Uncategorized for entries from before meals, and leaves out other days', async () => {
    const services = await createTestServices();
    await services.entries.create(entry({ name: 'Old', mealCategory: null as never }));
    await services.entries.create(entry({ name: 'Yesterday', dayKey: '2000-01-01' }));

    await renderWithServices(<TodayScreen refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);

    const meals = within(screen.getByRole('list', { name: 'Meals today' }));
    expect(await meals.findByRole('button', { name: /Uncategorized100 kcal/ })).toBeInTheDocument();
    expect(meals.getByRole('button', { name: /^Lunch/ })).toHaveTextContent('Not logged yet');
  });

  // Owner comment on the prototype: things open where they are tapped.
  it('a meal opens in place to its food and a way to add to it, one meal at a time', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    const services = await createTestServices();
    await services.entries.create(entry({ name: 'Soup' }));
    await renderWithServices(<TodayScreen refreshKey={0} onAdd={onAdd} onAddedAgain={vi.fn()} />, services);
    const lunch = await screen.findByRole('button', { name: /^Lunch100 kcal/ });
    expect(screen.queryByText('Soup')).not.toBeInTheDocument();

    await user.click(lunch);
    expect(lunch).toHaveAttribute('aria-expanded', 'true');
    expect(within(lunch.closest('li')!).getByRole('button', { name: /^Soup/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Dinner/ }));
    expect(lunch).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Soup')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Add to Dinner' }));
    expect(onAdd).toHaveBeenCalledWith('dinner');
  });

  it('an entry opens under its own row there and can be changed', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await services.entries.create(entry({ name: 'Soup' }));
    await renderWithServices(<TodayScreen refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
    await user.click(await screen.findByRole('button', { name: /^Lunch100 kcal/ }));
    const row = screen.getByRole('button', { name: /^Soup/ });
    await user.click(row);
    const editor = within(row.closest('li')!).getByRole('form', { name: 'Edit Soup' });
    await user.clear(within(editor).getByLabelText('Food name'));
    await user.type(within(editor).getByLabelText('Food name'), 'Stew');
    await user.click(within(editor).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /^Stew/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it("switches to the new day's empty meals after midnight", async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let current = new Date(2026, 9, 8, 23, 59, 0);
      const services = await createTestServices({ now: () => current });
      await services.entries.create(entry({ dayKey: '2026-10-08', name: 'Late snack' }));
      await renderWithServices(<TodayScreen refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);
      const lunch = () => screen.getByRole('button', { name: /^Lunch/ });
      await vi.waitFor(() => expect(lunch()).toHaveTextContent('100 kcal'));

      current = new Date(2026, 9, 9, 0, 0, 30);
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      await vi.waitFor(() => expect(lunch()).toHaveTextContent('Not logged yet'));
      expect(within(screen.getByRole('group', { name: 'Carbs' })).getByText('0 g')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Log tab', () => {
  it('lists the entries by meal, in the order they were logged', async () => {
    const services = await createTestServices();
    await services.entries.create(entry({ name: 'Late', loggedAt: '2026-10-08T19:00:00.000Z' }));
    await services.entries.create(entry({ name: 'Early', loggedAt: '2026-10-08T07:00:00.000Z' }));

    await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />, services);

    const list = await screen.findByRole('list', { name: /entries/i });
    await within(list).findByText('Late');
    const lunch = within(list).getByRole('heading', { name: /^Lunch/ }).closest('li')!;
    expect(
      within(lunch)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringContaining('Early'), expect.stringContaining('Late')]);
  });

  it('shows an earlier day without food as nothing logged', async () => {
    const user = userEvent.setup();
    await renderWithServices(<LogView refreshKey={0} onAdd={vi.fn()} onAddedAgain={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText(/nothing logged yet/i)).toBeInTheDocument();
  });

  it('updates right after a confirm in the add box', async () => {
    const user = userEvent.setup();
    await renderWithServices(<App />, {
      estimateFromText: vi.fn(async () => estimateOf(bananaItem)),
    });

    await user.click(await screen.findByRole('button', { name: 'Add food' }));
    const dialog = screen.getByRole('dialog', { name: 'Add food' });
    await user.click(within(dialog).getByRole('button', { name: /^Lunch/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Description' }));
    await user.type(within(dialog).getByLabelText(/what did you eat/i), '1 medium banana');
    await user.click(within(dialog).getByRole('button', { name: /estimate/i }));
    await user.click(await screen.findByRole('button', { name: /confirm/i }));

    const list = await screen.findByRole('list', { name: /entries/i });
    expect(await within(list).findByText('Banana')).toBeInTheDocument();
    expect(within(list).getByRole('heading', { name: /^Lunch/ })).toHaveTextContent('105 kcal');
  });
});

// Feature 008 (SC-003), with protein beside it from 010: the bars above match the day.
describe('Today against the goals', () => {
  it('the calorie and protein bars add up the day', async () => {
    const services = await createTestServices();
    const day = toDayKey(new Date());
    await services.calorieGoals.setGoal(day, 2000);
    await services.goals.setGoal(day, 150);
    for (const kcal of [389.4, 122.3, 105.6]) {
      await services.entries.create(entry({ name: `Food ${kcal}`, macros: { kcal, proteinG: 10.5, carbsG: 1, fatG: 1 } }));
    }
    await renderWithServices(<App />, services);

    await vi.waitFor(() =>
      expect(screen.getByRole('region', { name: 'Calorie goal' })).toHaveTextContent('617 / 2,000 kcal'),
    );
    expect(screen.getByRole('region', { name: 'Protein goal' })).toHaveTextContent('31.5 / 150 g');
  });
});
