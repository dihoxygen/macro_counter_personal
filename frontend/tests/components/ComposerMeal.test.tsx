import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { MealCategory } from '../../src/domain/types';
import { ComposerMeal } from '../../src/features/add-food/ComposerMeal';

// Feature 009 T078 (contracts §10): the composer's Meal is a radio group, one Tab stop, moved with the arrows.

function Harness({ onPick }: { onPick: (meal: MealCategory) => void }) {
  const [selected, setSelected] = useState<MealCategory>('lunch');
  return (
    <>
      <button type="button">Before</button>
      <ComposerMeal
        selected={selected}
        onPick={(meal) => {
          onPick(meal);
          setSelected(meal);
        }}
      />
      <button type="button">After</button>
    </>
  );
}

function setup() {
  const user = userEvent.setup();
  const onPick = vi.fn();
  render(<Harness onPick={onPick} />);
  const group = screen.getByRole('radiogroup', { name: 'Meal' });
  return { user, onPick, group };
}

const checked = (group: HTMLElement) =>
  within(group)
    .getAllByRole('radio')
    .filter((radio) => radio.getAttribute('aria-checked') === 'true')
    .map((radio) => radio.textContent);

describe('ComposerMeal', () => {
  it('has four radios in order, exactly one checked', () => {
    const { group } = setup();
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks']);
    expect(checked(group)).toEqual(['Lunch']);
  });

  it('a click picks that meal', async () => {
    const { user, onPick, group } = setup();
    await user.click(within(group).getByRole('radio', { name: 'Snacks' }));
    expect(onPick).toHaveBeenCalledWith('snacks');
    expect(checked(group)).toEqual(['Snacks']);
  });

  it('arrow keys move the selection, wrapping round', async () => {
    const { user, onPick, group } = setup();
    within(group).getByRole('radio', { name: 'Lunch' }).focus();

    await user.keyboard('{ArrowRight}');
    expect(checked(group)).toEqual(['Dinner']);
    expect(within(group).getByRole('radio', { name: 'Dinner' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(checked(group)).toEqual(['Breakfast']);
    await user.keyboard('{ArrowLeft}');
    expect(checked(group)).toEqual(['Snacks']);
    await user.keyboard('{ArrowUp}');
    expect(onPick).toHaveBeenLastCalledWith('dinner');
  });

  it('Tab enters and leaves the group as one stop', async () => {
    const { user } = setup();
    screen.getByRole('button', { name: 'Before' }).focus();

    await user.tab();
    expect(screen.getByRole('radio', { name: 'Lunch' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('radio', { name: 'Lunch' })).toHaveFocus();
  });
});
