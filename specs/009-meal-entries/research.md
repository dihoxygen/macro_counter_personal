# Research: Meal Entries and Quick Re-add

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Each decision below resolves an open point in the Technical Context. Feature 007's research is cited as
"007 R*n*".

## R1. Where a meal's foods live (FR-001, FR-018)

**Decision**: The foods are an `items` array **inside the entry record**. A meal is one row in
`macro_data.log_entries`, with a new `items jsonb` column, and one record in the device's `entries` store. A
single food is a meal with one item.

**Rationale**:
- The owner asked for "a singular entry in a database table", and this is exactly that.
- Sync, conflicts, history and tombstones all work per record (007 R3, R14, R15, R16). With the foods inside the
  record, FR-018's "a meal and its foods sync and resolve as one unit" needs no new mechanism: the existing
  last-writer-wins, version snapshots, restore table and tombstone scrubbing apply unchanged.
- A meal holds at most 30 foods (FR-010), so the array stays small (under 12 KB, see R9).

**Alternatives considered**:
- *A child table `meal_foods`, one row per food*: every push would need multi-row atomicity per meal, tombstones
  per food, and versions that snapshot a parent with its children. Conflicts could mix foods from two devices.
  That is several new protocol rules for no user-visible gain.
- *Keep one entry per food and add a `mealId` grouping field*: the meal would not be a single entry. Moving or
  deleting a meal would touch many records, and a partial sync could show half a meal. This breaks FR-018.

## R2. Record schema v2 and outdated devices (FR-018, FR-019)

**Decision**: Entries and entry versions move to **record schema version 2**.
- v2 adds `items` and **removes** the top-level `quantity`, `macros`, `source` and `savedFoodId`. These now
  belong to each item.
- `name`, `dayKey`, `loggedAt`, `mealCategory`, `versionId` and the shared metadata stay on the entry. `name` is
  now the meal's name.
- Saved foods and protein goals stay at record version 1, unchanged.
- **The server accepts v1 entries and versions** in a push and converts each one to a one-item meal (the
  conversion in R4). A v1 push can only come from a tab still running the old bundle with queued changes. Those
  entries were single foods, so converting them loses nothing.
- **Pulls always return v2.** An outdated device fails to parse a v2 entry, because `quantity` and `macros` are
  missing, so its pull is rejected as a whole and its status shows sync failing. It does not store a partial
  record and cannot push one back. The service worker already uses `skipWaiting`, so the next load brings the
  new bundle, and its v4 migration (R4) fixes the local copy.

**Rationale**: Removing the old top-level fields, instead of keeping them as a mirror, is deliberate. The old
device schema (`LogEntrySchema`) is a non-strict `z.object`. If v2 entries still had `quantity` and `macros`, an
old device would accept them, silently drop `items`, and could push a single-food copy back over a real meal.
Failing loudly is safer than corrupting a meal.

**Alternatives considered**:
- *A minimum-version header with `426 Upgrade Required`*: cleaner messaging, but it needs a new header, a server
  rule and a UI state for a window of minutes after one deploy, for fewer than 20 users. Rejected (Principle V).
  It is recorded as a residual risk.
- *Refuse v1 pushes*: a stale tab's queued offline changes would stay rejected until reload, and quarantine (007
  R6) would set them aside for good. Converting them keeps them.

## R3. Meal totals are always computed (FR-003, SC-002, Principle II)

**Decision**: No meal total is stored on either side. A new pure function `entryTotal(entry) =
sumMacros(entry.items.map(i => i.macros))` gives the meal's total. Everything that summed `entry.macros` now
sums `entryTotal(entry)`: day totals, `groupByCategory` subtotals, `buildTrend`, protein progress, the day and
history views, and export readers.

**Rationale**: The rule "a meal's total equals the sum of its foods" (FR-003) then holds by construction, and 007
already chose not to store totals (007 FR-032). No server column could disagree with the items.

