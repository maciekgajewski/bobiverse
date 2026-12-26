import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";
import { WHATS_NEW_STORAGE_KEY } from "../../src/whats-new";

function media(compact: boolean) {
  return (query: string) => ({
    matches:
      query === "(max-width: 1199px)"
        ? compact
        : query.includes("prefers-reduced-motion")
          ? false
          : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    WHATS_NEW_STORAGE_KEY,
    NEWEST_RELEASE_NOTES_VERSION,
  );
  window.localStorage.setItem(
    "bobiverse.app-state.v2",
    JSON.stringify({
      furthestChapterRead: "4.67",
      viewChapter: "4.67",
      displayDate: null,
      mode: "date",
      timelineZoom: 1,
      timelinePan: 0,
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

async function openLayers(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Map layers/ }));
  return screen.getByRole("dialog", { name: "Map layers" });
}

describe("map layer behaviour", () => {
  it("hides star names and star labels from the layers switches", async () => {
    vi.stubGlobal("matchMedia", media(false));
    const user = userEvent.setup();
    const { container } = render(<App />);
    await openLayers(user);
    await user.click(screen.getByRole("switch", { name: "Star names" }));
    expect(container.querySelector(".app-shell")).toHaveClass(
      "hide-star-names",
    );
    await user.click(screen.getByRole("switch", { name: "Star labels" }));
    expect(container.querySelector(".app-shell")).toHaveClass(
      "hide-star-labels",
    );
    const legend = screen.getByRole("switch", { name: "Label-icon legend" });
    expect(legend).toHaveAttribute("aria-disabled", "true");
    expect(legend).toHaveAttribute("aria-checked", "false");
  });

  it("turning playback controls off pauses playback and leaves As of", async () => {
    vi.stubGlobal("matchMedia", media(false));
    const user = userEvent.setup();
    render(<App />);
    const play = await screen.findByRole("button", { name: "Play" });
    await user.click(play);
    await waitFor(() =>
      expect(screen.getByTestId("playback-transport")).toHaveAttribute(
        "data-status",
        "playing",
      ),
    );
    const before = document.querySelector(".map-narrative-badge")?.textContent;
    await openLayers(user);
    await user.click(screen.getByRole("switch", { name: "Playback controls" }));
    expect(document.querySelector(".app-shell")).toHaveClass(
      "hide-playback-controls",
    );
    expect(screen.getByTestId("playback-transport")).toHaveAttribute(
      "data-status",
      "paused",
    );
    expect(document.querySelector(".map-narrative-badge")?.textContent).toBe(
      before,
    );
    const stored = JSON.parse(
      window.localStorage.getItem("bobiverse.app-state.v2") ?? "{}",
    );
    expect(stored.mapLayers?.playbackControls).toBe(false);
  });
  it("date card Play from here turns playback controls back on", async () => {
    vi.stubGlobal("matchMedia", media(false));
    const user = userEvent.setup();
    render(<App />);
    await openLayers(user);
    await user.click(screen.getByRole("switch", { name: "Playback controls" }));
    expect(document.querySelector(".app-shell")).toHaveClass(
      "hide-playback-controls",
    );
    await user.keyboard("{Escape}");
    const dot = document.querySelector("button.date-point");
    expect(dot).not.toBeNull();
    await user.click(dot as HTMLElement);
    await user.click(
      await screen.findByRole("button", { name: "Play from here" }),
    );
    await waitFor(() =>
      expect(document.querySelector(".app-shell")).not.toHaveClass(
        "hide-playback-controls",
      ),
    );
  });
});

it("shows the legend for present kinds and hides it when star labels are off", async () => {
  vi.stubGlobal("matchMedia", media(false));
  const user = userEvent.setup();
  render(<App />);
  await openLayers(user);
  await user.click(screen.getByRole("switch", { name: "Label-icon legend" }));
  const card = await screen.findByRole("region", {
    name: "Label-icon legend",
  });
  const items = [...card.querySelectorAll("li")].map(
    (item) => item.textContent?.trim() ?? "",
  );
  expect(items.length).toBeGreaterThan(0);
  // jsdom has no WebGL, so the map labels themselves are not in the DOM;
  // the kinds filter is covered in tests/unit/layers-behaviour.test.ts.
  expect(items).toEqual(["Human homeworld"]);
  await user.click(screen.getByRole("switch", { name: "Star labels" }));
  expect(
    screen.queryByRole("region", { name: "Label-icon legend" }),
  ).toBeNull();
});

it("restores layer choices after a reload", async () => {
  vi.stubGlobal("matchMedia", media(false));
  const user = userEvent.setup();
  const first = render(<App />);
  await openLayers(user);
  await user.click(screen.getByRole("switch", { name: "Star names" }));
  await user.click(screen.getByRole("switch", { name: "Label-icon legend" }));
  first.unmount();
  const second = render(<App />);
  expect(second.container.querySelector(".app-shell")).toHaveClass(
    "hide-star-names",
  );
  await openLayers(user);
  expect(
    screen.getByRole("switch", { name: "Label-icon legend" }),
  ).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("switch", { name: "Star labels" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});

describe("phone playback bar", () => {
  it("hides while the date-card sheet is open", async () => {
    vi.stubGlobal("matchMedia", media(true));
    const user = userEvent.setup();
    render(<App />);
    const bar = await screen.findByTestId("phone-playback");
    expect(bar).toBeVisible();
    await user.click(screen.getByTestId("phone-playback-pill"));
    await screen.findByRole("dialog", { name: "Selected object" });
    expect(screen.getByTestId("phone-playback")).not.toBeVisible();
  });
});
