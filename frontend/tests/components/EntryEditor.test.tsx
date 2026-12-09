import { item, withFood } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntryEditor } from '../../src/features/today/EntryEditor';
import App from '../../src/App';
import { toDayKey } from '../../src/domain/days';
import type { NewEntry } from '../../src/data/repositories';
import { createTestServices, renderWithServices } from './testServices';

const today = () => toDayKey(new Date());

const yogurt = (): NewEntry => ({
  dayKey: today(),
  loggedAt: new Date().toISOString(),
  name: 'Greek yogurt',
  items: [
    {
      name: 'Greek yogurt',
      quantity: { amount: 170, unit: 'g' },
      macros: { kcal: 100, proteinG: 17, carbsG: 6, fatG: 0.7 },
      source: 'ai',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
});

async function setup(entry: NewEntry = yogurt()) {
  const user = userEvent.setup();
  const services = await createTestServices();
  const saved = await services.entries.create(entry);
  const onClose = vi.fn();
  const onChanged = vi.fn();
  await renderWithServices(
    <EntryEditor entry={saved} onClose={onClose} onChanged={onChanged} />,
    services,
  );
  return { user, services, saved, onClose, onChanged };
}

async function setField(user: ReturnType<typeof userEvent.setup>, label: RegExp, value: string) {
  const input = screen.getByLabelText(label);
  await user.clear(input);
  await user.type(input, value);
}

describe('EntryEditor', () => {
  it('rescales macros with scaleMacros when the quantity changes', async () => {
    const { user, services, saved, onChanged } = await setup();
    await setField(user, /amount/i, '85');

    expect(screen.getByLabelText(/protein/i)).toHaveValue(8.5);
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.items[0]!.quantity).toEqual({ amount: 85, unit: 'g' });
    expect(updated!.items[0]!.macros).toEqual({ kcal: 50, proteinG: 8.5, carbsG: 3, fatG: 0.35 });
    expect(updated!.items[0]!.source).toBe('ai');
    expect(updated!.dayKey).toBe(saved.dayKey);
  });

  it("saves macro values edited directly, and an 'ai' source becomes 'ai-edited'", async () => {
    const { user, services, saved, onChanged } = await setup();
    await setField(user, /protein/i, '20');
    await setField(user, /calories/i, '112');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.items[0]!.macros.proteinG).toBe(20);
    expect(updated!.items[0]!.macros.kcal).toBe(112);
    expect(updated!.items[0]!.source).toBe('ai-edited');
    expect(updated!.dayKey).toBe(saved.dayKey);
  });

  it("keeps a 'manual' source as 'manual' after editing", async () => {
    const { user, services, saved, onChanged } = await setup(
      withFood(yogurt(), { source: 'manual' }),
    );
    await setField(user, /protein/i, '18');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect((await services.entries.get(saved.id))!.items[0]!.source).toBe('manual');
  });

  it('applies the same validation as manual entry', async () => {
    const { user, services, saved, onChanged } = await setup();
    await setField(user, /fat/i, '-1');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/0 or more/i);
    expect(onChanged).not.toHaveBeenCalled();
    expect(await services.entries.get(saved.id)).toEqual(saved);
  });

  it('asks before saving implausibly large values', async () => {
    const { user, onChanged } = await setup();
    await setField(user, /amount/i, '3000');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(screen.getByText(/unusually large/i)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /save anyway/i }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('asks for confirmation before deleting, then removes the entry', async () => {
    const { user, services, saved, onChanged } = await setup();
    await user.click(screen.getByRole('button', { name: /^delete$/i }));

    expect(screen.getByText(/delete this entry/i)).toBeInTheDocument();
    expect(await services.entries.get(saved.id)).toBeDefined();

    await user.click(screen.getByRole('button', { name: /yes, delete/i }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await services.entries.get(saved.id)).toBeUndefined();
  });

  it('can back out of a delete', async () => {
    const { user, services, saved } = await setup();
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /keep/i }));
    expect(await services.entries.get(saved.id)).toBeDefined();
  });

  it('Cancel closes without saving', async () => {
    const { user, services, saved, onClose } = await setup();
    await setField(user, /protein/i, '30');
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
    expect(await services.entries.get(saved.id)).toEqual(saved);
  });

  it('does not rescale an entry whose amount is 0', async () => {
    const { user } = await setup(
      withFood(yogurt(), {
        quantity: { amount: 0, unit: 'g' },
        macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      }),
    );
    await setField(user, /amount/i, '100');
    expect(screen.getByLabelText(/protein/i)).toHaveValue(0);
  });
});

