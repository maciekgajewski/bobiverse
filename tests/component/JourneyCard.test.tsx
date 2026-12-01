import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import { nearbySystems } from "../../src/domain/data";
import type { NarrativeBrowserItem } from "../../src/narrative/browser";
import type { ChronicleView } from "../../src/narrative/chronicle";
import type { Journey } from "../../src/narrative/journeys";
import type {
  CharacterTravelLeg,
  CharacterTravelStop,
  NarrativeEntity,
  NarrativeWorld,
} from "../../src/narrative/model";
import { defaultCharacterInspectorSectionState } from "../../src/narrative/progress";

// ADR-0038 Journey card and its entry points. Fictional records only, on
// real catalogue systems (Sol, Alpha Centauri, Barnard's Star).

const SOL = "sol";
const ALPHA = "stellar-system-005413";
const BARNARD = "stellar-system-005543";

const bob: NarrativeEntity = {
  id: "character:fixture-bob",
  entity_type: "character",
  name: "Fixture Bob",
};
const bill: NarrativeEntity = {
  id: "character:fixture-bill",
  entity_type: "character",
  name: "Fixture Bill",
};
const solSystem: NarrativeEntity = {
  id: "location:fixture-sol",
  entity_type: "location",
  name: "Fixture Sol",
  kind: "star_system",
};
const outpost: NarrativeEntity = {
  id: "location:fixture-outpost",
  entity_type: "location",
  name: "Fixture outpost",
};
const world: NarrativeWorld = {
  entities: [bob, bill, solSystem, outpost],
  activity: [],
  view: { chapter: "1.4", display_date: "2203" },
};

const stop = (
  chapter: string,
  date: string,
  location: string,
  system: string | null,
): CharacterTravelStop => ({
  location_id: location,
  source_chapter: chapter,
  effective_date: date,
  appearance_index: 0,
  astronomy_system_id: system,
});

const departure = stop("1.1", "2200", solSystem.id, SOL);
const arrival = stop("1.2", "2201", outpost.id, ALPHA);
const leg: CharacterTravelLeg = {
  from_astronomy_system_id: SOL,
  to_astronomy_system_id: ALPHA,
  arrival,
};
const later: CharacterTravelLeg = {
  from_astronomy_system_id: ALPHA,
  to_astronomy_system_id: SOL,
  arrival: stop("1.4", "2203", solSystem.id, SOL),
};

const journey: Journey = {
  id: `${bob.id}@1.2#0`,
  characterId: bob.id,
  leg,
  departure,
  travellers: [bob.id, bill.id],
  firstBobArrival: true,
  notable: true,
  others: [{ id: `${bill.id}@1.4#0`, characterIds: [bill.id], leg: later }],
};

function item(entity: NarrativeEntity): NarrativeBrowserItem {
  return {
    entity,
    name: String(entity.name),
    aliases: [],
    active: false,
    lastActivity: null,
  };
}

const systems = nearbySystems!.systems;

function renderJourney(
  overrides: Partial<
    Omit<Parameters<typeof ObjectInspector>[0], "narrativeItem">
  > = {},
) {
  const onSelect = vi.fn();
  const onChapterSelect = vi.fn();
  const result = render(
    <ObjectInspector
      selection={{ kind: "travel", id: journey.id }}
      narrativeItem={null}
      world={world}
      systems={systems.filter((system) => system.id !== BARNARD)}
      journeySystems={systems}
      journey={journey}
      narrativeSystemIdsByAstronomyId={new Map([[SOL, solSystem.id]])}
      assets={{ assets: [] }}
      onSelect={onSelect}
      onChapterSelect={onChapterSelect}
      readThroughChapter="1.4"
      {...overrides}
    />,
  );
  return { ...result, onSelect, onChapterSelect };
}

