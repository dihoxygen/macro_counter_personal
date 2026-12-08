import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { logManually, mockApi } from './helpers';

// Feature 008 (US1, US2): a calorie goal, and its bar pinned to the top of every screen. Runs at 1280 px and 360 px.

const calorieBar = (page: Page) => page.getByRole('region', { name: 'Calorie goal' });

async function setCalorieGoal(page: Page, kcal: string) {
  await page.getByRole('button', { name: 'Goal settings' }).click();
  const form = page.getByRole('form', { name: /calorie goal/i });
  await form.getByLabel(/daily calorie goal/i).fill(kcal);
  await form.getByRole('button', { name: /save/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

async function food(page: Page, name: string, kcal: string) {
  await logManually(page, { name, amount: '100', kcal, protein: '10', carbs: '10', fat: '5' });
}

async function expectAtTopWithNoSidewaysScroll(page: Page) {
  const box = await calorieBar(page).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeLessThan(8);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe('Calorie goal and the pinned bar (feature 008)', () => {
  test('set a goal, follow it on every screen, go over, then clear it', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');

    // No goal yet: no bar, and Today offers to set one.
    await expect(page.getByRole('button', { name: /set a calorie goal/i })).toBeVisible();
    await expect(calorieBar(page)).toHaveCount(0);

    await setCalorieGoal(page, '2000');
    await expect(calorieBar(page)).toContainText('0 / 2,000 kcal');
    await expect(calorieBar(page)).toContainText('2,000 kcal left');

    await food(page, 'Oats', '500');
    await expect(calorieBar(page)).toContainText('500 / 2,000 kcal');
    await expect(calorieBar(page)).toContainText('1,500 kcal left');
    await expectAtTopWithNoSidewaysScroll(page);

    for (const [button, heading] of [
      ['Previous days', 'Previous days'],
      ['Trends', 'Trends'],
      ['Goal settings', 'Goals'],
      ['Account', 'Account'],
    ] as const) {
      await page.getByRole('button', { name: button }).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(calorieBar(page)).toContainText('500 / 2,000 kcal');
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(calorieBar(page)).toBeInViewport();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('button', { name: /back/i }).click();
    }

    // A long day on Today: the bar stays in view while scrolling.
    for (let i = 0; i < 6; i++) await food(page, `Snack ${i}`, '200');
    await expect(calorieBar(page)).toContainText('1,700 / 2,000 kcal');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(calorieBar(page)).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));

    await food(page, 'Dinner', '500');
    await expect(calorieBar(page)).toContainText('2,200 / 2,000 kcal');
    await expect(calorieBar(page)).toContainText('200 kcal over');
    await expect(calorieBar(page)).toHaveClass(/over/);
    await expectAtTopWithNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'Goal settings' }).click();
    await page.getByRole('form', { name: /calorie goal/i }).getByRole('button', { name: /clear goal/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(calorieBar(page)).toHaveCount(0);
  });

  test('out-of-range goals are refused with a message', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Goal settings' }).click();
    const form = page.getByRole('form', { name: /calorie goal/i });

    for (const value of ['0', '25000']) {
      await form.getByLabel(/daily calorie goal/i).fill(value);
      await form.getByRole('button', { name: /save/i }).click();
      await expect(form.getByRole('alert')).toHaveText('Enter a calorie goal between 1 and 20,000 kcal');
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Goals' })).toBeVisible();
  });
});