describe('Editing from the Today screen (FR-010)', () => {
  it('totals reflect each edit and delete exactly', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await services.entries.create({ ...yogurt(), loggedAt: '2026-10-08T07:00:00.000Z' });
    await services.entries.create(
      withFood(
        { ...yogurt(), loggedAt: '2026-10-08T12:00:00.000Z' },
        {
          name: 'Chicken breast',
          quantity: { amount: 150, unit: 'g' },
          macros: { kcal: 248, proteinG: 46.5, carbsG: 0, fatG: 5.4 },
        },
      ),
    );
    await services.goals.setGoal(today(), 200);
    await renderWithServices(<App />, services);
    await user.click(await screen.findByRole('button', { name: 'Log' }));
    const protein = () => screen.getByRole('region', { name: 'Protein goal' });
    await vi.waitFor(() => expect(protein()).toHaveTextContent('63.5 / 200 g'));

    // Edit: halve the yogurt.
    await user.click(screen.getByRole('button', { name: /greek yogurt/i }));
    // The composer's hidden Manual form has an Amount field too (feature 004); edit within the editor.
    const editor = screen.getByRole('form', { name: 'Edit Greek yogurt' });
    await user.clear(within(editor).getByLabelText(/amount/i));
    await user.type(within(editor).getByLabelText(/amount/i), '85');
    await user.click(within(editor).getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(protein()).toHaveTextContent('55 / 200 g'));

    // Delete: remove the chicken.
    await user.click(screen.getByRole('button', { name: /chicken breast/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete/i }));
    await vi.waitFor(() => expect(protein()).toHaveTextContent('8.5 / 200 g'));
    expect(screen.queryByText('Chicken breast')).not.toBeInTheDocument();
  });
});

// Feature 009 T037 (contracts §4, FR-007): opening a meal lists its foods and its total.
describe('Opening a meal', () => {
  const lunch = (): NewEntry => ({
    ...yogurt(),
    name: 'Chips, Dip, Ham sandwich',
    items: [
      item(
        'Chips',
        { kcal: 150, proteinG: 2, carbsG: 15, fatG: 9.5 },
        { quantity: { amount: 30, unit: 'g' } },
      ),
      item('Dip', { kcal: 60, proteinG: 1, carbsG: 3, fatG: 5 }),
      item('Ham sandwich', { kcal: 330, proteinG: 9, carbsG: 40, fatG: 13 }),
    ],
  });

  it('lists each food with its amount and macros, and the meal total', async () => {
    await setup(lunch());

    const foods = within(screen.getByRole('list', { name: 'Foods in this meal' })).getAllByRole(
      'listitem',
    );
    expect(foods.map((f) => f.textContent)).toEqual([
      expect.stringMatching(/Chips.*30 g.*150 kcal.*2 g protein/),
      expect.stringMatching(/Dip.*100 g.*60 kcal/),
      expect.stringMatching(/Ham sandwich.*330 kcal.*9 g protein/),
    ]);
    expect(screen.getByRole('group', { name: 'Meal total' })).toHaveTextContent(
      /540 kcal.*12 g protein/,
    );
  });

  it('renames the meal and keeps its foods', async () => {
    const { user, services, saved, onChanged } = await setup(lunch());
    const name = screen.getByRole('textbox', { name: 'Meal name' });
    await user.clear(name);
    await user.type(name, 'Pub lunch');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.name).toBe('Pub lunch');
    expect(updated!.items).toEqual(saved.items);
  });

  it('refuses a blank meal name', async () => {
    const { user, services, saved, onChanged } = await setup(lunch());
    await user.clear(screen.getByRole('textbox', { name: 'Meal name' }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    expect(await services.entries.get(saved.id)).toEqual(saved);
  });

  it('deletes the whole meal after asking', async () => {
    const { user, services, saved, onChanged } = await setup(lunch());
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete/i }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await services.entries.get(saved.id)).toBeUndefined();
  });
});

