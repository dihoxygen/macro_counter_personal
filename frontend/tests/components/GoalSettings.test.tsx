import { describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GoalSettings } from '../../src/features/goal/GoalSettings';
import { createTestServices, renderWithServices } from './testServices';

const now = new Date(2026, 9, 8, 12, 0);

async function setup(existing?: number, existingKcal?: number) {
  const user = userEvent.setup();
  const services = await createTestServices({ now: () => now });
  if (existing !== undefined) await services.goals.setGoal('2026-10-01', existing);
  if (existingKcal !== undefined) await services.calorieGoals.setGoal('2026-10-01', existingKcal);
  const onSaved = vi.fn();
  await renderWithServices(<GoalSettings onSaved={onSaved} />, services);
  return { user, services, onSaved };
}

const proteinForm = async () => within(await screen.findByRole('form', { name: /protein goal/i }));
const calorieForm = async () => within(await screen.findByRole('form', { name: /calorie goal/i }));

describe('GoalSettings: protein', () => {
  it('sets a goal effective from today', async () => {
    const { user, services, onSaved } = await setup();
    const form = await proteinForm();
    await user.type(form.getByLabelText(/daily protein goal/i), '150');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.goals.listAll()).map((g) => [g.effectiveFrom, g.grams])).toEqual([['2026-10-08', 150]]);
  });

  it('shows the current goal and changes it from today forward', async () => {
    const { user, services, onSaved } = await setup(120);
    const form = await proteinForm();
    const input = form.getByLabelText(/daily protein goal/i);
    await vi.waitFor(() => expect(input).toHaveValue(120));
    await user.clear(input);
    await user.type(input, '160');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.goals.listAll()).map((g) => [g.effectiveFrom, g.grams])).toEqual([
      ['2026-10-01', 120],
      ['2026-10-08', 160],
    ]);
  });

  it('clears the goal from today forward', async () => {
    const { user, services, onSaved } = await setup(120);
    const form = await proteinForm();
    await user.click(await form.findByRole('button', { name: /clear goal/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.goals.listAll()).at(-1)).toMatchObject({ effectiveFrom: '2026-10-08', grams: null });
  });

  it('has no Clear button when no goal is set', async () => {
    await setup();
    const form = await proteinForm();
    expect(form.queryByRole('button', { name: /clear goal/i })).not.toBeInTheDocument();
  });

  it.each(['0', '-5', 'abc', ''])('rejects "%s" with a clear message and saves nothing', async (value) => {
    const { user, services, onSaved } = await setup();
    const form = await proteinForm();
    if (value) await user.type(form.getByLabelText(/daily protein goal/i), value);
    await user.click(form.getByRole('button', { name: /save/i }));

    expect(form.getByRole('alert')).toHaveTextContent('Enter a protein goal greater than 0 g');
    expect(onSaved).not.toHaveBeenCalled();
    expect(await services.goals.listAll()).toEqual([]);
  });
});

// Feature 008 (FR-001 – FR-004, contracts/ui-calorie-goal.md).
describe('GoalSettings: calories', () => {
  it('sets a calorie goal effective from today', async () => {
    const { user, services, onSaved } = await setup();
    const form = await calorieForm();
    await user.type(form.getByLabelText(/daily calorie goal/i), '2200');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.calorieGoals.listAll()).map((g) => [g.effectiveFrom, g.kcal])).toEqual([['2026-10-08', 2200]]);
  });

  it('accepts a decimal goal at full precision', async () => {
    const { user, services, onSaved } = await setup();
    const form = await calorieForm();
    await user.type(form.getByLabelText(/daily calorie goal/i), '2150.5');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.calorieGoals.listAll())[0]!.kcal).toBe(2150.5);
  });

  it('shows the current calorie goal and changes it from today forward, keeping earlier days', async () => {
    const { user, services, onSaved } = await setup(undefined, 2200);
    const form = await calorieForm();
    const input = form.getByLabelText(/daily calorie goal/i);
    await vi.waitFor(() => expect(input).toHaveValue(2200));
    await user.clear(input);
    await user.type(input, '2000');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.calorieGoals.listAll()).map((g) => [g.effectiveFrom, g.kcal])).toEqual([
      ['2026-10-01', 2200],
      ['2026-10-08', 2000],
    ]);
  });

  it.each(['0', '-5', '25000', '20000.01', 'abc', ''])(
    'rejects "%s" with a clear message and saves nothing',
    async (value) => {
      const { user, services, onSaved } = await setup();
      const form = await calorieForm();
      if (value) await user.type(form.getByLabelText(/daily calorie goal/i), value);
      await user.click(form.getByRole('button', { name: /save/i }));

      expect(form.getByRole('alert')).toHaveTextContent('Enter a calorie goal between 1 and 20,000 kcal');
      expect(onSaved).not.toHaveBeenCalled();
      expect(await services.calorieGoals.listAll()).toEqual([]);
    },
  );

  it('accepts the upper limit of 20,000 kcal', async () => {
    const { user, services, onSaved } = await setup();
    const form = await calorieForm();
    await user.type(form.getByLabelText(/daily calorie goal/i), '20000');
    await user.click(form.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.calorieGoals.listAll())[0]!.kcal).toBe(20000);
  });

  it('clears only the calorie goal', async () => {
    const { user, services, onSaved } = await setup(150, 2000);
    const form = await calorieForm();
    await user.click(await form.findByRole('button', { name: /clear goal/i }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await services.calorieGoals.listAll()).at(-1)).toMatchObject({ effectiveFrom: '2026-10-08', kcal: null });
    expect((await services.goals.listAll()).map((g) => g.grams)).toEqual([150]);
  });

  it('saving the protein goal never changes the calorie goal, and the reverse', async () => {
    const { user, services } = await setup(150, 2000);
    const protein = await proteinForm();
    const calories = await calorieForm();
    await vi.waitFor(() => expect(calories.getByLabelText(/daily calorie goal/i)).toHaveValue(2000));

    await user.clear(protein.getByLabelText(/daily protein goal/i));
    await user.type(protein.getByLabelText(/daily protein goal/i), '170');
    await user.click(protein.getByRole('button', { name: /save/i }));
    await vi.waitFor(async () => expect((await services.goals.listAll()).length).toBe(2));
    expect((await services.calorieGoals.listAll()).map((g) => g.kcal)).toEqual([2000]);

    await user.clear(calories.getByLabelText(/daily calorie goal/i));
    await user.type(calories.getByLabelText(/daily calorie goal/i), '1800');
    await user.click(calories.getByRole('button', { name: /save/i }));
    await vi.waitFor(async () => expect((await services.calorieGoals.listAll()).length).toBe(2));
    expect((await services.goals.listAll()).map((g) => g.grams)).toEqual([150, 170]);
  });

  it('shows a calorie goal that arrives from another device', async () => {
    const { services } = await setup();
    const form = await calorieForm();
    const input = form.getByLabelText(/daily calorie goal/i);
    expect(input).toHaveValue(null);

    await services.calorieGoals.setGoal('2026-10-08', 1900);
    act(() => services.changes.emit(new Set(['calorieGoal']), 'remote'));

    await vi.waitFor(() => expect(input).toHaveValue(1900));
  });
});
