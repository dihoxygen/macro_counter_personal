import { expect, test } from '../test';
import { composer, describeFood, reviewCard } from '../helpers';
import { adminSql, invite, uniqueUsername } from './db';
import { completeSetup, nextCode, PASSWORD, SIGN_IN_FAILED, signIn } from './flows';
import { waitForSynced } from './sync';

// US2.4 / quickstart V5: the owner disables an account while the person is using the app.

test('a disabled person is sent to sign-in on their next server request, without a crash', async ({
  page,
}, testInfo) => {
  const username = uniqueUsername(`${testInfo.project.name.replace('auth-', '')}d`);
  const setupKey = await (async () => {
    const code = invite(username);
    await page.goto('/');
    return completeSetup(page, username, code);
  })();

  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  // Once the app has finished starting up, so disabling lands on "the next request" and not on one in flight.
  await waitForSynced(page);
  adminSql(`select macro_admin.disable_user('${username}');`);

  // The next server call fails: describing a food (in the add box, feature 010) brings up sign-in over the app.
  // Manual entry stays available underneath (FR-022).
  await describeFood(page, '1 medium banana');
  const dialog = page.getByRole('dialog', { name: 'Sign in again' });
  await expect(dialog).toBeVisible();
  await expect(composer(page).getByLabel('Food name')).toBeAttached();

  // Signing in is refused while disabled, with the same generic message.
  await signIn(page, username, PASSWORD, nextCode(setupKey));
  await expect(dialog.getByRole('alert')).toHaveText(SIGN_IN_FAILED);

  // Re-enabled: the person signs in again and AI lookup works (Testing-only fake estimator).
  adminSql(`select macro_admin.enable_user('${username}');`);
  // The refused attempt never reached the code screen, so the same code is still unused.
  await signIn(page, username, PASSWORD, nextCode(setupKey));
  await expect(dialog).toHaveCount(0);
  await composer(page).getByRole('button', { name: 'Close' }).click();
  await describeFood(page, '1 medium banana');
  await expect(reviewCard(page).getByRole('group', { name: 'Banana' })).toBeVisible();

  expect(pageErrors).toEqual([]);
});
