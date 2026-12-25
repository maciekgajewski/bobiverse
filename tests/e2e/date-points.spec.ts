import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0044: Date mode is a track of evenly spaced date points, each with a
// date card; the phone As-of picker's Story dates rows are the same points.
// Assertions use dates, labels and counts only.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(
  page: Page,
  readThrough: string,
  view: string,
  mode: "chapter" | "date" = "chapter",
  displayDate: string | null = null,
) {
  await page.addInitScript(
    ([key, version, furthest, chapter, m, date]) => {
      if (window.sessionStorage.getItem("date-points-seeded")) return;
      window.sessionStorage.setItem("date-points-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: chapter,
          displayDate: date,
          mode: m,
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [
      PROGRESS_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
      readThrough,
      view,
      mode,
      displayDate,
    ] as const,
  );
}

const stored = (page: Page) =>
  page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key)!) as {
        furthestChapterRead: string | null;
        displayDate: string | null;
        mode: string;
      },
    PROGRESS_KEY,
  );

const track = (page: Page) =>
  page.getByRole("group", { name: "Story date points" });
const point = (page: Page, label: string) =>
  track(page).getByRole("button", { name: new RegExp(`^${label}(,|$)`) });
const inspector = (page: Page) =>
  page.getByRole("complementary", { name: "Object inspector" });

