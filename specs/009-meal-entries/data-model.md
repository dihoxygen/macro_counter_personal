# Data Model: Meal Entries and Quick Re-add

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md) | **Base**:
[007 data model](../007-cross-device-sync/data-model.md)

This feature changes one record type, the **log entry** (and its **entry version** snapshots). Saved foods,
protein goals, aliases, `sync_state`, access rules, grants and RLS are unchanged from 007.

## Log entry, record schema v2

Wire and device shape. Fields not listed are unchanged from 007.

| Field | Type | Rules |
|---|---|---|
| `schemaVersion` | `2` | Was `1`. A pushed `1` is converted (R2) |
| `name` | string | The meal's name, 1–120 chars after trim. Default from `defaultMealName(items)` (R5) |
| `items` | `MealItem[]` | **New.** 1–30 items, in display order |
| `dayKey`, `loggedAt`, `mealCategory`, `versionId`, `restoredAt` | as 007 | `dayKey` stays immutable. New entries must have a non-null `mealCategory` (007 R17) |
| ~~`quantity`, `macros`, `source`, `savedFoodId`~~ | — | **Removed** from the entry. They are now on each item |

### `MealItem` (embedded, no id)

| Field | Type | Rules |
|---|---|---|
| `name` | string | 1–120 chars after trim |
| `quantity` | `{ amount, unit }` | amount 0–100 000, finite. unit `g` \| `ml` \| `serving` |
| `macros` | `{ kcal, proteinG, carbsG, fatG }` | ≥ 0, finite. `kcal` ≤ 100 000, others ≤ 10 000 |
| `source` | `ai` \| `ai-edited` \| `manual` | As confirmed. Kept on re-add (R7) |
| `savedFoodId` | uuid \| null | Soft link to the saved food (007 R18). Alias rewrite on push applies per item (007 R4) |

Items have no IDs of their own. They are values inside one record and are always replaced as a whole with it.

### Derived values (never stored)

| Value | Definition | Where |
|---|---|---|
| Meal total | `entryTotal(e) = sumMacros(e.items.map(i => i.macros))` | `domain/nutrition/totals.ts` (R3) |
| Day / category totals | Σ `entryTotal` over the day's / category's entries | `totals.ts`, `meals.ts` |
| Default name | `defaultMealName(items)`: names joined by ", ", cut to 120 chars with "…" | `domain/mealEntry.ts` (R5) |
| Meal signature | normalized meal name + each item's normalized name, amount, unit, in order | `domain/mealEntry.ts` (R6) |
| Recent meals | entries with ≥ 2 items, newest first, one per signature, ≤ 5 / ≤ 50, ≤ 365 days back | `entryRepository.listRecentMeals` (R6) |
| Quick-pick uses | one use per item with a `savedFoodId` | `domain/quickPicks.ts` (R8) |

## Entry version

Same change as the entry: `schemaVersion: 2`, plus `items`, minus the four removed fields. Its other fields
(`entryId`, `changeType`, `replacedAt`) are unchanged. A version snapshots the whole meal, foods included.

## Server (`macro_data`)

### `log_entries`, `entry_versions`: column changes

| Change | Column | Constraint |
|---|---|---|
| Add | `items jsonb null` | `jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30` when present |
| Make nullable, stop using | `quantity_amount`, `quantity_unit`, `kcal`, `protein_g`, `carbs_g`, `fat_g`, `source`, `saved_food_id` | Back-filled into `items` (R4). Dropped by a later release's `DropLegacyEntryColumns` |
| Keep | `name`, `day_key`, `logged_at`, `meal_category`, `version_id`, `restored_at`, shared columns | — |

- **The live-row check is updated.** When `deleted_at is null`, `name`, `day_key`, `logged_at`, `items` and
  `version_id` are required. Tombstones null every data column, `items` included (007 R16).
- `entry_versions`: `items` is required, because versions are never tombstones.
- Each item's field-level bounds are enforced by `SyncValidator` before storage. The database checks only the
  array's shape and length (R10).
