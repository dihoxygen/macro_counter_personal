import { saveFoodFrom, withFood } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/App';
import { toDayKey } from '../../src/domain/days';
import type { NewEntry } from '../../src/data/repositories';
import type { Services } from '../../src/app/services';
import { createTestServices, renderWithServices } from './testServices';
import { bananaItem, estimateOf } from './fixtures';

const entry = (name: string): NewEntry => ({
  dayKey: toDayKey(new Date()),
  loggedAt: new Date().toISOString(),
  name,
  items: [
    {
      name: name,
      quantity: { amount: 100, unit: 'g' },
      macros: { kcal: 100, proteinG: 10, carbsG: 10, fatG: 1 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
});

describe('App shell', () => {
  it('renders the Today view by default', async () => {
    await renderWithServices(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: /today/i })).toBeInTheDocument();
  });

  it('switches views through state and comes back to Today', async () => {
    const user = userEvent.setup();
    await renderWithServices(<App />);

    await user.click(await screen.findByRole('button', { name: 'Previous days' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /previous days/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /today/i })).toBeInTheDocument();
  });

  it('no view is reachable as an Add food screen (feature 004)', async () => {
    const user = userEvent.setup();
    await renderWithServices(<App />);
    await screen.findByRole('region', { name: 'Log food' });
    expect(screen.queryByRole('button', { name: /add food/i })).not.toBeInTheDocument();
    for (const name of ['Previous days', 'Account']) {
      await user.click(screen.getByRole('button', { name }));
      expect(screen.queryByRole('heading', { name: /add food/i })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /back/i }));
    }
  });

  it('opens the Account view with sign-out options', async () => {
    const user = userEvent.setup();
    await renderWithServices(<App />);

    await user.click(await screen.findByRole('button', { name: /^account$/i }));

    expect(await screen.findByRole('heading', { level: 1, name: /account/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sign out$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign out everywhere/i })).toBeInTheDocument();
  });

  // Feature 004: Today stays mounted (hidden) while another view shows, so its state survives (FR-006).
  it('keeps Today mounted while another view shows, so an open editor survives the visit', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await services.entries.create(entry('Greek yogurt'));
    await renderWithServices(<App />, services);

    await user.click(await screen.findByRole('button', { name: /greek yogurt/i }));
    expect(screen.getByRole('form', { name: 'Edit Greek yogurt' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous days' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Today', hidden: true }),
    ).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    expect(screen.getByRole('form', { name: 'Edit Greek yogurt' })).toBeInTheDocument();
  });

  it('refreshes Today when it becomes visible again', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await renderWithServices(<App />, services);
    await screen.findByText(/nothing logged yet/i);

    await user.click(screen.getByRole('button', { name: 'Previous days' }));
    await services.entries.create(entry('Logged while away'));
    await user.click(screen.getByRole('button', { name: /back/i }));

    const list = await screen.findByRole('list', { name: /entries/i });
    expect(within(list).getByText('Logged while away')).toBeInTheDocument();
  });

  it('an open card keeps its edits across a visit to Goal settings, and uses the new goal (Q14)', async () => {
    const user = userEvent.setup();
    const services = await createTestServices({
      estimateFromText: vi.fn(async () => estimateOf(bananaItem)) as never,
    });
    await services.goals.setGoal(toDayKey(new Date()), 150);
    await renderWithServices(<App />, services);
    const composer = await screen.findByRole('region', { name: 'Log food' });
    await user.type(within(composer).getByLabelText('What did you eat?'), 'banana{Enter}');

    const item = await screen.findByRole('group', { name: 'Banana' });
    await user.click(within(item).getByRole('button', { name: 'Edit' }));
    const protein = within(item).getByLabelText('Protein (g)');
    await user.clear(protein);
    await user.type(protein, '20');
    await user.click(within(item).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('+20 g pending')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Goal settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Goals' })).toBeVisible();
    const proteinForm = within(await screen.findByRole('form', { name: /protein goal/i }));
    const goal = proteinForm.getByLabelText(/daily protein goal/i);
    await user.clear(goal);
    await user.type(goal, '120');
    await user.click(proteinForm.getByRole('button', { name: /save/i }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    expect(
      within(screen.getByRole('group', { name: 'Banana' })).getByText('20 g'),
    ).toBeInTheDocument();
    expect(screen.getByText('+20 g pending')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(screen.getByRole('progressbar', { name: 'Protein toward goal' })).toHaveAttribute(
        'aria-valuemax',
        '120',
      ),
    );
  });
});

// Feature 008: the calorie bar pinned above every signed-in screen, always showing today (FR-007 – FR-012).
describe('the pinned calorie bar', () => {
  const calorieBar = () => screen.getByRole('region', { name: 'Calorie goal' });

  async function withGoal(
    kcal: number | null = 2000,
    prepare?: (services: Services) => Promise<unknown>,
  ) {
    const services = await createTestServices();
    if (kcal !== null) await services.calorieGoals.setGoal(toDayKey(new Date()), kcal);
    await prepare?.(services);
    await renderWithServices(<App />, services);
    return { user: userEvent.setup(), services };
  }

  it('is not shown, on any screen, without a calorie goal', async () => {
    const { user } = await withGoal(null);
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    expect(screen.queryByRole('region', { name: 'Calorie goal' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Trends' }));
    await screen.findByRole('heading', { level: 1, name: 'Trends' });
    expect(screen.queryByRole('region', { name: 'Calorie goal' })).not.toBeInTheDocument();
  });

  it("sits above every screen's header and shows today's calories on each", async () => {
    const { user } = await withGoal(2000, (s) =>
      s.entries.create(
        withFood(entry('Oats'), { macros: { kcal: 500, proteinG: 17, carbsG: 66, fatG: 7 } }),
      ),
    );
    await vi.waitFor(() => expect(calorieBar()).toHaveTextContent('500 / 2,000 kcal'));

    const screens: [string, string][] = [
      ['Previous days', 'Previous days'],
      ['Trends', 'Trends'],
      ['Goal settings', 'Goals'],
      ['Account', 'Account'],
    ];
    for (const [button, heading] of screens) {
      await user.click(screen.getByRole('button', { name: button }));
      const title = await screen.findByRole('heading', { level: 1, name: heading });
      expect(calorieBar()).toHaveTextContent('500 / 2,000 kcal');
      expect(
        calorieBar().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await user.click(screen.getByRole('button', { name: /back/i }));
      await screen.findByRole('heading', { level: 1, name: 'Today' });
    }
    expect(
      calorieBar().compareDocumentPosition(
        screen.getByRole('heading', { level: 1, name: 'Today' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps showing today while Previous days shows another day', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const { user } = await withGoal(2000, (s) =>
      s.entries.create(
        withFood(
          { ...entry('Old dinner'), dayKey: toDayKey(yesterday) },
          { macros: { kcal: 900, proteinG: 40, carbsG: 0, fatG: 0 } },
        ),
      ),
    );

    await user.click(await screen.findByRole('button', { name: 'Previous days' }));
    expect(await screen.findByText('Old dinner')).toBeInTheDocument();
    expect(calorieBar()).toHaveTextContent('0 / 2,000 kcal');
  });

  it('updates when food is logged from Recent foods, without a reload', async () => {
    const { user } = await withGoal(2000, (s) =>
      saveFoodFrom(s.savedFoods, {
        ...entry('Greek yogurt'),
        loggedAt: '2026-01-01T08:00:00.000Z',
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'More recent foods' }));
    await user.click(await screen.findByRole('button', { name: /greek yogurt/i }));
    await user.click(screen.getByRole('button', { name: /^log$/i }));

    await vi.waitFor(() => expect(calorieBar()).toHaveTextContent('100 / 2,000 kcal'));
  });

  it("shows an open estimate's calories as pending, not logged", async () => {
    const services = await createTestServices({
      estimateFromText: vi.fn(async () => estimateOf(bananaItem)) as never,
    });
    await services.calorieGoals.setGoal(toDayKey(new Date()), 2000);
    const user = userEvent.setup();
    await renderWithServices(<App />, services);
    const composer = await screen.findByRole('region', { name: 'Log food' });

    await user.type(within(composer).getByLabelText('What did you eat?'), 'banana{Enter}');

    await vi.waitFor(() =>
      expect(calorieBar()).toHaveTextContent(`+${Math.round(bananaItem.macros.kcal)} kcal pending`),
    );
    expect(calorieBar()).toHaveTextContent('0 / 2,000 kcal');
  });

  it('offers Set a calorie goal on Today when there is none, leading to Goals', async () => {
    const { user } = await withGoal(null);

    await user.click(await screen.findByRole('button', { name: /set a calorie goal/i }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Goals' })).toBeVisible();
    expect(screen.getByRole('form', { name: /calorie goal/i })).toBeInTheDocument();
  });

  it('appears after a calorie goal is saved, and goes when it is cleared', async () => {
    const { user } = await withGoal(null);

    await user.click(await screen.findByRole('button', { name: 'Goal settings' }));
    const form = within(await screen.findByRole('form', { name: /calorie goal/i }));
    await user.type(form.getByLabelText(/daily calorie goal/i), '1800');
    await user.click(form.getByRole('button', { name: /save/i }));
    await vi.waitFor(() => expect(calorieBar()).toHaveTextContent('0 / 1,800 kcal'));

    await user.click(screen.getByRole('button', { name: 'Goal settings' }));
    const again = within(await screen.findByRole('form', { name: /calorie goal/i }));
    await user.click(await again.findByRole('button', { name: /clear goal/i }));
    await vi.waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Calorie goal' })).not.toBeInTheDocument(),
    );
  });
});
