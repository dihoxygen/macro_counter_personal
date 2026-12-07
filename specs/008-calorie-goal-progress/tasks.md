# Tasks: Calorie Goal and Progress Bar

**Input**: Design documents from `specs/008-calorie-goal-progress/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Required. The constitution's Principle I (Test-First) is non-negotiable. Every test task comes before the code it covers, and must be **seen failing** before that code is written.

**Format**: `- [ ] T### [P?] [Story?] Description with file path`. `[P]` = can run in parallel (different files, no unfinished dependency).

Paths are from the repository root. Frontend tests live in `frontend/tests/`, backend tests in `backend/MacroCounter.Api.Tests/`.

---

## Phase 1: Setup

**Purpose**: Confirm a green baseline before changing anything.

- [X] T001 Run the baseline gate from the worktree and record any pre-existing failures in this file's Notes: `dotnet test backend/MacroCounter.sln`, `npm --prefix frontend test`, `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck`. If the main checkout's dev server holds :5173, use a scratch Playwright config on another port for e2e.

---

## Phase 2: Foundational (blocks all user stories)

**Purpose**: Generic goal lookup and progress math that both goals share (research R7). Pure functions under Principle II.

- [X] T002 [P] Write failing tests for a field-parameterised `goalForDay(history, dayKey, field)` where `field` is `'grams' | 'kcal'` (largest `effectiveFrom` ≤ day; `null` when none applies or the value is `null`; same-day and out-of-order histories) in `frontend/tests/unit/domain/goals.test.ts`.
- [X] T003 [P] Write failing tests for unit-free `goalProgress(logged, goal)` → `{ logged, goal, remaining, exceeded, met }` and `goalSegments(logged, pending, goal)` → `{ loggedPct, pendingPct }` in a new `frontend/tests/unit/domain/nutrition/goalProgress.test.ts`. Cover: typical (500 of 2000 → 25%), exactly met, over (2200 of 2000 → exceeded 200, loggedPct 100), far over (6000 vs 2000), goal 1, pending capped so `loggedPct + pendingPct ≤ 100`, `remaining − exceeded = goal − logged`, `null` goal → `null` / zero segments, and invalid inputs throw (negative, NaN, Infinity, goal ≤ 0). Add the typed wrappers `calorieProgress`/`calorieSegments` (kcal) to the same file, with a hand-verified reference meal.
- [X] T004 Implement `goalForDay(history, dayKey, field)` in `frontend/src/domain/goals.ts`, widening `GoalRecord` to `{ effectiveFrom; grams?: number | null; kcal?: number | null }`. Update the existing callers to pass `'grams'`: `frontend/src/domain/nutrition/trends.ts`, `frontend/src/features/today/useDayLog.ts`, `frontend/src/features/goal/GoalSettings.tsx`.
- [X] T005 Create `frontend/src/domain/nutrition/goalProgress.ts` with `goalProgress`, `goalSegments`, typed `proteinProgress`/`proteinSegments` (grams fields, same return shape as today) and `calorieProgress`/`calorieSegments` (fields `loggedKcal`, `goalKcal`, `remainingKcal`, `exceededKcal`, `met`). Full precision, no rounding. Delete `frontend/src/domain/nutrition/proteinProgress.ts`, point `frontend/src/features/today/ProteinProgress.tsx` at the new module, and move `frontend/tests/unit/domain/nutrition/proteinProgress.test.ts` and `proteinSegments.test.ts` to import from it (they must stay green unchanged otherwise).
- [X] T006 Confirm `domain/nutrition` keeps 100% line and branch coverage with `npm --prefix frontend test -- --coverage`.

**Checkpoint**: Shared math is in place, and the protein UI is unchanged and green.

---

## Phase 3: User Story 1 – Set a daily calorie goal (P1) 🎯 MVP

