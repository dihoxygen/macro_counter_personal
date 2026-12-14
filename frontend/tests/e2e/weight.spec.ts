import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { mockApi, tab } from './helpers';

// Feature 011: log a weight on Trends, keep it across reloads, change the unit, and edit, refuse and delete on the
// Weigh-ins screen. Runs at 1280 px and 360 px.

const card = (page: Page) => page.getByRole('region', { name: 'Weight' });
const field = (page: Page) => card(page).getByLabel("Today's weight");
const latest = (page: Page) =>
  card(page).locator('dt', { hasText: 'Latest' }).locator('xpath=following-sibling::dd');

function dayKey(offset: number): string {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

async function openTrends(page: Page) {
  await tab(page, 'Trends').click();
  await expect(field(page)).toBeVisible();
}

async function logWeight(page: Page, amount: string) {
  await field(page).fill(amount);
  await card(page).getByRole('button', { name: 'Save' }).click();
  await expect(latest(page)).toContainText(amount);
}

const editor = (page: Page) => page.getByRole('group', { name: 'Edit weigh-in' });

test.describe('Weight (feature 011)', () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await openTrends(page);
  });

  test('log a weight, keep it across a reload, and switch to kg', async ({ page }) => {
    await expect(card(page)).toContainText('Weigh in a few times a week');
    await expect(card(page).getByRole('button', { name: 'Save' })).toBeDisabled();

    await logWeight(page, '177.3');
    await expect(latest(page)).toHaveText('177.3 lb');

    await page.reload();
    await openTrends(page);
    await expect(latest(page)).toHaveText('177.3 lb');

    await card(page)
      .getByRole('group', { name: 'Unit' })
      .getByRole('button', { name: 'kg' })
      .click();
    await expect(latest(page)).toHaveText('80.4 kg');
    await page.reload();
    await openTrends(page);
    await expect(latest(page)).toHaveText('80.4 kg');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test('a weigh-in saves with no connection (local first)', async ({ page, context }) => {
    // The sync status itself is checked against the real backend in auth/sync-two-devices.spec.ts.
    await context.setOffline(true);
    await logWeight(page, '176.9');

    await expect(latest(page)).toHaveText('176.9 lb');
    await expect(card(page).getByRole('button', { name: /^weigh-ins/i })).toBeVisible();
  });

  test('edit a weigh-in, refuse a taken day, and delete one', async ({ page }) => {
    await logWeight(page, '178.1');
    await card(page)
      .getByRole('button', { name: /^weigh-ins/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Weigh-ins' })).toBeVisible();

    // Move today's weigh-in to yesterday, which is free.
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Today/ })
      .click();
    await editor(page).getByLabel('Day').fill(dayKey(-1));
    await editor(page).getByRole('button', { name: 'Save' }).click();
    await expect(editor(page)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button', { name: /^Today/ })).toHaveCount(0);

    // Log today again, then try to move it onto yesterday.
    await page.getByRole('button', { name: /back/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Trends' })).toBeVisible();
    await logWeight(page, '177.3');
    await card(page)
      .getByRole('button', { name: /^weigh-ins/i })
      .click();
    await page
      .getByRole('main')
      .getByRole('button', { name: /^Today/ })
      .click();
    await editor(page).getByLabel('Day').fill(dayKey(-1));
    await editor(page).getByRole('button', { name: 'Save' }).click();
    await expect(editor(page).getByRole('alert')).toContainText("There's already a weigh-in on");

    await editor(page).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: /^Today/ })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button', { name: /178\.1 lb/ })).toHaveCount(1);
    await expect(page.getByRole('main').getByRole('button', { name: /177\.3 lb/ })).toHaveCount(0);
  });
});
