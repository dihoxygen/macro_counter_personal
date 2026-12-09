import { type Page } from '@playwright/test';
import { expect, test } from './test';
import {
  composer,
  describeFood,
  egg,
  entries,
  entryRows,
  estimate,
  mockApi,
  openAdd,
  reviewCard,
  tab,
  toast,
  total,
} from './helpers';

// Feature 009 User Story 1: one logging action is one meal, however many foods it holds.

test.describe('One meal per logging action (User Story 1)', () => {
  test('chips, dip and a ham sandwich confirmed in Lunch are one row, also after a reload', async ({
    page,
  }) => {
    const food = (name: string, kcal: number, proteinG: number) => ({
      name,
      portion: { amount: 100, unit: 'g' },
      portionDescription: '',
      macros: { kcal, proteinG, carbsG: 10, fatG: 5 },
      flags: [] as string[],
    });
    const lunch = [food('Chips', 150, 2), food('Dip', 60, 1), food('Ham sandwich', 330, 9)];
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(...lunch) }) });
    await page.goto('/');
    await expect(total(page, 'Calories')).toContainText('0 kcal');
    await describeFood(page, 'chips, dip and a ham sandwich', 'Lunch');

    await expect(reviewCard(page).getByRole('combobox', { name: 'Meal' })).toHaveCount(1);
    await expect(reviewCard(page).getByRole('textbox', { name: 'Meal name' })).toHaveValue(
      'Chips, Dip, Ham sandwich',
    );
    await reviewCard(page).getByRole('combobox', { name: 'Meal' }).selectOption('lunch');
    await page.getByRole('button', { name: 'Confirm' }).click();

    const rows = entryRows(page);
    const oneMealRow = async () => {
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Chips, Dip, Ham sandwich');
      await expect(rows.first()).toContainText('540 kcal');
      await expect(rows.first()).toContainText('3 foods');
      await expect(entries(page).getByRole('heading', { name: /lunch/i })).toContainText('540');
      await expect(total(page, 'Calories')).toContainText('540 kcal');
      await expect(total(page, 'Protein')).toContainText('12 g');
    };
    await oneMealRow();

    await rows.first().click();
    await expect(
      page.getByRole('list', { name: 'Foods in this meal' }).getByRole('listitem'),
    ).toHaveCount(3);
    await expect(page.getByRole('group', { name: 'Meal total' })).toContainText('540 kcal');

    await page.reload();
    await tab(page, 'Log').click();
    await oneMealRow();
  });

  test('a renamed two-food estimate keeps the typed name', async ({ page }) => {
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(egg, toast) }) });
    await page.goto('/');
    await describeFood(page, 'eggs and toast');
    await reviewCard(page).getByRole('textbox', { name: 'Meal name' }).fill('Breakfast plate');
    await page.getByRole('button', { name: 'Confirm' }).click();

    await expect(entryRows(page)).toHaveCount(1);
    await expect(entryRows(page).first()).toContainText('Breakfast plate');
    await expect(total(page, 'Calories')).toContainText('253 kcal');
  });

  test('two manual foods saved together are one meal', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    const box = await openAdd(page, 'Manual');

    const fill = async (name: string, kcal: string) => {
      await box.getByLabel('Food name').fill(name);
      await box.getByLabel('Amount').fill('100');
      await box.getByLabel('Calories (kcal)').fill(kcal);
      await box.getByLabel('Protein (g)').fill('5');
      await box.getByLabel('Carbs (g)').fill('10');
      await box.getByLabel('Fat (g)').fill('2');
    };
    await fill('Rice', '130');
    await box.getByRole('button', { name: 'Add another food' }).click();
    await fill('Beans', '120');
    await box.getByRole('button', { name: /^save$/i }).click();

    const rows = entryRows(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Rice, Beans');
    await expect(rows.first()).toContainText('250 kcal');
    await expect(total(page, 'Calories')).toContainText('250 kcal');
  });
});