test.describe("desktop date points", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Date mode shows evenly spaced date points up to Read through", async ({
    page,
  }) => {
    await seed(page, "1.27", "1.12", "date", "2133-08-17");
    await page.goto("/");
    await expect(track(page)).toBeVisible();
    await expect(page.locator(".date-axis")).toHaveCount(0);
    const keys = await track(page)
      .locator("button.date-point")
      .evaluateAll((buttons) =>
        buttons.map((button) => (button as HTMLElement).dataset.datePoint),
      );
    expect(keys[0]).toBe("2016");
    expect(keys).toContain("2133-08");
    expect(keys).not.toContain("2133-08-17");
    // Days are grouped: one point per month.
    expect(new Set(keys).size).toBe(keys.length);
    await expect(point(page, "2016")).toHaveClass(/year-only/);
    // A day As of highlights its month point, and the badge names the month.
    await expect(point(page, "August 2133")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(page.locator(".map-narrative-badge")).toHaveText(
      "As of August 2133",
    );
    // Every point keeps its label, and points are evenly spaced.
    const widths = await track(page)
      .locator(".date-point-entry")
      .evaluateAll((items) =>
        items.map((item) => Math.round(item.getBoundingClientRect().width)),
      );
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    // Dot centres stay evenly spaced, including across year boundaries.
    // Year markers sit on the boundary and take no width.
    const spacing = await track(page)
      .locator("button.date-point")
      .evaluateAll((buttons) => {
        const centres = buttons.map((button) => {
          const dot = button.querySelector(".date-point-dot")!;
          const rect = dot.getBoundingClientRect();
          return {
            x: rect.left + rect.width / 2,
            key: (button as HTMLElement).dataset.datePoint ?? "",
          };
        });
        const gaps = centres.slice(1).map((centre, index) => ({
          gap: centre.x - centres[index]!.x,
          crossesYear:
            centre.key.slice(0, 4) !== centres[index]!.key.slice(0, 4),
        }));
        return {
          gaps: gaps.map((item) => item.gap),
          yearGaps: gaps
            .filter((item) => item.crossesYear)
            .map((item) => item.gap),
          markers: document.querySelectorAll(".date-point-year-marker").length,
        };
      });
    expect(spacing.markers).toBeGreaterThan(0);
    expect(spacing.yearGaps.length).toBeGreaterThan(0);
    expect(
      Math.max(...spacing.gaps) - Math.min(...spacing.gaps),
    ).toBeLessThanOrEqual(1);
    const labels = await track(page)
      .locator(".date-point-label")
      .allInnerTexts();
    expect(labels.every((label) => label.trim().length > 0)).toBe(true);
    // No locked or future date points.
    await expect(track(page).locator(".locked")).toHaveCount(0);
  });

  test("scroll snapping never leaves a label clipped at the track edge", async ({
    page,
  }) => {
    await seed(page, "3.40", "3.40", "date", "2016");
    await page.goto("/");
    await expect(track(page)).toBeVisible();
    const viewport = page.locator(".date-point-viewport");
    for (const fraction of [0.13, 0.37, 0.5, 0.66]) {
      await viewport.evaluate((box, f) => {
        box.scrollLeft = (box.scrollWidth - box.clientWidth) * f + 17;
      }, fraction);
      // Wait until scrolling and snapping have settled: the scroll position
      // stays unchanged for several consecutive frames.
      await viewport.evaluate(
        (box) =>
          new Promise<void>((resolve) => {
            let last = box.scrollLeft;
            let stable = 0;
            let frames = 0;
            const tick = () => {
              frames += 1;
              if (Math.abs(box.scrollLeft - last) < 0.5) stable += 1;
              else stable = 0;
              last = box.scrollLeft;
              if ((stable >= 8 && frames >= 12) || frames > 240) resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
      );
      const clipped = await viewport.evaluate((box) => {
        const left = box.getBoundingClientRect().left;
        const right = box.getBoundingClientRect().right;
        return [
          ...box.querySelectorAll(".date-point-label, .date-point-year-marker"),
        ].some((label) => {
          const rect = label.getBoundingClientRect();
          return (
            (rect.left < left - 0.5 && rect.right > left + 0.5) ||
            (rect.left < right - 0.5 && rect.right > right + 0.5)
          );
        });
      });
      expect(clipped).toBe(false);
    }
  });

  test("a date point opens its card; stepper, chapter link and Back/Forward", async ({
    page,
  }) => {
    await seed(page, "2.10", "2.1", "date", "2016");
    await page.goto("/");
    await point(page, "2016").click();
    const card = inspector(page);
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    await expect(
      card.getByRole("button", { name: /Previous date point, unavailable/ }),
    ).toBeDisabled();

    await card.getByRole("button", { name: /^Next date point/ }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: "June 2133" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
    await expect(point(page, "June 2133")).toHaveAttribute(
      "aria-current",
      "true",
    );

    // Browser Back returns to the previous date card, Forward to this one.
    await page.goBack();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    await page.goForward();
    await expect(
      card.getByRole("heading", { level: 2, name: "June 2133" }),
    ).toBeVisible();

    // A chapter link opens the chapter card; Back returns to the date card.
    const chapterLink = card
      .locator("section", {
        has: page.getByRole("heading", { name: /Chapters at this date/ }),
      })
      .locator("button.link-button")
      .first();
    await chapterLink.click();
    await expect(
      page.getByRole("button", { name: "Chapter mode" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    await expect(
      card.getByRole("heading", { level: 2, name: "June 2133" }),
    ).toBeVisible();

    // The mode toggle closes an open date card.
    await page.getByRole("button", { name: "Chapter mode" }).click();
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Date mode" }).click();
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
  });

  test("a card with events and changes links its entities", async ({
    page,
  }) => {
    await seed(page, "3.40", "3.40", "date", "2016");
    await page.goto("/");
    const withEvents = track(page)
      .locator("button.date-point")
      .filter({ hasText: /\d+ events?/ })
      .first();
    await expect(withEvents).toBeVisible();
    await withEvents.click();
    const card = inspector(page);
    const events = card.locator("section", {
      has: page.getByRole("heading", { name: /Events at this date/ }),
    });
    const eventLink = events.locator("button.link-button").first();
    await expect(eventLink).toBeVisible();
    const changes = card.locator("section", {
      has: page.getByRole("heading", { name: /Changed at this date/ }),
    });
    await expect(changes).toBeVisible();
    await eventLink.click();
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
  });
});

test.describe("phone date points", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Story dates rows are date points, and Inspect opens the date card", async ({
    page,
  }) => {
    await seed(page, "1.27", "1.12");
    await page.goto("/");
    await page.getByTestId("as-of-pill").click();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Story dates" }).click();
    const rows = picker.getByRole("radio");
    await expect(
      picker.getByRole("radio", { name: "2016, year only" }),
    ).toBeVisible();
    await expect(
      picker.getByRole("radio", { name: "August 2133, includes days" }),
    ).toBeVisible();
    await expect(
      picker.getByRole("radio", { name: /\d+ \w+ \d{4}/ }),
    ).toHaveCount(0);
    expect(await rows.count()).toBeGreaterThan(2);
    await picker
      .getByRole("radio", { name: "August 2133, includes days" })
      .click();
    await expect(picker).toHaveCount(0);
    const card = page.getByRole("dialog", { name: "Selected object" });
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId("as-of-pill")).toHaveText("As of Aug 2133");

    await page.getByTestId("as-of-pill").click();
    await picker.getByRole("button", { name: "Inspect August 2133" }).click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    await expect(
      card.getByRole("heading", { level: 2, name: "August 2133" }),
    ).toBeVisible();
    // The phone card takes part in history: Back closes it.
    await page.goBack();
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
  });
});
