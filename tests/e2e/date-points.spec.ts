import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0044: Date mode is a track of evenly spaced date points, each with a
// date card; the phone As-of picker's Timeline rows are the same points.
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
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" && !testInfo.tags.includes("@smoke"),
      "date-card logic e2e runs on Chromium only",
    );
  });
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

  test(
    "scroll snapping never leaves a label clipped at the track edge",
    { tag: "@smoke" },
    async ({ page }) => {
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
            ...box.querySelectorAll(
              ".date-point-label, .date-point-year-marker",
            ),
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
    },
  );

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
      has: page.getByRole("heading", { name: /Important events/ }),
    });
    const eventLink = events.locator("button.link-button").first();
    await expect(eventLink).toBeVisible();
    const changes = card.locator("section", {
      has: page.getByRole("heading", { name: /Other events/ }),
    });
    await expect(changes).toBeVisible();
    await eventLink.click();
    await expect(card.getByText("Date point", { exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
  });
});

test.describe("phone date points", () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" && !testInfo.tags.includes("@smoke"),
      "date-card logic e2e runs on Chromium only",
    );
  });
  test.use({ viewport: { width: 390, height: 844 } });

  test("Timeline rows are date points, and Inspect opens the date card", async ({
    page,
  }) => {
    await seed(page, "1.27", "1.12");
    await page.goto("/");
    await page.getByTestId("as-of-pill").click();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).click();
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

test.describe("date links in info boxes and UI-level date card link audit", () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" && !testInfo.tags.includes("@smoke"),
      "date-card logic e2e runs on Chromium only",
    );
  });
  test("desktop: date links in entity and event cards open the date card with Back/Forward, and Other events links resolve", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.30", "date", "2133-07-15");
    await page.goto("/");

    // Open Bob from the object browser and click a date link inside his card.
    const browser = page.getByRole("complementary", { name: "Object browser" });
    await browser
      .getByRole("button", { name: /^Bob\b/ })
      .first()
      .click();
    const card = inspector(page);
    await expect(
      card.getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    const dateBtn = card
      .locator("button.link-button", { hasText: /2133|2016/ })
      .first();
    await expect(dateBtn).toBeVisible();
    await dateBtn.click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    await expect(
      card.getByRole("heading", { name: /Important events/ }),
    ).toBeVisible();
    await expect(
      card.getByRole("heading", { name: /Other events/ }),
    ).toBeVisible();

    // Back returns to Bob; Forward returns to the date card.
    await card.getByRole("button", { name: "Back" }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    await card.getByRole("button", { name: "Forward" }).click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();

    // Verify every Other events link on July 2133 (with As of on a day inside the month) resolves.
    await track(page)
      .getByRole("button", { name: /^July 2133\b/ })
      .click();
    await expect(
      card.getByRole("heading", { level: 2, name: "July 2133" }),
    ).toBeVisible();
    const otherSection = card.locator("section", {
      has: page.getByRole("heading", { name: /Other events/ }),
    });
    const otherLinks = otherSection.locator("button.link-button");
    const count = await otherLinks.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      const link = otherLinks.nth(i);
      const expected = (await link.innerText()).trim();
      await link.click();
      await expect(card.locator(".date-point-details")).toHaveCount(0);
      await expect(card.locator(".empty-details")).toHaveCount(0);
      await expect(card.locator("h2").first()).toHaveText(expected);
      await card.getByRole("button", { name: "Back" }).click();
      await expect(
        card.getByRole("heading", { level: 2, name: "July 2133" }),
      ).toBeVisible();
    }
  });

  test("phone 390x844: date links in the phone sheet and Other events links on date cards resolve", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, "1.30", "1.30", "date", "2133-07-15");
    await page.goto("/");

    // Open As of -> Timeline -> July 2133 -> Inspect
    await page.getByTestId("as-of-pill").click();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).click();
    await picker.getByRole("button", { name: "Inspect July 2133" }).click();
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(
      sheet.getByRole("heading", { level: 2, name: "July 2133" }),
    ).toBeVisible();

    const otherSection = sheet.locator("section", {
      has: page.getByRole("heading", { name: /Other events/ }),
    });
    const otherLinks = otherSection.locator("button.link-button");
    const count = await otherLinks.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < Math.min(count, 5); i += 1) {
      const link = otherLinks.nth(i);
      await link.scrollIntoViewIfNeeded();
      const expected = (await link.innerText()).trim();
      await link.click();
      await expect(sheet.locator(".date-point-details")).toHaveCount(0);
      await expect(sheet.locator(".empty-details")).toHaveCount(0);
      await expect(sheet.locator("h2").first()).toHaveText(expected);
      await sheet.getByRole("button", { name: "Back" }).click();
      await expect(
        sheet.getByRole("heading", { level: 2, name: "July 2133" }),
      ).toBeVisible();
    }

    // Open Bob from Other events and click a date link inside Bob's phone sheet card.
    await otherLinks.filter({ hasText: /^Bob$/ }).first().click();
    await expect(
      sheet.getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    const dateBtn = sheet
      .locator("button.link-button", { hasText: /2133|2016/ })
      .first();
    await dateBtn.scrollIntoViewIfNeeded();
    await dateBtn.click();
    await expect(sheet.locator(".date-point-details")).toBeVisible();
    await sheet.getByRole("button", { name: "Back" }).click();
    await expect(
      sheet.getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
  });
});