// Feature 009 User Story 2 (T050), laid out by 010: re-add a recent meal as a new entry with no AI request, in 3 taps
// (+, the meal, the shortcut) or through Recent meals when it needs changing first.
test.describe('Re-add a recent meal (User Story 2)', () => {
  const food = (name: string, kcal: number, proteinG: number) => ({
    name,
    portion: { amount: 100, unit: 'g' },
    portionDescription: '',
    macros: { kcal, proteinG, carbsG: 10, fatG: 5 },
    flags: [] as string[],
  });
  const lunchEstimate = estimate(
    food('Chips', 150, 2),
    food('Dip', 60, 1),
    food('Ham sandwich', 330, 9),
  );
  /** + → Lunch → the shortcut: the meal is logged at once. */
  async function reAddFromShortcut(page: Page) {
    await tab(page, 'Add food').click();
    await composer(page).getByRole('button', { name: /^Lunch/ }).click();
    await composer(page)
      .getByRole('group', { name: 'Recent lunch' })
      .getByRole('button', { name: /Chips, Dip, Ham sandwich/ })
      .click();
  }

  /** Logs the 3-food lunch through the composer and counts every estimate request from then on. */
  async function logLunch(page: Page) {
    const estimateRequests: string[] = [];
    await mockApi(page, {
      text: (route) => {
        estimateRequests.push(route.request().url());
        return route.fulfill({ json: lunchEstimate });
      },
    });
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/estimates/photo'))
        estimateRequests.push(request.url());
    });
    await page.goto('/');
    await describeFood(page, 'chips, dip and a ham sandwich', 'Lunch');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(entryRows(page)).toHaveCount(1);
    return estimateRequests;
  }

  test('(a) the next day, the Lunch shortcut adds a copy; yesterday is unchanged', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 19, 0, 0) });
    const estimateRequests = await logLunch(page);
    expect(estimateRequests).toHaveLength(1);

    await page.clock.fastForward('17:30:00'); // 12:30 the next day
    await expect(total(page, 'Calories')).toContainText('0 kcal');

    await reAddFromShortcut(page);

    const rows = entryRows(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Chips, Dip, Ham sandwich');
    await expect(rows.first()).toContainText('3 foods');
    await expect(total(page, 'Calories')).toContainText('540 kcal');
    await expect(entries(page).getByRole('heading', { name: /lunch/i })).toContainText('540');
    expect(estimateRequests).toHaveLength(1); // no new AI request

    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(entryRows(page)).toHaveCount(1);
    await expect(entryRows(page).first()).toContainText('540 kcal');
    await expect(entries(page).getByRole('heading', { name: /lunch/i })).toContainText('540');
  });

  // Syncing it afterwards needs a real backend: sync-two-devices.spec.ts (T051) covers that part.
  test('(b) offline, a re-add logs at once', async ({ page, context }) => {
    await logLunch(page);
    await context.setOffline(true);

    await reAddFromShortcut(page);

    await expect(entryRows(page)).toHaveCount(2);
    await expect(total(page, 'Calories')).toContainText('1,080 kcal');
  });

  // Feature 009 User Story 3 (T060): adjust a meal before re-adding it, and edit a logged one.
  test('re-add with Dip left out and the sandwich halved', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 19, 0, 0) });
    await logLunch(page);
    await page.clock.fastForward('17:30:00');

    const box = await openAdd(page, 'Recent meals', 'Lunch');
    await box
      .getByRole('list', { name: 'Recent lunch' })
      .getByRole('button', { name: /Chips, Dip, Ham sandwich/ })
      .click();
    const sheet = page.getByRole('region', { name: /^Re-add / });
    await sheet.getByRole('button', { name: 'Remove Dip' }).click();
    await sheet.getByRole('group', { name: 'Ham sandwich' }).getByLabel('Amount (g)').fill('50');
    await expect(sheet.getByRole('group', { name: 'Meal total' })).toContainText('315 kcal');
    await sheet.getByRole('button', { name: 'Log' }).click();

    await expect(entryRows(page)).toHaveCount(1);
    await expect(entryRows(page).first()).toContainText('Chips, Ham sandwich');
    await expect(total(page, 'Calories')).toContainText('315 kcal');
  });

  test('adding Apple 150 g to a logged meal updates the day; removing to the last food asks first', async ({
    page,
  }) => {
    await logLunch(page);
    await entryRows(page).first().click();

    await page.getByRole('main').getByRole('button', { name: 'Add food' }).click();
    const row = page.getByRole('group', { name: 'New food' });
    await row.getByLabel('Food name').fill('Apple');
    await row.getByLabel('Amount').fill('150');
    await row.getByLabel('Calories (kcal)').fill('80');
    await row.getByLabel('Protein (g)').fill('0');
    await row.getByLabel('Carbs (g)').fill('20');
    await row.getByLabel('Fat (g)').fill('0');
    await row.getByRole('button', { name: 'Add' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(total(page, 'Calories')).toContainText('620 kcal');
    await expect(entryRows(page).first()).toContainText('4 foods');

    await entryRows(page).first().click();
    for (const name of ['Chips', 'Dip', 'Ham sandwich']) {
      await page.getByRole('button', { name: `Remove ${name}` }).click();
    }
    await page.getByRole('button', { name: 'Remove Apple' }).click();
    // The question appears where the person is looking, not below the fold (owner feedback, V3).
    await expect(page.getByText('Delete this whole entry?')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused();
    await page.getByRole('button', { name: 'Delete entry' }).click();

    await expect(total(page, 'Calories')).toContainText('0 kcal');
  });
});
