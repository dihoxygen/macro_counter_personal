# UI Contract: Calorie Goal, Pinned Bar, No Intro

**Feature**: [spec.md](../spec.md) | **Research**: [R5](../research.md#r5-one-pinned-bar-for-every-screen-mounted-in-app), [R8](../research.md#r8-showing-over-without-relying-on-colour), [R9](../research.md#r9-goals-screen), [R12](../research.md#r12-removing-the-splash-intro)

These are the visible behaviours the component and e2e tests check. The wording is a guide only: tests match on roles, names and states, not exact text.

## Calorie bar (FR-007 – FR-013)

**Where**: the first thing inside the signed-in app, above the Today header and above every other view's header (Recent foods, Previous days, Trends, Goals, Account). It stays at the top of the viewport while the page scrolls. It is not shown on sign-in, MFA or setup screens.

**When**: only when today has a calorie goal. With no goal, nothing is rendered in that slot. The Today totals panel shows a **Set a calorie goal** button that opens Goals.

**Contents** (one line of text, then the bar):

| State | Text line | Bar |
|---|---|---|
| Under goal | `1,250 / 2,000 kcal` · `750 kcal left` | Fill at 62.5% |
| Exactly met | `2,000 / 2,000 kcal` · `Goal met` | Full |
| Over | `2,200 / 2,000 kcal` · `200 kcal over` | Full, *over* style: a different fill **and** a stripe pattern |
| Pending estimate | adds `+350 kcal pending` | A lighter striped segment after the fill, capped at 100% |

- Numbers are rounded to whole kcal for display, with thousands separators from the browser locale.
- Accessibility: a `section` labelled "Calorie goal" containing `role="progressbar"` with name "Calories toward goal", `aria-valuemin=0`, `aria-valuemax=<goal>`, `aria-valuenow=min(logged, goal)`, and `aria-valuetext` such as "2,200 of 2,000 kcal, 200 over".
- Updates without a reload when: an entry is logged (from Today or Recent foods), edited, deleted or restored; an estimate opens or closes; a goal changes; changes arrive from another device; the day rolls over at midnight.
- Layout: at 360 px wide the text line wraps rather than clipping, with no horizontal scroll. The bar is not a control and takes no focus.

## Goals screen (FR-001 – FR-004)

- Title: **Goals** (was "Protein goal"). Reached from the existing "Goal settings" nav button and the "Set a … goal" prompts.
- Two forms, each with its own label, **Save** and (when set) **Clear**:
  - **Daily protein goal (g)**: unchanged behaviour.
  - **Daily calorie goal (kcal)**: decimal number input. Empty, 0, negative or > 20,000 shows an alert: "Enter a calorie goal between 1 and 20,000 kcal", and nothing is saved.
- Saving or clearing one form never changes the other goal. After Save or Clear the app returns to Today, as the protein form does now.
- Help text says changes apply from today on and earlier days keep the goal they had.

## Previous days (spec edge case "Past days")

- The day's totals panel shows Calories as `1,850 / 2,000 kcal` when a calorie goal applied that day, and as a plain total otherwise.
- The pinned bar above still shows *today*.

## App start (FR-016, FR-017)

- A new browser session, a reload, or a deep link shows the first screen (sign-in, setup or Today) straight away.
- There is no element with `data-testid="splash-intro"`, no "Skip intro" control, and no request for `/fonts/intro/*`, including on reduced-motion devices.
