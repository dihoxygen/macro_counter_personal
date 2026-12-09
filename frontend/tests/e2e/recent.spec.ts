import { expect, test } from './test';
import {
  banana,
  composer,
  describeFood,
  estimate,
  mockApi,
  openAdd,
  openFromMore,
  reviewCard,
  tab,
  total,
} from './helpers';

test.describe('Re-log a recent food (User Story 4; feature 010)', () => {
  test('V10: a food logged via AI is re-logged in 3 interactions: +, the meal, the shortcut', async ({
    page,
  }) => {
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
    await page.goto('/');

    // First log it through the AI, into Lunch.
    await describeFood(page, '1 medium banana', 'Lunch');
    await reviewCard(page).getByRole('button', { name: 'Confirm' }).click();
    await expect(total(page, 'Calories')).toContainText('105 kcal');

    // Re-log it, counting user actions (SC-002, constitution: ≤ 3).
    let interactions = 0;
    const act = async (fn: () => Promise<void>) => {
      interactions++;
      await fn();
    };
    await act(() => tab(page, 'Add food').click());
    await act(() => composer(page).getByRole('button', { name: /^Lunch/ }).click());
    await act(() =>
      composer(page)
        .getByRole('group', { name: 'Recent lunch' })
        .getByRole('button', { name: /Banana/ })
        .click(),
    );

    expect(interactions).toBe(3);
    await expect(page.getByRole('status').filter({ hasText: 'Added Banana to Lunch' })).toBeVisible();
    await expect(total(page, 'Calories')).toContainText('210 kcal');
    await expect(total(page, 'Protein')).toContainText('2.6 g');
  });

  test('Recent meals lets the amount change first, scaling the macros', async ({ page }) => {
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
    await page.goto('/');
    await describeFood(page, '1 medium banana', 'Lunch');
    await reviewCard(page).getByRole('button', { name: 'Confirm' }).click();

    const box = await openAdd(page, 'Recent meals', 'Lunch');
    await box.getByRole('list', { name: 'Recent lunch' }).getByRole('button', { name: /Banana/ }).click();
    const sheet = page.getByRole('region', { name: /^Re-add / });
    await sheet.getByLabel(/^Amount/).fill('59'); // half of 118 g
    await sheet.getByRole('button', { name: 'Log' }).click();

    await expect(total(page, 'Calories')).toContainText('158 kcal'); // 105 + 52.5
  });

  test('the full saved-food list stays reachable under More', async ({ page }) => {
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(banana) }) });
    await page.goto('/');
    await describeFood(page, '1 medium banana');
    await reviewCard(page).getByRole('button', { name: 'Confirm' }).click();

    await openFromMore(page, 'Recent foods');
    await page.getByRole('list', { name: /recent foods/i }).getByRole('button', { name: /banana/i }).click();
    await expect(page.getByRole('button', { name: 'Back to list' })).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: /^log$/i }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Log' })).toBeVisible();
    await expect(total(page, 'Calories')).toContainText('210 kcal');
  });
});
