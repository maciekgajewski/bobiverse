# ADR-0044: date points as inspectable entities

Status: Accepted
Date: 2026-12-24

## Context

Maciej asked on 24 December 2026: the timeline view should show dates, and each
date should list the events that happen at that date. A date is not a point on a
continuous scale. It has month/year granularity, so a date point effectively
corresponds to a chapter. This develops the constitution's later feature "Years as
entities, with previous and next like chapter cards, each listing the events of
that year known up to the hard ceiling" (`../design-principles.md:81-82`,
`:246-247`).

What exists today (master `1b04666`):

- **Two timeline modes** on desktop (`TimelineDock`): **Chapter mode**, chapters in
  reading order, and **Date mode**, a plot-style axis where dots sit at their
  calendar position on a linear elapsed-time scale
  (`../design/phase-2-desktop-ui.md:464-528`, `src/components/TimelineDock.tsx:291-341`,
  `:421-523`). On phones and tablets the **As of** pill opens a picker with one tab
  per book plus **Story dates** (`../technical-design.md:715-727`).
- **Meaningful story dates**: every chapter header date and dated activity record
  up to Read through (`src/narrative/model.ts:5517-5561`). The whole corpus has about
  193 distinct values, almost all month precision, with 11 days and 1 year.
- **A transient "Date context"** opens when a Date-mode dot is activated. It shows
  the date, its source chapters and the activity recorded at exactly that date
  string. It is not a selection and does not enter Back/Forward history
  (`../technical-design.md:783-795`, `src/components/ObjectInspector.tsx:131-180`).
- **Chapters are inspectable but not entities.** Selection is a tagged identity
  (`../technical-design.md:736-740`, `src/domain/selection.ts:1-11`).

Constraints:

- **Hard ceiling:** nothing from a chapter after Read through is ever used
  (`../design-principles.md:21-23`). **Soft ceiling:** the story-time point being
  viewed (`:24-26`).
- **Rule (d):** choosing a chapter sets the soft ceiling to that chapter's
  **latest date**, not its header date (`:95-96`, §3.1 `:106-123`).
- **Rule (e):** a fact dated to a year or month counts as known throughout that
  whole period (`:97-99`).
- **Rule (c):** an undated fact is dated by the chapter that reveals it
  (`:94`).
- Story time and reading order are separate, and a date is never a spoiler key
  (`../data-model-definition.md:1424-1430`).
- Book 4 chapter labels use part.chapter notation: standalone "Book 4 · Chapter 2.1",
  short forms where the book is named nearby, and locked timeline entries stay
  "Chapter 4.37" (`../data-model-definition.md:1726-1738`).

## Options

### Option A: date points replace the Date-mode plot (recommended)

The Date-mode axis becomes a list of **date points** in story order, spaced evenly
like the chapter track, with no linear time scale. Each date point is one calendar
value (a year, month or day, as the data records it), derived from the meaningful
dates up to Read through. Opening a date point sets the soft ceiling to it (as
picking the date does today) and opens its **date card**.

- Fits Maciej's words directly: dates are discrete points, not positions on a
  continuous scale.
- Loses the visual sense of elapsed time (a 100-year gap no longer looks ten
  times a 10-year gap). Zoom and pan of the time axis go away.
- Changes an approved design (`../design/phase-2-desktop-ui.md:501-509`,
  `../implementation-plan.md:196`, `:287`), so it needs Maciej's decision.

### Option B: keep the plot, make its dates inspectable

The Date-mode axis stays linear. Each dot (or stack of dots) becomes a date point
that opens the date card, and the existing Date context becomes that card.

- Smallest change; keeps elapsed-time spacing.
- Dates remain points on a continuous scale, which is what Maciej says they are
  not. Dense clusters stay hard to tap (`../technical-design.md:688-692`).

### Option C: date points inside Chapter mode

Chapter mode stays in reading order, but each chapter entry shows its story date,
and chapters that share a date are grouped under it.

- Dates appear on the default timeline.
- Mixes reading order with story time, which the constitution keeps apart
  (`../design-principles.md:39-48`). Non-linear chapters would put dates out of
  order along the track. It also contradicts "unlocked entries do not repeat story
  years" (`../design/phase-2-desktop-ui.md:476`).

## Decision

Accepted by Maciej on 24 December 2026, after reviewing the UI Designer's
mock-ups (Option A). Adopt **Option A**, with these rules, as decided by Maciej:

1. **Timeline:** date points replace the linear Date-mode plot. They are evenly
   spaced, with year markers where the year changes.
2. **Grouping:** a day-precision date joins its month point, labelled by the
   month. The one year-only date is its own point, drawn as a diamond on the
   track and tagged "year only" on phones. When As of is a day inside a month,
   the pill, the map badge and the highlighted point show the month; the stored
   soft ceiling stays that day.
