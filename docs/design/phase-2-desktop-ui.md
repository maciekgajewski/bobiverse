# Phase 2 desktop narrative workspace

Status: Approved design  
Last updated: 2026-07-28

## 1. Purpose

Phase 2 turns the astronomy atlas into a spoiler-safe view of the narrative world at
a selected reading position and story date. The desktop workspace keeps the
true-scale 3D map at its centre while making recently relevant characters, events,
locations, and other known objects immediately reachable.

This document specifies the desktop composition and interaction contract. It is
binding for BOB-010 through BOB-015. BOB-016 will define the corresponding mobile
composition before the Phase 2 feature set is considered complete.

## 2. Binding context

This design extends, and does not replace:

- `../technical-design.md`, especially the map, responsive, visual-language, and
  spoiler-model sections;
- `../data-model-definition.md`;
- `../adrs/0001-chapter-authored-narrative-state.md`;
- `../adrs/0002-reader-order-visibility-and-story-time-projection.md`;
- `../adrs/0005-chapter-location-and-date-projection-refinements.md`;
- `../adrs/0006-generalized-narrative-zero-state.md`;
- `../adrs/0007-additional-narrative-entity-types.md`;
- `../adrs/0008-important-mentions-and-narrative-activity.md`;
- the original atmosphere and composition references in `reference/`.

The concept images are visual guidance, not literal specifications. All labels,
objects, dimensions, icons, and interaction details in this document use project-owned
contracts.

## 3. Design principles

1. **The map is the centre.** Browser, inspector, and timeline support spatial
   exploration rather than competing with it.
2. **Every surface depicts one shared projection.** Map, browser, inspector, search,
   and timeline use the same knowledge chapter and display date.
3. **Knowledge and story time stay visibly separate.** Reading order controls what
   may be known; story time controls which of those known facts form the represented
   world state.
4. **Recent narrative activity is easy to reach.** Current-chapter or current-date
   objects lead their type groups; prior objects follow by last relevant activity.
5. **Astronomy context is visible without becoming story knowledge.** Nearby
   astronomy-only systems provide spatial context but remain visually and
   semantically distinct from narrative-known systems.
6. **Unknown means unknown.** Unmapped narrative locations remain available in the
   browser and inspector but never receive invented coordinates.
7. **Geometry remains true.** Neither narrative emphasis nor timeline legibility may
   distort canonical interstellar positions or elapsed year distances.
8. **The interface is operable without the canvas.** Selection, state, search
   results, and facts remain ordinary accessible DOM content.

## 4. Shared view state

The workspace has four related but independent values:

| Value                 | Meaning                                                                           | Constraint                                                 |
| --------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `furthestChapterRead` | Explicitly confirmed spoiler ceiling, shown as **Read through**                   | Optional; advancing requires a deliberate confirmation     |
| `viewChapter`         | Chapter that sets the soft ceiling (`../design-principles.md`)                    | Optional and never later than `furthestChapterRead`        |
| `displayDate`         | Meaningful story date used for world-state projection                             | Optional; in Chapter mode it follows the knowledge chapter |
| `selectedObject`      | One projected narrative object, in-scope astronomy system, or inspectable chapter | Must be cleared if a state change makes it ineligible      |

Before progress is set, both chapter values and the display date are absent. The
workspace renders the complete zero state, with Sol as the initial mapped narrative
system.

The existing persisted application state remains versioned and namespaced. Adding
these values or saved browser-group state requires an explicit compatible extension or
migration; it must not create an unversioned second localStorage record.

## 5. Desktop composition

At desktop width (`>= 1200px`), the application uses one viewport-height workspace:

```text
+-----------------------------------------------------------------------+
| Command bar: identity | Read through                                  |
+----------------+----------------------------------+-------------------+
| Object browser |                                  | Object inspector  |
|                |          True-scale map          |                   |
| grouped filter |                                  | selected details  |
| and search     |                                  | and relationships |
+----------------+----------------------------------+-------------------+
| Read through | mode | chapter/date selector and true-scale timeline  |
+-----------------------------------------------------------------------+
```

The left and right rails use fluid bounded widths. The map consumes all remaining
space and keeps a definite height so the React Three Fiber canvas cannot collapse.
The bottom timeline dock spans the browser, map, and inspector columns. Source
attribution is a notice chip in the map's bottom-right corner that always shows the
short backdrop credit `NASA/GSFC SVS · ESA/Gaia/DPAC` and expands to the full
credits; **Reset view** is a 44px icon control in the map's top-right corner
(`../tasks/BOB-20261113-3VCGFP-mobile-map-chrome.md`).