// Maciej's phone screenshot: Read through 3.76, April 2205, the Other events
// rows Bill, Mario, Bart and Alpha Centauri showed raw inline markup.
async function checkApril2205Summaries(
  page: Page,
  card: ReturnType<typeof inspector>,
) {
  const summaries = card.locator(".date-point-change-summary");
  expect(await summaries.count()).toBeGreaterThanOrEqual(4);
  for (const text of await summaries.allInnerTexts()) {
    expect(text).not.toContain("[[");
  }
  const section = card.locator("section", {
    has: page.getByRole("heading", { name: /Other events/ }),
  });
  for (const row of ["Bill", "Mario", "Bart", "Alpha Centauri"]) {
    await expect(
      section.locator("li > button.link-button:not(.inline-entity-link)", {
        hasText: new RegExp("^" + row + "$"),
      }),
    ).toHaveCount(1);
  }
  const refs = section.locator("button.inline-entity-link");
  const ids = await refs.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("data-entity-id")),
  );
  for (const id of [
    "species:others",
    "location:alpha-centauri",
    "character:bill",
    "character:claude",
    "technology:replicant-matrix",
  ]) {
    expect(ids, id).toContain(id);
  }
  const count = await refs.count();
  for (let i = 0; i < count; i += 1) {
    const link = refs.nth(i);
    await link.scrollIntoViewIfNeeded();
    const expected = (await link.innerText()).trim();
    await link.click();
    await expect(card.locator(".date-point-details")).toHaveCount(0);
    await expect(card.locator(".empty-details")).toHaveCount(0);
    await expect(card.locator("h2").first()).toHaveText(expected);
    await card.getByRole("button", { name: "Back" }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: "April 2205" }),
    ).toBeVisible();
  }
}

test.describe("April 2205 summaries at Read through 3.76", () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" && !testInfo.tags.includes("@smoke"),
      "date-card logic e2e runs on Chromium only",
    );
  });
  test("desktop: summaries show no raw markup and every inline ref opens its card", async ({
    page,
  }) => {
    // Each inline ref is opened and checked; allow for load under parallel runs.
    test.setTimeout(90_000);
    await seed(page, "3.76", "3.76", "date", "2205-04");
    await page.goto("/");
    const card = inspector(page);
    const heading = card.getByRole("heading", { level: 2, name: "April 2205" });
    await expect(point(page, "April 2205")).toBeVisible();
    await point(page, "April 2205").click();
    await expect(heading).toBeVisible({ timeout: 15_000 });
    await checkApril2205Summaries(page, card);
  });

  test("phone 390x844: summaries show no raw markup and every inline ref opens its card", async ({
    page,
  }) => {
    // Each inline ref is opened and checked; allow for load under parallel runs.
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, "3.76", "3.76", "date", "2205-04");
    await page.goto("/");
    await page.getByTestId("as-of-pill").click();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).click();
    await picker.getByRole("button", { name: "Inspect April 2205" }).click();
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(
      sheet.getByRole("heading", { level: 2, name: "April 2205" }),
    ).toBeVisible();
    await checkApril2205Summaries(page, sheet);
  });
});

