import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Services } from '../../src/app/services';
import type { NewEntry } from '../../src/data/repositories';
import { toDayKey } from '../../src/domain/days';
import { TodayScreen } from '../../src/features/today/TodayScreen';
import { item } from '../../src/test/meals';
import { bananaItem, estimateOf } from './fixtures';
import { createTestServices, renderWithServices } from './testServices';

// Feature 009 T047, T058 (contracts §5, §6): re-add a recent meal from Today.

const now = new Date(2026, 11, 8, 12, 30); // lunchtime
const yesterday = '2026-12-07';

const lunch = (name = 'Chips, Dip, Ham sandwich', day: string = yesterday): NewEntry => ({
  dayKey: day,
  loggedAt: `${day}T19:00:00.000Z`,
  name,
  mealCategory: 'dinner',
  items: [
    item('Chips', { kcal: 150, proteinG: 2 }, { source: 'ai' }),
    item('Dip', { kcal: 60, proteinG: 1 }, { source: 'ai' }),
    item(
      'Ham sandwich',
      { kcal: 330, proteinG: 9, carbsG: 40, fatG: 13 },
      {
        source: 'ai-edited',
        quantity: { amount: 1, unit: 'serving' },
      },
    ),
  ],
});

async function setup(meals: NewEntry[], overrides: Partial<Services> = {}) {
  const user = userEvent.setup();
  const services = await createTestServices({ now: () => now, ...overrides });
  for (const meal of meals) await services.entries.create(meal);
  const onNavigate = vi.fn();
  await renderWithServices(<TodayScreen onNavigate={onNavigate} />, services);
  const composer = await screen.findByRole('region', { name: 'Log food' });
  if (meals.some((m) => m.items.length > 1)) {
    await within(composer).findByRole('group', { name: 'Recent meals' });
  }
  return { user, services, onNavigate, composer };
}

const chips = () =>
  within(screen.getByRole('group', { name: 'Recent meals' })).getAllByRole('button');
const sheet = () => screen.getByRole('region', { name: /^Re-add / });
const todayEntries = (services: Services) => services.entries.listByDay(toDayKey(now));

describe('Recent meals on Today', () => {
  it('is hidden when no meal has two or more foods', async () => {
    await setup([{ ...lunch('Apple', toDayKey(now)), items: [item('Apple')] }]);
    await screen.findByText('Apple'); // the day view has loaded, and so has the composer
    expect(screen.queryByRole('group', { name: 'Recent meals' })).toBeNull();
  });

  it('shows up to 5 meals with name, kcal and protein, then More', async () => {
    const days = [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ];
    await setup(days.map((day, i) => lunch(`Meal ${i}`, day)));

    const labels = chips().map((b) => b.textContent);
    expect(labels).toHaveLength(6);
    expect(labels[0]).toMatch(/Meal 5.*540 kcal.*12 g protein/);
    expect(labels.at(-1)).toBe('More recent meals');
  });

  it('More opens Recent', async () => {
    const { user, onNavigate } = await setup([lunch()]);
    await user.click(screen.getByRole('button', { name: 'More recent meals' }));
    expect(onNavigate).toHaveBeenCalledWith('recent');
  });

  it('opens the sheet with the meal, its foods and total, and the Meal pre-filled', async () => {
    const { user } = await setup([lunch()]);
    await user.click(chips()[0]!);

    expect(within(sheet()).getByRole('heading')).toHaveTextContent('Chips, Dip, Ham sandwich');
    expect(within(sheet()).getByRole('combobox', { name: 'Meal' })).toHaveValue('lunch');
    expect(
      within(sheet())
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Chips', 'Dip', 'Ham sandwich', 'Meal total']);
    expect(within(sheet()).getByRole('group', { name: 'Meal total' })).toHaveTextContent(
      '540 kcal',
    );
  });

  it('Log adds one copy on today in two interactions, and closes the sheet', async () => {
    const { user, services } = await setup([lunch()]);
    await user.click(chips()[0]!);
    await user.click(within(sheet()).getByRole('button', { name: 'Log' }));

    await vi.waitFor(async () => expect(await todayEntries(services)).toHaveLength(1));
    const [copy] = await todayEntries(services);
    expect(copy).toMatchObject({ name: 'Chips, Dip, Ham sandwich', mealCategory: 'lunch' });
    expect(copy!.items.map((i) => [i.name, i.source])).toEqual([
      ['Chips', 'ai'],
      ['Dip', 'ai'],
      ['Ham sandwich', 'ai-edited'],
    ]);
    expect(await services.entries.listByDay(yesterday)).toHaveLength(1);
    expect(screen.queryByRole('region', { name: /^Re-add / })).toBeNull();
  });

  it('Cancel logs nothing', async () => {
    const { user, services } = await setup([lunch()]);
    await user.click(chips()[0]!);
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('region', { name: /^Re-add / })).toBeNull();
    expect(await todayEntries(services)).toEqual([]);
  });

  it('is unavailable while an estimate is open', async () => {
    const { user, composer } = await setup([lunch()], {
      estimateFromText: vi.fn(async () => estimateOf(bananaItem)) as never,
    });
    await user.type(within(composer).getByLabelText('What did you eat?'), 'a banana{Enter}');
    await screen.findByRole('region', { name: 'Review estimate' });

    for (const chip of chips()) expect(chip).toBeDisabled();
    expect(screen.getByText('Confirm or discard the estimate first')).toBeInTheDocument();
  });
});