// Feature 009 T059 (contracts §4, FR-008, FR-009): a logged meal edited food by food.
describe('Editing a meal food by food', () => {
  const meal = (): NewEntry => ({
    ...yogurt(),
    name: 'Chips, Ham sandwich',
    items: [
      item('Chips', { kcal: 150, proteinG: 2, carbsG: 15, fatG: 9.5 }, { source: 'ai' }),
      item(
        'Ham sandwich',
        { kcal: 330, proteinG: 9, carbsG: 40, fatG: 13 },
        { source: 'ai', quantity: { amount: 1, unit: 'serving' } },
      ),
    ],
  });
  type User = ReturnType<typeof userEvent.setup>;
  const food = (name: string) => screen.getByRole('group', { name });
  const total = () => screen.getByRole('group', { name: 'Meal total' });
  const save = (user: User) => user.click(screen.getByRole('button', { name: /^save$/i }));

  async function addFood(user: User, name: string, kcal = '78') {
    await user.click(screen.getByRole('button', { name: 'Add food' }));
    const row = screen.getByRole('group', { name: 'New food' });
    await user.type(within(row).getByLabelText('Food name'), name);
    await user.type(within(row).getByLabelText('Amount'), '150');
    await user.type(within(row).getByLabelText('Calories (kcal)'), kcal);
    // All carbs, so the calories match and no warning needs accepting.
    await user.type(within(row).getByLabelText('Carbs (g)'), String(Number(kcal) / 4));
    await user.type(within(row).getByLabelText('Protein (g)'), '0');
    await user.type(within(row).getByLabelText('Fat (g)'), '0');
    await user.click(within(row).getByRole('button', { name: 'Add' }));
  }

  it('a new amount scales the macros, and the total follows', async () => {
    const { user, services, saved, onChanged } = await setup(meal());
    await user.click(
      within(food('Ham sandwich')).getByRole('button', { name: 'Edit Ham sandwich' }),
    );
    const amount = within(food('Ham sandwich')).getByLabelText('Amount (serving)');
    await user.clear(amount);
    await user.type(amount, '0.5');
    expect(within(food('Ham sandwich')).getByLabelText('Calories (kcal)')).toHaveValue(165);
    await user.click(within(food('Ham sandwich')).getByRole('button', { name: 'Done' }));
    expect(total()).toHaveTextContent('315 kcal');

    await save(user);
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.items[1]).toMatchObject({
      quantity: { amount: 0.5 },
      macros: { kcal: 165, proteinG: 4.5 },
      source: 'ai-edited',
    });
  });

  it('adds and removes foods, and saves the meal as shown', async () => {
    const { user, services, saved, onChanged } = await setup(meal());
    await addFood(user, 'Apple');
    expect(total()).toHaveTextContent('558 kcal');
    expect(screen.getByRole('textbox', { name: 'Meal name' })).toHaveValue(
      'Chips, Ham sandwich, Apple',
    );
    await user.click(screen.getByRole('button', { name: 'Remove Chips' }));
    expect(total()).toHaveTextContent('408 kcal');

    await save(user);
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.name).toBe('Ham sandwich, Apple');
    expect(updated!.items.map((i) => [i.name, i.source])).toEqual([
      ['Ham sandwich', 'ai'],
      ['Apple', 'manual'],
    ]);
  });

  it('a warning must be accepted before Save', async () => {
    const { user } = await setup(meal());
    await user.click(screen.getByRole('button', { name: 'Edit Chips' }));
    const kcal = within(food('Chips')).getByLabelText('Calories (kcal)');
    await user.clear(kcal);
    await user.type(kcal, '900');
    await user.click(within(food('Chips')).getByRole('button', { name: 'Done' }));

    expect(within(food('Chips')).getByText(/don’t match/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Yes, these values are right' }));
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
  });

  it('removing the last food asks to delete the entry; Keep changes nothing', async () => {
    const { user, services, saved, onChanged } = await setup(meal());
    await user.click(screen.getByRole('button', { name: 'Remove Chips' }));
    await user.click(screen.getByRole('button', { name: 'Remove Ham sandwich' }));

    expect(screen.getByText('Delete this whole entry?')).toBeInTheDocument();
    // Focus moves to the question's safe answer, so the tap visibly does something.
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    expect(food('Ham sandwich')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText('Delete this whole entry?')).toBeNull();
    expect(await services.entries.get(saved.id)).toEqual(saved);

    await user.click(screen.getByRole('button', { name: 'Remove Ham sandwich' }));
    await user.click(screen.getByRole('button', { name: 'Delete entry' }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await services.entries.get(saved.id)).toBeUndefined();
  });

  it('changing Meal moves the whole meal', async () => {
    const { user, services, saved, onChanged } = await setup(meal());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Meal' }), 'Dinner');
    await save(user);

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated).toMatchObject({ mealCategory: 'dinner', items: saved.items });
  });

  it('refuses a 31st food', async () => {
    const big: NewEntry = {
      ...meal(),
      name: 'Tapas',
      items: Array.from({ length: 30 }, (_, i) => item(`Dish ${i}`, { kcal: 10 })),
    };
    const { user } = await setup(big);
    await addFood(user, 'One more');

    expect(screen.getByText('A meal can hold up to 30 foods.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Foods in this meal' })).getAllByRole('listitem'),
    ).toHaveLength(30);
  });

  it('a one-food entry can take a second food and become a meal', async () => {
    const { user, services, saved, onChanged } = await setup();
    await addFood(user, 'Granola', '200');
    expect(total()).toHaveTextContent('300 kcal');
    await save(user);

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const updated = await services.entries.get(saved.id);
    expect(updated!.name).toBe('Greek yogurt, Granola');
    expect(updated!.items).toHaveLength(2);
  });

  it("History shows each past state's foods", async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    const saved = await services.entries.create(meal());
    const updated = await services.entries.update(saved.id, {
      name: 'Pub lunch',
      items: [...saved.items, item('Pickle', { kcal: 5 })],
    });
    await renderWithServices(
      <EntryEditor entry={updated} onClose={vi.fn()} onChanged={vi.fn()} />,
      services,
    );
    await user.click(screen.getByRole('button', { name: 'History' }));

    const versions = within(await screen.findByRole('list', { name: 'Versions' })).getAllByRole(
      'listitem',
    );
    expect(versions[0]).toHaveTextContent(
      /Pub lunch \(Lunch\): Chips 100 g, Ham sandwich 1 serving, Pickle 100 g; 485 kcal/,
    );
    expect(versions[1]).toHaveTextContent(
      /Chips, Ham sandwich \(Lunch\): Chips 100 g, Ham sandwich 1 serving; 480 kcal/,
    );
  });
});

