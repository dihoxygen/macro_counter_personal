import { type Page } from '@playwright/test';
import { expect, test } from './test';
import { banana, composer, describeFood, estimate, logManually, mockApi } from './helpers';

// Feature 009 User Story 5 (T081, contracts §10): the meal is chosen in the composer, before logging.
const meal = (page: Page, name: string) =>
  composer(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name });
const group = (page: Page, name: RegExp) =>
  page.getByRole('list', { name: /entries/i }).getByRole('heading', { name });

test.describe('Choose the meal before logging (User Story 5)', () => {
  test('at 3:30 pm Lunch is selected, and a described food lands in Lunch', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 15, 30) });
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
    await page.goto('/');

    await expect(meal(page, 'Lunch')).toHaveAttribute('aria-checked', 'true');
    await describeFood(page, 'a banana');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(group(page, /lunch/i)).toContainText('105');
  });

  test('after picking Dinner, a recent food lands in Dinner with no further choice', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 12, 0) });
    await mockApi(page);
    await page.goto('/');
    await logManually(page, {
      name: 'Skyr',
      amount: '150',
      kcal: '90',
      protein: '16',
      carbs: '6',
      fat: '0',
    });

    await meal(page, 'Dinner').click();
    await composer(page)
      .getByRole('group', { name: 'Recent foods' })
      .getByRole('button', { name: 'Skyr' })
      .click();
    await page.getByRole('button', { name: 'Log', exact: true }).click();

    await expect(group(page, /dinner/i)).toContainText('90');
    await expect(meal(page, 'Dinner')).toHaveAttribute('aria-checked', 'true');
  });

  test('with no pick, the selection moves to Dinner at 4 pm', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 8, 15, 59, 0) });
    await mockApi(page);
    await page.goto('/');
    await expect(meal(page, 'Lunch')).toHaveAttribute('aria-checked', 'true');

    await page.clock.fastForward('01:05');
    await expect(meal(page, 'Dinner')).toHaveAttribute('aria-checked', 'true');
  });

  test('all four fit on one row at 360 px, each at least 44 x 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mockApi(page);
    await page.goto('/');

    const boxes = await Promise.all(
      ['Breakfast', 'Lunch', 'Dinner', 'Snacks'].map(
        async (name) => (await meal(page, name).boundingBox())!,
      ),
    );
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeCloseTo(boxes[0]!.y, 0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});