test.describe("date link history across modes", () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" && !testInfo.tags.includes("@smoke"),
      "date-card logic e2e runs on Chromium only",
    );
  });
  test.use({ viewport: { width: 1440, height: 900 } });

  test("chapter card, then a date link, then Back returns to the chapter card in Chapter mode", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.1");
    await page.goto("/");
    await page.locator('button[data-chapter="1.1"]').click();
    const card = inspector(page);
    const chapterHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(chapterHeading).toBeVisible();
    const chapterTitle = (await chapterHeading.innerText()).trim();

    await card
      .locator("button", { hasText: /^2016$/ })
      .first()
      .click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
    await expect(card.getByRole("button", { name: "Back" })).toBeEnabled();

    await card.getByRole("button", { name: "Back" }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });
    await expect(
      page.getByRole("button", { name: "Chapter mode" }),
    ).toHaveAttribute("aria-pressed", "true");

    await card.getByRole("button", { name: "Forward" }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });

    // Browser Back and Forward restore the same cards and modes.
    await page.goBack();
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });
    await page.goForward();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
  });

  test("journey card in Chapter mode, then a date link, then Back returns to the journey card in Chapter mode", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.30");
    await page.goto("/");
    const browser = page.getByRole("complementary", {
      name: "Object browser",
    });
    await browser
      .getByRole("button", { name: /^Bob\b/ })
      .first()
      .click();
    const card = inspector(page);
    await expect(
      card.getByRole("heading", { level: 2, name: "Bob" }),
    ).toBeVisible();
    const travel = card.getByRole("button", { name: /^Travel history/ });
    if ((await travel.getAttribute("aria-expanded")) !== "true")
      await travel.click();
    await card.locator("button.journey-link").first().click();
    const journeyHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(journeyHeading).toContainText("→");
    const journeyTitle = (await journeyHeading.innerText()).trim();

    await card
      .locator("button.link-button")
      .filter({ hasText: /\d{4}/ })
      .first()
      .click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });

    await card.getByRole("button", { name: "Back" }).click();
    await expect(
      card.getByRole("heading", { level: 2, name: journeyTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });

    await card.getByRole("button", { name: "Forward" }).click();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
  });

  test("browser Back to the empty map, then Forward twice, reopens the 2016 date card in Date mode", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.1");
    await page.goto("/");
    await page.locator('button[data-chapter="1.1"]').click();
    const card = inspector(page);
    const chapterHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(chapterHeading).toBeVisible();
    const chapterTitle = (await chapterHeading.innerText()).trim();

    await card
      .locator("button", { hasText: /^2016$/ })
      .first()
      .click();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });

    await page.goBack();
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });

    await page.goBack();
    await expect(card.getByText(/Select a map marker/)).toBeVisible();

    await page.goForward();
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });

    await page.goForward();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    await expect(card.getByText("Date point", { exact: true })).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
  });

  test("chapter card, date link, entity link, then history.go(-2) returns to the chapter card in Chapter mode", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.1");
    await page.goto("/");
    await page.locator('button[data-chapter="1.1"]').click();
    const card = inspector(page);
    const chapterHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(chapterHeading).toBeVisible();
    const chapterTitle = (await chapterHeading.innerText()).trim();

    await card
      .locator("button", { hasText: /^2016$/ })
      .first()
      .click();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();

    await card
      .locator("section.inspector-section")
      .filter({
        has: page.getByRole("heading", {
          name: /Important events|Other events/,
        }),
      })
      .locator("button.link-button")
      .first()
      .click();
    const entityHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(entityHeading).not.toHaveText("2016");
    const entityTitle = (await entityHeading.innerText()).trim();
    expect(await stored(page)).toMatchObject({ mode: "date" });

    await page.evaluate(() => history.go(-2));
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "chapter" });
    await expect(
      page.getByRole("button", { name: "Chapter mode" }),
    ).toHaveAttribute("aria-pressed", "true");

    await page.evaluate(() => history.go(2));
    await expect(
      card.getByRole("heading", { level: 2, name: entityTitle }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });
  });

  test("chapter card, date link, history.go(-2) to the empty map, then Forward returns the chapter card in Chapter mode", async ({
    page,
  }) => {
    await seed(page, "1.30", "1.1");
    await page.goto("/");
    await page.locator('button[data-chapter="1.1"]').click();
    const card = inspector(page);
    const chapterHeading = card.getByRole("heading", { level: 2 }).first();
    await expect(chapterHeading).toBeVisible();
    const chapterTitle = (await chapterHeading.innerText()).trim();

    await card
      .locator("button", { hasText: /^2016$/ })
      .first()
      .click();
    await expect(
      card.getByRole("heading", { level: 2, name: "2016" }),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({ mode: "date" });

    await page.evaluate(() => history.go(-2));
    await expect(card.getByText(/Select a map marker/)).toBeVisible();

    await page.goForward();
    await expect(
      card.getByRole("heading", { level: 2, name: chapterTitle }),
    ).toBeVisible();
    await expect(card.getByText(/Select a map marker/)).toHaveCount(0);
    expect(await stored(page)).toMatchObject({ mode: "chapter" });
    await expect(
      page.getByRole("button", { name: "Chapter mode" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
