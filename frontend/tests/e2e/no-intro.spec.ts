// Feature 008 (US3, FR-016, FR-017): the app opens straight to its first screen. Uses the base `test` on purpose, with
// no "intro already played" flag, so it sees exactly what a new browser session sees.
import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './helpers';

const today = (page: Page) => page.getByRole('heading', { level: 1, name: 'Today' });

async function expectNoIntro(page: Page) {
  await expect(today(page)).toBeVisible();
  await expect(page.getByTestId('splash-intro')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /skip intro/i })).toHaveCount(0);
}

test.describe('no intro animation', () => {
  test('a new session lands on Today at once, and never asks for the intro fonts', async ({ page }) => {
    const fontRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/fonts/intro/')) fontRequests.push(request.url());
    });
    await mockApi(page);

    await page.goto('/');

    await expectNoIntro(page);
    expect(fontRequests).toEqual([]);
  });

  test('a reload and a direct link show no intro either', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await expectNoIntro(page);

    await page.reload();
    await expectNoIntro(page);

    await page.goto('/?from=link');
    await expectNoIntro(page);
  });

  test('a device asking for reduced motion gets no still logo screen', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await mockApi(page);

    await page.goto('/');

    await expectNoIntro(page);
    await context.close();
  });
});