The one-row command bar retains only the identity, a muted **What is this?** link to
the About dialog and the compact **Read through** chip, which opens the chapter
picker as a popover under it; below the breakpoint the link moves to the last row of
the menu and the bar adds the menu button
(`../tasks/BOB-20261114-KA0X30-about-dialog.md`,
`../tasks/BOB-20261114-MXBDTM-compact-chapter-selector.md`). The dock keeps its
own **Read through** select. Displayed
interstellar distances, Galactic coordinate components, and map scale use light-years
without a unit selector. Search belongs at the top of the object browser. The map
contains a compact read-only context badge naming the soft ceiling
(`../design-principles.md` §1, §5 item 8): in Chapter mode the selected chapter, as a
link to its card, and in Date mode the selected date in the app's date format:

```text
As of Chapter 12
As of 2133
```

The world itself is built from everything up to **Read through**; the badge does not
repeat it, because the **Read through** control is always visible.

Before a chapter is selected, the badge says `Pre-book zero state`.

Desktop panel resizing is not part of Phase 2. Fluid CSS and bounded rail widths
provide the required adaptation without adding draggable layout state.

At 200% desktop browser zoom, the CSS viewport may fall below the simultaneous
four-surface breakpoint. BOB-015 owns an interim compact reflow contract so Phase 2
remains operable before the later mobile design:

- the existing BOB-003 map-first compact browser and inspector panels remain
  available;
- a labelled command-bar control opens **Timeline and progress** as a non-animated
  modal panel;
- the panel contains the same **Read through**, mode, chapter/date, and timeline
  controls as the desktop dock;
- Escape, a visible close control, focus containment, and focus return follow the
  existing compact-panel contract;
- all Phase 2 functions remain reachable sequentially, although they are not shown
  simultaneously.

BOB-20261202-XXR0DP later replaced this compact **Timeline and progress** panel with
the map's **As of** pill and touch picker (see `../technical-design.md` §10); the
Read-through confirmation contract is unchanged.

BOB-016 may refine this composition for phone and tablet use. It must not be the first
task to make desktop zoom usable.

## 6. Projected-object eligibility

Which objects the browser, narrative map treatment, and narrative inspector expose is
defined by the hard and soft ceilings in `../design-principles.md`.

An explicitly unmapped location may satisfy both gates. It remains browsable and
inspectable but has no map marker.

The zero-state projection is the eligible object set when no chapter is selected.

## 7. Left object browser

### 7.1 Progressive groups

The browser uses this fixed group order:

1. Characters
2. Events
3. Star Systems
4. Other Locations
5. Species
6. Technologies
7. Organizations
8. Vessels

Characters, Events, and Star Systems are the core groups. Every group, including a
core group, is rendered only when at least one eligible object exists. This keeps the
browser compact without hiding a supported entity type when data becomes available.

Each group heading shows its visible count and, when nonzero, the count active in the
current chapter or meaningful date. Groups are independently collapsible. Their
expanded state is stored with the versioned application preferences.

Each heading carries an original project-owned SVG line icon specific to its object
type. Every object row except a Species row carries the same small SVG ring-and-dot
bullet. A Species row uses the original project-owned icon and accent colour assigned
to that projected species by the validated species-presentation registry; an
unassigned visible species uses the registry's explicit generic style. The group
name, counts, object name, and collapse state remain the semantic labels, and species
identity never depends on colour alone. CSS-drawn proxy shapes are not used for any
of these roles. The authored styles and fallback live in
`data/presentation/species.json`; the artwork remains reusable monochrome masks below
`public/assets/species-icons/`. ADR-0024 owns the presentation-data boundary.

Search temporarily expands all groups containing matches but does not overwrite saved
expanded state. Clearing search restores the reader's prior group arrangement.

### 7.2 Activity and ordering

Beginning with Chapter `1.14`, `mentions` records every source-supported reference to
a previously visible object that is absent from all other typed direct narrative
references in that chapter. Chapters `1.1` through `1.13` retain ADR-0008's accepted
boundary. Mentions do not assert presence, participation, ownership, location, or
state change. ADR-0008, as superseded by ADR-0017, defines their source and projection
contract.

The generator derives narrative activity from:

- introductions and updates;
- character appearances and their effective locations;
- the chapter location;
- events, their effective dates, participants, and locations;
- supplemental `mentions`;
- mapped stellar-system ancestry of an active narrative location.

It does not treat every ordinary entity reference, such as a species link or
homeworld property, as chapter activity.

Ordering adapts to the timeline mode:

- **Chapter mode:** current-chapter objects first, followed by latest story-time
  activity known at the chapter's soft ceiling, with reading order breaking ties
  and an undated record taking its chapter's date (BOB-20261120-73F83F).
- **Date mode:** objects active at `displayDate` first, followed by latest comparable
  story-time activity at or before `displayDate`.

Objects with the same recency sort by their projected display name using a stable,
locale-aware comparison. Group order never changes in response to activity.

Character activity from an appearance is a sighting, not a claim of continuous
presence. The inspector says **Last seen**, including its source chapter and effective
date. It never relabels that projection as a current character location.

### 7.3 Search

One search field filters eligible narrative objects by projected reader-visible name
and aliases. Astronomy systems additionally match their reviewed preferred name and
alternate designations. Matching is case-insensitive and diacritic-tolerant; fuzzy
matching, description full-text search, query persistence, and a command palette are
outside this phase.

While the query is nonempty, a temporary **Nearby astronomy** group follows the
narrative groups. It contains matching astronomy-only systems already inside the
currently rendered context region. It never searches outside that region and never
changes the map scope.

Clearing the query removes the temporary group. An astronomy-only system selected
from it remains selected and inspectable until another state transition makes it
ineligible.

## 8. Central map

### 8.1 Displayed systems

The map displays the union of:

- temporally eligible, mapped narrative-known stellar systems; and
- every validated astronomy system no farther than the configured context radius
  from at least one of those known systems.

The default context radius is `20 ly`. It is a positive value in one explicit,
validated static configuration record shared by astronomy generation, runtime
filtering, tests, and relevant UI wording. It is not duplicated as source constants
and is not an end-user setting in Phase 2.

The offline astronomy pipeline must guarantee every system available under the
accepted multi-catalogue contract in each required neighbourhood. It may not silently
treat the current nearest-20 dataset as complete. If the accepted source union cannot
provide the promised coverage around a mapped story system, generation fails or the
task remains blocked until an accepted source decision resolves the gap.

One interstellar node remains one stellar system. Multiple physical components render
through the existing decorative component cluster and never become independent map
positions.

### 8.2 Narrative marker states

Stellar component sprites retain their catalogue-derived approximate colour family
and base marker radius under ADR-0011 and ADR-0012. One expressive analytic sprite
family varies core, compact halo, and restrained rays deterministically. Astronomy-only
context uses `0.25` emphasis after base alpha is bounded, without losing its colour
or relative variation. Applying emphasis after the bound prevents bright analytic
cores from saturating astronomy context back to narrative-known brightness. Under
ADR-0018, narrative-known components use a `2×` visible plane, proportional `2×` ray
reach, and the retained `1.25` internal core/halo scale for an effective `2.5×`
core/halo size. Picking stays at the base target.
Narrative state remains separate from catalogue facts:

| State                           | Persistent treatment                                             |
| ------------------------------- | ---------------------------------------------------------------- |
| Astronomy-only context          | `0.25` post-clamp emphasis; no caption                           |
| Narrative-known                 | `2×` footprint/rays, `2.5×` core/halo, caption                   |
| Active in selected chapter/date | Brighter double segmented ring with one outward tick             |
| Selected                        | Existing larger corner frame and collision-managed map caption   |
| Hovered                         | Temporary tooltip and emphasis without changing narrative status |

The geometric differences make the states understandable without colour. Rings are
screen-readable UI marks centred on canonical system coordinates; they are not
orbits, do not affect picking or measurement, and do not imply physical extent.
Markers are static. Reduced-motion handling therefore needs no special narrative
animation exception.

The approved visual reference is
[`reference/desktop-narrative-map-markers.png`](reference/desktop-narrative-map-markers.png).
Its labels and values are illustrative and non-canonical; some system names and
identifiers are real astronomy designations, while others are invented. None is
application data or a literal implementation specification.

### 8.3 Captions and collision

The selected system and every system active in the selected chapter/date always
receive captions. A hovered system uses its tooltip as the sole name surface: its
plain map caption is suppressed until hover ends, while the hovered overlap slot
remains reserved so nearby captions keep stable depth treatment. Every other
caption-eligible narrative-known system remains rendered while it is in the camera
frustum. Astronomy-only systems have no persistent caption; hover uses the same sole
tooltip and selection retains the persistent caption below its marker.

