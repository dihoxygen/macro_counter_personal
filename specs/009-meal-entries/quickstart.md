# Quickstart & Validation: Meal Entries and Quick Re-add

Setup, automated tests and hand checks for this feature. Shapes and bounds are in
[data-model.md](./data-model.md). The sync record change is in
[contracts/sync-entry-v2.yaml](./contracts/sync-entry-v2.yaml), and the screens are in
[contracts/ui-meals.md](./contracts/ui-meals.md).

## Prerequisites

Same as 007: .NET 10, Node 24, local PostgreSQL 17 with `MACROCOUNTER_TEST_PG` set, and `dotnet-ef`. There are
no new tools or packages.

## Local setup

1. Run `scripts/dev-db.ps1`. The idempotent migration script now includes `MealEntries`: it adds `items`,
   back-fills it, adds the checks and the temporary legacy trigger, and makes the old food columns nullable.
2. Run the app on `http://localhost:5080`. Opening it once upgrades each device's local database to v4.
3. If the main checkout's dev server holds :5173, run this worktree's e2e on another port with a scratch
   Playwright config. Otherwise the tests reuse that server and exercise the old code.

## Automated tests (the merge gate)

`scripts/check.ps1` runs these. No test contacts Supabase or Claude.

| Suite | Command | Covers |
|---|---|---|
| Backend | `dotnet test backend` | Migration back-fill (live, tombstones, versions), `revision` and `effective_at` unchanged, Down refusing multi-item rows, v2 validation using the shared vectors (0/31 items, extra keys, item bounds, top-level `macros` refused), v1 push converted to a one-item meal, pull returns only v2, per-item alias rewrite of `savedFoodId`, last-writer-wins and restore on whole meals, tombstones null `items`, the sentinel food name inside an item never in logs or audit, cross-user and RLS tests unchanged and passing |
| Frontend unit/component | `npm --prefix frontend test` | `entryTotal`, `defaultMealName`, `mealSignature`, `reAddMeal`, `toMealEntry`, manual meal state (Principle II and the 100% coverage gate). IndexedDB v3→v4 migration rewrites entries and versions and writes no outbox items. `confirmMeal` links each item's saved food. `listRecentMeals` de-duplicates, drops single foods and stops at limits. Quick picks count items. Push batching respects ~240 KiB. Export format 3. Card with one Meal field, manual multi-food, day rows, meal editor (delete-last prompt, 30-food cap), re-add sheet, recent meals row, live refresh |
| End-to-end | `scripts/e2e-db.ps1; npm --prefix frontend run e2e` | Log a 3-food meal and see one row. Re-add it the next day (clock advanced) in 2 interactions. Re-add offline, then sync. Two contexts on one account: recent meals match, and an edit to a meal's foods on A appears whole on B. Delete on A drops it from B's recent meals |

## Manual validation scenarios

Expected results are in **bold**.

### V1. One meal, one entry (US1, FR-003, SC-003)

1. At 12:30, describe "chips, dip and a ham sandwich" and send.
   **The card shows 3 items, one Meal field set to Lunch, and a name "Chips, dip, ham sandwich".**
2. Confirm. **Lunch shows one row, "Chips, dip, ham sandwich · 3 foods", with the card's total. The day's
   totals rise by exactly that total.**
3. Open the row. **The three foods are listed with their amounts and macros.**

### V2. Re-add the next day (US2, SC-001, SC-004)

1. The next day (or after moving the device clock forward), open Today. **"Recent meals" shows the meal
   with its kcal and protein.**
2. Watch DevTools → Network, tap the chip, then tap Log. **2 interactions. A new Lunch (or current-time)
   row appears today with the same foods and totals. No `/api/estimates` request is made.**
3. Open yesterday. **Yesterday's entry is unchanged.**

### V3. Adjust before and after (US3)

1. Re-add the meal, remove Dip and set the sandwich to 0.5, then Log.
   **The new entry has 2 foods. The sandwich's macros are halved, and the total matches.**
2. Open it, add "Apple 150 g" by hand, then save. **Totals update immediately.**
3. Remove foods until one is left, then press Remove on the last.
   **The app asks "Delete this whole entry?". Choosing Keep leaves it as it was.**

### V4. Names (US4)

1. Rename a meal to "Usual lunch". **The day view and recent meals show "Usual lunch". Re-adding it carries
   the name across.**
2. Remove a food from a meal that kept its default name. **The name updates to the remaining foods.** Do the
   same to "Usual lunch". **The name stays.**

### V5. Offline and two devices (FR-017, FR-018, SC-005)

1. Take A offline and re-add a meal. **It logs instantly, and the status shows unsynced.** Bring A back
   online. **B shows the new meal, whole, within 10 s.**
2. On B, edit a meal's foods. **A shows the edited meal with every food. A meal never appears with only
   some of its foods.**
3. On A, delete a meal that is in recent meals. **It leaves recent meals on both devices.**

### V6. Existing data and an outdated tab (FR-019, SC-006, research R2)

1. Before switching to this branch, note a past day's totals. Then upgrade (run the migration and open the app).
   **The same day shows the same entries (each as a one-food row) and identical totals.**
2. Keep a tab on the old bundle open (with the service worker update deferred) while the server is migrated.
   **That tab shows sync failing and writes nothing. After a reload it upgrades, syncs, and shows the meals.**

### V7. Limits

1. In the meal editor, try to add a 31st food. **It is refused with "A meal can hold up to 30 foods."**

### V8. Meal chosen up front (US5, FR-023 to FR-028, SC-007, SC-008)

1. Between 3 pm and 4 pm, open Today. **The composer's top row shows Breakfast, Lunch, Dinner, Snacks, with Lunch
   selected.**
2. Describe a food and confirm without touching the Meal field. **It appears under Lunch.**
3. Tap **Dinner**, then re-log a recent food. **The confirm form shows Dinner, and the entry appears under Dinner.**
4. Log a manual food and change its Meal to Snacks on the form. **It lands in Snacks, and the composer still shows
   Dinner.**
5. Reload the app. **The selection follows the time again.** If the time is after 4 pm, Dinner is selected.
6. At 360 px wide, **all four buttons fit on one row with no sideways scrolling.**

## Production rollout

Follow docs/deploy.md §3: **migrate first, then deploy**. The API serves the SPA, so one deploy ships both.

1. Back up first: the Down migration cannot undo meals with more than one food.
2. Generate and apply the idempotent script. It adds `MealEntries`, which keeps the running app working:
   its trigger fills `items` for anything the old code writes.
3. Deploy. Open devices upgrade their local database on their next load.
4. Run V1, V2 and V6 against production with the owner account.
5. In a **later** release, ship and apply `DropLegacyEntryColumns` (research R4).

The backend suite also tests the expand window: the previous version's insert SQL, run against the migrated
schema, yields a valid one-item meal.
