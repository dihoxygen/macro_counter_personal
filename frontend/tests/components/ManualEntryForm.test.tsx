import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ManualEntryForm } from '../../src/features/add-food/ManualEntryForm';
import { toDayKey } from '../../src/domain/days';
import { renderWithServices } from './testServices';

const today = () => toDayKey(new Date());

async function setup() {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  const rendered = await renderWithServices(<ManualEntryForm onSaved={onSaved} />);
  return { user, onSaved, ...rendered };
}

type User = ReturnType<typeof userEvent.setup>;

async function fill(
  user: User,
  values: Partial<Record<'name' | 'amount' | 'kcal' | 'protein' | 'carbs' | 'fat', string>>,
  unit?: 'g' | 'ml' | 'serving',
) {
  const fields: [keyof typeof values, RegExp][] = [
    ['name', /food name/i],
    ['amount', /amount/i],
    ['kcal', /calories/i],
    ['protein', /protein/i],
    ['carbs', /carbs/i],
    ['fat', /fat/i],
  ];
  for (const [key, label] of fields) {
    const value = values[key];
    if (value === undefined) continue;
    const input = screen.getByLabelText(label);
    await user.clear(input);
    if (value !== '') await user.type(input, value);
  }
  if (unit) await user.selectOptions(screen.getByLabelText(/unit/i), unit);
}

const valid = {
  name: 'Greek yogurt',
  amount: '170',
  kcal: '100',
  protein: '17',
  carbs: '6',
  fat: '0.7',
};

