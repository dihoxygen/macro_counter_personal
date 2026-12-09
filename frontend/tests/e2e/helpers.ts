import { expect, type Page, type Route } from '@playwright/test';

export const banana = {
  name: 'Banana',
  portion: { amount: 118, unit: 'g' },
  portionDescription: '1 medium banana (~118 g)',
  macros: { kcal: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4 },
  flags: [] as string[],
};

export const egg = {
  name: 'Scrambled eggs',
  portion: { amount: 100, unit: 'g' },
  portionDescription: '2 large eggs (~100 g)',
  macros: { kcal: 148, proteinG: 10, carbsG: 1.6, fatG: 11 },
  flags: [] as string[],
};

export const toast = {
  name: 'Whole wheat toast with butter',
  portion: { amount: 35, unit: 'g' },
  portionDescription: '1 slice (~30 g) with ~5 g butter',
  macros: { kcal: 105, proteinG: 3.6, carbsG: 12, fatG: 4.9 },
  flags: [] as string[],
};

type Item = typeof banana;

export function estimate(...items: Item[]) {
  const total = items.reduce(
    (acc, i) => ({
      kcal: acc.kcal + i.macros.kcal,
      proteinG: acc.proteinG + i.macros.proteinG,
      carbsG: acc.carbsG + i.macros.carbsG,
      fatG: acc.fatG + i.macros.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
  return { recognized: items.length > 0, items, total, flags: [] };
}

/**
 * The session every mocked spec runs under. role "user" on purpose: an owner would trigger the one-time
 * adoption of pre-feature local data (US4), which these specs are not about.
 */
export const signedInSession = {
  state: 'signed_in',
  csrfToken: 'test',
  deviceRemembered: false,
  user: { id: '00000000-0000-4000-8000-000000000001', username: 'tester', role: 'user' },
};

/** Mocks every /api call; nothing reaches a real backend. */
export async function mockApi(
  page: Page,
  options: { aiAvailable?: boolean; text?: (route: Route) => Promise<void> | void } = {},
) {
  // Match on the path prefix: a glob like **/api/** would also catch Vite's /src/api/*.ts modules.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) =>
      route.fulfill({
        status: 404,
        json: { title: 'not mocked', status: 404, code: 'invalid_request' },
      }),
  );
  await page.route(
    (url) => url.pathname === '/api/auth/session',
    (route) => route.fulfill({ json: signedInSession }),
  );
  await page.route(
    (url) => url.pathname === '/api/status',
    (route) => route.fulfill({ json: { aiAvailable: options.aiAvailable ?? true } }),
  );
  if (options.text) await page.route((url) => url.pathname === '/api/estimates/text', options.text);
}

export type Meal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';
export type Method = 'Recent meals' | 'Photo' | 'Description' | 'Manual';

/** The add box (feature 010): a floating dialog opened from the + in the tab bar. */
export function composer(page: Page) {
  return page.getByRole('dialog', { name: 'Add food' });
}

/** A tab in the tab bar: Today, Log, Add food (the +), Trends or More. */
export function tab(page: Page, name: 'Today' | 'Log' | 'Add food' | 'Trends' | 'More') {
  return page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
}

/** Opens a screen under More: Goals, Recent foods or Account. */
export async function openFromMore(page: Page, name: 'Goals' | 'Recent foods' | 'Account') {
  await tab(page, 'More').click();
  await page.getByRole('main').getByRole('button', { name, exact: true }).click();
}

/**
 * Opens the add box with the +, picks a meal (the one it suggests for the time of day when none is named) and then,
 * if given, a method.
 */
export async function openAdd(page: Page, method?: Method, meal?: Meal) {
  await tab(page, 'Add food').click();
  const box = composer(page);
  if (meal) await box.getByRole('button', { name: new RegExp(`^${meal}`) }).click();
  else await box.locator('button.choice.suggested').click();
  if (method) await box.getByRole('button', { name: method, exact: true }).click();
  return box;
}

/** Describes a food in the add box's Description step and sends it with Enter. */
export async function describeFood(page: Page, text: string, meal?: Meal) {
  const box = await openAdd(page, 'Description', meal);
  await box.getByLabel('What did you eat?').fill(text);
  await box.getByLabel('What did you eat?').press('Enter');
}

/** The day's entries, on the Log tab. */
export function entries(page: Page) {
  return page.getByRole('list', { name: 'Entries' });
}

/** The logged entries in the list, without the "+ Add" buttons of empty meals. */
export function entryRows(page: Page) {
  return entries(page).locator('button.entry');
}

/** Logs a food by hand from the add box's Manual method and waits for it on the Log tab. */
export async function logManually(
  page: Page,
  food: { name: string; amount: string; kcal: string; protein: string; carbs: string; fat: string },
  meal?: Meal,
) {
  const box = await openAdd(page, 'Manual', meal);
  await box.getByLabel('Food name').fill(food.name);
  await box.getByLabel('Amount').fill(food.amount);
  await box.getByLabel('Calories (kcal)').fill(food.kcal);
  await box.getByLabel('Protein (g)').fill(food.protein);
  await box.getByLabel('Carbs (g)').fill(food.carbs);
  await box.getByLabel('Fat (g)').fill(food.fat);
  await box.getByRole('button', { name: /^save$/i }).click();
  await expect(entries(page)).toContainText(food.name);
}

/** The inline review card for an AI estimate. */
export function reviewCard(page: Page) {
  return page.getByRole('region', { name: 'Review estimate' });
}

/**
 * Today's total for a nutrient: Calories and Protein from the progress bars in the header (on every screen), Carbs
 * and Fat from the tiles on the Today tab (read even while another tab is in front).
 */
export function total(page: Page, label: 'Calories' | 'Protein' | 'Carbs' | 'Fat') {
  if (label === 'Calories' || label === 'Protein') {
    return page.getByRole('banner').getByRole('region', { name: new RegExp(`^${label === 'Calories' ? 'Calorie' : label}`) });
  }
  return page.locator('.macro-tiles').getByRole('group', { name: label, includeHidden: true });
}

/** Extracts the named file part from a multipart/form-data body. */
export function multipartFile(
  body: Buffer,
  contentType: string,
  field: string,
): { type: string; bytes: Buffer } {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType);
  if (!boundary) throw new Error(`no boundary in ${contentType}`);
  const delimiter = Buffer.from(`--${boundary[1] ?? boundary[2]}`);
  let start = body.indexOf(delimiter);
  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2); // skip CRLF after delimiter and before next
    const split = part.indexOf('\r\n\r\n');
    const headers = part.subarray(0, split).toString('utf8');
    if (headers.includes(`name="${field}"`)) {
      const type = /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1] ?? '';
      return { type, bytes: part.subarray(split + 4) };
    }
    start = next;
  }
  throw new Error(`field ${field} not found`);
}

