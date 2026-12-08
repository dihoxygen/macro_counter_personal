# Contract Change: Sync API (`/api/sync`)

**Base contract**: [007 sync-api.yaml](../../007-cross-device-sync/contracts/sync-api.yaml) | **Research**: [R1–R3](../research.md)

Feature 008 adds one record type. Nothing else about the endpoints, authentication, the `X-Sync-Account` header, paging or errors changes.

## Record type enum

Everywhere the 007 contract lists record types, `calorieGoal` is added:

- `RecordType`: `[entry, food, goal, calorieGoal, version]`
- Push change for `calorieGoal`: `op: upsert` only. A `delete` for `calorieGoal` is invalid, like `goal`, and rejects the whole request (400).
- Pulled deletion `type`: `calorieGoal` is **not** added. Calorie goals are never deleted, only cleared with `kcal: null`.

## New schema

```yaml
CalorieGoal:
  allOf:
    - $ref: "#/components/schemas/Meta"
    - type: object
      required: [effectiveFrom, kcal]
      properties:
        effectiveFrom: { type: string, format: date }
        kcal:
          oneOf:
            - { type: "null" }
            - { type: number, exclusiveMinimum: 0, maximum: 20000 }
```

## Push

```json
{
  "clientNow": "2026-11-20T08:00:00Z",
  "changes": [
    { "type": "calorieGoal", "op": "upsert", "id": "…", "record": { "id": "…", "createdAt": "…", "updatedAt": "…",
      "schemaVersion": 1, "effectiveFrom": "2026-11-20", "kcal": 2200 } }
  ]
}
```

Results use the existing statuses:
- `applied`: stored.
- `superseded`: a later change to the same record is already stored.
- `merged` + `canonicalId`: another record for the same `effectiveFrom` already exists. The device re-keys its record to `canonicalId`.

Validation (whole request rejected on any failure, 007 rule): `record.id == id`, valid day, `kcal` null or finite with `0 < kcal ≤ 20000`, `schemaVersion` known.

**Changed while building**: the server read sync records with the ASP.NET web JSON defaults, which accept a number written as a string (`"2000"`). The device's bounds check and this contract require a JSON number, so `SyncJson` now sets `NumberHandling = Strict`. This applies to every record type on `/api/sync`; the app has always sent real numbers, so nothing it sends is affected.

## Pull

`GET /api/sync/changes?since=N` may now return:

```json
{ "type": "calorieGoal", "revision": 42, "record": { "id": "…", "createdAt": "…", "updatedAt": "…",
  "schemaVersion": 1, "effectiveFrom": "2026-11-20", "kcal": 2200 } }
```

The same repeatable-read snapshot covers the new table, so the cursor never skips one.

## Device parsing (forward compatibility)

From this version, the device **skips** a pulled change whose `type` it does not recognise instead of rejecting the page, and still advances the cursor past it. Known types are validated strictly as before, so a malformed known record still fails the page. Versions from before this feature reject pages containing `calorieGoal` until they auto-update (research R3).

## Security tests required (Principle VII)

- Unauthenticated push/pull containing `calorieGoal` → 401.
- `X-Sync-Account` for another user → refused, as for other types.
- User A's calorie goals never appear in user B's pull, and B can't overwrite A's record by reusing its id (extend `SyncIsolationTests`).
- Out-of-range `kcal` (0, −1, 20000.01, NaN, string) → 400 and nothing stored from that request.
