import { expect, test, type Locator, type Page } from "@playwright/test";
import scores from "../../src/venue/scores/grand-cinema.json";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { cameraSettled, openCinema } from "./helpers";

const layout = layoutVenue(parseVenue(cinema));

type S = { rankInCategory: number; category: string };
const seats = scores.seats as Record<string, S>;
const count = (c: string) => Object.values(seats).filter((s) => s.category === c).length;
const isTop = (id: string) => seats[id].rankInCategory <= Math.ceil(count(seats[id].category) * 0.1);

const dot = (page: Page, id: string) => page.getByTestId("minimap").locator(`circle[data-seat="${id}"]`);
const view = (page: Page) => page.evaluate(() => window.__focalpass!.view());

async function overlaps(a: Locator, b: Locator) {
  const [p, q] = [(await a.boundingBox())!, (await b.boundingBox())!];
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
}

test.describe("desktop mini map", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name.startsWith("phone"), "desktop layout");
  });

  test("clicking a seat on the mini map flies to it and marks it as yours", async ({ page }) => {
    await openCinema(page);
    await expect(page.getByTestId("minimap")).toBeVisible();
    await dot(page, "stalls-F-9").click();
    await expect.poll(async () => (await view(page)).seatId).toBe("stalls-F-9");
    await expect(dot(page, "stalls-F-9")).toHaveAttribute("data-current", "true");
    await expect(dot(page, "stalls-F-10")).toHaveAttribute("data-current", "false");
  });

  test("a sold seat on the map can be previewed, like in the grid", async ({ page }) => {
    await openCinema(page);
    const sold = page.getByTestId("minimap").locator('circle[data-status="sold"]').first();
    const id = (await sold.getAttribute("data-seat"))!;
    await sold.click();
    await expect.poll(async () => (await view(page)).seatId).toBe(id);
  });

  test("the map is only on the 3D view", async ({ page }) => {
    await openCinema(page);
    await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
    await expect(page.getByTestId("minimap")).toHaveCount(0);
    await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "3D" }).click();
    await expect(page.getByTestId("minimap")).toBeVisible();
  });

  test("Best views on the map dims every seat outside the top 10% and is shared with the grid", async ({ page }) => {
    await openCinema(page);
    const map = page.getByTestId("minimap");
    await map.getByRole("button", { name: "Best views" }).click();
    const ids = Object.keys(seats);
    const lit = ids.find(isTop)!;
    const dim = ids.find((id) => !isTop(id))!;
    await expect(dot(page, lit)).toHaveAttribute("data-dim", "false");
    await expect(dot(page, dim)).toHaveAttribute("data-dim", "true");
    await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
    await expect(page.getByRole("button", { name: "Best views" })).toHaveAttribute("aria-pressed", "true");
  });

  test("hiding the map keeps it hidden across seat changes", async ({ page }) => {
    await openCinema(page);
    await page.getByRole("button", { name: "Hide seat map" }).click();
    await expect(page.getByTestId("minimap").locator("svg")).toHaveCount(0);
    await page.evaluate(() => window.__focalpass!.selectSeat("stalls-G-10"));
    await cameraSettled(page);
    await expect(page.getByTestId("minimap").locator("svg")).toHaveCount(0);
    await page.getByRole("button", { name: "Show seat map" }).click();
    await expect(dot(page, "stalls-G-10")).toHaveAttribute("data-current", "true");
  });

  test("in seat view the map covers neither the dock nor the 3D/Seats toggle", async ({ page }) => {
    await openCinema(page);
    await page.evaluate(() => window.__focalpass!.selectSeat("recliners-K-4"));
    await cameraSettled(page);
    const map = page.getByTestId("minimap");
    expect(await overlaps(map, page.locator('[aria-label="Seat view controls"]'))).toBe(false);
    expect(await overlaps(map, page.getByRole("group", { name: "View mode" }))).toBe(false);
  });
});

