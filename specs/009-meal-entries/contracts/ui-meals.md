# UI Contract: Meal Entries and Quick Re-add

**Feature**: [spec.md](../spec.md) | **Base**: [004 Composer](../../004-composer-main-screen/spec.md),
[007 ui-sync.md](../../007-cross-device-sync/contracts/ui-sync.md)

This contract covers what each screen shows and accepts. Layout and colours follow the Composer reference
(004). Every control works by touch and keyboard, with targets of at least 44×44 CSS px, from 360 px wide
(FR-022). Test IDs are in `code`.

## 1. Estimate card (US1, FR-004, FR-006)

- **One Meal field** for the whole card (`meal-category`), pre-filled from the time of day (007 FR-021). It
  replaces the Meal field on each item.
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

- **Title**: the meal's name. Below it are a **Meal** field pre-filled from the current time, the list of foods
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