describe("ADR-0038 Journey card", () => {
  afterEach(cleanup);

  it("names the route, travellers, distance and badges", () => {
    const { container } = renderJourney();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Fixture Sol → Alpha Centauri",
      }),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".journey-details .eyebrow"),
    ).toHaveTextContent("Journey");
    expect(screen.getByText("Travellers")).toBeInTheDocument();
    expect(
      screen.getByText("First Bob arrival in Alpha Centauri"),
    ).toBeInTheDocument();
    expect(screen.getByText("Notable journey")).toBeInTheDocument();
    expect(container).toHaveTextContent(/Straight-line distance 4\.\d+ ly/);
    expect(container.querySelector("[data-journey-id]")).toHaveAttribute(
      "data-journey-id",
      journey.id,
    );
  });

  it("links travellers, systems, stops and chapters", async () => {
    const user = userEvent.setup();
    const { onSelect, onChapterSelect, container } = renderJourney();
    const travellers = container.querySelector(
      ".journey-travellers",
    ) as HTMLElement;
    await user.click(
      within(travellers).getByRole("button", { name: /Fixture Bill/ }),
    );
    expect(onSelect).toHaveBeenLastCalledWith({
      kind: "narrative",
      id: bill.id,
    });
    // A narrative system opens its narrative card, a catalogue system its
    // astronomy card.
    const facts = container.querySelector(".journey-facts") as HTMLElement;
    await user.click(
      within(facts).getAllByRole("button", { name: "Fixture Sol" })[0]!,
    );
    expect(onSelect).toHaveBeenLastCalledWith({
      kind: "narrative",
      id: solSystem.id,
    });
    await user.click(
      within(facts).getByRole("button", { name: "Alpha Centauri" }),
    );
    expect(onSelect).toHaveBeenLastCalledWith({ kind: "astronomy", id: ALPHA });
    await user.click(
      within(facts).getByRole("button", { name: /Fixture outpost/ }),
    );
    expect(onSelect).toHaveBeenLastCalledWith({
      kind: "narrative",
      id: outpost.id,
    });
    const when = container.querySelector(".journey-when") as HTMLElement;
    expect(when).toHaveTextContent(/Last seen at Fixture Sol/);
    expect(when).toHaveTextContent(/Arrived at Fixture outpost/);
    await user.click(
      within(when).getByRole("button", { name: /Chapter 1\.1/ }),
    );
    expect(onChapterSelect).toHaveBeenLastCalledWith("1.1");
    await user.click(
      within(when).getByRole("button", { name: /Chapter 1\.2/ }),
    );
    expect(onChapterSelect).toHaveBeenLastCalledWith("1.2");
  });

  it("opens other journeys on the route as journey cards", async () => {
    const user = userEvent.setup();
    const { onSelect, container } = renderJourney();
    const others = container.querySelector(".journey-others") as HTMLElement;
    expect(others).toHaveTextContent("Other journeys on this route");
    expect(others).toHaveTextContent("Alpha Centauri → Fixture Sol");
    await user.click(within(others).getByRole("button", { name: /Journey/ }));
    expect(onSelect).toHaveBeenLastCalledWith({
      kind: "travel",
      id: `${bill.id}@1.4#0`,
    });
  });

  it("drops what it cannot show: no badges, no other journeys, plain unknown system", () => {
    const { container } = renderJourney({
      journey: {
        ...journey,
        travellers: [bob.id],
        firstBobArrival: false,
        notable: false,
        others: [],
        departure: null,
        leg: { ...leg, from_astronomy_system_id: BARNARD },
      },
    });
    expect(screen.getByText("Traveller")).toBeInTheDocument();
    expect(container.querySelector(".journey-badges")).toBeNull();
    expect(container.querySelector(".journey-others")).toBeNull();
    expect(container.querySelector(".journey-when")).not.toHaveTextContent(
      "Last seen",
    );
    // Barnard's Star is not among the systems an astronomy card can open.
    expect(screen.queryByRole("button", { name: "Barnard's Star" })).toBeNull();
    expect(
      (container.querySelector(".journey-facts") as HTMLElement).textContent,
    ).toContain("Barnard's Star");
  });

  it("shows a launch origin with no departure chapter", async () => {
    const user = userEvent.setup();
    const launch = {
      ...arrival,
      origin_location_id: solSystem.id,
      origin_astronomy_system_id: SOL,
    };
    const { container, onSelect } = renderJourney({
      journey: {
        ...journey,
        departure: null,
        leg: { ...leg, arrival: launch },
      },
    });
    const when = container.querySelector(".journey-when") as HTMLElement;
    expect(when).toHaveTextContent(/^Set out from Fixture Sol/);
    expect(when).not.toHaveTextContent("Last seen");
    // Only the arrival has a chapter.
    expect(
      within(when).getAllByRole("button", { name: /Chapter/ }),
    ).toHaveLength(1);
    await user.click(within(when).getByRole("button", { name: /Fixture Sol/ }));
    expect(onSelect).toHaveBeenLastCalledWith({
      kind: "narrative",
      id: solSystem.id,
    });
  });

  it("says In transit for a transit journey", () => {
    const { container } = renderJourney({
      journey: {
        ...journey,
        leg: { ...leg, in_transit: true },
      },
    });
    expect(container.querySelector(".journey-when")).toHaveTextContent(
      /In transit since Chapter 1\.2/,
    );
  });
});

