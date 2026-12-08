import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { CalorieBar } from '../../src/features/calories/CalorieBar';

// Feature 008, contracts/ui-calorie-goal.md "Calorie bar" (FR-007 – FR-013).
const region = () => screen.getByRole('region', { name: 'Calorie goal' });
const bar = () => within(region()).getByRole('progressbar', { name: 'Calories toward goal' });
const fill = () => region().querySelector<HTMLElement>('.calorie-bar-fill')!;
const pending = () => region().querySelector<HTMLElement>('.calorie-bar-pending');

describe('CalorieBar', () => {
  it('renders nothing without a goal', () => {
    const { container } = render(<CalorieBar loggedKcal={500} goalKcal={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('under the goal: logged of goal, the amount left and a matching fill', () => {
    render(<CalorieBar loggedKcal={1250} goalKcal={2000} />);

    expect(region()).toHaveTextContent('1,250 / 2,000 kcal');
    expect(region()).toHaveTextContent('750 kcal left');
    expect(fill().style.width).toBe('62.5%');
    expect(region()).not.toHaveClass('over');
  });

  it('nothing logged: an empty bar and the whole goal left', () => {
    render(<CalorieBar loggedKcal={0} goalKcal={2000} />);

    expect(region()).toHaveTextContent('0 / 2,000 kcal');
    expect(region()).toHaveTextContent('2,000 kcal left');
    expect(fill().style.width).toBe('0%');
  });

  it('exactly met: full, and says so', () => {
    render(<CalorieBar loggedKcal={2000} goalKcal={2000} />);

    expect(region()).toHaveTextContent('Goal met');
    expect(fill().style.width).toBe('100%');
    expect(region()).not.toHaveClass('over');
  });

  it('over the goal: full, marked over in style and words, not colour alone', () => {
    render(<CalorieBar loggedKcal={2200} goalKcal={2000} />);

    expect(region()).toHaveClass('over');
    expect(region()).toHaveTextContent('2,200 / 2,000 kcal');
    expect(region()).toHaveTextContent('200 kcal over');
    expect(fill().style.width).toBe('100%');
  });

  it('far over the goal: the bar never overflows', () => {
    render(<CalorieBar loggedKcal={6000} goalKcal={2000} />);

    expect(fill().style.width).toBe('100%');
    expect(region()).toHaveTextContent('4,000 kcal over');
  });

  it('pending calories show apart from logged and are not counted', () => {
    render(<CalorieBar loggedKcal={500} goalKcal={2000} pendingKcal={300} />);

    expect(region()).toHaveTextContent('+300 kcal pending');
    expect(region()).toHaveTextContent('1,500 kcal left');
    expect(fill().style.width).toBe('25%');
    expect(pending()!.style.width).toBe('15%');
    expect(bar()).toHaveAttribute('aria-valuenow', '500');
  });

  it.each([0, undefined])('shows no pending text or segment when pending is %s', (pendingKcal) => {
    render(<CalorieBar loggedKcal={500} goalKcal={2000} pendingKcal={pendingKcal} />);

    expect(screen.queryByText(/pending/)).not.toBeInTheDocument();
    expect(pending()).toBeNull();
  });

  it('is a labelled progress indicator for assistive technology', () => {
    render(<CalorieBar loggedKcal={2200} goalKcal={2000} />);

    expect(bar()).toHaveAttribute('aria-valuemin', '0');
    expect(bar()).toHaveAttribute('aria-valuemax', '2000');
    expect(bar()).toHaveAttribute('aria-valuenow', '2000');
    expect(bar()).toHaveAttribute('aria-valuetext', '2,200 of 2,000 kcal, 200 over');
  });

  it('describes progress under the goal in words too', () => {
    render(<CalorieBar loggedKcal={499.6} goalKcal={2150.5} />);

    expect(bar()).toHaveAttribute('aria-valuetext', '500 of 2,151 kcal, 1,651 left');
    expect(bar()).toHaveAttribute('aria-valuenow', '499.6');
  });

  it('takes no focus: it is not a control', () => {
    render(<CalorieBar loggedKcal={500} goalKcal={2000} />);

    expect(bar()).not.toHaveAttribute('tabindex');
    expect(within(region()).queryAllByRole('button')).toEqual([]);
  });
});
