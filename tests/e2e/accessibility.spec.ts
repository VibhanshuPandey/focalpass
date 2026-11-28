import { expect, test } from "@playwright/test";
import { cameraGap, cameraSettled, openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name === "phone-360", "desktop and 390 cover the layouts");
});

async function kitReady(page: import("@playwright/test").Page) {
  await expect.poll(() => page.evaluate(() => window.__focalpass!.markers()), { timeout: 30_000 }).toEqual({ wheelchair: 2, companion: 2 });
}

test("the grid marks wheelchair spaces, companion seats and aisle seats", async ({ page }) => {
  await openCinema(page);
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  await page.getByRole("tab", { name: "Stalls Left" }).click();
  const grid = page.getByTestId("seat-grid");
  await expect(grid.getByRole("button", { name: /Row A Seat 1, wheelchair space/ })).toBeVisible();
  await expect(grid.getByRole("button", { name: /Row A Seat 2, companion seat/ })).toBeVisible();
  await expect(grid.getByRole("button", { name: /Row A Seat 5\b.*aisle seat/ })).toBeVisible();
  await expect(grid.getByRole("button", { name: /Row A Seat 3\b/ })).not.toHaveAccessibleName(/aisle|wheelchair|companion/);
});

test("a wheelchair space opens a normal seat view and has no seat mesh in it", async ({ page }) => {
  await openCinema(page);
  await kitReady(page);
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  await page.getByRole("tab", { name: "Stalls Left" }).click();
  await page.getByTestId("seat-grid").getByRole("button", { name: /Row A Seat 1, wheelchair space/ }).click();
  await expect(page.getByTestId("view-bar")).toContainText("Wheelchair space");
  await cameraSettled(page);
  expect((await cameraGap(page, "stalls-A-1")).pos).toBeLessThan(0.05);

  await page.evaluate(() => window.__focalpass!.selectSection("stalls-0"));
  await cameraSettled(page);
  const p = await page.evaluate(() => window.__focalpass!.seatScreen("stalls-A-1"));
  const hit = await page.evaluate(({ x, y }) => window.__focalpass!.hitAt(x, y), p);
  expect(hit?.seatId).not.toBe("stalls-A-1");
  expect(await page.evaluate(() => window.__focalpass!.instancesTotal())).toBe(238);
});

test("the seat view names aisle and companion seats", async ({ page }) => {
  await openCinema(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-A-2"));
  await expect(page.getByTestId("view-bar")).toContainText("Companion seat");
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-5"));
  await expect(page.getByTestId("view-bar")).toContainText("Aisle seat");
});
