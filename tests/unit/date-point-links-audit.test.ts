import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DatePointCard } from "../../src/components/DatePointCard";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  changesAtDatePoint,
  chaptersAtDatePoint,
  deriveDatePoints,
  eventsAtDatePoint,
  type DatePoint,
} from "../../src/narrative/date-points";
import type { DatePointCardData } from "../../src/components/DatePointCard";
import {
  buildNarrativeBrowserGroups,
  narrativeItemBeforeExistence,
} from "../../src/narrative/browser";
import { isSelectionEligibleForMap } from "../../src/narrative/map";
import { parseInlineLinks } from "../../src/narrative/inline-links";
import {
  compareNarrativeChapters,
  generateNarrativeWorld,
  meaningfulNarrativeDateOptions,
  narrativeEntitiesBeforeExistence,
  preparedInlineLinkFallbackLabels,
  preparedNarrativeChapters,
  type NarrativeWorld,
} from "../../src/narrative/model";

const corpus = narrativeCorpus!;
const chapters = preparedNarrativeChapters(corpus).map((chapter) =>
  String(chapter.chapter),
);
const emptyContextSystems = new Set<string>();

function isNarrativeLinkEligible(world: NarrativeWorld, id: string): boolean {
  // Mirrors App.tsx isSelectionEligibleInProjection (rule (g) + map eligibility).
  return (
    narrativeItemBeforeExistence(world, id) !== null ||
    isSelectionEligibleForMap(
      { kind: "narrative", id },
      world,
      emptyContextSystems,
    )
  );
}

/**
 * Inline [[entity:id]] references inside Other events summaries. The card
 * renders them through NarrativeText with cardLinkEntities (world entities
 * plus entities read before they exist), so a reference renders as a link
 * exactly when its target is in that map; every such link must resolve to an
 * inspectable card. Returns the number of references that render as links.
 */
function checkInlineSummaryLinks(
  world: NarrativeWorld,
  change: { entityId: string; summaries: readonly string[] },
  where: string,
  failures: string[],
): number {
  const cardEntities = new Set(
    [...world.entities, ...narrativeEntitiesBeforeExistence(world)].map(
      (entity) => entity.id,
    ),
  );
  let rendered = 0;
  for (const summary of change.summaries) {
    const parsed = parseInlineLinks(summary);
    if (!parsed.ok) {
      failures.push(where + " " + change.entityId + " summary does not parse");
      continue;
    }
    for (const segment of parsed.segments) {
      if (segment.kind !== "link") continue;
      if (!cardEntities.has(segment.target)) continue;
      rendered += 1;
      const resolvable =
        narrativeItemBeforeExistence(world, segment.target) !== null ||
        world.entities.some((entity) => entity.id === segment.target);
      if (!resolvable || !isNarrativeLinkEligible(world, segment.target)) {
        failures.push(
          where +
            " " +
            change.entityId +
            " inline ref " +
            segment.target +
            " unresolvable",
        );
      }
    }
  }
  return rendered;
}

function dateCardData(
  points: readonly DatePoint[],
  index: number,
  world: NarrativeWorld,
  readThrough: string,
): DatePointCardData {
  const point = points[index]!;
  return {
    point,
    previous: points[index - 1] ?? null,
    next: points[index + 1] ?? null,
    chapters: chaptersAtDatePoint(corpus, readThrough, point),
    events: eventsAtDatePoint(corpus, world, readThrough, point),
    changes: changesAtDatePoint(corpus, world, readThrough, point),
  };
}

const inlineLinkFallbacks = preparedInlineLinkFallbackLabels(corpus);

/**
 * The text of the real rendered date card (DatePointCard with the props
 * ObjectInspector passes it), read from the DOM so entities are decoded.
 */
function renderedDateCardText(
  data: DatePointCardData,
  world: NarrativeWorld,
): string {
  const html = renderToStaticMarkup(
    createElement(DatePointCard, {
      data,
      headingId: "audit-heading",
      onSelect: noop,
      onChapterSelect: noop,
      onStep: noop,
      entities: cardEntitiesOf(world),
      inlineLinkFallbacks,
    }),
  );
  const host = document.createElement("div");
  host.innerHTML = html;
  return host.textContent ?? "";
}
const noop = () => undefined;

