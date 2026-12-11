# 010 Interface cleanup: design note

**Branch**: `claude/mobile-interface-cleanup-3a60b6`
**Created**: 2026-12-08
**Status**: Implemented (built directly, without a full speckit run, at the owner's choice)

**Input** (owner): simplify the layout and the add-food process, above all on a phone, so the app feels like one
installed from an app store: a `+` that opens a floating box asking for the meal and then how to add the food; the
day's log under its own tab, grouped by meal, with Uncategorized for entries without one.

The prototype the owner approved, with their two comments applied (show progress bars for both calories and protein;
remove the big protein card from Today), is the canvas "Interface cleanup", boards *Main* (phone, interactive) and
*Desktop*.

## What changed

### App frame

- A fixed frame (`100dvh`): header, one scrolling screen, tab bar. Only the screen scrolls. The page never does.
- **Header** on every screen: the title, the date, sync status, and two progress bars: **Calories** (green, striped once over the goal) and **Protein** (blue, "Goal met" once reached). With no goal, each shows today's amount and a "Set a … goal" link.
- **Tab bar**: Today · Log · **+** · Trends · More. It sits along the bottom of a phone and becomes a 220 px sidebar from 960 px, where the `+` reads "Add food".
- **Today**: Carbs and Fat tiles and one row per meal ("540 kcal · 12 g protein" or "Not logged yet"). A row opens in place (see *Opening in place*).
- **Log**: the day grouped by meal, in order: Breakfast, Lunch, Dinner, Snacks, then Uncategorized. An empty meal shows "+ Add", which opens the box on that meal. Previous day / Next day replace the old *Previous days* screen. An earlier day shows its totals against that day's goals. Editing, deleting, Recently deleted and history all work as before.
- **More**: Goals, Recent foods (the full saved-food list, most used first), Account. These open as sub-screens with ← Back.

### Opening in place (2026-12-10, owner comment on the prototype)

Things open where they are tapped, not at the top of the screen.

- On **Today**, a meal opens under its row to its entries and "+ Add to {Meal}", one meal at a time.
- On **Today and Log**, an entry opens under its own row to **Add again** and the editor, one entry at a time. A second tap closes it.
- **Add again** logs a copy to today in the same meal, with Undo. It leaves the editor open if it has been used, so unsaved edits are not lost.
- The prototype's *Remove* is the editor's existing *Delete*, which still asks first.
- `Expand` slides content open and shut. Opening one entry closes another above it, so `holdInPlace` scrolls to keep the tapped row still meanwhile. The screen then scrolls only as far as needed to show what opened.
- The add box, its steps and the toast ease in. With reduced motion set on the device, nothing animates.
- Today and Log can each hold an editor for the same entry. Saving in one closes the other, so old values are never saved back (`useDayLog`). A change from another device still leaves unsaved edits alone.

### The add box (`Composer.tsx`)

A modal dialog. It floats just above the tab bar on a phone and is centred (480 px) on a desktop.

1. **Which meal?** Breakfast / Lunch / Dinner / Snacks, each with its hours. The meal for the current time is marked "Now".
2. **Add to {Meal}**:
   - Up to 3 **recent shortcuts** for that meal. One tap logs the meal at once and shows a toast with **Undo**.
   - Below them, the four methods: **Recent meals**, **Photo**, **Description**, **Manual**. Photo and Description are disabled, with the reason, when AI lookup is unavailable or offline.
3. The methods:
   - **Recent meals**: everything logged at that meal in the last year, newest first and de-duplicated. A pick opens the re-add sheet (change amounts, leave foods out) before logging. "All recent foods" leads to More › Recent foods.
   - **Photo**:
     - On a phone: Camera / Choose an existing photo / Files.
     - On a desktop: Camera / Browse files.
     - Once a photo is chosen, its preview appears with a notes field for Claude ("Anything Claude should know?") and Estimate. A camera snapshot also offers Retake.
   - **Description**: the text field and its send button only.
   - **Manual**: the manual form, unchanged.

Behaviour of the box:

- Review, edit, confirm and recovery (Retry, Describe in text, Enter manually) happen inside the box, as in 004.
- Logging closes the box and shows the Log tab. A one-tap shortcut stays put and offers Undo.
- Back steps through the box. Close, the scrim and Escape close it.
- An estimate under review, or an open re-add, survives closing and reopening the box.
- While open, the page behind is `inert`, so focus stays in the box. Focus returns to `+` on close.
- The live camera stops whenever the photo step is left or the box closes (002 FR-007).
- On browsers that do not resize the layout for the on-screen keyboard (iOS Safari), `useKeyboardInset` lifts the box above it using `visualViewport`. Chrome follows `interactive-widget=resizes-content` as before.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Constitution: re-log a used food in ≤ 3 interactions | **+ → meal → shortcut** (3 taps), with Undo instead of a confirm step | Owner's choice. Meal-first adds a tap, so the shortcut logs at once and Undo makes that safe. |
| Today's quick picks (004) and recent-meal chips (009) | Merged into the per-meal shortcuts and the Recent meals step | One place for "again". It is per meal, so the list stays short and relevant. |
| Most-used ordering (007 US7) | Kept on More › Recent foods | The box lists by meal and recency. The full list keeps the synced most-used order. |
| Previous days screen | Folded into the Log tab (day arrows) | One place for the log, whatever the day. |
| Big protein card on Today | Removed. Protein is a header bar beside calories. | Owner comment on the prototype. |
| Meal radio group in the composer (009 US5) | Replaced by the box's first step | The owner's flow asks for the meal first. |
| Router | Still none. View state in `App.tsx` (Principle V). | No change to the constitution needed. |

## Removed

- **Components**: `ComposerMeal`, `QuickPicks`, `RecentMeals`, `TotalsPanel`, `ProteinProgress`, `DayLog`, `history/DayView`, `PinnedCalorieBar`, `useTodayCalories`.
- **Replacements**:
  - `RecentForMeal`, with `listRecentForMeal` in the entry repository.
  - `shell/` (`TabBar`, `HeaderProgress`, `Toast`, `useTodayTotals`, `useKeyboardInset`).
  - `log/LogView`.

## Verification

- Vitest: the full suite, plus new `AddFlow`, `LogView`, `HeaderProgress` and `useKeyboardInset` tests.
- Playwright:
  - The desktop (1280 px) and mobile (360 px) projects were rewritten for the box and the tabs: layout, touch targets (every view ≥ 44 px), keyboard-only logging and focus containment, photo and camera, meals, goals, offline re-log.
  - The auth/sync projects were updated the same way.
  - `in-place.spec.ts` runs with animations on and checks that the tapped row stays still. Every other spec runs with reduced motion.
- The touch-target spec found the header's "Set a … goal" links at 32 px. They are now 44 px targets that still take 32 px of the header.
