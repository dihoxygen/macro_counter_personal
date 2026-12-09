import { item } from '../../src/test/meals';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EstimateError, type Estimate, type EstimateErrorCode } from '../../src/api/estimates';
import App from '../../src/App';
import { toDayKey } from '../../src/domain/days';
import type { Services } from '../../src/app/services';
import { FakeCameraService } from './fakeCamera';
import { createTestServices, renderWithServices } from './testServices';
import { bananaItem, eggItem, estimateOf, pendingUntilAborted, toastItem } from './fixtures';

// Feature 004: describe, review and confirm a food (User Story 1, contracts/today-ui.md), now inside the add box (010).

const today = () => toDayKey(new Date());

type User = ReturnType<typeof userEvent.setup>;

/** Opens the add box from the tab bar's +, picks the meal, then the way to add (010). */
async function openAdd(user: User, meal = 'Lunch', method: string | null = 'Description') {
  await user.click(await screen.findByRole('button', { name: 'Add food' }));
  const dialog = screen.getByRole('dialog', { name: 'Add food' });
  await user.click(within(dialog).getByRole('button', { name: new RegExp(`^${meal}`) }));
  if (method) await user.click(within(dialog).getByRole('button', { name: method }));
  return screen.getByRole('region', { name: 'Log food' });
}

async function setup(
  estimateFromText: (d: string, s: AbortSignal) => Promise<Estimate>,
  overrides: Partial<Services> = {},
  method: string | null = 'Description',
) {
  const user = userEvent.setup();
  const rendered = await renderWithServices(<App />, {
    estimateFromText: vi.fn(estimateFromText) as never,
    ...overrides,
  });
  const composer = await openAdd(user, 'Lunch', method);
  return { user, composer, ...rendered };
}

const field = (composer: HTMLElement) => within(composer).getByLabelText('What did you eat?');

async function describeFood(user: User, composer: HTMLElement, text = '1 medium banana') {
  await user.type(field(composer), text);
  await user.click(within(composer).getByRole('button', { name: 'Estimate' }));
}

const boxClosed = () =>
  vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add food' })).not.toBeInTheDocument());