describe('ManualEntryForm', () => {
  it("saves an entry with source 'manual' for today", async () => {
    const { user, services, onSaved } = await setup();
    await fill(user, valid, 'g');
    await user.click(screen.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [entry] = await services.entries.listByDay(today());
    expect(entry).toMatchObject({
      name: 'Greek yogurt',
      items: [
        {
          name: 'Greek yogurt',
          quantity: { amount: 170, unit: 'g' },
          macros: { kcal: 100, proteinG: 17, carbsG: 6, fatG: 0.7 },
          source: 'manual',
          savedFoodId: expect.any(String),
        },
      ],
      mealCategory: expect.any(String),
    });
  });

  it('offers g, ml and serving units', async () => {
    await setup();
    const options = Array.from((screen.getByLabelText(/unit/i) as HTMLSelectElement).options).map(
      (o) => o.value,
    );
    expect(options).toEqual(['g', 'ml', 'serving']);
  });

  it.each([
    ['an empty name', { ...valid, name: '' }, /name is required/i],
    ['a name over 120 characters', { ...valid, name: 'x'.repeat(121) }, /120 characters/i],
    ['a missing amount', { ...valid, amount: '' }, /0 or more/i],
    ['negative protein', { ...valid, protein: '-1' }, /0 or more/i],
    ['missing calories', { ...valid, kcal: '' }, /0 or more/i],
  ])('shows an inline error for %s and saves nothing', async (_label, values, message) => {
    const { user, services, onSaved } = await setup();
    await fill(user, values, 'g');
    await user.click(screen.getByRole('button', { name: /save/i }));

    expect(screen.getAllByRole('alert').some((a) => message.test(a.textContent ?? ''))).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    expect(await services.entries.listByDay(today())).toEqual([]);
  });

  it('accepts zero values (adds nothing)', async () => {
    const { user, onSaved } = await setup();
    await fill(user, { ...valid, amount: '0', kcal: '0', protein: '0', carbs: '0', fat: '0' }, 'g');
    await user.click(screen.getByRole('button', { name: /save/i }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('asks for confirmation before saving implausibly large values', async () => {
    const { user, services, onSaved } = await setup();
    await fill(user, { ...valid, amount: '2500' }, 'g');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    expect(screen.getByText(/unusually large/i)).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /go back/i }));
    expect(await services.entries.listByDay(today())).toEqual([]);

    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await user.click(screen.getByRole('button', { name: /save anyway/i }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.entries.listByDay(today()))[0]!.items[0]!.quantity.amount).toBe(2500);
  });
});

// Feature 009 T035: several foods, one meal (contracts §2).
describe('ManualEntryForm with several foods', () => {
  const addAnother = (user: User) =>
    user.click(screen.getByRole('button', { name: 'Add another food' }));
  const list = () => screen.queryByRole('list', { name: 'Foods in this meal' });

  it('moves the food into a list and clears the fields', async () => {
    const { user } = await setup();
    await fill(user, valid, 'g');
    await addAnother(user);

    expect(list()).toHaveTextContent('Greek yogurt');
    expect(screen.getByLabelText(/food name/i)).toHaveValue('');
    expect(screen.getByLabelText(/calories/i)).toHaveValue(null);
  });

  it('shows a meal name and a running total with two or more foods', async () => {
    const { user } = await setup();
    await fill(user, valid, 'g');
    await addAnother(user);
    expect(screen.queryByRole('textbox', { name: 'Meal name' })).toBeNull();

    await fill(user, { ...valid, name: 'Granola', kcal: '200', protein: '4' }, 'g');
    await addAnother(user);

    expect(screen.getByRole('textbox', { name: 'Meal name' })).toHaveValue('Greek yogurt, Granola');
    expect(screen.getByRole('group', { name: 'Meal total' })).toHaveTextContent('300 kcal');
  });

  it('saves every food, plus the fields, as one meal', async () => {
    const { user, services, onSaved } = await setup();
    await fill(user, valid, 'g');
    await addAnother(user);
    await fill(user, { ...valid, name: 'Granola', kcal: '200' }, 'g');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    const day = await services.entries.listByDay(today());
    expect(day).toHaveLength(1);
    expect(day[0]!.name).toBe('Greek yogurt, Granola');
    expect(day[0]!.items.map((i) => [i.name, i.source])).toEqual([
      ['Greek yogurt', 'manual'],
      ['Granola', 'manual'],
    ]);
  });

  it('saves the list alone when the fields are empty, with the name typed', async () => {
    const { user, services, onSaved } = await setup();
    await fill(user, valid, 'g');
    await addAnother(user);
    await fill(user, { ...valid, name: 'Granola' }, 'g');
    await addAnother(user);
    const name = screen.getByRole('textbox', { name: 'Meal name' });
    await user.clear(name);
    await user.type(name, 'Parfait');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [meal] = await services.entries.listByDay(today());
    expect(meal!.name).toBe('Parfait');
    expect(meal!.items).toHaveLength(2);
  });

  it('edits a listed food in its place, and removes one', async () => {
    const { user } = await setup();
    for (const food of ['Rice', 'Beans', 'Salsa']) {
      await fill(user, { ...valid, name: food }, 'g');
      await addAnother(user);
    }

    await user.click(screen.getByRole('button', { name: 'Edit Beans' }));
    expect(screen.getByLabelText(/food name/i)).toHaveValue('Beans');
    await fill(user, { name: 'Black beans' });
    await user.click(screen.getByRole('button', { name: 'Update food' }));
    await user.click(screen.getByRole('button', { name: 'Remove Salsa' }));

    expect(screen.getByRole('textbox', { name: 'Meal name' })).toHaveValue('Rice, Black beans');
  });

  it('refuses a 31st food', async () => {
    const { user } = await setup();
    for (let i = 0; i < 30; i++) {
      await fill(user, { ...valid, name: `Food ${i}` }, 'g');
      await addAnother(user);
    }
    await fill(user, { ...valid, name: 'One more' }, 'g');
    await addAnother(user);

    expect(screen.getByText('A meal can hold up to 30 foods.')).toBeInTheDocument();
    expect(screen.getByLabelText(/food name/i)).toHaveValue('One more');
  }, 60_000);
});