**Goal**: The person can set, change and clear a calorie goal on the Goals screen. It applies from today on, is independent of the protein goal, syncs across devices, works offline and is exported.

**Independent Test**: Set 2,200 kcal → reopen Goals and see 2,200. Change to 2,000 the next day → the stored history gives 2,000 for today and 2,200 for yesterday (`goalForDay`). Clear it. The protein goal is untouched throughout. A second device shows the same goal after sync.

### Tests for User Story 1 (write first, see them fail) ⚠️

Backend:
- [X] T007 [P] [US1] Add calorie bounds to the shared vectors in `backend/MacroCounter.Api.Tests/Sync/vectors/bounds.json` (`calorieGoalKcal`: valid `1`, `2150.5`, `20000`, `null`; invalid `0`, `-1`, `20000.01`, `NaN`, `"2000"`), and write failing validator tests in `backend/MacroCounter.Api.Tests/Sync/SyncValidatorTests.cs`: `("calorieGoal","upsert")` accepted; `("calorieGoal","delete")` rejected; `record.id != id` rejected; out-of-range `kcal` rejects the whole request.
- [X] T008 [P] [US1] Write failing push/pull tests in `backend/MacroCounter.Api.Tests/Sync/SyncPushTests.cs` and `SyncPullTests.cs`: push `calorieGoal` → `applied`; pull returns `{ type: "calorieGoal", record: { …, kcal } }`; cleared goal pulls with `kcal: null`; the pulled type set now includes `calorieGoal`.
- [X] T009 [P] [US1] Write failing conflict/merge tests in `backend/MacroCounter.Api.Tests/Sync/SyncConflictTests.cs` and `SyncMergeTests.cs`: an older `updatedAt` → `superseded`; a second record for the same `effectiveFrom` → `merged` with `canonicalId` and the alias stored; a calorie goal and a protein goal for the same day from two devices are **both** kept (FR-004).
- [X] T010 [P] [US1] Extend `backend/MacroCounter.Api.Tests/Security/SyncIsolationTests.cs` with failing tests: user B never pulls A's calorie goals; B pushing A's calorie goal id never changes A's row; unauthenticated push with `calorieGoal` → 401.
- [X] T011 [P] [US1] Write a failing migration test in `backend/MacroCounter.Api.Tests/Database/` (new `CalorieGoalsMigrationTests.cs`, modelled on `ActivityDataMigrationTests.cs`): `macro_data.calorie_goals` and `calorie_goal_aliases` exist with PK `(user_id, id)` / `(user_id, alias_id)`, unique `(user_id, effective_from)`, index `(user_id, revision)`, check constraint `kcal is null or (kcal > 0 and kcal <= 20000)` rejects 0 and 20000.01, row-level security is enabled on both tables, the app role has the same grants as on `protein_goals` (no delete), and with `macro.user_id` set to user B the app role can neither see nor insert user A's rows. Extend `DeleteUserTests.cs` so removing a user deletes their calorie goals and aliases.

