import { type Page } from '@playwright/test';
import { expect, test } from './test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  banana,
  composer,
  describeFood,
  entries,
  estimate,
  liveTrackCount,
  mockApi,
  openAdd,
  openFromMore,
  recordMediaStreams,
  tab,
} from './helpers';

const photo = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'meal-with-gps.jpg',
);

const MIN = 44;

/** Every visible button, link and form control must be at least 44×44 CSS px (Principle IV). */
async function expectTouchTargets(page: Page, view: string) {
  const small = await page.evaluate((min) => {
    const selector =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          what: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      })
      .filter((t) => t.width < min || t.height < min);
  }, MIN);
  expect(small, `targets smaller than ${MIN}px on ${view}`).toEqual([]);
}

// Touch targets are checked at the mobile viewport: the desktop project leaves this file out (playwright.config.ts).
test.describe('Touch targets', () => {
  test('every view meets the 44×44 px minimum', async ({ page, context }) => {
    await context.grantPermissions(['camera']);
    await recordMediaStreams(page);
    await mockApi(page, {
      text: (route) =>
        route.fulfill({
          json: estimate({
            ...banana,
            macros: { ...banana.macros, kcal: 300 },
            flags: ['calorie_macro_mismatch'],
          }),
        }),
    });
    await page.goto('/');
    await expectTouchTargets(page, 'Today (empty)');
    await tab(page, 'Log').click();
    await expectTouchTargets(page, 'Log (empty, with + Add per meal)');

    // The add box: meals, then methods.
    await tab(page, 'Add food').click();
    await expectTouchTargets(page, 'Add box / meals');
    await composer(page).getByRole('button', { name: /^Lunch/ }).click();
    await expectTouchTargets(page, 'Add box / methods');
    await composer(page).getByRole('button', { name: 'Close' }).click();

    // Describe and review, with a warning and the editor open.
    await describeFood(page, 'banana', 'Lunch');
    await page.getByRole('group', { name: 'Banana' }).waitFor();
    await expectTouchTargets(page, 'Review');
    await page.getByRole('button', { name: /edit/i }).click();
    await expectTouchTargets(page, 'Review / editing');
    await page.getByRole('button', { name: /done/i }).click();
    await page.getByRole('button', { name: /add item/i }).click();
    await expectTouchTargets(page, 'Review / add item');
    await page.getByRole('button', { name: /^cancel$/i }).click();
    await page.getByRole('button', { name: /yes, these values are right/i }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();

    const box = await openAdd(page, 'Photo', 'Lunch');
    await expectTouchTargets(page, 'Add box / photo sources');
    await page.getByLabel('Existing photo file').setInputFiles(photo);
    await page.getByRole('img', { name: 'Selected photo' }).waitFor();
    await expectTouchTargets(page, 'Photo step (selected, with notes)');
    await box.getByRole('button', { name: 'Remove photo' }).click();
    await box.getByRole('button', { name: 'Camera' }).click();
    await page.getByLabel('Camera preview').waitFor();
    await expectTouchTargets(page, 'Photo step (live camera)');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(() => liveTrackCount(page)).toBe(0);
    await box.getByRole('button', { name: 'Back' }).click();
    await box.getByRole('button', { name: 'Manual', exact: true }).click();
    await expectTouchTargets(page, 'Add box / manual');
    await box.getByRole('button', { name: 'Back' }).click();
    await box.getByRole('button', { name: 'Description', exact: true }).click();
    await expectTouchTargets(page, 'Add box / description');
    await box.getByRole('button', { name: 'Back' }).click();
    await box.getByRole('button', { name: 'Recent meals', exact: true }).click();
    await expectTouchTargets(page, 'Add box / recent meals');
    await box.getByRole('list', { name: 'Recent lunch' }).getByRole('button', { name: /banana/i }).click();
    await expectTouchTargets(page, 'Add box / re-add');
    await box.getByRole('button', { name: 'Cancel' }).click();
    await box.getByRole('button', { name: 'Close' }).click();

    // The Log tab with an entry, and the entry editor.
    await tab(page, 'Log').click();
    await expectTouchTargets(page, 'Log (with entries)');
    await entries(page).getByRole('button', { name: /banana/i }).click();
    await expectTouchTargets(page, 'Entry editor');
    await page.getByRole('button', { name: /^delete$/i }).click();
    await expectTouchTargets(page, 'Entry editor / delete');
    await page.getByRole('button', { name: /keep/i }).click();
    await page.getByRole('button', { name: /^cancel$/i }).click();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expectTouchTargets(page, 'Log / an earlier day');

    // One-tap re-log, and its Undo.
    await tab(page, 'Add food').click();
    await composer(page).getByRole('button', { name: /^Lunch/ }).click();
    await composer(page).getByRole('group', { name: 'Recent lunch' }).getByRole('button', { name: /banana/i }).click();
    await expectTouchTargets(page, 'Toast with Undo');

    // Trends, More and the screens under it.
    await tab(page, 'Trends').click();
    await expectTouchTargets(page, 'Trends');
    // The Weight card with a weigh-in, then the Weigh-ins screen with its editor open (feature 011).
    const weight = page.getByRole('region', { name: 'Weight' });
    await weight.getByLabel("Today's weight").fill('177.3');
    await weight.getByRole('button', { name: 'Save' }).click();
    await expect(weight.getByRole('button', { name: /^weigh-ins/i })).toBeVisible();
    await expectTouchTargets(page, 'Trends / Weight card');
    await weight.getByRole('button', { name: /^weigh-ins/i }).click();
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Today/ })
      .click();
    await expect(page.getByRole('group', { name: 'Edit weigh-in' })).toBeVisible();
    await expectTouchTargets(page, 'Weigh-ins / editor');
    await tab(page, 'More').click();
    await expectTouchTargets(page, 'More');
    await openFromMore(page, 'Recent foods');
    await expectTouchTargets(page, 'Recent foods');
    await page
      .getByRole('list', { name: /recent foods/i })
      .getByRole('button', { name: /banana/i })
      .click();
    await expectTouchTargets(page, 'Recent foods / re-log');
    await page.getByRole('button', { name: /back to list/i }).click();
    await page.getByRole('button', { name: /← back/i }).click();

    await tab(page, 'Today').click();
    await page.getByRole('button', { name: /set a protein goal/i }).click();
    await expectTouchTargets(page, 'Goals');
  });
});

