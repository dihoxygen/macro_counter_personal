import { expect, test } from './test';
import { logManually, mockApi, openFromMore, total } from './helpers';

test.describe('Daily protein goal (User Story 5)', () => {
  test('V9: 90 of a 150 g goal shows "90 / 150 g" and "60 g left" in the header, without scrolling', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/');

    // Set 180 g from the header prompt, then change it to 150 g under More › Goals (FR-018).
    await page.getByRole('button', { name: /set a protein goal/i }).click();
    const form = page.getByRole('form', { name: /protein goal/i });
    await form.getByLabel(/daily protein goal/i).fill('180');
    await form.getByRole('button', { name: /save/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

    await openFromMore(page, 'Goals');
    await expect(form.getByLabel(/daily protein goal/i)).toHaveValue('180');
    await form.getByLabel(/daily protein goal/i).fill('150');
    await form.getByRole('button', { name: /save/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();

    await logManually(page, { name: 'Chicken and rice', amount: '400', kcal: '680', protein: '90', carbs: '70', fat: '8' });

    // Reload so we measure the initial, unscrolled view (SC-009).
    await page.reload();
    const progress = total(page, 'Protein');
    await expect(progress).toHaveAccessibleName('Protein goal');
    await expect(progress).toContainText('90 / 150 g');
    await expect(progress).toContainText('60 g left');

    const box = await progress.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  });

  test('Goals under More sets the goal, and saving returns to More', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await openFromMore(page, 'Goals');
    const form = page.getByRole('form', { name: /protein goal/i });
    await form.getByLabel(/daily protein goal/i).fill('140');
    await form.getByRole('button', { name: /save/i }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Protein goal' })).toContainText('0 / 140 g');
  });
});