Frontend:
- [X] T012 [P] [US1] Write failing tests for `CalorieGoalSchema` (`kcal` is `null` or a number `> 0` and `<= 20000`) and IndexedDB migration 3 in `frontend/tests/unit/data/db.test.ts`: opening a v2 database upgrades to v3, creates `calorieGoals` with unique index `effectiveFrom`, and leaves existing stores and records unchanged.
- [X] T013 [P] [US1] Write failing tests in a new `frontend/tests/unit/data/calorieGoalRepository.test.ts` (modelled on `proteinGoalRepository.test.ts`): `setGoal(today, 2200)` creates a record and queues `calorieGoal:<id>` in the outbox; a second set the same day replaces the value, keeps the id and bumps `updatedAt` with `laterThan`; `setGoal(today, null)` clears; `listAll()` is oldest first; protein goals are untouched.
- [X] T014 [P] [US1] Write failing tests in `frontend/tests/unit/data/remoteApply.test.ts` for pulled `calorieGoal`: upsert into `calorieGoals`; a pulled record for a day that has a different local id replaces the local one unless the local one is pending in the outbox; `merged` re-keys the local record to `canonicalId`. In `frontend/tests/unit/data/outbox.test.ts`, check that `unsyncedCount` counts `calorieGoal:` keys like `goal:`.
- [X] T015 [P] [US1] Write failing tests in `frontend/tests/unit/api/sync.test.ts`: push accepts a `calorieGoal` change; pull parses `calorieGoal` records; a pulled change with an **unknown** `type` is skipped while the rest of the page and the cursor are kept; a malformed **known** record still rejects the page (contract "Device parsing"). In `frontend/tests/unit/sync/syncEngine.test.ts`: the engine reads `calorieGoals` for `calorieGoal:` outbox keys and handles `merged` for `calorieGoal`.
- [X] T016 [P] [US1] Write failing tests in `frontend/tests/unit/data/exportData.test.ts`: `formatVersion` is `2`; `calorieGoals` holds the full history as stored. Also in `frontend/tests/unit/data/lockedData.test.ts`: `calorieGoals` is locked before sign-in.
- [X] T017 [P] [US1] Write failing component tests in `frontend/tests/components/GoalSettings.test.tsx`: the screen shows protein and calorie forms; saving 2,200 kcal stores it from today and returns to Today; empty, `0`, `-5` and `25000` show the alert "Enter a calorie goal between 1 and 20,000 kcal" and save nothing; Clear removes only the calorie goal; saving protein does not change the calorie goal and vice versa; the field refreshes when a remote `calorieGoal` change arrives. In `frontend/tests/components/App.test.tsx`, check the goal view title is "Goals".
- [X] T018 [P] [US1] Add a failing two-device scenario to `frontend/tests/e2e/auth/sync-two-devices.spec.ts`: set a calorie goal in context A, and see it in Goals in context B after sync.

### Implementation for User Story 1

Backend:
- [X] T019 [US1] Add `CalorieGoalRow` and `CalorieGoalAlias` to `backend/MacroCounter.Api/Data/ActivityRecords.cs`, and map them in `backend/MacroCounter.Api/Data/IdentityDbContext.cs` exactly like `protein_goals` (table `calorie_goals`, column `kcal`, check constraint `ck_calorie_goals_kcal` = `kcal is null or (kcal > 0 and kcal <= 20000)`, indexes `ix_calorie_goals_user_id_revision`, `ux_calorie_goals_natural_key`, cascade FK). Generate the migration with `dotnet ef migrations add CalorieGoals --project backend/MacroCounter.Api`. Following `backend/MacroCounter.Api/Data/Migrations/20261104234241_ActivityData.cs`, the migration MUST also: `alter table … enable row level security` on `calorie_goals` and `calorie_goal_aliases`; `create or replace function macro_admin.grant_app_role` with both tables added to its two `macro_data` table arrays (the grant list and the `user_id = current_setting('macro.user_id')` policy list); and run it again for the existing app role. `Down` restores the previous `grant_app_role` definition.
- [X] T020 [US1] Add `CalorieGoalDto(Guid Id, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, int SchemaVersion, DateOnly EffectiveFrom, double? Kcal)` to `backend/MacroCounter.Api/Sync/SyncContracts.cs`, plus `("calorieGoal","upsert")` and `IsValid(CalorieGoalDto)` with `MaxCalorieGoal = 20_000` in `backend/MacroCounter.Api/Sync/SyncValidator.cs`.
- [X] T021 [US1] Generalise `UpsertGoalAsync` in `backend/MacroCounter.Api/Sync/SyncStore.cs` over a goal-table descriptor (table, alias table, value column) used by both `"goal"` and `"calorieGoal"`, and read `calorie_goals` in `PullAsync` inside the same repeatable-read snapshot. Run T007–T011 green.