Name-only captions use the established `144 × 26` CSS-pixel footprint. Under
ADR-0025, as visually refined by ADR-0027, a caption with a status rail supplies a
deterministic larger footprint for the complete name-and-rail unit. Pairwise overlaps
use those footprints, with transitive overlaps forming one group. Group members sort
by projected camera depth, nearest first, and stable system ID breaks equal-depth
ties. Their opacity progresses from `1` to `0.65` and then a `0.3` floor. Selected and
active captions remain fully opaque regardless of rank. Opacity changes transition
briefly under ordinary motion
preferences and become effectively immediate under reduced motion. Collision
handling may not move a caption or system marker, distort geometry, or remove an
eligible caption.

The planned status rail uses the same species icon and colour as the Species browser
and pairs it with one shape-distinct role icon. Per species, inhabited homeworld
outranks prominent installation, colony, and abandoned homeworld. At most three
species-role pairs render, followed by exact `+N`; possible-colony-target and neutral
prominent-installation icons remain outside that cap. On hover, the ordinary name
moves to the tooltip but the rail stays visible. The caption and rail share depth
fade, selected/active full opacity, and collision ownership. A detailed status list
in the system context panel is not part of this design slice.

### 8.4 Selection and focus

Selecting an object coordinates all surfaces. The map focuses automatically only when
the selected projection provides one unambiguous mapped stellar-system context:

- a mapped star system or descendant location focuses its system;
- an event focuses its mapped event location;
- a character focuses the mapped system of the latest eligible appearance and labels
  it **Last seen**;
- an unmapped or locationless object leaves the camera unchanged;
- technology, organization, species, and vessel selection leaves the camera
  unchanged unless a future accepted relationship supplies an explicit location;
- an astronomy-only search or map selection focuses that system.
- chapter inspection never focuses the map.

Programmatic focus retains the existing true-coordinate, viewing-angle,
distance-aware, cancellation, and reduced-motion rules. Selecting empty map space
clears selection. Changing knowledge chapter or display date clears selection when
the selected object is no longer eligible and announces the change in DOM status
content.

A chapter selection is eligible only in Chapter mode when its reference equals the
current non-null `viewChapter`. Entering Date mode, returning to zero state, lowering
the spoiler ceiling past it, or another ineligible transition clears it through the
shared accessible status. A chapter is inspectable but does not enter the narrative
entity registry.

## 9. Right object inspector

Before selection, the inspector explains that selecting a map marker or browser item
will show its reader-safe details. It must not fabricate narrative placeholder data.

Every inspector begins with:

- projected name;
- object type;
- narrative-known, astronomy-only, active, last-seen, or unmapped status as
  applicable;
- the source chapter/date context for recency when available.

The header (BOB-20261114-AYW3EN) shows the type and name, a location's kind in a
smaller muted line directly under the name, and, beside them, an illustration when
the entity has one: its own registered picture, GUPPI's credited head crop of the
About picture, or a species' accent-coloured presentation icon. A location's map
context (Mapped, Explicitly unmapped, or no mapped context) is the last section of
the panel, after the description and any joined astronomy. The desktop inspector and
the phone detail sheet share this layout.

Type-specific sections render only fields and generated relationships supported by
the current projection:

- **Character:** aliases, species, dates, picture, last eligible appearance,
  description, then current state.
- **Event:** story date or unplaced state, description, location, and named
  participants.
- **Star system/location:** kind (in the header), narrative hierarchy, joined
  astronomy facts for a mapped system, and mapped/unmapped state last.
- **Species:** header icon (or picture), description, and homeworld.
- **Technology:** description (GUPPI also has a header illustration).
- **Organization:** description and current state.
- **Vessel:** description and current state.

On every card the description comes before the current state, after the structural
fields and before any joined astronomy and the map context (BOB-20261130-PTEHZH).

Current state (characters, locations, organizations and vessels) is shown as of the
soft ceiling, with a muted "as of Chapter X" line in Chapter mode or "as of Y" (the
selected date) in Date mode; when nothing is known at the soft ceiling it reads "No
known state" with the same line (design principles §2.5, rule (b)). The card of an
entity read but not existing yet at the soft ceiling still opens, with its
description and "No known state" (rule (g)): it stays open when the view moves
before the entity's earliest date, and links to it from other cards open it. It is
not listed in the browser or drawn on the map (BOB-20261120-73F83F).

