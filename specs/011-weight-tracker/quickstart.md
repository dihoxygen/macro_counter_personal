# Quickstart: Validating the Weight Tracker

**Feature**: [spec.md](./spec.md) | **Contracts**: [sync-api-changes.md](./contracts/sync-api-changes.md), [ui-weight.md](./contracts/ui-weight.md)

## Prerequisites

The usual local stack, as in the repo README: local PostgreSQL, the API running, and the frontend dev server. Apply the new migration first:

```powershell
dotnet ef database update --project backend/MacroCounter.Api
```

## Automated checks

```powershell
dotnet test backend/MacroCounter.sln
```

Expected: the extended `Sync*Tests`, `SyncIsolationTests` and database tests pass, including weigh-in merge, delete, tombstone, settings merge and row-level security.

```powershell
npm --prefix frontend run test -- --coverage
```

Expected: everything passes, and `domain/weight/` and `domain/nutrition/` stay at 100% line and branch coverage.

```powershell
npm --prefix frontend run e2e -- weight.spec.ts
```

Expected: logging, unit switching, editing and deleting, layout and two-device sync all pass. If the main checkout's dev server holds :5173, use a scratch Playwright config on another port.

## Manual walk-through (phone width, 390 px)

1. Open Trends on a fresh account. The Weight card shows the tip, the field and the lb toggle selected, with Save disabled. Food follows, under its heading.
2. Type `177.3` and Save. Latest reads 177.3 lb, and the 7-day average reads "–".
3. Switch to kg. Every weight reads in kg (80.4). Reload: it's still kg. Switch back to lb: 177.3 again.
4. Open Weigh-ins, tap today's row, and set the day 2 days back. Log `178.0` today and `177.6` yesterday. The average line appears, and the change reads a signed value.
5. Try moving a weigh-in onto a day that already has one. You get the refusal message, and nothing changes.
6. Delete a weigh-in. It is gone from the list and the chart.
7. Go offline, log a weigh-in, and check the sync status shows unsynced changes. Go back online and check it syncs.
8. In a second browser profile signed in as the same user, check that the weigh-ins and the unit choice match after sync.
9. Choose 7, 30 and 90 days. The weight stats, the chart and the food section follow the same range.

## Rollout

1. Deploy the API with the migration, then the frontend. Old tabs skip the new types until they auto-update, and migration 5 then re-pulls (research R11).
2. Owner check on a real phone: steps 1–9 above.