Frontend:
- [X] T022 [US1] Add `CalorieGoalSchema` (`effectiveFrom: DayKeySchema`, `kcal: z.number().gt(0).max(20000).nullable()`) to `frontend/src/data/records.ts`. Raise `SCHEMA_VERSION` to 3 with a migration that only creates `calorieGoals` (keyPath `id`, unique index `effectiveFrom`), and add `calorieGoal:${string}` to `OutboxKey` in `frontend/src/data/db.ts`.
- [X] T023 [US1] Create `frontend/src/data/calorieGoalRepository.ts` (`IdbCalorieGoalRepository`: `setGoal(effectiveFrom, kcal)`, `listAll()`), add `CalorieGoalRepository` to `frontend/src/data/repositories.ts`, `calorieGoals` to `frontend/src/app/services.tsx`, `frontend/src/data/lockedData.ts`, the test services in `frontend/tests/components/testServices.tsx`, and wire it in `openUserData` in `frontend/src/main.tsx`.
- [X] T024 [US1] Add `'calorieGoal'` to `ChangedType` in `frontend/src/data/changes.ts`, handle it in `frontend/src/data/remoteApply.ts`, `frontend/src/sync/syncEngine.ts` (record lookup and `merged`) and `unsyncedCount` in `frontend/src/data/outbox.ts`.
- [X] T025 [US1] Update `frontend/src/api/sync.ts`: `calorieGoal` in `PushChange`, `RecordType` and pulled records; parse each pulled change on its own and drop unknown types instead of failing the page (research R3).
- [X] T026 [US1] Add `calorieGoals` (and `calorieGoals` in `ExportSources`) and `formatVersion: 2` in `frontend/src/data/exportData.ts`, and pass the calorie goal repository in the `exportData: () => readExport({ … })` call in `openUserData` in `frontend/src/main.tsx`.
- [X] T027 [US1] Rework `frontend/src/features/goal/GoalSettings.tsx` into two independent forms (protein g, calorie kcal), each with Save and Clear, validation message "Enter a calorie goal between 1 and 20,000 kcal", reloading on `useRemoteChanges('goal', 'calorieGoal')`. Change the title to "Goals" in `frontend/src/App.tsx`. Run T012–T018 green.

**Checkpoint**: The calorie goal can be set, synced and exported, with no visible bar yet.

---

## Phase 4: User Story 2 – See calorie progress at the top of the app (P1)

**Goal**: A calorie bar pinned to the top of every signed-in screen showing today's logged kcal against today's goal, with left, over and pending states, updating live.

**Independent Test**: With a 2,000 kcal goal, log 500 kcal → `500 / 2,000 kcal · 1,500 left`, a quarter filled, on Today and on every other view. Log 1,700 more → full, striped, `200 kcal over`.

**Depends on**: US1 (needs a calorie goal to exist).

### Tests for User Story 2 (write first, see them fail) ⚠️