/** Logs a meal of several foods from the manual form (feature 009), checking each view on the way if asked. */
async function logMeal(page: Page, foods: string[], check?: (view: string) => Promise<void>) {
  const box = await openAdd(page, 'Manual', 'Lunch');
  for (const [index, name] of foods.entries()) {
    await box.getByLabel('Food name').fill(name);
    await box.getByLabel('Amount').fill('100');
    await box.getByLabel('Calories (kcal)').fill('100');
    await box.getByLabel('Protein (g)').fill('5');
    await box.getByLabel('Carbs (g)').fill('16');
    await box.getByLabel('Fat (g)').fill('2');
    if (index < foods.length - 1)
      await box.getByRole('button', { name: 'Add another food' }).click();
    if (index === 1) await check?.('Manual / food list');
  }
  await box.getByRole('button', { name: /^save$/i }).click();
  await expect(entries(page)).toContainText(foods.join(', '));
}

// Feature 009 T069: the meal views meet the same minimum.
test('the meal views meet the 44×44 px minimum', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await logMeal(page, ['Rice', 'Beans', 'Salsa'], (view) => expectTouchTargets(page, view));
  await expectTouchTargets(page, 'Log with a meal');

  const box = await openAdd(page, 'Recent meals', 'Lunch');
  await box
    .getByRole('list', { name: 'Recent lunch' })
    .getByRole('button', { name: /Rice, Beans, Salsa/ })
    .click();
  await expectTouchTargets(page, 'Re-add sheet');
  await box.getByRole('button', { name: 'Cancel' }).click();
  await box.getByRole('button', { name: 'Close' }).click();

  await entries(page)
    .getByRole('button', { name: /Rice, Beans, Salsa/ })
    .click();
  await expectTouchTargets(page, 'Meal editor');
  await page.getByRole('button', { name: 'Edit Rice' }).click();
  await expectTouchTargets(page, 'Meal editor / editing a food');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Add food' }).click();
  await expectTouchTargets(page, 'Meal editor / add food');
  await page
    .getByRole('group', { name: 'New food' })
    .getByRole('button', { name: 'Cancel' })
    .click();
  for (const name of ['Rice', 'Beans'])
    await page.getByRole('button', { name: `Remove ${name}` }).click();
  await page.getByRole('button', { name: 'Remove Salsa' }).click();
  await expectTouchTargets(page, 'Meal editor / delete the whole entry');
});
