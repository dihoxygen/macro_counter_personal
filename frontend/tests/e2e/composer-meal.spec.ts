import { type Page } from '@playwright/test';
import { expect, test } from './test';
import {
  banana,
  composer,
  describeFood,
  entries,
  estimate,
  logManually,
  mockApi,
  tab,
} from './helpers';

// Feature 009 User Story 5, laid out by 010: the add box asks for the meal first, suggesting the one for the time.
const mealChoice = (page: Page, name: string) =>
  composer(page).getByRole('button', { name: new RegExp(`^${name}`) });
const group = (page: Page, name: RegExp) => entries(page).getByRole('heading', { name });

test.describe('Choose the meal before logging (User Story 5)', () => {
  test('at 3:30 pm Lunch is suggested, and a described food lands in Lunch', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 15, 30) });
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
    await page.goto('/');

    await tab(page, 'Add food').click();
    await expect(composer(page).getByRole('heading', { name: 'Add to which meal?' })).toBeVisible();
    await expect(mealChoice(page, 'Lunch')).toHaveClass(/suggested/);
    await expect(mealChoice(page, 'Lunch')).toContainText('Now');
    await composer(page).getByRole('button', { name: 'Close' }).click();

    await describeFood(page, 'a banana');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(group(page, /lunch/i)).toContainText('105');
  });

  test('a recent food picked under Dinner lands in Dinner with one tap, and Undo takes it back', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 12, 0) });
    await mockApi(page);
    await page.goto('/');
    const skyr = { name: 'Skyr', amount: '150', kcal: '90', protein: '16', carbs: '6', fat: '0' };
    await logManually(page, skyr, 'Dinner');
    await expect(group(page, /dinner/i)).toContainText('90');

    // + → Dinner → the shortcut: three taps (constitution: re-log in ≤ 3 interactions).
    await tab(page, 'Add food').click();
    await mealChoice(page, 'Dinner').click();
    await composer(page)
      .getByRole('group', { name: 'Recent dinner' })
      .getByRole('button', { name: /Skyr/ })
      .click();

    await expect(composer(page)).toBeHidden();
    const toast = page.getByRole('status').filter({ hasText: 'Added Skyr to Dinner' });
    await expect(toast).toBeVisible();
    await expect(group(page, /dinner/i)).toContainText('180');

    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(group(page, /dinner/i)).toContainText('90');
  });

  test('with the box closed, the suggestion moves to Dinner at 4 pm', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 15, 59, 0) });
    await mockApi(page);
    await page.goto('/');
    await tab(page, 'Add food').click();
    await expect(mealChoice(page, 'Lunch')).toHaveClass(/suggested/);
    await composer(page).getByRole('button', { name: 'Close' }).click();

    await page.clock.fastForward('01:05');
    await tab(page, 'Add food').click();
    await expect(mealChoice(page, 'Dinner')).toHaveClass(/suggested/);
  });

  test('the four meals fit the box at 360 px, each at least 44 x 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mockApi(page);
    await page.goto('/');
    await tab(page, 'Add food').click();

    for (const name of ['Breakfast', 'Lunch', 'Dinner', 'Snacks']) {
      const box = (await mealChoice(page, name).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      expect(box.y + box.height).toBeLessThanOrEqual(740);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});