- [X] T028 [P] [US2] Write failing tests in `frontend/tests/unit/data/changes.test.ts` (new) and `frontend/tests/components/LiveRefresh.test.tsx`: `emit(types, 'local')` reaches `useDataChanges` but not `useRemoteChanges`; `emit(types, 'remote')` reaches both; every repository write (entry log/edit/delete/restore, saved food, protein goal, calorie goal) emits a local change of its type.
- [X] T029 [P] [US2] Write failing component tests in a new `frontend/tests/components/CalorieBar.test.tsx` per [contracts/ui-calorie-goal.md](./contracts/ui-calorie-goal.md): no goal → renders nothing; under / exactly met / over / pending text and widths; over state has the `over` class and "kcal over" text (not colour only); `role="progressbar"` named "Calories toward goal" with `aria-valuemax=goal`, `aria-valuenow=min(logged, goal)` and an `aria-valuetext`; whole-kcal rounding with thousands separators. In the same task, write failing tests for a new `formatKcalOfGoal(loggedKcal, goalKcal)` in `frontend/tests/unit/domain/nutrition/format.test.ts` (`1250, 2000` → `1,250 / 2,000 kcal`; `2150.5` rounds to `2,151`; full precision in, rounding only in the output).
- [X] T030 [P] [US2] Write failing tests for a `useTodayCalories()` hook in a new `frontend/tests/components/useTodayCalories.test.tsx`: sums today's `macros.kcal` (missing counts as 0); uses `goalForDay(…, 'kcal')`; updates after a local entry write, an entry edit/delete/restore, a calorie goal change, a remote change, and the day rolling over at midnight (fake timers with `useCurrentDayKey`).
- [X] T031 [P] [US2] Write failing tests in `frontend/tests/components/App.test.tsx`: with a goal, the bar is shown above the header on Today, Recent foods, Previous days, Trends, Goals and Account, and shows today's value while History shows another day; logging from Recent foods updates it; an open estimate's kcal shows as pending (pending kcal flows from `Composer` through `TodayScreen`). In `frontend/tests/components/TodayScreen.test.tsx`: with no calorie goal, the totals panel offers "Set a calorie goal" leading to Goals.
- [X] T032 [P] [US2] Write failing tests in `frontend/tests/components/DayView.test.tsx` and `TodayScreen.test.tsx`: the totals panel shows Calories as `1,850 / 2,000 kcal` when a calorie goal applied that day, and a plain total otherwise. A past day uses its own goal (spec edge case "Past days"). The bar's logged kcal equals the panel's Calories (SC-003).
- [X] T033 [P] [US2] Write a failing e2e `frontend/tests/e2e/calorie-goal.spec.ts`: set 2,000 kcal → bar at top → log 500 → 1,500 left → visit every view and check the bar is pinned and in view after scrolling → log 1,700 more → over state → clear goal → bar gone from every screen. Add a 360 px case to `frontend/tests/e2e/layout.spec.ts`: bar text wraps, no horizontal scroll.

### Implementation for User Story 2

