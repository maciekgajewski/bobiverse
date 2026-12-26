import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0045 amendment (26 December 2026), task B: continuous discovery and
// event labels. Chromium only: this checks app logic, not browser behaviour.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(
  page: Page,
  readThrough: string,
  mode: "date" | "chapter" = "date",
) {
  await page.addInitScript(
    ([key, version, furthest, timelineMode]) => {
      if (window.sessionStorage.getItem("playback-seeded")) return;
      window.sessionStorage.setItem("playback-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: furthest,
          displayDate: null,
          mode: timelineMode,
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [PROGRESS_KEY, NEWEST_RELEASE_NOTES_VERSION, readThrough, mode],
  );
}

async function visibleEventLabels(page: Page): Promise<number> {
  return page
    .locator(".playback-event-label")
    .evaluateAll(
      (nodes) =>
        nodes.filter(
          (node) =>
            (node as HTMLElement).style.visibility === "visible" &&
            Number.parseFloat((node as HTMLElement).style.opacity) > 0,
        ).length,
    );
}

test.describe("continuous discovery and event labels", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "App logic is checked in Chromium only.",
  );

  test("stars appear one by one during playback", async ({ page }) => {
    test.setTimeout(180_000);
    await seed(page, "4.67");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-known-system-count",
      /\d+/,
      { timeout: 20_000 },
    );
    // Record every change of the known-star count, so no step is missed
    // between samples.
    await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="star-map-canvas"]');
      const history: number[] = [];
      const record = () => {
        const value = Number(
          canvas?.getAttribute("data-known-system-count") ?? 0,
        );
        if (history.at(-1) !== value) history.push(value);
      };
      record();
      new MutationObserver(record).observe(canvas!, {
        attributes: true,
        attributeFilter: ["data-known-system-count"],
      });
      (window as unknown as { __knownHistory: number[] }).__knownHistory =
        history;
    });
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();

    await expect
      .poll(
        async () =>
          page.evaluate(() => window.__bobPlaybackMap?.status ?? "none"),
        { timeout: 120_000 },
      )
      .toBe("ended");
    const counts = await page.evaluate(
      () => (window as unknown as { __knownHistory: number[] }).__knownHistory,
    );
    const increases: number[] = [];
    for (let i = 1; i < counts.length; i += 1) {
      if (counts[i]! > counts[i - 1]!)
        increases.push(counts[i]! - counts[i - 1]!);
    }
    // Several separate increases, each small, rather than one jump per date.
    expect(increases.length).toBeGreaterThanOrEqual(3);
    expect(
      Math.max(...increases),
      `known-star count history: ${counts.join(",")}`,
    ).toBeLessThanOrEqual(2);
    expect(counts.at(-1)!).toBeGreaterThan(counts[0]!);
  });

  test("an event label shows outside playback on its date @smoke", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seed(page, "4.67");
    await page.goto("/");
    await expect(page.getByTestId("playback-transport")).toBeVisible();
    await expect
      .poll(async () => page.locator(".playback-event-label").count(), {
        timeout: 20_000,
      })
      .toBeGreaterThan(0);
    expect(await visibleEventLabels(page)).toBe(0);

    const dots = page.locator("button.date-point");
    const count = await dots.count();
    let shownAt = -1;
    for (let i = 0; i < count; i += 1) {
      await dots.nth(i).click();
      await page.waitForTimeout(150);
      if ((await visibleEventLabels(page)) > 0) {
        shownAt = i;
        break;
      }
    }
    expect(shownAt).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => window.__bobPlaybackMap?.status)).toBe(
      "idle",
    );

    // Moving As of to another date point hides it again.
    const other = shownAt + 1 < count ? shownAt + 1 : shownAt - 1;
    await dots.nth(other).click();
    await expect.poll(() => visibleEventLabels(page)).toBe(0);
    await dots.nth(shownAt).click();
    await expect.poll(() => visibleEventLabels(page)).toBeGreaterThan(0);
  });
});