3. **Card contents:** the read chapters at that date, the events at that date,
   and the entities that changed at that date. A change is a state, position or
   description change from an update whose effective date, or chapter date,
   falls on the point. Each entity is linked with a short summary of what
   changed; a description change reads "Description updated" and never shows
   description text. This replaces the proposal's "events only" card, because
   only 26 of 180 points have events.
4. **History:** opening a date card adds a Back/Forward step, as does moving
   with previous/next. Chapter mode is unchanged.
5. **Labels and scrolling:** every point keeps its label. The track snaps its
   scroll so that no label is clipped at an edge. Dates after Read through stay
   hidden, not shown as locked.
6. **Phones:** the As-of picker's **Timeline** (formerly Story dates) rows become these date points.
   Tapping a row sets As of; **Inspect ›** opens the date card.
7. **Book 4 labels:** the existing rules stay.

Follow-up decision (relayed by the Piotr Developer Manager): a date selection
stays eligible in Chapter mode while its point is known up to Read through, so
Back returns to the date card after a chapter link from it, which moves to
Chapter mode. Switching to Chapter mode with the mode toggle closes an open date
card, so plain Chapter mode is unchanged.

Review follow-up: a date link in an info box opens the date card in Date mode and
adds a Back/Forward step. Each history entry records the view it was shown in, so
Back restores the originating card together with its mode, viewed chapter and As of,
even when that card (a chapter card, or a journey not visible at the new As of)
would not be eligible in Date mode. Forward restores the date card in Date mode.
Only steps that start on, end on or jump over a date card restore the stored
view (a browser jump such as history.go(-2) can skip the date card), and so does
any Forward step that leaves the empty-map base entry; other Back/Forward
steps leave reader progress unchanged, as before, so a chapter link that rewinds
the view still prunes cards the rewound view no longer allows.
These recorded views are kept in memory only and are not restored after a reload.

Where the proposal differed: §1 recommended each day as its own point (decision
2 groups days into months); §3 listed events first and other activity as
optional (decision 3 adds changed entities).

### 1. What a date point is

- A date point is a **derived view, not a stored record and not a narrative
  entity**, like a chapter card (`../design/chronicle.md:24`) or a journey
  (ADR-0038). Nothing is added to chapter JSON or the schema.
- Its identity is the **calendar value** of a meaningful date (ordering suffixes
  are hidden anyway, ADR-0026). It keeps the precision the data gives: "2165",
  "August 2165" or "17 August 2165".
- **Precision (open question Q2, decided: days join their month).** The proposal recommended: a day-precision value is its
  own date point, shown inside its month. A year-precision value is its own date
  point and is not merged into a month. Rule (e) still decides what is known at
  each.

### 2. Ceilings and spoiler safety

- **Hard ceiling:** a date point exists only if some fact from a chapter at or
  before Read through carries its date. Its card lists only events and facts from
  chapters up to Read through. A back-dated fact appears at its real date only once
  its chapter is read (ADR-0028).
- **Soft ceiling:** opening a date point sets the soft ceiling to that date, as
  Date mode does today (`../technical-design.md:926-931`). The world, current state
  and map behave exactly as in today's Date mode.
- **Rule (d) is unchanged.** Choosing a chapter still sets the soft ceiling to the
  chapter's latest date. The date point highlighted for a viewed chapter is the one
  holding that latest date. For 3 of 281 chapters the latest date is a different
  calendar value from the header date.
- **Knowledge is not limited by the date.** As the constitution allows, a date card
  may show events revealed in later-read chapters that are dated at that point
  (`../design-principles.md:56-60`).

### 3. The date card

Modelled on the chapter card, with previous and next
(`../design-principles.md:81-82`):

- **Heading:** the formatted date, "August 2165".
- **Chapters at this date:** links to the read chapters whose header date or
  latest date falls on this date point, in reading order. These use the shared
  chapter labels (see §6).
- **Important events** (initially "Events at this date"): the events dated at this point, each opening its event
  card. Undated events appear at their revealing chapter's date (rule (c)), marked
  "dated by chapter" as in the Chronicle (`../design/chronicle.md:89-91`).
- **Other events** (initially "Changed at this date"): other activity at the point (introductions,
  state changes), reusing the Chronicle's entry kinds, so the card does not invent
  a second notion of "what happened".
- **Previous / next date point** in story order, stopping at the first and last
  known date points.
- The card takes part in inspector Back/Forward like a chapter card. Today's Date
  context does not (`../technical-design.md:785`).

### 4. How the timeline lists dates

