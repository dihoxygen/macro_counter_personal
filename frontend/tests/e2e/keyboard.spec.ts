import { expect, test } from './test';
import { banana, composer, estimate, mockApi, reviewCard } from './helpers';

// Feature 004 User Story 4 (FR-015, SC-004): describe, review and confirm with the keyboard alone.
test('a described food can be logged without the mouse @desktop-only', async ({ page }) => {
  await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
  await page.goto('/');
  await expect(page.getByText(/nothing logged yet/i)).toBeVisible();

  const field = composer(page).getByLabel('What did you eat?');
  // A budget, not a requirement: header buttons and the goal prompts (protein and, since 008, calories) come first.
  for (let i = 0; i < 12 && !(await field.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(field).toBeFocused();
  await page.keyboard.type('banana');
  await page.keyboard.press('Enter');

  await expect(reviewCard(page)).toBeVisible();
  expect(await reviewCard(page).evaluate((card) => card.contains(document.activeElement))).toBe(
    true,
  );

  const confirm = reviewCard(page).getByRole('button', { name: 'Confirm' });
  for (let i = 0; i < 15 && !(await confirm.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('list', { name: /entries/i })).toContainText('Banana');
  await expect(field).toBeFocused();
});

// Feature 009 T086 (contracts §10): the composer's Meal is one Tab stop, and the arrows pick a meal.
test('the meal can be picked with the keyboard alone @desktop-only', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 8, 12, 0) });
  await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
  await page.goto('/');
  await expect(page.getByText(/nothing logged yet/i)).toBeVisible();

  const lunch = composer(page).getByRole('radio', { name: 'Lunch' });
  for (let i = 0; i < 12 && !(await lunch.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(lunch).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(composer(page).getByRole('radio', { name: 'Dinner' })).toBeFocused();
  await expect(composer(page).getByRole('radio', { name: 'Dinner' })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  const field = composer(page).getByLabel('What did you eat?');
  for (let i = 0; i < 6 && !(await field.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(field).toBeFocused();
  await page.keyboard.type('banana');
  await page.keyboard.press('Enter');
  await expect(reviewCard(page).getByRole('combobox', { name: 'Meal' })).toHaveValue('dinner');
});

// Feature 009 T069: a recent meal can be re-added with the keyboard alone.
test('a recent meal can be re-added without the mouse @desktop-only', async ({ page }) => {
  await mockApi(page, {
    text: (route) => route.fulfill({ json: estimate(banana, { ...banana, name: 'Apple' }) }),
  });
  await page.goto('/');
  await composer(page).getByLabel('What did you eat?').fill('banana and apple');
  await composer(page).getByLabel('What did you eat?').press('Enter');
  await reviewCard(page).getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('list', { name: /entries/i }).getByRole('button')).toHaveCount(1);

  const chip = composer(page)
    .getByRole('group', { name: 'Recent meals' })
    .getByRole('button', { name: /Banana, Apple/ });
  await chip.focus();
  await page.keyboard.press('Enter');
  const log = page.getByRole('button', { name: 'Log', exact: true });
  for (let i = 0; i < 12 && !(await log.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(log).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('list', { name: /entries/i }).getByRole('button')).toHaveCount(2);
});
