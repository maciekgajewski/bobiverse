import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";
import { WHATS_NEW_STORAGE_KEY } from "../../src/whats-new";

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
  window.localStorage.setItem(
    "bobiverse.app-state.v2",
    JSON.stringify({
      furthestChapterRead: "1.20",
      viewChapter: "1.20",
      displayDate: "2133-07",
      mode: "date",
      timelineZoom: 1,
      timelinePan: 0,
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("matchMedia", compactMatchMedia);
});

describe("phone sheet after a date-card action during playback", () => {
  it("opens the sheet at peek on the next start that is not from a date card", async () => {
    const user = userEvent.setup();
    render(<App />);
    const pill = await screen.findByTestId("phone-playback-pill");
    await user.click(pill);
    const sheet = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(sheet).toHaveAttribute("data-snap", "peek");

    const chip = screen.getByTestId("phone-playback-chip");
    await user.click(chip);
    await waitFor(() =>
      expect(screen.getByTestId("phone-playback")).toHaveAttribute(
        "data-status",
        "paused",
      ),
    );

    const card = sheet.querySelector(".date-point-details");
    expect(card).not.toBeNull();
    await user.click(
      within(sheet).getByRole("button", { name: "Play from here" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Selected object" }),
      ).toBeNull(),
    );

    // Let the card-started playback finish, then Replay from the pill.
    await waitFor(
      () =>
        expect(screen.getByTestId("phone-playback")).toHaveAttribute(
          "data-status",
          "ended",
        ),
      { timeout: 20_000 },
    );

    await user.click(screen.getByTestId("phone-playback-pill"));
    const reopened = await screen.findByRole("dialog", {
      name: "Selected object",
    });
    expect(reopened).toHaveAttribute("data-snap", "peek");
  }, 30_000);
});