- **Astronomy-only system:** catalogue name, alternate designations, components,
  position/distance facts, provenance, and an explicit **Not story-known at this
  view** notice.
- **Chapter:** book and local chapter identity, title, optional registered
  illustration, synopsis, required default location, deduplicated leads, eligible
  introduced events, introduced vessels and technologies, and a condensed
  first-appearance-ordered character list. Empty optional groups are omitted.

Chapter detail is an immutable runtime view derived from the prepared chapter index
and the exact already-generated Chapter-mode world. A future-dated or temporally
incomparable introduced event is absent because it is not eligible in that world.
Components never scan authored chapter JSON or reconstruct spoiler filtering.

Entity names and relationships in the inspector are selection controls when their
targets are eligible. The inspector must not infer relationships absent from the
projection. In particular, a mention does not create a relationship.

The inspector owns a small framed arrow pair above nonempty detail, with accessible
**Back** and **Forward** names and visibly distinct disabled states. Following an
inspector relationship, or a chapter link inside a card (recency, first mention,
lineage birth chapter, travel stop), appends to that transient path and truncates its
forward branch (BOB-20261130-PTEHZH). A map, browser, or timeline selection begins a
new path. Progress transitions
remove ineligible entries; the controls never mutate reader progress, browser
history, or URLs. The same controls and disabled states appear in the wide and compact
inspectors. In the compact inspector they are 44px tap targets in the panel's header
row, left of the close icon (BOB-20261114-DA3Y3B). Since BOB-20261114-H960PW that row
is the header of the phone detail sheet, and an object trail built from projected
parent links (for example `Solar System › Sol › Earth`) sits between the history and
the close icon. Its ancestors are selection controls that append to the same path.

## 10. Bottom progress and timeline dock

### 10.1 Read through

**Read through** is visually separated from ordinary navigation. It sets
`furthestChapterRead`, the hard spoiler ceiling. Advancing it requires an explicit
confirmation before any later chapter data becomes available. Selecting or scrubbing
a timeline never advances it.

Every confirmed **Read through** choice also sets `viewChapter` to that chapter, sets
`displayDate` to its story date, and enters Chapter mode, so picking a read-through
chapter always shows that chapter's universe in one deliberate transition. This
applies to the first choice, to later increases and to lowering the ceiling
(`../tasks/BOB-20261114-CTS3FN-read-through-drives-view.md`, which replaces the
earlier rule that later increases left the view chapter and display mode unchanged).

Lowering the ceiling is allowed. The knowledge chapter moves to the new ceiling and
the projection is recomputed without retaining later facts. **As of** and
the chapter track can still look back at an earlier chapter without lowering the
ceiling.

### 10.2 Chapter mode

Chapter mode is the default timeline:

- chapters appear in numeric book/chapter reading order and are grouped by book;
- chapters after **Read through** are visibly locked and cannot be inspected;
- selecting an unlocked chapter sets **As of** and sets `displayDate` to
  that chapter's date; selecting its timeline entry also replaces the current
  inspection selection with that chapter without focusing the map;
- an unlocked label is the local chapter number alone for the same numeric-only
  title, preserves a title already prefixed with that number and `-`, `–`, `—`, or
  `:`, and otherwise displays `<number> — <title>`;
- unlocked entries do not repeat story years or chronology direction;
- locked entries expose only spoiler-safe book/chapter identity, not title, story
  year, chronology direction, activity, location, characters, events, or other
  chapter-derived metadata;
- the status line states both chapter and represented year.

The chapter selector and the timeline are two controls over the same knowledge value.
Only the timeline entry additionally opens chapter inspection. Selection and keyboard
focus remain synchronized. Chapter entries use compact, consistent spacing, with the
central line terminating at the center of the first and last dots rather than at the
edges of their entry boxes.

The horizontal timeline and every other application-owned scrollable surface inherit
the visual system's shared decorative scrollbar treatment. Individual components do
not define their own scrollbar appearance; native browser-owned controls retain their
platform rendering.

### 10.3 Date mode

Date mode changes only `displayDate`.

The chronological timeline contains meaningful dates derivable from the permitted
reader-visible claims: eligible chapter state dates, introductions, updates, dated
events, and generated activity. It does not offer arbitrary year entry.

