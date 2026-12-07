# Quickstart: Calorie Goal and Progress Bar

How to prove feature 008 works. Details live in [data-model.md](./data-model.md) and [contracts/](./contracts/). This guide only says what to run and what you should see.

## Prerequisites

- The usual local setup from the repository README: PostgreSQL running, backend and frontend dependencies installed.
- Apply the new migration (adds `macro_data.calorie_goals` and `calorie_goal_aliases`):

```bash
dotnet ef database update --project backend/MacroCounter.Api
```

- If the main checkout's dev server holds port 5173, run this worktree's e2e on another port (see the project memory note on worktree port clashes).

## Automated checks

```bash
dotnet test backend/MacroCounter.sln
```

Expect: new sync tests pass for `calorieGoal` push/pull, validation (0, negative, > 20,000, NaN rejected as a whole request), same-day merge, last-writer-wins and cross-user isolation. Existing protein goal tests still pass.

```bash
npm --prefix frontend test
```

Expect: `goalProgress` tests at 100% line and branch coverage (Principle II); calorie goal repository, migration 3, `remoteApply`, export v2 and the pull parser's unknown-type skip pass; `CalorieBar`, `GoalSettings` and `App` component tests pass. No splash tests remain.

```bash
npm --prefix frontend run e2e
```

Expect: `calorie-goal.spec.ts` (set goal → bar on every screen → log food → over state → clear goal), the second-device sync scenario, the 360 px layout check, and `no-intro.spec.ts` pass.

```bash
npm --prefix frontend run lint
```

```bash
npm --prefix frontend run typecheck
```

## Manual walk-through

1. Open the app in a **new** browser window and sign in. **Expect**: Today appears at once, with no intro animation or skip button.
2. With no calorie goal, look at the top. **Expect**: no calorie bar; the totals panel offers **Set a calorie goal**.
3. Open Goals, enter `2000` kcal, Save. **Expect**: back on Today, with the bar at the top reading `0 / 2,000 kcal · 2,000 left`. The protein goal is unchanged.
4. Log a 500 kcal food. **Expect**: `500 / 2,000 kcal · 1,500 left`, a quarter full, matching the totals panel's Calories.
5. Open Previous days, Trends, Goals, Recent foods and Account in turn. **Expect**: the same bar pinned at the top of each, still showing today. Scroll a long screen and the bar stays in view.
6. Log 1,700 kcal more. **Expect**: full bar in the striped *over* style, reading `200 kcal over`.
7. Start an estimate without confirming it. **Expect**: `+N pending` and a lighter segment; the logged number doesn't change.
8. On a second signed-in device, wait for sync. **Expect**: the same goal and bar.
9. Enter `0`, then `25000`, as the calorie goal. **Expect**: the error message each time, and nothing saved.
10. Clear the calorie goal. **Expect**: the bar disappears from every screen; yesterday (in Previous days) still shows `/ 2,000 kcal` if logged under the old goal.
11. Account → download your data. **Expect**: the file has `formatVersion: 2` and a `calorieGoals` array.
12. Resize to 360 px wide. **Expect**: the bar text wraps, with no clipping or sideways scrolling.

## Notes from building it

- Run e2e from a worktree with a scratch Playwright config on free ports (dev server :5175, preview :4175) when the main checkout's servers might be running; see the project memory note on worktree port clashes. A path filter such as `calorie-goal` also matches the worktree's folder name, so filter on `e2e/calorie-goal.spec`.
- The keyboard e2e (`keyboard.spec.ts`) allows up to 12 Tab presses to reach the food field, up from 10: the new **Set a calorie goal** prompt adds one stop when no calorie goal is set.

## Rollout

1. Merge, run the migration in production, deploy (same order as 007).
2. Devices still on the previous version show "sync failing" until they auto-update and reload, normally on their next update check. No data is lost (research R3).