// Feature 009 T066 (contracts §4, research R5): naming a meal.
describe('Naming a meal', () => {
  const meal = (): NewEntry => ({
    ...yogurt(),
    name: 'Rice, Beans',
    items: [item('Rice', { kcal: 200 }), item('Beans', { kcal: 120 })],
  });

  it('a renamed meal shows its new name in the day row and the recent lunch shortcuts', async () => {
    const user = userEvent.setup();
    const services = await createTestServices();
    await services.entries.create(meal());
    await renderWithServices(<App />, services);
    await user.click(await screen.findByRole('button', { name: 'Log' }));
    const list = await screen.findByRole('list', { name: /entries/i });
    await user.click(within(list).getByRole('button', { name: /Rice, Beans/ }));

    const name = screen.getByRole('textbox', { name: 'Meal name' });
    await user.clear(name);
    await user.type(name, '  Burrito bowl  ');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(await within(list).findByRole('button', { name: /Burrito bowl/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add food' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Add food' })).getByRole('button', { name: /^Lunch/ }));
    const chips = await screen.findByRole('group', { name: 'Recent lunch' });
    expect(await within(chips).findByRole('button', { name: /Burrito bowl/ })).toBeInTheDocument();
  });

  it('a default-named meal is renamed by removing a food; a renamed one keeps its name', async () => {
    const { user } = await setup(meal());
    await user.click(screen.getByRole('button', { name: 'Remove Beans' }));
    expect(screen.getByRole('textbox', { name: 'Meal name' })).toHaveValue('Rice');

    const name = screen.getByRole('textbox', { name: 'Meal name' });
    await user.clear(name);
    await user.type(name, 'Plain rice');
    await user.click(screen.getByRole('button', { name: 'Add food' }));
    const row = screen.getByRole('group', { name: 'New food' });
    await user.type(within(row).getByLabelText('Food name'), 'Salsa');
    for (const label of ['Amount', 'Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
      await user.type(within(row).getByLabelText(label), '10');
    }
    await user.click(within(row).getByRole('button', { name: 'Add' }));
    expect(name).toHaveValue('Plain rice');
  });

  it('a name of up to 120 characters is kept', async () => {
    const { user } = await setup(meal());
    const name = screen.getByRole('textbox', { name: 'Meal name' });
    await user.clear(name);
    await user.type(name, 'x'.repeat(130));
    expect(name).toHaveValue('x'.repeat(120));
  });
});