- Date mode shows date points in story order with even spacing, each labelled with
  its date. The selected date point is highlighted. Opening one selects the date
  and opens the card, as a chapter entry does for a chapter
  (`../design/phase-2-desktop-ui.md:470-472`).
- The events of a date are listed **on its card**, not inline on the track, so the
  dock stays compact. Whether a date entry also shows a count of its events is a
  visual choice for the UI Designer.
- On phones, the As-of picker's **Story dates** tab already lists dates grouped by
  year (`src/components/AsOfPicker.tsx:349-360`). Its rows become the same date
  points, and **Inspect ›** opens the date card.

### 5. Relation to "As of" and to non-linear chapters

- **As of** keeps its meaning: the soft ceiling. In Date mode the pill reads
  "As of" plus the date, as now (`src/narrative/as-of-view.ts:41-51`). Picking a
  date point in As of or on the timeline is the same action.
- **Non-linear chapters** (flashbacks, later reveals of earlier events) land at
  their story date, not their reading position. A flashback chapter is listed
  under the earlier date point. Several chapters at one date are listed together,
  in reading order.
- **Parallel storylines** often share dates. One month in Book 4 is the header date
  of 31 chapters, so "a date point corresponds to a chapter" holds only loosely
  there. The date card lists every chapter at that date rather than assuming one.
- **Synopsis-only chapters** (a chapter with a summary and few or no facts) still
  have a required header date (`../data-model-definition.md:1772-1775`), so they
  still create or join a date point and appear in its chapter list, even when it
  has no events.

### 6. Book 4 part.chapter labels

- Chapter links on a date card are standalone labels, so they read
  "Book 4 · Chapter 2.1". Inside a list headed by the book, the short form is fine.
- A date point itself is labelled only by its date, so it never shows a chapter
  number and cannot leak a part.
- Locked timeline entries are unchanged and stay "Chapter 4.37". Date points exist
  only up to Read through, so no locked or unread chapter is ever listed on a date
  card.

## Consequences

- Date mode stops showing elapsed time visually. Readers see a sequence of dates.
- The Date-mode zoom, pan and tick code and its saved zoom/pan state
  (`../technical-design.md:114-115`) become unused and can be removed.
- The date card replaces the transient Date context. The selection model gains a
  date identity, and browser Back treats it like a chapter card (ADR-0030).
- No data or schema change. Date points are computed from existing dates.
- Tests for the Date-mode axis, Date context and the As-of Story dates tab need
  updating.

## Data-model impact

`../data-model-definition.md` needs no schema change. If accepted, its Date-mode
wording (meaningful dates, `:1589-1592`) and the "Transient Date context"
paragraph in `../technical-design.md:783-795` would describe date points and the
date card.

## Spoiler risks

- A date point that exists only because of an unread chapter would reveal that
  something happens then. Prevented by deriving points only from chapters up to
  Read through.
- Chapter titles on the date card must use the same visibility rule as elsewhere:
  titles only at or before Read through (`../technical-design.md:937-945`).
- Ordering suffixes must stay hidden (ADR-0026).

## Conflicts between documents

1. **Continuous axis.** `../design/phase-2-desktop-ui.md:501-509` and
   `../implementation-plan.md:196`, `:287` require a linear elapsed-time axis.
   Maciej's request says a date is not a point on a continuous scale. Option A
   changes those documents; Option B keeps them.
2. **"Years" versus month granularity.** `../design-principles.md:81-82` says
   "Years as entities" listing "the events of that year". Maciej now says dates
   have month/year granularity. This ADR reads the constitution's "years" as the
   precision the data has, mostly months. Maciej should confirm.
3. **Chapter date.** `../design/phase-2-desktop-ui.md:470-471` says selecting a
   chapter sets `displayDate` to "that chapter's date". Rule (d) uses the
   chapter's latest date. The constitution wins; the code follows rule (d)
   (`src/narrative/model.ts:5255-5263`).

## Open questions for Maciej

1. Should date points **replace** the linear Date-mode plot (Option A), or sit on
   it (Option B)?
2. Are day-precision dates (11 in the corpus) their own date points, or grouped
   into their month? Is the one year-only date its own point?
3. Should the date card list only **events**, or also other activity (introductions,
   state changes) at that date?
4. Should the date card join Back/Forward history like a chapter card?
5. Should Chapter mode stay as it is (recommended), or also show dates (Option C)?

## Alternatives considered

See Options B and C above.

## Follow-up

If accepted: an implementation task; updates to `../technical-design.md`,
`../design/phase-2-desktop-ui.md` §10.3, `../implementation-plan.md` §6 and
`../data-model-definition.md`; visual design of the date track and date card with
the UI Designer.
