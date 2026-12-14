import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './test';
import { banana, composer, entryRows, estimate, mockApi, reviewCard, tab } from './helpers';

// Feature 004 User Story 4 (FR-015, SC-004), laid out by 010: open the add box, describe, review and confirm with the
// keyboard alone.

/** Presses Tab until `target` has focus, within a budget. */
async function tabTo(page: Page, target: Locator, budget: number) {
  for (let i = 0; i < budget && !(await target.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('a weight can be logged, opened and changed without the mouse @desktop-only', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await tabTo(page, tab(page, 'Trends'), 8);
  await page.keyboard.press('Enter');

  const weight = page.getByRole('region', { name: 'Weight' });
  const field = weight.getByLabel("Today's weight");
  await tabTo(page, field, 10);
  await page.keyboard.type('177.3');
  await page.keyboard.press('Enter');
  await expect(weight.getByText('177.3 lb').first()).toBeVisible();

  const link = weight.getByRole('button', { name: /^weigh-ins/i });
  await link.focus();
  await page.keyboard.press('Enter');
  const row = page.getByRole('main').getByRole('button', { name: /^Today/ });
  await tabTo(page, row, 12);
  await page.keyboard.press('Enter');
  const editor = page.getByRole('group', { name: 'Edit weigh-in' });
  await tabTo(page, editor.getByLabel('Weight'), 4);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('176.9');
  await page.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect(row).toContainText('176.9 lb');
});

test('a described food can be logged without the mouse @desktop-only', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 8, 12, 0) });
  await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

  // The + is in the tab bar, which comes first.
  await tabTo(page, tab(page, 'Add food'), 8);
  await page.keyboard.press('Enter');
  await expect(composer(page)).toBeVisible();

  // Focus is in the box; the meals come after Close.
  const lunch = composer(page).getByRole('button', { name: /^Lunch/ });
  await tabTo(page, lunch, 6);
  await page.keyboard.press('Enter');
  const description = composer(page).getByRole('button', { name: 'Description', exact: true });
  await tabTo(page, description, 8);
  await page.keyboard.press('Enter');

  const field = composer(page).getByLabel('What did you eat?');
  await expect(field).toBeFocused();
  await page.keyboard.type('banana');
  await page.keyboard.press('Enter');

  await expect(reviewCard(page)).toBeVisible();
  expect(await reviewCard(page).evaluate((card) => card.contains(document.activeElement))).toBe(true);
  await tabTo(page, reviewCard(page).getByRole('button', { name: 'Confirm' }), 15);
  await page.keyboard.press('Enter');

  await expect(composer(page)).toBeHidden();
  await expect(page.getByRole('list', { name: 'Entries' })).toContainText('Banana');
  // Focus goes back to the + it was opened from.
  await expect(tab(page, 'Add food')).toBeFocused();
});

test('focus stays in the add box, and Escape returns it to the + @desktop-only', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await tab(page, 'Add food').focus();
  await page.keyboard.press('Enter');

  // Tabbing round the box never reaches the page behind it (past its end, focus leaves for the browser's own UI).
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const where = await composer(page).evaluate((box) => {
      const active = document.activeElement;
      return !active || active === document.body ? 'browser' : box.contains(active) ? 'box' : 'page';
    });
    expect(where).not.toBe('page');
  }
  await page.keyboard.press('Escape');
  await expect(composer(page)).toBeHidden();
  await expect(tab(page, 'Add food')).toBeFocused();
});

// Feature 009 T069, laid out by 010: a recent meal can be re-added with the keyboard alone.
test('a recent meal can be re-added without the mouse @desktop-only', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 8, 12, 0) });
  await mockApi(page, {
    text: (route) => route.fulfill({ json: estimate(banana, { ...banana, name: 'Apple' }) }),
  });
  await page.goto('/');
  await tab(page, 'Add food').click();
  await composer(page).getByRole('button', { name: /^Lunch/ }).click();
  await composer(page).getByRole('button', { name: 'Description', exact: true }).click();
  await composer(page).getByLabel('What did you eat?').fill('banana and apple');
  await composer(page).getByLabel('What did you eat?').press('Enter');
  await reviewCard(page).getByRole('button', { name: 'Confirm' }).click();
  await expect(entryRows(page)).toHaveCount(1);

  await tab(page, 'Add food').focus();
  await page.keyboard.press('Enter');
  await tabTo(page, composer(page).getByRole('button', { name: /^Lunch/ }), 6);
  await page.keyboard.press('Enter');
  const shortcut = composer(page)
    .getByRole('group', { name: 'Recent lunch' })
    .getByRole('button', { name: /Banana, Apple/ });
  await tabTo(page, shortcut, 6);
  await page.keyboard.press('Enter');

  await expect(entryRows(page)).toHaveCount(2);
});
