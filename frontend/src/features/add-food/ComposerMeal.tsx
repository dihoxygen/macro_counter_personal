import { useRef, type KeyboardEvent } from 'react';
import { MEAL_CATEGORIES, MEAL_LABELS } from '../../domain/meals';
import type { MealCategory } from '../../domain/types';

interface Props {
  selected: MealCategory;
  onPick: (meal: MealCategory) => void;
}

const NEXT: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The composer's meal choice (feature 009, contracts §10): a radio group of four buttons, one stop for Tab, with
 * the arrow keys moving the selection as in any radio group.
 */
export function ComposerMeal({ selected, onPick }: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = NEXT[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const count = MEAL_CATEGORIES.length;
    const next = (MEAL_CATEGORIES.indexOf(selected) + step + count) % count;
    onPick(MEAL_CATEGORIES[next]!);
    buttons.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Meal"
      className="composer-meal"
      data-testid="composer-meal"
      onKeyDown={onKeyDown}
    >
      {MEAL_CATEGORIES.map((meal, index) => {
        const checked = meal === selected;
        return (
          <button
            key={meal}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            data-testid={`composer-meal-${meal}`}
            onClick={() => onPick(meal)}
          >
            {MEAL_LABELS[meal]}
          </button>
        );
      })}
    </div>
  );
}