**Tests**: `entryTotal` joins the 100%-coverage nutrition suite.
- Reference values: the spec's meal (chips + dip + ham sandwich = 540 kcal, 12 g protein, using fixed sample
  macros), a one-item meal equal to its item, and 30 items.
- Property: day total = Σ entry totals = Σ all items.
- Invalid input: an empty `items` array throws. The record schemas make it impossible to store one.

## R4. Migrating existing data (FR-019, SC-006)

**Decision**: The same conversion runs on both sides, and the shared test vectors (007) pin it:

```text
v1 { name, quantity, macros, source, savedFoodId, ... }
 → v2 { name, items: [{ name, quantity, macros, source, savedFoodId }], schemaVersion: 2, ... }
```

- `id`, `versionId`, `createdAt`, `updatedAt`, `dayKey`, `loggedAt` and `mealCategory` are unchanged.
- **Server, expand (this feature, `MealEntries`)**:
  - Add `items jsonb` and back-fill it from the old columns on live rows and on `entry_versions`.
  - Make the old food columns nullable, and add the `items` checks (data-model).
  - Add a temporary `before insert or update` trigger: when a row arrives with `items` null and the old columns
    set, it builds `items` from them. That only happens if the previous app version writes during the window
    between migrating and deploying. The deploy guide requires that "every migration works with the app version
    before it" (docs/deploy.md §3), and this keeps that true.
  - Tombstones keep `items` null (007 R16). `revision` is **not** bumped, so the migration sends no changes to
    devices.
  - The new code never reads or writes the old columns.
- **Server, contract (a later release, `DropLegacyEntryColumns`)**: drop the trigger and the eight old columns
  from both tables. It must ship in a release *after* this one is deployed. If it were in the same release, the
  idempotent script would apply it before the deploy and break the running old code. It is tracked as a
  follow-up task.
- **Device**: IndexedDB schema **v4** (feature 008 takes v3) rewrites every record in `entries` and `entryVersions` in place, within the
  upgrade transaction. It writes **no outbox items**. The server converts its own copy identically, and the
  unchanged `versionId` and `updatedAt` mean the two copies never conflict. Queued outbox items need no
  change, because a push reads the current record, which is now v2.
- **Down migration** (of `MealEntries`): refuses (raises) if any row has more than one item, so a rollback never
  silently drops foods. Otherwise it fills the old columns from `items->0` where they are null, then drops the
  trigger, checks and `items`. Rolling back after meals exist means restoring from backup.

**Alternatives considered**: *re-uploading every entry from each device after migrating*: about 2,500 records
per user per year pushed for nothing, plus a conflict storm across devices. Rejected.

### R4 as built: the expand-window trigger

