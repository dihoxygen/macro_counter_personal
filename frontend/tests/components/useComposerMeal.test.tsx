import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ServicesProvider, type Services } from '../../src/app/services';
import { useComposerMeal } from '../../src/features/add-food/useComposerMeal';
import { createTestServices } from './testServices';

// Feature 009 T077 (contracts §10): the composer's meal follows the clock until picked, and is never stored.

let current: Date;

async function setup(start: Date) {
  current = start;
  const services = await createTestServices({ now: () => current });
  // Faked only after the database is open: IndexedDB keeps its real timers.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider services={services}>{children}</ServicesProvider>
  );
  const rendered = renderHook(() => useComposerMeal(), { wrapper });
  return { ...rendered, services, wrapper };
}

/** Moves the clock and fires every timer that came due. */
function advanceTo(next: Date) {
  const ms = next.getTime() - current.getTime();
  current = next;
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useComposerMeal', () => {
  it('follows the time of day, and moves on at the next window while nothing is picked', async () => {
    const { result } = await setup(new Date(2026, 11, 8, 15, 59, 59));
    expect(result.current).toMatchObject({ selected: 'lunch', picked: null });

    advanceTo(new Date(2026, 11, 8, 16, 0, 0));
    expect(result.current.selected).toBe('dinner');

    advanceTo(new Date(2026, 11, 8, 22, 0, 0));
    expect(result.current.selected).toBe('snacks');
  });

  it('holds a pick across window starts and across logging', async () => {
    const { result, rerender } = await setup(new Date(2026, 11, 8, 15, 30));
    act(() => result.current.pick('breakfast'));
    expect(result.current).toMatchObject({ selected: 'breakfast', picked: 'breakfast' });

    advanceTo(new Date(2026, 11, 8, 16, 30));
    rerender(); // as after logging something
    expect(result.current.selected).toBe('breakfast');
  });

  it('clears the pick on a day change', async () => {
    const { result } = await setup(new Date(2026, 11, 8, 23, 50));
    act(() => result.current.pick('dinner'));

    advanceTo(new Date(2026, 11, 9, 0, 1));
    expect(result.current).toMatchObject({ selected: 'snacks', picked: null });
  });

  it('starts from the time again on a remount, and stores nothing', async () => {
    const { result, unmount, wrapper, services } = await setup(new Date(2026, 11, 8, 12, 0));
    act(() => result.current.pick('dinner'));
    unmount();

    const again = renderHook(() => useComposerMeal(), { wrapper });
    expect(again.result.current).toMatchObject({ selected: 'lunch', picked: null });
    vi.useRealTimers();
    await expectNothingStored(services);
  });
});

async function expectNothingStored(services: Services) {
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
  expect(await services.entries.listAll()).toEqual([]);
  expect(await services.savedFoods.listQuickPicks('2026-12-08')).toEqual([]);
}
