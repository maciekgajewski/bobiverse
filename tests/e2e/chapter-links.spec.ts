import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// Chapter links (BOB-20261115-446D62): the map badge's knowledge chapter and
// an info card's "Active / Last active in Chapter X" open that chapter's info
// card, without ever moving Read through. A link inside a card is one inspector
// history step (BOB-20261130-PTEHZH).

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(page: Page, viewChapter: string) {
  await page.addInitScript(
    ([key, version, chapter]) => {
      if (window.sessionStorage.getItem("chapter-links-seeded")) return;
      window.sessionStorage.setItem("chapter-links-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: "1.20",
          viewChapter: chapter,
          displayDate: "2145",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [PROGRESS_KEY, NEWEST_RELEASE_NOTES_VERSION, viewChapter] as const,
  );
}

async function savedProgress(page: Page) {
  return page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key)!) as {
        furthestChapterRead: string;
        viewChapter: string;
      },
    PROGRESS_KEY,
  );
}

test("desktop: the badge and an info card's recency chapter open chapter cards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "1.20");
  await page.goto("/");
  const badge = page.locator(".map-narrative-badge");
  await expect(badge).toHaveText("As of Chapter 1.20");
  const badgeLink = badge.getByRole("button", { name: "Chapter 1.20" });
  await badgeLink.focus();
  await expect(badgeLink).toBeFocused();
  await badgeLink.press("Enter");
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(inspector.locator(".chapter-seq-eyebrow-word")).toHaveText(
    "Chapter",
  );

  await page
    .getByRole("complementary", { name: "Object browser" })
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill("Garfield");
  await page
    .getByRole("complementary", { name: "Object browser" })
    .getByRole("button", { name: /Garfield/ })
    .click();
  await expect(
    inspector.getByRole("heading", { name: "Garfield" }),
  ).toBeVisible();
  await expect(inspector.getByText("Narrative-known")).toHaveCount(0);
  const recency = inspector.locator(".recency-context");
  await expect(recency).toHaveText(/^(Last active|Active) in Chapter 1\.\d+/);
  const link = recency.getByRole("button", { name: /^Chapter 1\.\d+$/ });
  const chapter = (await link.textContent())!.replace("Chapter ", "");
  await link.click();
  await expect(inspector.locator(".chapter-seq-eyebrow-word")).toHaveText(
    "Chapter",
  );
  await expect(badge).toHaveText(`As of Chapter ${chapter}`);
  expect(await savedProgress(page)).toMatchObject({
    furthestChapterRead: "1.20",
    viewChapter: chapter,
  });

  // BOB-20261130-PTEHZH: a chapter link inside a card is one history step.
  const back = inspector.getByRole("button", { name: "Back" });
  await expect(back).toBeEnabled();
  await back.click();
  await expect(
    inspector.getByRole("heading", { name: "Garfield" }),
  ).toBeVisible();
  const forward = inspector.getByRole("button", { name: "Forward" });
  await expect(forward).toBeEnabled();
  await forward.click();
  await expect(inspector.locator(".chapter-seq-eyebrow-word")).toHaveText(
    "Chapter",
  );
  expect(await savedProgress(page)).toMatchObject({
    furthestChapterRead: "1.20",
    viewChapter: chapter,
  });
});

for (const [width, height] of [
  [360, 800],
  [390, 844],
  [412, 915],
] as const) {
  test(`phone ${width}x${height}: the As-of pill fits beside Search and Reset view and Inspect › opens the chapter`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await seed(page, "1.18");
    await page.goto("/");
    // The pill opens the As-of picker, not the card; the card is one tap
    // away via Inspect › (BOB-20261202-XXR0DP).
    const pill = page.getByRole("button", {
      name: "As of Chapter 1.18. Change",
    });
    const search = page.locator(".search-pill");
    const reset = page.getByRole("button", { name: "Reset view" });
    await expect(page.locator(".map-narrative-badge")).toHaveCount(0);
    for (const element of [pill, search, reset]) {
      await expect(element).toBeVisible();
      await expect(element).toBeInViewport({ ratio: 1 });
    }
    const [p, s, r] = await Promise.all(
      [pill, search, reset].map(
        async (element) => (await element.boundingBox())!,
      ),
    );
    expect(p.x + p.width).toBeLessThanOrEqual(s.x + 0.5);
    expect(s.x + s.width).toBeLessThanOrEqual(r.x + 0.5);

    await pill.click();
    const asOf = page.getByRole("dialog", { name: "As of" });
    await expect(asOf).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Selected object" }),
    ).toHaveCount(0);
    await asOf.getByRole("button", { name: "Inspect Chapter 1.18" }).click();
    await expect(asOf).toHaveCount(0);
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(sheet.locator(".chapter-seq-eyebrow-word")).toHaveText(
      "Chapter",
    );
    expect(await savedProgress(page)).toMatchObject({
      furthestChapterRead: "1.20",
      viewChapter: "1.18",
    });
  });
}
