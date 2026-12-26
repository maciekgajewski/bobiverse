# Bobiverse visual companion: technical design

Status: Approved baseline  
Last updated: 2026-07-28

## 1. Purpose

The product is a browser-based visual companion for readers of the Bobiverse books.
Its primary purpose is to help a reader understand the relative orientation and
distance of nearby stellar systems and, in later phases, connect that geography to
characters, travel, events, and reading progress without revealing future facts.

The initial delivery is an astronomy-only vertical slice containing the 20 nearest
stellar systems. It establishes the map interaction and data pipeline before
book-derived content is introduced. Later expansion uses guaranteed configurable
neighbourhoods around mapped narrative stellar systems rather than an arbitrary fixed
system count.

## 2. Goals

- Display nearby stellar systems in an interactive, rotatable, zoomable 3D map.
- Preserve true relative orientation and linear interstellar distance.
- Make distance understandable through orientation aids, a persistent light-year
  scale, and consistent light-year formatting without distorting canonical geometry.
- Run as a static site with no application server or database.
- Produce astronomy data through a reproducible, offline import pipeline.
- Support later chapter timelines, character histories, travel paths, system
  chronicles, and Bob genealogy.
- Enforce a reader-position spoiler boundary consistently across all later tools.
- Provide first-class exploration, lookup, timeline navigation, and detail reading
  on phones and tablets through the same responsive React application as desktop.

## 3. Non-goals for the initial delivery

- User accounts, shared progress, server-side persistence, or collaboration.
- Book chapters, story events, characters, genealogy, or travel paths.
- Live astronomy API calls from the browser.
- Runtime LLM features.
- A detailed orbital simulator or physically sized stellar bodies.
- Pixel-identical 3D rendering across different GPUs and browsers.
- Public Internet deployment.

## 4. System context

```text
Astronomy catalogues                 Manually reviewed book data (later)
        |                                         |
        v                                         v
Python + Astropy importer                 JSON Schema validation
        |                                         |
        +----------> validated static JSON <------+
                              |
                              v
                 Vite static production build
                              |
                              v
           React UI + React Three Fiber map
                              |
                              v
               browser localStorage only
```

Build-time tooling may access pinned external datasets when an operator deliberately
runs an import. The built application must be self-contained and make no runtime
astronomy request.

## 5. Technology choices

### 5.1 Frontend

- TypeScript for application and domain code.
- React for panels, timeline, search, selection state, and later tools.
- Three.js through React Three Fiber for WebGL rendering.
- Vite for development and static production builds.
- Custom CSS with centralized design tokens and purpose-built components.
- npm with a committed lockfile and an explicitly documented Node.js version.

React Three Fiber keeps the 3D scene inside the same declarative state model as the
surrounding UI. A second UI framework or 3D engine would create unnecessary ownership
and synchronization boundaries.

### 5.2 Data tooling

- Python for catalogue ingestion and reproducible data generation.
- Astropy for coordinate frames, transformations, and units.
- JSON Schema Draft 2020-12 for astronomy and book-data validation.
- Generated static JSON for browser consumption.

The Python environment and source catalogue versions must be pinned when the importer
is implemented. Generated records must include provenance sufficient to reproduce or
audit each value.

### 5.3 Verification

- Unit tests for coordinate transforms, unit conversions, visibility rules, and other
  domain logic.
- Component tests for selection and coordinated UI state.
- Playwright for critical browser interactions and responsive behavior.
- Manual visual review in real remote-workstation browsers.

The exact test runner and component-testing library will be selected in the Phase 1
task implementation without weakening these required test layers.

## 6. Static deployment architecture

The application compiles to HTML, JavaScript, CSS, assets, and JSON. It requires no
backend. Local and eventual public deployment serve the same build output.

Reader progress and preferences are stored in the namespaced, versioned localStorage
record `bobiverse.app-state.v2`. Initialization removes only the exact legacy v1 key
and starts from ordinary v2 defaults without migrating any v1 field. Cookies are not used because there is no
server consumer and cookies would be sent unnecessarily with HTTP requests.

The current compatible extension stores optional `furthestChapterRead`, `viewChapter`,
and `displayDate`, plus mode, timeline zoom, and timeline pan. Malformed or stale values
safely reset to the pre-book zero state; a null `viewChapter` may intentionally select
the zero-state knowledge projection while retaining `furthestChapterRead`, and every
non-null view chapter is clamped to that confirmed ceiling before projection.

Opening the application directly with a `file:` URL is unsupported. Development and
local production use must serve the files over HTTP so modules, asset loading,
routing, and localStorage have consistent origins.

An eventual public release can use any static host with HTTPS. It must not embed model
credentials or other secrets. A backend is reconsidered only if a concrete future
requirement needs protected credentials, accounts, synchronized progress, or mutable
shared data.

## 7. Headless development environment

The development host has no local graphical desktop. Vite must use:

```text
bind address: 0.0.0.0
port:         5173
port policy:  strict; fail if occupied
network:      trusted LAN only
```

The corresponding npm development script will invoke behavior equivalent to:

```bash
vite --host 0.0.0.0 --port 5173 --strictPort
```

The port must be reachable only from the trusted LAN. Public routing or Internet
exposure is prohibited. If developers access the server by hostname, Vite must list
the exact permitted hostname; `allowedHosts: true` is prohibited because it weakens
DNS-rebinding protection.

Automated Playwright runs execute headlessly on the server and retain failure
screenshots, traces, and videos. Manual visual testing opens
`http://<development-host>:5173` on the remote workstation. Domain behavior must be
testable independently of WebGL output because canvas pixels may vary by browser,
GPU, driver, and software renderer.

## 8. Astronomy data

### 8.1 Sources

ADR-0011, ADR-0012, and ADR-0022 assign complementary authority to GCNS, Gaia
DR3, CNS5, WDS, the Kirkpatrick et al. 2024 full-sky 20-pc census, and the
VizieR `IV/27A` classical-name cross-index:

- CNS5 controls recognizable local inclusion inside 25 pc and supplies the initial
  local component-to-system grouping.
- GCNS supplies source selection from 25 to 100 pc and the preferred Bayesian
  distance and heliocentric Galactic Cartesian coordinates for matched sources.
- Gaia DR3 left-joins optional astrophysical and observational enrichment by the
  shared EDR3/DR3 `source_id`.
- WDS supplements multiple-system membership, subject to deterministic
  reconciliation or explicit project review.
- The 20-pc census supplies identity, names, classification, temperature, and
  presentation enrichment for accepted matches inside its published Sun-centred
  boundary. It never controls inclusion, geometry, distance, or system membership.
- `IV/27A` supplies Bayer and Flamsteed presentation names only through an exact,
  unique HIP match to an accepted CNS5 component. It never controls identity,
  inclusion, geometry, distance, membership, or coverage.

Inside 25 pc the inclusion set is the union of CNS5 and GCNS, so a bright or multiple
CNS5 object is not lost merely because Gaia has no suitable source. Between 25 and
100 pc GCNS is the available census authority. A required context sphere that crosses
the 100 pc GCNS boundary fails validation rather than being presented as complete.
An acquired GCNS row whose Gaia identifier is already an exact source alias within a
CNS5 reference-object group enriches that accepted component; it does not create a
second singleton component.
The binding acquisition contract is the one in
`docs/data/astronomy-pipeline.md`: GAVO TAP tables `gcns.main` and
`cns5update.main`, the explicitly projected Gaia DR3 tables, and the pinned precise
WDS catalogue plus its format file, the exact VizieR `J/ApJS/271/55` Table 4,
notes, references, and ReadMe projections, and the exact VizieR `IV/27A/catalog`
projection. The complete WDS input is committed in
deterministic compressed form so offline validation can repeat candidate selection;
builds do not choose alternate services or tables.

References:

- [GCNS publication](https://doi.org/10.1051/0004-6361/202039498)
- [Gaia DR3 documentation](https://gea.esac.esa.int/archive/documentation/GDR3/)
- [CNS5 publication](https://doi.org/10.1051/0004-6361/202244250)
- [Washington Double Star Catalog](https://www.astro.gsu.edu/wds/)
- [Kirkpatrick et al. 2024 20-pc census](https://doi.org/10.3847/1538-4365/ad24e2)
- [VizieR IV/27A HD-DM-GC-HR-HIP-Bayer-Flamsteed Cross Index](https://vizier.cds.unistra.fr/viz-bin/VizieR-3?-source=IV%2F27A%2Fcatalog)
- [Astropy coordinates](https://docs.astropy.org/en/stable/coordinates/)

Catalogue sources are not automatically stellar systems. Stable application system
and component IDs are catalogue-independent. CNS5 grouping fields provide the first
local model, WDS supplies specialist multiplicity evidence, and the project-owned
review layer resolves ambiguous or conflicting membership. Positional proximity
alone never creates a physical-system identity. A committed append-only identity
registry preserves IDs across source refreshes. Every retained source graph becomes
an application component; absent accepted grouping evidence it becomes a singleton
system rather than disappearing. Registry IDs are opaque and monotonic, tombstoned
IDs are not reused, and merge or split churn requires review. Automatically retained
singletons derive a source-backed fallback display-name candidate and propose their
sole mapped component as the system position. The review layer accepts the complete
normalized candidate snapshot by checksum and records explicit overrides for
conflicts, landmarks, and ambiguous multiple systems; refresh cannot accept its own
candidate checksum implicitly.

The checked-in runtime implements ADR-0011, ADR-0012, and ADR-0022 through pinned
GCNS, CNS5, Gaia DR3, WDS, 20-pc-census, and `IV/27A` inputs, a reviewed
stable-identity layer, and independently validated static generation. BOB-013
records the neighbourhood implementation; BOB-026 records the census enrichment.

### 8.2 Provenance

Every generated system record must identify:

- Every contributing source catalogue and release or snapshot.
- Source-specific object identifiers and accepted cross-match reason, including the
  content-derived census key for every accepted 20-pc match.
- Imported astrometric values and units.
- Adopted distance and uncertainty when available.
- Transformation version and generation timestamp.
- Position and presentation precedence.
- Reviewed component-to-system grouping and conflict resolution.

Generated data is committed so builds remain deterministic and the browser remains
offline. Refreshing a source is an explicit reviewed change, not an automatic build
side effect.

### 8.3 Coordinate frame

Canonical positions use a Sun-centered Galactic Cartesian frame in parsecs:

- `Xg`: toward Galactic longitude 0 degrees and latitude 0 degrees, approximately
  toward the Galactic center.
- `Yg`: toward Galactic longitude 90 degrees and latitude 0 degrees.
- `Zg`: toward Galactic north.

Source ICRS right ascension, declination, distance, reference epoch, and identifiers
remain alongside derived coordinates for auditability. Astropy performs the frame
conversion; application code must not duplicate astronomy transformation formulae.

Three.js uses a Y-up scene. The explicit right-handed render mapping is:

```text
scene.x =  Xg
scene.y =  Zg
scene.z = -Yg
```

This mapping places Galactic north upward without changing handedness. It must be
tested with known axis fixtures. Domain calculations operate on `Xg/Yg/Zg`, not the
scene mapping.

### 8.4 Units and scale

Parsecs are canonical storage and calculation units. The UI displays interstellar
distances and Galactic coordinate components in light-years only; it offers no
display-unit selector. Parsec-to-light-year conversion occurs only at presentation
boundaries.

System positions use a single linear scene scale. Camera projection can affect visual
perspective, but no logarithmic or piecewise distance compression is permitted.
Marker glyphs may have a minimum screen-readable size and use a non-linear visual
scale. Ordinary stellar components use base presentation radius `0.09` and intensity
`1.0`; accepted brown dwarfs use base radius `0.05` and intensity `0.25`. ADR-0018
allows narrative-known components to render a `2×` visible plane from that base
radius while astronomy-only components remain at `1×`. These values are not physical
radius or luminosity and never affect positions or measurements. Visible glyph
radius and pointer hit radius are independent. Picking is a screen-space test
against each pickable component's projected centre: the nearest centre wins, with
camera depth as the tie-break. The hit radius is 22 CSS pixels for a coarse
pointer (`(pointer: coarse)`), 10 CSS pixels for a fine pointer, and never
smaller than the projected `0.09` map-unit pick quad. Narrative `2×` visible
scaling does not enlarge that pick radius. A map caption is only a fallback when
no star centre is within the radius of the pointer, so a nearby unmarked star
beats a caption that happens to cover it. A pick is committed on pointerup only
when the pointer moved less than 10 CSS pixels, so an orbit drag does not select
a star.

Drawn travel lines (a selected character's route, an open journey's context and
the Bob travels layer) are pickable too (ADR-0038), in tiers: story-known stars,
then travel lines, then background stars, then the caption fallback. When any
story-known (captioned or selected) system's centre is within its radius, the
nearest-centre star pick above wins unchanged, so a nearer background star still
beats a farther narrative one. Otherwise a line within 6 CSS pixels (fine
pointer) or 14 (coarse) of its projected polyline wins, unless the pointer is on
a caption; ties go to the selected route, then the newer arrival. Polylines are
projected once per camera and canvas state and cached. With no line in range,
picking is exactly the star pick. Hover over a line shows a tooltip on fine
pointers only. Picking a line opens its Journey card and never moves the
camera.

Markers are camera-facing shader sprites from one expressive analytic family. Each
uses a sharp luminous core, compact colour-family halo, and deterministic, restrained
primary and optional secondary diffraction rays. Stable component identity introduces
bounded variation in core/halo proportions, falloff, ray length, and tip softness;
that variation is decorative presentation and not a physical stellar property.
Astronomy-only nonzero fragments remain inside the component `marker_radius`
footprint; ADR-0018 narrative-known fragments remain inside the corresponding `2×`
visible plane. Neither path adds a texture lookup, extra visible mesh, or
post-processing pass.
An accepted 20-pc brown-dwarf classification first selects its dedicated
`infrared-cool` or `infrared-warm` false-colour treatment. Other presentation follows
accepted Gaia DR3 temperature or classification, then Gaia `bp_rp`, then an accepted
CNS5/WDS spectral value, then the neutral family. A reviewed multi-component system remains one
canonical map node, but renders its components as a small deterministic, decorative
cluster around that node. Its radial decorative offset is bounded to
0.036–0.0576 map units and its vertical offset to 0.0216 map units. Those offsets are
not component positions or orbital data, and must never be used for labels, camera
focus, or measurement.

The colour mapping is a visual orientation aid, not a precision stellar model. The
runtime retains the selected source fact and derivation. The neutral fallback is
explicit and never removes a selected source or component.

Star-sprite brightness smoothly attenuates from 100% at 6 map units to 35% at
45 map units as a presentation aid. Per-component intensity multiplies final shader
alpha exactly once and does not also scale RGB under additive blending. Astronomy-only
context applies one further `0.25` emphasis multiplier after base optical variation
and base-alpha clamping, so analytic-core saturation cannot bypass the hierarchy;
narrative-known systems use `1.0`. Narrative-known core and halo radii then use one
`1.25` internal scale inside a `2×` visible plane, for effective `2.5×` core/halo
size and proportional `2×` ray reach; astronomy-only visible planes, core/halo radii,
and ray lengths use `1.0`. This does not change colour family or collapse relative
component differences. Neither treatment affects marker position, labels, picking,
canonical coordinates, or measurement.

Selection frames, travel routes, the grid, the starfield, axis labels and the
star-marker glyphs themselves do not participate in mesh raycasting. System and
component selection, and desktop hover, use the screen-space centre test above.
When a system is opened in zoomed cluster mode, only that system's components
are pickable, still by nearest projected centre.

The earlier never-drawn click-target quad was removed once picking moved to
screen space (BOB-20261115-YM65RA). Marker materials stay single-pass. The
`renderStats()` map bridge and an e2e guard require an idle map to show no
material-version growth, a stable program count and no two-pass materials.

The starfield texture and the axis-label font load inside their own
`<Suspense fallback={null}>` boundaries within `<Canvas>`. A pending scene asset
therefore never reaches the app root, where React Three Fiber would rethrow it
and hold every app update until it loaded; the rest of the scene renders at once
and the starfield and labels appear when ready (BOB-20261120-Y9W13K).

Every rendered catalogue component retains every applicable GCNS/Gaia, CNS5, WDS,
and accepted 20-pc-census identifier plus the fact and provenance used for
presentation. Sol is an explicit generated origin using the same marker pipeline.

### 8.5 Stellar-system model

One interstellar map node represents one stellar system. A system contains zero or
more component stars and, for selected detailed systems, zero or more planets. Basic
Phase 1 fields include:

- Stable system ID.
- Preferred display name and alternate designations.
- Canonical and render coordinates.
- Distance from Sol.
- Basic display properties supported by source data.
- Source-backed presentation facts and the derived approximate colour family for
  each rendered component.
- Component references.
- Provenance.

Most systems intentionally have only basic data. Rich descriptions and planets are
added selectively when story relevance or product needs justify them.

Marker presentation is deliberately approximate. It follows the documented
multi-source precedence and uses the neutral family when no accepted presentation
fact is available. Accepted census T/Y brown dwarfs use the two false-infrared
families and the smaller/dimmer fixed values above; other components retain the
ordinary values. The runtime retains the source value and derivation method and does
not promote an approximation into a more precise claim. No browser request resolves
or refreshes visual properties.

Phase 2 replaces a fixed nearest-system presentation with contextual neighbourhoods.
The offline pipeline must guarantee every source-available stellar system within one
configured Euclidean radius of every mapped narrative stellar-system anchor in the
canonical corpus. The default radius is 20 light-years. One explicit validated static
configuration record owns that value for generation, validation, runtime filtering,
tests, and relevant UI wording; it is not an end-user preference. Overlapping
neighbourhoods deduplicate by stable system identity. A source boundary must not be
silently presented as complete, and the browser still makes no runtime catalogue
request.

At runtime the map derives this rendered union directly from the validated static
catalogue, the current reader-safe narrative projection, and the shared configuration;
there is no separate narrative/astronomy join artifact. Every mapped eligible
narrative system receives a persistent, overlap-aware caption but no persistent ring,
arc, tick, reticle, or bracket. Generated `mapped_system_ancestry` activity makes a
system active at the selected chapter or date, drawing the distinct static double
segmented ring and outward tick. These decorations are centred on the canonical node
but are non-raycastable and do not alter component sprites, coordinates, measurements, focus
targets, or camera framing. Screen-space overlap groups use camera depth to keep the
nearest caption fully opaque and fade deeper captions through `0.65` to a `0.3`
opacity floor; captions are never collision-suppressed. Selected and active captions
remain fully opaque. Hover reserves its overlap and depth slot but uses the tooltip as
the sole name surface, so the hovered system's map caption is suppressed until hover
ends. Astronomy-only systems have no persistent caption.

ADR-0025 extends the reader-safe map projection with per-system status aggregates
derived from projected location descendants and `species.homeworld_id`. Optional
non-transit location fields record `colony_of`, `possible_colony_target`, and
`prominent`; they remain narrative facts and never enter astronomy data. One species
contributes only its highest-priority system role: inhabited homeworld, prominent
installation, ordinary colony, then abandoned homeworld. Species-role pairs sort by
that priority and canonical species ID, cap at three with exact `+N` overflow, and do
not cap standalone target or neutral-installation indicators. ADR-0027 refines only
the reviewed production marker shapes; it does not change these semantics. The icon
rail belongs to the existing DOM caption and opacity unit. Hover suppresses only the
caption name, not the rail, and collision resolution uses the complete deterministic
caption footprint. Detailed derived status rows in the system context panel are
deferred.

The same projection owns the effective system display name. Once a mapped root
star-system location is reader-visible, its narrative name overrides the astronomy
preferred name in every map, browser, inspector, measurement, breadcrumb, and
guided-system surface. Before reveal, only the astronomy name is available. The
underlying astronomy preferred name, alternates, and component identifiers remain
searchable and inspectable. Different visible narrative names mapped to one astronomy
system fail projection instead of being resolved by iteration order. Stable IDs,
not display strings, continue to own selection, focus, grouping, and geometry.

The only DOM access path for astronomy-only systems is the temporary **Nearby
astronomy** search group. It appears for a nonempty query, searches preferred names
and alternate designations inside the current rendered union only, and does not change
that union. Its inspector exposes catalogue facts and provenance with **Not
story-known at this view**. Shared selection resolves an automatic map focus only for
a mapped system/location, an event with one mapped location, a character's uniquely
derived last-seen location, or an astronomy-only result; unsupported, unmapped, and
locationless selections leave the camera unchanged. A chapter/date change atomically
clears an astronomy-only selection that has left the rendered union.

A new non-Sol anchor is bootstrapped from an exact GCNS or CNS5 source identity before
its acquisition sphere is planned. Under ADR-0016, the pipeline derives that
bootstrap without separate review only when the mapped narrative name exactly matches
the accepted effective system name or alias after ADR-0016 normalization (Unicode
case-folding, whitespace collapse, and the Gliese/GJ designation-prefix rule), and
the accepted candidate has one unambiguous adopted source-backed position. Mapped name-to-anchor pairs are discovered by replaying effective location
state from zero state through chapter introductions and updates, so independent name
or astronomy-ID updates receive the same check. All fuzzy, partial, multiple,
unsupported, or otherwise ambiguous matches stop for explicit review. A coordinate
from the previous generated runtime is comparison evidence only. A reviewed landmark
roster makes recognizable local
completeness testable. The complete initial roster and its multiple-system membership
expectations are binding in `docs/data/astronomy-pipeline.md`; they include Sirius,
Procyon, and Alpha Centauri with Alpha Centauri A, Alpha Centauri B, and Proxima
Centauri. The roster validates stable IDs and membership; it is not an astrometry
source.

Under ADR-0023, a fresh independent agent may accept a changed complete astronomy
candidate checksum when its entire diff consists only of exact anchor acquisition,
non-semantic refresh metadata, requested-coverage rows, unaccepted derived review
candidates, and deterministic ADR-0011 source-precedence geometry. It must reject and
escalate any stable-ID, identity, name, alias, membership, adopted-component,
authority, accepted-WDS, ambiguity, unrelated substantive source, invented-coordinate,
or judgmental change. The reviewer remains read-only; acceptance metadata identifies
the agent and Captain-delegated authority transparently. Exact chapter promotion
still requires the Captain's approval.

## 9. Map interaction design

### 9.1 Interstellar interaction

The map must provide:

- Rotate, zoom, pan, smooth focus, and reset controls.
- Sol as a visible origin reference.
- A visible Galactic plane and labeled orientation references.
- A persistent light-year scale indication.
- Selection of a system and a basic detail panel; no system is selected initially.
- Fixed light-year presentation for displayed interstellar distances and coordinates.
- Clear empty, loading, unsupported-WebGL, and error states.

Camera controls must not modify domain coordinates. A reset returns to a documented,
repeatable orientation so readers can regain spatial context. Selection and other
programmatic focus changes interpolate both camera position and controls target;
reduced-motion preference makes these nonessential transitions immediate. A selection
focus retains the reader's current viewing angle and zoom by translating the camera
and target together until the selected system's canonical coordinate is centered; it
does not automatically reframe around decorative component markers. Focus duration is
distance-aware, uses ease-in-out interpolation, and is bounded from 300 to 850 ms.
Any manual orbit, pan, or zoom input immediately cancels a focus transition. A new
selection immediately retargets an in-flight transition from its current interpolated
position to the newly selected system.

OrbitControls uses damping factor `0.09`. Reset drains any pending damping before
restoring the exact framing camera and zero target, so repeated resets reproduce the
same pose while leaving gesture mapping, distance limits, framing, and focus semantics
unchanged.

Clicking empty map space clears the current inspection selection. Selection uses a
non-obscuring corner frame; the persistent overlap-aware caption below the selected
marker is its sole persistent map-name surface. The frame must not recolor or cover
the component-marker sprites. Sol has the
only persistent, slightly offset marker label in Phase 1 and uses a normal selection
frame only when explicitly selected. Hovering a marker reveals a screen-size-stable
tooltip with its name and, when there is a selected system, the Euclidean canonical
separation from that system.

The Galactic plane is a uniformly faint one-unit orientation grid several times
larger than the displayed star field so it reads as effectively infinite. Ordinary
lines use `0.17` maximum strength and the two zero axes use a restrained `0.26`.
Smooth planar-distance and absolute grazing-angle fades prevent a dense horizon while
preserving identical visibility above and below the plane. The grid remains
double-sided and non-pickable, has no major/minor hierarchy, and never changes
canonical scale. Its labels sit well beyond the star field in smaller,
lower-prominence type; the standalone `+Yg` marker is omitted.

### 9.2 Guided schematic system view

Phase 3 adds a guided local view for a mapped, reader-visible stellar-system location
whose projected hierarchy contains multiple recognized star children or at least one
recognized renderable orbital child.

BOB-20260731-MCVXSZ delivers the first, star-only precursor: it preserves the
ordinary camera direction, reuses each catalogue component's existing glyph and
`componentOffset(...)`, freezes local controls, and permits selection of a distinct
astronomy-component inspection identity. That identity is presentation and catalogue
inspection only; it neither associates a narrative star with a catalogue component
nor attaches orbital bodies. The local schematic coordinate space, narrative-child
guided focus, and all orbital rendering described below remain later Phase 3 work.
Ordinary interstellar selection remains unchanged; an explicit **Enter system**
inspector action begins a pseudo-continuous transition. The existing aligned Galactic
backdrop remains visible, other interstellar systems become dim non-interactive
context, and the selected system unfolds into a separate schematic coordinate space.
Exit restores the exact interstellar camera and selection state that existed at
entry. Since 2026-11-14 the flow is disabled behind `ENABLE_ENTER_SYSTEM` in
`src/features.ts` (BOB-20261114-DA3Y3B): the **Enter system** action is hidden on every
layout and system mode cannot start. Its code and tests remain and return when the
flag is set to `true`.

The projected location hierarchy is the sole system-composition authority. Separate
`star` entities exist only in multi-star systems, and in the Sol exception, as
direct `member_of_system` children. Each star owns only its existing `orbits`
descendants. In a single-star system there is no separate star entity, so those
`orbits` descendants hang directly off the `star_system`; the renderer neither
invents shared bodies nor maintains a parallel planet list. Every `orbits`
sibling sequence of bodies that carry `orbital_order` is inner-to-outer. Nested
zero-state array order supplies implicit safe-integer keys `1024`, `2048`, and so on.
Later introductions and updates may carry a positive safe-integer non-metric
`orbital_order`, except a `locale` ([ADR-0041](adrs/0041-orbiting-locales.md)): an
orbiting locale must not carry the field and does not take part in that sequence.
Omission on introduction or reparenting of a non-locale orbital child appends after
the effective maximum in `1024` increments. The maximum of an empty set is `0`, so
its first omitted child receives `1024`; stable location ID orders simultaneous
omissions at successive increments. Ordinary update omission retains the key.
Explicit and implicit sibling keys must be unique. A nullable update clears the key
only while the same effective write leaves `orbits`; null is invalid while the
effective relation remains `orbits` and the location is not a locale. Projection
derives `child_ids` by ascending key for keyed orbital siblings; the renderer
assigns decorative radii in that order without sorting or implying measured distance,
inclination, phase, period, or size.

The schema, semantic validation, effective-key projection, source diagnostics, and
ordered `child_ids` are implemented as the shared narrative foundation. Phase 3's
guided renderer consumes that projection and does not reimplement ordering.

Local geometry recognizes the entered `star_system`, any direct
`member_of_system` star children, direct `orbits` children of the system, and
`orbits` descendants whose kind is `planet`,
`dwarf_planet`, `moon`, `asteroid_belt`, `kuiper_belt`, or `oort_cloud`. Locales,
megastructures, transit locations, and other relations remain DOM-inspectable but
receive no local geometry, preview, breadcrumb level, or entry eligibility. Their
visual focus and active treatment resolve to the nearest recognized ancestor without
changing the actual inspection selection.

Navigation uses predefined system, star, planet or region, and moon compositions.
One selection activates a directly interactive child and moves to its guided view.
Direct children are full-detail and interactive, grandchildren are reduced
non-interactive composition previews, and deeper descendants are hidden. Immediate
parent and sibling context remains dimly visible where screen space permits. A
top-panel breadcrumb moves to ancestors; a separate **Return to map** control exits.
Entering local view creates one browser-history state, while internal focus changes
do not add history entries. Browser Back exits to the preserved interstellar view.

Local view has no user camera pan, rotation, wheel zoom, pinch zoom, or double-click
zoom. Browser magnification remains unmodified. Direct children retain DOM selection
paths and practical independent pointer targets. Persistent collision-managed labels
prioritize active, selected or focused, and hovered children before ordinary direct
children. Active descendants remain discoverable through their reduced preview and
ancestor path.

Planets, dwarf planets, and moons use categorically sized textured WebGL spheres.
Their fixed schematic orbital phase does not animate, while full-detail spheres may
rotate slowly around a decorative axis unless reduced motion is requested. Asteroid
and Kuiper belts use distinct particle annuli, and an Oort cloud uses a faint outer
particle shell. These region particles are never individual locations or pick
targets.

Body surfaces come from validated local project-owned assets. A deterministic generic
library provides multiple compatible variants per body class and kind. A projected
body may optionally reference one registered body-surface texture to select a
specific generic preset or dedicated custom surface; illustration assets and
equirectangular body-surface assets have distinct validated roles. Surface selection,
lighting, categorical size, axial rotation, and all local geometry are presentation
only and do not become astronomy authority.

Timeline and progress changes recompute the shared projection but do not
automatically move a reader's local focus. They update every active marker. One
available target exposes **Focus active location**; several expose a stable
presentation-only **Active locations** list without inferring chronology from tied
activity. The set reuses eligible location entities in the shared Chapter-mode or
Date-mode narrative-activity index; it does not derive character presence or another
activity authority. Non-rendered activity marks the nearest recognized ancestor, with
a count when several targets collapse to it. If the focused path becomes ineligible,
the view retreats to the nearest eligible ancestor or exits and announces the change.

Desktop and compact layouts share the same hierarchy and focus state. Small viewports
reduce sibling context, previews, and lower-priority labels before sacrificing the
focused subtree. The view remains operable at 200% browser zoom, through DOM
selection paths, and with WebGL unavailable for nonvisual inspection. The complete
binding interaction and visual contract is `docs/design/guided-system-view.md`.

## 10. Responsive and accessible behavior

Desktop provides the richest layout and may present the browser, map, details, and
timeline simultaneously. Mobile is a first-class interface for exploration, lookup,
timeline navigation, and reading details, but must not attempt to present all of
those surfaces at once. Layout composition changes by viewport: it selects an
appropriate focused arrangement of the same domain state and UI components rather
than creating a separate mobile application or a parallel feature stack. The
application shell uses a map-first phone composition: one slim command bar holds the
identity, the compact **Read through** chip and a menu button; the menu drawer opens
**Search**, **Inspect selection**, a secondary **Reset view**, **What's new** and
**What is this?** (confirming **Read through** already shows that chapter;
`tasks/BOB-20261114-CTS3FN-read-through-drives-view.md`); an **As of** pill on the
map, left of **Search**, opens a touch picker on the Read-through picker shell for
looking back at a read chapter or story date, whose footer **Change** is the only
route to the Read-through picker and its confirmation
(`tasks/BOB-20261202-XXR0DP-mobile-as-of-selector.md`); and a selected item's inspector opens as a non-animated,
non-modal bottom sheet over the live map, with peek, half and full snaps, a 44px
grabber alternative to dragging, and an object trail of real parent links in its
header; landscape phones get a right-hand drawer instead
(`tasks/BOB-20261114-H960PW-mobile-snap-sheet.md`). The map above the sheet stays
pannable and tappable, while Tab stays inside the sheet. Map tools such as **Reset view** and **Map layers** are icon controls stacked in the map's top-right corner
(their tooltips open to the left so they never cover the next control). On
compact layouts the map itself carries no source attribution; the astronomy data
credits (the short backdrop credit `NASA/GSFC SVS · ESA/Gaia/DPAC`, the catalogue
line, the source acknowledgements and the prescribed linked backdrop credit) are
listed at the end of the menu drawer, after **What is this?**
(`tasks/BOB-20261224-HFGMBN-mobile-sources-menu.md`; the chip previously used on
compact maps is described in `tasks/BOB-20261113-3VCGFP-mobile-map-chrome.md`). A
**What is this?** control (a muted link after the desktop title, the last command row of the
phone menu) opens the About dialog: a centred modal on desktop, a bottom sheet on
phones and a side-by-side dialog on short landscape screens. It closes on Close,
Escape and a backdrop click, contains focus while open, makes the page behind it
inert and returns focus to the desktop link or the menu button
(`tasks/BOB-20261114-KA0X30-about-dialog.md`). The top-bar **Read through** chip
shows the confirmed ceiling compactly (`1 · Ch 43`, or `Pre-book`) with a verbose
accessible name and opens the chapter picker: a bottom sheet on phones, a right
drawer on short landscape screens and a popover under the chip on desktop. Its
**Pre-book zero state** row and 44px chapter cells form one radio group, book tabs
are a tablist, and any different choice still opens the shared **Confirm read
progress** dialog (`tasks/BOB-20261114-MXBDTM-compact-chapter-selector.md`).

Phase 1 is desktop-first and targets current Chrome, Firefox, Safari, and Edge.
Automated browser projects cover the Chromium, Firefox, and WebKit engines; manual
acceptance covers the corresponding real browsers on available remote workstations.
Any real-browser coverage unavailable in the development environment must be recorded
as an explicit acceptance gap rather than silently treated as tested. Mouse and
trackpad interaction on a larger display provide the primary experience.

Phones and tablets must still provide a usable responsive layout. At minimum, system
selection and details must not depend exclusively on precise 3D picking (a
journey card, ADR-0038, also opens from a Travel history row or a star-system
Chronicle arrival or departure entry). Controls need
accessible labels, visible keyboard focus, sufficient contrast, 44-by-44 CSS-pixel
phone targets, and non-color-only state cues. Compact panels and modal dialogs
(Menu, Search, the detail sheet, About, What's new, the As-of and Read-through
pickers, and Map layers) take initial focus on the dialog container itself, or
on the active row or first switch in a picker or popover, never on Close. The
container is programmatically focusable and paints no focus ring; Tab reaches
the first control. Focus moves in the layout phase of the commit that opens or
closes the layer, not on a timer, so a touch tap does not paint a
`:focus-visible` ring on Close or on the opener after dismiss, while keyboard
use still does. Dense Date-mode plot event points are
the narrow exception: their compact visible dots remain individually pointer- and
keyboard-operable because expanding their hit targets would obscure neighbouring,
time-identical points.
Reduced-motion preferences must disable
nonessential camera animation. UI and display typography are bundled open-licensed
Noto Sans resources with Latin Extended, Greek, and Cyrillic coverage; no runtime font
service or browser fallback is the localization strategy for those scripts.

The application must expose selected system facts through ordinary DOM content so
screen readers and automated tests are not forced to interpret the canvas.

Every application-owned scrollable surface uses the shared decorative scrollbar
treatment. The styling is a global visual-system rule so newly scrollable panels,
lists, and timelines inherit it without component-specific selectors; browser-owned
UI such as native select popups remains platform-rendered.

Phase 2's approved desktop workspace is specified in
`design/phase-2-desktop-ui.md`. At `>= 1200px`, it presents the progressive grouped
object browser, true-scale map, selected-object inspector, and chapter/date timeline
dock together. Search lives at the top of the browser. The map remains the largest
surface, and the attribution notice remains visible as a map-corner chip that
shows the short backdrop credit and expands to the full credits. The shared
application state and components are later recomposed for mobile by BOB-016;
desktop implementation must not create a parallel domain or spoiler model.

Below the simultaneous-layout breakpoint, including when 200% desktop zoom reduces
the CSS viewport, the BOB-003 map-first browser and inspector panels remain in use.
The compact layout has no `TimelineDock`: the map's **As of** pill opens
`AsOfPicker`, a modal dialog (bottom sheet in portrait, right-hand drawer when the
viewport is at most 500px tall) over the same shared projection state. It lists one
tab per unlocked book plus **Timeline**, renders rows only up to **Read
through**, offers **Latest read** and **Pre-book zero state** jumps and an
**Inspect ›** action, and never raises **Read through** itself; its footer
**Change** opens the existing Read-through picker and confirmation. It provides a
44px **Close**, Escape, backdrop and browser-Back dismissal, focus containment and
focus return to the pill, and closes safely when the viewport crosses to desktop
(`tasks/BOB-20261202-XXR0DP-mobile-as-of-selector.md`). This replaces the
BOB-015 interim **Timeline and progress** panel.

`ObjectBrowser` receives the centralized `NarrativeWorld` projection and its generated
activity array. It groups only projected entities, searches only projected names and
aliases, and applies mode-specific activity ordering without reading authored chapter
JSON. Group expansion preferences are a compatible field in the existing
`bobiverse.app-state.v2` record. Search expansion is transient and never rewrites
those preferences.

Selection is one tagged identity: a narrative entity ID, an astronomy catalogue
system ID, or an inspectable chapter reference. Chapters do not enter the narrative
entity registry. A chapter selection is eligible only in Chapter mode when it equals
the current non-null `viewChapter`; Date mode, zero state, a lower ceiling, or another
ineligible transition clears it through the shared accessible status. Chapter
selection never supplies a map-focus target. `ObjectInspector` resolves narrative
selections only against the current projected entity registry and renders sparse
type-specific fields and eligible relationship links. Description, state and
chapter-synopsis prose renders inline entity links (ADR-0029) through one
`NarrativeText` component: a target in the current projected registry is an inline
button that selects it like a relationship link, and any other target is plain text
with no hint, labelled with the name precomputed for the write's chapter when the
link has no explicit label. A projection change makes an
absent narrative selection ineligible immediately, clears it, and announces the
change. Inspector relationship traversal is recorded in a transient, unpersisted
selection stack shared by the wide and compact inspector. Relationship links append
after the current entry and discard any forward branch; Back and Forward restore only
eligible entries without changing reader progress. A chapter link inside a card
(recency, first mention, lineage birth chapter, travel stop) moves the view chapter
and appends its chapter card the same way. Map, browser, and timeline selections,
the chapter stepper and the map badge's chapter link start a new stack, while
projection changes remove ineligible history entries. Browser session history is a projection of that stack
([ADR-0030](adrs/0030-in-app-back-via-browser-history.md)): one same-URL entry per
card up to the current index above a base entry, plus at most one About or What's
new entry on top. Soft Back and Forward call `history.back()` / `history.forward()`,
so device Back equals soft Back; X, Escape and an empty map tap fully dismiss the
card. A confirmed read-through change or Forget progress clears the stack and its
browser entries under a new generation, so neither Back nor Forward can restore
them. URLs, hashes and deep links are unchanged, and `history.state` never carries
reader progress. Type-specific group SVGs,
the shared ordinary row-bullet SVG, and species-row icons are presentation-only and
carry no selection or domain semantics. Species rows are the sole row-bullet
exception: after the centralized reader-safe world projection, they join to the
separately validated species-presentation registry for one original monochrome SVG
and accent colour. The registry owns all accepted styles, explicit assignments from
existing canonical species IDs, and one generic default; it does not add fields to
narrative species records or predeclare future narrative IDs. The inspector header
(BOB-20261114-AYW3EN) shows the type, the name, a location's kind in a smaller line
directly under it, and an optional illustration resolved only for an entity present
in the projected world: its own `picture_id` illustration, else a code-side decorative
presentation illustration (currently only GUPPI, see Section 11), else a species'
presentation icon. A location's map-context status is the panel's last section.
The legacy astronomy directory is removed; catalogue selection
is map-driven until BOB-014 supplies the final query-only contextual astronomy DOM
path. Neither the browser nor inspector owns map markers, astronomy context coverage,
narrative schema facts, or a second spoiler filter.

**Date points and the date card (ADR-0044)** replace the transient Date context.
Date mode shows date points derived from the meaningful dates up to Read through
(`src/narrative/date-points.ts`): a point is a month ("YYYY-MM", with day dates
grouped into it) or a year ("YYYY"). The selection model gains a date identity
`{ kind: "date", id }` keyed by the point. Opening a point sets the soft ceiling
to the point's latest meaningful date, unless As of is already a date inside the
point, and selects the point. The date card lists the read chapters whose header
or latest date falls on the point, the events known up to Read through whose
projected date falls on it (undated events use their revealing chapter's date,
rule (c)), and the entities changed there by a state, position or description
update. It has previous and next date points.

A date selection joins inspector history and browser Back/Forward like a chapter
card (ADR-0030). It stays eligible while its point is known up to Read through,
in either mode, so Back returns to it after a chapter link from the card. The
mode toggle to Chapter mode closes an open date card. A date link in an info box switches to Date mode and appends the date card; each history entry records the view it was shown in, and Back and Forward restore the card together with that view, so Back from a date link returns to a chapter card in Chapter mode. In Date mode the status
line, the compact As-of pill and the picker header name the date point, so a day
As of shows its month. On compact layouts the As-of picker's Timeline rows are
date points; a row sets As of and **Inspect ›** opens the date card. Dates shown
inside info boxes (entity, event, chapter, and journey cards) link to their date
card when at or before Read through; date cards group links under **Chapters at
this date**, **Important events**, and **Other events**.

**Elapsed-time playback (ADR-0045, accepted, not yet built).** A playback mode
animates the known story on the map in chronological order. Date points stay the
chronological chain; a parallel ordered chain of **animation points** drives
playback. A point is a departure, arrival, battle, destruction, the finale star
destruction, or a lane opening (a corridor's first known leg). One chain, derived at runtime from the Read-through corpus
with no As of cut and memoized per Read through, covers only that Read through. It is built at idle on desktop and only on first demand (Play or a date-card Play action) on coarse-pointer or phone devices:
nothing past it is animated, counted or hinted at, and a departure is kept only
if its arrival is known. Missing departure times come from explicit timing, a
per-generation cruise-speed constant, bracketing dates, or a fallback, in that
order. Ships glide from departure to arrival across the chain.

Desktop gets a transport bar (Play/Pause/Replay, step, 1× 2× 4×) and a range
tool on the date track whose IN/OUT handles snap to date points, mapped onto the
chain. Phones get a Play/Pause pill at 1×; the top status chip is also a
Pause/Play toggle that stays visible above the date-card sheet. Date cards offer
**Play from here** and **Play to here**, which start playback at once. During
playback the soft ceiling and As of follow the date point linked to the current
animation point, and the info card (desktop inspector, phone peek sheet) shows
that date card. At the end As of stays at OUT. Playback adds no history entries;
Back stops playback first. With `prefers-reduced-motion`, playback is one still
frame per animation point.

## 11. Visual language

The visual direction is an original strategic-space interface: dark layered space,
restrained luminous accents, readable overlays, depth, and clear selection states.
“Stellaris-like” describes mood and information density only. Third-party game assets,
layouts, character likenesses, fonts, audio, and copied visual treatments are outside
the design.

GUPPI's inspector-header illustration is covered by the About dialog's Admiral Ackbar
exception below: it is a head crop of that picture
(`public/assets/guppi-ackbar-head.webp`) with the same credit as its alternative text
and in `public/assets/CREDITS.md`. Because technology records cannot carry
`picture_id`, it is registered in code by entity ID
(`src/narrative/header-illustration.ts`) and joined only after reader-safe
projection, so it is shown only while GUPPI is reader-visible
(`tasks/BOB-20261114-AYW3EN-info-panel-header.md`).

Assistant characters are deferred. Any public implementation must use original
visual designs rather than an Admiral Ackbar or John Cleese likeness. The About
dialog's small, credited Admiral Ackbar illustration is a separate, Captain-approved
exception (fair use, 2026-11-13): it is a decorative reference, not an assistant
character. The visible caption is "GUPPI, or Admiral Ackbar", with "Admiral Ackbar"
linking to the source illustration; the full credit lives in the image's alternative
text and in `public/assets/CREDITS.md`
(`tasks/BOB-20261114-KA0X30-about-dialog.md`). "GUPPI" opens GUPPI's info card
(`technology:guppi-interface`) only while GUPPI is selectable in the projected world
at the reader's knowledge chapter; in the pre-book zero state and before GUPPI is
introduced it is plain text with no way to open the card
(`tasks/BOB-20261114-ANZFK6-guppi-about-caption.md`).

## 12. Narrative data and spoiler model

Narrative features begin only after the astronomy vertical slice is accepted.
Canonical authoring uses JSON validated by JSON Schema Draft 2020-12, without
source-level schema-version fields or a compatibility contract. One generalized
zero-state source is the atomic, reader-visible entity registry before any book chapter
is selected: it contains the nested Solar-System location tree and any pre-book
characters, species, technologies, organizations, vessels, or events. Chapter
records then introduce book-specific entities and record ordered visible patches,
appearances, events, and optional supplemental references in `mentions`. Beginning
with Chapter `1.14`, every source-supported reference to a previously visible direct
narrative object is included when the object is absent from every other typed chapter
reference, except a reference only in passing or in a bare list (ADR-0017).
A mention creates no relationship or state change. The stable entity registry
and every selected-chapter state are deterministic generated projections, never
manually edited snapshots. ADR-0001 establishes chapter-authored patches; ADR-0003
supersedes its sole-source boundary with the zero state; ADR-0004 establishes the
unversioned narrative schema contract; ADR-0005 refines the chapter, location, and
date-projection contracts; ADR-0006 generalizes the zero-state record; and ADR-0007
expands the direct narrative entity union. ADR-0008 defines mentions and the generated
narrative-activity index; ADR-0017 replaces its discretionary importance gate with
supplemental-mention completeness and, beginning with Chapter `1.14`, broadens
structural nonredundancy to every typed direct narrative reference. Chapters `1.1`
through `1.13` retain ADR-0008's accepted boundary. ADR-0009 first defined chapter ordering for
competing state-property writes whose effective dates are both year-only and equal;
ADR-0013 promotes that ordering to every dated chapter-authored narrative fact.
ADR-0014 replaces the former classification-only vessel type with one `vessel`
entity that can represent a named spacecraft, its reusable design, or the family
named after its first vessel. Vessel state is projected through the same ordered
chapter-patch rules as other mutable entity state.
ADR-0015 keeps disclosure gaps in extraction evidence and reconciliation rather than
reader-facing descriptions.

Every authored `current_state` is one or two concise sentences describing the
condition as of its effective date, not identity, history, a chapter synopsis, or an accumulated
adventure log. Every authored description is an entity-centered encyclopedia entry.
Character records may carry an optional `description` on the introduction and on
updates: a stable identity blurb of who they are (about 300 characters as a
guideline, not a hard limit). Inline `[[kind:slug]]` links are allowed in both
fields. How descriptions and states are projected is defined in
`design-principles.md`.
Capabilities use general language such as “It can” or “It is used to”; named-character
relationships remain only when defining or when a source-supported assessment needs
attribution. Descriptions omit statements whose purpose is to announce unrevealed,
unknown, unexplained, unavailable, unspecified, or otherwise missing knowledge. A
short positive description remains valid; authors must not invent completeness.

Spoiler safety has two independent dimensions:

1. Reading order determines which claims the reader is permitted to know.
2. Story time determines the in-universe moment represented by the selected chapter.

`furthestChapterRead` is a guarded reader-progress ceiling. Advancing it requires an
explicit confirmation. `viewChapter` selects a chapter at or before that ceiling.
Both are absent before the reader selects a chapter, when the zero state is
rendered. The hard and soft ceilings, and how each view selects state, are defined
in `design-principles.md`.

`generateNarrativeWorld` (`src/narrative/model.ts`) implements them. It takes
`{ readThrough, softCeiling, chapter? }`: only chapters at or before `readThrough` are
used; the properties in `softCeilingProperties` (`state`, `current_state`, `colony_of`,
`possible_colony_target`) take the latest-dated write known at `softCeiling`
(`isKnownAtCeiling`, later-read winning ties) and are absent when none is known;
a character's `status_event` is the latest event of the longest prefix of
accumulated status events known at the soft ceiling (ADR-0033), not a
replacing soft-ceiling property; every other property, including `name`,
`description`, `visual_description`, `picture_id`, structural location fields
and every event field, takes the latest-read write. An entity is in `entities` only from its earliest known
date (`entityEarliestDates`, which dates introductions, updates, appearances,
supplemental mentions and an introduction's `first_mentioned` chapter (ADR-0032); an
event from its current date, an undated one from its revealing chapter), the ancestors of a shown location are shown too, and entities read
but not existing yet are available from `narrativeEntitiesBeforeExistence`; their cards
still open (`narrativeItemBeforeExistence`, rule (g)), and cards label current state
with `narrativeSoftCeilingLabel` ("Chapter X" or the selected date) or show "No known
state" (BOB-20261120-73F83F). Chapter view
passes the chapter's latest date (`chapterSoftCeiling`) as `softCeiling`. Travel
histories and last-known locations use the same two ceilings. The app always passes
`furthestChapterRead` as `readThrough`, and the selected chapter or Date-view date only
as the soft ceiling (`tasks/BOB-20261120-C3EY9W-read-through-knowledge.md`).

Dated chapter-authored facts compare a Gregorian calendar range, optional hidden
ordering suffix, and source chapter. Non-overlapping ranges use calendar order;
identical calendar portions use suffix then canonical chapter; overlapping
unequal-precision chapter facts use canonical chapter. This fact-to-fact rule applies
to state writes, appearances, dated events, generated activity, sightings, and travel
history. Display-date eligibility is chapter-free.

Every confirmed **Read through** choice also sets `viewChapter` to that same chapter,
in Chapter mode at its story date, so picking a read-through chapter always shows
that chapter's universe in one deliberate action. This applies to the first choice,
to later increases and to lowering the ceiling, and from Date mode or the zero-state
knowledge view alike (`tasks/BOB-20261114-CTS3FN-read-through-drives-view.md`, a
Captain decision of 2026-11-14 that replaces the earlier rule that later increases
left `viewChapter` unchanged). Lowering the ceiling still lowers it, and no later
fact is retained. **As of** and the chapter track can afterwards move
`viewChapter` back to an earlier chapter or the zero state without changing
`furthestChapterRead`. Returning **Read through** to the pre-book zero state clears
both.

Date mode uses a meaningful requested story date as the soft ceiling. The UI exposes
only dates derived from every chapter up to Read through
(`meaningfulNarrativeDateOptions` for `furthestChapterRead`); it does not provide arbitrary
date entry or expose ordering suffixes. Date mode shows those dates as evenly spaced date points (ADR-0044):
day-precision dates join their month point, and a year-only date is its own point.
A point does not narrow imprecise facts.

All later views—map, search, characters, systems, paths, chronicles, and genealogy—use
one shared visibility policy. A UI component may not implement an independent spoiler
filter.

Chapter references themselves are never hidden, but a chapter's source title is
chapter content (BOB-20261116-35B47D). The required chapter `title` keeps its
extraction form (`3`, or `4 - Source title`); the shared `chapterDisplayTitle` helper
derives the display title by stripping the leading `<number> - ` prefix, and a bare
number means untitled. `visibleChapterTitle` returns that title only for a chapter at or
before Read through; every later chapter, in every control, label, tooltip, and
accessible name, keeps the number-only form. Titles render on one line with an
ellipsis where space is short, with the full title in a tooltip and in the chapter card
heading.

The generator also emits read-only narrative activity derived from introductions,
updates, appearances, chapter and event locations, event participation, supplemental
mentions, and mapped stellar-system ancestry. Each record preserves its target, source
chapter, nullable comparable effective date, and one or more controlled reasons.
Reasons coalesce only for the same target, chapter, and effective date. Activity
supports narrative-moment recency. A world's `activity` keeps the records through Read
through whose date is known at the soft ceiling (`isKnownAtCeiling`; an undated record
takes its source chapter's date) and whose target the world shows. The browser's and
map's Date-view filters compare against the world's soft ceiling
(`narrativeWorldSoftCeiling`) with the same rule. Chapter-view recency orders activity
by story date (`narrativeActivityStoryDate`: an undated record takes its source
chapter's date) with reading order breaking ties (BOB-20261120-73F83F).
Equal-suffix and overlapping unequal-precision activity facts use canonical chapter
order. The generated array uses a
deterministic topological order that preserves every definite moment relation;
stable placement among undated, tied, or incomparable records carries no story
chronology. Activity is not a source of entity state, relationships, continuous
presence, or coordinates, and UI code must not reconstruct it independently.
From Chapter `1.14` onward, supplemental mentions target only an already visible
direct narrative entity or location absent from every other typed direct narrative
reference in that chapter, and every qualifying source-supported reference is
required. A reference only in passing, or in a bare list, does not qualify
(ADR-0017). Chapters `1.1` through `1.13` retain ADR-0008's accepted boundary.
They do not assert presence, participation, ownership, membership, location, or use.
`mention` is their only direct activity reason; a mentioned mapped location also
derives `mapped_system_ancestry`.

The same projection emits a character's `last_known_location` only when
reader-visible appearances at or before the displayed date have one uniquely latest
narrative moment under ADR-0026's calendar, suffix, and chapter fallback. The
generated value records the sighting location, source chapter,
and effective date and never asserts current presence.

A character may also carry one optional `parent_id` pointing to a direct parent
character. The same field supports replicant lineage and biological genealogy; for a
replicant it identifies the source character state or backup, not necessarily the
operator who initiated creation. Zero-state parent references resolve across the
whole atomic snapshot regardless of entity-array order. Chapter-authored parent
references obey existing visibility and introduction ordering, and later character
updates may set, replace, or clear the relationship under the ordinary reader/story
projection rules. The canonical model stores only the forward references. A second
biological parent may be recorded as `other_parent_id`
([ADR-0042](adrs/0042-second-biological-parent.md)) when the source names two;
anything beyond two is still not modelled. `parent_id` is the parent the source
names first. `other_parent_id` requires `parent_id`, must differ from it and from
the character, resolves like `parent_id`, and is never allowed on a character that
carries `replicant_of`. The model still does not enforce acyclicity, restrict
character types, represent creators, or author reverse child lists.

Chapter-authored characters may additionally carry optional `birth_chapter`. It
references the current or an earlier canonical chapter only when the already-reviewed
structured facts explicitly place the character's birth or cloning there. An initial
replicant activation qualifies only when it is explicitly the newly created identity's
first activation; later activation, restart, transfer, or recovery does not. The field
is invalid in zero state, is independently optional from `birth_date`, and follows
ordinary set, replace, clear, reader-order, and story-time projection semantics.

A record that sets `parent_id` may also carry optional `parent_source`
([ADR-0039](adrs/0039-parent-source-provenance.md)): `chapter` or
`genealogy_supplement`. It is write provenance for extraction review and tooling,
not a projected property; no view reads it.

A character may carry optional `replicant_of`
([ADR-0035](adrs/0035-replicant-of-field.md)), the original it is a replicant of.
It is identity gated by Read through only, never by the soft ceiling. Validation
enforces a resolving, non-self target that is itself an original, and that a copy of
a replicant carries its parent's value. The shared inspector's type label reads
"Character · a Bob" for `character:robert-johansson` and "Character · Replicant"
for any other target (`replicantLineLabel`).

For a selected character with a projected parent, the shared wide and compact
inspector derives a linear direct-parent-first ancestor list from the current
`NarrativeWorld`. It stops at missing or repeated IDs and never reads raw chapter
source or applies a second visibility filter. When the character has
`other_parent_id`, the Lineage section also shows one "Other parent" row for that
character and does not walk that parent's ancestors
([ADR-0042](adrs/0042-second-biological-parent.md)); there is no UI Designer spec. Each name traverses the existing
inspector selection history. An available birth-chapter link uses the centralized
chapter transition: it switches to Chapter mode, moves `viewChapter` within the
existing spoiler ceiling, opens that chapter inspector, and never changes
`furthestChapterRead`. Birth dates remain informational.

For a selected character, the same prepared corpus derives a travel-history stop for
every reader-visible explicit appearance with an explicit or chapter-default
location. Stops remain separate and display newest first; introductions, activity,
mentions, and `last_known_location` are never travel evidence. Historical map
endpoints resolve the location ancestry effective at each stop's own narrative moment
under the current reader-knowledge boundary. Unmapped or indeterminate ancestry stays
in the DOM list and breaks route continuity. Only definitely strictly ordered adjacent
stops in different stellar systems create true-coordinate interstellar legs; repeated
unordered endpoint pairs collapse to their visually latest arrival. Route presentation
uses a non-pickable layered cyan-blue aura, glow, and sharp core that fades with age.
Sparse emissive pulses travel from departure to arrival; reduced-motion mode replaces
movement with static direction chevrons. ADR-0037 adds optional non-direct paths: an
appearance `route` resolves, at the stop's own moment, to an arc (quadratic Bézier
bowing by a qualitative token relative to a mapped reference), a via path
(centripetal Catmull-Rom through mapped systems) or, for an arrival that ends a
transit journey, a course change (authored on a later update, or on the transit's
introduction for a departure-chapter turn, ADR-0040) drawn from the journey's origin
through a turn on the abandoned heading. A final stop at a transit location adds one dashed
in-transit leg with an arrowhead toward the destination known at the soft ceiling.
Unresolvable references straighten the leg; all curve points are presentation only
(`src/domain/travel-path.ts`), and the Travel history row describes the path in
words. The **Map layers** control (PDM-33, `L`, a focus-trapped popover dialog) has one
overlay, **Bob exploration**, off by default and persisted as
`mapLayers.bobTravels` in `bobiverse.app-state.v2`; toggling it never moves the
camera. It draws the exploration tree (`src/narrative/map-layers.ts`): for each
star system, only the leg that carried the first Bob (`character:robert-johansson`
or a character whose `replicant_of` is him) there, within both ceilings, plus any
appearance tagged `notable_journey: true`. Co-arrivals on the same path merge into
one corridor. A Bob departure still in transit is a corridor while no Bob has
arrived in its destination under both ceilings; a completed arrival there
supersedes it. Corridors share the ADR-0037 path geometry and, since ADR-0038,
render with the travel-route beam itself (the same widths, colours, pulse on one
shared clock, reduced-motion chevrons, and dashed arrowhead for in-transit
legs), fading by first-arrival order, beneath any selected character's route. A
corridor that a drawn route leg covers is skipped and the rest are muted to 45%.
Every drawn leg is a selectable, derived **journey** (`{ kind: "travel", id }`,
`id` = `<character_id>@<source_chapter>#<appearance_index>` of its arrival stop,
`src/narrative/journeys.ts`): it resolves only inside both ceilings, is pruned
with an announcement when a ceiling moves past it, has no URL, persistence,
search entry or camera target, and opens a Journey card (travellers, route,
distance, chapters and other journeys on the corridor, all as links). While the
card is open its leg is drawn at full strength with the traveller's other legs
as context. Every eligible character history and its
historical endpoints are derived once per reader projection, so character selection
uses an indexed lookup rather than rebuilding a world for every appearance. Routes
disappear outside ordinary interstellar mode. Character inspectors use persisted shared **Overview**,
conditional **Lineage**, and conditional **Travel history** disclosures; only
Overview defaults open.

Every entity card also has a collapsed **Chronicle** disclosure
(`../design/chronicle.md`, ADR-0036), after Current state and, on a character card,
before Lineage and Travel history. `src/narrative/chronicle.ts` derives it from the
prepared chapters up to Read through in one indexed pass per corpus and Read through
(`chronicleEntries`), orders each entity's entries by story date with the
narrative-activity tie-breaks, and splits them at the soft ceiling (`chronicleView`):
later entries stay visible, dimmed, below a divider. Technology shows only its
inception and `milestone` updates; star systems show arrivals, departures and the
events at their bodies, never routine visits; planets, moons and locales list their
visitors per chapter.

The normal development, test, and build paths first generate the ignored
`generated/narrative/chapter-manifest.json` from authored chapter paths. The manifest
contains only ordered chapter references and paths. The static runtime resolves bundled
source modules through it and rejects a missing, stale, out-of-order, or
path-inconsistent manifest with an actionable diagnostic. Selected world projections
remain deterministic in memory and are never committed as per-chapter snapshots.

The browser and CLI share one explicit narrative preparation boundary:
`raw authored sources -> prepared corpus -> reader-safe projection`. Preparation
evaluates every raw source once against the shared structural validators, completes
the cross-record semantic pass, clones the accepted data away from its mutable input,
deeply freezes it, and builds private chapter-order, chapter-lookup, meaningful-date,
and immutable chapter-detail source indexes. Projection APIs accept only this
prepared corpus. Prepared indexes are implementation state and never appear in a
public `NarrativeWorld`. The projected-location constraint pass (survey properties
on an effective kind, transit system-status fields, colony_of combined with
possible_colony_target, and the four-moon cap) is part of that semantic pass in
development, tests, and `npm run narrative:validate`. Production browser builds
skip that one pass at startup because `npm run build` already ran
`narrative:validate` over the same corpus.

They also skip Ajv's runtime `Function(...)` compilation, including the
generated-world schema check. Ajv needs `unsafe-eval`, which the public
Content-Security-Policy `script-src 'self'` does not grant. `npm run build`
already ran `narrative:validate` over the same authored corpus; development,
Vitest, and the CLI still compile and run every structural and semantic
validator, including the generated-world check.

troika-three-text typesets the two map axis labels. Under the same public
Content-Security-Policy, its typography workers cannot `importScripts` a
blob URL because `script-src 'self'` does not include `blob:`. Creating the
worker itself is allowed (`worker-src 'self' blob:`), so troika would not
take its documented main-thread fallback and typesetting would throw. A Vite
plugin forces `troika-worker-utils` onto that main-thread path, and also
strips the unicode-font-resolver jsDelivr CDN so a missing glyph cannot
fetch a third-party font.

Zod also probes JIT compilation with `new Function("")`. That throw is
caught and JIT is disabled, but browsers still emit a script-src CSP
violation for the probe. The production entry calls `z.config({ jitless: true })`
before any schema is parsed so the probe never runs.

One Draft 2020-12 Ajv registry lives for the CLI and non-production module
lifetime. Each named schema validator is resolved and cached once, including
the generated-world validator; copied error arrays preserve diagnostics without
exposing Ajv's mutable `errors` property. The CLI supplies source-aware
structural formatting to the same preparation call, so file, line, and column
diagnostics do not require a second schema-validation pass.

Application-level projection coordination owns each reader-progress transition. It
normalizes progress, obtains prepared meaningful-date options, generates exactly one
world, resolves the selected Chapter-mode detail against that exact world, derives the
map projection and selection eligibility, and commits the coherent result atomically.
Chapter detail contains book/chapter identity, authored chapter date, optional asset
ID, the authored summary, and resolved eligible relationship IDs; it is neither a
second world nor a committed snapshot. The inspector presents book title, chapter
title, formatted date, and linked default location before the synopsis. Timeline,
browser, map, and inspector consume that shared result.
Search, group expansion, compact-panel state, timeline viewport, and map-scale changes
do not regenerate the narrative world.

Locations form a one-parent tree: every non-root location has exactly one parent and
child lists are generated. This supports systems, planets, moons, locales, and
megastructures without fixing a shallow hierarchy. The zero-state `locations` branch
uses nested JSON to seed this tree and its stable local child order; later chapter
records use `parent_location_id` to add locations beneath existing parents. The
generator flattens the zero-state location authoring tree before deriving runtime child
lists. Its fixed root is the mapped `location:solar-system`, with one `location:sol`
star child.
Zero-state and chapter locations share one closed kind vocabulary and explicit parent
relations. Nested zero-state locations declare whether they are members of the system,
orbit their parent, or are located on it; only the authored order of orbital siblings
asserts inner-to-outer order. Leaves omit `children`, and a planet has at most four
moon children. The seed includes every moon when a planet has four or fewer and
otherwise selects the four satellites with the greatest reviewed numeric JPL mean
radius; satellites without a numeric value are outside that comparison. The selected
children remain authored in inner-to-outer orbital order, and their measured selection
evidence never enters narrative JSON. Chapter locations author the same relation
directly, with additional containment support for locales and megastructures.
A `locale` may also `orbits` a `star_system`, `star`, `planet`, `dwarf_planet` or
`moon` ([ADR-0041](adrs/0041-orbiting-locales.md)); belts and Oort clouds are
never parents of a locale. Transit
locations are explicitly unmapped roots with origin and destination references.
Unknown or ambiguous book locations remain valid only when explicitly unmapped; they
may appear in timelines and lists but not at invented map coordinates.

Later flat locations with `parent_relation: "orbits"` may carry a positive
safe-integer non-metric `orbital_order`, except a `locale`
([ADR-0041](adrs/0041-orbiting-locales.md)): an orbiting locale must not carry
the field and does not take part in the inner-to-outer sibling sequence. Zero-state children receive implicit keys in
array order at `1024` intervals. Effective sibling keys must be unique. Introduction
or reparenting omission appends after the maximum in `1024` increments; an empty set
has maximum `0`, and stable location ID orders simultaneous omissions at successive
increments. Ordinary update omission retains the effective key. An update may move a
child with any unused positive safe integer and must explicitly renumber affected
siblings if no integer gap remains. Leaving `orbits` clears the key. Projection
derives `child_ids` by ascending effective key, and the key never represents distance
or catalogue astronomy.

Beginning with Chapter `1.16`, a source-described system survey is a deliberate
exception to ordinary durable-location curation: every surveyed planet and dwarf
planet is authored as a spoiler-projected location. Surveyed planets, dwarf planets,
and moons may carry `body_class`, `color`, `visual_description`, and positive finite
numeric `surface_gravity_g`. The first three fields contain only broad class,
source-faithful colour, and visible appearance respectively; `surface_gravity_g` is
expressed in Earth gravities. Qualitative gravity and every other supported survey
measurement remain in `description`. These book-derived observations are narrative
state and are never promoted into catalogue astronomy authority.

Each surveyed body has at most four direct moon children. Exact counts author
`min(count, 4)` children and a source statement of many moons authors four. Selection
prefers named or distinctly described moons, then source-supported largest moons,
then source order. Count-only children use `Moon 1` through `Moon 4` and stable
parent-derived `-moon-01` through `-moon-04` suffixes. Under ADR-0020 their authored
order is always the projected schematic inner-to-outer order; authoring may choose a
deterministic invented order when the source does not establish one, without implying
measured distance or catalogue astronomy. The parent description retains the
complete supported count or qualifier. A later unlinked name binds deterministically
to the lowest anonymous ordinal, retaining its stable ID.
ADR-0021 defines one fingerprinted Chapter `1.19` exception for the phrase `several
outer Jovians`: author three distinct anonymous gas-giant locations as the guaranteed
lower bound, retain `several` in the system description, and claim neither an exact
total nor unsupported properties. Their stable presentation ordinals follow OE-2 in
the ADR-0020 schematic sequence. This is not a general qualitative-count conversion
rule.
Survey-field eligibility is checked against complete effective location state:
changing a body to an ineligible kind must atomically null-clear every retained survey
field. Eligibility and moon cardinality are checked against each complete
reader-visible story-time projection, so same-chapter record order and
non-chronological reveal order have no unintended semantic effect.

`megastructure` is reserved for engineered structures exceptional in physical scale;
ordinary durable stations and bases use `locale`. Incidental, unnamed, or short-lived
places are omitted rather than promoted merely to supply a chapter or appearance
location. Authoring uses the most specific supported reader-visible location. If a
fine-grained locale is unavailable or intentionally omitted, it climbs the established
hierarchy to the nearest supported reader-visible parent without inventing a
placeholder or containment relation.

Astronomy remains authoritative for stellar and interstellar physical positions,
components, sizes, colours, and measured render facts. Book-derived survey
observations remain reader-order narrative facts even when they describe a physical
property. The zero-state source owns the
known Solar-System location topology and its pre-book character, species, technology,
organization, vessel, and event
registry; its locations use a deliberately non-metric local render order and must not
contain coordinates, radii, distances, colours, or other measured astronomy facts. A
mapped narrative star system may reference an astronomy node; mapped
parent-child locations must agree with astronomy ancestry. Only mapped narrative star
systems carry that direct reference; descendants inherit the system context. The visual
layer derives the current map join at runtime from validated stellar astronomy data,
the reader-safe projection of the zero-state registry, and selected narrative patches;
it does not create a second generated authority. Images are manually curated assets,
while an entity's `picture_id` assignment is zero-state or chapter-controlled
narrative state. A chapter source may also assign its own optional `picture_id`; both
references use the same registry, path, provenance, and validation rules. The
zero-state source contains no asset files;
any zero-state `description` or `state` value is original plain text, not measured
astronomy data or rich text.
The direct, unversioned asset registry maps each stable asset ID to one safe static
path below `public/assets/`, a plain-text provenance note, and a validated presentation
role. Every entry requires exactly one role from `illustration`, `body_surface`,
`species_icon`, and `system_marker_icon`, and every consumer enforces compatibility.
Its metadata is not
chapter chronology. `picture_id` assignments remain subject to the shared visibility
policy and resolve only `illustration` assets.
Species-icon assets use the `species_icon` role and resolve only through the
unversioned `data/presentation/species.json` registry governed by
`data/schema/species-presentation.schema.json`. That registry
maps stable presentation styles to registered monochrome SVGs and exact accent
colours, defines one explicit generic default, and assigns styles only to canonical
narrative species IDs. Runtime joins happen only after reader-safe projection, so an
available asset never makes a hidden species visible. A later species introduction
may add an assignment without making icon or colour chapter-patchable narrative
state. `homeworld_id` remains the sole species homeworld fact.
System-marker assets use the `system_marker_icon` role and contain the reusable
colony, homeworld, abandoned-world, possible-target, and prominent-installation
shapes. They carry no narrative state by themselves and are consumed only after the
ADR-0025 reader-safe system-status aggregate is derived. ADR-0027 makes the registered
production SVG geometry authoritative for those consumers. Its final vocabulary is
the twin-domes colony, globe-and-spark homeworld, barred decommissioned world,
crosshair colony target, and four-axis installation; it supersedes ADR-0026's earlier
shape set without changing ADR-0025's status semantics.
The production masks use one shared `0 0 48 48` view box below
`public/assets/species-icons/` and `public/assets/system-markers/`. Validation rejects
scripts, external or raster references, text, animation, inline styles, embedded
presentation colours, unsafe paths, missing files, and non-SVG icon-role assets.
ADR-0020 adds body-surface assets and optional reader-projected
`surface_texture_id` assignments for planets, dwarf planets, and moons. A surface
assignment resolves only an equirectangular body-surface asset, may select a generic
preset or a dedicated custom surface, and has no physical or astronomy-authority
meaning.

**Candidate entities (ADR-0032).** Minor first mentions that fall below the modelling thresholds are recorded in
`data/candidates/candidate-entities.json` (schema
`data/schema/candidate-entities.schema.json`), outside `data/narrative/`. Only
`npm run narrative:validate` (`scripts/candidate_entities.py validate`) and the
extraction tooling read it; no runtime path does, and the same validator fails if any
`src/` file or the narrative manifest references `data/candidates/`. A candidate is
promoted when a later chapter introduces it in the ordinary way with
`first_mentioned`; earlier chapters are never rewritten. Unpromoted candidates are
absent from every view at every Read through.

**Term.** A _candidate_ (`candidate:` ID) is a record in this dataset. It is not a
_chapter candidate_ (an extracted chapter object awaiting approval,
`docs/chapter-extraction.md`) and not an astronomy candidate in
`data/source/system-candidates.json`.

## 13. LLM-assisted extraction

The first representative chapters are encoded and reviewed manually. Only after the
schema and visibility semantics are proven may an offline developer tool assist with
extraction.

The later extraction workflow is:

1. Accept one lawfully obtained chapter outside the repository.
2. Produce schema-constrained candidate facts with evidence references and
   confidence.
3. Resolve names and aliases against canonical entities.
4. Validate schema, references, chronology, and spoiler metadata.
5. Present a human-reviewable diff.
6. Commit only approved structured facts and original summaries.

The tool is provider-independent at the architecture boundary. It is not part of the
published application, cannot publish source book text, and cannot commit credentials.
No extraction result is authoritative without human approval.

The operator contract is [`chapter-extraction.md`](chapter-extraction.md); it adds
procedure only, and the architecture boundary stays provider-independent.

## 14. Security, privacy, and publication

- The local development server is trusted-LAN only.
- The static application contains no credentials or personal data.
- The initial product uses no analytics, accounts, cookies, or server storage.
- External links and dependencies must be reviewed; runtime catalogue calls are
  prohibited.
- Astronomy sources must receive their required attribution.
- A public fan-project release needs an intellectual-property review. Structured
  facts and original commentary must not become a substitute for the books.
- Original assistant artwork is required for publication.

Static hosts such as GitHub Pages are technically sufficient for the expected assets
and data. Hosting selection is intentionally deferred until publication work begins.

## 15. Architectural decision process

This document integrates the ratified baseline decisions. A future change that alters
an invariant, dependency boundary, data authority, coordinate frame, spoiler model, or
deployment model requires an ADR under `docs/adrs/` before implementation. Small
implementation details that remain within this design do not require ADRs.
