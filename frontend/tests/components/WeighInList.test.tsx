import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Services } from '../../src/app/services';
import { createChanges } from '../../src/data/changes';
import { WeighInList } from '../../src/features/weight/WeighInList';
import { createTestServices, renderWithServices } from './testServices';

// Feature 011 T043: every weigh-in by month, with its change, and an editor that opens in place.

const now = new Date(2026, 11, 14, 8, 30);
const time = (day: number, hour: number, minute: number) =>
  new Date(2026, 11, day, hour, minute).toISOString();

async function seeded(): Promise<Services> {
  const services = await createTestServices({ changes: createChanges(), now: () => now });
  await services.weighIns.saveForDay(
    '2026-11-28',
    { amount: 179, unit: 'lb' },
    new Date(2026, 10, 28, 7, 0).toISOString(),
  );
  await services.weighIns.saveForDay('2026-12-10', { amount: 178.1, unit: 'lb' }, time(10, 7, 0));
  await services.weighIns.saveForDay('2026-12-12', { amount: 177.3, unit: 'lb' }, time(12, 7, 5));
  await services.weighIns.saveForDay('2026-12-14', { amount: 177.7, unit: 'lb' }, time(14, 7, 10));
  return services;
}

const row = (name: RegExp) => screen.getByRole('button', { name });

describe('WeighInList', () => {
  it('groups by month, newest first, with the day, time, change and weight', async () => {
    await renderWithServices(<WeighInList onBack={() => {}} />, await seeded());

    const headings = await screen.findAllByRole('heading', { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual(['December 2026', 'November 2026']);
    const december = screen.getByRole('list', { name: 'December 2026' });
    const rows = within(december).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^Today.*07:10.*\+0\.4.*177\.7 lb$/),
      expect.stringMatching(/^Sat 12 Dec.*07:05.*−0\.8.*177\.3 lb$/),
      expect.stringMatching(/^Thu 10 Dec.*07:00.*−0\.9.*178\.1 lb$/),
    ]);
    const oldest = within(screen.getByRole('list', { name: 'November 2026' })).getByRole('button');
    expect(oldest.textContent).toMatch(/^Sat 28 Nov.*07:00.*179\.0 lb$/);
    expect(oldest.textContent).not.toMatch(/[−+]/);
  });

  it('shows weights and changes in the chosen unit', async () => {
    const services = await seeded();
    await services.settings.setWeightUnit('kg');
    await renderWithServices(<WeighInList onBack={() => {}} />, services);

    expect((await screen.findByRole('button', { name: /^Today/ })).textContent).toMatch(
      /\+0\.2.*80\.6 kg$/,
    );
  });

  it('opens an editor in place with the weight, day, time, Save, Delete and Cancel', async () => {
    const user = userEvent.setup();
    await renderWithServices(<WeighInList onBack={() => {}} />, await seeded());

    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    const editor = screen.getByRole('group', { name: 'Edit weigh-in' });
    expect(within(editor).getByLabelText('Weight')).toHaveValue('177.3');
    expect(within(editor).getByRole('group', { name: 'Unit' })).toBeInTheDocument();
    expect(within(editor).getByLabelText('Day')).toHaveAttribute('type', 'date');
    expect(within(editor).getByLabelText('Day')).toHaveAttribute('max', '2026-12-14');
    expect(within(editor).getByLabelText('Day')).toHaveValue('2026-12-12');
    expect(within(editor).getByLabelText('Time')).toHaveValue('07:05');
    for (const name of ['Save', 'Delete', 'Cancel'])
      expect(within(editor).getByRole('button', { name })).toBeInTheDocument();
  });

  it('saves a change, updates the row and closes the editor', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<WeighInList onBack={() => {}} />, services);
    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    const weight = screen.getByLabelText('Weight');
    await user.clear(weight);
    await user.type(weight, '177.0');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(row(/^Sat 12 Dec/).textContent).toMatch(/177\.0 lb$/));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Edit weigh-in' })).toBeNull());
    expect((await services.weighIns.forDay('2026-12-12'))!.weight).toEqual({
      amount: 177,
      unit: 'lb',
    });
  });

  it('refuses to move onto a day that already has a weigh-in', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<WeighInList onBack={() => {}} />, services);
    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    const day = screen.getByLabelText('Day');
    await user.clear(day);
    await user.type(day, '2026-12-10');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "There's already a weigh-in on Thu 10 Dec.",
    );
    expect((await services.weighIns.forDay('2026-12-12'))!.weight.amount).toBe(177.3);
    expect(screen.getByRole('group', { name: 'Edit weigh-in' })).toBeInTheDocument();
  });

  it('explains a weight out of range and saves nothing', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<WeighInList onBack={() => {}} />, services);
    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    const weight = screen.getByLabelText('Weight');
    await user.clear(weight);
    await user.type(weight, '900');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a weight between 20 and 700 lb',
    );
    expect((await services.weighIns.forDay('2026-12-12'))!.weight.amount).toBe(177.3);
  });

  it('deletes at once', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<WeighInList onBack={() => {}} />, services);
    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: /^Sat 12 Dec/ })).toBeNull());
    expect(await services.weighIns.forDay('2026-12-12')).toBeNull();
  });

  it('discards changes on Cancel', async () => {
    const user = userEvent.setup();
    const services = await seeded();
    await renderWithServices(<WeighInList onBack={() => {}} />, services);
    await user.click(await screen.findByRole('button', { name: /^Sat 12 Dec/ }));

    await user.clear(screen.getByLabelText('Weight'));
    await user.type(screen.getByLabelText('Weight'), '150');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('group', { name: 'Edit weigh-in' })).toBeNull());
    expect(row(/^Sat 12 Dec/).textContent).toMatch(/177\.3 lb$/);
    expect((await services.weighIns.forDay('2026-12-12'))!.weight.amount).toBe(177.3);
  });

  it('says there are none yet and links back to Trends', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    await renderWithServices(
      <WeighInList onBack={onBack} />,
      await createTestServices({ now: () => now }),
    );

    expect(await screen.findByText('No weigh-ins yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to Trends' }));
    expect(onBack).toHaveBeenCalled();
  });
});
