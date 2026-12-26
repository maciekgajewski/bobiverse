import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "logic e2e runs on Chromium only");
});

// ADR-0045 task 4: desktop transport bar and range tool. Dates and labels only.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(
  page: Page,
  readThrough: string,
  mode: "chapter" | "date",
  displayDate: string | null,
) {
  await page.addInitScript(
    ([key, version, furthest, m, date]) => {
      if (window.sessionStorage.getItem("playback-seeded")) return;
      window.sessionStorage.setItem("playback-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: furthest,
          displayDate: date === "" ? null : date,
          mode: m === "date" ? "date" : "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [
      PROGRESS_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
      readThrough,
      mode,
      displayDate ?? "",
    ],
  );
}

test.describe("desktop playback transport and range tool", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("shows the transport in Date mode without a chapter-order switch", async ({
    page,
  }) => {
    await seed(page, "2.20", "date", "2205-04");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    await expect(
      transport.getByRole("button", { name: "Play", exact: true }),
    ).toBeVisible();
    await expect(
      transport.getByRole("button", { name: "Range" }),
    ).toBeVisible();
    await expect(transport.getByRole("button", { name: "2×" })).toBeVisible();
    await expect(
      transport.getByText("Drag across the dates to set a range"),
    ).toBeVisible();
    await expect(page.getByText("By chapter")).toHaveCount(0);
  });

  test("hides the transport in Chapter mode", async ({ page }) => {
    await seed(page, "2.20", "chapter", null);
    await page.goto("/");
    await expect(
      page.getByRole("group", { name: "Story date points" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("playback-transport")).toHaveCount(0);
  });

  test("sets a range by dragging across date points, moves handles by keyboard, and clears it", async ({
    page,
  }) => {
    await seed(page, "2.20", "date", "2205-04");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await transport.getByRole("button", { name: "Range" }).click();
    const dots = page.locator("button.date-point");
    await expect(dots.first()).toBeVisible();
    const count = await dots.count();
    expect(count).toBeGreaterThan(4);
    const from = await dots.nth(1).boundingBox();
    const to = await dots.nth(3).boundingBox();
    await page.mouse.move(
      from!.x + from!.width / 2,
      from!.y + from!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, {
      steps: 8,
    });
    await page.mouse.up();
    const inHandle = page.getByRole("slider", { name: "Range start (IN)" });
    const outHandle = page.getByRole("slider", { name: "Range end (OUT)" });
    await expect(inHandle).toBeVisible();
    await expect(outHandle).toBeVisible();
    await expect(inHandle).toHaveAttribute("aria-valuenow", "2");
    await expect(outHandle).toHaveAttribute("aria-valuenow", "4");
    await expect(page.getByTestId("playback-range-band")).toBeVisible();
    await expect(
      transport.getByText(/animation points? · about/),
    ).toBeVisible();

    await inHandle.focus();
    await page.keyboard.press("ArrowRight");
    await expect(inHandle).toHaveAttribute("aria-valuenow", "3");
    await outHandle.focus();
    await page.keyboard.press("End");
    await expect(outHandle).toHaveAttribute("aria-valuenow", String(count));
    await page.keyboard.press("ArrowRight");
    await expect(outHandle).toHaveAttribute("aria-valuenow", String(count));

    await transport.getByRole("button", { name: "Clear range" }).click();
    await expect(inHandle).toHaveCount(0);
    await expect(
      transport.getByText("Drag across the dates to set a range"),
    ).toBeVisible();
  });

  test("plays, pauses and steps, and shows the playhead", async ({ page }) => {
    await seed(page, "2.20", "date", null);
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    await expect(transport.getByRole("button", { name: "Pause" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("playback-playhead")).toBeVisible();
    await transport.getByRole("button", { name: "Pause" }).click();
    await expect(transport.getByText(/^Paused at /)).toBeVisible();
    const playhead = page.getByTestId("playback-playhead");
    const before = Number(await playhead.getAttribute("data-position"));
    await transport.getByRole("button", { name: "Step forward" }).click();
    await expect(
      transport.getByRole("button", { name: "Play", exact: true }),
    ).toBeVisible();
    // Step forward moves the playhead on to the next animation point.
    await expect
      .poll(async () => Number(await playhead.getAttribute("data-position")))
      .toBe(Math.floor(before) + 1);
    await transport.getByRole("button", { name: "4×" }).click();
    await expect(transport.getByRole("button", { name: "4×" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
