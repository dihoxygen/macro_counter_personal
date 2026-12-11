import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../src/App';
import { daysBefore, toDayKey } from '../../src/domain/days';
import type { NewEntry } from '../../src/data/repositories';
import type { MealCategory } from '../../src/domain/types';
import { renderWithServices } from './testServices';
import { bananaItem, estimateOf } from './fixtures';

// Interface cleanup (010): a fixed app frame with a tab bar; adding food lives behind +, meal first, then method.

const today = () => toDayKey(new Date());

const food = (
  name: string,
  mealCategory: MealCategory | null,
  dayKey = today(),
  kcal = 100,
): NewEntry => ({
  dayKey,
  loggedAt: new Date().toISOString(),
  name,
  mealCategory: mealCategory as MealCategory,
  items: [
    {
      name,
      quantity: { amount: 1, unit: 'serving' },
      macros: { kcal, proteinG: 10, carbsG: 10, fatG: 1 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
});

async function setup(entries: NewEntry[] = [], overrides = {}) {
  const user = userEvent.setup();
  const rendered = await renderWithServices(<App />, overrides);
  for (const entry of entries) await rendered.services.entries.create(entry);
  await screen.findByRole('heading', { level: 1, name: 'Today' });
  return { user, ...rendered };
}

const dialog = () => screen.getByRole('dialog', { name: 'Add food' });

async function openAdd(user: ReturnType<typeof userEvent.setup>, meal?: string) {
  await user.click(screen.getByRole('button', { name: 'Add food' }));
  if (meal) await user.click(within(dialog()).getByRole('button', { name: new RegExp(`^${meal}`) }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App frame', () => {
  it('has a tab bar with Today, Log, Trends, More and an Add food button', async () => {
    await setup();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const name of ['Today', 'Log', 'Trends', 'More', 'Add food'])
      expect(within(nav).getByRole('button', { name })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the add box out of sight until + is pressed', async () => {
    const { user } = await setup();
    expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument();
    await openAdd(user);
    expect(within(dialog()).getByRole('heading', { name: 'Add to which meal?' })).toBeInTheDocument();
  });

  it('switches tabs, and More leads to Goals and back', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Log' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Log' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Goals' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Goals' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'More' })).toBeInTheDocument();
  });

  it('shows calorie and protein progress bars on every tab once goals are set', async () => {
    const { user, services } = await setup();
    await services.goals.setGoal(today(), 140);
    await services.calorieGoals.setGoal(today(), 2000);
    expect(await screen.findByRole('progressbar', { name: 'Calories toward goal' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Protein toward goal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Log' }));
    expect(screen.getByRole('progressbar', { name: 'Calories toward goal' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Protein toward goal' })).toBeInTheDocument();
  });

  it('offers to set each goal when there is none', async () => {
    await setup();
    expect(await screen.findByRole('button', { name: 'Set a calorie goal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set a protein goal' })).toBeInTheDocument();
  });
});

describe('Add box: meal, then method', () => {
  it('lists the four meals, then the four ways to add', async () => {
    const { user } = await setup();
    await openAdd(user);
    for (const meal of ['Breakfast', 'Lunch', 'Dinner', 'Snacks'])
      expect(within(dialog()).getByRole('button', { name: new RegExp(`^${meal}`) })).toBeInTheDocument();

    await user.click(within(dialog()).getByRole('button', { name: /^Dinner/ }));
    expect(within(dialog()).getByRole('heading', { name: 'Add to Dinner' })).toBeInTheDocument();
    for (const name of ['Recent meals', 'Photo', 'Description', 'Manual'])
      expect(within(dialog()).getByRole('button', { name })).toBeInTheDocument();
  });

  it('makes the page behind the open box inert, so focus stays in the box', async () => {
    const { user } = await setup();
    await openAdd(user);
    expect(screen.getByRole('navigation', { name: 'Main', hidden: true })).toHaveAttribute('inert');
    expect(document.querySelector('.app-main')).toHaveAttribute('inert');
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveAttribute('inert');
    expect(document.querySelector('.app-main')).not.toHaveAttribute('inert');
  });

  it('Escape closes the box even when focus has fallen back to the page', async () => {
    const { user } = await setup();
    await openAdd(user, 'Lunch');
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument();
  });

  it('Back returns to the meals, and Close hides the box', async () => {
    const { user } = await setup();
    await openAdd(user, 'Lunch');
    await user.click(within(dialog()).getByRole('button', { name: 'Back' }));
    expect(within(dialog()).getByRole('heading', { name: 'Add to which meal?' })).toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument();
  });

  it('logs a recent food of that meal in one tap, with Undo', async () => {
    const yesterday = daysBefore(today(), 1);
    const { user, services } = await setup([
      food('Soup', 'lunch', yesterday),
      food('Oats', 'breakfast', yesterday),
    ]);
    await openAdd(user, 'Lunch');
    const shortcuts = await within(dialog()).findByRole('group', { name: 'Recent lunch' });
    expect(within(shortcuts).queryByRole('button', { name: /Oats/ })).not.toBeInTheDocument();

    await user.click(within(shortcuts).getByRole('button', { name: /Soup/ }));

    expect(await screen.findByRole('status')).toHaveTextContent('Added Soup to Lunch');
    expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument();
    const logged = await services.entries.listByDay(today());
    expect(logged.map((e) => [e.name, e.mealCategory])).toEqual([['Soup', 'lunch']]);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => expect(await services.entries.listByDay(today())).toEqual([]));
  });

  it('Recent meals lists everything recent for that meal and re-adds the one picked', async () => {
    const yesterday = daysBefore(today(), 1);
    const { user, services } = await setup([
      food('Soup', 'lunch', yesterday),
      food('Salad', 'lunch', yesterday),
      food('Oats', 'breakfast', yesterday),
    ]);
    await openAdd(user, 'Lunch');
    await user.click(within(dialog()).getByRole('button', { name: 'Recent meals' }));
    expect(within(dialog()).getByRole('heading', { name: 'Recent lunch' })).toBeInTheDocument();
    const list = await within(dialog()).findByRole('list', { name: 'Recent lunch' });
    const listed = within(list).getAllByRole('button').map((b) => b.textContent);
    expect(listed).toHaveLength(2);
    expect(listed).toEqual(expect.arrayContaining([expect.stringContaining('Salad'), expect.stringContaining('Soup')]));

    await user.click(within(list).getByRole('button', { name: /Soup/ }));
    await user.click(await within(dialog()).findByRole('button', { name: 'Log' }));

    await vi.waitFor(async () =>
      expect((await services.entries.listByDay(today())).map((e) => e.name)).toEqual(['Soup']),
    );
    expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument();
  });

  it('Description estimates, and Confirm logs to that meal and shows the Log tab', async () => {
    const { user, services } = await setup([], {
      estimateFromText: vi.fn(async () => estimateOf(bananaItem)),
    });
    await openAdd(user, 'Snacks');
    await user.click(within(dialog()).getByRole('button', { name: 'Description' }));
    expect(within(dialog()).getByRole('heading', { name: 'Describe your snacks' })).toBeInTheDocument();
    await user.type(within(dialog()).getByLabelText('What did you eat?'), 'a banana{Enter}');
    await user.click(await within(dialog()).findByRole('button', { name: 'Confirm' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Log' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Added to Snacks');
    const logged = await services.entries.listByDay(today());
    expect(logged.map((e) => [e.name, e.mealCategory])).toEqual([['Banana', 'snacks']]);
  });

  it('Manual adds to the chosen meal', async () => {
    const { user } = await setup();
    await openAdd(user, 'Breakfast');
    await user.click(within(dialog()).getByRole('button', { name: 'Manual' }));
    expect(within(dialog()).getByRole('heading', { name: 'Enter manually' })).toBeInTheDocument();
    expect(within(dialog()).getByLabelText(/name/i)).toBeInTheDocument();
  });
});

describe('Add box: photo', () => {
  it('on a desktop offers Camera and Browse files', async () => {
    const { user } = await setup();
    await openAdd(user, 'Lunch');
    await user.click(within(dialog()).getByRole('button', { name: 'Photo' }));
    expect(within(dialog()).getByRole('heading', { name: 'Add a photo' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Camera' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Browse files' })).toBeInTheDocument();
    expect(within(dialog()).queryByRole('button', { name: 'Files' })).not.toBeInTheDocument();
  });

  it('on a phone offers Camera, Choose an existing photo and Files', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: query === '(pointer: coarse)', media: query, addEventListener() {}, removeEventListener() {} })),
    );
    const { user } = await setup();
    await openAdd(user, 'Lunch');
    await user.click(within(dialog()).getByRole('button', { name: 'Photo' }));
    for (const name of ['Camera', 'Choose an existing photo', 'Files'])
      expect(within(dialog()).getByRole('button', { name })).toBeInTheDocument();
  });

  it('shows the notes field only once a photo is chosen', async () => {
    const { user } = await setup();
    await openAdd(user, 'Lunch');
    await user.click(within(dialog()).getByRole('button', { name: 'Photo' }));
    expect(within(dialog()).queryByLabelText(/notes for the estimate/i)).not.toBeInTheDocument();

    const file = new File(['x'], 'plate.jpg', { type: 'image/jpeg' });
    await user.upload(within(dialog()).getByLabelText('Existing photo file'), file);

    expect(await within(dialog()).findByLabelText(/notes for the estimate/i)).toBeInTheDocument();
    expect(within(dialog()).getByRole('heading', { name: 'Anything Claude should know?' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Estimate' })).toBeInTheDocument();
  });
});

describe('Log tab', () => {
  it('groups the day by meal, keeps empty meals with an Add button, and lists Uncategorized last', async () => {
    const { user } = await setup([food('Soup', 'lunch'), food('Leftovers', null)]);
    await user.click(screen.getByRole('button', { name: 'Log' }));
    const list = await screen.findByRole('list', { name: 'Entries' });
    const headings = within(list).getAllByRole('heading', { level: 3 }).map((h) => h.firstChild?.textContent);
    expect(headings).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Uncategorized']);
    expect(await within(list).findByText('Soup')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Add to Dinner' }));
    expect(within(dialog()).getByRole('heading', { name: 'Add to Dinner' })).toBeInTheDocument();
  });

  it('switches to earlier days, but not past today', async () => {
    const { user } = await setup([food('Old soup', 'lunch', daysBefore(today(), 1))]);
    await user.click(screen.getByRole('button', { name: 'Log' }));
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Old soup')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to Dinner' })).not.toBeInTheDocument();
  });
});

describe('Today tab', () => {
  it("summarises each meal and opens it in place", async () => {
    const { user } = await setup([food('Soup', 'lunch', today(), 320)]);
    const meals = screen.getByRole('list', { name: 'Meals today' });
    const lunch = await within(meals).findByRole('button', { name: /Lunch.*320 kcal/ });
    await user.click(lunch);
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(within(meals).getByRole('button', { name: /^Soup/ })).toBeInTheDocument();

    await user.click(within(meals).getByRole('button', { name: '+ Add to Lunch' }));
    expect(within(dialog()).getByRole('heading', { name: 'Add to Lunch' })).toBeInTheDocument();
  });

  it('closes an editor left open here when the Log changes that entry, so old values are not saved back', async () => {
    const { user } = await setup([food('Soup', 'lunch', today(), 320)]);
    const meals = screen.getByRole('list', { name: 'Meals today' });
    await user.click(await within(meals).findByRole('button', { name: /Lunch.*320 kcal/ }));
    await user.click(within(meals).getByRole('button', { name: /^Soup/ }));
    expect(within(meals).getByRole('form', { name: 'Edit Soup' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Log' }));
    const log = await screen.findByRole('list', { name: 'Entries' });
    await user.click(within(log).getByRole('button', { name: /^Soup/ }));
    const name = within(log).getByLabelText('Food name');
    await user.clear(name);
    await user.type(name, 'Stew');
    await user.click(within(log).getByRole('button', { name: 'Save' }));
    await within(log).findByRole('button', { name: /^Stew/ });

    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(await within(meals).findByRole('button', { name: /^Stew/ })).toBeInTheDocument();
    expect(within(meals).queryByRole('form')).not.toBeInTheDocument();
  });
});

describe('An entry opened in place', () => {
  const openSoup = async () => {
    const context = await setup([food('Soup', 'lunch', today(), 320), food('Bread', 'lunch', today(), 90)]);
    await context.user.click(screen.getByRole('button', { name: 'Log' }));
    const log = await screen.findByRole('list', { name: 'Entries' });
    const row = await within(log).findByRole('button', { name: /^Soup/ });
    await context.user.click(row);
    return { ...context, log, row };
  };

  it('shows its editor under its own row, and only one at a time', async () => {
    const { user, log, row } = await openSoup();
    expect(within(row.closest('li')!).getByRole('form', { name: 'Edit Soup' })).toBeInTheDocument();

    const bread = within(log).getByRole('button', { name: /^Bread/ });
    await user.click(bread);
    expect(within(bread.closest('li')!).getByRole('form', { name: 'Edit Bread' })).toBeInTheDocument();
    expect(within(log).getAllByRole('form')).toHaveLength(1);
  });

  it('closes on a second tap, or on Cancel with focus back on the row', async () => {
    const { user, log, row } = await openSoup();
    await user.click(row);
    expect(within(log).queryByRole('form')).not.toBeInTheDocument();

    await user.click(row);
    await user.click(within(log).getByRole('button', { name: 'Cancel' }));
    expect(within(log).queryByRole('form')).not.toBeInTheDocument();
    expect(row).toHaveFocus();
  });

  it('Add again logs a copy to the same meal, with Undo', async () => {
    const { user, log } = await openSoup();
    await user.click(within(log).getByRole('button', { name: 'Add again' }));
    expect(await screen.findByText('Added again to Lunch')).toBeInTheDocument();
    await vi.waitFor(() => expect(within(log).getAllByRole('button', { name: /^Soup/ })).toHaveLength(2));
    expect(within(log).queryByRole('form')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(() => expect(within(log).getAllByRole('button', { name: /^Soup/ })).toHaveLength(1));
  });

  it('Add again leaves unsaved edits open', async () => {
    const { user, log } = await openSoup();
    const name = within(log).getByLabelText('Food name');
    await user.clear(name);
    await user.type(name, 'Half-typed');
    await user.click(within(log).getByRole('button', { name: 'Add again' }));
    await screen.findByText('Added again to Lunch');
    expect(within(log).getByLabelText('Food name')).toHaveValue('Half-typed');
  });
});
