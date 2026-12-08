import { type Page } from '@playwright/test';
import { expect, test } from './test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  banana,
  describeFood,
  estimate,
  liveTrackCount,
  mockApi,
  recordMediaStreams,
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

    // Describe and review on Today (feature 004), with a warning and the editor open.
    await describeFood(page, 'banana');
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

    await page
      .getByRole('region', { name: 'Log food' })
      .getByRole('button', { name: 'Photo' })
      .click();
    await expectTouchTargets(page, 'Composer / photo');
    await page.getByLabel('Existing photo file').setInputFiles(photo);
    await page.getByRole('img', { name: 'Selected photo' }).waitFor();
    await expectTouchTargets(page, 'Photo step (selected)');
    await page.getByRole('button', { name: 'Take photo' }).click();
    await page.getByLabel('Camera preview').waitFor();
    await expectTouchTargets(page, 'Photo step (live camera)');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect.poll(() => liveTrackCount(page)).toBe(0);
    await page.getByRole('button', { name: 'Manual' }).click();
    await expectTouchTargets(page, 'Composer / manual');
    await page.getByRole('button', { name: 'Describe' }).click();

    // Today with an entry, and the entry editor.
    await expectTouchTargets(page, 'Today (with entries)');
    await page
      .getByRole('list', { name: /entries/i })
      .getByRole('button', { name: /banana/i })
      .click();
    await expectTouchTargets(page, 'Entry editor');
    await page.getByRole('button', { name: /^delete$/i }).click();
    await expectTouchTargets(page, 'Entry editor / delete');
    await page.getByRole('button', { name: /keep/i }).click();
    await page.getByRole('button', { name: /^cancel$/i }).click();

    // Quick-pick re-log on Today (feature 004).
    await page
      .getByRole('group', { name: 'Recent foods' })
      .getByRole('button', { name: 'Banana' })
      .click();
    await expectTouchTargets(page, 'Today / quick-pick re-log');
    await page
      .getByRole('region', { name: 'Log food' })
      .getByRole('button', { name: 'Cancel' })
      .click();

    // Recent, history, goal.
    await page.getByRole('button', { name: 'More recent foods' }).click();
    await expectTouchTargets(page, 'Recent');
    await page
      .getByRole('list', { name: /recent foods/i })
      .getByRole('button', { name: /banana/i })
      .click();
    await expectTouchTargets(page, 'Recent / re-log');
    await page.getByRole('button', { name: /back to list/i }).click();
    await page.getByRole('button', { name: /← back/i }).click();

    await page.getByRole('button', { name: /previous days/i }).click();
    await expectTouchTargets(page, 'Previous days');
    await page.getByRole('button', { name: /← back/i }).click();

    await page.getByRole('button', { name: /set a protein goal/i }).click();
    await expectTouchTargets(page, 'Protein goal');
  });
});

/** Logs a meal of several foods from the manual form (feature 009), checking each view on the way if asked. */
async function logMeal(page: Page, foods: string[], check?: (view: string) => Promise<void>) {
  const box = page.getByRole('region', { name: 'Log food' });
  await box.getByRole('button', { name: 'Manual' }).click();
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
  await expect(page.getByRole('list', { name: /entries/i })).toContainText(foods.join(', '));
}

// Feature 009 T069: the meal views meet the same minimum.
test('the meal views meet the 44×44 px minimum', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await logMeal(page, ['Rice', 'Beans', 'Salsa'], (view) => expectTouchTargets(page, view));
  await expectTouchTargets(page, 'Today with recent meals');

  await page
    .getByRole('group', { name: 'Recent meals' })
    .getByRole('button', { name: /Rice, Beans, Salsa/ })
    .click();
  await expectTouchTargets(page, 'Re-add sheet');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page
    .getByRole('list', { name: /entries/i })
    .getByRole('button', { name: /Rice, Beans, Salsa/ })
    .click();
  await expectTouchTargets(page, 'Meal editor');
  await page.getByRole('button', { name: 'Edit Rice' }).click();
  await expectTouchTargets(page, 'Meal editor / editing a food');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Add food' }).click();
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
