import { foodPatch } from '../../src/test/meals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ServicesProvider, type Services } from '../../src/app/services';
import type { NewEntry } from '../../src/data/repositories';
import { useTodayCalories } from '../../src/features/calories/useTodayCalories';
import { createTestServices } from './testServices';

let current: Date;

const food = (dayKey: string, kcal: number, name = `Food ${kcal}`): NewEntry => ({
  dayKey,
  loggedAt: `${dayKey}T12:00:00.000Z`,
  name,
  items: [
    {
      name: name,
      quantity: { amount: 100, unit: 'g' },
      macros: { kcal, proteinG: 1, carbsG: 1, fatG: 1 },
      source: 'manual',
      savedFoodId: null,
    },
  ],
  mealCategory: 'lunch',
});

async function setup(prepare?: (services: Services) => Promise<void>) {
  const services = await createTestServices({ now: () => current });
  await prepare?.(services);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider services={services}>{children}</ServicesProvider>
  );
  const hook = renderHook(() => useTodayCalories(), { wrapper });
  await vi.waitFor(() => expect(hook.result.current.loaded).toBe(true));
  return { services, ...hook };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  current = new Date(2026, 10, 20, 12, 0);
});

afterEach(() => {
  vi.useRealTimers();
});

// Feature 008 (research R5, R6): today's calories and goal for the pinned bar, kept current from anywhere.
describe('useTodayCalories', () => {
  it("sums today's kcal only and reads today's calorie goal", async () => {
    const { result } = await setup(async (s) => {
      await s.entries.create(food('2026-11-20', 389));
      await s.entries.create(food('2026-11-20', 122.5));
      await s.entries.create(food('2026-11-19', 900));
      await s.calorieGoals.setGoal('2026-11-18', 2200);
      await s.calorieGoals.setGoal('2026-11-20', 2000);
    });

    expect(result.current).toMatchObject({ loggedKcal: 511.5, goalKcal: 2000 });
  });

  it('has no goal when none applies, or it was cleared', async () => {
    const { result, services } = await setup();
    expect(result.current.goalKcal).toBeNull();

    await act(() => services.calorieGoals.setGoal('2026-11-20', 2000));
    await vi.waitFor(() => expect(result.current.goalKcal).toBe(2000));

    await act(() => services.calorieGoals.setGoal('2026-11-20', null));
    await vi.waitFor(() => expect(result.current.goalKcal).toBeNull());
  });

  it('follows local entry writes: log, edit, delete and restore', async () => {
    const { result, services } = await setup();

    const entry = await act(() => services.entries.create(food('2026-11-20', 500)));
    await vi.waitFor(() => expect(result.current.loggedKcal).toBe(500));

    await act(() =>
      services.entries.update(
        entry.id,
        foodPatch(entry, { macros: { kcal: 650, proteinG: 1, carbsG: 1, fatG: 1 } }),
      ),
    );
    await vi.waitFor(() => expect(result.current.loggedKcal).toBe(650));

    await act(() => services.entries.delete(entry.id));
    await vi.waitFor(() => expect(result.current.loggedKcal).toBe(0));

    const [deleted] = await services.entryVersions.listDeletedForDay('2026-11-20');
    await act(() => services.entryVersions.restore(deleted!.id));
    await vi.waitFor(() => expect(result.current.loggedKcal).toBe(650));
  });

  it('follows changes from another device', async () => {
    // A pull writes behind the repositories' backs and then announces the change as remote.
    let stored: ReturnType<typeof food>[] = [];
    const { result, services } = await setup(async (s) => {
      s.entries = {
        ...s.entries,
        listByDay: async () => stored.map((e, i) => ({ ...e, id: `e${i}` })),
      } as never;
    });
    expect(result.current.loggedKcal).toBe(0);

    stored = [food('2026-11-20', 420)];
    act(() => services.changes.emit(new Set(['entry']), 'remote'));

    await vi.waitFor(() => expect(result.current.loggedKcal).toBe(420));
  });

  it('moves to the new day at midnight', async () => {
    current = new Date(2026, 10, 20, 23, 59, 30);
    const { result } = await setup(async (s) => {
      await s.entries.create(food('2026-11-20', 700));
      await s.entries.create(food('2026-11-21', 250));
      await s.calorieGoals.setGoal('2026-11-20', 2000);
      await s.calorieGoals.setGoal('2026-11-21', 1800);
    });
    expect(result.current).toMatchObject({ loggedKcal: 700, goalKcal: 2000 });

    current = new Date(2026, 10, 21, 0, 0, 10);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    await vi.waitFor(() =>
      expect(result.current).toMatchObject({ loggedKcal: 250, goalKcal: 1800 }),
    );
  });
});