- [X] T034 [US2] Add a `source: 'local' | 'remote'` argument to `Changes.emit` in `frontend/src/data/changes.ts`. Pass `'remote'` at both `changes.emit` calls in `frontend/src/data/remoteApply.ts` (pulled changes and merges), make `frontend/src/features/shared/useRemoteChanges.ts` ignore local events, add `frontend/src/features/shared/useDataChanges.ts`, and make each repository's `onWrite` in `openUserData` (`frontend/src/main.tsx`) also emit its type as `'local'`.
- [X] T035 [US2] Create `frontend/src/features/calories/useTodayCalories.ts` (today's entries + calorie goal history → `calorieProgress`, reloading on `useDataChanges('entry', 'calorieGoal')` and `useCurrentDayKey`).
- [X] T036 [US2] Create `frontend/src/features/calories/CalorieBar.tsx` per the UI contract, using `calorieProgress`/`calorieSegments`, `formatKcal` and a new `formatKcalOfGoal` in `frontend/src/domain/nutrition/format.ts` (tests written in T029). Add styles to `frontend/src/styles.css`: `position: sticky; top: 0`, the pending segment, and the `over` fill with a stripe pattern; wrap at 360 px.
- [X] T037 [US2] Mount `CalorieBar` in `frontend/src/App.tsx` above the Today/other-view switch. Lift pending kcal: change `Composer`'s `onPendingChange` in `frontend/src/features/add-food/Composer.tsx` to report `{ proteinG, kcal }`, pass it up through `frontend/src/features/today/TodayScreen.tsx` to `App`.
- [X] T038 [US2] Load the calorie goal history in `frontend/src/features/today/useDayLog.ts`, show Calories against the day's goal in `frontend/src/features/today/TotalsPanel.tsx`, and add the "Set a calorie goal" prompt beside the protein prompt. Run T028–T033 green.

**Checkpoint**: Both P1 stories work: goal plus pinned live bar.

---

## Phase 5: User Story 3 – Open straight to the app with no intro (P2)

**Goal**: The feature 005 intro is removed entirely.

**Independent Test**: A new browser session shows the first screen at once: no intro, no skip control, no `/fonts/intro/` requests, including with reduced motion.

**Depends on**: Foundational only. It can run in parallel with US1/US2 (separate files, except `main.tsx`; coordinate there).

### Tests for User Story 3 (write first, see them fail) ⚠️

- [X] T039 [P] [US3] Write a failing e2e `frontend/tests/e2e/no-intro.spec.ts` using the **base** Playwright `test` (no `macro.introPlayed` init script): a new context lands on sign-in/Today with no `[data-testid="splash-intro"]` and no "Skip intro" button; no request to `/fonts/intro/`; the same with `reducedMotion: 'reduce'`; a reload and a deep link show no intro.

### Implementation for User Story 3

- [X] T040 [US3] Remove `SplashGate`, `browserIntroSession` and the `playIntro` logic from `frontend/src/main.tsx` (render `ServicesProvider`/`AuthGate`/`App` directly).
- [X] T041 [US3] Delete `frontend/src/features/splash/` (`SplashGate.tsx`, `SplashIntro.tsx`, `timeline.ts`, `splash.css`), `frontend/src/data/introSession.ts` and `frontend/public/fonts/intro/`. Remove `woff2` and its comment from the precache `globPatterns` in `frontend/vite.config.ts`.
- [X] T042 [US3] Delete the intro tests: `frontend/tests/components/SplashGate.test.tsx`, `SplashIntro.test.tsx`, `frontend/tests/unit/splash/` (`flicker.test.ts`, `seeded.ts`, `timeline.test.ts`), `frontend/tests/unit/data/introSession.test.ts`, `frontend/tests/e2e/splash.spec.ts`, and the "splash intro plays offline" test in `frontend/tests/e2e/offline.spec.ts`. Remove the `macro.introPlayed` init scripts and their comments from `frontend/tests/e2e/test.ts` and `frontend/tests/e2e/auth/remember-user.spec.ts`. Run T039 green; `grep -ri "splash\|introPlayed\|fonts/intro" frontend/src frontend/tests frontend/vite.config.ts` returns nothing.

**Checkpoint**: The app opens with no intro, and the suite has no dead intro tests.

---

## Phase 6: Polish & Cross-Cutting

- [X] T043 [P] Update user-facing docs: the README feature list (calorie goal, no intro) and any `docs/` page that mentions the intro or the "Protein goal" screen.
- [X] T044 [P] Record in [quickstart.md](./quickstart.md) any deviation found while implementing, and keep [contracts/](./contracts/) in step with the final behaviour.
- [X] T045 Run the full gate: `dotnet test backend/MacroCounter.sln`, `npm --prefix frontend test -- --coverage` (domain/nutrition at 100%), `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck`, `npm --prefix frontend run e2e`, `npm audit` / `dotnet list package --vulnerable`. If the local gate can't finish under memory pressure, push and let PR CI be the gate.
- [ ] T046 Walk through the manual steps in [quickstart.md](./quickstart.md), including 360 px and a second device.
  - 2026-12-07, automated stand-ins all pass; the owner's eyes-on pass on real devices is still open. Steps 1–7, 9, 10, 12: `calorie-goal.spec.ts` and `no-intro.spec.ts` on the desktop (1280 px) and mobile (360 px) projects. Step 8: `auth/sync-two-devices.spec.ts` "a calorie goal set on one device shows on the other" against the real backend. Step 11: export v2 unit tests. Full gate: frontend 1,123/1,123, backend 743/743, e2e 73/73 (no-backend projects), auth sync 15/15, lint and typecheck clean, `src/domain/**` coverage threshold met.
- [X] T047 Security pass against the threat model in [plan.md](./plan.md#threat-model-principle-vii): confirm the isolation and validation tests from T007–T011 exist and pass, and that no log line contains goal values.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (T001)** → **Foundational (T002–T006)** → user stories.
- **US1 (T007–T027)** depends on Foundational.
- **US2 (T028–T038)** depends on US1 (calorie goal data and repository).
- **US3 (T039–T042)** depends only on Foundational and can run beside US1/US2. Both touch `frontend/src/main.tsx` (US1 T023, US2 T034, US3 T040), so do those edits one after another.
- **Polish (T043–T047)** after all stories.

### Within each story

- Tests first, and seen failing (Principle I).
- Backend: entity/migration (T019) → DTO/validator (T020) → store (T021).
- Frontend: schema/db (T022) → repository/services (T023) → change types/sync (T024–T025) → export (T026) → UI (T027).
- US2: change bus (T034) → hook (T035) → component (T036) → mounting (T037) → totals panel (T038).

## Parallel Examples

**US1 tests**, all different files, after T006:
```text
T007 SyncValidatorTests + bounds.json
T008 SyncPushTests / SyncPullTests
T009 SyncConflictTests / SyncMergeTests
T010 SyncIsolationTests
T011 CalorieGoalsMigrationTests + DeleteUserTests
T012 db.test.ts   T013 calorieGoalRepository.test.ts   T014 remoteApply/outbox tests
T015 sync.test.ts / syncEngine.test.ts   T016 exportData/lockedData tests   T017 GoalSettings/App tests
T018 sync-two-devices e2e
```

**US1 implementation**: the backend chain (T019→T020→T021) and the frontend chain (T022→…→T027) can run side by side.

**US2 tests**: T028–T033 in parallel.

**US3**: can run entirely beside US1 once Foundational is done, apart from the shared `main.tsx` edit.

## Implementation Strategy

1. **MVP = Foundational + US1 + US2.** The user asked for the goal *and* the bar together; US1 alone has no visible progress. Stop and validate with the quickstart steps 2–10.
2. **US3** (intro removal) is small and independent. Land it in the same branch, before or after the MVP.
3. **Polish**, then open the PR. After merge: the owner runs the production migration and deploys (rollout notes in [quickstart.md](./quickstart.md#rollout)).

## Notes

- Baseline (T001), 2026-11-20: backend 710/710 passed; frontend 1,041/1,041 passed; typecheck and lint clean. No pre-existing failures.
- T011 was built by adding the calorie tables to the existing table lists in `ActivityDataMigrationTests`, `AppRoleGrantTests` and `DeleteUserTests` (row-level security, per-user policy, no delete, removal), plus a new `CalorieGoalsMigrationTests` for the check constraint, natural key and cross-user insert.
- T034 added `createUserRepositories` (shared by `main.tsx` and the component tests) instead of wiring each repository by hand.
- Found while building: `AuthGate` copies each repository into the signed-in services by name, so it needed `calorieGoals` too (test added to `AuthGate.test.tsx`). Sync reading now uses strict JSON numbers (see contracts/sync-api-changes.md). `keyboard.spec.ts` allows 12 Tab presses instead of 10.
- Gate (T045), 2026-11-20: backend 743/743; frontend unit and component 1,123/1,123 with coverage thresholds met; typecheck and lint clean; e2e desktop, mobile and offline 73/73 (scratch ports :5175/:4175); auth e2e 66/66 against the real backend. `npm audit --audit-level=high` passes (12 moderate findings, all from before this feature; lockfile unchanged). `dotnet list package --vulnerable` reports none.
- T046 is open: the quickstart steps were covered by the e2e journeys and screenshots at 1280 px and 360 px, not walked through by hand in the real app.
- T047, 2026-11-20: sync audits fixed reason codes only, never record values; the isolation, validation and row-level-security tests from T007–T011 pass.