**Superseded by [ADR-0044](../adrs/0044-date-points-as-inspectable-entities.md)
(accepted 24 December 2026).** Date mode no longer uses a linear elapsed-time
axis. It shows **date points** in story order, spaced evenly like the Chapter-mode
track, each labelled with its date. A date point is a calendar month, with
day-precision dates grouped into their month, or the year for the year-only date,
which is drawn as a diamond. A gold year marker appears where the year changes,
and a muted "N events" appears under points that have events. Every point keeps
its label, and the track snaps its scroll so no label is clipped at an edge.
Points exist only up to Read through; there are no locked or future date points.
Opening a point sets As of to it and opens its **date card**. When As of is a day
inside a month, the highlighted point and the status line show the month.

The superseded requirement read: horizontal position is a linear function of
Gregorian elapsed time, presented as a plot-style line with regular calendar
ticks, with uniform zoom and pan, and meaningful dates may not be redistributed
evenly. Wheel zoom preserves the calendar coordinate beneath the pointer, including at
either data endpoint by allowing blank axis space beyond it; keyboard zoom remains
centered in the viewport.

Since ADR-0044 each date point is one button, reachable with Tab and the arrow
keys. Ordering suffixes stay hidden. Reader-facing dates use the shared English
year, month-year, or day-month-year formatter; in Date mode the status line names
the date point, so a day shows its month.

The persistent status line uses wording such as:

```text
As of 2133
```

Returning to Chapter mode restores the previously selected chapter's normal
chapter-date view.

## 11. Activity meaning by mode

The same generated activity facts drive group counts, ordering, active map rings, and
inspector recency:

| Surface state         | Chapter mode                                           | Date mode                                         |
| --------------------- | ------------------------------------------------------ | ------------------------------------------------- |
| Active object         | Participates in selected chapter activity              | Has eligible activity at selected meaningful date |
| Last activity         | Latest story-time activity at the chapter soft ceiling | Latest comparable activity at/before display date |
| Active system         | Mapped ancestry of selected-chapter activity           | Mapped ancestry of activity at selected date      |
| Current list priority | Active objects, then story-time recency                | Active objects, then story-time recency           |

A supplemental mention contributes direct `mention` activity for its target at the
enclosing chapter's date. It does not place a character, event, or object at the
chapter location. A mentioned mapped location also retains derived
`mapped_system_ancestry` activity.

## 12. Accessibility and resilient states

- Browser groups use semantic headings and lists; collapse controls expose
  `aria-expanded` and visible focus.
- Search results announce counts without moving focus on every keystroke.
- The map status badge and selection changes have equivalent DOM text.
- All map-selectable narrative systems are also reachable through the browser.
- Astronomy-only systems in context are reachable through query results without
  precise 3D picking.
- Timeline controls provide keyboard selection, zoom, pan, mode, lock, and current
  value semantics without requiring drag gestures.
- Selected, known, active, locked, and unmapped states use text or geometry in
  addition to colour.
- Reduced motion preserves immediate camera focus and uses no decorative timeline or
  marker animation.
- Loading, invalid projection, missing astronomy coverage, empty search, WebGL
  unavailable, and no-selection states provide actionable DOM content.
- The desktop workspace must reflow at 200% zoom without hiding browser, inspector,
  progress, or attribution access. BOB-016 owns the final mobile composition.

## 13. Out of scope

- Arbitrary date entry or a continuously simulated world.
- User-adjustable astronomy context radius.
- Fuzzy or full-description search, bookmarks, saved searches, or a command palette.
- Inferred organization membership, vessel ownership, technology use, or continuous
  character location.
- Separate vessel-instance/design identity layers, travel paths, chronicles, or
  genealogy.
- Draggable/resizable desktop panels.
- A second 3D engine, distorted map distances, or equally spaced chronological
  events.
- Phase 2 mobile composition; BOB-016 owns that design and implementation.

## 14. Delivery sequence

The implementation is divided into:

1. BOB-010 and ADR-0017: supplemental mentions and generated narrative activity;
2. BOB-011: reader progress and temporal navigation;
3. BOB-012: progressive browser and inspectors;
4. BOB-013: Phase 1B guaranteed astronomy neighbourhood catalogue required by Phase
   2;
5. BOB-014: narrative-aware map integration;
6. BOB-015: desktop integration and acceptance;
7. BOB-016: mobile design and responsive adaptation.

No task is authorized merely because it is listed here. Each task retains its own
status, dependencies, acceptance criteria, validation, and explicit-authorization
gate.