/** Lists JPEG segment markers and reads the frame size from the SOF header. */
export function inspectJpeg(bytes: Buffer): { width: number; height: number; hasExif: boolean } {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG');
  let offset = 2;
  let hasExif = false;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error(`bad marker at ${offset}`);
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    if (
      marker === 0xe1 &&
      bytes.subarray(offset + 4, offset + 10).toString('latin1') === 'Exif\0\0'
    ) {
      hasExif = true;
    }
    // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return {
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7),
        hasExif,
      };
    }
    offset += 2 + length;
  }
  throw new Error('no SOF segment');
}

declare global {
  interface Window {
    __streams?: MediaStream[];
  }
}

/** Records every stream getUserMedia returns, so tests can check the camera really turns off. */
export async function recordMediaStreams(page: Page) {
  await page.addInitScript(() => {
    window.__streams = [];
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) return;
    const original = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      window.__streams!.push(stream);
      return stream;
    };
  });
}

/** Number of recorded camera/mic tracks that are still running. */
export function liveTrackCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window.__streams ?? []).flatMap((s) => s.getTracks()).filter((t) => t.readyState !== 'ended')
        .length,
  );
}

async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => value === 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** Emulates the app being backgrounded or the tab hidden. */
export const hidePage = (page: Page) => setVisibility(page, 'hidden');
export const showPage = (page: Page) => setVisibility(page, 'visible');

/**
 * Returns `jpeg` with every APP1 (EXIF/XMP) segment removed and a minimal EXIF segment holding only
 * the given Orientation tag inserted after SOI. Used to check rotated photos are sent upright.
 */
export function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('not a JPEG');
  const kept: Buffer[] = [];
  let offset = 2;
  while (offset < jpeg.length) {
    const marker = jpeg[offset + 1]!;
    if (marker === 0xda) {
      kept.push(jpeg.subarray(offset)); // start of scan: the rest is image data
      break;
    }
    const end = offset + 2 + jpeg.readUInt16BE(offset + 2);
    if (marker !== 0xe1) kept.push(jpeg.subarray(offset, end));
    offset = end;
  }
  // Big-endian TIFF header, one IFD with a single SHORT entry (0x0112 Orientation), no next IFD.
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(0x002a, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  tiff.writeUInt32BE(0, 22);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.alloc(4);
  header.writeUInt16BE(0xffe1, 0);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, payload, ...kept]);
}
