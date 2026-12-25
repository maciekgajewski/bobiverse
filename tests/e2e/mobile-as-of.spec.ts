import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// Compact "As of" pill and picker (BOB-20261202-XXR0DP): the depicted state
// of the approved design, Read through = Book 1 · Ch 27, viewing 1.12.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(page: Page, readThrough: string, view: string) {
  await page.addInitScript(
    ([key, version, furthest, chapter]) => {
      if (window.sessionStorage.getItem("as-of-seeded")) return;
      window.sessionStorage.setItem("as-of-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: chapter,
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [PROGRESS_KEY, NEWEST_RELEASE_NOTES_VERSION, readThrough, view] as const,
  );
}

const stored = (page: Page) =>
  page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key)!) as {
        furthestChapterRead: string | null;
        viewChapter: string | null;
        mode: string;
      },
    PROGRESS_KEY,
  );

const pill = (page: Page) => page.getByTestId("as-of-pill");
const sheet = (page: Page) => page.getByRole("dialog", { name: "As of" });

async function openSheet(page: Page) {
  await pill(page).click();
  await expect(sheet(page)).toBeVisible();
  return sheet(page);
}

async function expectNoPageOverflow(page: Page, width: number) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

test("portrait 390x844: the pill opens a bottom sheet of unlocked chapters and rows apply without a card", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  await expect(page.locator(".map-narrative-badge")).toHaveCount(0);
  const asOf = page.getByRole("button", { name: "As of Chapter 1.12. Change" });
  await expect(asOf).toHaveText("As of Chapter 1.12");
  await expect(asOf).toHaveAttribute("aria-expanded", "false");
  const search = page.locator("#map-stage").getByRole("button", {
    name: "Search",
  });
  const [pillBox, searchBox] = await Promise.all([
    asOf.boundingBox(),
    search.boundingBox(),
  ]);
  expect(pillBox!.height).toBeCloseTo(44, 0);
  expect(pillBox!.x + pillBox!.width).toBeLessThanOrEqual(searchBox!.x);
  expect(Math.abs(pillBox!.y - searchBox!.y)).toBeLessThan(1);

  const picker = await openSheet(page);
  await expect(asOf).toBeHidden();
  const box = (await picker.boundingBox())!;
  expect(box.x).toBeLessThanOrEqual(1);
  expect(box.x + box.width).toBeGreaterThanOrEqual(389);
  expect(box.y + box.height).toBeGreaterThanOrEqual(843);
  expect(box.y).toBeGreaterThan(100);
  await expect(picker.getByRole("heading", { name: "As of" })).toBeVisible();
  await expect(picker.getByText("Chapter 1.12 · 17 August 2133")).toBeVisible();
  await expect(picker.getByRole("tab")).toHaveText(["Book 1", "Story dates"]);
  const rows = picker.getByRole("radio");
  await expect(rows).toHaveCount(27);
  await expect(
    picker.getByRole("radio", { name: "Book 1, Chapter 28" }),
  ).toHaveCount(0);
  const active = picker.getByRole("radio", { name: "Book 1, Chapter 12" });
  await expect(active).toHaveAttribute("aria-checked", "true");
  await expect(active).toBeFocused();
  await expect(active).toBeInViewport({ ratio: 1 });
  for (const control of [
    picker.getByRole("button", { name: "Close" }),
    picker.getByRole("button", { name: "Inspect Chapter 1.12" }),
    picker.getByRole("tab", { name: "Book 1" }),
    picker.getByRole("button", { name: "Latest read, Chapter 1.27" }),
    picker.getByRole("button", { name: "Pre-book zero state" }),
    picker.getByRole("button", { name: "Change Read through" }),
  ]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  }
  expect((await active.boundingBox())!.height).toBeGreaterThanOrEqual(47.5);
  await expect(
    picker.getByText("Read through · Book 1 · Ch 27"),
  ).toBeInViewport();
  await expectNoPageOverflow(page, 390);

  await picker.getByRole("radio", { name: "Book 1, Chapter 10" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Selected object" }),
  ).toHaveCount(0);
  await expect(pill(page)).toHaveText("As of Chapter 1.10");
  await expect(pill(page)).toBeFocused();
  await expect(page.locator("#topbar-read-through")).toHaveText("1 · Ch 27");
  expect(await stored(page)).toMatchObject({
    furthestChapterRead: "1.27",
    viewChapter: "1.10",
    mode: "chapter",
  });

  // Quick jumps: Latest read, then the pre-book zero state.
  await (
    await openSheet(page)
  )
    .getByRole("button", { name: "Latest read, Chapter 1.27" })
    .click();
  await expect(pill(page)).toHaveText("As of Chapter 1.27");
  await (
    await openSheet(page)
  )
    .getByRole("button", { name: "Pre-book zero state" })
    .click();
  await expect(pill(page)).toHaveText("As of Pre-book");
  expect(await stored(page)).toMatchObject({
    furthestChapterRead: "1.27",
    viewChapter: null,
  });
  const zero = await openSheet(page);
  await expect(
    zero.getByRole("button", { name: "Pre-book zero state" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(zero.getByRole("button", { name: /^Inspect/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
});

test("portrait 390x844: Story dates is a vertical list and Inspect › opens the card", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  let picker = await openSheet(page);
  await picker.getByRole("radio", { name: "Book 1, Chapter 12" }).focus();
  await picker.getByRole("button", { name: "Inspect Chapter 1.12" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const card = page.getByRole("dialog", { name: "Selected object" });
  await expect(card.locator(".chapter-seq-current")).toHaveText("1.12");
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);

  picker = await openSheet(page);
  await picker.getByRole("tab", { name: "Story dates" }).click();
  await expect(picker.locator(".date-axis")).toHaveCount(0);
  await expect(picker.locator(".as-of-year").first()).toBeVisible();
  const date = picker.getByRole("radio", {
    name: "August 2133, includes days",
  });
  await expect(date).toHaveAccessibleDescription(/^Revealed in Chapters? /);
  const dateRows = await picker.getByRole("radio").all();
  const tops: number[] = [];
  for (const row of dateRows.slice(0, 4))
    tops.push((await row.boundingBox())!.y);
  for (let index = 1; index < tops.length; index += 1)
    expect(tops[index]!).toBeGreaterThan(tops[index - 1]!);
  await date.click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await expect(pill(page)).toHaveText("As of Aug 2133");
  expect(await stored(page)).toMatchObject({
    furthestChapterRead: "1.27",
    mode: "date",
  });
  picker = await openSheet(page);
  await expect(picker.getByText("Story date · August 2133")).toBeVisible();
  await expect(
    picker.getByRole("tab", { name: "Story dates" }),
  ).toHaveAttribute("aria-selected", "true");
  await picker.getByRole("button", { name: "Inspect August 2133" }).click();
  await expect(card.getByText("Date point", { exact: true })).toBeVisible();
  await expect(
    card.getByRole("heading", { name: "August 2133", exact: true }),
  ).toBeVisible();
});

test("portrait 390x844: footer Change opens the Read through picker and its confirmation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  const picker = await openSheet(page);
  await picker.getByRole("button", { name: "Change Read through" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const readThrough = page.getByRole("dialog", { name: "Read through" });
  await expect(readThrough).toBeVisible();
  await readThrough
    .getByRole("radio", { name: "Book 1 · Chapter 28", exact: true })
    .click();
  const confirm = page.getByRole("dialog", { name: "Confirm read progress" });
  await expect(confirm).toBeVisible();
  expect((await stored(page)).furthestChapterRead).toBe("1.27");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  expect(await stored(page)).toMatchObject({
    furthestChapterRead: "1.27",
    viewChapter: "1.12",
  });
  await expect(page.locator("#topbar-read-through")).toHaveText("1 · Ch 27");
});

test("320x640: the pill keeps 18px beside Search and the quick jumps fit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  const map = page.locator("#map-stage");
  const search = map.getByRole("button", { name: "Search" });
  const reset = map.getByRole("button", { name: "Reset view" });
  await expect(pill(page)).toHaveText("As of Chapter 1.12");
  const [p, s, r] = (await Promise.all([
    pill(page).boundingBox(),
    search.boundingBox(),
    reset.boundingBox(),
  ])) as { x: number; width: number }[];
  expect(p.x + p.width).toBeLessThanOrEqual(s.x);
  expect(r.x - (s.x + s.width)).toBeGreaterThanOrEqual(18);
  expect(
    await page
      .locator(".as-of-pill-value")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await expectNoPageOverflow(page, 320);

  const picker = await openSheet(page);
  const latest = picker.getByRole("button", {
    name: "Latest read, Chapter 1.27",
  });
  await expect(latest).toHaveText("Latest read· Ch 27");
  for (const jump of [
    latest,
    picker.getByRole("button", { name: "Pre-book zero state" }),
  ]) {
    const fits = await jump.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return (
        element.scrollWidth <= element.clientWidth + 1 &&
        [...element.children]
          .filter((child) => getComputedStyle(child).display !== "none")
          .every((child) => {
            const inner = child.getBoundingClientRect();
            return (
              inner.left >= box.left - 0.5 && inner.right <= box.right + 0.5
            );
          })
      );
    });
    expect(fits).toBe(true);
    const box = (await jump.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  for (const control of [
    picker.getByRole("button", { name: "Inspect Chapter 1.12" }),
    picker.getByRole("button", { name: "Close" }),
    picker.getByRole("button", { name: "Change Read through" }),
  ]) {
    const box = (await control.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await expectNoPageOverflow(page, 320);
});

test("landscape 844x390: the picker is a right-hand drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  await expect(pill(page)).toBeVisible();
  const picker = await openSheet(page);
  const box = (await picker.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThanOrEqual(843);
  expect(box.y).toBeLessThanOrEqual(1);
  expect(box.y + box.height).toBeGreaterThanOrEqual(389);
  expect(box.width).toBeLessThanOrEqual(384.5);
  expect(box.x).toBeGreaterThan(400);
  const active = picker.getByRole("radio", { name: "Book 1, Chapter 12" });
  await expect(active).toBeInViewport({ ratio: 1 });
  expect((await active.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await expect(
    picker.getByRole("button", { name: "Change Read through" }),
  ).toBeInViewport({ ratio: 1 });
  await expect(
    picker.getByRole("button", { name: "Inspect Chapter 1.12" }),
  ).toBeInViewport({ ratio: 1 });
  await picker.getByRole("radio", { name: "Book 1, Chapter 11" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(pill(page)).toHaveText("As of Chapter 1.11");
});

test("desktop 1440x900: the badge, its chapter link and the dock are unchanged", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "1.27", "1.12");
  await page.goto("/");
  await expect(page.locator(".as-of-pill")).toHaveCount(0);
  const badge = page.locator(".map-narrative-badge");
  await expect(badge).toHaveText("As of Chapter 1.12");
  await expect(page.locator(".timeline-dock").first()).toBeVisible();
  await expect(page.locator("#desktop-knowledge-through")).toHaveValue("1.12");
  await badge.getByRole("button", { name: "Chapter 1.12" }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .locator(".chapter-seq-current"),
  ).toHaveText("1.12");
  await expect(page.getByRole("dialog", { name: "As of" })).toHaveCount(0);
});