for (const size of [{ width: 1024, height: 600 }, { width: 844, height: 390 }]) {
  test(`at ${size.width}x${size.height} the map stays clear of the dock and the toggle`, async ({ page }, info) => {
    test.skip(info.project.name.startsWith("phone"), "desktop project resized");
    await page.setViewportSize(size);
    await openCinema(page);
    await page.evaluate(() => window.__focalpass!.selectSeat("recliners-K-4"));
    await cameraSettled(page);
    const map = page.getByTestId("minimap");
    expect(await overlaps(map, page.locator('[aria-label="Seat view controls"]'))).toBe(false);
    expect(await overlaps(map, page.getByRole("group", { name: "View mode" }))).toBe(false);
    const stage = (await page.getByTestId("venue-canvas").boundingBox())!;
    const m = (await map.boundingBox())!;
    expect(m.y + m.height).toBeLessThanOrEqual(stage.y + stage.height);
  });
}

test.describe("phone seat map", () => {
  test.beforeEach(({}, info) => {
    test.skip(!info.project.name.startsWith("phone"), "phone layout");
  });

  test("the thumbnail is a 44 px+ target and opens the full seat map; picking a seat flies there and closes it", async ({ page }) => {
    await openCinema(page);
    const thumb = page.getByRole("button", { name: "Open seat map" });
    await expect(thumb).toBeVisible();
    const b = (await thumb.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    await thumb.tap();
    const sheet = page.getByRole("dialog", { name: "Seat map" });
    await expect(sheet).toBeVisible();
    const seat = sheet.getByRole("button", { name: /Row [A-Z] Seat \d+/ }).first();
    expect((await seat.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await sheet.getByRole("tab", { name: "Stalls Left" }).tap();
    await sheet.getByRole("button", { name: "Gold Row F Seat 5" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect.poll(async () => (await view(page)).seatId).toBe("stalls-F-5");
    await expect(page.getByTestId("venue-canvas")).toBeVisible();
  });

  test("browsing tabs in the sheet and closing it leaves the 3D view where it was", async ({ page }) => {
    await openCinema(page);
    await page.getByRole("button", { name: "Open seat map" }).tap();
    const sheet = page.getByRole("dialog", { name: "Seat map" });
    await sheet.getByRole("tab", { name: "Stalls Right" }).tap();
    await sheet.getByRole("tab", { name: "Recliners Left" }).tap();
    await sheet.getByRole("button", { name: "Close" }).tap();
    expect((await view(page)).mode).toBe("overview");
  });

  test("the sheet opens with the current block's tab in view and a key for every colour", async ({ page }) => {
    // the last tab in the strip sits past the right edge at phone widths
    const last = layout.sections[layout.sections.length - 1];
    await openCinema(page);
    await page.evaluate((id) => window.__focalpass!.selectSeat(id), last.seatIds[0]);
    await cameraSettled(page);
    await page.getByRole("button", { name: "Open seat map" }).tap();
    const sheet = page.getByRole("dialog", { name: "Seat map" });
    const tab = sheet.getByRole("tab", { name: last.label });
    await expect(tab).toHaveAttribute("aria-selected", "true");
    const strip = (await sheet.getByRole("tablist").boundingBox())!;
    await expect.poll(async () => {
      const t = (await tab.boundingBox())!;
      return t.x >= strip.x && t.x + t.width <= strip.x + strip.width;
    }).toBe(true);
    const key = sheet.getByTestId("seat-key");
    await expect(key).toContainText("Sold");
    await expect(key).toContainText("Your seat");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("Close shuts the sheet and the page still scrolls", async ({ page }) => {
    await openCinema(page);
    await page.getByRole("button", { name: "Open seat map" }).tap();
    await page.getByRole("dialog", { name: "Seat map" }).getByRole("button", { name: "Close" }).tap();
    await expect(page.getByRole("dialog", { name: "Seat map" })).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  });

  test("in seat view the thumbnail covers neither the view bar text, the dock nor the toggle", async ({ page }) => {
    await openCinema(page);
    await page.evaluate(() => window.__focalpass!.selectSeat("recliners-K-4"));
    await cameraSettled(page);
    const thumb = page.getByRole("button", { name: "Open seat map" });
    expect(await overlaps(thumb, page.getByTestId("view-bar").locator("[aria-live]"))).toBe(false);
    expect(await overlaps(thumb, page.locator('[aria-label="Seat view controls"]'))).toBe(false);
    expect(await overlaps(thumb, page.getByRole("group", { name: "View mode" }))).toBe(false);
  });
});
