import { expect, test } from '../test';
import { composer, openAdd, tab } from '../helpers';
import { invite, uniqueUsername } from './db';
import {
  completeSetup,
  logManually,
  nextCode,
  PASSWORD,
  setProteinGoal,
  signIn,
  signOut,
} from './flows';

// SC-007 / US4 / quickstart V7: two people on one browser never see each other's data.
// Two freshly invited accounts per project, so this never collides with other specs.

test('two people on one browser see only their own food, saved foods and goal', async ({
  page,
}, testInfo) => {
  const project = testInfo.project.name.replace('auth-', '');
  const first = uniqueUsername(`${project}a`);
  const second = uniqueUsername(`${project}b`);
  await page.goto('/');

  // The first person logs two foods and sets a goal, then signs out.
  const ownerKey = await completeSetup(page, first, invite(first));
  await logManually(page, 'Owner oats', 12);
  await logManually(page, 'Owner eggs', 13);
  await setProteinGoal(page, 140);
  await signOut(page);

  // The second person sees nothing of the first's, and logs one food.
  await completeSetup(page, second, invite(second));
  await expect(page.getByText('Owner oats')).toHaveCount(0);
  await expect(page.getByText('Owner eggs')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /set a protein goal/i })).toBeVisible();
  // Feature 010: recent foods show in the add box once a meal is picked. The second person has none, so neither
  // the shortcuts nor any of the first person's foods appear.
  await openAdd(page, undefined, 'Lunch');
  await expect(composer(page).getByRole('group', { name: 'Recent lunch' })).toHaveCount(0);
  await expect(page.getByText(/owner/i)).toHaveCount(0);
  await composer(page).getByRole('button', { name: 'Close' }).click();
  await logManually(page, 'Friend toast', 4);
  await signOut(page);

  // The first person's data is all still there, and none of the second's.
  await signIn(page, first, PASSWORD, nextCode(ownerKey));
  await tab(page, 'Log').click();
  const entries = page.getByRole('list', { name: 'Entries' });
  await expect(entries).toContainText('Owner oats');
  await expect(entries).toContainText('Owner eggs');
  await expect(entries).not.toContainText('Friend toast');
  await expect(page.getByRole('region', { name: /protein goal/i })).toContainText('25 / 140 g');
});
