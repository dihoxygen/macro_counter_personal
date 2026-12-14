import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './test';
import { composer, entries, entryRows, logManually, mockApi, openAdd, tab } from './helpers';

// Feature 004 User Story 4 (FR-013, FR-014, FR-016), laid out by 010: one fixed app frame from 360 px phones to 1280 px
// desktops, with a tab bar at the bottom of a phone and down the side of a desktop.

const longName =
  'Grilled chicken thigh with roasted sweet potato, broccoli and a garlic yogurt dip';

async function seed(page: Page, count: number) {
  await logManually(page, {
    name: longName,
    amount: '400',
    kcal: '650',
    protein: '48',
    carbs: '55',
    fat: '22',
  });
  for (let i = 1; i < count; i++) {
    await logManually(page, {
      name: `Snack ${i}`,
      amount: '100',
      kcal: '100',
      protein: '5',
      carbs: '10',
      fat: '3',
    });
  }
}

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

test.describe('App frame', () => {
  test('both goal bars are visible without scrolling, nothing overflows sideways, and long names stay on one line', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/');
    await seed(page, 2);

    const viewport = page.viewportSize()!;
    for (const name of [/^Calorie/, /^Protein/]) {
      const bar = await box(page.getByRole('banner').getByRole('region', { name }));
      expect(bar.y).toBeGreaterThanOrEqual(0);
      expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height);
    }

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    const name = entries(page).getByText(longName);
    const oneLine = await name.evaluate((el) => {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      return el.getBoundingClientRect().height < 1.5 * lineHeight;
    });
    expect(oneLine).toBe(true);

    // FR-016: the layout viewport shrinks for the on-screen keyboard, so the add box stays above it.
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain(
      'interactive-widget=resizes-content',
    );
  });

  // One test per project, no skips (playwright.config.ts): the expected position depends on the viewport.
  test('the tab bar and add box sit at the bottom of a phone and beside the content on a desktop; only the screen scrolls', async ({
    page,
  }) => {
    const viewport = page.viewportSize()!;
    await mockApi(page);
    await page.goto('/');
    await seed(page, 10);

    const tabs = await box(page.getByRole('navigation', { name: 'Main' }));
    const header = await box(page.getByRole('banner'));
    const main = page.getByRole('main');
    if (viewport.width >= 960) {
      expect(tabs.x).toBe(0);
      expect(header.x).toBeGreaterThanOrEqual(tabs.x + tabs.width);
    } else {
      expect(Math.abs(tabs.y + tabs.height - viewport.height)).toBeLessThanOrEqual(1);
      expect(tabs.width).toBeCloseTo(viewport.width, 0);
    }

    // The page itself never scrolls: the screen does, under a fixed header and tab bar.
    await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect(await main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await box(page.getByRole('banner'))).toEqual(header);
    expect(await box(page.getByRole('navigation', { name: 'Main' }))).toEqual(tabs);

    await tab(page, 'Add food').click();
    const sheet = await box(composer(page));
    expect(sheet.y).toBeGreaterThanOrEqual(0);
    expect(sheet.x).toBeGreaterThanOrEqual(0);
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(viewport.width);
    if (viewport.width >= 960) {
      expect(Math.abs(sheet.x + sheet.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
    } else {
      // Floating just above the tab bar, which stays in reach.
      expect(sheet.y + sheet.height).toBeLessThanOrEqual(tabs.y);
      expect(tabs.y - (sheet.y + sheet.height)).toBeLessThan(24);
    }
  });

  test('on a phone keyboard that does not resize the page, the add box moves above it', { tag: '@mobile-only' }, async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/');
    await openAdd(page, 'Description', 'Lunch');
    await composer(page).getByLabel('What did you eat?').focus();
    // Emulate iOS Safari: the visual viewport shrinks by 300 px and the layout does not.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { configurable: true, value: window.innerHeight - 300 });
      viewport.dispatchEvent(new Event('resize'));
    });
    const sheet = await box(composer(page));
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(page.viewportSize()!.height - 300);
    await expect(composer(page).getByLabel('What did you eat?')).toBeInViewport();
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

// Feature 009 T069: nothing in the meal views overflows sideways or hides, at 360 px and on desktop.
test('Trends with the Weight card and the Weigh-ins screen fit the screen (feature 011)', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/');
  await tab(page, 'Trends').click();
  const weight = page.getByRole('region', { name: 'Weight' });
  await weight.getByLabel("Today's weight").fill('177.3');
  await weight.getByRole('button', { name: 'Save' }).click();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await expect(weight.getByRole('img', { name: /^Weight over 7 days/ })).toBeVisible();
  expect(await fits()).toBe(true);

  await weight.getByRole('button', { name: /^weigh-ins/i }).click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Today/ })
    .click();
  await expect(page.getByRole('group', { name: 'Edit weigh-in' })).toBeVisible();
  expect(await fits()).toBe(true);
  const editorBox = await page.getByRole('group', { name: 'Edit weigh-in' }).boundingBox();
  expect(editorBox!.x + editorBox!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('the meal views fit the screen @meals', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  const fits = async (view: string) => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${view} overflows sideways`,
    ).toBe(true);
  };
  await logMeal(page, [longName, 'Beans', 'Salsa'], fits);

  await fits('Log with a meal');

  await openAdd(page, undefined, 'Lunch');
  await expect(composer(page).getByRole('group', { name: 'Recent lunch' })).toBeVisible();
  await fits('Add box with recent shortcuts');
  await composer(page).getByRole('button', { name: 'Recent meals', exact: true }).click();
  const item = composer(page).getByRole('list', { name: 'Recent lunch' }).getByRole('button').first();
  await expect(item).toBeVisible();
  await fits('Add box / recent meals');

  await item.click();
  const sheet = page.getByRole('region', { name: /^Re-add / });
  // It opens in view, and Log can always be scrolled to (the add box scrolls inside).
  await expect(sheet.getByRole('heading')).toBeInViewport();
  await sheet.getByRole('button', { name: 'Log' }).scrollIntoViewIfNeeded();
  await expect(sheet.getByRole('button', { name: 'Log' })).toBeInViewport();
  await fits('Re-add sheet');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await composer(page).getByRole('button', { name: 'Close' }).click();

  await entryRows(page).first().click();
  await expect(page.getByRole('group', { name: 'Meal total' })).toBeVisible();
  await fits('Meal editor');
});
