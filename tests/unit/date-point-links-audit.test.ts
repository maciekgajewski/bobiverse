import { describe, expect, it } from "vitest";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  changesAtDatePoint,
  chaptersAtDatePoint,
  deriveDatePoints,
  eventsAtDatePoint,
} from "../../src/narrative/date-points";
import {
  buildNarrativeBrowserGroups,
  narrativeItemBeforeExistence,
} from "../../src/narrative/browser";
import { isSelectionEligibleForMap } from "../../src/narrative/map";
import {
  compareNarrativeChapters,
  generateNarrativeWorld,
  meaningfulNarrativeDateOptions,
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

      for (const point of points) {
        cardsChecked += 1;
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
        }
      }
    }

    expect(cardsChecked).toBeGreaterThan(20_000);
    expect(linksChecked).toBeGreaterThan(50_000);
    expect(failures).toEqual([]);
  }, 120_000);

  it("resolves every Other event link when As of is a day inside a month point", () => {
    const failures: string[] = [];
    const sample = chapters.filter((_, index) => index % 10 === 0);
    for (const readThrough of sample) {
      const options = meaningfulNarrativeDateOptions(corpus, readThrough);
      const points = deriveDatePoints(options).filter(
        (point) => point.dates.length > 1,
      );
      for (const point of points) {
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
          }
        }
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);
});
