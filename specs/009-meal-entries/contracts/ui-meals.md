# UI Contract: Meal Entries and Quick Re-add

**Feature**: [spec.md](../spec.md) | **Base**: [004 Composer](../../004-composer-main-screen/spec.md),
[007 ui-sync.md](../../007-cross-device-sync/contracts/ui-sync.md)

This contract covers what each screen shows and accepts. Layout and colours follow the Composer reference
(004). Every control works by touch and keyboard, with targets of at least 44×44 CSS px, from 360 px wide
(FR-022). Test IDs are in `code`.

## 1. Estimate card (US1, FR-004, FR-006)

- **One Meal field** for the whole card (`meal-category`), pre-filled with the composer's meal selection (§10,
  FR-025). It replaces the Meal field on each item. Until the user changes this field, it follows the composer's
  selection while the card is open (FR-027). Changing it affects this card only.
- **Meal name** (`meal-name`), shown only when the card has 2 or more items. It is pre-filled with the default
  name and updates as items change, until the user edits it (research R5).
- Items, totals, warnings and Confirm/Discard are unchanged.
- **Confirm** logs **one** entry. The card closes and Today shows one new row.

## 2. Manual form (US1 scenario 5, FR-005)

- Below the food fields: **Add another food** (`manual-add-food`). It moves the current food into a list above
  the fields and clears them for the next one.
- Each listed food shows its name, amount, kcal and protein, with **Edit** and **Remove**.
- With 2 or more foods, a **Meal name** field and a running total are shown.
- **Save** logs one entry with every listed food, plus the fields if they are filled and valid. With a single
  food, nothing changes from today.
- A 31st food is refused: "A meal can hold up to 30 foods."
- Its **Meal** field opens set to the composer's meal selection (§10), and changing it affects this save only.

## 3. Day view rows (US1, SC-003)

- **One row per entry.** A meal shows its name (one line, truncated), the total kcal and protein, and "· 3
  foods" when there is more than one food. A one-food entry shows exactly what it shows today (name, amount,
  macros).
- Category subtotals sum the meal totals (research R3).
- Rows are ordered by `loggedAt` within each category (unchanged).

## 4. Meal editor (US3, US4, FR-007, FR-008, FR-009)

It opens from a day row (`entry-editor`, which now handles meals).

- **Name** (`meal-name`), **Meal** (`meal-category`), and the list of foods. Each food has editable name,
  amount and macros, plus **Remove**.
- Changing a food's amount scales its macros, as in review. Value edits re-run plausibility checks, and any
  warning must be accepted before saving (constitution VI).
- **Add food** (`meal-add-food`): an inline manual row. Describing a food by AI into an existing meal is out of
  scope for this feature.
- The **meal total** updates live.
- **Remove** on the last food doesn't remove it. It shows an inline choice instead: "Delete this whole entry?"
  with **Delete entry** / **Keep** (`meal-delete-confirm`). Nothing is saved until the user chooses.
- **Save**, **Cancel** and **Delete** behave as today. Delete goes to Recently deleted (007), and restore brings
  the whole meal back.
- **History** (007) lists past states. Each state shows its name, category and foods.

## 5. Recent meals on Today (US2, FR-011, FR-015)

- A **Recent meals** row (`recent-meals`) sits next to quick picks above the input, showing up to 5 chips. Each
  chip shows the name (truncated), kcal and protein.
- It is hidden when there are no meals with 2 or more foods (US2 scenario 6).
- **More** (`recent-meals-more`) opens the Recent screen's meals list.
- Tapping a chip opens the **re-add sheet** (§6). That is interaction 1.

## 6. Re-add sheet (US2, US3, FR-013, FR-014)

- **Title**: the meal's name. Below it are a **Meal** field pre-filled with the composer's meal selection (§10), the list of foods
  (each with an amount field and **Remove**), and the total.
- **Log** (`readd-log`) creates the new entry on today and closes the sheet. That is interaction 2 (SC-001).
- **Cancel** closes it with nothing logged.
- **Log** is unavailable while the list is empty.
- No AI request is made, and the sheet works offline. The sync status shows the change as unsynced until it syncs
  (007).
- While an estimate card is open, the chips stay visible but are unavailable: "Confirm or discard the estimate
  first" (edge case).

## 7. Recent screen (FR-011)

- It gets two lists: **Meals** (up to 50, newest first, one per distinct meal) and **Foods** (unchanged). Picking
  a meal opens the re-add sheet.

## 8. Live refresh

- Recent meals and the day view refresh when pulled changes arrive (007 `changes.subscribe`). A meal deleted on
  another device leaves recent meals there too (FR-012, SC-005).

## 9. Text

| Key | Text |
|---|---|
| foods count | "· {n} foods" |
| meal full | "A meal can hold up to 30 foods." |
| delete last | "Delete this whole entry?" |
| re-add blocked | "Confirm or discard the estimate first" |
| recent meals heading | "Recent meals" |
| composer meal group label | "Meal" |

## 10. Composer meal choice (US5, FR-023 to FR-028)

- A **Meal** choice (`composer-meal`) is the first row of the composer card, above the quick picks, Recent meals
  and the Describe / Photo / Manual tabs. It is a single-choice group of four buttons: **Breakfast**, **Lunch**,
  **Dinner**, **Snacks** (`composer-meal-breakfast` … `composer-meal-snacks`), with exactly one selected.
- It has the accessible role of a radio group named "Meal". Arrow keys move the selection, and Tab enters and
  leaves the group as one stop, so the keyboard path to the food field grows by at most one stop.
- At 360 px all four fit on one row with no sideways scrolling. Each button is at least 44×44 CSS px. The selected
  one uses the same selected style as the active input method tab.
- **Default**: `categoryForTime(now)` with the FR-024 windows (Breakfast 4–11, Lunch 11–16, Dinner 16–22, Snacks
  otherwise). It re-evaluates at each window boundary while the user hasn't picked one, so an open screen moves
  from Lunch to Dinner at 4:00 pm.
- **Picked**: tapping a meal makes it the user's pick. A pick stays across logging actions until another pick,
  a day change (`useCurrentDayKey`), or reopening the app. It's held in memory only: not in IndexedDB, not in
  the outbox, and not synced.
- Every confirm step (estimate card §1, manual form §2, re-log form for a recent food, re-add sheet §6) opens
  with its Meal field set to the composer's selection. Changing that field doesn't change the composer.
- The entry editor (§4) ignores the composer: a logged entry's meal is changed there, as before.
