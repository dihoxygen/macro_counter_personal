import { type Page } from '@playwright/test';
import { expect, test } from './test';
import {
  composer,
  describeFood,
  egg,
  estimate,
  mockApi,
  reviewCard,
  toast,
  total,
} from './helpers';

// Feature 009 User Story 1: one logging action is one meal, however many foods it holds.
const entries = (page: Page) => page.getByRole('list', { name: /entries/i });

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
    await describeFood(page, 'chips, dip and a ham sandwich');

    await expect(reviewCard(page).getByRole('combobox', { name: 'Meal' })).toHaveCount(1);
    await expect(reviewCard(page).getByRole('textbox', { name: 'Meal name' })).toHaveValue(
      'Chips, Dip, Ham sandwich',
    );
    await reviewCard(page).getByRole('combobox', { name: 'Meal' }).selectOption('lunch');
    await page.getByRole('button', { name: 'Confirm' }).click();

    const rows = entries(page).getByRole('button');
    const oneMealRow = async () => {
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Chips, Dip, Ham sandwich');
      await expect(rows.first()).toContainText('540 kcal');
      await expect(rows.first()).toContainText('3 foods');
      await expect(page.getByRole('heading', { name: /lunch/i })).toContainText('540');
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
    await oneMealRow();
  });

  test('a renamed two-food estimate keeps the typed name', async ({ page }) => {
    await mockApi(page, { text: (route) => route.fulfill({ json: estimate(egg, toast) }) });
    await page.goto('/');
    await describeFood(page, 'eggs and toast');
    await reviewCard(page).getByRole('textbox', { name: 'Meal name' }).fill('Breakfast plate');
    await page.getByRole('button', { name: 'Confirm' }).click();

    await expect(entries(page).getByRole('button')).toHaveCount(1);
    await expect(entries(page).getByRole('button').first()).toContainText('Breakfast plate');
    await expect(total(page, 'Calories')).toContainText('253 kcal');
  });

  test('two manual foods saved together are one meal', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    const box = composer(page);
    await box.getByRole('button', { name: 'Manual' }).click();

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

    const rows = entries(page).getByRole('button');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Rice, Beans');
    await expect(rows.first()).toContainText('250 kcal');
    await expect(total(page, 'Calories')).toContainText('250 kcal');
  });
});

// Feature 009 User Story 2 (T050): re-add a recent meal as a new entry, in 2 interactions, with no AI request.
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
  const recentMeals = (page: Page) => composer(page).getByRole('group', { name: 'Recent meals' });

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
    await describeFood(page, 'chips, dip and a ham sandwich');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(entries(page).getByRole('button')).toHaveCount(1);
    return estimateRequests;
  }

  test('(a) the next day, a chip and Log add a copy; yesterday is unchanged', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 19, 0, 0) });
    const estimateRequests = await logLunch(page);
    expect(estimateRequests).toHaveLength(1);

    await page.clock.fastForward('17:30:00'); // 12:30 the next day
    await expect(total(page, 'Calories')).toContainText('0 kcal');

    await recentMeals(page)
      .getByRole('button', { name: /Chips, Dip, Ham sandwich/ })
      .click(); // 1
    await page.getByRole('button', { name: 'Log', exact: true }).click(); // 2

    const rows = entries(page).getByRole('button');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Chips, Dip, Ham sandwich');
    await expect(rows.first()).toContainText('3 foods');
    await expect(total(page, 'Calories')).toContainText('540 kcal');
    await expect(page.getByRole('heading', { name: /lunch/i })).toContainText('540');
    expect(estimateRequests).toHaveLength(1); // no new AI request

    await page.getByRole('button', { name: /previous days/i }).click();
    await expect(entries(page).getByRole('button')).toHaveCount(1);
    await expect(entries(page).getByRole('button').first()).toContainText('540 kcal');
    await expect(page.getByRole('heading', { name: /dinner/i })).toContainText('540');
  });

  // Syncing it afterwards needs a real backend: sync-two-devices.spec.ts (T051) covers that part.
  test('(b) offline, a re-add logs at once', async ({ page, context }) => {
    await logLunch(page);
    await context.setOffline(true);

    await recentMeals(page)
      .getByRole('button', { name: /Chips, Dip, Ham sandwich/ })
      .click();
    await page.getByRole('button', { name: 'Log', exact: true }).click();

    await expect(entries(page).getByRole('button')).toHaveCount(2);
    await expect(total(page, 'Calories')).toContainText('1080 kcal');
  });

  // Feature 009 User Story 3 (T060): adjust a meal before re-adding it, and edit a logged one.
  test('re-add with Dip left out and the sandwich halved', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 7, 19, 0, 0) });
    await logLunch(page);
    await page.clock.fastForward('17:30:00');

    await recentMeals(page)
      .getByRole('button', { name: /Chips, Dip, Ham sandwich/ })
      .click();
    const sheet = page.getByRole('region', { name: /^Re-add / });
    await sheet.getByRole('button', { name: 'Remove Dip' }).click();
    await sheet.getByRole('group', { name: 'Ham sandwich' }).getByLabel('Amount (g)').fill('50');
    await expect(sheet.getByRole('group', { name: 'Meal total' })).toContainText('315 kcal');
    await sheet.getByRole('button', { name: 'Log' }).click();

    await expect(entries(page).getByRole('button')).toHaveCount(1);
    await expect(entries(page).getByRole('button').first()).toContainText('Chips, Ham sandwich');
    await expect(total(page, 'Calories')).toContainText('315 kcal');
  });

  test('adding Apple 150 g to a logged meal updates the day; removing to the last food asks first', async ({
    page,
  }) => {
    await logLunch(page);
    await entries(page).getByRole('button').first().click();

    await page.getByRole('button', { name: 'Add food' }).click();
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
    await expect(entries(page).getByRole('button').first()).toContainText('4 foods');

    await entries(page).getByRole('button').first().click();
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
