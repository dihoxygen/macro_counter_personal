import { item, withFood } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntryEditor } from '../../src/features/today/EntryEditor';
import { TodayScreen } from '../../src/features/today/TodayScreen';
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
    await renderWithServices(<TodayScreen onNavigate={vi.fn()} />, services);
    const totals = await screen.findByRole('region', { name: /totals/i });
    const protein = () => within(totals).getByRole('group', { name: 'Protein' });
    await vi.waitFor(() => expect(protein()).toHaveTextContent('63.5 g'));

    // Edit: halve the yogurt.
    await user.click(screen.getByRole('button', { name: /greek yogurt/i }));
    // The composer's hidden Manual form has an Amount field too (feature 004); edit within the editor.
    const editor = screen.getByRole('form', { name: 'Edit Greek yogurt' });
    await user.clear(within(editor).getByLabelText(/amount/i));
    await user.type(within(editor).getByLabelText(/amount/i), '85');
    await user.click(within(editor).getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(protein()).toHaveTextContent('55 g'));

    // Delete: remove the chicken.
    await user.click(screen.getByRole('button', { name: /chicken breast/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /yes, delete/i }));
    await vi.waitFor(() => expect(protein()).toHaveTextContent('8.5 g'));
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
