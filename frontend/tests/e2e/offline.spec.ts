import { expect, test } from './test';
import { composer, entries, entryRows, openAdd, tab } from './helpers';

// Runs against the production build (`vite preview`), where the service worker is active.
// No /api mocks here: offline, every /api call genuinely fails (Principle III).

/**
 * Someone signed in on this device before (feature 003): the device remembers the account, so the app can
 * open that account's own data when the server can't be reached (research R9, quickstart V9.1).
 */
async function rememberSignedInAccount(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('macro-counter-device', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('device').put(1, 'schemaVersion');
      };
      open.onsuccess = () => {
        const tx = open.result.transaction('device', 'readwrite');
        tx.objectStore('device').put(
          {
            userId: '00000000-0000-4000-8000-0000000000aa',
            username: 'offline-tester',
            role: 'user',
            updatedAt: new Date().toISOString(),
          },
          'activeAccount',
        );
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    });
  });
}

test('the app works offline: Today, history and manual entry; AI shows as unavailable', async ({
  page,
  context,
}) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('data:') && !request.url().startsWith('blob:'))
      requested.push(request.url());
  });
  await page.goto('/');
  await rememberSignedInAccount(page);
  // The server cannot be reached (whatever happens to be listening locally): every /api call fails.
  await context.route('**/api/**', (route) => route.abort('connectionrefused'));
  await page.reload();
  // The remembered account's data opens, with AI lookup blocked.
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(
    'Offline – sign in or reconnect to use AI lookup',
  );
  // Wait until the service worker controls the page, so the app shell is cached.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve),
      );
    }
  });

  await context.setOffline(true);
  await page.reload();

  // Today loads from the cache.
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

  // Manual entry still works in the add box; AI entry is reported as unavailable (feature 010, FR-010).
  const box = await openAdd(page, undefined, 'Lunch');
  await expect(
    box.getByText('Sign in or reconnect to use AI lookup. You can still enter the food manually.'),
  ).toBeVisible();
  await expect(box.getByRole('button', { name: 'Description', exact: true })).toBeDisabled();
  await expect(box.getByRole('button', { name: 'Photo', exact: true })).toBeDisabled();
  await box.getByRole('button', { name: 'Manual', exact: true }).click();
  await box.getByLabel('Food name').fill('Boiled egg');
  await box.getByLabel('Amount').fill('50');
  await box.getByLabel('Calories (kcal)').fill('78');
  await box.getByLabel('Protein (g)').fill('6.3');
  await box.getByLabel('Carbs (g)').fill('0.6');
  await box.getByLabel('Fat (g)').fill('5.3');
  await box.getByRole('button', { name: /^save$/i }).click();
  await expect(entries(page)).toContainText('Boiled egg');

  // A one-tap re-log works offline too (quickstart Q11).
  await openAdd(page, undefined, 'Lunch');
  await composer(page)
    .getByRole('group', { name: 'Recent lunch' })
    .getByRole('button', { name: /Boiled egg/ })
    .click();
  await expect(entryRows(page)).toHaveCount(2);

  // SC-006 / FR-018: nothing was requested from a third-party server, fonts included.
  const origin = new URL(page.url()).origin;
  expect(requested.filter((url) => new URL(url).origin !== origin)).toEqual([]);

  // Earlier days work offline.
  await tab(page, 'Log').click();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByRole('region', { name: 'Day totals' })).toBeVisible();
  await expect(entryRows(page)).toHaveCount(0);
});

test('the service worker never serves /api from the cache', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  const status = await page.evaluate(async () => {
    try {
      const response = await fetch('/api/status');
      return response.status;
    } catch {
      return 'network-error';
    }
  });
  expect(status).toBe('network-error');
});
