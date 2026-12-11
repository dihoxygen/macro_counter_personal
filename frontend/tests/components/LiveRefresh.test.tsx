import { item, saveFoodFrom } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Services } from '../../src/app/services';
import { createChanges } from '../../src/data/changes';
import type { NewEntry } from '../../src/data/repositories';
import { toDayKey } from '../../src/domain/days';
import { RecentForMeal } from '../../src/features/add-food/RecentForMeal';
import { GoalSettings } from '../../src/features/goal/GoalSettings';
import { RecentFoods } from '../../src/features/recent/RecentFoods';
import { LogView } from '../../src/features/log/LogView';
import { createTestServices, renderWithServices } from './testServices';

const now = new Date(2026, 10, 4, 9, 0);

const entry = (name: string): NewEntry => ({
  dayKey: toDayKey(now),
  loggedAt: now.toISOString(),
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
  mealCategory: 'breakfast',
});

async function setup() {
  const changes = createChanges();
  const services: Services = await createTestServices({ changes, now: () => now });
  return { changes, services };
}

describe('changes from another device', () => {
  it('reach the Log without a remount', async () => {
    const { changes, services } = await setup();
    await renderWithServices(<LogView refreshKey={0} onAdd={() => undefined} onAddedAgain={() => undefined} />, services);
    expect(await screen.findByRole('list', { name: 'Entries' })).toBeInTheDocument();

    await services.entries.create(entry('Banana'));
    await act(async () => changes.emit(new Set(['entry'])));

    expect(await screen.findByText('Banana')).toBeInTheDocument();
  });

  it('reach the recent foods', async () => {
    const { changes, services } = await setup();
    await renderWithServices(<RecentFoods onLogged={() => undefined} />, services);
    expect(await screen.findByText(/no saved foods yet/i)).toBeInTheDocument();

    await saveFoodFrom(services.savedFoods, entry('Oats'));
    await act(async () => changes.emit(new Set(['food'])));

    expect(await screen.findByRole('button', { name: /oats/i })).toBeInTheDocument();
  });

  it('reach the goal settings, unless the person is typing', async () => {
    const user = userEvent.setup();
    const { changes, services } = await setup();
    await renderWithServices(<GoalSettings onSaved={() => undefined} />, services);
    const field = await screen.findByLabelText(/daily protein goal/i);

    await services.goals.setGoal(toDayKey(now), 150);
    await act(async () => changes.emit(new Set(['goal'])));
    expect(field).toHaveValue(150);

    await user.clear(field);
    await user.type(field, '12');
    await services.goals.setGoal(toDayKey(now), 170);
    await act(async () => changes.emit(new Set(['goal'])));

    expect(field).toHaveValue(12);
  });

  // Feature 009 T049 (contracts §8), kept by 010: a meal deleted on another device leaves the add box's recents too.
  it('reach the recent meals, so a deleted meal leaves them', async () => {
    const { changes, services } = await setup();
    const meal = await services.entries.create({
      ...entry('Rice, Beans'),
      items: [item('Rice'), item('Beans')],
    });
    await renderWithServices(
      <RecentForMeal
        meal="breakfast"
        limit={5}
        label="Recent breakfast"
        refreshKey={0}
        variant="list"
        onPick={() => undefined}
      />,
      services,
    );
    expect(await screen.findByRole('button', { name: /rice, beans/i })).toBeInTheDocument();

    await services.entries.delete(meal.id);
    await act(async () => changes.emit(new Set(['entry'])));

    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: /rice, beans/i })).toBeNull(),
    );
  });

  it('ignore changes the screen does not show', async () => {
    const { changes, services } = await setup();
    await renderWithServices(<RecentFoods onLogged={() => undefined} />, services);
    await screen.findByText(/no saved foods yet/i);

    await saveFoodFrom(services.savedFoods, entry('Oats'));
    await act(async () => changes.emit(new Set(['version'])));

    expect(screen.queryByRole('button', { name: /oats/i })).not.toBeInTheDocument();
  });
});

describe('an entry open in the editor', () => {
  /** Writes as another device would: announced as a remote change only, not as one made here. */
  async function elsewhere(changes: ReturnType<typeof createChanges>, write: () => Promise<unknown>) {
    const emit = vi.spyOn(changes, 'emit').mockImplementationOnce(() => undefined);
    await write();
    emit.mockRestore();
    await act(async () => changes.emit(new Set(['entry'])));
  }

  async function openEditor() {
    const user = userEvent.setup();
    const context = await setup();
    const created = await context.services.entries.create(entry('Banana'));
    await renderWithServices(<LogView refreshKey={0} onAdd={() => undefined} onAddedAgain={() => undefined} />, context.services);
    await user.click(await screen.findByRole('button', { name: /banana/i }));
    const name = await screen.findByRole('textbox', { name: /name/i });
    return { ...context, created, user, name };
  }

  it('closes with an announcement when it was deleted elsewhere', async () => {
    const { changes, services, created, name } = await openEditor();

    await elsewhere(changes, () => services.entries.delete(created.id));

    expect(name).not.toBeInTheDocument();
    expect(await screen.findByText('This entry was deleted on another device')).toBeInTheDocument();
  });

  it('keeps unsaved edits when it was changed elsewhere', async () => {
    const { changes, services, created, user, name } = await openEditor();
    await user.clear(name);
    await user.type(name, 'My edit');

    // Their change also moves it to another meal: its row, which holds the editor, stays put meanwhile (010).
    await elsewhere(changes, () =>
      services.entries.update(created.id, { name: 'Their edit', mealCategory: 'dinner' }),
    );

    expect(await screen.findByRole('textbox', { name: /name/i })).toHaveValue('My edit');
  });
});