/** Fails when the rendered date card still shows raw inline markup. */
function checkNoRawMarkup(
  data: DatePointCardData,
  world: NarrativeWorld,
  where: string,
  failures: string[],
): void {
  for (const change of data.changes) {
    for (const summary of change.summaries) {
      if (!parseInlineLinks(summary).ok) {
        failures.push(
          where + " " + change.entityId + " summary does not parse",
        );
      }
    }
  }
  // Raw markup can only reach the card through a summary that contains
  // "[[" (or does not parse), so only those cards need rendering.
  const mayShowRaw = data.changes.some((change) =>
    change.summaries.some(
      (summary) => summary.includes("[[") || !parseInlineLinks(summary).ok,
    ),
  );
  if (mayShowRaw && renderedDateCardText(data, world).includes("[[")) {
    failures.push(where + " rendered date card shows raw [[ markup");
  }
}

function cardEntitiesOf(world: NarrativeWorld) {
  return new Map(
    [...world.entities, ...narrativeEntitiesBeforeExistence(world)].map(
      (entity) => [entity.id, entity],
    ),
  );
}

/**
 * Rerunnable corpus-wide audit for date card links (Item 3).
 *
 * Run standalone:
 *   npx vitest run tests/unit/date-point-links-audit.test.ts
 *
 * Opens every date point card at every Read through across the full corpus
 * (plus mid-corpus day-inside-month ceilings) and asserts that every link in
 * "Chapters at this date", "Important events", and "Other events" resolves to
 * an inspectable target via the exact UI lookup used by App / ObjectInspector.
 */