Implementing T017 showed two gaps in the trigger sketched in data-model.md ("when `items` is null and `name` and
`kcal` are set"):

- **An edit by the previous app version would be lost.** Its update writes the old columns but leaves `items` as it
  was, which is not null, so the sketch would never rebuild it, and the meal would keep the food it had before the
  edit.
- **A row written by the new app could be rebuilt from stale columns** if those columns were still filled.

What was built instead (`macro_data.entry_items_from_legacy()`, `before insert or update` on both tables):

1. The new app always clears the eight single-food columns on every write. So a non-null `kcal` means the previous
   version wrote the row.
2. If `deleted_at` is set, `items` becomes null (007 R16).
3. Otherwise, if `kcal` is set and either the row is inserted with `items` null, or it is updated and `items` did not
   change, `items` is rebuilt from the old columns and `schema_version` becomes 2.

The back-fill leaves the old columns filled, so the previous version can still read every row during the window.
The `items` check is `case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) between 1 and 30 else
false end`, because `jsonb_array_length` raises on a non-array instead of returning false. `entry_versions.items` is
`not null` after the back-fill. Down refuses while any meal holds more than one food; otherwise it restores the old
columns from `items->0`, removes the trigger, and keeps no column defaults. Tests:
`MealEntriesMigrationTests.cs`.

## R5. What one meal is (FR-004, Clarification Q1 = A)

**Decision**: one logging action is one meal entry.
- **AI estimate**: `toEntries` becomes `toMealEntry(state, now)`, which returns one `NewEntry` with all items.
  Per-item meal choice (`setItemMeal`) is replaced by a single `setMeal` on the review state, shown as one Meal
  field on the card.
- **Manual**: the manual form gets "Add another food". It keeps a list of foods (pure `manualMeal` state,
  mirroring `review.ts`) and saves them as one entry.
- **Re-add**: R7.
- A later food never joins a meal on its own. Adding it to a logged meal goes through the meal editor (FR-008).

**Default name** (FR-006): `defaultMealName(items)` joins the item names with ", " in order and cuts it to 120
characters with "…". When items change, the name is regenerated **only if** the stored name still equals
`defaultMealName(previousItems)`. A renamed meal keeps its name. This takes no extra "customized" flag.

## R6. Recent meals (FR-011, FR-012)

**Decision**: Recent meals are derived on the device from synced entries. There is no new store, record type or
endpoint.
- `listRecentMeals(limit)` walks the `entries` store's `dayKey` index newest first, ordering each day by
  `loggedAt`. It keeps entries with **two or more items**, and de-duplicates by `mealSignature`, keeping the newest.
- `mealSignature` is the normalized meal name, then each item's normalized name, amount and unit, in order. It
  is pure and tested, and its normalization reuses saved foods' `trim().toLowerCase()`.
- Today shows the first 5. The full list shows up to 50. The scan stops at the limit or after 365 days, so cost
  stays bounded on a device with years of history.
- Deleted entries are not in the local store, so they drop out by themselves (FR-012). Every device derives the
  list from the same synced entries, so the lists match after sync (SC-005).

**Alternatives considered**: *a synced "meal template" record*: a fifth record type with its own conflicts, for a
list that can be derived. The spec puts templates out of scope.

## R7. Re-adding a meal (FR-013 to FR-017)

**Decision**: `reAddMeal(source, edits, now)` is a pure function. It returns a `NewEntry` with:
- a new id, `dayKey = toDayKey(now)` and `loggedAt = now`
- `mealCategory`: the user's pick, or `categoryForTime(now)`
- the source entry's name, unless the items changed and the name was the default (R5)
- the source entry's items, minus any removed ones, with changed amounts scaled by `scaleMacros`

Each item keeps its `source` and `savedFoodId`. That matches how `RelogForm` keeps a saved food's source when
it scales the amount, and the spec's assumption that confirmed values need no new acceptance.

- No AI request. The flow is local, so it works offline (FR-017). The outbox syncs it.
- `LogService.confirmMeal(newEntry)` replaces `confirmEntries`. For each item it upserts the saved food (FR-020)
  and links `item.savedFoodId`, then creates the one entry. The source and the copy share no reference,
  so editing one never touches the other (FR-016).
- Interactions (FR-015, SC-001): (1) tap the recent meal on Today, which opens the re-add sheet pre-filled;
  (2) Log. That is 2, within the limit of 3. An e2e test counts them.

## R8. Quick picks, history and restore with meals

**Decision**:
- `rankQuickPicks` takes the uses flattened from all items (`entry.items` → one use per item with a
  `savedFoodId`). Ordering rules are unchanged (007 FR-029).
- Entry versions carry `items`, so history shows each past state's foods, and restore brings the whole meal back
  (FR-009). The restore rule table (007 R15) applies unchanged, because it is per record.
- Deleting a meal is one delete of one record (FR-009).

## R9. Record size and push batching

**Decision**:
- A worst-case meal is 30 items × (120-char name + quantity + macros + source + id) ≈ 30 × 330 B, about 10 KB.
  With the meal fields, a record is under 12 KB.
- The server's 256 KiB push cap (`SyncEndpoints.MaxPushBytes`) is unchanged.
- **The device's push batching changes**. It now splits at 200 changes **or** about 240 KiB of serialized JSON,
  whichever comes first, so a backlog of large meals can no longer build an oversized request that the server
  rejects as a whole.
- A single record can't exceed the cap (12 KB ≪ 240 KiB).

**Alternatives considered**: *raising the server cap*: it weakens the abuse bound (007 S5) to cover a case
that batching avoids.

## R10. Validation bounds (Principle III, Principle VII)

**Decision**: Bounds are added to the shared vectors and checked by `syncBounds.ts` and `SyncValidator.cs`:
- `items`: 1 to 30 elements.
- Each item is a strict object: `name` (1–120 chars after trim), `quantity`, `macros`, `source` and
  `savedFoodId`, with exactly the old entry bounds.
- `name` (the meal's) is 1–120 chars after trim.
- `schemaVersion`: 2 for entries and versions, 1 for foods and goals. A v1 entry or version is accepted and
  converted as described in R2.
- DB checks back these up: `jsonb_typeof(items) = 'array'`, length 1 to 30 when live, null on tombstones.
- Item contents are validated by the endpoint before storage, and the JSON is bound as a parameter, never
  concatenated (007 S3).

## R11. Export (FR-021)

**Decision**: Export `formatVersion` becomes 3 (feature 008 takes 2). Entries and versions are exported as stored, with `items`. No
other change (007 R21).

## R12. UI

**Decision**: see [contracts/ui-meals.md](./contracts/ui-meals.md).
- The estimate card gets one Meal field and a meal name field.
- The manual form gets "Add another food".
- A day row is one line per meal, showing the name, total kcal and protein, and the number of foods.
- Tapping a row opens the meal editor (rename, change category, add, edit and remove foods, delete).
- Today gets a "Recent meals" row beside quick picks, and Recent gets a meals list.
- Picking a recent meal opens a re-add sheet.
- A one-item entry looks and edits exactly as today.

## R13. Dependencies (Principle V)

**Decision**: no new packages on either side.

## R14. Security delta (Principle VII)

**Decision**: no new endpoints, roles, secrets or third parties. Larger records are bounded by the 30-item cap,
the per-record size and the existing push caps (R9, R10). Food names inside `items` are subject to the same
no-logging rule and the sentinel log scan (007 R9). The scan's seeded sentinel is placed inside an item. Details
are in the threat model delta in [plan.md](./plan.md).

## R15. Choosing the meal in the composer (US5, FR-023 to FR-028)

Owner feedback while testing 008: two foods logged mid-afternoon went to Snacks, and the composer showed no meal
choice. 007 put the Meal field only on each confirm step, pre-filled from the clock, with a 3–5 pm gap that fell
through to Snacks.

**Decision**

- **Where**: a radio group at the top of the composer (`ComposerMeal.tsx`), above quick picks and the method
  tabs, so the meal is visible before any logging path starts. Confirm steps keep their Meal field, pre-filled from
  the composer, for one-off changes.
- **Windows**: `categoryForTime` in `domain/meals.ts` changes to Breakfast [4, 11), Lunch [11, 16), Dinner
  [16, 22), Snacks otherwise. It stays pure and fully tested (Principle II coverage applies to `domain/**`).
- **State**: `useComposerMeal()` holds `{ picked: MealCategory | null }` in memory. The selection is
  `picked ?? categoryForTime(now)`. A timer re-renders at the next window boundary. `picked` clears when
  `useCurrentDayKey` changes. Nothing is persisted, so reopening the app resets it (spec Assumptions).
- **Open estimate card**: the card's Meal field tracks the composer until the user touches it (a `mealTouched`
  flag in the review state), mirroring how the meal name tracks its default in R5.

**Alternatives rejected**

- *Remember the last pick across reopen (localStorage)*: a pick from hours earlier is usually wrong, and it adds a
  device-only preference to manage.
- *Remove the Meal field from confirm steps*: forces a back-and-forth to fix a one-off.
- *Only close the 3–5 pm gap*: the owner chose visibility up front (option A over C).
- *A dropdown instead of four buttons*: hides the current meal behind a tap, which is the problem reported.
