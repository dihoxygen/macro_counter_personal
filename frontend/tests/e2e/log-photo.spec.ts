import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page } from '@playwright/test';
import { expect, test } from './test';
import { composer, egg, estimate, inspectJpeg, mockApi, multipartFile, openAdd, toast, total, withOrientation } from './helpers';

const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'meal-with-gps.jpg');

/** Mocks the photo endpoint and records each uploaded photo part and the form field names. */
async function capturePhotoUploads(page: Page) {
  const uploads: { type: string; bytes: Buffer; fields: string[] }[] = [];
  await mockApi(page);
  await page.route(
    (url) => url.pathname === '/api/estimates/photo',
    async (route) => {
      const request = route.request();
      const contentType = (await request.allHeaders())['content-type'] ?? '';
      const body = request.postDataBuffer()!;
      // "; name=" — not the filename="..." attribute.
      const fields = [...body.toString('latin1').matchAll(/; name="([^"]+)"/g)].map((m) => m[1]!);
      uploads.push({ ...multipartFile(body, contentType, 'photo'), fields });
      await route.fulfill({ json: estimate(egg, toast) });
    },
  );
  return uploads;
}

/** Feature 010: the photo step is the add box's Photo method. */
async function openPhotoStep(page: Page) {
  await page.goto('/');
  await openAdd(page, 'Photo');
}

const source = (page: Page, name: string) => composer(page).getByRole('button', { name, exact: true });

test.describe('Log a food from a photo (feature 001 US3, feature 002 US1)', () => {
  test('V6 + V13: a library photo is a resized JPEG with no EXIF, and confirming logs the items', async ({ page }) => {
    // The fixture really does carry EXIF GPS data before upload.
    expect(inspectJpeg(readFileSync(fixture)).hasExif).toBe(true);
    const uploads = await capturePhotoUploads(page);

    await openPhotoStep(page);
    await page.getByLabel('Existing photo file').setInputFiles(fixture);
    await expect(page.getByRole('img', { name: 'Selected photo' })).toBeVisible();
    // Feature 010: the notes for Claude appear once a photo is chosen.
    await page.getByLabel(/note/i).fill('fried in oil');
    await page.getByRole('button', { name: 'Estimate' }).click();

    await expect(page.getByRole('group', { name: 'Scrambled eggs' })).toBeVisible();
    expect(uploads).toHaveLength(1);
    const upload = uploads[0]!;
    expect(upload.fields).toEqual(['photo', 'note']);
    expect(upload.type).toBe('image/jpeg');
    const jpeg = inspectJpeg(upload.bytes);
    expect(jpeg.hasExif).toBe(false);
    expect([jpeg.width, jpeg.height]).toEqual([1568, 1176]);

    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('list', { name: /entries/i })).toContainText('Scrambled eggs');
    await expect(page.getByRole('list', { name: /entries/i })).toContainText('Whole wheat toast with butter');
    await expect(total(page, 'Calories')).toContainText('253 kcal');
    await expect(total(page, 'Protein')).toContainText('13.6 g');
  });

  test('a phone offers Camera, the photo library and Files; a desktop Camera and Browse files (FR-001, FR-002)', async ({
    page,
  }, testInfo) => {
    await mockApi(page);
    await openPhotoStep(page);
    await expect(source(page, 'Camera')).toBeVisible();
    if (testInfo.project.name === 'mobile') {
      await expect(source(page, 'Choose an existing photo')).toBeVisible();
      await expect(source(page, 'Files')).toBeVisible();
      await expect(source(page, 'Browse files')).toHaveCount(0);
    } else {
      await expect(source(page, 'Browse files')).toBeVisible();
      await expect(source(page, 'Choose an existing photo')).toHaveCount(0);
    }
    // No notes field until a photo is chosen.
    await expect(page.getByLabel(/note/i)).toHaveCount(0);
    expect(await page.getByLabel('Existing photo file').getAttribute('capture')).toBeNull();
    expect(await page.getByLabel('Photo file from Files').getAttribute('capture')).toBeNull();
  });

  test('a non-image file is rejected before anything is sent (FR-012)', async ({ page }) => {
    const uploads = await capturePhotoUploads(page);
    await openPhotoStep(page);
    await page
      .getByLabel('Existing photo file')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });

    await expect(page.getByRole('alert')).toHaveText("This photo couldn't be used. Choose another photo.");
    await expect(page.getByRole('img', { name: 'Selected photo' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Estimate' })).toHaveCount(0);
    expect(uploads).toHaveLength(0);
  });

  test('a photo with an EXIF rotation is sent upright and still without EXIF (FR-011)', async ({ page }) => {
    const uploads = await capturePhotoUploads(page);
    const rotated = withOrientation(readFileSync(fixture), 6);
    expect(inspectJpeg(rotated).hasExif).toBe(true);

    await openPhotoStep(page);
    await page
      .getByLabel('Existing photo file')
      .setInputFiles({ name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: rotated });
    await expect(page.getByRole('img', { name: 'Selected photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Estimate' }).click();

    await expect(page.getByRole('group', { name: 'Scrambled eggs' })).toBeVisible();
    const jpeg = inspectJpeg(uploads[0]!.bytes);
    expect([jpeg.width, jpeg.height]).toEqual([1176, 1568]);
    expect(jpeg.hasExif).toBe(false);
  });
});

// The desktop file dialog flow: the mobile project leaves out @desktop-only tests (playwright.config.ts).
test('desktop: both sources, and a file chosen from disk (feature 002 US3)', { tag: '@desktop-only' }, async ({ page }) => {
  const uploads = await capturePhotoUploads(page);
  await openPhotoStep(page);
  // The fake camera exists, so the live camera is offered next to the file dialog.
  await expect(source(page, 'Camera')).toBeEnabled();

  const chooser = page.waitForEvent('filechooser');
  await source(page, 'Browse files').click();
  const fileChooser = await chooser;
  expect(fileChooser.isMultiple()).toBe(false);
  await fileChooser.setFiles(fixture);

  await expect(page.getByRole('img', { name: 'Selected photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Estimate' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('list', { name: /entries/i })).toContainText('Scrambled eggs');
  expect(uploads).toHaveLength(1);
});