- Grants and RLS are unchanged (no `delete`, and `entry_versions` stays insert-only).

### Migration `<ts>_MealEntries`

1. Add `items jsonb null` to both tables.
2. Back-fill each live entry and each version: `items = jsonb_build_array(jsonb_build_object('name', name,
   'quantity', jsonb_build_object('amount', quantity_amount, 'unit', quantity_unit), 'macros',
   jsonb_build_object('kcal', kcal, 'proteinG', protein_g, 'carbsG', carbs_g, 'fatG', fat_g), 'source', source,
   'savedFoodId', saved_food_id))`.
   - Also set `schema_version = 2` on every row.
   - Leave `revision` and `effective_at` unchanged.
3. Make the eight old columns nullable. Replace the live-row check (it now requires `items`), and add the
   `items` shape check.
4. Add the temporary trigger `macro_data.entry_items_from_legacy()` on both tables (`before insert or
   update`). When `items` is null and `name` and `kcal` are set (a write from the previous app version), it
   builds `items` exactly as step 2 and sets `schema_version = 2`. It runs before the checks, so such rows
   pass.
5. Down: raise if any row has `jsonb_array_length(items) > 1`. Otherwise fill the old columns from `items->0`
   where they are null, restore the old live-row check, and drop the trigger, the `items` check and `items`.

### Later migration `<ts>_DropLegacyEntryColumns` (next release, not this one)

Drop the trigger and the eight old columns from both tables. It is applied only after this feature's code is
deployed everywhere (research R4).

## Device (IndexedDB `macro-counter.u.<userId>`)

**Schema v4** (was v3, from feature 008). No new stores or indexes.

| Store | Change |
|---|---|
| `entries` | Every record rewritten to the v2 shape (R4) |
| `entryVersions` | Same |
| `outbox`, `quarantine`, `meta` | Unchanged. **No outbox items are written by the migration** |

`RECORD_SCHEMA_VERSION` splits into `ENTRY_SCHEMA_VERSION = 2` (entries, versions) and `RECORD_SCHEMA_VERSION =
1` (foods, goals). `syncBounds.ts` checks the version per record type.

A quarantined v1 entry (007 R6) is converted with the rest. It stays quarantined, and its reason is re-checked
against the v2 bounds on the next round.

## Repository and service changes (device)

| Unit | Change |
|---|---|
| `NewEntry` / `EntryPatch` | `items` replaces `quantity`/`macros`/`source`/`savedFoodId`. `EntryPatch` accepts `name`, `mealCategory` and `items` (1–30) |
| `entryRepository` | `+ listRecentMeals(limit)`. Create, update and delete keep their outbox and version writes |
| `LogService` | `confirmMeal(entry)` replaces `confirmEntries`. It upserts a saved food per item and links `savedFoodId`, then creates one entry |
| `syncEngine` | Push batches split at 200 changes or ~240 KiB serialized (R9) |
| `exportData` | `FORMAT_VERSION = 3` (008 uses 2) |

## Validation (pure, shared vectors)

Vectors in `backend/MacroCounter.Api.Tests/Sync/vectors/` gain:
- valid v2 meals with 1, 2 and 30 items
- invalid: 0 items, 31 items, an item with an extra key, an item breaking each existing bound, a missing meal name,
  and a v2 entry with a top-level `macros`
- conversion pairs: a v1 entry with its expected v2 form, identical on both sides

## State transitions

Unchanged from 007 (entry: `absent → live → deleted → live (restore)`; version: `inserted → purged`). An edit to
any meal field, the name, the category or any item creates a new state with a new `versionId` and an `edit`
version of the old one. "Nothing changed" compares the whole record, `items` included, deeply.

### Meal editor rules (FR-008)

- An edit that would leave `items` empty is not applied. The UI offers to delete the entry instead.
- Adding an item beyond 30 is refused with a message.
- Item edits go through the same pure checks as review (`assertMacros`, `assertNonNegative`, plausibility flags
  needing acceptance).
