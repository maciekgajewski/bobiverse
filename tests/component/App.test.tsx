import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dateContextMapHarness = vi.hoisted(() => ({
  stubStarMap: false,
}));

// Enter system is off in the app (src/features.ts). The tests that cover the
// system-view flow turn it back on through this mock, so the disabled flow
// stays tested and can be re-enabled without rewriting them.
const featureFlags = vi.hoisted(() => ({ enterSystem: false }));

vi.mock("../../src/features", () => ({
  get ENABLE_ENTER_SYSTEM() {
    return featureFlags.enterSystem;
  },
}));

vi.mock("../../src/components/MapScene", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/components/MapScene")>();
  return {
    ...actual,
    StarMap: (props: Parameters<typeof actual.StarMap>[0]) => {
      if (!dateContextMapHarness.stubStarMap) {
        return <actual.StarMap {...props} />;
      }
      return (
        <>
          <button
            type="button"
            data-testid="star-map-deselect"
            onClick={() => props.onDeselect()}
          >
            Deselect map
          </button>
          {/* A map tap on the Sol system marker. */}
          <button
            type="button"
            data-testid="star-map-select-sol"
            onClick={() => props.onSelect("sol")}
          >
            Select Sol on the map
          </button>
        </>
      );
    },
  };
});

import App from "../../src/App";
import * as narrativeMap from "../../src/narrative/map";
import * as narrativeModel from "../../src/narrative/model";
import {
  narrativeCorpus,
  narrativeRuntimePreparationCount,
} from "../../src/narrative/runtime";
import * as systemView from "../../src/system-view";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";
import { WHATS_NEW_STORAGE_KEY } from "../../src/whats-new";
import { blockLocalStorage } from "../fixtures/blocked-storage";

// The desktop timeline dock exposes a "Read through" select and the top bar a
// Read through chip; these tests drive the dock's control unless they say
// otherwise.
const dockReadThrough = () =>
  screen.getByLabelText("Read through", { selector: "#desktop-read-through" });
const compactMatchMedia = (query: string) => ({
  matches: query === "(max-width: 1199px)",
  media: query,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
});

