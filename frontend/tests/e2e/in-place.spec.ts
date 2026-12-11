import { type Locator } from '@playwright/test';
import { expect, test } from './test';
import { entryRows, logManually, mockApi, tab } from './helpers';

// Owner comment on the 010 prototype: entries open where they are tapped, with fluid animation. These run with the
// animations on; every other spec has them off (playwright.config.ts).
test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const food = (name: string) => ({ name, amount: '100', kcal: '100', protein: '5', carbs: '10', fat: '2' });
const top = async (row: Locator) => (await row.boundingBox())!.y;

test('an entry opens under its own row, which stays where it was tapped', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  // Long enough to scroll: near the top of a short list there is nothing to scroll back by.
  const names = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima'];
  for (const name of names) await logManually(page, food(name), 'Lunch');
  const row = (name: string) => entryRows(page).filter({ hasText: name });

  await row('Alpha').click();
  const alpha = page.getByRole('form', { name: 'Edit Alpha' });
  await expect(alpha).toBeVisible();
  await expect(page.locator('.expand')).toHaveAttribute('data-phase', 'open');
  expect((await alpha.boundingBox())!.y).toBeGreaterThan(await top(row('Alpha')));

  // Opening a later entry closes the one above it. The tapped row does not jump while that happens.
  await row('Golf').evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const samples = await row('Golf').evaluate(async (element) => {
    const tops = [element.getBoundingClientRect().top];
    (element as HTMLElement).click();
    // For as long as anything slides; what comes after is the scroll that shows what opened.
    const sliding = () =>
      [...document.querySelectorAll('.expand')].some((panel) => panel.getAnimations().length > 0);
    for (;;) {
      // After the frame's own callbacks, so this reads what is painted.
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      if (!sliding()) break;
      tops.push(element.getBoundingClientRect().top);
    }
    return tops;
  });
  expect(samples.length).toBeGreaterThan(3);
  for (const y of samples) expect(Math.abs(y - samples[0]!)).toBeLessThan(3);

  // Then just enough scrolling to show what opened, with its row still on screen.
  await expect(page.getByRole('form')).toHaveCount(1);
  await expect(row('Golf')).toBeInViewport();
  await expect(page.getByRole('form', { name: 'Edit Golf' }).getByLabel('Food name')).toBeInViewport();
});

test('opening and closing slide rather than snap', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await logManually(page, food('Alpha'), 'Lunch');
  await tab(page, 'Today').click();

  const heights = (action: 'open' | 'close') =>
    page.getByRole('button', { name: /^Lunch/ }).evaluate(async (element, wanted) => {
      (element as HTMLElement).click();
      const seen: number[] = [];
      for (let i = 0; i < 120; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const panel = element.parentElement!.querySelector<HTMLElement>('.expand');
        seen.push(Math.round(panel?.getBoundingClientRect().height ?? 0));
        if (wanted === 'close' ? !panel : panel?.dataset.phase === 'open') break;
      }
      return seen;
    }, action);

  const opening = await heights('open');
  const full = opening.at(-1)!;
  expect(full).toBeGreaterThan(80);
  expect(opening.some((h) => h > 0 && h < full)).toBe(true);

  const closing = await heights('close');
  expect(closing.at(-1)).toBe(0);
  expect(closing.some((h) => h > 0 && h < full)).toBe(true);
});
