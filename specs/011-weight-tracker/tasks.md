# Tasks: Weight Tracker

**Input**: Design documents from `specs/011-weight-tracker/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Required. The constitution's Principle I (Test-First) is non-negotiable. Every test task comes before the code it covers and must be **seen failing** before that code is written.

**Format**: `- [ ] T### [P?] [Story?] Description with file path`. `[P]` means it can run in parallel (different files, no unfinished dependency).

Paths are from the repository root. Frontend tests live in `frontend/tests/` and backend tests in `backend/MacroCounter.Api.Tests/`. **Design**: [Weight tracker canvas](https://claude.ai/artifact/CxaAn4mhdVDBA62Uy4dFX2).

---

## Phase 1: Setup

**Purpose**: Confirm a green baseline before changing anything.

- [X] T001 Run the baseline gate from the worktree and record any pre-existing failures in this file's Notes: `dotnet test backend/MacroCounter.sln`, `npm --prefix frontend test`, `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck`. If the main checkout's dev server holds :5173, use a scratch Playwright config on another port for e2e. If the local gate can't finish under memory pressure, push and let PR CI be the gate.

---

## Phase 2: Foundational (blocks all user stories)

**Purpose**: Weight units, bounds and input parsing, which every story uses (research R2, R5). These are pure functions under the `src/domain/**` 100% coverage gate.

- [X] T002 [P] Write failing tests in a new `frontend/tests/unit/domain/weight/units.test.ts`:
  - `toKg({amount, unit})` and `fromKg(kg, unit)` with the exact factor `1 lb = 0.45359237 kg`;
  - `formatWeight(kg, unit)` rounds to one decimal only at display (`"177.3 lb"`, `"80.4 kg"`);
  - round trip: for every one-decimal lb value from 20.0 to 700.0 (step 0.1), `formatWeight(toKg(x,'lb'),'lb')` shows `x`, and the same for kg values from 9.1 to 317.5;
  - `isWithinBounds`: lb `20 ≤ amount ≤ 700`, kg `9.0718474 ≤ amount ≤ 317.514659`, inclusive at both ends, and 19.9 lb, 700.1 lb and 9 kg are rejected;
  - `parseWeightInput(text, unit)` accepts `"177.3"`, `"177,3"` and `" 177 "`, and rejects `""`, `"abc"`, `"177.35"` (more than one decimal), `"-5"`, `"0"`, `"Infinity"` and out-of-range values, returning the message `Enter a weight between 20 and 700 lb` or `Enter a weight between 9.1 and 317.5 kg`;
  - invalid inputs throw: NaN, ±Infinity, and an unknown unit `'st'`.
- [X] T003 Implement `frontend/src/domain/weight/units.ts`: `WeightUnit = 'kg' | 'lb'`, `Weight = { amount: number; unit: WeightUnit }`, `LB_IN_KG = 0.45359237`, `WEIGHT_BOUNDS = { lb: { min: 20, max: 700 }, kg: { min: 9.0718474, max: 317.514659 } }`, `toKg`, `fromKg`, `isWithinBounds`, `parseWeightInput`, `formatWeight`, `formatWeightChange` (always signed, using `−` U+2212 for negative and `+` for positive). Keep full precision and round only in the format functions. Make T002 pass.
- [X] T004 Add the weight bound cases to the shared vectors in `backend/MacroCounter.Api.Tests/Sync/vectors/bounds.json`, using the existing file's shape:
  - `weightLb`: valid `20`, `177.3`, `700`; invalid `19.9`, `700.1`, `0`, `-1`, `NaN`, `"177"`;
  - `weightKg`: valid `9.0718474`, `80.4`, `317.514659`; invalid `9`, `317.6`, `NaN`;
  - `weightUnit`: valid `kg`, `lb`; invalid `st`, `""`, `KG`.

  Extend `frontend/tests/unit/data/syncBounds.test.ts` to read the new cases and check them against `frontend/src/data/syncBounds.ts` (failing until T005).
- [X] T005 Extend `frontend/src/data/syncBounds.ts` with the weigh-in and settings checks the vectors describe, reusing `WEIGHT_BOUNDS` from `domain/weight/units.ts`. Make T004 pass.
- [X] T006 Confirm `src/domain/**` stays at 100% line and branch coverage: `npm --prefix frontend test -- --coverage`.

**Checkpoint**: units and bounds are tested and identical on both sides.

---

## Phase 3: User Story 1 – Log today's weight from Trends (P1) 🎯 MVP

**Goal**: A Weight card first on Trends logs today's weight, in lb by default with a kg/lb switch. The unit follows the account. Saving again the same day replaces the reading. It syncs, works offline and is exported.

**Independent Test**: On a fresh account, open Trends, type 177.3 and Save. The card shows Latest 177.3 lb. Reload: it's still there. Switch to kg: it shows 80.4 kg, also after a reload and on a second device. Log 177.0 the same day: there's still one weigh-in. Food follows under its "Food" heading.

### Tests for User Story 1 (write first, see them fail) ⚠️

Backend:
- [X] T007 [P] [US1] Write failing validator tests in `backend/MacroCounter.Api.Tests/Sync/SyncValidatorTests.cs`, driven by the T004 vectors. Accepted: `("weighIn","upsert")` and `("settings","upsert")`. Each of these rejects the whole request: `("settings","delete")`, `record.id != id`, a `dayKey` later than the server's UTC date + 1 day, an unparsable `weighedAt`, a `unit` outside `{kg, lb}`, an `amount` outside its unit's bounds, an `amount` sent as a string, and a `weightUnit` outside `{kg, lb}`.
- [X] T008 [P] [US1] Write failing push and pull tests in `backend/MacroCounter.Api.Tests/Sync/SyncPushTests.cs` and `SyncPullTests.cs`:
  - push `weighIn` → `applied`; pull returns `{ type: "weighIn", record: { …, dayKey, weighedAt, weight: { amount: 177.3, unit: "lb" } } }` with the amount exactly as pushed;
  - push `settings` → `applied`; pull returns `{ type: "settings", record: { …, weightUnit } }`;
  - the pulled type set includes both.
- [X] T009 [P] [US1] Write failing conflict and merge tests in `backend/MacroCounter.Api.Tests/Sync/SyncConflictTests.cs` and `SyncMergeTests.cs`:
  - an older `updatedAt` for the same weigh-in → `superseded`, and the stored row gets a new revision;
  - a second weigh-in id for the same `dayKey` → `merged` with `canonicalId` = the first, the alias is stored in `weigh_in_aliases`, and the canonical row takes the pushed weight only if the push is later;
  - a later upsert of the alias id applies to the canonical row;
  - `settings` from two device ids → one row, the second push reports `merged` with the stored id, and last writer wins on `weightUnit`.
- [X] T010 [P] [US1] Extend `backend/MacroCounter.Api.Tests/Security/SyncIsolationTests.cs` with failing tests:
  - user B never pulls A's weigh-ins or settings;
  - B pushing A's weigh-in id or settings id never changes A's rows;
  - B logging a weigh-in on the same day as A is not merged into A's;
  - an unauthenticated push containing `weighIn` or `settings` → 401.
- [X] T011 [P] [US1] Write a failing migration test in a new `backend/MacroCounter.Api.Tests/Database/WeighInsMigrationTests.cs`, modelled on `CalorieGoalsMigrationTests.cs`. It checks:
  - `macro_data.weigh_ins` has PK `(user_id, id)`, index `(user_id, revision)`, and a partial unique index `(user_id, day_key) where deleted_at is null`;
  - the check constraint `(deleted_at is not null and amount is null and unit is null) or (unit = 'lb' and amount between 20 and 700) or (unit = 'kg' and amount between 9.0718474 and 317.514659)` rejects 19.9 lb, 9 kg and unit `st`;
  - `macro_data.weigh_in_aliases` has PK `(user_id, alias_id)`;
  - `macro_data.user_settings` has PK `user_id` and check `weight_unit in ('kg','lb')`.

  Add all three tables to the table lists in `ActivityDataMigrationTests.cs` and `AppRoleGrantTests.cs` (row-level security on, per-user policy, no delete grant) and `DeleteUserTests.cs` (rows removed with the user).

Frontend:
- [X] T012 [P] [US1] Write failing tests in a new `frontend/tests/unit/data/schemaV5.test.ts`, modelled on `schemaV4.test.ts`:
  - opening a v4 database upgrades it to v5, creates `weighIns` (keyPath `id`, non-unique index `dayKey`) and `settings` (keyPath `id`), resets `meta['sync.cursor']` to `0`, and leaves every existing store and record unchanged;
  - `WeighInSchema` accepts `{ …meta, dayKey, weighedAt, weight: { amount, unit } }` only within `WEIGHT_BOUNDS`;
  - `SettingsSchema` requires `weightUnit` in `kg | lb`.
- [X] T013 [P] [US1] Write failing tests in a new `frontend/tests/unit/data/weighInRepository.test.ts`, modelled on `calorieGoalRepository.test.ts`:
  - `saveForDay('2026-12-14', {amount:177.3, unit:'lb'}, weighedAt)` creates a record and queues `weighIn:<id>` (op `upsert`) in the outbox;
  - a second save for the same day replaces the weight and `weighedAt`, keeps the id and bumps `updatedAt` with `laterThan`;
  - `forDay(day)` returns the live record or `null`;
  - `listAll()` returns the records ordered by `dayKey` ascending;
  - an out-of-bounds weight or a future `dayKey` throws and stores nothing.
- [X] T014 [P] [US1] Write failing tests in a new `frontend/tests/unit/data/settingsRepository.test.ts`:
  - `getWeightUnit()` is `'lb'` with no record;
  - `setWeightUnit('kg')` creates the single record and queues `settings:<id>`;
  - setting it again updates the same record;
  - a pulled record replaces the local one.
- [X] T015 [P] [US1] Write failing tests in `frontend/tests/unit/data/remoteApply.test.ts` for pulled `weighIn` and `settings`:
  - pulled records are upserted;
  - a pulled weigh-in for a day held by a different local id replaces the local one, unless the local one is pending in the outbox;
  - a `merged` push result re-keys the local weigh-in or settings record to `canonicalId`.

  In `frontend/tests/unit/data/outbox.test.ts`, check that `unsyncedCount` counts `weighIn:` and `settings:` keys. In `frontend/tests/unit/data/changes.test.ts`, check the new change types `'weighIn'` and `'settings'`.
- [X] T016 [P] [US1] Write failing tests in `frontend/tests/unit/api/sync.test.ts`: push accepts `weighIn` upserts and `settings` upserts, and pull parses both record types. In `frontend/tests/unit/sync/syncEngine.test.ts`: the engine reads `weighIns` and `settings` for their outbox keys and handles `merged` for both.
- [X] T017 [P] [US1] Write failing tests in `frontend/tests/unit/data/exportData.test.ts`: `formatVersion` is `4`, `weighIns` holds live weigh-ins as stored (with the unit they were typed in), and `settings` is the record or `null`. In `frontend/tests/unit/data/lockedData.test.ts`: `weighIns` and `settings` are locked before sign-in.
- [X] T018 [P] [US1] Write failing component tests in a new `frontend/tests/components/WeightCard.test.tsx`:
  - with no weigh-ins: heading "Weight", the tip text from contracts/ui-weight.md, the "Today's weight" field, the unit group with `lb` `aria-pressed="true"`, and Save disabled while the field is empty; no stats, chart or "Weigh-ins" link;
  - typing `177.3` and pressing Save stores it and shows Latest `177.3 lb`;
  - `19` or `abc` shows `role="alert"` "Enter a weight between 20 and 700 lb" and stores nothing;
  - with today already logged, the field shows today's value, and Save replaces it;
  - switching to kg calls `setWeightUnit('kg')`, and Latest reads `80.4 kg`;
  - "Last weighed Sat 12 Dec, 177.7 lb." appears when an earlier weigh-in exists;
  - the card refreshes on a remote `weighIn` or `settings` change.
- [X] T019 [P] [US1] Write failing tests in `frontend/tests/components/Trends.test.tsx`: the Weight section is rendered before a section headed "Food", which holds the existing averages, charts and table unchanged, and the range group still comes first. In `frontend/tests/components/AuthGate.test.tsx`: the signed-in services include `weighIns` and `settings`. In `frontend/tests/components/SyncNotice.test.tsx`: the disclosure names weigh-ins.
- [X] T020 [P] [US1] Write a failing e2e test in a new `frontend/tests/e2e/weight.spec.ts` (the log journey): open Trends, log 177.3 lb, reload and see it, switch to kg and reload, log offline and see the unsynced status. Add a scenario to `frontend/tests/e2e/auth/sync-two-devices.spec.ts`: a weigh-in and the kg choice made in context A appear in context B.

### Implementation for User Story 1

Backend:
- [X] T021 [US1] Add `WeighInRow`, `WeighInAlias` and `UserSettingsRow` to `backend/MacroCounter.Api/Data/ActivityRecords.cs`, and map them in `backend/MacroCounter.Api/Data/IdentityDbContext.cs` with exactly the columns, indexes, check constraints and cascade foreign keys in [data-model.md](./data-model.md). Generate the migration with `dotnet ef migrations add WeighIns --project backend/MacroCounter.Api`. Following `20261120200910_CalorieGoals.cs`, the migration MUST also:
  - enable row-level security on all three tables;
  - redefine `macro_admin.grant_app_role` with the three tables in both `macro_data` lists, and run it for the existing app role;
  - restore the previous definition in `Down`.

  Make T011 pass.
- [X] T022 [US1] Add `WeightDto(double Amount, string Unit)`, `WeighInDto(Guid Id, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, int SchemaVersion, DateOnly DayKey, DateTimeOffset WeighedAt, WeightDto Weight)` and `SettingsDto(Guid Id, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, int SchemaVersion, string WeightUnit)` to `backend/MacroCounter.Api/Sync/SyncContracts.cs`. In `backend/MacroCounter.Api/Sync/SyncValidator.cs`, add `("weighIn","upsert")`, `("settings","upsert")`, `IsValid(WeighInDto)` (bounds per unit, `dayKey ≤ serverNow UTC date + 1`) and `IsValid(SettingsDto)`. Make T007 pass.
- [X] T023 [US1] In `backend/MacroCounter.Api/Sync/SyncStore.cs`, add `UpsertWeighInAsync` (research R3 rules 1, 2 and 4) and `UpsertSettingsAsync` (R4):
  - `UpsertWeighInAsync` uses `MergeTargetAsync` with the natural-key query `select id from macro_data.weigh_ins where user_id = $1 and day_key = $2 and deleted_at is null`, tombstones the pushed id's own row when it is merged away, resolves alias ids, and decides last writer wins on `Correct(updatedAt)`;
  - `UpsertSettingsAsync` targets the single row per `user_id`.

  Read both tables in `PullAsync` inside the same repeatable-read snapshot. Make T008–T010 pass.

Frontend:
- [X] T024 [US1] Add `WeighInSchema` and `SettingsSchema` to `frontend/src/data/records.ts`, using `WEIGHT_BOUNDS` from `domain/weight/units.ts`. In `frontend/src/data/db.ts` and `frontend/src/data/migrations.ts`:
  - raise `SCHEMA_VERSION` to 5;
  - add migration 5, which creates `weighIns` (keyPath `id`, index `dayKey`, not unique) and `settings` (keyPath `id`) and puts `0` at `meta['sync.cursor']`;
  - add `weighIn:${string}` and `settings:${string}` to `OutboxKey`.

  Make T012 pass.
- [X] T025 [US1] Create `frontend/src/data/weighInRepository.ts` (`IdbWeighInRepository`: `saveForDay`, `forDay`, `listAll`) and `frontend/src/data/settingsRepository.ts` (`IdbSettingsRepository`: `getWeightUnit`, `setWeightUnit`). Add their interfaces to `frontend/src/data/repositories.ts`, build them in `frontend/src/data/userRepositories.ts` with the `wrote(...)` callback, and add them to:
  - `frontend/src/app/services.tsx`;
  - `frontend/src/auth/AuthGate.tsx`, which copies repositories by name;
  - `frontend/src/data/lockedData.ts`;
  - `frontend/tests/components/testServices.tsx`.

  Make T013 and T014 pass.
- [X] T026 [US1] Add `'weighIn' | 'settings'` to `ChangedType` in `frontend/src/data/changes.ts`. Handle both in:
  - `frontend/src/data/remoteApply.ts`: upsert, replace by day unless pending, re-key on merge;
  - the push builder and pull parser in `frontend/src/api/sync.ts`;
  - `frontend/src/sync/syncEngine.ts`.

  Make T015 and T016 pass.
- [X] T027 [US1] Add `weighIns` and `settings` to `frontend/src/data/exportData.ts`, and raise `FORMAT_VERSION` to 4. Make T017 pass.
- [X] T028 [US1] Create `frontend/src/features/weight/useWeighIns.ts`, which lists all weigh-ins and refreshes on `useDataChanges('any', 'weighIn')`. Create `frontend/src/features/weight/useWeightUnit.ts`, which reads and sets the unit and refreshes on `'settings'`.
- [X] T029 [US1] Create `frontend/src/features/weight/WeightCard.tsx` per [contracts/ui-weight.md](./contracts/ui-weight.md) and the canvas:
  - the empty state with the tip;
  - the log row (`inputmode="decimal"` field labelled "Today's weight", the unit toggle group, and `button.primary` Save disabled while empty or invalid);
  - the `role="alert"` range message;
  - the Latest stat, and the "Last weighed …" line.

  Today comes from `useCurrentDayKey`. Add the card, toggle and stat styles to `frontend/src/styles.css` using existing tokens only, with 44 px targets. Make T018 pass.
- [X] T030 [US1] In `frontend/src/features/trends/TrendsView.tsx`, render `WeightCard` after the range group, and wrap the existing averages, charts and table in `<section aria-label="Food">` with an `<h2>Food</h2>` heading. In `frontend/src/features/sync/SyncNotice.tsx`, name weigh-ins among the synced data. Make T019 and T020 pass.

**Checkpoint**: US1 is fully usable and demoable on its own.

---

## Phase 4: User Story 2 – See the weight trend (P1)

**Goal**: The Weight card shows the 7-day average and the change over the shared range, plus a chart of dots with a 7-day average line, with a text alternative.

**Independent Test**: Seed the 30-day reference set (falling from about 181.7 to 177.3 lb). At 30 days the dots and line fall, Latest is 177.3 lb, and the change equals the hand-computed value. At 7 days only the last 7 days show, and the label reads "7-day change".

### Tests for User Story 2 (write first, see them fail) ⚠️

- [X] T031 [P] [US2] Create the reference set in `frontend/tests/unit/domain/weight/fixtures.ts`: 13 weigh-ins over 30 days, entered in lb, from 181.7 down to 177.3. Hand-compute and record each `avg7`, the 30-day and 7-day change, and the kg equivalents in comments.
- [X] T032 [P] [US2] Write failing tests in a new `frontend/tests/unit/domain/weight/trend.test.ts` for `sevenDayAverageKg(weighIns, dayKey)` and `weightTrend(weighIns, today, rangeDays)`:
  - **average**: the mean of `kg(w)` over `d − 6 ≤ dayKey ≤ d`; `null` with none; equal to the single weigh-in when there is one; days without a weigh-in never count as 0;
  - **latest**: the greatest `dayKey`, even when it falls outside the range;
  - **`averageKg`**: `null` with fewer than 3 weigh-ins in total;
  - **`changeKg`**: `avg7(last in range) − avg7(first in range)`, and `null` with fewer than 2 weigh-ins in range;
  - **`dots`**: one per weigh-in in range;
  - **`lineSegments`**: empty with fewer than 3 in total, and split when two consecutive weigh-ins are more than 7 days apart;
  - **ranges**: 7, 30 and 90 days, with range boundaries inclusive;
  - **mixed units**: weigh-ins typed in kg and lb give the same results as all-kg;
  - **`summary`**: the range, the first and last weight, and the change;
  - **invalid input** throws: a malformed day key, or a non-finite amount;
  - **reference values**: the T031 fixtures match to one decimal.
- [X] T033 [P] [US2] Write failing component tests in a new `frontend/tests/components/WeightChart.test.tsx`:
  - one `<circle>` per dot;
  - a polyline per line segment, and no line with fewer than 3 weigh-ins;
  - `role="img"` with `aria-label` "Weight over 30 days: from 181.7 lb to 177.3 lb, 7-day average down 4.0 lb" (from the summary, in the display unit);
  - 2–3 gridline labels in the display unit;
  - a legend naming "Weigh-in" and "7-day average".
- [X] T034 [P] [US2] Extend `frontend/tests/components/WeightCard.test.tsx` with failing tests:
  - the 7-day average and the "N-day change" stats, with N following the selected range (7, 30, 90) and the change always signed;
  - "–" when there are too few weigh-ins;
  - the chart is shown, or "No weigh-ins in these days." when the range is empty.

  Extend `frontend/tests/components/Trends.test.tsx`: changing the range updates both the Weight card and the Food section.

### Implementation for User Story 2

- [X] T035 [US2] Implement `frontend/src/domain/weight/trend.ts` (`sevenDayAverageKg`, `weightTrend`) as pure functions in kg at full precision. Make T031 and T032 pass, and confirm 100% coverage for `src/domain/weight/`.
- [X] T036 [US2] Create `frontend/src/features/trends/WeightChart.tsx` as inline SVG in the `TrendChart` style:
  - hollow dots with a `--muted` stroke;
  - an `--accent` polyline 2.5 px wide for the 7-day average, one per segment;
  - a filled accent dot on the latest weigh-in;
  - round gridlines in the display unit;
  - the legend, telling dot from line by shape.

  No chart library. Add the styles to `frontend/src/styles.css`. Make T033 pass.
- [X] T037 [US2] Pass the selected range from `TrendsView` into `WeightCard`. Add the 7-day average and change stats (a three-column `<dl>`) and `WeightChart` to `frontend/src/features/weight/WeightCard.tsx`, formatted with `formatWeight` and `formatWeightChange` in the person's unit. Make T034 pass.

**Checkpoint**: US1 and US2 together match the canvas's Trends board.

---

## Phase 5: User Story 3 – Review, correct and delete weigh-ins (P2)

**Goal**: A Weigh-ins screen, opened from the card, lists every weigh-in by month with changes. The person can edit a weigh-in's weight, day and time, or delete it. Deletions sync and never come back.

**Independent Test**: With 178.1, 177.3 and 177.7 lb on three days, open Weigh-ins and check the order, the month headings and the changes (−0.8, +0.4). Change 177.3 to 177.0, and check the list and card update. Delete it, and check it's gone on both devices after sync. Moving a weigh-in onto an occupied day is refused.

### Tests for User Story 3 (write first, see them fail) ⚠️

Backend:
- [X] T038 [P] [US3] Write failing validator tests in `backend/MacroCounter.Api.Tests/Sync/SyncValidatorTests.cs`: `("weighIn","delete")` with `deletedAt` is accepted, and without `deletedAt` it rejects the whole request.
- [X] T039 [P] [US3] Write failing tests in `backend/MacroCounter.Api.Tests/Sync/SyncConflictTests.cs` and `SyncPullTests.cs`:
  - a delete later than the stored state → `applied`, the row becomes a tombstone with `day_key`, `weighed_at`, `amount` and `unit` cleared, and the pull returns `{ type: "weighIn", id, deleted: true }`;
  - an earlier delete → `superseded`;
  - an upsert of a tombstoned id → `superseded`, and the row stays deleted;
  - a delete of an alias id applies to the canonical row;
  - after a delete, a new weigh-in for that day is accepted (the partial index frees the day);
  - moving a weigh-in (an upsert with a new `dayKey`) onto a day held by another live weigh-in merges into that one (R3 rule 2), and the moved id's row becomes a tombstone;
  - a delete of an unknown id stores a tombstone.
- [X] T040 [P] [US3] Extend `backend/MacroCounter.Api.Tests/Security/SyncIsolationTests.cs`: user B deleting A's weigh-in id never touches A's row.

Frontend:
- [X] T041 [P] [US3] Extend `frontend/tests/unit/data/weighInRepository.test.ts` with failing tests:
  - `update(id, { weight, dayKey, weighedAt })` changes the record and queues an upsert;
  - moving to a day held by another live weigh-in throws `DayTakenError` and changes nothing;
  - a future day or time throws;
  - `delete(id)` removes the record and queues `weighIn:<id>` with op `delete` and `deletedAt`.

  Extend `frontend/tests/unit/data/remoteApply.test.ts`: a pulled `weighIn` deletion removes the local record. Extend `frontend/tests/unit/api/sync.test.ts`: the push carries `weighIn` deletes, and the pull's deletion type enum accepts `weighIn`.
- [X] T042 [P] [US3] Write failing tests in `frontend/tests/unit/domain/weight/trend.test.ts` for `weighInDeltas(weighIns)`: the change from the previous weigh-in by `dayKey`, none for the oldest, mixed units handled in kg. Write failing tests in `frontend/tests/unit/domain/weight/groups.test.ts` (new) for grouping by calendar month, newest first.
- [X] T043 [P] [US3] Write failing component tests in a new `frontend/tests/components/WeighInList.test.tsx`:
  - one `<h2>` per month, newest first;
  - rows show the day ("Today", "Sat 12 Dec"), the time, the signed change and the weight in the display unit;
  - activating a row opens the editor in place with weight (with the unit toggle), day (`<input type="date">` with `max` = today), time, Save, Delete and Cancel;
  - Save updates the row and closes the editor;
  - moving onto an occupied day shows "There's already a weigh-in on Thu 10 Dec." and saves nothing;
  - Delete removes the row at once;
  - Cancel discards the changes;
  - with no weigh-ins it shows "No weigh-ins yet." and a link to Trends.
- [X] T044 [P] [US3] Extend `frontend/tests/components/App.test.tsx`: the card's "Weigh-ins" link opens the `weighIns` view titled "Weigh-ins"; Back returns to Trends; the Trends tab keeps `aria-current="page"` on both. Extend `frontend/tests/components/WeightCard.test.tsx`: the "Weigh-ins" link appears once at least one weigh-in exists.
- [X] T045 [P] [US3] Extend `frontend/tests/e2e/weight.spec.ts`: open Weigh-ins, edit a weigh-in, refuse a move onto an occupied day, and delete one. Extend `frontend/tests/e2e/auth/sync-two-devices.spec.ts`: a deletion in context A disappears in context B and does not come back.

### Implementation for User Story 3

- [X] T046 [US3] In `backend/MacroCounter.Api/Sync/SyncValidator.cs`, accept `("weighIn","delete")` when `deletedAt` is present. In `backend/MacroCounter.Api/Sync/SyncStore.cs`, add `DeleteWeighInAsync` (R3 rule 3, alias-aware, a tombstone that clears the weight and times; an unknown id inserts a tombstone), route `"weighIn"` deletes to it in `ApplyAsync`, and make the upsert path return `superseded` for tombstoned ids. Emit `weighIn` deletions in `PullAsync`. Make T038–T040 pass.
- [X] T047 [US3] Add `update` and `delete` (plus `DayTakenError`) to `frontend/src/data/weighInRepository.ts`. Handle the delete outbox op in `frontend/src/api/sync.ts` and `frontend/src/sync/syncEngine.ts`, add `weighIn` to the pulled deletion type enum, and remove the local record on a pulled deletion in `frontend/src/data/remoteApply.ts`. Make T041 pass.
- [X] T048 [US3] Add `weighInDeltas` to `frontend/src/domain/weight/trend.ts`, and create `frontend/src/domain/weight/groups.ts` for month grouping. Make T042 pass.
- [X] T049 [US3] Create `frontend/src/features/weight/WeighInList.tsx` and `frontend/src/features/weight/WeighInEditor.tsx`, using `.option-list` rows and the existing `Expand` open-in-place animation (010), per [contracts/ui-weight.md](./contracts/ui-weight.md). Make T043 pass.
- [X] T050 [US3] In `frontend/src/App.tsx`, add the `'weighIns'` view titled "Weigh-ins" and an `UNDER_TRENDS` list that keeps the Trends tab lit with Back to `trends`. Add the "Weigh-ins" link to `WeightCard`. Make T044 and T045 pass.

**Checkpoint**: All three stories work independently and together.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T051 [P] Extend `frontend/tests/e2e/layout.spec.ts` and `frontend/tests/e2e/touch-targets.spec.ts` to cover Trends with the Weight card and the Weigh-ins screen at 360 px and on desktop (no horizontal scroll, every control at least 44×44 px). Extend `frontend/tests/e2e/keyboard.spec.ts` so the card and the list editor are reachable by keyboard, adjusting its Tab budget only if needed.
- [X] T052 Run the full gate:
  - `dotnet test backend/MacroCounter.sln`;
  - `npm --prefix frontend test -- --coverage` (thresholds met);
  - `npm --prefix frontend run lint` and `npm --prefix frontend run typecheck`;
  - e2e desktop, mobile and offline, plus auth e2e against the real backend;
  - `npm --prefix frontend audit --audit-level=high` and `dotnet list backend/MacroCounter.sln package --vulnerable`.

  Record the results in Notes.
- [X] T053 Walk through [quickstart.md](./quickstart.md) steps 1–9 in the real app at 390 px and 1280 px, and compare against the canvas. Record any differences in Notes.
- [X] T054 Security pass (Principle VII):
  - sync logs and audits never include weights;
  - the isolation, validation and row-level security tests from T007–T011, T038–T040 pass;
  - the export contains only the signed-in user's weigh-ins.

---

## Dependencies & Execution Order

- **Setup (T001)** first.
- **Foundational (T002–T006)** blocks every story: units, bounds and vectors.
- **US1 (T007–T030)** after Foundational. It creates the records, sync, card and Trends layout, and it is the MVP.
- **US2 (T031–T037)** needs US1's `WeightCard` and `useWeighIns` (T028–T030) for T034 and T037. Its domain work (T031, T032, T035) and chart (T033, T036) can start right after Foundational, beside US1.
- **US3 (T038–T050)** needs US1's record, sync and repository (T021–T026). Its domain tasks (T042, T048) can start after Foundational.
- **Polish (T051–T054)** comes after all stories.

### Within each story

- Tests first, seen failing (Principle I).
- Backend: entity and migration (T021) → DTOs and validator (T022) → store (T023); then delete (T046).
- Frontend: schema and db (T024) → repositories and services (T025) → changes and sync (T026) → export (T027) → hooks (T028) → UI (T029, T030).
- `SyncStore.cs`, `SyncValidator.cs`, `weighInRepository.ts`, `remoteApply.ts`, `api/sync.ts` and `WeightCard.tsx` are touched by more than one story. Edit them one story at a time.

## Parallel Examples

**Foundational**: T002 and T004 can be written together (different files).

**US1 tests**, all in different files, after T006:
```text
T007 SyncValidatorTests      T008 SyncPushTests/SyncPullTests   T009 SyncConflictTests/SyncMergeTests
T010 SyncIsolationTests      T011 WeighInsMigrationTests + table lists
T012 schemaV5.test.ts        T013 weighInRepository.test.ts      T014 settingsRepository.test.ts
T015 remoteApply/outbox/changes tests   T016 sync/syncEngine tests   T017 exportData/lockedData tests
T018 WeightCard.test.tsx     T019 Trends/AuthGate/SyncNotice tests   T020 weight.spec.ts + two-devices
```

**US1 implementation**: the backend chain (T021→T022→T023) and the frontend chain (T024→…→T030) can run side by side.

**US2**: T031–T033 in parallel; T035 and T036 in parallel, then T037.

**US3 tests**: T038–T045 in parallel.

## Implementation Strategy

1. **MVP = Foundational + US1.** Logging a weight, the unit choice, sync and the Trends layout are useful on their own. Stop and validate with quickstart steps 1–3, 7 and 8.
2. **US2** next. It completes the Trends board from the canvas and is the reason to track weight. US1 and US2 should ship together in one PR.
3. **US3** in the same branch. Without it, a mistyped weight can't be fixed except by re-saving the same day.
4. **Polish**, then open the PR. After merge, the owner runs the production migration and deploys (see [quickstart.md](./quickstart.md#rollout)).

## Notes

- **T001 baseline (2026-12-14)**: backend `dotnet test` 808 passed, 0 failed. Frontend vitest finished; typecheck failed only on the T002 test written before `units.ts` existed (expected red). No pre-existing failures.
- **US1 (2026-12-14)**: backend sync, merge, conflict, isolation and migration suites 328 passed. Frontend 1401 tests passed; typecheck clean. T020 (e2e) is written with the US3 e2e work.
- Weigh-in deletes (part of T038–T047) were built with US1's store and remote-apply code, since they share the same paths; their dedicated tests are added in US3.
- **US2 (2026-12-14)**: weight domain 100% covered; WeightChart 7 tests, card stats and Trends range tests pass. The chart legend repeats "7-day average", so card tests look stats up by their `<dt>`.
- **US3 (2026-12-14)**: backend validator, conflict, pull and isolation suites 224 passed. Device times are clamped to the server clock, so tests that need a later delete advance the clock rather than post-date it. Frontend 1461 tests passed.
- **E2E (2026-12-14)**: mocked specs run without sync, so the "Offline: will sync later" check lives in `auth/sync-two-devices.spec.ts` (real backend); `weight.spec.ts` checks that a weigh-in saves with no connection. Mocked e2e (weight, layout, touch targets, keyboard) at 1280 px and 360 px: 18 passed.
- **T051 (2026-12-14)**: touch targets cover the Weight card and the Weigh-ins editor; layout checks no sideways scroll on both; a keyboard-only test logs, opens and edits a weigh-in. No Tab budget changed.
- **T052 gate (2026-12-14)**: backend 891 passed. Frontend 1461 passed with coverage thresholds met (all files 96.1% statements); lint and typecheck clean. Mocked e2e 111 passed (1280 px and 360 px); offline 2 passed. `npm audit --audit-level=high` clean (4 moderate, fixed on master by 7ffafdd); no vulnerable .NET packages. Parallel auth e2e runs can hit "Sign-in is temporarily unavailable" on a second device's code step; one worker at a time they pass.
- **T053 walkthrough (2026-12-14)**: at 390 px and 1280 px against the canvas. Fixed three differences: the list editor inherited `.option-list button` styles (Save invisible), so the list now has its own `.weigh-in-list` row rules; the card's "Weigh-ins" link chevron now points right; the chart stops growing at 200 px tall on wide screens. The real-backend steps (sync, second device) are covered by `auth/sync-two-devices.spec.ts`.
- **T054 security (2026-12-14)**: sync audits carry reason codes only, never record values; no sync logging of weights. Isolation, validation and row-level security tests pass. Export reads only the signed-in user's database (per-user IndexedDB), as before.
- **T052 auth e2e (2026-12-14)**: auth-desktop, auth-mobile and auth-quota with one worker: 34 passed, 2 failed in `remember-user.spec.ts`. That spec, rerun alone, passed 4 of 4: timing in the long run (authenticator-code waits), not this feature. The weigh-in two-device scenario passed in both runs.