describe("atlas shell", () => {
  afterEach(() => {
    dateContextMapHarness.stubStarMap = false;
    featureFlags.enterSystem = false;
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/");
  });
  beforeEach(() => {
    window.localStorage.clear();
    // Every test is a reader who has seen the newest What's new notes, so the
    // dialog does not open by itself; the What's new tests below opt out.
    window.localStorage.setItem(
      WHATS_NEW_STORAGE_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("keeps narrative DOM selection available when WebGL is unavailable", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.getByText(
        "Select a map marker or browser item to inspect its reader-safe details.",
      ),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    expect(
      screen.getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/WebGL unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText("Astronomy systems")).not.toBeInTheDocument();
  });

  it("uses reader-visible system names while retaining astronomy search aliases", async () => {
    const user = userEvent.setup();
    render(<App />);

    const search = screen.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await user.type(search, "Sol");
    await user.click(screen.getByRole("button", { name: "Solar System" }));

    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByText("Astronomy preferred name"),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByText("Sol", { selector: "dd" }),
    ).toBeInTheDocument();
  });

  it("hides Enter system while its feature flag is off", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enter system" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Return to map" }),
    ).not.toBeInTheDocument();
  });

  it("offers the canonical Solar System view through DOM controls", async () => {
    featureFlags.enterSystem = true;
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Enter system" }));
    expect(
      screen.getByRole("button", { name: "Star Map" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Return to map" }),
    ).toBeInTheDocument();
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    await user.click(
      within(inspector).getByRole("button", {
        name: "Inspect component: Sol",
      }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "Sol" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Star Map" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Enter system" }),
      ).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: "Enter system" }));
    await user.click(screen.getByRole("button", { name: "Return to map" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Enter system" }),
      ).toBeInTheDocument(),
    );
  });

  it("announces why a system view closes after its projection becomes ineligible", async () => {
    featureFlags.enterSystem = true;
    const originalEntryResolver =
      systemView.systemViewEntryForNarrativeSelection;
    const entryResolver = vi
      .spyOn(systemView, "systemViewEntryForNarrativeSelection")
      .mockImplementation(originalEntryResolver);
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Enter system" }));

    entryResolver.mockReturnValue(null);
    await user.selectOptions(dockReadThrough(), "1.1");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Returned to the interstellar map because this system is no longer available.",
      ),
    );
    expect(
      screen.queryByRole("button", { name: "Return to map" }),
    ).not.toBeInTheDocument();
  });

  it("renders actionable content when the narrative projection is invalid", () => {
    vi.spyOn(narrativeModel, "generateNarrativeWorld").mockImplementationOnce(
      () => {
        throw new Error("Fixture projection failed.");
      },
    );

    render(<App />);

    expect(
      screen.getByRole("heading", { name: "Narrative projection unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Fixture projection failed.")).toBeInTheDocument();
    expect(screen.getByText(/Reload the application/)).toBeInTheDocument();
  });

  it("routes persisted-progress projection failures to the recovery state", () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    vi.spyOn(
      narrativeModel,
      "meaningfulNarrativeDateOptions",
    ).mockImplementationOnce(() => {
      throw new Error("Persisted projection failed.");
    });

    render(<App />);

    expect(
      screen.getByRole("heading", { name: "Narrative projection unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Persisted projection failed."),
    ).toBeInTheDocument();
  });

  it("views an earlier chapter with everything read through (BOB-20261120-C3EY9W)", () => {
    const corpus = narrativeCorpus!;
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.20",
        viewChapter: "1.10",
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const generate = vi.spyOn(narrativeModel, "generateNarrativeWorld");
    const options = vi.spyOn(narrativeModel, "meaningfulNarrativeDateOptions");

    render(<App />);

    // Read through is the hard ceiling; 1.10 is only the soft ceiling.
    expect(generate).toHaveBeenLastCalledWith(corpus, {
      readThrough: "1.20",
      softCeiling: narrativeModel.chapterSoftCeiling(corpus, "1.10"),
      chapter: "1.10",
    });
    expect(options).toHaveBeenCalledWith(corpus, "1.20");
    expect(options).not.toHaveBeenCalledWith(corpus, "1.10");
  });

  it("keeps a date read after the viewed chapter in Date view (BOB-20261120-C3EY9W)", () => {
    const corpus = narrativeCorpus!;
    const viewed = new Set(
      narrativeModel
        .meaningfulNarrativeDateOptions(corpus, "1.10")
        .map(({ date }) => date),
    );
    const laterRead = narrativeModel
      .meaningfulNarrativeDateOptions(corpus, "1.20")
      .find(({ date }) => !viewed.has(date))!.date;
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.20",
        viewChapter: "1.10",
        displayDate: laterRead,
        mode: "date",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const generate = vi.spyOn(narrativeModel, "generateNarrativeWorld");

    render(<App />);

    expect(generate).toHaveBeenLastCalledWith(corpus, {
      readThrough: "1.20",
      softCeiling: laterRead,
    });
  });

  it("routes selected-object transition failures to the recovery state", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Solar System" }));
    vi.spyOn(narrativeModel, "generateNarrativeWorld").mockImplementationOnce(
      () => {
        throw new Error("Transition projection failed.");
      },
    );

    await user.selectOptions(dockReadThrough(), "1.1");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );

    expect(
      screen.getByRole("heading", { name: "Narrative projection unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Transition projection failed."),
    ).toBeInTheDocument();
  });

  it("generates one world per chapter transition and none for unrelated UI state", async () => {
    const generate = vi.spyOn(narrativeModel, "generateNarrativeWorld");
    const user = userEvent.setup();
    render(<App />);
    const afterInitialLoad = generate.mock.calls.length;

    await user.type(
      screen.getByRole("searchbox", { name: "Search visible objects" }),
      "earth",
    );
    await user.click(
      screen.getByRole("button", { name: /Other Locations, 1 visible/ }),
    );
    expect(generate).toHaveBeenCalledTimes(afterInitialLoad);

    await user.clear(
      screen.getByRole("searchbox", { name: "Search visible objects" }),
    );
    await user.click(screen.getByRole("button", { name: "Solar System" }));
    await user.selectOptions(dockReadThrough(), "1.1");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );

    expect(generate).toHaveBeenCalledTimes(afterInitialLoad + 1);
  });

  it("selects an unlocked timeline chapter for inspection without a second projection", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const generate = vi.spyOn(narrativeModel, "generateNarrativeWorld");
    const user = userEvent.setup();
    render(<App />);
    const afterInitialLoad = generate.mock.calls.length;

    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 1 — Bob Version 1.0",
      }),
    );

    expect(generate).toHaveBeenCalledTimes(afterInitialLoad + 1);
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    expect(
      within(inspector).getByText("Book 1 · We Are Legion (We are Bob)"),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", {
        name: "Bob Version 1.0",
      }),
    ).toBeInTheDocument();
    expect(within(inspector).getByText("Synopsis")).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", {
        name: "Location: Las Vegas",
      }),
    ).toBeInTheDocument();
  });

  it("keeps relationship traversal in panel history and resets it for external selections", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 2 — Bob Version 2.0",
      }),
    );
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    const back = within(inspector).getByRole("button", { name: "Back" });
    const forward = within(inspector).getByRole("button", { name: "Forward" });
    expect(back).toBeDisabled();
    expect(forward).toBeDisabled();

    await user.click(
      within(inspector).getByRole("button", {
        name: "Location: New Handeltown",
      }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "New Handeltown" }),
    ).toBeInTheDocument();
    expect(back).toBeEnabled();
    expect(forward).toBeDisabled();

    await user.click(back);
    expect(
      within(inspector).getByRole("heading", {
        name: "Bob Version 2.0",
      }),
    ).toBeInTheDocument();
    expect(forward).toBeEnabled();
    await user.click(forward);
    expect(
      within(inspector).getByRole("heading", { name: "New Handeltown" }),
    ).toBeInTheDocument();

    await user.click(back);
    await user.click(
      within(inspector).getByRole("button", {
        name: "Lead character: Bob",
      }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "Bob" }),
    ).toBeInTheDocument();
    expect(forward).toBeDisabled();

    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 1 — Bob Version 1.0",
      }),
    );
    expect(
      within(inspector).getByRole("heading", {
        name: "Bob Version 1.0",
      }),
    ).toBeInTheDocument();
    expect(back).toBeDisabled();
    expect(forward).toBeDisabled();

    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(back).toBeDisabled();
    expect(forward).toBeDisabled();
  });

  it("clears chapter inspection in Date mode while preserving eligible object selections", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 2 — Bob Version 2.0",
      }),
    );
    expect(
      within(
        screen.getByRole("complementary", { name: "Object inspector" }),
      ).getByText("Book 1 · We Are Legion (We are Bob)"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(
      await screen.findByText("Chapter inspection closed in Date mode."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Select a map marker or browser item to inspect its reader-safe details.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Inspector history" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Chapter mode" }));
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(
      screen.getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Chapter mode" }));
    const search = screen.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await user.type(search, "alpha centauri");
    await user.click(screen.getByRole("button", { name: /Alpha Centauri/ }));
    expect(
      screen.getByRole("heading", { name: "Alpha Centauri" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(
      screen.getByRole("heading", { name: "Alpha Centauri" }),
    ).toBeInTheDocument();
    // Local observation (piotr, isolated vitest, Book 3 through 3.70): this
    // case finished in 1.8s. It renders the full App and switches Chapter/
    // Date mode three times, so the work scales with the corpus. Under a
    // full vitest load the default 5s budget expired. Assertions are
    // unchanged. 15s leaves headroom through about 3.76.
  }, 15_000);

  it.each(["chapter", "date"] as const)(
    "opens an ancestor birth chapter from %s mode without changing the spoiler ceiling",
    async (mode) => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.20",
          viewChapter: "1.20",
          displayDate: "2145-12",
          mode,
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const user = userEvent.setup();
      render(<App />);
      const search = screen.getByRole("searchbox", {
        name: "Search visible objects",
      });
      await user.type(search, "Garfield");
      await user.click(
        screen.getByRole("button", { name: /^Garfield(?:Active)?$/ }),
      );
      const inspector = screen.getByRole("complementary", {
        name: "Object inspector",
      });
      await user.click(
        within(inspector).getByRole("button", { name: "Lineage" }),
      );
      expect(
        within(inspector)
          .getByRole("button", {
            name: "Birth or cloning chapter for Bill: Chapter 1.17",
          })
          .closest(".ancestor-copy"),
      ).toHaveTextContent("Chapter 1.17 · 2145");
      await user.click(
        within(inspector).getByRole("button", {
          name: "Birth or cloning chapter for Bill: Chapter 1.17",
        }),
      );

      expect(
        within(inspector).getByText("Book 1 · We Are Legion (We are Bob)"),
      ).toBeInTheDocument();
      const stored = JSON.parse(
        window.localStorage.getItem("bobiverse.app-state.v2")!,
      ) as Record<string, unknown>;
      expect(stored).toMatchObject({
        furthestChapterRead: "1.20",
        viewChapter: "1.17",
        mode: "chapter",
      });
    },
  );

  it("keeps ancestor-name traversal in inspector Back and Forward history", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.20",
        viewChapter: "1.20",
        displayDate: "2145",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const search = screen.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await user.type(search, "Garfield");
    await user.click(
      screen.getByRole("button", { name: /^Garfield(?:Active)?$/ }),
    );
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    await user.click(
      within(inspector).getByRole("button", { name: "Lineage" }),
    );
    await user.click(
      within(inspector).getByRole("button", { name: "Character: Bill" }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "Bill" }),
    ).toBeInTheDocument();
    const back = within(inspector).getByRole("button", { name: "Back" });
    const forward = within(inspector).getByRole("button", { name: "Forward" });
    expect(back).toBeEnabled();
    await user.click(back);
    expect(
      within(inspector).getByRole("heading", { name: "Garfield" }),
    ).toBeInTheDocument();
    expect(forward).toBeEnabled();
    await user.click(forward);
    expect(
      within(inspector).getByRole("heading", { name: "Bill" }),
    ).toBeInTheDocument();
  });

  describe("chapter links (BOB-20261115-446D62)", () => {
    const store = (viewChapter: string) =>
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.20",
          viewChapter,
          displayDate: "2145",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    const saved = () =>
      JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!) as {
        furthestChapterRead: string;
        viewChapter: string;
      };
    const inspector = () =>
      screen.getByRole("complementary", { name: "Object inspector" });

    it("opens the knowledge chapter's card from the map badge", async () => {
      store("1.18");
      const user = userEvent.setup();
      render(<App />);
      const badge = document.querySelector<HTMLElement>(
        ".map-narrative-badge",
      )!;
      expect(badge).toHaveTextContent("As of Chapter 1.18");
      await user.click(
        within(badge).getByRole("button", { name: "Chapter 1.18" }),
      );
      expect(
        within(inspector()).getByText("Chapter", {
          selector: ".chapter-seq-eyebrow-word",
        }),
      ).toBeInTheDocument();
      expect(saved()).toMatchObject({
        furthestChapterRead: "1.20",
        viewChapter: "1.18",
      });
    });

    it("has no badge link in the pre-book zero state", () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: null,
          viewChapter: null,
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      render(<App />);
      const badge = document.querySelector<HTMLElement>(
        ".map-narrative-badge",
      )!;
      expect(badge).toHaveTextContent("Pre-book zero state");
      expect(within(badge).queryByRole("button")).not.toBeInTheDocument();
    });

    it("opens the recency chapter's card from an info card, never moving Read through", async () => {
      store("1.20");
      const user = userEvent.setup();
      render(<App />);
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Garfield",
      );
      await user.click(
        screen.getByRole("button", { name: /^Garfield(?:Active)?$/ }),
      );
      const recency =
        inspector().querySelector<HTMLElement>(".recency-context")!;
      expect(recency).toHaveTextContent(/^(Last active|Active) in Chapter /);
      const link = within(recency).getByRole("button", { name: /^Chapter / });
      const chapter = link.textContent!.replace("Chapter ", "");
      await user.click(link);
      expect(
        within(inspector()).getByText("Chapter", {
          selector: ".chapter-seq-eyebrow-word",
        }),
      ).toBeInTheDocument();
      expect(saved()).toMatchObject({
        furthestChapterRead: "1.20",
        viewChapter: chapter,
      });
    });
  });

  it("cannot retain chapter detail after the spoiler ceiling is lowered past it", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 2 — Bob Version 2.0",
      }),
    );
    await user.selectOptions(dockReadThrough(), "1.1");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );

    expect(
      await screen.findByText(
        "Selection cleared because the object is not eligible in this view.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Select a map marker or browser item to inspect its reader-safe details.",
      ),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("complementary", { name: "Object inspector" }),
      ).queryByText("Book 1 · We Are Legion (We are Bob)"),
    ).not.toBeInTheDocument();
  });

  it("uses the shared chapter inspector in compact layout and returns focus on Escape", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 1199px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.1",
        viewChapter: "1.1",
        displayDate: "2016",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", {
        name: "Book 1, 1 — Bob Version 1.0",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(
      within(dialog).getByRole("heading", {
        name: "Bob Version 1.0",
      }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    // Compact panels are opened from the menu, so focus returns to it.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus(),
    );
    // Escape fully dismisses the card (BOB-20261116-ZBZF9F), so there is no
    // selection left to inspect.
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(
      within(screen.getByRole("dialog", { name: "Menu" })).queryByRole(
        "button",
        { name: "Inspect selection" },
      ),
    ).not.toBeInTheDocument();
  });

  const seedDateProgress = () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133-06-24",
        mode: "date",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  };
  const dateDot = (date: string, sources: string) =>
    screen.getByRole("button", {
      name: `Story state 1 of 1 · ${date} · revealed in ${sources}`,
    });

  it("replaces details with the exact Date context without changing non-empty inspector history or progress", async () => {
    seedDateProgress();
    const user = userEvent.setup();
    render(<App />);
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(within(inspector).getByRole("button", { name: "Sol" }));
    await user.click(within(inspector).getByRole("button", { name: "Back" }));
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "Forward" }),
    ).toBeEnabled();

    await user.click(dateDot("24 June 2133", "Chapter 1.2"));
    expect(within(inspector).getByText("Date context")).toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", {
        name: "24 June 2133",
      }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByText("Chapter 1.2", { exact: true }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", { name: "Activity at this date" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).queryByRole("navigation", {
        name: "Inspector history",
      }),
    ).not.toBeInTheDocument();
    expect(dockReadThrough()).toHaveValue("1.2");

    // Dismiss without selecting an object: both the current entry and the
    // existing forward branch must survive, not merely an empty history.
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "Back" }),
    ).toBeDisabled();
    expect(
      within(inspector).getByRole("button", { name: "Forward" }),
    ).toBeEnabled();
    await user.click(
      within(inspector).getByRole("button", { name: "Forward" }),
    );
    expect(
      within(inspector).getByRole("heading", { name: "Sol" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "Forward" }),
    ).toBeDisabled();
    await user.click(within(inspector).getByRole("button", { name: "Back" }));

    await user.click(dateDot("2016", "Chapters 1.1, 1.2"));
    expect(
      within(inspector).getByRole("heading", { name: "2016" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByText("Chapter 1.1 · Chapter 1.2", { exact: true }),
    ).toBeInTheDocument();
    expect(
      within(inspector).queryByRole("heading", {
        name: "24 June 2133",
      }),
    ).not.toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
    ).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
      displayDate: "2016",
      mode: "date",
    });
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    expect(
      within(inspector).queryByText("Date context"),
    ).not.toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "Back" }),
    ).toBeDisabled();
    expect(
      within(inspector).getByRole("button", { name: "Forward" }),
    ).toBeDisabled();
    expect(dockReadThrough()).toHaveValue("1.2");
  });

  it("opens and reopens standalone Date context in the compact inspector", async () => {
    seedDateProgress();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 1199px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(
      screen.queryByRole("button", { name: "Inspect selection" }),
    ).not.toBeInTheDocument();
    // The menu has no timeline panel any more: the As-of picker's Inspect ›
    // opens the Date context card (BOB-20261202-XXR0DP).
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByRole("button", { name: "As of 24 Jun 2133. Change" }),
    );
    await user.click(
      within(screen.getByRole("dialog", { name: "As of" })).getByRole(
        "button",
        { name: "Inspect 24 June 2133" },
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    const inspector = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(within(inspector).getByText("Date context")).toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", {
        name: "24 June 2133",
      }),
    ).toBeInTheDocument();
    expect(
      within(inspector).queryByRole("navigation", {
        name: "Inspector history",
      }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    const menu = screen.getByRole("button", { name: "Menu" });
    await waitFor(() => expect(menu).toHaveFocus());
    await user.click(menu);
    await user.click(screen.getByRole("button", { name: "Inspect selection" }));
    expect(
      within(screen.getByRole("dialog", { name: "Selected object" })).getByText(
        "Date context",
      ),
    ).toBeInTheDocument();
  });

  it("clears Date context and retained selection/history when the map deselects", async () => {
    seedDateProgress();
    dateContextMapHarness.stubStarMap = true;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((
      type: string,
    ) =>
      type === "webgl" || type === "webgl2"
        ? ({} as RenderingContext)
        : null) as typeof HTMLCanvasElement.prototype.getContext);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("star-map-deselect");
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(within(inspector).getByRole("button", { name: "Sol" }));
    expect(
      within(inspector).getByRole("button", { name: "Back" }),
    ).toBeEnabled();
    await user.click(dateDot("24 June 2133", "Chapter 1.2"));
    expect(within(inspector).getByText("Date context")).toBeInTheDocument();
    await user.click(screen.getByTestId("star-map-deselect"));
    expect(
      within(inspector).queryByText("Date context"),
    ).not.toBeInTheDocument();
    expect(
      within(inspector).getByText(
        "Select a map marker or browser item to inspect its reader-safe details.",
      ),
    ).toBeInTheDocument();
    expect(
      within(inspector).queryByRole("navigation", {
        name: "Inspector history",
      }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    expect(
      within(inspector).getByRole("button", { name: "Back" }),
    ).toBeDisabled();
    expect(
      within(inspector).getByRole("button", { name: "Forward" }),
    ).toBeDisabled();
    expect(dockReadThrough()).toHaveValue("1.2");
  });

  it("does not persist active Date context on reload or resurrect it after Date-mode exit", async () => {
    seedDateProgress();
    const user = userEvent.setup();
    const view = render(<App />);
    await user.click(dateDot("2016", "Chapters 1.1, 1.2"));
    expect(screen.getByRole("heading", { name: "2016" })).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
    ).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
      displayDate: "2016",
      mode: "date",
    });
    // Reload while the Date context is still active, not after dismissing it.
    view.unmount();
    render(<App />);
    expect(screen.getByRole("button", { name: "Date mode" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(dateDot("2016", "Chapters 1.1, 1.2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText("Date context")).not.toBeInTheDocument();
    await user.click(dateDot("2016", "Chapters 1.1, 1.2"));
    expect(screen.getByText("Date context")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Chapter mode" }));
    expect(screen.queryByText("Date context")).not.toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
    ).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
      displayDate: "2133-06-24",
      mode: "chapter",
    });
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(screen.queryByText("Date context")).not.toBeInTheDocument();
    await user.click(dateDot("24 June 2133", "Chapter 1.2"));
    await user.click(screen.getByRole("button", { name: "Chapter mode" }));
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(dateDot("24 June 2133", "Chapter 1.2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText("Date context")).not.toBeInTheDocument();
    expect(dockReadThrough()).toHaveValue("1.2");
    // Local observation (piotr, isolated vitest, Book 3 through 3.70): 1.1s.
    // Two App mounts plus Date-mode transitions scale with the corpus; 15s
    // leaves headroom under load through about 3.76. Assertions unchanged.
  }, 15_000);

  it("generates at most one world for zero-state and date-mode transitions", async () => {
    const generate = vi.spyOn(narrativeModel, "generateNarrativeWorld");
    const user = userEvent.setup();
    render(<App />);
    let expectedCalls = generate.mock.calls.length;

    await user.selectOptions(dockReadThrough(), "1.2");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );
    expect(generate).toHaveBeenCalledTimes(++expectedCalls);

    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Date mode" }));
    expect(generate).toHaveBeenCalledTimes(++expectedCalls);

    await user.click(screen.getByRole("button", { name: "Chapter mode" }));
    expect(generate).toHaveBeenCalledTimes(++expectedCalls);

    await user.selectOptions(screen.getByLabelText("As of"), "");
    expect(generate).toHaveBeenCalledTimes(expectedCalls + 1);
    expect(narrativeRuntimePreparationCount()).toBe(1);
    // Local observation (piotr, isolated vitest, Book 3 through 3.70): 1.1s.
    // Date-mode transitions each generate a world; 15s leaves headroom under
    // load through about 3.76. Assertions unchanged.
  }, 15_000);

  it("keeps DOM navigation available when astronomy coverage is missing", () => {
    vi.spyOn(narrativeMap, "projectNarrativeMap").mockReturnValueOnce({
      knownSystemIds: new Set(),
      missingAstronomySystemIds: new Set(["missing-anchor"]),
      narrativeSystemIdsByAstronomyId: new Map(),
      activeSystemIds: new Set(),
      systemStatuses: new Map(),
      contextSystems: [],
      astronomySearchAliasesByNarrativeId: new Map(),
    });

    render(<App />);

    expect(
      screen.getByRole("heading", { name: "Astronomy coverage unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/missing-anchor/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Solar System" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Select a map marker or browser item to inspect its reader-safe details.",
      ),
    ).toBeInTheDocument();
  });

  it("uses fixed light-year presentation without unit or measurement controls", () => {
    render(<App />);
    expect(screen.queryByLabelText("Distance unit")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "pc" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "ly" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("map-scale-label")).toHaveTextContent("ly");
    expect(
      screen.queryByRole("button", { name: "Measure" }),
    ).not.toBeInTheDocument();
  });

  it("exposes the accessible text-only backdrop credit from the astronomy notice", async () => {
    const user = userEvent.setup();
    render(<App />);
    const chip = screen.getByRole("button", {
      name: /^Astronomy data credits:\s*NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC$/,
    });
    expect(chip).toHaveAttribute("aria-expanded", "false");
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("link", {
        name: /Astronomy backdrop: NASA\/Goddard Space Flight Center/i,
      }),
    ).toHaveAttribute("href", "https://svs.gsfc.nasa.gov/4851/");
  });

  it("uses SVG type icons on group headings and SVG bullets on object rows", () => {
    const { container } = render(<App />);
    expect(
      container.querySelector(
        'svg.group-type-icon[data-icon-type="star-systems"]',
      ),
    ).toBeInTheDocument();
    expect(
      container.querySelector(
        'svg.group-type-icon[data-icon-type="other-locations"]',
      ),
    ).toBeInTheDocument();
    expect(
      container.querySelector("svg[data-item-bullet]"),
    ).toBeInTheDocument();
    const humanRow = screen.getByRole("button", { name: "Human" });
    expect(humanRow.querySelector("[data-species-item-bullet]")).toHaveStyle({
      backgroundColor: "#4DD9FF",
    });
    expect(
      humanRow.querySelector("[data-item-bullet]"),
    ).not.toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Solar System" })
        .querySelector("[data-item-bullet]"),
    ).toBeInTheDocument();
  });

  it("temporarily expands search matches without overwriting saved collapse state", async () => {
    const user = userEvent.setup();
    render(<App />);
    const group = screen.getByRole("button", {
      name: /Other Locations, 31 visible/,
    });
    await user.click(group);
    expect(group).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("button", { name: "Earth" }),
    ).not.toBeInTheDocument();

    const search = screen.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await user.type(search, "earth");
    expect(group).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Earth" })).toBeInTheDocument();
    await user.clear(search);
    expect(group).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(
        JSON.parse(
          window.localStorage.getItem("bobiverse.app-state.v2") ?? "{}",
        ).browserGroups["other-locations"],
      ).toBe(false),
    );
  });

  it("exposes only in-context astronomy through a nonempty search and labels it as non-narrative", async () => {
    const user = userEvent.setup();
    render(<App />);
    const search = screen.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await user.type(search, "proxima centauri");
    expect(screen.getByText("Nearby astronomy")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Alpha Centauri/ }),
    ).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "HD 128620");
    await user.click(screen.getByRole("button", { name: /Alpha Centauri/ }));
    expect(
      screen.getByText("Not story-known at this view"),
    ).toBeInTheDocument();
    await user.clear(search);
    expect(screen.queryByText("Nearby astronomy")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Alpha Centauri" }),
    ).toBeInTheDocument();
  });

  it("shows last-seen details, then keeps the card open before the character exists (rule (g))", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(dockReadThrough(), "1.2");
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );

    const characters = screen
      .getByRole("button", { name: /Characters, 3 visible/ })
      .getAttribute("aria-controls");
    const characterList = document.getElementById(characters!);
    await user.click(
      within(characterList!).getByRole("button", { name: /^BobActive/ }),
    );
    const inspector = screen.getByRole("complementary", {
      name: "Object inspector",
    });
    expect(within(inspector).getByText("Last seen")).toBeInTheDocument();
    expect(
      within(inspector).getByRole("button", { name: "New Handeltown" }),
    ).toBeInTheDocument();

    // Bob is read (Read through 1.2) but does not exist yet at 1.1's soft
    // ceiling: the card stays open with no state as of 1.1
    // (BOB-20261120-73F83F).
    await user.selectOptions(screen.getByLabelText("As of"), "1.1");
    expect(
      await within(inspector).findByText("as of Chapter 1.1"),
    ).toBeInTheDocument();
    expect(
      within(inspector).getByRole("heading", { name: "Bob" }),
    ).toBeInTheDocument();
    expect(within(inspector).getByText("No known state")).toBeInTheDocument();
    expect(within(inspector).queryByText("Last seen")).toBeNull();
    expect(
      screen.queryByText(
        "Selection cleared because the object is not eligible in this view.",
      ),
    ).toBeNull();
  });
  it("confirms a top-bar Read through choice before revealing and keeps the dock in step", async () => {
    const user = userEvent.setup();
    render(<App />);
    const topbar = () => document.getElementById("topbar-read-through")!;
    expect(topbar()).toHaveAccessibleName("Read through, Pre-book zero state");
    await user.click(topbar());
    const shell = document.querySelector("main.app-shell")!;
    expect(shell).toHaveAttribute("inert");
    await user.click(
      within(screen.getByRole("dialog", { name: "Read through" })).getByRole(
        "radio",
        { name: "Book 1 · Chapter 1" },
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "Read through" }),
    ).not.toBeInTheDocument();
    expect(shell).not.toHaveAttribute("inert");
    const confirmation = screen.getByRole("dialog", {
      name: "Confirm read progress",
    });
    expect(
      within(confirmation).getByRole("button", {
        name: "Confirm read through",
      }),
    ).toHaveFocus();
    expect(dockReadThrough()).toHaveValue("");
    expect(topbar()).toHaveAccessibleName("Read through, Pre-book zero state");
    await user.click(
      within(confirmation).getByRole("button", { name: "Cancel" }),
    );
    expect(topbar()).toHaveAccessibleName("Read through, Pre-book zero state");
    expect(dockReadThrough()).toHaveValue("");
    await waitFor(() => expect(topbar()).toHaveFocus());

    await user.click(topbar());
    await user.click(screen.getByRole("radio", { name: "Book 1 · Chapter 1" }));
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );
    expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 1");
    expect(topbar()).toHaveTextContent("1 · Ch 1");
    expect(dockReadThrough()).toHaveValue("1.1");
    expect(
      screen.queryByRole("dialog", { name: "Confirm read progress" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(topbar()).toHaveFocus());

    // Returning to the pre-book zero state is confirmed the same way.
    await user.click(topbar());
    await user.click(
      screen.getByRole("radio", { name: "Pre-book zero state" }),
    );
    expect(
      screen.getByText(
        "Return to the pre-book zero state? This hides every chapter-derived fact.",
      ),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Confirm read through" }),
    );
    expect(topbar()).toHaveAccessibleName("Read through, Pre-book zero state");
    expect(dockReadThrough()).toHaveValue("");
  });

  it("opens compact commands from the menu drawer and returns focus to the menu", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    // Initial focus is the panel itself, not the X (no ring on a touch tap).
    expect(drawer).toHaveFocus();
    expect(drawer).toHaveAttribute("tabindex", "-1");
    expect(
      within(drawer).getByRole("button", { name: "Close" }),
    ).not.toHaveFocus();
    expect(within(drawer).queryByLabelText("As of")).not.toBeInTheDocument();
    for (const name of ["Search", "Reset view"]) {
      expect(within(drawer).getByRole("button", { name })).toBeEnabled();
    }
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());

    await user.click(menu);
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Search" })).toHaveFocus();
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(menu).toHaveFocus());

    await user.click(menu);
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(document.querySelector(".compact-panel-backdrop")!);
    expect(
      screen.queryByRole("dialog", { name: "Search" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());

    await user.click(menu);
    await user.click(
      within(screen.getByRole("dialog", { name: "Menu" })).getByRole("button", {
        name: "Reset view",
      }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it("moves focus into and out of the compact panels in the commit, not on a timer, and keeps Tab inside them", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const menu = screen.getByRole("button", { name: "Menu" });

    // Opening: the dialog itself holds focus as soon as the click is
    // processed, with no waiting on a timer.
    await user.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(drawer).toHaveFocus();
    const close = within(drawer).getByRole("button", { name: "Close" });
    const buttons = within(drawer).getAllByRole("button");
    // Tab from the container reaches the first control, the X.
    await user.tab();
    expect(close).toHaveFocus();
    // Shift+Tab from the container wraps to the last control rather than
    // leaving the dialog backwards.
    drawer.focus();
    await user.tab({ shift: true });
    // The last control is now the credits link after the menu rows.
    expect(buttons.at(-1)).not.toHaveFocus();
    expect(
      within(drawer).getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();

    // Closing with the X returns focus to Menu in the same commit.
    await user.click(close);
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    expect(menu).toHaveFocus();

    // Escape returns it too.
    await user.click(menu);
    expect(screen.getByRole("dialog", { name: "Menu" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(menu).toHaveFocus();

    // Search: the dialog itself is focused (no on-screen keyboard is forced
    // up); Menu > Search moves focus to the Search dialog.
    await user.click(menu);
    await user.click(screen.getByRole("button", { name: "Search" }));
    const search = screen.getByRole("dialog", { name: "Search" });
    expect(search).toHaveFocus();
    await user.tab();
    expect(within(search).getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("closes the compact detail window with an X icon beside its history controls", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const menu = screen.getByRole("button", { name: "Menu" });
    await user.click(menu);
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "Search" })).getByRole(
        "button",
        { name: /^Solar System(?:Active)?$/ },
      ),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    const close = within(dialog).getByRole("button", { name: "Close" });
    // The sheet itself takes initial focus, not the X.
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute("tabindex", "-1");
    expect(close).not.toHaveFocus();
    // An icon, not the old text button.
    expect(close).not.toHaveTextContent("Close");
    expect(close.querySelector("svg.close-icon")).toBeInTheDocument();
    // One history control, in the header row with the close icon.
    const header = dialog.querySelector<HTMLElement>(".compact-panel-header")!;
    expect(header).toContainElement(close);
    expect(
      within(dialog).getAllByRole("navigation", { name: "Inspector history" }),
    ).toHaveLength(1);
    expect(
      within(header).getByRole("button", { name: "Back" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: "Forward" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Enter system" }),
    ).not.toBeInTheDocument();

    // DOM order matches the visual order (history, trail, X), so Tab and
    // Shift+Tab follow the row; the X still takes initial focus.
    expect(header.lastElementChild).toBe(close);

    await user.click(close);
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it("shows the compact detail as a non-modal snap sheet with grabber controls", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "Search" })).getByRole(
        "button",
        { name: /^Solar System(?:Active)?$/ },
      ),
    );
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    // Opened from the browser: half height, map still usable (no backdrop,
    // not modal).
    expect(sheet).toHaveAttribute("data-snap", "half");
    expect(sheet).toHaveAttribute("aria-modal", "false");
    expect(sheet).toHaveClass("detail-sheet");
    expect(document.querySelector(".compact-panel-backdrop")).toBeNull();

    await user.click(
      within(sheet).getByRole("button", { name: "Expand details" }),
    );
    expect(sheet).toHaveAttribute("data-snap", "full");
    await user.click(
      within(sheet).getByRole("button", { name: "Collapse details" }),
    );
    expect(sheet).toHaveAttribute("data-snap", "peek");
    within(sheet).getByRole("button", { name: "Expand details" }).focus();
    await user.keyboard("{ArrowUp}");
    expect(sheet).toHaveAttribute("data-snap", "half");
    // The grabber is the sheet's first control; Shift+Tab wraps inside the
    // sheet, so focus never disappears behind it.
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(
      within(sheet).getByRole("button", { name: "Expand details" }),
    );

    // Following a relationship keeps the chosen height.
    await user.click(
      within(sheet).getByRole("button", { name: "Expand details" }),
    );
    expect(sheet).toHaveAttribute("data-snap", "full");
    await user.click(
      within(sheet.querySelector<HTMLElement>(".sheet-body")!).getByRole(
        "button",
        { name: "Sol" },
      ),
    );
    expect(
      within(sheet).getByRole("heading", { name: "Sol" }),
    ).toBeInTheDocument();
    expect(sheet).toHaveAttribute("data-snap", "full");
  });

  it("opens the sheet at peek for a map tap and closes it on an empty map tap", async () => {
    dateContextMapHarness.stubStarMap = true;
    vi.stubGlobal("matchMedia", compactMatchMedia);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as RenderingContext,
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByTestId("star-map-select-sol"));
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(sheet).toHaveAttribute("data-snap", "peek");
    expect(
      within(sheet).getByRole("heading", { name: "Solar System" }),
    ).toBeInTheDocument();
    // The map stays interactive while the sheet is open.
    await user.click(screen.getByTestId("star-map-deselect"));
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Selection cleared.");
  });

  it("shows a real parent breadcrumb in the sheet header that navigates and updates", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Search" }));
    const browser = screen.getByRole("dialog", { name: "Search" });
    await user.type(
      within(browser).getByRole("searchbox", {
        name: "Search visible objects",
      }),
      "Earth",
    );
    await user.click(within(browser).getByRole("button", { name: /^Earth/ }));
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    const header = sheet.querySelector<HTMLElement>(".compact-panel-header")!;
    let trail = within(header).getByRole("navigation", {
      name: "Object trail",
    });
    expect(trail).toHaveTextContent("Solar System›Sol›Earth");
    expect(within(trail).getByText("Earth")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(trail).queryByRole("button", { name: "Earth" }),
    ).not.toBeInTheDocument();

    // A crumb navigates like a relationship link and joins the history.
    await user.click(within(trail).getByRole("button", { name: "Sol" }));
    expect(
      within(sheet).getByRole("heading", { name: "Sol" }),
    ).toBeInTheDocument();
    trail = within(header).getByRole("navigation", { name: "Object trail" });
    expect(trail).toHaveTextContent("Solar System›Sol");
    expect(within(trail).getByText("Sol")).toHaveAttribute(
      "aria-current",
      "page",
    );
    const back = within(header).getByRole("button", { name: "Back" });
    expect(back).toBeEnabled();
    await user.click(back);
    expect(
      within(sheet).getByRole("heading", { name: "Earth" }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("navigation", { name: "Object trail" }),
    ).toHaveTextContent("Solar System›Sol›Earth");
    expect(
      within(header).getByRole("button", { name: "Forward" }),
    ).toBeEnabled();
  });

  it("walks the compact object trail from the merged Epsilon Eridani system to a child", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.61",
        viewChapter: "1.61",
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Search" }));
    const browser = screen.getByRole("dialog", { name: "Search" });
    await user.type(
      within(browser).getByRole("searchbox", {
        name: "Search visible objects",
      }),
      "Epsilon Eridani",
    );
    const systemHits = within(browser).getAllByRole("button", {
      name: /^Epsilon Eridani(?! One)/,
    });
    await user.click(systemHits[0]);
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(sheet.querySelector(".entity-kind")).toHaveTextContent(
      "star system",
    );
    const header = sheet.querySelector<HTMLElement>(".compact-panel-header")!;
    let trail = within(header).getByRole("navigation", {
      name: "Object trail",
    });
    expect(within(trail).getByText("Epsilon Eridani")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(trail).queryByRole("button")).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole("button", { name: "Epsilon Eridani (star)" }),
    ).not.toBeInTheDocument();
    expect(
      within(sheet).getByRole("button", { name: "Bill's skunkworks" }),
    ).toBeInTheDocument();

    await user.click(
      within(sheet).getByRole("button", { name: "Epsilon Eridani One" }),
    );
    expect(sheet.querySelector(".entity-kind")).toHaveTextContent("planet");
    trail = within(header).getByRole("navigation", { name: "Object trail" });
    expect(trail).toHaveTextContent("Epsilon Eridani›Epsilon Eridani One");
    expect(within(trail).getByText("Epsilon Eridani One")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(trail).getByRole("button", { name: "Epsilon Eridani" }),
    ).toBeInTheDocument();
  });

  it("opens About from the desktop title link and returns focus to it", async () => {
    const user = userEvent.setup();
    render(<App />);
    const link = within(document.querySelector(".topbar-title")!).getByRole(
      "button",
      { name: "What is this?" },
    );
    expect(link).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(link);
    const dialog = screen.getByRole("dialog", { name: "What is this?" });
    expect(dialog).toHaveFocus();
    expect(document.querySelector("main.app-shell")).toHaveAttribute("inert");
    expect(dialog.closest("main")).toBeNull();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector("main.app-shell")).not.toHaveAttribute(
      "inert",
    );
    await waitFor(() => expect(link).toHaveFocus());

    await user.click(link);
    await user.click(
      within(screen.getByRole("dialog", { name: "What is this?" })).getByRole(
        "button",
        { name: "Close" },
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(link).toHaveFocus());

    await user.click(link);
    await user.click(document.querySelector(".about-backdrop")!);
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(link).toHaveFocus());
  });

  it("opens About as the last compact menu row and returns focus to the menu", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const menu = screen.getByRole("button", { name: "Menu" });
    await user.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    const rows = within(drawer).getAllByRole("button");
    const about = rows[rows.length - 1]!;
    expect(about).toHaveAccessibleName("What is this?");
    expect(about).toHaveClass("menu-about");
    await user.click(about);
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    const dialog = screen.getByRole("dialog", { name: "What is this?" });
    expect(dialog).toHaveFocus();
    await user.click(document.querySelector(".about-backdrop")!);
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());

    await user.click(menu);
    await user.click(
      within(screen.getByRole("dialog", { name: "Menu" })).getByRole("button", {
        name: "What is this?",
      }),
    );
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Menu" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(menu).toHaveFocus());
  });

  const storeChapter = (chapter: string) =>
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: chapter,
        viewChapter: chapter,
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  const openDesktopAbout = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      within(document.querySelector(".topbar-title")!).getByRole("button", {
        name: "What is this?",
      }),
    );
    return screen.getByRole("dialog", { name: "What is this?" });
  };

  it("keeps the About caption's GUPPI as plain text in zero state", async () => {
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openDesktopAbout(user);
    expect(dialog.querySelector("figcaption")?.textContent).toBe(
      "GUPPI, or Admiral Ackbar",
    );
    expect(
      within(dialog).queryByRole("button", { name: "GUPPI" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("link", { name: "GUPPI" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the About caption's GUPPI as plain text before GUPPI is known", async () => {
    // GUPPI is introduced in Chapter 1.2.
    storeChapter("1.1");
    const user = userEvent.setup();
    render(<App />);
    expect(
      screen.queryByRole("heading", { name: "GUPPI interface" }),
    ).not.toBeInTheDocument();
    const dialog = await openDesktopAbout(user);
    expect(dialog.querySelector("figcaption")?.textContent).toBe(
      "GUPPI, or Admiral Ackbar",
    );
    expect(
      within(dialog).queryByRole("button", { name: "GUPPI" }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByText(/^GUPPI/));
    expect(
      screen.getByRole("dialog", { name: "What is this?" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "GUPPI interface" }),
    ).not.toBeInTheDocument();
  });

  it("opens GUPPI's card from the About caption once GUPPI is known", async () => {
    storeChapter("1.2");
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openDesktopAbout(user);
    await user.click(within(dialog).getByRole("button", { name: "GUPPI" }));
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "GUPPI interface" }),
    ).toHaveAttribute("id", "desktop-object-details-heading");
    expect(screen.getByRole("status")).toHaveTextContent(
      "GUPPI interface selected.",
    );
    await waitFor(() =>
      expect(
        within(document.querySelector(".topbar-title")!).getByRole("button", {
          name: "What is this?",
        }),
      ).toHaveFocus(),
    );
  });

  it("opens GUPPI's card in the compact detail sheet from the About caption", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    storeChapter("1.2");
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "Menu" })).getByRole("button", {
        name: "What is this?",
      }),
    );
    const about = screen.getByRole("dialog", { name: "What is this?" });
    await user.click(within(about).getByRole("button", { name: "GUPPI" }));
    expect(
      screen.queryByRole("dialog", { name: "What is this?" }),
    ).not.toBeInTheDocument();
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(
      within(sheet).getByRole("heading", { level: 2, name: "GUPPI interface" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(sheet).toHaveFocus());
  });

  it("has no As of select, mode toggle or timeline panel in the compact menu, in either mode", async () => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const expectSlimMenu = () => {
      const drawer = screen.getByRole("dialog", { name: "Menu" });
      expect(within(drawer).queryByLabelText("As of")).not.toBeInTheDocument();
      expect(document.getElementById("menu-knowledge-through")).toBeNull();
      for (const name of ["Chapter mode", "Date mode", "Timeline and progress"])
        expect(
          within(drawer).queryByRole("button", { name }),
        ).not.toBeInTheDocument();
      expect(
        within(drawer)
          .getAllByRole("button")
          .map((button) => button.textContent?.trim()),
      ).toEqual(["", "Search", "Reset view", "What’s new", "What is this?"]);
      expect(document.querySelector(".mobile-panel .timeline-dock")).toBeNull();
    };
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expectSlimMenu();
    await user.keyboard("{Escape}");
    // Date mode now comes from the As-of picker's Story dates tab.
    await user.click(
      screen.getByRole("button", { name: "As of Chapter 1.2. Change" }),
    );
    const picker = screen.getByRole("dialog", { name: "As of" });
    await user.click(within(picker).getByRole("tab", { name: "Story dates" }));
    await user.click(within(picker).getAllByRole("radio")[0]!);
    expect(
      screen.getByRole("button", { name: /^As of .*\d{4}\. Change$/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expectSlimMenu();
  });

  describe("read-through drives the view (BOB-20261114-CTS3FN)", () => {
    const storeProgress = (progress: Record<string, unknown>) =>
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({ timelineZoom: 1, timelinePan: 0, ...progress }),
      );
    const dockKnowledge = () =>
      screen.getByLabelText("As of", {
        selector: "#desktop-knowledge-through",
      });
    const topbar = () => document.getElementById("topbar-read-through")!;
    const pickInTopbar = async (
      user: ReturnType<typeof userEvent.setup>,
      name: string,
    ) => {
      await user.click(topbar());
      await user.click(
        within(screen.getByRole("dialog", { name: "Read through" })).getByRole(
          "radio",
          { name },
        ),
      );
    };
    const expectChapterView = (chapter: string) => {
      expect(
        screen.getAllByText(`As of Chapter ${chapter}`).length,
      ).toBeGreaterThan(0);
      expect(
        screen.getByRole("button", { name: "Chapter mode" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(dockKnowledge()).toHaveValue(chapter);
    };

    it("moves the view forward to a later confirmed chapter from an earlier knowledge view", async () => {
      storeProgress({
        furthestChapterRead: "1.2",
        viewChapter: "1.1",
        displayDate: "2133",
        mode: "chapter",
      });
      const user = userEvent.setup();
      render(<App />);
      expectChapterView("1.1");
      await pickInTopbar(user, "Book 1 · Chapter 3");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 3");
      expect(dockReadThrough()).toHaveValue("1.3");
      expectChapterView("1.3");
    });

    it("moves the view back and lowers the ceiling from Date mode in the dock", async () => {
      storeProgress({
        furthestChapterRead: "1.3",
        viewChapter: "1.3",
        displayDate: "2133",
        mode: "date",
      });
      const user = userEvent.setup();
      render(<App />);
      expect(screen.getByRole("button", { name: "Date mode" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await user.selectOptions(dockReadThrough(), "1.2");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 2");
      expectChapterView("1.2");
      const options = Array.from(
        dockKnowledge().querySelectorAll("option"),
        (option) => option.value,
      );
      expect(options).toEqual(["", "1.1", "1.2"]);
    });

    it("leaves the zero-state knowledge view for the confirmed chapter", async () => {
      storeProgress({
        furthestChapterRead: "1.3",
        viewChapter: null,
        displayDate: null,
        mode: "chapter",
      });
      const user = userEvent.setup();
      render(<App />);
      expect(screen.getAllByText("Pre-book zero state").length).toBeGreaterThan(
        0,
      );
      await pickInTopbar(user, "Book 1 · Chapter 1");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 1");
      expectChapterView("1.1");
    });

    it("leaves progress and the view unchanged on Cancel", async () => {
      storeProgress({
        furthestChapterRead: "1.2",
        viewChapter: "1.1",
        displayDate: "2133",
        mode: "chapter",
      });
      const user = userEvent.setup();
      render(<App />);
      await pickInTopbar(user, "Book 1 · Chapter 3");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 2");
      expectChapterView("1.1");
    });

    it("keeps the dock As of select able to look back without lowering the ceiling", async () => {
      storeProgress({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
      });
      const user = userEvent.setup();
      render(<App />);
      await user.selectOptions(dockKnowledge(), "1.1");
      expectChapterView("1.1");
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 2");
      expect(dockReadThrough()).toHaveValue("1.2");
    });

    it("labels the soft ceiling with As of in both views (T6, BOB-20261120-RQSMDX)", async () => {
      storeProgress({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133",
        mode: "chapter",
      });
      const user = userEvent.setup();
      render(<App />);
      const badge = document.querySelector<HTMLElement>(
        ".map-narrative-badge",
      )!;
      const status = document.querySelector<HTMLElement>(".view-status")!;
      expect(badge).toHaveTextContent(/^As of Chapter 1\.2\b/);
      expect(status).toHaveTextContent(/^As of Chapter 1\.2$/);
      expect(
        within(badge).getByRole("button", { name: /^Chapter 1\.2\b/ }),
      ).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "As of" })).toBe(
        dockKnowledge(),
      );
      expect(document.body).not.toHaveTextContent(/Knowledge through/i);

      await user.click(screen.getByRole("button", { name: "Date mode" }));
      expect(badge).toHaveTextContent(/^As of (?!Chapter )[^·]*\d{4}$/);
      expect(badge).not.toHaveTextContent(/Chapter/);
      expect(within(badge).queryByRole("button")).not.toBeInTheDocument();
      expect(status.textContent).toBe(badge.textContent);
      expect(document.body).not.toHaveTextContent(/Knowledge through/i);
    });

    it("shows the chapter picked in the compact top bar", async () => {
      storeProgress({
        furthestChapterRead: "1.2",
        viewChapter: "1.1",
        displayDate: "2133",
        mode: "chapter",
      });
      vi.stubGlobal("matchMedia", compactMatchMedia);
      const user = userEvent.setup();
      render(<App />);
      await pickInTopbar(user, "Book 1 · Chapter 3");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      expect(topbar()).toHaveAccessibleName("Read through, Book 1 Chapter 3");
      expectChapterView("1.3");
    });
  });

  it("opens Search from the compact map pill and returns focus to the pill", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const map = screen.getByRole("region", {
      name: "Interactive three dimensional nearby stellar-system map",
    });
    const pill = within(map).getByRole("button", { name: "Search" });
    expect(pill.querySelector("svg.search-icon")).toBeInTheDocument();
    expect(pill).toHaveTextContent("Search");
    expect(pill).toHaveAttribute("aria-expanded", "false");
    await user.click(pill);
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
    expect(pill).not.toBeVisible();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Search" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(pill).toHaveFocus());

    await user.click(pill);
    await user.click(document.querySelector(".compact-panel-backdrop")!);
    expect(
      screen.queryByRole("dialog", { name: "Search" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(pill).toHaveFocus());
  });

  it("puts Reset view on the map as one labelled icon control", async () => {
    featureFlags.enterSystem = true;
    const user = userEvent.setup();
    render(<App />);
    const map = screen.getByRole("region", {
      name: "Interactive three dimensional nearby stellar-system map",
    });
    const reset = within(map).getByRole("button", { name: "Reset view" });
    expect(reset).toBeEnabled();
    expect(reset.querySelector("svg.reset-view-icon")).toBeInTheDocument();
    expect(reset).not.toHaveTextContent("Reset view");
    expect(screen.getAllByRole("button", { name: "Reset view" })).toHaveLength(
      1,
    );
    expect(
      within(document.querySelector<HTMLElement>(".topbar")!).queryByRole(
        "button",
        {
          name: "Reset view",
        },
      ),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /^Solar System(?:Active)?$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Enter system" }));
    expect(reset).toBeDisabled();
  });

  it("puts Map layers under Reset view, persists Bob exploration and announces it (PDM-33)", async () => {
    const user = userEvent.setup();
    render(<App />);
    const map = screen.getByRole("region", {
      name: "Interactive three dimensional nearby stellar-system map",
    });
    const controls = map.querySelector<HTMLElement>(".map-controls")!;
    const buttons = within(controls).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Reset view",
      "Map layers",
    ]);
    const before = JSON.parse(
      window.localStorage.getItem("bobiverse.app-state.v2") ?? "{}",
    ) as Record<string, unknown>;
    await user.click(
      within(controls).getByRole("button", { name: "Map layers" }),
    );
    await user.click(screen.getByRole("switch", { name: "Bob exploration" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Bob exploration shown.",
    );
    const stored = JSON.parse(
      window.localStorage.getItem("bobiverse.app-state.v2")!,
    ) as Record<string, unknown>;
    expect(stored.mapLayers).toEqual({ bobTravels: true });
    expect(stored.furthestChapterRead ?? null).toBe(
      before.furthestChapterRead ?? null,
    );
    expect(stored.viewChapter ?? null).toBe(before.viewChapter ?? null);
    await user.keyboard("{Escape}");
    expect(
      within(controls).getByRole("button", {
        name: "Map layers, Bob exploration on",
      }),
    ).toHaveFocus();
    cleanup();
    render(<App />);
    expect(
      screen.getByRole("button", { name: "Map layers, Bob exploration on" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Map layers, Bob exploration on" }),
    );
    await user.click(screen.getByRole("switch", { name: "Bob exploration" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Bob exploration hidden.",
    );
    expect(
      window.localStorage.getItem("bobiverse.app-state.v2") ?? "",
    ).not.toContain("mapLayers");
  });

  it("keeps the astronomy credits chip on the desktop map and out of any menu", () => {
    render(<App />);
    expect(
      screen.getByRole("button", {
        name: /^Astronomy data credits:\s*NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC$/,
      }),
    ).toBeInTheDocument();
    expect(
      document.querySelector(".menu-astronomy-credits"),
    ).not.toBeInTheDocument();
  });

  it("moves the astronomy credits off the compact map into the menu", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    expect(document.querySelector(".astronomy-notice")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Astronomy data credits:/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Astronomy data credits" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    const credits = within(drawer).getByRole("region", {
      name: "Astronomy data credits",
    });
    expect(credits).toHaveTextContent(
      /^Astronomy data credits\s*NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC/,
    );
    expect(credits).toHaveTextContent("GCNS · CNS5 · Gaia DR3");
    expect(credits).toHaveTextContent(/mission Gaia/);
    expect(
      within(credits).getByRole("link", {
        name: /Astronomy backdrop: NASA\/Goddard Space Flight Center/i,
      }),
    ).toHaveAttribute("href", "https://svs.gsfc.nasa.gov/4851/");

    // Keyboard: the credits link follows the last menu row.
    within(drawer).getByRole("button", { name: "What is this?" }).focus();
    await user.tab();
    expect(
      within(credits).getByRole("link", { name: /Astronomy backdrop:/i }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus(),
    );
    expect(document.querySelector(".astronomy-notice")).not.toBeInTheDocument();
  });

  it("closes the expanded astronomy notice with Escape and restores focus", async () => {
    const user = userEvent.setup();
    render(<App />);
    const chip = screen.getByRole("button", {
      name: /^Astronomy data credits:\s*NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC$/,
    });
    expect(chip).not.toHaveAttribute("aria-controls");
    await user.click(chip);
    const card = screen.getByRole("region", { name: "Astronomy data credits" });
    expect(chip).toHaveAttribute("aria-controls", card.id);
    expect(card).toHaveTextContent(/mission Gaia/);
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("region", { name: "Astronomy data credits" }),
    ).not.toBeInTheDocument();
    expect(chip).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(chip).toHaveFocus());
  });
  describe("What's new", () => {
    const whatsNew = () =>
      screen.queryByRole("dialog", { name: "What\u2019s new" });
    const storeOldReader = () =>
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.1",
          viewChapter: "1.1",
          displayDate: "2133",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );

    it("does not open for a first visit and records the newest notes", () => {
      window.localStorage.clear();
      render(<App />);
      expect(whatsNew()).not.toBeInTheDocument();
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(
        NEWEST_RELEASE_NOTES_VERSION,
      );
    });

    it("opens for a returning reader with older notes and records them on close", async () => {
      window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "0.0.1");
      storeOldReader();
      const user = userEvent.setup();
      render(<App />);
      const dialog = whatsNew()!;
      expect(dialog).toBeInTheDocument();
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe("0.0.1");
      expect(document.querySelector("main.app-shell")).toHaveAttribute("inert");
      await user.click(within(dialog).getByRole("button", { name: "Close" }));
      expect(whatsNew()).not.toBeInTheDocument();
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(
        NEWEST_RELEASE_NOTES_VERSION,
      );
    });

    it("opens for a returning reader from before What's new existed", () => {
      window.localStorage.removeItem(WHATS_NEW_STORAGE_KEY);
      storeOldReader();
      render(<App />);
      expect(whatsNew()).toBeInTheDocument();
    });

    it("does not open again once the newest notes were seen", () => {
      storeOldReader();
      render(<App />);
      expect(whatsNew()).not.toBeInTheDocument();
    });

    it("opens from the desktop title link and returns focus to it", async () => {
      const user = userEvent.setup();
      render(<App />);
      const link = within(document.querySelector(".topbar-title")!).getByRole(
        "button",
        { name: "What\u2019s new" },
      );
      expect(link).toHaveAttribute("aria-haspopup", "dialog");
      await user.click(link);
      const dialog = whatsNew()!;
      expect(
        within(dialog).getByRole("heading", { name: "Version 0.9.0" }),
      ).toBeInTheDocument();
      await user.keyboard("{Escape}");
      expect(whatsNew()).not.toBeInTheDocument();
      await waitFor(() => expect(link).toHaveFocus());
    });

    it("opens from the compact menu, next to About", async () => {
      vi.stubGlobal("matchMedia", compactMatchMedia);
      const user = userEvent.setup();
      render(<App />);
      const menu = screen.getByRole("button", { name: "Menu" });
      await user.click(menu);
      const drawer = screen.getByRole("dialog", { name: "Menu" });
      const rows = within(drawer).getAllByRole("button");
      expect(rows.at(-2)).toHaveAccessibleName("What\u2019s new");
      expect(rows.at(-1)).toHaveAccessibleName("What is this?");
      await user.click(rows.at(-2)!);
      expect(
        screen.queryByRole("dialog", { name: "Menu" }),
      ).not.toBeInTheDocument();
      const dialog = whatsNew()!;
      expect(dialog).toHaveFocus();
      await user.click(document.querySelector(".about-backdrop")!);
      expect(whatsNew()).not.toBeInTheDocument();
      await waitFor(() => expect(menu).toHaveFocus());
    });

    it("opens About from What is this? in the notes, closing What's new", async () => {
      window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "0.0.1");
      storeOldReader();
      const user = userEvent.setup();
      render(<App />);
      const dialog = whatsNew()!;
      const release = within(dialog).getByRole("region", {
        name: "Version 0.9.0",
      });
      await user.click(
        within(release).getByRole("button", { name: "What is this?" }),
      );
      expect(whatsNew()).not.toBeInTheDocument();
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(
        NEWEST_RELEASE_NOTES_VERSION,
      );
      const about = screen.getByRole("dialog", { name: "What is this?" });
      expect(document.querySelector("main.app-shell")).toHaveAttribute("inert");
      await user.click(within(about).getByRole("button", { name: "Close" }));
      expect(
        screen.queryByRole("dialog", { name: "What is this?" }),
      ).not.toBeInTheDocument();
      expect(whatsNew()).not.toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(document.querySelector(".topbar-title")!).getByRole("button", {
            name: "What is this?",
          }),
        ).toHaveFocus(),
      );
    });

    it("on a phone, What is this? in the notes opens About and returns focus to Menu", async () => {
      vi.stubGlobal("matchMedia", compactMatchMedia);
      const user = userEvent.setup();
      render(<App />);
      const menu = screen.getByRole("button", { name: "Menu" });
      await user.click(menu);
      await user.click(
        within(screen.getByRole("dialog", { name: "Menu" })).getByRole(
          "button",
          { name: "What\u2019s new" },
        ),
      );
      await user.click(
        within(whatsNew()!).getByRole("button", { name: "What is this?" }),
      );
      const about = screen.getByRole("dialog", { name: "What is this?" });
      await user.keyboard("{Escape}");
      expect(about).not.toBeInTheDocument();
      await waitFor(() => expect(menu).toHaveFocus());
    });

    it("keeps Jeeves as plain text until Jeeves is known, then opens his card", async () => {
      // Jeeves is introduced in Chapter 1.13.
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.12",
          viewChapter: "1.12",
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const user = userEvent.setup();
      const { unmount } = render(<App />);
      const link = within(document.querySelector(".topbar-title")!).getByRole(
        "button",
        { name: "What\u2019s new" },
      );
      await user.click(link);
      let dialog = whatsNew()!;
      expect(
        within(dialog).queryByRole("button", { name: "Jeeves" }),
      ).not.toBeInTheDocument();
      expect(dialog.querySelector("figcaption")?.textContent).toMatch(
        /^Jeeves/,
      );
      unmount();

      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.13",
          viewChapter: "1.13",
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      render(<App />);
      await user.click(
        within(document.querySelector(".topbar-title")!).getByRole("button", {
          name: "What\u2019s new",
        }),
      );
      dialog = whatsNew()!;
      await user.click(within(dialog).getByRole("button", { name: "Jeeves" }));
      expect(whatsNew()).not.toBeInTheDocument();
      expect(
        screen.getAllByRole("heading", { level: 2, name: "Jeeves" }).length,
      ).toBeGreaterThan(0);
    });

    it("snaps the document back to the top so the top bar stays visible", () => {
      const scrollTo = vi.fn();
      vi.stubGlobal("scrollTo", scrollTo);
      const { unmount } = render(<App />);
      const own = Object.getOwnPropertyDescriptor(window, "scrollY");
      Object.defineProperty(window, "scrollY", {
        configurable: true,
        value: 56,
      });
      try {
        window.dispatchEvent(new Event("scroll"));
        expect(scrollTo).toHaveBeenCalledWith(window.scrollX, 0);
        scrollTo.mockClear();
        unmount();
        window.dispatchEvent(new Event("scroll"));
        expect(scrollTo).not.toHaveBeenCalled();
      } finally {
        if (own) Object.defineProperty(window, "scrollY", own);
        else delete (window as { scrollY?: number }).scrollY;
      }
    });

    it("leaves focus scrolling alone while a text field is focused", async () => {
      const scrollTo = vi.fn();
      vi.stubGlobal("scrollTo", scrollTo);
      render(<App />);
      const field = screen.getAllByRole("searchbox")[0]!;
      field.focus();
      expect(field).toHaveFocus();
      const own = Object.getOwnPropertyDescriptor(window, "scrollY");
      Object.defineProperty(window, "scrollY", {
        configurable: true,
        value: 56,
      });
      try {
        window.dispatchEvent(new Event("scroll"));
        expect(scrollTo).not.toHaveBeenCalled();
        field.blur();
        await waitFor(() =>
          expect(scrollTo).toHaveBeenCalledWith(window.scrollX, 0),
        );
      } finally {
        if (own) Object.defineProperty(window, "scrollY", own);
        else delete (window as { scrollY?: number }).scrollY;
      }
    });

    it("renders and opens What's new when localStorage is blocked", async () => {
      const restore = blockLocalStorage();
      try {
        const user = userEvent.setup();
        render(<App />);
        expect(whatsNew()).not.toBeInTheDocument();
        await user.click(
          within(document.querySelector(".topbar-title")!).getByRole("button", {
            name: "What\u2019s new",
          }),
        );
        const dialog = whatsNew()!;
        await user.click(within(dialog).getByRole("button", { name: "Close" }));
        expect(whatsNew()).not.toBeInTheDocument();
      } finally {
        restore();
      }
    });

    it("is forgotten with the reader's progress", async () => {
      storeOldReader();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        within(document.querySelector(".topbar-title")!).getByRole("button", {
          name: "What is this?",
        }),
      );
      const about = screen.getByRole("dialog", { name: "What is this?" });
      await user.click(
        within(about).getByRole("button", { name: "Forget my progress" }),
      );
      await user.click(
        within(about).getByRole("button", { name: "Forget progress" }),
      );
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem("bobiverse.app-state.v2")).toBeNull();
    });
  });

  // In-app Back (BOB-20261116-ZBZF9F): browser history is a projection of the
  // card stack. Soft Back only calls history.back(); popstate applies it.
  describe("browser Back", () => {
    const seedChapterTwo = () =>
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.2",
          viewChapter: "1.2",
          displayDate: "2133",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    const spyHistory = () => ({
      push: vi.spyOn(window.history, "pushState"),
      replace: vi.spyOn(window.history, "replaceState"),
      back: vi.spyOn(window.history, "back"),
      forward: vi.spyOn(window.history, "forward"),
      go: vi.spyOn(window.history, "go"),
    });
    const desktopInspector = () =>
      screen.getByRole("complementary", { name: "Object inspector" });
    const emptyInspectorText =
      "Select a map marker or browser item to inspect its reader-safe details.";
    // Lets queued history traversals and their popstate run.
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    beforeEach(() => {
      window.sessionStorage.clear();
    });

    it("pushes one entry per selection and soft Back calls history.back() once", async () => {
      seedChapterTwo();
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      expect(history.push).toHaveBeenCalledTimes(1);
      expect(window.history.state).toMatchObject({
        bobiverse: 1,
        layer: "card",
        index: 0,
      });
      const inspector = desktopInspector();
      await user.click(
        within(inspector).getByRole("button", {
          name: "Location: New Handeltown",
        }),
      );
      expect(history.push).toHaveBeenCalledTimes(2);
      expect(window.history.state).toMatchObject({ layer: "card", index: 1 });

      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(history.back).toHaveBeenCalledTimes(1);
      expect(
        await within(inspector).findByRole("heading", {
          name: "Bob Version 2.0",
        }),
      ).toBeInTheDocument();
      await user.click(
        within(inspector).getByRole("button", { name: "Forward" }),
      );
      expect(history.forward).toHaveBeenCalledTimes(1);
      expect(
        await within(inspector).findByRole("heading", {
          name: "New Handeltown",
        }),
      ).toBeInTheDocument();
      await settle();
      expect(history.push).toHaveBeenCalledTimes(2);
      expect(history.go).not.toHaveBeenCalled();
    });

    it("device Back at index 0 closes the card", async () => {
      seedChapterTwo();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      expect(
        within(desktopInspector()).getByRole("heading", {
          name: "Bob Version 2.0",
        }),
      ).toBeInTheDocument();
      window.history.back();
      expect(await screen.findByText(emptyInspectorText)).toBeInTheDocument();
    });

    it("X on the compact sheet fully dismisses with one go(-(index + 1))", async () => {
      vi.stubGlobal("matchMedia", compactMatchMedia);
      seedChapterTwo();
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      const sheet = await screen.findByRole("dialog", {
        name: "Selected object",
      });
      await user.click(
        within(sheet).getByRole("button", {
          name: "Location: New Handeltown",
        }),
      );
      expect(history.push).toHaveBeenCalledTimes(2);
      await user.click(within(sheet).getByRole("button", { name: "Close" }));
      expect(
        screen.queryByRole("dialog", { name: "Selected object" }),
      ).not.toBeInTheDocument();
      expect(history.go).toHaveBeenCalledTimes(1);
      expect(history.go).toHaveBeenCalledWith(-2);
      await settle();
      expect(window.history.state).toMatchObject({ layer: "base" });
      expect(history.go).toHaveBeenCalledTimes(1);
      expect(history.back).not.toHaveBeenCalled();
      // Nothing is left to inspect: the stack is closed, not just hidden.
      await user.click(screen.getByRole("button", { name: "Menu" }));
      expect(
        screen.queryByRole("button", { name: "Inspect selection" }),
      ).not.toBeInTheDocument();
    });

    it("About pushes one entry; Escape and device Back close it without a second pop", async () => {
      seedChapterTwo();
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      const about = () => screen.queryByRole("dialog", { name: /What is/ });
      await user.click(screen.getByRole("button", { name: "What is this?" }));
      expect(about()).toBeInTheDocument();
      expect(history.push).toHaveBeenCalledTimes(2);
      expect(window.history.state).toMatchObject({
        layer: "dialog",
        dialog: "about",
      });
      await user.keyboard("{Escape}");
      expect(about()).not.toBeInTheDocument();
      expect(history.back).toHaveBeenCalledTimes(1);
      await settle();
      expect(history.back).toHaveBeenCalledTimes(1);
      expect(history.go).not.toHaveBeenCalled();
      expect(window.history.state).toMatchObject({ layer: "card", index: 0 });

      await user.click(screen.getByRole("button", { name: "What is this?" }));
      expect(history.push).toHaveBeenCalledTimes(3);
      window.history.back();
      await waitFor(() => expect(about()).not.toBeInTheDocument());
      await settle();
      expect(history.back).toHaveBeenCalledTimes(2);
      // The card under the dialog is untouched.
      expect(
        within(desktopInspector()).getByRole("heading", {
          name: "Bob Version 2.0",
        }),
      ).toBeInTheDocument();
    });

    it("auto-shown What's new pushes one entry and device Back closes it", async () => {
      window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "0.0.1");
      seedChapterTwo();
      const history = spyHistory();
      render(<App />);
      const whatsNew = () =>
        screen.queryByRole("dialog", { name: "What\u2019s new" });
      expect(whatsNew()).toBeInTheDocument();
      // Browsers skip entries pushed before any user interaction, so the
      // entry waits for the first activation.
      expect(history.push).not.toHaveBeenCalled();
      // A pointerdown alone (a touch start) and Escape are not activations.
      fireEvent.pointerDown(
        within(whatsNew()!).getByRole("heading", { name: "Version 0.9.0" }),
      );
      fireEvent.keyDown(window, { key: "Escape" });
      expect(history.push).not.toHaveBeenCalled();
      fireEvent.pointerUp(
        within(whatsNew()!).getByRole("heading", { name: "Version 0.9.0" }),
      );
      expect(history.push).toHaveBeenCalledTimes(1);
      expect(window.history.state).toMatchObject({
        layer: "dialog",
        dialog: "whats-new",
      });
      window.history.back();
      await waitFor(() => expect(whatsNew()).not.toBeInTheDocument());
      expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(
        NEWEST_RELEASE_NOTES_VERSION,
      );
      await settle();
      expect(history.back).toHaveBeenCalledTimes(1);
      expect(history.push).toHaveBeenCalledTimes(1);
    });

    it("a confirmed read-through pushes nothing and Back cannot restore the old cards", async () => {
      seedChapterTwo();
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      await user.click(
        within(desktopInspector()).getByRole("button", {
          name: "Lead character: Bob",
        }),
      );
      expect(history.push).toHaveBeenCalledTimes(2);
      history.push.mockClear();

      await user.selectOptions(dockReadThrough(), "1.1");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      expect(screen.getByText(emptyInspectorText)).toBeInTheDocument();
      expect(history.go).toHaveBeenCalledWith(-2);
      await settle();
      expect(history.push).not.toHaveBeenCalled();
      expect(window.history.state).toMatchObject({ layer: "base" });
      // The old card entries are still in the browser's Forward list, but
      // from an older generation: Forward cannot bring them back.
      window.history.forward();
      await settle();
      expect(screen.getByText(emptyInspectorText)).toBeInTheDocument();
      expect(
        within(desktopInspector()).queryByRole("heading", { name: "Bob" }),
      ).not.toBeInTheDocument();
      expect(window.history.state).toMatchObject({ layer: "base" });
    });

    it("the stepper and selectTimelineChapter push nothing over an open card", async () => {
      seedChapterTwo();
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      expect(history.push).toHaveBeenCalledTimes(1);
      const length = window.history.length;
      await user.click(
        screen.getByRole("button", {
          name: "Previous chapter, Chapter 1.1 · Bob Version 1.0",
        }),
      );
      expect(
        within(desktopInspector()).getByRole("heading", {
          name: "Bob Version 1.0",
        }),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      await settle();
      expect(history.push).toHaveBeenCalledTimes(1);
      expect(window.history.length).toBe(length);
      expect(window.history.state).toMatchObject({ layer: "card", index: 0 });
      // Back closes the card rather than stepping through chapters.
      window.history.back();
      expect(await screen.findByText(emptyInspectorText)).toBeInTheDocument();
    });

    // BOB-20261130-PTEHZH: a chapter link inside a card is one history step,
    // like a relationship link (Maciej: Jacques, then a linked card, then a
    // chapter link left Back and Forward disabled).
    it("a chapter link inside a card pushes one entry; Back and Forward walk it", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const saved = () =>
        JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!) as {
          furthestChapterRead: string;
          viewChapter: string;
        };
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      const inspector = desktopInspector();
      expect(
        within(inspector).getByRole("heading", { name: "Jacques" }),
      ).toBeInTheDocument();
      expect(history.push).toHaveBeenCalledTimes(1);

      // Relationship (inline) link: Jacques -> Mario.
      await user.click(
        within(inspector).getAllByRole("button", { name: "Mario" })[0]!,
      );
      expect(
        within(inspector).getByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();
      expect(history.push).toHaveBeenCalledTimes(2);

      // Travel-history chapter link: Mario -> Chapter 2.59.
      await user.click(
        within(inspector).getByRole("button", { name: "Travel history" }),
      );
      await user.click(
        within(inspector).getByRole("button", {
          name: "Travel appearance chapter: Chapter 2.59",
        }),
      );
      await settle();
      expect(
        inspector.querySelector(
          '.chapter-inspector-details[data-chapter="2.59"]',
        ),
      ).not.toBeNull();
      expect(history.push).toHaveBeenCalledTimes(3);
      expect(window.history.state).toMatchObject({ layer: "card", index: 2 });
      expect(saved()).toMatchObject({
        furthestChapterRead: "2.68",
        viewChapter: "2.59",
      });

      const back = within(inspector).getByRole("button", { name: "Back" });
      expect(back).toBeEnabled();
      await user.click(back);
      expect(history.back).toHaveBeenCalledTimes(1);
      expect(
        await within(inspector).findByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();

      const forward = within(inspector).getByRole("button", {
        name: "Forward",
      });
      expect(forward).toBeEnabled();
      await user.click(forward);
      expect(history.forward).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(
          inspector.querySelector(
            '.chapter-inspector-details[data-chapter="2.59"]',
          ),
        ).not.toBeNull(),
      );

      // Two steps back reach Jacques, the card the walk started from.
      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      await within(inspector).findByRole("heading", { name: "Mario" });
      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Jacques" }),
      ).toBeInTheDocument();
      await settle();
      expect(history.push).toHaveBeenCalledTimes(3);
      expect(history.go).not.toHaveBeenCalled();
      expect(saved().furthestChapterRead).toBe("2.68");
    });

    // The Chronicle's chapter links are card chapter links too
    // (selectCardChapter): one history step, and Back returns to the card.
    it("a Chronicle chapter link pushes one entry and Back returns to the card", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      const inspector = desktopInspector();
      expect(history.push).toHaveBeenCalledTimes(1);
      const toggle = within(inspector).getByRole("button", {
        name: "Chronicle",
      });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.click(toggle);
      const list = inspector.querySelector("ol.chronicle") as HTMLElement;
      await user.click(
        within(list).getAllByRole("button", { name: /^Chapter 2\.64\b/ })[0]!,
      );
      await settle();
      expect(
        inspector.querySelector(
          '.chapter-inspector-details[data-chapter="2.64"]',
        ),
      ).not.toBeNull();
      expect(history.push).toHaveBeenCalledTimes(2);
      expect(window.history.state).toMatchObject({ layer: "card", index: 1 });

      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Jacques" }),
      ).toBeInTheDocument();
      // The Chronicle stays open: section state is shared and persisted.
      expect(
        within(inspector).getByRole("button", { name: "Chronicle" }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(history.push).toHaveBeenCalledTimes(2);
    });

    // ADR-0038: a Travel history row opens a Journey card on the Back stack;
    // rewinding Read through past it closes the card and says why.
    it("opens a Journey card from Travel history, walks Back, and closes it when Read through rewinds", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      const inspector = desktopInspector();
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      await user.click(
        within(inspector).getAllByRole("button", { name: "Mario" })[0]!,
      );
      const toggle = within(inspector).getByRole("button", {
        name: "Travel history",
      });
      if (toggle.getAttribute("aria-expanded") !== "true")
        await user.click(toggle);
      const journeyLinks = within(inspector).getAllByRole("button", {
        name: /^Journey arriving in Chapter /,
      });
      expect(journeyLinks.length).toBeGreaterThan(0);
      const oldest = journeyLinks.at(-1)!;
      const chapter = oldest
        .getAttribute("aria-label")!
        .replace("Journey arriving in Chapter ", "");
      await user.click(oldest);
      await settle();
      const card = inspector.querySelector(".journey-details");
      expect(card).not.toBeNull();
      expect(card!.getAttribute("data-journey-id")).toMatch(
        new RegExp(`@${chapter.replace(".", "\\.")}#\\d+$`),
      );
      expect(
        within(card as HTMLElement).getByRole("heading", { level: 2 }),
      ).toHaveTextContent("→");
      expect(history.push).toHaveBeenCalledTimes(3);
      expect(window.history.state).toMatchObject({ layer: "card", index: 2 });
      expect(window.history.state.entries[2]).toMatchObject({ kind: "travel" });

      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();
      await settle();
      await user.click(
        within(inspector)
          .getAllByRole("button", {
            name: /^Journey arriving in Chapter /,
          })
          .at(-1)!,
      );
      await settle();
      expect(inspector.querySelector(".journey-details")).not.toBeNull();

      await user.selectOptions(dockReadThrough(), "1.1");
      await user.click(
        screen.getByRole("button", { name: "Confirm read through" }),
      );
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Journey closed because it is not visible in this view.",
        ),
      );
      expect(inspector.querySelector(".journey-details")).toBeNull();
    });

    // ADR-0038: a card chapter link that moves the view before the journey
    // prunes the Journey card from the stack, and Mario's history no longer
    // offers it.
    it("prunes a Journey card when its own chapter link rewinds the view", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      const inspector = desktopInspector();
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      await user.click(
        within(inspector).getAllByRole("button", { name: "Mario" })[0]!,
      );
      const toggle = within(inspector).getByRole("button", {
        name: "Travel history",
      });
      if (toggle.getAttribute("aria-expanded") !== "true")
        await user.click(toggle);
      const journeyLinks = within(inspector).getAllByRole("button", {
        name: /^Journey arriving in Chapter /,
      });
      expect(journeyLinks.length).toBeGreaterThan(0);
      const oldest = journeyLinks.at(-1)!;
      const chapter = oldest
        .getAttribute("aria-label")!
        .replace("Journey arriving in Chapter ", "");
      await user.click(oldest);
      await settle();
      const card = inspector.querySelector(".journey-details");
      expect(card).not.toBeNull();
      expect(card!.getAttribute("data-journey-id")).toMatch(
        new RegExp(`@${chapter.replace(".", "\\.")}#\\d+$`),
      );
      expect(
        within(card as HTMLElement).getByRole("heading", { level: 2 }),
      ).toHaveTextContent("→");
      const when = inspector.querySelector(".journey-when") as HTMLElement;
      const links = within(when).getAllByRole("button", { name: /Chapter / });
      expect(links).toHaveLength(2);
      await user.click(links[0]!);
      await settle();
      expect(inspector.querySelector(".journey-details")).toBeNull();
      expect(
        inspector.querySelector(".chapter-inspector-details"),
      ).not.toBeNull();
      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();
      await settle();
      expect(
        within(inspector).queryByRole("button", {
          name: `Journey arriving in Chapter ${chapter}`,
        }),
      ).toBeNull();
      expect(history.push).toHaveBeenCalled();
    });

    // A card chapter link that moves the view prunes cards the new view no
    // longer allows, and collapses the adjacent duplicates that pruning
    // leaves, so every Back step changes the card (BOB-20261130-PTEHZH).
    it("a card chapter link prunes ineligible entries and collapses adjacent duplicates", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const user = userEvent.setup();
      render(<App />);
      const inspector = desktopInspector();
      const heading = (name: string) =>
        within(inspector).getByRole("heading", { name });
      const chapterCard = (chapter: string) =>
        inspector.querySelector(
          `.chapter-inspector-details[data-chapter="${chapter}"]`,
        );
      const openTravel = async () => {
        const toggle = within(inspector).getByRole("button", {
          name: "Travel history",
        });
        if (toggle.getAttribute("aria-expanded") !== "true")
          await user.click(toggle);
      };
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      expect(heading("Jacques")).toBeInTheDocument();
      await user.click(
        within(inspector).getAllByRole("button", { name: "Mario" })[0]!,
      );
      expect(heading("Mario")).toBeInTheDocument();
      await openTravel();
      await user.click(
        within(inspector).getByRole("button", {
          name: "Travel appearance chapter: Chapter 2.59",
        }),
      );
      expect(chapterCard("2.59")).not.toBeNull();
      await user.click(
        within(inspector).getByRole("button", { name: "Characters: Mario" }),
      );
      expect(heading("Mario")).toBeInTheDocument();
      await settle();
      // Jacques, Mario, Chapter 2.59, Mario.
      expect(window.history.state).toMatchObject({ layer: "card", index: 3 });

      // Moving the view to 2.57 makes the 2.59 card ineligible. Pruning it
      // leaves Mario twice in a row; the stack is Jacques, Mario, 2.57.
      await openTravel();
      await user.click(
        within(inspector).getByRole("button", {
          name: "Travel appearance chapter: Chapter 2.57",
        }),
      );
      await settle();
      expect(chapterCard("2.57")).not.toBeNull();
      expect(window.history.state).toMatchObject({ layer: "card", index: 2 });

      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();
      await settle();
      await user.click(within(inspector).getByRole("button", { name: "Back" }));
      expect(
        await within(inspector).findByRole("heading", { name: "Jacques" }),
      ).toBeInTheDocument();
      await settle();
      expect(
        within(inspector).getByRole("button", { name: "Back" }),
      ).toBeDisabled();

      await user.click(
        within(inspector).getByRole("button", { name: "Forward" }),
      );
      expect(
        await within(inspector).findByRole("heading", { name: "Mario" }),
      ).toBeInTheDocument();
      await settle();
      await user.click(
        within(inspector).getByRole("button", { name: "Forward" }),
      );
      await waitFor(() => expect(chapterCard("2.57")).not.toBeNull());
      expect(
        JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
      ).toMatchObject({ furthestChapterRead: "2.68", viewChapter: "2.57" });
    });

    it("the stepper still pushes nothing after a card chapter link", async () => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "2.68",
          viewChapter: "2.68",
          displayDate: "2212",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      const history = spyHistory();
      const user = userEvent.setup();
      render(<App />);
      await user.type(
        screen.getByRole("searchbox", { name: "Search visible objects" }),
        "Jacques",
      );
      await user.click(
        screen.getByRole("button", { name: /^Jacques(?:Active)?$/ }),
      );
      const inspector = desktopInspector();
      await user.click(
        within(inspector).getByRole("button", { name: "Travel history" }),
      );
      await user.click(
        within(inspector).getByRole("button", {
          name: "Travel appearance chapter: Chapter 2.64",
        }),
      );
      await settle();
      expect(history.push).toHaveBeenCalledTimes(2);
      const length = window.history.length;
      await user.click(
        within(inspector).getByRole("button", { name: /^Previous chapter/ }),
      );
      await settle();
      expect(
        inspector.querySelector(
          '.chapter-inspector-details[data-chapter="2.63"]',
        ),
      ).not.toBeNull();
      expect(history.push).toHaveBeenCalledTimes(2);
      expect(window.history.length).toBe(length);
      expect(
        JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
      ).toMatchObject({ furthestChapterRead: "2.68", viewChapter: "2.63" });
    });

    it("restores the stack on reload only for the current generation", async () => {
      seedChapterTwo();
      const user = userEvent.setup();
      const first = render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      await user.click(
        within(desktopInspector()).getByRole("button", {
          name: "Location: New Handeltown",
        }),
      );
      await settle();
      first.unmount();

      // Same tab, same generation: the card comes back, progress unchanged.
      const second = render(<App />);
      expect(
        within(desktopInspector()).getByRole("heading", {
          name: "New Handeltown",
        }),
      ).toBeInTheDocument();
      expect(
        within(desktopInspector()).getByRole("button", { name: "Back" }),
      ).toBeEnabled();
      await settle();
      second.unmount();

      // A different generation is stale and is never restored.
      const gen = Number(
        window.sessionStorage.getItem("bobiverse.history-gen"),
      );
      window.sessionStorage.setItem("bobiverse.history-gen", String(gen + 5));
      render(<App />);
      expect(screen.getByText(emptyInspectorText)).toBeInTheDocument();
      await settle();
      expect(window.history.state).toMatchObject({ layer: "base" });
      expect(
        JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
      ).toMatchObject({ furthestChapterRead: "1.2" });
    });

    it("restores nothing on reload once saved progress no longer covers the stack", async () => {
      seedChapterTwo();
      const user = userEvent.setup();
      const first = render(<App />);
      await user.click(
        screen.getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" }),
      );
      await user.click(
        within(desktopInspector()).getByRole("button", {
          name: "Location: New Handeltown",
        }),
      );
      await settle();
      expect(window.history.state).toMatchObject({ layer: "card", index: 1 });
      const { gen } = window.history.state as { gen: number };
      first.unmount();

      // Same tab and generation, but progress was lowered to 1.1 meanwhile.
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.1",
          viewChapter: "1.1",
          displayDate: "2133",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
      // StrictMode boots twice; the generation is bumped once.
      render(
        <StrictMode>
          <App />
        </StrictMode>,
      );
      expect(screen.getByText(emptyInspectorText)).toBeInTheDocument();
      expect(
        within(desktopInspector()).queryByRole("heading", {
          name: "New Handeltown",
        }),
      ).not.toBeInTheDocument();
      await settle();
      expect(window.history.state).toMatchObject({
        bobiverse: 1,
        layer: "base",
        depth: 0,
      });
      const next = (window.history.state as { gen: number }).gen;
      expect(next).not.toBe(gen);
      expect(window.sessionStorage.getItem("bobiverse.history-gen")).toBe(
        String(next),
      );
      expect(screen.getByText(emptyInspectorText)).toBeInTheDocument();
    });
  });
});