describe("date card links audit", () => {
  it("resolves every chapter, Important event, and Other event link at every Read through", () => {
    const failures: string[] = [];
    let cardsChecked = 0;
    let linksChecked = 0;
    let inlineLinksRendered = 0;

    for (const readThrough of chapters) {
      const options = meaningfulNarrativeDateOptions(corpus, readThrough);
      const points = deriveDatePoints(options);
      const readSet = new Set(
        chapters.filter(
          (chapter) => compareNarrativeChapters(chapter, readThrough) <= 0,
        ),
      );
      const world = generateNarrativeWorld(corpus, {
        readThrough,
        softCeiling: points.at(-1)!.ceilingDate,
      });
      const browserIds = new Set(
        buildNarrativeBrowserGroups(world, "date", "").flatMap((group) =>
          group.items.map((item) => item.entity.id),
        ),
      );

      for (const [pointIndex, point] of points.entries()) {
        cardsChecked += 1;
        checkNoRawMarkup(
          dateCardData(points, pointIndex, world, readThrough),
          world,
          `[${readThrough} @ ${point.key}]`,
          failures,
        );
        for (const chapter of chaptersAtDatePoint(corpus, readThrough, point)) {
          linksChecked += 1;
          if (!readSet.has(chapter)) {
            failures.push(
              `[${readThrough} @ ${point.key}] chapter ${chapter} exceeds Read through`,
            );
          }
        }
        for (const event of eventsAtDatePoint(
          corpus,
          world,
          readThrough,
          point,
        )) {
          linksChecked += 1;
          const resolvable =
            browserIds.has(event.id) ||
            narrativeItemBeforeExistence(world, event.id) !== null;
          const eligible = isNarrativeLinkEligible(world, event.id);
          if (!resolvable || !eligible) {
            failures.push(
              `[${readThrough} @ ${point.key}] event ${event.id} unresolvable (resolvable=${resolvable}, eligible=${eligible})`,
            );
          }
        }
        for (const change of changesAtDatePoint(
          corpus,
          world,
          readThrough,
          point,
        )) {
          linksChecked += 1;
          if (!change.linkable) {
            failures.push(
              `[${readThrough} @ ${point.key}] change ${change.entityId} (${change.name}) not linkable`,
            );
            continue;
          }
          const resolvable =
            browserIds.has(change.entityId) ||
            narrativeItemBeforeExistence(world, change.entityId) !== null;
          const eligible = isNarrativeLinkEligible(world, change.entityId);
          if (!resolvable || !eligible) {
            failures.push(
              `[${readThrough} @ ${point.key}] change ${change.entityId} (${change.name}) unresolvable (resolvable=${resolvable}, eligible=${eligible})`,
            );
          }
          inlineLinksRendered += checkInlineSummaryLinks(
            world,
            change,
            `[${readThrough} @ ${point.key}]`,
            failures,
          );
        }
      }
    }

    expect(cardsChecked).toBeGreaterThan(20_000);
    expect(linksChecked).toBeGreaterThan(50_000);
    expect(inlineLinksRendered).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  }, 240_000);

  it("resolves every Other event link when As of is a day inside a month point", () => {
    const failures: string[] = [];
    let inlineLinksRendered = 0;
    const sample = chapters.filter((_, index) => index % 10 === 0);
    for (const readThrough of sample) {
      const options = meaningfulNarrativeDateOptions(corpus, readThrough);
      const points = deriveDatePoints(options).filter(
        (point) => point.dates.length > 1,
      );
      for (const [pointIndex, point] of points.entries()) {
        for (const ceilingDate of point.dates) {
          const world = generateNarrativeWorld(corpus, {
            readThrough,
            softCeiling: ceilingDate,
          });
          const browserIds = new Set(
            buildNarrativeBrowserGroups(world, "date", "").flatMap((group) =>
              group.items.map((item) => item.entity.id),
            ),
          );
          checkNoRawMarkup(
            dateCardData(points, pointIndex, world, readThrough),
            world,
            `[${readThrough} @ ${point.key} ceiling=${ceilingDate}]`,
            failures,
          );
          for (const change of changesAtDatePoint(
            corpus,
            world,
            readThrough,
            point,
          )) {
            const resolvable =
              change.linkable &&
              (browserIds.has(change.entityId) ||
                narrativeItemBeforeExistence(world, change.entityId) !== null);
            const eligible = isNarrativeLinkEligible(world, change.entityId);
            if (!resolvable || !eligible) {
              failures.push(
                `[${readThrough} @ ${point.key} ceiling=${ceilingDate}] ${change.entityId}`,
              );
            }
            inlineLinksRendered += checkInlineSummaryLinks(
              world,
              change,
              `[${readThrough} @ ${point.key} ceiling=${ceilingDate}]`,
              failures,
            );
          }
        }
      }
    }
    expect(inlineLinksRendered).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  }, 60_000);
  // Maciej's phone screenshot: Read through 3.76, April 2205, Other events
  // (then "Changed at this date") showed raw [[species:others|Others]],
  // [[location:alpha-centauri]], [[character:bill]], [[character:claude]] and
  // [[technology:replicant-matrix|replicant matrix]] in the Bill, Mario, Bart
  // and Alpha Centauri rows. Confirmed root cause of item 3: summaries were
  // rendered as plain text instead of through NarrativeText.
  it("renders the April 2205 summaries at Read through 3.76 without raw markup, and every inline ref resolves", () => {
    const readThrough = "3.76";
    const points = deriveDatePoints(
      meaningfulNarrativeDateOptions(corpus, readThrough),
    );
    const point = points.find((candidate) => candidate.label === "April 2205");
    expect(point).toBeDefined();
    const world = generateNarrativeWorld(corpus, {
      readThrough,
      softCeiling: point!.ceilingDate,
    });
    const changes = changesAtDatePoint(corpus, world, readThrough, point!);
    expect(changes.map((change) => change.name)).toEqual(
      expect.arrayContaining(["Bill", "Mario", "Bart", "Alpha Centauri"]),
    );
    const entities = cardEntitiesOf(world);
    const failures: string[] = [];
    const refs: string[] = [];
    checkNoRawMarkup(
      dateCardData(points, points.indexOf(point!), world, readThrough),
      world,
      "[3.76 @ April 2205]",
      failures,
    );
    for (const change of changes) {
      checkInlineSummaryLinks(world, change, "[3.76 @ April 2205]", failures);
      for (const summary of change.summaries) {
        const parsed = parseInlineLinks(summary);
        if (!parsed.ok) continue;
        for (const segment of parsed.segments) {
          if (segment.kind === "link") refs.push(segment.target);
        }
      }
    }
    expect(refs).toEqual(
      expect.arrayContaining([
        "species:others",
        "location:alpha-centauri",
        "character:bill",
        "character:claude",
        "technology:replicant-matrix",
      ]),
    );
    for (const ref of new Set(refs)) {
      expect(entities.has(ref), ref).toBe(true);
    }
    expect(failures).toEqual([]);
  });
});