// Feature 009 T066: a renamed meal keeps its name when re-added, even with a food left out.
describe('Re-adding a renamed meal (US4)', () => {
  it('carries the name across', async () => {
    const { user, services } = await setup([lunch('Pub lunch')]);
    await user.click(chips()[0]!);
    await user.click(within(sheet()).getByRole('button', { name: 'Remove Dip' }));
    expect(within(sheet()).getByRole('heading')).toHaveTextContent('Pub lunch');
    await user.click(within(sheet()).getByRole('button', { name: 'Log' }));

    await vi.waitFor(async () => expect(await todayEntries(services)).toHaveLength(1));
    expect((await todayEntries(services))[0]!.name).toBe('Pub lunch');
  });
});

describe('Adjusting before re-adding (US3)', () => {
  it('removing a food and changing an amount update the total, and only those foods are logged', async () => {
    const { user, services } = await setup([lunch()]);
    await user.click(chips()[0]!);

    await user.click(within(sheet()).getByRole('button', { name: 'Remove Dip' }));
    const sandwich = within(
      within(sheet()).getByRole('group', { name: 'Ham sandwich' }),
    ).getByLabelText('Amount (serving)');
    await user.clear(sandwich);
    await user.type(sandwich, '0.5');
    expect(within(sheet()).getByRole('group', { name: 'Meal total' })).toHaveTextContent(
      '315 kcal',
    );
    expect(within(sheet()).getByRole('heading')).toHaveTextContent('Chips, Ham sandwich');

    await user.click(within(sheet()).getByRole('button', { name: 'Log' }));
    await vi.waitFor(async () => expect(await todayEntries(services)).toHaveLength(1));
    const [copy] = await todayEntries(services);
    expect(copy!.items.map((i) => [i.name, i.quantity.amount, i.macros.kcal])).toEqual([
      ['Chips', 100, 150],
      ['Ham sandwich', 0.5, 165],
    ]);
  });

  it('Log is unavailable once every food is removed, or with an invalid amount', async () => {
    const { user } = await setup([lunch()]);
    await user.click(chips()[0]!);
    const amount = within(within(sheet()).getByRole('group', { name: 'Chips' })).getByLabelText(
      'Amount (g)',
    );
    await user.clear(amount);
    expect(within(sheet()).getByRole('button', { name: 'Log' })).toBeDisabled();
    await user.type(amount, '50');
    expect(within(sheet()).getByRole('button', { name: 'Log' })).toBeEnabled();

    for (const food of ['Chips', 'Dip', 'Ham sandwich']) {
      await user.click(within(sheet()).getByRole('button', { name: `Remove ${food}` }));
    }
    expect(within(sheet()).getByRole('button', { name: 'Log' })).toBeDisabled();
  });
});