describe("compact As-of pill and picker (BOB-20261202-XXR0DP)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/");
  });
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(
      WHATS_NEW_STORAGE_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });
  const seed = (progress: Record<string, unknown>) =>
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
        ...progress,
      }),
    );
  const stored = () =>
    JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!) as {
      furthestChapterRead: string | null;
      viewChapter: string | null;
      mode: string;
    };
  const pill = () => screen.getByTestId("as-of-pill");
  const picker = () => screen.getByRole("dialog", { name: "As of" });
  const topbarChip = () => document.getElementById("topbar-read-through")!;
  const openPicker = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(pill());
    return picker();
  };

  it("keeps the desktop badge and chapter link and renders no pill at >= 1200px", () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", (query: string) => ({
      ...compactMatchMedia(query),
      matches: false,
    }));
    render(<App />);
    const badge = document.querySelector(".map-narrative-badge")!;
    expect(badge).toHaveTextContent("As of Chapter 1.2");
    expect(
      within(badge as HTMLElement).getByRole("button", {
        name: /Chapter 1\.2/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("as-of-pill")).not.toBeInTheDocument();
    expect(document.querySelector(".as-of-pill")).toBeNull();
    // The desktop dock still has its As of select and mode toggle.
    expect(document.getElementById("desktop-knowledge-through")).toHaveValue(
      "1.2",
    );
    expect(screen.getByRole("button", { name: "Date mode" })).toBeEnabled();
  });

  it("replaces the badge with a tappable pill that opens the As-of picker, not the card", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.1" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    expect(document.querySelector(".map-narrative-badge")).toBeNull();
    expect(pill().tagName).toBe("BUTTON");
    expect(pill()).toHaveAccessibleName("As of Chapter 1.1. Change");
    expect(pill()).toHaveAttribute("aria-haspopup", "dialog");
    expect(pill()).toHaveAttribute("aria-expanded", "false");
    expect(pill()).toHaveTextContent(/^As of Chapter 1\.1$/);
    expect(pill().querySelector(".chevron-icon")).not.toBeNull();
    const sheet = await openPicker(user);
    expect(within(sheet).getByText(/^Chapter 1\.1 · /)).toBeInTheDocument();
    expect(pill()).toHaveAttribute("hidden");
    expect(pill()).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector(".app-shell")).toHaveAttribute("inert");
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    expect(pill()).not.toHaveAttribute("hidden");
    await waitFor(() => expect(pill()).toHaveFocus());
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.1",
    });
  });

  it("is a static label without a chevron before any Read through", async () => {
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    expect(pill().tagName).toBe("SPAN");
    expect(pill()).toHaveClass("is-static");
    expect(pill()).toHaveTextContent(/^As of Pre-book$/);
    expect(pill().querySelector(".chevron-icon")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^As of/ }),
    ).not.toBeInTheDocument();
    await user.click(pill());
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
  });

  it("hides the pill while the menu or Search is open", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(pill()).toHaveAttribute("hidden");
    await user.keyboard("{Escape}");
    expect(pill()).not.toHaveAttribute("hidden");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
    expect(pill()).toHaveAttribute("hidden");
  });

  it("offers only unlocked books and chapters, never a locked one", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    expect(
      within(sheet)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Book 1", "Story dates"]);
    expect(within(sheet).getByRole("tab", { name: "Book 1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      within(sheet)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label")),
    ).toEqual(["Book 1, Chapter 1", "Book 1, Chapter 2"]);
    expect(within(sheet).queryByText(/Chapter 1\.3\b/)).toBeNull();
    expect(
      within(sheet).getByRole("radio", { name: "Book 1, Chapter 2" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      within(sheet).getByRole("radio", { name: "Book 1, Chapter 2" }),
    ).toHaveFocus();
    // Titles of unlocked chapters show; the Read through row has the shield.
    expect(within(sheet).getByText("Bob Version 2.0")).toBeInTheDocument();
    expect(
      within(sheet).getByText(/^Read through · Book 1 · Ch 2$/),
    ).toBeInTheDocument();
  });

  it("adds a Book 2 tab only once Read through reaches Book 2", async () => {
    seed({ furthestChapterRead: "2.1", viewChapter: "2.1" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    expect(
      within(sheet)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Book 1", "Book 2", "Story dates"]);
    expect(
      within(sheet)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label")),
    ).toEqual(["Book 2, Chapter 1"]);
  });

  it("applies a tapped chapter, closes the sheet without a card and keeps Read through", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    await user.click(
      within(sheet).getByRole("radio", { name: "Book 1, Chapter 1" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    expect(pill()).toHaveAccessibleName("As of Chapter 1.1. Change");
    await waitFor(() => expect(pill()).toHaveFocus());
    expect(topbarChip()).toHaveAccessibleName("Read through, Book 1 Chapter 2");
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.1",
      mode: "chapter",
    });
  });

  it("jumps to Latest read and to the pre-book zero state without moving Read through", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.1" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    let sheet = await openPicker(user);
    const latest = within(sheet).getByRole("button", {
      name: "Latest read, Chapter 1.2",
    });
    expect(latest).toHaveAttribute("aria-pressed", "false");
    expect(latest).toHaveTextContent("Latest read· Ch 2");
    await user.click(latest);
    expect(pill()).toHaveAccessibleName("As of Chapter 1.2. Change");
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
    });
    sheet = await openPicker(user);
    expect(
      within(sheet).getByRole("button", { name: "Latest read, Chapter 1.2" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(
      within(sheet).getByRole("button", { name: "Pre-book zero state" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    expect(pill()).toHaveAccessibleName("As of Pre-book. Change");
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: null,
    });
    sheet = await openPicker(user);
    expect(
      within(sheet).getByRole("button", { name: "Pre-book zero state" }),
    ).toHaveAttribute("aria-pressed", "true");
    // The zero view has no card to inspect and no Story dates.
    expect(
      within(sheet).queryByRole("button", { name: /^Inspect/ }),
    ).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole("tab", { name: "Story dates" }),
    ).not.toBeInTheDocument();
  });

  it("lists story dates vertically with reader-visible sources and applies one in Date mode", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    await user.click(within(sheet).getByRole("tab", { name: "Story dates" }));
    expect(
      within(sheet).getByRole("tab", { name: "Story dates" }),
    ).toHaveAttribute("aria-selected", "true");
    const rows = within(sheet).getAllByRole("radio");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toHaveAccessibleDescription(
        /^Revealed in Chapters? 1\.[12](, 1\.[12])*$/,
      );
    }
    expect(sheet.querySelector(".date-axis")).toBeNull();
    const june = within(sheet).getByRole("radio", { name: "24 June 2133" });
    await user.click(june);
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Selected object" }),
    ).not.toBeInTheDocument();
    expect(pill()).toHaveAccessibleName("As of 24 Jun 2133. Change");
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      mode: "date",
    });
    const reopened = await openPicker(user);
    expect(
      within(reopened).getByText("Story date · 24 June 2133"),
    ).toBeVisible();
    expect(
      within(reopened).getByRole("radio", { name: "24 June 2133" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("opens the chapter card from Inspect ›", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.2" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    await user.click(
      within(sheet).getByRole("button", { name: "Inspect Chapter 1.2" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    const card = await screen.findByRole("dialog", { name: "Selected object" });
    expect(
      within(card).getByRole("heading", { name: "Bob Version 2.0" }),
    ).toBeInTheDocument();
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
    });
  });

  it("footer Change opens the Read through picker, whose choice still needs confirmation", async () => {
    seed({ furthestChapterRead: "1.2", viewChapter: "1.1" });
    vi.stubGlobal("matchMedia", compactMatchMedia);
    const user = userEvent.setup();
    render(<App />);
    const sheet = await openPicker(user);
    await user.click(
      within(sheet).getByRole("button", { name: "Change Read through" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "As of" }),
    ).not.toBeInTheDocument();
    const readThrough = screen.getByRole("dialog", { name: "Read through" });
    expect(topbarChip()).toHaveAttribute("aria-expanded", "true");
    await user.click(
      within(readThrough).getByRole("radio", { name: "Book 1 · Chapter 3" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Confirm read progress" }),
    ).toBeInTheDocument();
    expect(stored().furthestChapterRead).toBe("1.2");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(stored()).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.1",
    });
    expect(topbarChip()).toHaveAccessibleName("Read through, Book 1 Chapter 2");
  });
});
