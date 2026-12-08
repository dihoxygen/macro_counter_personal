---

description: "Task list for 009 Meal Entries and Quick Re-add"
---

# Tasks: Meal Entries and Quick Re-add

**Input**: Design documents from `/specs/009-meal-entries/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/sync-entry-v2.yaml](./contracts/sync-entry-v2.yaml),
[contracts/ui-meals.md](./contracts/ui-meals.md), [quickstart.md](./quickstart.md)

**Tests**: REQUIRED. Constitution Principle I (Test-First, NON-NEGOTIABLE), Principle II (100% coverage of
nutrition math) and Principle VII (security tests). Write every test task first and **watch it fail** before
starting the implementation task that follows it.

**Organization**: Tasks are grouped by user story. The record change (meal = one entry with `items`) is shared by
every story, so it ships in Foundational. Each story then adds its own behaviour and screens.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1–US5)
- Paths are repo-relative: `backend/MacroCounter.Api/`, `backend/MacroCounter.Api.Tests/`, `frontend/src/`,
  `frontend/tests/`

**Conventions** (they apply to every task):

- **Builds on feature 008** (calorie goal, draft PR #10). 008 already takes IndexedDB schema **v3**, export
  format **2**, a `calorieGoal` record type and migration `20261120200910_CalorieGoals`, and it renames
  `domain/nutrition/proteinProgress.ts` to `goalProgress.ts`. This feature therefore uses IndexedDB **v4** and
  export format **3**, and its migration must sort after `CalorieGoals`. File names below are as they are after
  008.
- **Backend data access**: raw SQL on `NpgsqlDataSource` in `Sync/SyncStore.cs`. DB tests use
  `Infrastructure/PostgresFixture.cs` and run as the least-privilege app role.
- **Frontend data access**: only repositories touch IndexedDB (Principle III). Tests use `fake-indexeddb`.
- **Nutrition math**: pure functions only. `vitest --coverage` must keep 100% line and branch coverage on
  `frontend/src/domain/nutrition/**` and the new `frontend/src/domain/mealEntry.ts`.
- **Logs**: no food names or item contents in logs, problems or audit. Reason codes only.
- **E2E**: specs that open their own `browser.newContext()` follow the existing helpers in
  `frontend/tests/e2e/helpers.ts`. If the main checkout's dev server holds :5173, run the worktree's e2e on
  another port with a scratch config.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Start from the right base and extend the shared vectors both test suites read

- [X] T001 Base this branch on feature 008. If PR #10 is merged, rebase `worktree-009-meal-entries` onto `origin/master`. Otherwise rebase onto `origin/claude/calorie-goal-progress-bar-f4cfa0`, and rebase again onto `master` once #10 merges. Confirm that `frontend/src/data/db.ts` has `SCHEMA_VERSION = 3`, that `frontend/src/data/exportData.ts` has `FORMAT_VERSION = 2`, and that `backend/MacroCounter.Api/Data/Migrations/20261120200910_CalorieGoals.cs` exists. Stop and ask the owner if any of those differ
- [X] T002 [P] Add meal cases to `backend/MacroCounter.Api.Tests/Sync/vectors/bounds.json` for types `entry` and `version`, each `{ type, record, valid, reason? }`:
  - Valid v2: 1 item, 2 items, and 30 items (`"items: 1–30 items, in display order"`).
  - Invalid (`invalid_record`): 0 items, 31 items, an item with an extra key (`additionalProperties: false`), a top-level `macros` or `quantity` on a v2 entry, a missing meal `name`, a meal name of 121 chars ("1–120 chars after trim"), and an item breaking each bound: name "1–120 chars after trim", amount "0–100 000, finite", unit "`g` | `ml` | `serving`", `kcal` "≤ 100 000", other macros "≤ 10 000", `source` "`ai` | `ai-edited` | `manual`", `savedFoodId` "uuid | null".
  - Invalid (`unknown_schema_version`): an entry with `schemaVersion: 3`.
  - Also add cases showing that `food`, `goal` and `calorieGoal` still require `schemaVersion: 1`.
- [X] T003 [P] Create `backend/MacroCounter.Api.Tests/Sync/vectors/meal-conversion.json`: pairs `{ v1, v2 }` for entries and versions. In each, the v1 record's `name, quantity, macros, source, savedFoodId` become `items: [{ name, quantity, macros, source, savedFoodId }]` with `schemaVersion: 2`, and `id, versionId, createdAt, updatedAt, dayKey, loggedAt, mealCategory` stay unchanged (research R4). Include a null `savedFoodId`, a null `mealCategory` (Uncategorized), and full-precision decimals such as `kcal: 153.37`
- [X] T004 [P] Expose the new vector file to frontend tests in `frontend/tests/unit/sync/syncVectors.ts` (same pattern as `bounds.json`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The entry record becomes a meal on both sides. This covers schema v2, both migrations, server
validation and storage, totals computed from items, saved-food links per item, and push batching. Every story
depends on this. When the phase is done, the app behaves exactly as today, but each entry is a one-item meal.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for Foundational (write first, see them fail)

- [X] T005 [P] Migration tests in `backend/MacroCounter.Api.Tests/Database/MealEntriesMigrationTests.cs`, against real PostgreSQL:
  - (a) After Up, `log_entries` and `entry_versions` have `items jsonb`. Every seeded live row and version has `items` equal to the one-item array built from its old columns, with `schema_version = 2`, and `revision` and `effective_at` unchanged.
  - (b) Tombstones keep `items` null.
  - (c) The check accepts `jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30` and rejects 0, 31 or a non-array. A live row without `items` is rejected.
  - (d) **Expand window**: the previous version's insert and update SQL (copy it from `SyncStore` at the base commit into the test), run against the migrated schema, stores a row whose `items` the trigger built.
  - (e) Down raises when any row has `jsonb_array_length(items) > 1`. With only one-item rows, Down restores the old columns from `items->0` and drops `items` and the trigger.
  - (f) Grants are unchanged: no `delete` on `macro_data`, and `entry_versions` stays select and insert only.
- [X] T006 [P] Validator tests in `backend/MacroCounter.Api.Tests/Sync/SyncValidatorTests.cs`: drive every case in `bounds.json` (T002) through `SyncValidator`, and check that a whole request is rejected if any one change fails (indexed `invalid_record`). A v1 entry or version passes and comes out converted exactly as `meal-conversion.json` (T003) says
- [X] T007 [P] Push and pull tests in `backend/MacroCounter.Api.Tests/Sync/SyncPushTests.cs` and `SyncPullTests.cs`:
  - A v2 meal round-trips with items in order and full-precision values.
  - A v1 push is stored as a one-item meal and pulled back as v2.
  - Pull never returns v1 entries or versions.
  - Each item's `savedFoodId` that names a saved-food alias is rewritten to the canonical ID (007 R4).
  - A delete scrubs `items` to null on the tombstone.
  > T007/T008 as built: both sets of tests were written together in `backend/MacroCounter.Api.Tests/Sync/SyncMealTests.cs`, and the existing push, pull, conflict and history tests were moved to the meal shape in place.
- [X] T008 [P] Conflict and history tests in `backend/MacroCounter.Api.Tests/Sync/SyncConflictTests.cs` and `SyncHistoryTests.cs`:
  - Two devices edit different items of the same meal. The later corrected edit wins **whole** (no mixed items), and the loser is kept as an `edit` version with its items.
  - Restore brings back the whole meal (007 R15 table unchanged).
- [X] T009 [P] Sentinel scan in `backend/MacroCounter.Api.Tests/Audit/SecretScanTests.cs` (the existing sentinel scan): seed the sentinel food name **inside an item** of a pushed meal, including a rejected push, and assert it appears in no log line, problem body or audit row
- [X] T010 [P] Device record and bounds tests in `frontend/tests/unit/data/syncBounds.test.ts` and `frontend/tests/unit/domain/types.test.ts`: every `bounds.json` case gives the same result on the device as on the server, and `MealItemSchema` and `LogEntrySchema` (v2) reject an empty `items`, 31 items or an extra item key
- [X] T011 [P] IndexedDB migration tests in `frontend/tests/unit/data/schemaV4.test.ts`: open a v3 database seeded with entries, versions, outbox items and a quarantined entry, then upgrade to v4. Check:
  - Every entry and version matches `meal-conversion.json`.
  - `id`, `versionId` and `updatedAt` are unchanged.
  - **The outbox is unchanged** (no new items).
  - The quarantined record is converted and still quarantined.
  - `calorieGoals` and the other stores are untouched.
- [X] T012 [P] Nutrition tests in `frontend/tests/unit/domain/nutrition/totals.test.ts`:
  - `entryTotal(entry)` equals `sumMacros(entry.items.map(i => i.macros))`.
  - Reference values: the contract's example meal (Chips 150/2/15/9.5, Dip 60/1/3/5, Ham sandwich 330/9/40/13) gives 540 kcal and 12 g protein. A one-item meal equals its item. 30 items sum exactly.
  - Property: a day's total = Σ `entryTotal` = Σ all items.
  - Throws on an empty `items`. Values are full precision, with no rounding.
- [X] T013 [P] Update consumer tests so they build entries with `items` and still pass with unchanged expected values:
  - `frontend/tests/unit/domain/mealGroups.test.ts` (subtotals via `entryTotal`)
  - `frontend/tests/unit/domain/nutrition/trends.test.ts` and the goal progress test (`proteinProgress.test.ts` before 008, its 008 successor after) (`buildTrend` and `goalProgress` use `entryTotal`)
  - `frontend/tests/unit/domain/quickPicks.test.ts`: one use per item with a `savedFoodId`, so a meal with 2 linked foods counts once for each
- [X] T014 [P] Repository and service tests in `frontend/tests/unit/data/entryRepository.test.ts`, `syncWrites.test.ts` and `logService.test.ts`:
  - Create, update and delete of a meal write the record, its version and the outbox item in one transaction.
  - An update that changes only one item's amount counts as a change (deep compare), and an identical `items` writes nothing.
  - `LogService.confirmMeal(entry)` upserts one saved food per item and stores each item's `savedFoodId`, then creates **one** entry.
- [X] T015 [P] Push batching test in `frontend/tests/unit/sync/syncEngine.test.ts`: an outbox of 200 meals of 30 items each is sent in several pushes, each ≤ 200 changes and ≤ 240 KiB serialized, and none is rejected for size. Small backlogs still go in one push
- [X] T016 [P] Export test in `frontend/tests/unit/data/exportData.test.ts`: `formatVersion` is 3, and entries and versions are exported as stored with `items`. `calorieGoals` (from 008) are still included

### Implementation for Foundational

- [X] T017 (as built: `20261207224349_MealEntries`; the expand-window trigger differs from the sketch below, see research R4 "As built") Add the EF migration `backend/MacroCounter.Api/Data/Migrations/<ts>_MealEntries.cs` (its timestamp must sort after `20261120200910_CalorieGoals`), following data-model.md "Migration `<ts>_MealEntries`" steps 1–5:
  - Add `items jsonb null` to both tables, back-fill with `jsonb_build_array(jsonb_build_object(...))` and set `schema_version = 2` without touching `revision` or `effective_at`.
  - Make the 8 old columns nullable. Replace the live-row check (when `deleted_at is null`, require `name`, `day_key`, `logged_at`, `items` and `version_id`), and add `jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30`. `entry_versions` requires `items`.
  - Add trigger function `macro_data.entry_items_from_legacy()` (`before insert or update`; when `items` is null and `name` and `kcal` are set, build `items` and set `schema_version = 2`).
  - The Down migration raises if any row has more than one item.

  Update `ActivityRecords.cs` and the model snapshot. Makes T005 pass
- [X] T018 Update `backend/MacroCounter.Api/Sync/SyncContracts.cs`: add `MealItemDto(Name, Quantity, Macros, Source, SavedFoodId)`. `LogEntryDto` and `EntryVersionDto` become v2 (`Items` list, no top-level quantity, macros, source or saved-food ID). Keep v1 input DTOs for conversion only. `PulledEntry` emits v2
- [X] T019 Update `backend/MacroCounter.Api/Sync/SyncValidator.cs`:
  - Known schema version per type: entry and version `2` (and `1` accepted, then converted per `meal-conversion.json`); food, goal and calorieGoal `1`.
  - Items "1–30". Each item checked with the existing `IsName`, `IsQuantity`, macro range and source checks. The meal `name` is checked with `IsName`.
  - Reason codes only. Makes T006 pass.
- [X] T020 Update `backend/MacroCounter.Api/Sync/SyncStore.cs`:
  - Upserts, restores and version inserts write `items` as **one jsonb parameter**, serialized from the validated DTO and never concatenated. They no longer read or write the old columns.
  - The per-item alias rewrite of `savedFoodId` runs before serializing.
  - Pull reads `items` into v2 DTOs.
  - The tombstone update nulls `items`.

  Makes T007 and T008 pass
- [X] T021 Confirm that `Sync/SyncEndpoints.cs` and logging never serialize request bodies, and make T009 pass (expected: no code change, beyond any logging found)
- [X] T022 [P] Add `MealItemSchema` (strict: `name`, `quantity`, `macros`, `source`, `savedFoodId`) to `frontend/src/domain/types.ts`, and change `frontend/src/data/records.ts` to entry and version v2: `items: z.array(MealItemSchema).min(1).max(30)`, removing top-level `quantity`, `macros`, `source` and `savedFoodId`
- [X] T023 Update `frontend/src/data/syncBounds.ts` for the v2 entry and version shapes and the per-type schema version. Split `RECORD_SCHEMA_VERSION` in `frontend/src/data/db.ts` into `ENTRY_SCHEMA_VERSION = 2` (entries, versions) and `RECORD_SCHEMA_VERSION = 1` (foods, goals, calorie goals). Makes T010 pass
- [X] T024 Add the IndexedDB **v4** migration to `frontend/src/data/db.ts` (`SCHEMA_VERSION = 4`). Rewrite every `entries` and `entryVersions` record in place per research R4, in the upgrade transaction, writing **no outbox items**. Put the pure conversion `toMealRecord(v1)` in `frontend/src/data/mealConversion.ts` so tests can import it. Makes T011 pass
- [X] T025 Add `entryTotal` to `frontend/src/domain/nutrition/totals.ts` (throws `RangeError` on empty `items`). Makes T012 pass
- [X] T026 Switch every total to `entryTotal`, so that T013 passes with unchanged expected values:
  - `groupByCategory` in `frontend/src/domain/meals.ts`
  - `buildTrend` in `frontend/src/domain/nutrition/trends.ts`
  - `frontend/src/domain/nutrition/goalProgress.ts`
  - `frontend/src/features/calories/useTodayCalories.ts`
  - `frontend/src/features/today/useDayLog.ts` and `TotalsPanel.tsx`
  - the history and trends readers
  - `rankQuickPicks` in `frontend/src/domain/quickPicks.ts`, which takes uses flattened from items

  Search for `.macros` on entries to find the rest
- [X] T027 Update `frontend/src/data/repositories.ts` (`NewEntry` and `EntryPatch` take `items`; `EntryPatch` accepts `name`, `mealCategory` and `items` with 1–30 entries), `frontend/src/data/entryRepository.ts` (deep compare including `items`; versions snapshot items) and `frontend/src/data/logService.ts` (`confirmMeal` replaces `confirmEntries`: upsert a saved food per item, link `savedFoodId`, create one entry). Update `savedFoodRepository.upsertFromEntry` to take an item. Makes T014 pass
- [X] T028 Make `frontend/src/sync/syncEngine.ts` split push batches at 200 changes **or** about 240 KiB of serialized JSON, whichever comes first (`SyncEndpoints.MaxPushBytes` is 256 KiB). Makes T015 pass
- [X] T029 Set `FORMAT_VERSION = 3` in `frontend/src/data/exportData.ts`, with a comment: "3 from feature 009: entries and versions carry items". Makes T016 pass
- [X] T030 Keep today's flows working on the new shape: one-item entries.
  - `review.ts` `toEntries` → temporary per-item `NewEntry` with one item each (replaced in US1).
  - `ManualEntryForm.tsx`, `RelogForm.tsx`, `EntryEditor.tsx`, `EntryList.tsx`, `EntryHistory.tsx` and `RecentlyDeleted.tsx` read and write `items[0]` for one-item entries.
  - Run `npm --prefix frontend test` and `dotnet test backend`. All existing component and e2e tests must pass unchanged.

**Checkpoint**: Each entry is a one-item meal end to end, and the app looks and behaves exactly as before.

---

## Phase 3: User Story 1 - Log several foods as one meal (Priority: P1) 🎯 MVP

**Goal**: Confirming a multi-item estimate (or a manual list) creates **one** entry in one category, with the
foods inside it and a total equal to their sum.

**Independent Test**: Confirm a three-item estimate in Lunch. The day shows one entry whose total is the sum of
the three items, the day's totals rise by exactly that, and opening the entry lists the three foods (quickstart
V1).

### Tests for User Story 1 (write first, see them fail)

- [X] T031 [P] [US1] Pure tests in `frontend/tests/unit/domain/mealEntry.test.ts` for `defaultMealName(items)`: "names joined by ", ", cut to 120 chars with "…"", order kept, one item gives that item's name, and the result is never empty
- [X] T032 [P] [US1] Review tests in `frontend/tests/unit/domain/reviewMeal.test.ts`:
  - `toMealEntry(state, now)` returns **one** `NewEntry` with every item in order. Each item's source is `manual` for hand-added, `ai-edited` if edited, otherwise `ai`.
  - `dayKey` is `toDayKey(now)`. `mealCategory` is the `setMeal` value, or `categoryForTime(now)` if none was set.
  - The name is `defaultMealName(items)` unless set.
  - `setMeal` replaces per-item meals and does not reset acceptance.
- [X] T033 [P] [US1] Manual meal state tests in `frontend/tests/unit/domain/mealEntry.test.ts`: `addManualFood` / `removeManualFood` / `editManualFood` keep the order, validate with `assertMacros` and `assertNonNegative`, and refuse a 31st food with a `RangeError`. `toManualMealEntry` builds one `NewEntry`
- [X] T034 [P] [US1] Component tests in `frontend/tests/components/ReviewEstimate.test.tsx` (contracts/ui-meals.md §1):
  - One `meal-category` field for the card.
  - `meal-name` is shown only with 2 or more items, pre-filled with the default name, and follows item edits until the user types in it.
  - Confirm calls `confirmMeal` once, with all items.
- [X] T035 [P] [US1] Component tests in `frontend/tests/components/ManualEntryForm.test.tsx` (§2):
  - `manual-add-food` moves the current food into the list and clears the fields.
  - List rows have Edit and Remove.
  - With 2 or more foods, a name field and a running total are shown.
  - Save logs one entry with all foods.
  - A 31st food shows "A meal can hold up to 30 foods.".
  - A single food behaves as today.
- [X] T036 [P] [US1] Component tests in `frontend/tests/components/DayView.test.tsx` and `Meals.test.tsx` (§3):
  - A meal row shows its name, total kcal and protein, and "· 3 foods".
  - A one-item row shows its name, amount and macros as today.
  - Category subtotals sum the meal totals.
- [X] T037 [P] [US1] Component test in `frontend/tests/components/EntryEditor.test.tsx` (§4, FR-007): opening a meal lists each food with its amount and macros, plus the meal total
- [X] T038 [P] [US1] E2E in `frontend/tests/e2e/meals.spec.ts`: describe "chips, dip and a ham sandwich" (mocked estimate) and confirm in Lunch. One row appears with the summed total, the day totals rise by exactly that, and opening it lists 3 foods. Reload, and it is still one row

### Implementation for User Story 1

- [X] T039 [US1] Create `frontend/src/domain/mealEntry.ts` with `defaultMealName` and the manual meal state (`addManualFood`, `removeManualFood`, `editManualFood`, `toManualMealEntry`, max 30). Makes T031 and T033 pass
- [X] T040 [US1] In `frontend/src/domain/review.ts`, replace `toEntries` and `setItemMeal` with `toMealEntry` and `setMeal`, and add an optional meal `name` to `ReviewState`. Makes T032 pass
- [X] T041 [US1] Update `frontend/src/features/add-food/ReviewEstimate.tsx` and `Composer.tsx`: one `MealCategoryField` for the card, a `meal-name` input shown with 2 or more items, and Confirm calling `LogService.confirmMeal` once. Makes T034 pass
- [X] T042 [US1] Update `frontend/src/features/add-food/ManualEntryForm.tsx` to the food list from §2, using the manual meal state. Makes T035 pass
- [X] T043 [US1] Update `frontend/src/features/today/EntryList.tsx` (one row per entry, "· {n} foods" when n > 1, name truncated to one line) and `frontend/src/features/today/EntryEditor.tsx` (lists a meal's foods and total; one-item entries edit as today). Makes T036 and T037 pass
- [X] T044 [US1] Run T038 and fix any gaps

**Checkpoint**: MVP. Multi-food logging gives one entry per meal, and totals are correct.

---

## Phase 4: User Story 2 - Re-add a recent meal as a new entry (Priority: P1)

**Goal**: Today shows recent meals. Picking one and pressing Log adds a new, independent copy on today, in 2
interactions, with no AI request, and it works offline.

**Independent Test**: Log a meal on one day. The next day, re-add it from recent meals in ≤ 3 interactions. It
has the same foods and totals, it is on today, and the original is unchanged (quickstart V2).

### Tests for User Story 2 (write first, see them fail)

- [X] T045 [P] [US2] Pure tests in `frontend/tests/unit/domain/mealEntry.test.ts`:
  - `mealSignature`: normalized meal name, then each item's normalized name (`trim().toLowerCase()`, as in `normalize.json`), amount and unit, in order. Different amounts or orders give different signatures.
  - `reAddMeal(source, edits, now)` with no edits copies the name and items, keeping each item's `source` and `savedFoodId`. It sets `dayKey = toDayKey(now)`, `loggedAt = now`, and `mealCategory` to the pick or `categoryForTime(now)`.
  - The result shares no object references with the source.
- [X] T046 [P] [US2] Repository tests in `frontend/tests/unit/data/entryRepository.test.ts` for `listRecentMeals(limit)`:
  - Newest first by day, then by `loggedAt`.
  - Only entries with ≥ 2 items, one per signature (the newest copy).
  - Deleted entries are absent.
  - Limits 5 and 50 are respected, and the scan stops after 365 days.
- [X] T047 [P] [US2] Component tests in `frontend/tests/components/RecentMeals.test.tsx` (contracts/ui-meals.md §5, §6):
  - The `recent-meals` row shows ≤ 5 chips with name, kcal and protein, and is hidden when there are none.
  - Tapping a chip opens the re-add sheet with Meal pre-filled from the `meal` prop it is given (the time-based
    category until US5 wires in the composer's selection, T085), plus the foods and total.
  - `readd-log` calls `confirmMeal` once and closes the sheet. Cancel logs nothing.
  - While an estimate card is open, the chips are unavailable with "Confirm or discard the estimate first".
  - `recent-meals-more` opens Recent.
- [X] T048 [P] [US2] Component test in `frontend/tests/components/RecentFoods.test.tsx` (§7): Recent shows a Meals list (≤ 50) above Foods, and picking a meal opens the re-add sheet
- [X] T049 [P] [US2] Component test in `frontend/tests/components/LiveRefresh.test.tsx` (§8): a pulled change that deletes a meal removes it from recent meals without a reload
- [X] T050 [P] [US2] E2E in `frontend/tests/e2e/meals.spec.ts`:
  - (a) Log a 3-food meal, advance the clock one day, then tap its chip and Log. The test counts **2 interactions**. Today has a copy with equal foods and totals, yesterday is unchanged, and no `/api/estimates` request is made.
  - (b) With `context.setOffline(true)`, re-add a meal. It logs instantly and shows as unsynced, then syncs when back online.
- [X] T051 [P] [US2] E2E in `frontend/tests/e2e/auth/sync-two-devices.spec.ts` (two contexts, one account):
  - Recent meals match on both.
  - Re-adding on A shows the whole meal on B within 10 s.
  - Deleting a meal on A removes it from B's recent meals.

### Implementation for User Story 2

- [X] T052 [US2] Add `mealSignature` and `reAddMeal` to `frontend/src/domain/mealEntry.ts`. Scale changed amounts with the existing `scaleMacros` from `domain/nutrition/scale.ts`, and keep each item's `source`, as `RelogForm` does. Makes T045 pass
- [X] T053 [US2] Add `listRecentMeals(limit)` to `frontend/src/data/entryRepository.ts` (walk the `dayKey` index newest first, bounded to 365 days) and to the `EntryRepository` interface in `repositories.ts`. Makes T046 pass (as built: `listRecentMeals(today, limit)`, so the 365 days count back from today, as `listQuickPicks` does)
- [X] T054 [US2] Create `frontend/src/features/add-food/RecentMeals.tsx` (chip row) and `frontend/src/features/add-food/ReAddSheet.tsx` (Meal field, foods with amounts, total, Log/Cancel). Wire them into `Composer.tsx` next to `QuickPicks`, blocked while an estimate card is open. Subscribe to data changes for live refresh. Makes T047 and T049 pass
- [X] T055 [US2] Add the Meals list to `frontend/src/features/recent/RecentFoods.tsx`, opening `ReAddSheet`. Makes T048 pass
- [X] T056 [US2] Run T050 and T051 and fix any gaps

**Checkpoint**: US1 and US2 both work. The owner's example flow (log a meal, re-add it the next day) is complete.

---

## Phase 4b: User Story 5 - Choose the meal before logging (Priority: P1)

*Added 2026-12-07 from owner feedback while testing 008 (afternoon food landed in Snacks, and the composer had no
meal choice). IDs continue from T075, so that earlier tasks keep their numbers.*

**Goal**: Breakfast / Lunch / Dinner / Snacks is visible at the top of the composer, pre-selected from the new
time windows, and every logging path pre-fills from it (spec FR-023 to FR-028, contracts/ui-meals.md §10,
research R15).

**Independent Test**: At 3:30 pm Lunch is selected. Logging by each method lands in Lunch. After picking Dinner,
the next log lands in Dinner with no further choice.

### Tests for User Story 5 (write first, see them fail)

- [X] T076 [P] [US5] Pure tests in `frontend/tests/unit/domain/meals.test.ts` for the new `categoryForTime` windows
  (FR-024): 3:59 → snacks, 4:00 → breakfast, 10:59 → breakfast, 11:00 → lunch, 15:30 → lunch, 15:59 → lunch,
  16:00 → dinner, 21:59 → dinner, 22:00 → snacks, 0:00 → snacks. Add tests for `nextMealBoundary(now)`, which
  returns the start of the next window, including across midnight (21:59 → 22:00 today, 23:00 → 4:00 next
  day). Update any existing test that expects 15:00–16:59 to be Snacks
- [X] T077 [P] [US5] Hook tests in `frontend/tests/components/useComposerMeal.test.tsx`, using fake timers:
  - the selection follows `categoryForTime(now)` until a pick, and moves at the next boundary (15:59:59 → 16:00
    switches Lunch to Dinner) while nothing has been picked
  - a pick holds across boundaries and across logging actions
  - a day change (`useCurrentDayKey`) clears the pick
  - a remount (reopening the app) starts from the time again, and nothing is written to IndexedDB or the outbox
- [X] T078 [P] [US5] Component tests in `frontend/tests/components/ComposerMeal.test.tsx` (§10): a radio group named
  "Meal" with four radios in order Breakfast, Lunch, Dinner, Snacks and exactly one checked. Arrow keys move the
  selection, Tab enters and leaves the group as one stop, and clicking a radio calls `onPick` with that
  category
- [X] T079 [P] [US5] Composer integration tests in `frontend/tests/components/Composer.test.tsx` (FR-025, FR-027):
  - with Dinner picked, each path opens its confirm step with Meal = Dinner and saves the entry in Dinner:
    Describe (estimate card), Manual, a recent food (`RelogForm`) and a recent meal (`ReAddSheet`)
  - changing a confirm step's Meal saves that entry in the new meal and leaves the composer's selection unchanged
  - with an estimate card open, changing the composer's meal updates the card's Meal until the card's field is
    set by hand, after which it stays
  - with Lunch picked, a three-item estimate (mocked) opens with one Meal field = Lunch and no per-item Meal
    field. Each item has Edit and Remove, and Confirm calls `confirmMeal` once with `mealCategory: 'lunch'`
    (spec US5 scenario 9)
- [X] T080 [P] [US5] Review state tests in `frontend/tests/unit/domain/reviewMeal.test.ts`: `followComposerMeal(state,
  meal)` sets the card's meal only while `mealTouched` is false, and `setMeal` sets `mealTouched`
- [X] T081 [P] [US5] E2E in `frontend/tests/e2e/composer-meal.spec.ts`, using `page.clock` (desktop and mobile
  projects):
  - at 15:30, Lunch is selected. Describing a food (mocked estimate) and confirming adds it under Lunch
  - pick Dinner, then re-log a recent food: it lands under Dinner with no further choice
  - with no pick, advancing the clock to 16:00 selects Dinner
  - at 360 px all four buttons are visible on one row with no sideways scroll, and each is at least 44×44 px

### Implementation for User Story 5

- [X] T082 [US5] Change `categoryForTime` in `frontend/src/domain/meals.ts` to Breakfast [4, 11), Lunch [11, 16),
  Dinner [16, 22), Snacks otherwise, and add `nextMealBoundary(now)`. Update the docstring to cite 009 FR-024.
  Makes T076 pass
- [X] T083 [US5] Create `frontend/src/features/add-food/useComposerMeal.ts`: `{ selected, picked, pick }` held in
  React state, with a single timeout to `nextMealBoundary` and the pick cleared on day change. Nothing is
  persisted. Makes T077 pass
- [X] T084 [US5] Create `frontend/src/features/add-food/ComposerMeal.tsx` (radio group, `composer-meal-*` test IDs,
  selected style shared with the method tabs) and its styles in `frontend/src/styles.css`, fitting 360 px.
  Makes T078 pass
- [X] T085 [US5] Wire it into `frontend/src/features/add-food/Composer.tsx` as the first row of the card, and pass
  `selected` as the initial Meal to `ReviewEstimate`, `ManualEntryForm`, `RelogForm` (also from
  `features/recent/RecentFoods.tsx`, which falls back to `categoryForTime(now)` off Today) and `ReAddSheet`. Add
  `mealTouched` and `followComposerMeal` to `frontend/src/domain/review.ts`. Makes T079 and T080 pass
- [X] T086 [US5] Extend `frontend/tests/e2e/touch-targets.spec.ts`, `layout.spec.ts` and `keyboard.spec.ts` for the
  new row. Raise the keyboard limit for reaching the food field by one stop only if needed, with a comment
  citing §10. Then run T081 and fix any gaps

**Checkpoint**: The meal is visible and correct before every log. The owner's 3:30 pm lunch lands in Lunch.

---

## Phase 5: User Story 3 - Adjust a meal before or after re-adding it (Priority: P2)

**Goal**: Foods can be removed or rescaled in the re-add sheet, and a logged meal's foods can be edited, added
or removed. Totals follow, and removing the last food asks before deleting.

**Independent Test**: Re-add a meal, remove one food and halve another, then confirm and check the total. Then
edit a logged meal and check the day totals (quickstart V3).

### Tests for User Story 3 (write first, see them fail)

- [X] T057 [P] [US3] Pure tests in `frontend/tests/unit/domain/mealEntry.test.ts`:
  - `reAddMeal` with edits: a removed item is gone. A changed amount scales that item's macros in proportion via `scaleMacros` (e.g. 1 serving → 0.5 halves every macro) and keeps its `source`. Removing every item throws.
  - Meal edit helpers `editMealItem` / `addMealItem` / `removeMealItem` reuse `assertMacros` and `assertNonNegative`, flag plausibility like review, refuse a 31st item, and report `'would-empty'` instead of removing the last item.
- [X] T058 [P] [US3] Component tests in `frontend/tests/components/RecentMeals.test.tsx` (re-add sheet): Remove and amount fields update the total live, Log is unavailable with an empty list, and the logged entry has only the confirmed foods
- [X] T059 [P] [US3] Component tests in `frontend/tests/components/EntryEditor.test.tsx` (§4):
  - Edit, add (`meal-add-food`) and remove foods, with the total updating live.
  - Changing the amount scales the macros.
  - A plausibility warning must be accepted before Save.
  - Remove on the last food shows `meal-delete-confirm`, "Delete this whole entry?", where Keep changes nothing and Delete entry deletes.
  - Changing Meal moves the whole meal.
  - A 31st food is refused.
  - History shows each past state's foods.
- [X] T060 [P] [US3] E2E in `frontend/tests/e2e/meals.spec.ts`: re-add with Dip removed and the sandwich at 0.5, and check the logged total. Edit a logged meal by adding "Apple 150 g", and check that the day totals update. Removing down to the last food then asks before deleting

### Implementation for User Story 3

- [X] T061 [US3] Add re-add edits to `reAddMeal`, and add `editMealItem`, `addMealItem` and `removeMealItem` to `frontend/src/domain/mealEntry.ts`. Makes T057 pass
- [X] T062 [US3] Add the remove and amount controls to `frontend/src/features/add-food/ReAddSheet.tsx`. Makes T058 pass
- [X] T063 [US3] Turn `frontend/src/features/today/EntryEditor.tsx` into the meal editor (§4): food rows with edit and remove, an inline add row, a live total, warning acceptance, the delete-last prompt, and the 30-food cap. Update `EntryHistory.tsx` to show each state's foods. Makes T059 pass
- [X] T064 [US3] Run T060 and fix any gaps

**Checkpoint**: Meals can be adjusted at re-add time and after logging.

---

## Phase 6: User Story 4 - Name a meal (Priority: P3)

**Goal**: Meals are named from their foods by default and can be renamed. A renamed meal keeps its name when its
foods change.

**Independent Test**: Rename a logged meal and check that the day view and recent meals show the new name
(quickstart V4).

### Tests for User Story 4 (write first, see them fail)

- [X] T065 [P] [US4] Pure tests in `frontend/tests/unit/domain/mealEntry.test.ts` for `nameAfterItemChange(name, previousItems, nextItems)`: it returns `defaultMealName(nextItems)` when `name === defaultMealName(previousItems)`, and otherwise keeps `name` (research R5). It is used by `reAddMeal` and the meal edit helpers
- [X] T066 [P] [US4] Component tests in `frontend/tests/components/EntryEditor.test.tsx` and `RecentMeals.test.tsx`: renaming via `meal-name` (1–120 chars after trim, with an empty name refused) shows the new name in the day row and the recent meals chip, and re-adding carries it across. Removing a food from a default-named meal updates the name, and a renamed meal keeps it

### Implementation for User Story 4

- [X] T067 [US4] Add `nameAfterItemChange` to `frontend/src/domain/mealEntry.ts`, and use it in `reAddMeal`, `editMealItem`, `addMealItem` and `removeMealItem`. Makes T065 pass
- [X] T068 [US4] Add the `meal-name` field to the meal editor in `frontend/src/features/today/EntryEditor.tsx`. Makes T066 pass

**Checkpoint**: All four stories work on their own.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T069 [P] Touch targets and layout: extend `frontend/tests/e2e/touch-targets.spec.ts` and `layout.spec.ts` to cover the recent meals chips, re-add sheet, manual food list and meal editor at 360 px and desktop (44×44 CSS px, nothing hidden), and the keyboard-only flow in `keyboard.spec.ts` (re-add with keyboard)
- [X] T070 [P] Run coverage, `npm --prefix frontend test -- --coverage`: 100% line and branch on `frontend/src/domain/nutrition/**` and `frontend/src/domain/mealEntry.ts`. Add tests for any gap
- [X] T071 [P] Update `docs/deploy.md` §3 with the `MealEntries` rollout notes from quickstart.md "Production rollout": back up first, Down cannot undo multi-item meals, and the later `DropLegacyEntryColumns`
- [X] T072 Run the full gate `scripts/check.ps1` (backend, frontend, e2e, lint, type check, `npm audit`, `dotnet list package --vulnerable`). If memory pressure stops it locally, push and let PR CI be the gate (as run 2026-12-08: every step passed locally, with e2e on scratch ports so the owner's :5173 server was not reused; the auth-quota project, which needs a second backend, is left to PR CI)
- [X] T073 Run `/security-review` on the branch diff (plan Governance). Resolve the findings or record them against threats M1–M5 in plan.md (run 2026-12-08: no HIGH or MEDIUM findings. Checked tenant isolation of every new SyncStore query and the per-item savedFoodId alias rewrite, parameterized items jsonb (M2), v1/v2 validation paths and schemaVersion handling (M1, M2), and the legacy trigger: not SECURITY DEFINER, search_path pinned, no new grants (M5). No unsafe DOM sinks in the frontend diff. Known and unchanged: a savedFoodId that is not an alias is stored without an ownership check but never dereferenced server-side)
- [ ] T074 Manual validation: run quickstart V1–V8 locally with two browser profiles (left for the owner: the automated stand-ins are meals.spec.ts, composer-meal.spec.ts and the 009 tests in auth/sync-two-devices.spec.ts). Owner run 2026-12-08: V1 and V4 pass; V3 passed except that Remove on the last food seemed greyed out (the question was out of sight; fixed: it scrolls into view and focuses Keep; re-checked and passing); V2 and V5–V8 skipped for now
- [X] T075 Follow-up (do **not** do it in this branch): open an issue or spec note for the next release's migration `DropLegacyEntryColumns`, which drops `macro_data.entry_items_from_legacy()`, its triggers and the 8 old columns (`quantity_amount`, `quantity_unit`, `kcal`, `protein_g`, `carbs_g`, `fat_g`, `source`, `saved_food_id`) from `log_entries` and `entry_versions`, to be applied only after this feature is deployed (research R4) (recorded as step 5 of the Meal entries rollout in docs/deploy.md §3)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001 first (base on 008). T002–T004 can then run in parallel.
- **Foundational (Phase 2)**: depends on Setup. It blocks every story.
- **US1 (Phase 3)**: depends on Foundational.
- **US2 (Phase 4)**: depends on Foundational. Its *data* needs only multi-item entries to exist, so its tests can
  seed them directly. In practice, run it after US1, so multi-item meals can be created in the UI and in e2e.
- **US3 (Phase 5)**: depends on US2 (the re-add sheet) for T058/T062. Its meal-editor half (T059/T063) depends only on
  US1.
- **US5 (Phase 4b)**: T076–T078 and T082–T084 depend only on Foundational. T079/T085 need US1's single Meal
  field on the estimate card (T041) and US2's `ReAddSheet` (T054). If US5 is wanted earlier, wire the paths that
  exist and add `ReAddSheet` when US2 lands.
- **US4 (Phase 6)**: depends on US1 (`defaultMealName`) and US3 (the edit helpers it hooks into).
- **Polish (Phase 7)**: after the stories wanted for release.

### Within each story

Tests are written and seen failing → pure domain functions → repository → components → e2e check.

### Story completion order

```text
Setup → Foundational → US1 (MVP) → US2 → US5 → US3 → US4 → Polish
```

## Parallel Opportunities

- Setup: T002, T003 and T004.
- Foundational tests: T005–T016 are all in different files (backend and frontend), so they can be written in
  parallel.
- Foundational implementation: the backend track (T017 → T018 → T019 → T020 → T021) and the frontend track (T022 →
  T023 → T024, then T025 → T026, T027, T028, T029) are independent until T030.
- Each story's test tasks marked [P] can be written together.

### Parallel example: User Story 1

```text
# Write all US1 tests together, then watch them fail:
T031 mealEntry.test.ts (defaultMealName)   T032 reviewMeal.test.ts
T034 ReviewEstimate.test.tsx               T035 ManualEntryForm.test.tsx
T036 DayView/Meals.test.tsx                T037 EntryEditor.test.tsx
T038 e2e/meals.spec.ts
# Then implement: T039 → T040 → (T041 ∥ T042 ∥ T043) → T044
```

### Parallel example: User Story 2

```text
T045 mealEntry.test.ts (signature, reAddMeal)   T046 entryRepository.test.ts (listRecentMeals)
T047 RecentMeals.test.tsx   T048 RecentFoods.test.tsx   T049 LiveRefresh.test.tsx
T050 e2e/meals.spec.ts      T051 e2e/auth/sync-two-devices.spec.ts
# Then: T052 ∥ T053 → T054 → T055 → T056
```

### Parallel example: User Story 5

```text
T076 meals.test.ts   T077 useComposerMeal.test.tsx   T078 ComposerMeal.test.tsx
T079 Composer.test.tsx   T080 reviewMeal.test.ts   T081 e2e/composer-meal.spec.ts
# Then: T082 → T083 → T084 → T085 → T086
```

## Implementation Strategy

### MVP first (US1)

1. Phase 1 and Phase 2. The app is unchanged to the user, and every entry is a one-item meal. Ship-safe on its own.
2. Phase 3 (US1): multi-food logging gives one entry. **Stop and validate** with quickstart V1.

### Incremental delivery

1. Add US2 (re-add): this delivers the owner's main ask. Validate with V2 and V5.
2. Add US5 (meal chosen up front): V8. This answers the owner's feedback from testing 008.
3. Add US3 (adjust): V3.
4. Add US4 (names): V4.
5. Polish, then quickstart V6–V7 and the production rollout.

### Notes

- Commit after each task or logical group, with tests and their implementation in separate commits where
  practical.
- The migration in T017 must keep the previous app version working (docs/deploy.md §3). T005(d) proves it.
- Don't put the column drop (T075) in this branch.