describe("ADR-0038 entry points", () => {
  afterEach(cleanup);

  it("Travel history rows link only to resolvable journeys", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const available = vi.fn((id: string) => id === `${bob.id}@1.2#0`);
    render(
      <ObjectInspector
        selection={{ kind: "narrative", id: bob.id }}
        narrativeItem={item(bob)}
        world={world}
        systems={[]}
        assets={{ assets: [] }}
        onSelect={onSelect}
        onChapterSelect={vi.fn()}
        travelStops={[departure, arrival]}
        isJourneyAvailable={available}
        sectionState={{ overview: true, lineage: false, travelHistory: true }}
      />,
    );
    expect(screen.getAllByRole("button", { name: /^Journey/ })).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Journey arriving in Chapter 1.1" }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Journey arriving in Chapter 1.2" }),
    );
    expect(onSelect).toHaveBeenCalledWith({
      kind: "travel",
      id: `${bob.id}@1.2#0`,
    });
  });

  it("Travel history names a launch origin on the first stop", () => {
    render(
      <ObjectInspector
        selection={{ kind: "narrative", id: bob.id }}
        narrativeItem={item(bob)}
        world={world}
        systems={[]}
        assets={{ assets: [] }}
        onSelect={vi.fn()}
        onChapterSelect={vi.fn()}
        travelStops={[
          {
            ...arrival,
            origin_location_id: solSystem.id,
            origin_astronomy_system_id: SOL,
          },
        ]}
        isJourneyAvailable={() => true}
        sectionState={{ overview: true, lineage: false, travelHistory: true }}
      />,
    );
    expect(screen.getByText("Set out from Fixture Sol")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Journey arriving in Chapter 1.2" }),
    ).toBeInTheDocument();
  });

  it("Chronicle arrivals and departures link to their journey", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const entry = (kind: "arrival" | "departure", journeyId: string) => ({
      kind,
      entityId: solSystem.id,
      sourceChapter: "1.2",
      date: "2201",
      datedByChapter: false,
      segments: [{ text: kind === "arrival" ? "Arrives" : "Leaves" }],
      detail: null,
      journeyId,
    });
    const chronicle: ChronicleView = {
      earlier: [
        entry("arrival", `${bob.id}@1.2#0`),
        entry("departure", `${bob.id}@9.9#0`),
      ],
      later: [],
    };
    render(
      <ObjectInspector
        selection={{ kind: "narrative", id: solSystem.id }}
        narrativeItem={item(solSystem)}
        world={world}
        systems={[]}
        assets={{ assets: [] }}
        onSelect={onSelect}
        onChapterSelect={vi.fn()}
        readThroughChapter="1.4"
        sectionState={{
          ...defaultCharacterInspectorSectionState(),
          chronicle: true,
        }}
        onToggleSection={vi.fn()}
        chronicle={chronicle}
        isJourneyAvailable={(id) => id === `${bob.id}@1.2#0`}
      />,
    );
    const buttons = screen.getAllByRole("button", { name: /^Journey/ });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]!);
    expect(onSelect).toHaveBeenCalledWith({
      kind: "travel",
      id: `${bob.id}@1.2#0`,
    });
  });
});
