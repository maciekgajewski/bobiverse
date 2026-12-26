import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "logic e2e runs on Chromium only");
});

// Location inspector: parent_relation label in place of "Parent"
// (BOB-20261207-AZK3A1).

async function seedChapter(page: Page, chapter: string): Promise<void> {
  await page.addInitScript((viewChapter) => {
    window.localStorage.setItem("bobiverse.whats-new.last-seen", "999.0.0");
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: viewChapter,
        viewChapter,
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  }, chapter);
}

async function inspectFromBrowser(page: Page, query: string, name: RegExp) {
  const browser = page.getByRole("complementary", { name: "Object browser" });
  await browser
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill(query);
  await browser.getByRole("button", { name }).first().click();
  return page.getByRole("complementary", { name: "Object inspector" });
}

test.describe("location parent relation label", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("Vulcan Post-Life Arcology shows Orbits Omicron2 Eridani at 4.16", async ({
    page,
  }) => {
    await seedChapter(page, "4.16");
    await page.goto("/");
    const inspector = await inspectFromBrowser(
      page,
      "Vulcan Post-Life Arcology",
      /^Vulcan Post-Life Arcology/,
    );
    await expect(
      inspector.getByRole("heading", {
        level: 2,
        name: "Vulcan Post-Life Arcology",
      }),
    ).toBeVisible();
    await expect(inspector.getByText("Orbits", { exact: true })).toBeVisible();
    await expect(
      inspector.getByRole("button", {
        name: "Orbits, location: Omicron2 Eridani",
      }),
    ).toBeVisible();
    await expect(inspector.getByText("Parent", { exact: true })).toHaveCount(0);
  });

  test("the arcology and its Orbits row stay hidden before 4.16", async ({
    page,
  }) => {
    await seedChapter(page, "4.15");
    await page.goto("/");
    const browser = page.getByRole("complementary", { name: "Object browser" });
    await browser
      .getByRole("searchbox", { name: "Search visible objects" })
      .fill("Vulcan Post-Life Arcology");
    await expect(
      browser.getByRole("button", { name: /^Vulcan Post-Life Arcology/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Orbits, location: Omicron2 Eridani" }),
    ).toHaveCount(0);
  });

  test("New Handeltown shows Located on Earth at 1.2", async ({ page }) => {
    await seedChapter(page, "1.2");
    await page.goto("/");
    const inspector = await inspectFromBrowser(
      page,
      "New Handeltown",
      /^New Handeltown/,
    );
    await expect(
      inspector.getByRole("heading", { level: 2, name: "New Handeltown" }),
    ).toBeVisible();
    await expect(
      inspector.getByText("Located on", { exact: true }),
    ).toBeVisible();
    await expect(
      inspector.getByRole("button", {
        name: "Located on, location: Earth",
      }),
    ).toBeVisible();
  });

  test("New Georgia shows Contained in West Mat Four at 3.8", async ({
    page,
  }) => {
    await seedChapter(page, "3.8");
    await page.goto("/");
    const inspector = await inspectFromBrowser(
      page,
      "New Georgia",
      /^New Georgia/,
    );
    await expect(
      inspector.getByRole("heading", { level: 2, name: "New Georgia" }),
    ).toBeVisible();
    await expect(
      inspector.getByText("Contained in", { exact: true }),
    ).toBeVisible();
    await expect(
      inspector.getByRole("button", {
        name: "Contained in, location: West Mat Four",
      }),
    ).toBeVisible();
  });
});