describe('Composer: describe on Today', () => {
  it('(a) the Description step has the description field and an Estimate button', async () => {
    const { composer } = await setup(async () => estimateOf(bananaItem));
    expect(field(composer)).toBeInTheDocument();
    expect(within(composer).getByRole('button', { name: 'Estimate' })).toBeInTheDocument();
  });

  it('(b) Enter sends and the review card appears on Today', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await user.type(field(composer), 'banana{Enter}');

    expect(await screen.findByRole('region', { name: 'Review estimate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
    expect(services.estimateFromText).toHaveBeenCalledWith('banana', expect.any(AbortSignal));
  });

  it('(c) Shift+Enter adds a newline and does not send', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await user.type(field(composer), 'egg{Shift>}{Enter}{/Shift}toast');

    expect(field(composer)).toHaveValue('egg\ntoast');
    expect(services.estimateFromText).not.toHaveBeenCalled();
  });

  it('(d) Enter during IME composition does not send', async () => {
    const { composer, services } = await setup(async () => estimateOf(bananaItem));
    fireEvent.change(field(composer), { target: { value: 'たまご' } });
    fireEvent.keyDown(field(composer), { key: 'Enter', isComposing: true });

    expect(services.estimateFromText).not.toHaveBeenCalled();
  });

  it('(e) Confirm logs the item, closes the box and shows it on the Log tab; the field is empty next time', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    await boxClosed();
    const list = await screen.findByRole('list', { name: /entries/i });
    expect(await within(list).findByText('Banana')).toBeInTheDocument();
    expect((await services.entries.listByDay(today())).map((e) => e.name)).toEqual(['Banana']);

    const again = await openAdd(user);
    expect(field(again)).toHaveValue('');
    expect(field(again)).toHaveFocus();
  });

  it('(f) Discard logs nothing and keeps the description', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer, 'banana');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));

    expect(screen.queryByRole('region', { name: 'Review estimate' })).not.toBeInTheDocument();
    expect(field(composer)).toHaveValue('banana');
    expect(await services.entries.listByDay(today())).toEqual([]);
  });

  it('(g) while the card is open, it takes the place of the disabled description', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);
    await screen.findByRole('region', { name: 'Review estimate' });

    expect(field(composer)).not.toBeVisible();
    expect(field(composer)).toBeDisabled();
    expect(within(composer).queryByRole('button', { name: 'Estimate' })).not.toBeInTheDocument();
  });

  it('(h) focus moves to the card when it opens', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);
    const card = await screen.findByRole('region', { name: 'Review estimate' });

    await vi.waitFor(() => expect(card.contains(document.activeElement)).toBe(true));
  });

  it('(i) shows progress with Cancel in the card area; Cancel keeps the text', async () => {
    const pending = pendingUntilAborted();
    const { user, composer, services } = await setup(pending.fn as never);
    await describeFood(user, composer, 'banana');

    expect(within(composer).getByRole('status')).toHaveTextContent(/estimating/i);
    await user.click(within(composer).getByRole('button', { name: 'Cancel' }));

    expect(pending.signal()?.aborted).toBe(true);
    expect(within(composer).queryByRole('status')).not.toBeInTheDocument();
    expect(field(composer)).toHaveValue('banana');
    expect(await services.entries.listByDay(today())).toEqual([]);
  });

  it.each<EstimateErrorCode>([
    'invalid_request',
    'invalid_ai_response',
    'ai_unavailable',
    'ai_timeout',
    'network',
  ])('(j) a %s error shows its message with Retry and Enter manually', async (code) => {
    const { user, composer, services } = await setup(async () => {
      throw new EstimateError(code);
    });
    await describeFood(user, composer, 'banana');

    expect(await within(composer).findByRole('alert')).toHaveTextContent(
      new EstimateError(code).message,
    );
    await user.click(within(composer).getByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(services.estimateFromText).toHaveBeenCalledTimes(2));
    expect(services.estimateFromText).toHaveBeenLastCalledWith('banana', expect.any(AbortSignal));

    await user.click(await within(composer).findByRole('button', { name: 'Enter manually' }));
    expect(within(composer).getByRole('textbox', { name: 'Food name' })).toBeVisible();
    expect(field(composer)).toHaveValue('banana');
  });

  it.each<EstimateErrorCode>(['quota_exceeded', 'rate_limited'])(
    '(j) a %s refusal keeps manual entry one click away (FR-019)',
    async (code) => {
      const { user, composer } = await setup(async () => {
        throw new EstimateError(code, { scope: 'user_daily', resetAt: '2026-10-15T00:00:00Z' });
      });
      await describeFood(user, composer);

      expect(await within(composer).findByRole('alert')).toHaveTextContent(
        code === 'quota_exceeded' ? /reached today's AI lookup limit/ : /wait a minute/i,
      );
      await user.click(within(composer).getByRole('button', { name: 'Enter manually' }));
      expect(within(composer).getByRole('textbox', { name: 'Food name' })).toBeVisible();
    },
  );

  it("(k) an unrecognized estimate shows Couldn't identify food with Retry and Enter manually", async () => {
    const { user, composer, services } = await setup(async () => estimateOf());
    await describeFood(user, composer, 'asdf');

    expect(
      await within(composer).findByText(
        'Couldn’t identify food. Try describing it differently, or enter it manually.',
      ),
    ).toBeInTheDocument();
    await user.click(within(composer).getByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(services.estimateFromText).toHaveBeenCalledTimes(2));
    await user.click(await within(composer).findByRole('button', { name: 'Enter manually' }));
    expect(within(composer).getByRole('textbox', { name: 'Food name' })).toBeVisible();
  });

  it('(l) shows the card’s protein as pending and follows edits', async () => {
    const shake = {
      ...bananaItem,
      name: 'Shake',
      macros: { kcal: 216, proteinG: 54, carbsG: 0, fatG: 0 },
    };
    const user = userEvent.setup();
    const services = await createTestServices({
      estimateFromText: vi.fn(async () => estimateOf(shake)) as never,
    });
    await services.goals.setGoal(today(), 150);
    await services.entries.create({
      dayKey: today(),
      loggedAt: new Date().toISOString(),
      name: 'Logged',
      items: [
        {
          name: 'Logged',
          quantity: { amount: 100, unit: 'g' },
          macros: { kcal: 384, proteinG: 96, carbsG: 0, fatG: 0 },
          source: 'manual',
          savedFoodId: null,
        },
      ],
      mealCategory: 'lunch',
    });
    await renderWithServices(<App />, services);
    const composer = await openAdd(user);
    await describeFood(user, composer, 'shake');

    expect(await screen.findByText('+54 g pending')).toBeInTheDocument();
    const item = screen.getByRole('group', { name: 'Shake' });
    await user.click(within(item).getByRole('button', { name: 'Edit' }));
    const protein = within(item).getByLabelText('Protein (g)');
    await user.clear(protein);
    await user.type(protein, '40');
    await user.click(within(item).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('+40 g pending')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByText(/pending/)).not.toBeInTheDocument();
  });

  it('(m) a card confirmed after midnight is logged to the new day and shown on Today', async () => {
    let clock = new Date(2026, 9, 8, 23, 59);
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem), {
      now: () => clock,
    });
    await describeFood(user, composer);
    await screen.findByRole('region', { name: 'Review estimate' });

    clock = new Date(2026, 9, 9, 0, 1);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await vi.waitFor(async () =>
      expect((await services.entries.listByDay('2026-10-09')).map((e) => e.name)).toEqual([
        'Banana',
      ]),
    );
    const list = await screen.findByRole('list', { name: /entries/i });
    expect(await within(list).findByText('Banana')).toBeInTheDocument();
  });
});

