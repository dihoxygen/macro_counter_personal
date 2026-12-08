# Research: Calorie Goal and Progress Bar

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-11-20

The Technical Context had no open unknowns: the stack, storage and sync are set by features 001–007. These are the design decisions the feature needed, each checked against the existing code.

## R1. A separate `calorieGoal` record, not a field on the protein goal

- **Decision**: Store the calorie goal as its own record type, `calorieGoal` (`{ id, createdAt, updatedAt, schemaVersion, effectiveFrom, kcal | null }`), with its own local store, server table and sync type. It mirrors the protein goal (`goal`) field for field.
- **Rationale**: FR-004 says the two goals are independent. Sync resolves conflicts per record (last writer wins on the server-corrected `updatedAt`, 007). If one record held both values, setting the calorie goal on one device and the protein goal on another on the same day would conflict, and one change would be lost. Separate records cannot collide. Keeping them separate also means clearing one goal never touches the other.
- **Alternatives considered**:
  - *Add `kcal` to the existing `goal` record*: older devices would push protein goal edits without `kcal` and wipe it, unless the server treated a missing field as "keep", which is a new and subtle merge rule. It also brings back the same-day conflict above. Rejected.
  - *One generic `goals` table with a `kind` column*: it would mean migrating the existing table and changing its unique key `(user_id, effective_from)`. That's more risk for no gain at two goal kinds (Principle V). Rejected.

## R2. Server: mirror the protein goal tables and rules

- **Decision**: Add `macro_data.calorie_goals` and `macro_data.calorie_goal_aliases` in one EF Core migration, with the same columns, indexes, cascade-on-user-delete foreign keys and natural key `(user_id, effective_from)` as `protein_goals`. The check constraint is `kcal is null or (kcal > 0 and kcal <= 20000)`. `SyncStore.UpsertGoalAsync` is generalised over a small goal-table descriptor (table, alias table, value column) so both goal types share one tested code path. `SyncValidator` gets `IsValid(CalorieGoalDto)` with `MaxCalorieGoal = 20_000`. `PullAsync` reads the new table in the same repeatable-read snapshot.
- **Rationale**: The protein goal's conflict rules are already documented and tested in 007: last writer wins on the corrected time, and two records for the same day merge into one through the alias table. Reusing them satisfies Principle III's "deterministic, documented, tested" rule without inventing anything. Generalising instead of copying keeps one implementation to maintain.
- **Alternatives considered**: Copy-pasting `UpsertGoalAsync`. That's simpler today, but two copies of the conflict logic would drift. Rejected.

## R3. Older app versions and the new record type

- **Decision**: The server always sends `calorieGoal` changes in pulls. In this feature the device's pull parser also skips record types it does not know instead of rejecting the whole page. That's forward compatibility for the next new type.
- **Rationale**: Today's client (`api/sync.ts`) parses each pulled change against a closed union, so a version from before this feature would reject a page containing a `calorieGoal` and show "sync failing". The app is a PWA with `registerType: 'autoUpdate'`, `skipWaiting` and `clientsClaim`, so an open old tab picks up the new version the next time it checks for updates and reloads. It has to be online to pull, so it can also update. During that short window nothing is lost: the pull is not applied, the cursor does not move, and the next pull after the update gets everything. With only the owner and a few friends, this is acceptable and is noted in the rollout steps.
- **Alternatives considered**: Sending calorie goals only to clients that declare support. An old client's cursor would move past those revisions, so after updating it would never receive them unless a migration reset the cursor. That's real complexity for a window that lasts minutes. Rejected.

## R4. Device storage: IndexedDB version 3

- **Decision**: Raise `SCHEMA_VERSION` to 3. Migration 3 creates the `calorieGoals` store (key `id`, unique index `effectiveFrom`) and nothing else. Add `calorieGoal:${id}` to `OutboxKey`, `'calorieGoal'` to `ChangedType`, a `IdbCalorieGoalRepository` (same shape as `IdbProteinGoalRepository`: `setGoal(effectiveFrom, kcal)`, `listAll()`), and `calorieGoal` handling in `remoteApply` (upsert, natural-key replace, merge to canonical id), the sync push builder and `lockedData`.
- **Rationale**: This matches the protein goal path exactly, and the migration is additive, so existing data is untouched. Legacy adoption (pre-sync data) needs no change, because calorie goals never existed before sync.
- **Alternatives considered**: None worth keeping; the structure is set by 007.

## R5. One pinned bar for every screen, mounted in `App`

- **Decision**: A new `CalorieBar` component renders in `App` above both the always-mounted Today screen and the other views. It is `position: sticky; top: 0`, and it is only inside the signed-in app, so sign-in and setup never show it. Its data comes from a `useTodayCalories()` hook: today's entries (`entries.listByDay(today)`) summed by the existing `sumMacros`, plus `goalForDay` over the calorie goal history. Today's key comes from the existing `useCurrentDayKey`, so midnight rolls over. Pending calories of an open estimate are lifted from `Composer` through `TodayScreen` to `App` alongside the pending protein that already flows the same way.
- **Rationale**: The clarification says the bar is on every signed-in screen and always shows today. Mounting it once, above the view switch, means it never remounts or flickers when the person moves between views, and keeps it out of each screen's own code. Sticky positioning keeps it in view while a long screen scrolls, with no JavaScript.
- **Alternatives considered**: Rendering the bar inside each screen's header. That's six call sites and a remount on every view change. Rejected.