// Ported from AddFoodText.test.tsx: the review behaviour is unchanged, only where it appears.
describe('Composer: review behaviour (ported)', () => {
  it('sends only the description', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer, '1 medium banana');
    expect(services.estimateFromText).toHaveBeenCalledWith(
      '1 medium banana',
      expect.any(AbortSignal),
    );
  });

  it('shows the item, the assumed portion, formatted macros and an AI estimate label', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);

    const item = await screen.findByRole('group', { name: 'Banana' });
    expect(within(item).getByText('1 medium banana (~118 g)')).toBeInTheDocument();
    expect(within(item).getByText('105 kcal')).toBeInTheDocument();
    expect(within(item).getByText('1.3 g')).toBeInTheDocument();
    expect(within(item).getByText('27 g')).toBeInTheDocument();
    expect(within(item).getByText('0.4 g')).toBeInTheDocument();
    expect(within(composer).getByText(/ai estimate/i)).toBeInTheDocument();
  });

  it('shows per-item rows plus a combined total for several foods', async () => {
    const { user, composer } = await setup(async () => estimateOf(eggItem, toastItem));
    await describeFood(user, composer, 'egg and toast');

    const card = await screen.findByRole('region', { name: 'Review estimate' });
    expect(within(card).getByRole('group', { name: 'Egg' })).toBeInTheDocument();
    expect(within(card).getByRole('group', { name: 'Toast' })).toBeInTheDocument();
    const total = within(card).getByRole('group', { name: /total/i });
    expect(within(total).getByText('147 kcal')).toBeInTheDocument();
    expect(within(total).getByText('9.9 g')).toBeInTheDocument();
  });

  it('a calorie_macro_mismatch flag shows a warning and blocks Confirm until accepted', async () => {
    const flagged = {
      ...bananaItem,
      macros: { ...bananaItem.macros, kcal: 400 },
      flags: ['calorie_macro_mismatch' as const],
    };
    const { user, composer, services } = await setup(async () => estimateOf(flagged));
    await describeFood(user, composer);

    const item = await screen.findByRole('group', { name: 'Banana' });
    expect(within(item).getByText(/calories don.t match/i)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeDisabled();

    await user.click(within(item).getByRole('button', { name: /yes, these values are right/i }));
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await vi.waitFor(async () =>
      expect((await services.entries.listByDay(today()))[0]!.items[0]!.macros.kcal).toBe(400),
    );
  });

  it('a large_portion flag also needs acceptance', async () => {
    const big = {
      ...bananaItem,
      portion: { amount: 2500, unit: 'g' as const },
      flags: ['large_portion' as const],
    };
    const { user, composer } = await setup(async () => estimateOf(big));
    await describeFood(user, composer);

    const item = await screen.findByRole('group', { name: 'Banana' });
    expect(within(item).getByText(/unusually large portion/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('saves the edited value, not the AI value, and records the source as ai-edited', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);

    const item = await screen.findByRole('group', { name: 'Banana' });
    await user.click(within(item).getByRole('button', { name: 'Edit' }));
    const protein = within(item).getByLabelText(/protein/i);
    await user.clear(protein);
    await user.type(protein, '2');
    await user.click(within(item).getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await vi.waitFor(async () => expect(await services.entries.listByDay(today())).toHaveLength(1));
    const [entry] = await services.entries.listByDay(today());
    expect(entry!.items[0]!.macros.proteinG).toBe(2);
    expect(entry!.items[0]!.source).toBe('ai-edited');
  });

  it('rejects an invalid edit with an inline error', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);

    const item = await screen.findByRole('group', { name: 'Banana' });
    await user.click(within(item).getByRole('button', { name: 'Edit' }));
    const fat = within(item).getByLabelText(/fat/i);
    await user.clear(fat);
    await user.type(fat, '-3');
    await user.click(within(item).getByRole('button', { name: 'Done' }));

    expect(within(item).getByRole('alert')).toHaveTextContent(/0 or more/i);
  });

  it('confirming an unedited estimate logs one meal, every food with source ai (feature 009)', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(eggItem, toastItem));
    await describeFood(user, composer, 'egg and toast');
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    await vi.waitFor(async () => expect(await services.entries.listByDay(today())).toHaveLength(1));
    const [meal] = await services.entries.listByDay(today());
    expect(meal!.name).toBe('Egg, Toast');
    expect(meal!.items.map((i) => [i.name, i.source])).toEqual([
      ['Egg', 'ai'],
      ['Toast', 'ai'],
    ]);
  });

  it('does not submit an empty description', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem));
    await user.click(within(composer).getByRole('button', { name: 'Estimate' }));
    await user.type(field(composer), '   {Enter}');
    expect(services.estimateFromText).not.toHaveBeenCalled();
  });
});