## R6. Telling the bar about local writes

- **Decision**: `Changes.emit` gets a `source: 'local' | 'remote'` argument (default `'remote'`, so existing callers keep their meaning). A new `createUserRepositories(db, changes, notifySync)` builds one account's repositories for both `main.tsx` and the component tests; each write nudges sync and emits its type as `'local'`. `useRemoteChanges` keeps its current meaning by ignoring local events. A new `useDataChanges(scope, ...types)` counts remote changes only (`'remote'`) or both (`'any'`), and `useTodayCalories` uses `'any'`.
- **Built**: the entry-version repository (restores) now gets the same write callback. Before this feature it had none, so a restore waited for the next sync poll instead of nudging sync straight away.
- **Rationale**: Today, screens find out about their own writes through props (`refreshKey`, `onLogged`). The bar sits above all screens, so a food logged from Recent foods, an edit in History or a restore must still reach it (FR-010). Repositories are the single place every write passes through (Principle III), so they're the right place to announce writes. Leaving `useRemoteChanges` as it is avoids extra reloads in existing screens that already refresh themselves.
- **Alternatives considered**: Threading callbacks from every screen up to `App`. That's fragile, and a missed path would leave the bar stale. Rejected.

## R7. Nutrition math: one generic progress function

- **Decision**: Rename `domain/nutrition/proteinProgress.ts` to `goalProgress.ts`, with unit-free `goalProgress(logged, goal)` → `{ logged, goal, remaining, exceeded, met }` and `goalSegments(logged, pending, goal)` → `{ loggedPct, pendingPct }`. `proteinProgress`/`proteinSegments` stay as typed wrappers in grams, and `calorieProgress`/`calorieSegments` are added as wrappers in kcal, so units stay explicit at every call site. `domain/goals.ts`'s `goalForDay` takes the amount field as a parameter (`'grams' | 'kcal'`).
- **Rationale**: The math is identical for both goals. One implementation at 100% coverage is easier to trust (Principle II) than two copies. The typed wrappers satisfy "quantities carry explicit units" at the call sites.
- **Alternatives considered**: A separate `calorieProgress.ts` copied from protein. Rejected for duplication.

## R8. Showing "over" without relying on colour

- **Decision**: Over the goal, the bar is full and gets an `over` class. That gives a different fill colour *and* a diagonal-stripe pattern, plus the text "N kcal over" in the line above it. `role="progressbar"` with `aria-valuenow` capped at the goal and `aria-valuetext` like "2,200 of 2,000 kcal, 200 over".
- **Rationale**: FR-009 and FR-013 call for an over state that doesn't rely on colour alone, and is readable by screen readers. Neutral wording follows the spec's assumptions.

## R9. Goals screen

- **Decision**: The `goal` view's title becomes "Goals", and `GoalSettings` holds two independent forms, protein (g) and calories (kcal), each with its own Save and Clear. The calorie field rejects empty, 0, negative and over-20,000 values with "Enter a calorie goal between 1 and 20,000 kcal". The Today screen's prompt reads "Set a calorie goal" when none applies; it sits next to the existing protein prompt in the totals panel.
- **Rationale**: Separate forms mean saving one goal can't resave the other (FR-004). Reusing the screen keeps navigation unchanged (the nav button already says "Goal settings").

## R10. Past days

- **Decision**: `useDayLog` also loads the calorie goal history, and `TotalsPanel` shows the Calories total as "1,850 / 2,000 kcal" when a calorie goal applied that day. History therefore shows each day against its own goal (spec edge case "Past days").
- **Rationale**: This is a small change that reuses `goalForDay`, and it keeps today's totals panel and the pinned bar consistent (SC-003).

## R11. Export

- **Decision**: The export file gains a `calorieGoals` array and `formatVersion` goes from 1 to 2.
- **Rationale**: FR-006. The app never reads export files back, so nothing else depends on the version. The bump tells anyone parsing the file that its shape changed.

## R12. Removing the splash intro

- **Decision**: Delete `features/splash/` (gate, intro, timeline, CSS), `data/introSession.ts`, `public/fonts/intro/`, the `SplashGate` wrapper in `main.tsx`, and their tests: `SplashGate`/`SplashIntro` component tests, `introSession`/`timeline`/`flicker` unit tests, `e2e/splash.spec.ts` and the offline intro test. Also remove the `macro.introPlayed` init scripts from `e2e/test.ts` and `e2e/auth/remember-user.spec.ts`, and `woff2` from the service worker's precache glob. An e2e test asserts that a new session lands on the first screen with no intro. The CSP is unchanged (`font-src 'self'` still covers any future fonts).
- **Rationale**: FR-017 says remove, not hide. Nothing else uses the intro fonts (only `splash.css` has `@font-face`), so dropping them shrinks the precache too. A leftover `macro.introPlayed` in `sessionStorage` is ignored, and it dies with the tab anyway, so no cleanup code is needed.
- **Alternatives considered**: A feature flag to turn the intro off. Rejected under Principle V; spec 005's documents stay as history if it's ever wanted back.

## R13. Backup retention and user removal

- **Decision**: No change. The new tables cascade-delete with the user like every other `macro_data` table. Backups follow the retention already stated in 007's plan.