// Feature 004 User Story 3, laid out by 010: the ways to add are steps of the add box (FR-009 to FR-011).
describe('Composer: entry methods', () => {
  it('(c) keeps each step’s draft when going Back and choosing another way', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    const back = () => user.click(screen.getByRole('button', { name: 'Back' }));
    const choose = (name: string) =>
      user.click(within(screen.getByRole('dialog', { name: 'Add food' })).getByRole('button', { name }));
    await user.type(field(composer), 'banana');

    await back();
    await choose('Manual');
    expect(field(composer)).not.toBeVisible();
    await user.type(within(composer).getByLabelText('Food name'), 'Boiled egg');

    await back();
    await choose('Photo');
    expect(within(composer).getByLabelText('Food name')).not.toBeVisible();
    await user.upload(
      within(composer).getByLabelText('Existing photo file'),
      new File(['x'], 'meal.jpg', { type: 'image/jpeg' }),
    );
    expect(await within(composer).findByRole('img', { name: 'Selected photo' })).toBeVisible();

    await back();
    await choose('Description');
    expect(field(composer)).toBeVisible();
    expect(field(composer)).toHaveValue('banana');

    await back();
    await choose('Manual');
    expect(within(composer).getByLabelText('Food name')).toHaveValue('Boiled egg');
    await back();
    await choose('Photo');
    expect(within(composer).getByRole('img', { name: 'Selected photo' })).toBeVisible();
  });

  it('(d) when AI lookup is unavailable, Photo and Description are disabled and Manual works', async () => {
    const { composer } = await setup(
      async () => estimateOf(bananaItem),
      { getStatus: vi.fn(async () => ({ aiAvailable: false })) },
      null,
    );
    expect(
      await within(composer).findByText(
        'AI lookup is unavailable right now. You can still enter the food manually.',
      ),
    ).toBeInTheDocument();
    expect(within(composer).getByRole('button', { name: 'Description' })).toBeDisabled();
    expect(within(composer).getByRole('button', { name: 'Photo' })).toBeDisabled();
    expect(within(composer).getByRole('button', { name: 'Manual' })).toBeEnabled();
    expect(within(composer).getByRole('button', { name: 'Recent meals' })).toBeEnabled();
  });

  it('(e) offline, says why, does not ask the server, and manual entry still logs', async () => {
    const getStatus = vi.fn(async () => ({ aiAvailable: true }));
    const { user, composer, services } = await setup(
      async () => estimateOf(bananaItem),
      { aiBlockedReason: 'offline', getStatus },
      null,
    );
    expect(
      within(composer).getByText(
        'Sign in or reconnect to use AI lookup. You can still enter the food manually.',
      ),
    ).toBeInTheDocument();
    expect(within(composer).getByRole('button', { name: 'Description' })).toBeDisabled();
    expect(within(composer).getByRole('button', { name: 'Photo' })).toBeDisabled();
    expect(getStatus).not.toHaveBeenCalled();

    await user.click(within(composer).getByRole('button', { name: 'Manual' }));
    await user.type(within(composer).getByLabelText('Food name'), 'Boiled egg');
    await user.type(within(composer).getByLabelText('Amount'), '50');
    await user.type(within(composer).getByLabelText('Calories (kcal)'), '78');
    await user.type(within(composer).getByLabelText('Protein (g)'), '6.3');
    await user.type(within(composer).getByLabelText('Carbs (g)'), '0.6');
    await user.type(within(composer).getByLabelText('Fat (g)'), '5.3');
    await user.click(within(composer).getByRole('button', { name: /^save$/i }));
    await vi.waitFor(async () =>
      expect((await services.entries.listByDay(today())).map((e) => e.name)).toEqual([
        'Boiled egg',
      ]),
    );
  });

  it('online: checks AI status once (ported from AddFood.test.tsx)', async () => {
    const getStatus = vi.fn(async () => ({ aiAvailable: true }));
    await setup(async () => estimateOf(bananaItem), { getStatus });
    expect(getStatus).toHaveBeenCalledTimes(1);
  });

  it('(f) while a card is open there is no way back to another step', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);
    await screen.findByRole('region', { name: 'Review estimate' });
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('(g) an open card survives closing and reopening the box', async () => {
    const { user, composer } = await setup(async () => estimateOf(bananaItem));
    await describeFood(user, composer);
    await screen.findByRole('region', { name: 'Review estimate' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Add food' }));
    expect(screen.getByRole('region', { name: 'Review estimate' })).toBeInTheDocument();
  });

  it('(h) closing the box turns the live camera off', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const camera = new FakeCameraService({ support: 'live' });
    const user = userEvent.setup();
    await renderWithServices(<App />, { camera });
    const composer = await openAdd(user, 'Lunch', 'Photo');
    await user.click(within(composer).getByRole('button', { name: 'Camera' }));
    await screen.findByLabelText('Camera preview');
    expect(camera.liveSessions()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(camera.liveSessions()).toEqual([]);
    vi.restoreAllMocks();
  });
});

describe('Composer: after a manual save', () => {
  it('closes the box, and the form is empty next time', async () => {
    const { user, composer, services } = await setup(async () => estimateOf(bananaItem), {}, 'Manual');
    await user.type(within(composer).getByLabelText('Food name'), 'Boiled egg');
    await user.type(within(composer).getByLabelText('Amount'), '50');
    await user.type(within(composer).getByLabelText('Calories (kcal)'), '78');
    await user.type(within(composer).getByLabelText('Protein (g)'), '6.3');
    await user.type(within(composer).getByLabelText('Carbs (g)'), '0.6');
    await user.type(within(composer).getByLabelText('Fat (g)'), '5.3');
    await user.click(within(composer).getByRole('button', { name: /^save$/i }));

    await boxClosed();
    expect(await services.entries.listByDay(today())).toHaveLength(1);
    const again = await openAdd(user, 'Lunch', 'Manual');
    expect(within(again).getByLabelText('Food name')).toHaveValue('');
  });
});

// Feature 009 T079 (FR-025, FR-027), laid out by 010: the add box asks for the meal first and every path saves there.
describe('Composer: the meal chosen before logging', () => {
  const afternoon = new Date(2026, 11, 8, 15, 30); // Lunch by the clock

  async function mealSetup(meal: string | null = null, overrides: Partial<Services> = {}) {
    const user = userEvent.setup();
    const services = await createTestServices({
      now: () => afternoon,
      estimateFromText: vi.fn(async () => estimateOf(eggItem, toastItem, bananaItem)) as never,
      ...overrides,
    });
    await services.entries.create({
      dayKey: '2026-12-07',
      loggedAt: '2026-12-07T12:00:00.000Z',
      name: 'Rice, Beans',
      mealCategory: 'lunch',
      items: [item('Rice', { kcal: 200 }), item('Beans', { kcal: 120 })],
    });
    await renderWithServices(<App />, services);
    await user.click(await screen.findByRole('button', { name: 'Add food' }));
    const dialog = screen.getByRole('dialog', { name: 'Add food' });
    if (meal) await user.click(within(dialog).getByRole('button', { name: new RegExp(`^${meal}`) }));
    return { user, services, dialog, composer: screen.getByRole('region', { name: 'Log food' }) };
  }

  const mealField = (container: HTMLElement) =>
    within(container).getByRole('combobox', { name: 'Meal' });
  const logged = (services: Services) => services.entries.listByDay(toDayKey(afternoon));

  it('marks Lunch as now at 3:30 pm', async () => {
    const { dialog } = await mealSetup();
    expect(within(dialog).getByRole('button', { name: /^Lunch/ })).toHaveTextContent('Now');
    expect(within(dialog).getByRole('button', { name: /^Dinner/ })).not.toHaveTextContent('Now');
  });

  it('with Dinner picked, an estimate opens and saves in Dinner', async () => {
    const { user, services, composer } = await mealSetup('Dinner');
    await user.click(within(composer).getByRole('button', { name: 'Description' }));
    await describeFood(user, composer, 'eggs, toast and a banana');
    const card = await screen.findByRole('region', { name: 'Review estimate' });

    expect(mealField(card)).toHaveValue('dinner');
    await user.click(within(card).getByRole('button', { name: 'Confirm' }));
    await vi.waitFor(async () => expect(await logged(services)).toHaveLength(1));
    expect((await logged(services))[0]!.mealCategory).toBe('dinner');
  });

  it('with Dinner picked, the manual form saves in Dinner', async () => {
    const { user, services, composer } = await mealSetup('Dinner');
    await user.click(within(composer).getByRole('button', { name: 'Manual' }));

    expect(mealField(composer)).toHaveValue('dinner');
    await user.type(within(composer).getByLabelText('Food name'), 'Soup');
    for (const label of ['Amount', 'Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
      await user.type(within(composer).getByLabelText(label), '10');
    }
    await user.click(within(composer).getByRole('button', { name: /^save$/i }));
    await vi.waitFor(async () => expect(await logged(services)).toHaveLength(1));
    expect((await logged(services))[0]!.mealCategory).toBe('dinner');
  });

  it('a recent meal picked from Recent meals opens in that meal and can be moved before logging', async () => {
    const { user, services, composer } = await mealSetup('Lunch');
    await user.click(within(composer).getByRole('button', { name: 'Recent meals' }));
    await user.click(await within(composer).findByRole('button', { name: /Rice, Beans/ }));
    const sheet = screen.getByRole('region', { name: 'Re-add Rice, Beans' });
    expect(mealField(sheet)).toHaveValue('lunch');

    await user.selectOptions(mealField(sheet), 'Snacks');
    await user.click(within(sheet).getByRole('button', { name: 'Log' }));
    await vi.waitFor(async () => expect(await logged(services)).toHaveLength(1));
    expect((await logged(services))[0]!.mealCategory).toBe('snacks');
  });

  it('a three-item estimate in Lunch has one Meal field and is confirmed as one meal (US5 scenario 9)', async () => {
    const { user, services, composer } = await mealSetup('Lunch');
    const confirmMeal = vi.spyOn(services.log, 'confirmMeal');
    await user.click(within(composer).getByRole('button', { name: 'Description' }));
    await describeFood(user, composer, 'eggs, toast and a banana');
    const card = await screen.findByRole('region', { name: 'Review estimate' });

    expect(within(card).getAllByRole('combobox', { name: 'Meal' })).toHaveLength(1);
    expect(mealField(card)).toHaveValue('lunch');
    for (const name of [eggItem.name, toastItem.name, bananaItem.name]) {
      const itemCard = within(card).getByRole('group', { name });
      expect(within(itemCard).queryByRole('combobox', { name: 'Meal' })).toBeNull();
      expect(within(itemCard).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
      expect(within(itemCard).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    }

    await user.click(within(card).getByRole('button', { name: 'Confirm' }));
    await vi.waitFor(() => expect(confirmMeal).toHaveBeenCalledTimes(1));
    expect(confirmMeal.mock.calls[0]![0]).toMatchObject({ mealCategory: 'lunch' });
    expect(confirmMeal.mock.calls[0]![0].items).toHaveLength(3);
  });
});
