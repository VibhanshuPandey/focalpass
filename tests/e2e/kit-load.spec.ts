import { expect, test } from "@playwright/test";
import { openCinema } from "./helpers";

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "loader behaviour is the same on every size");
});

test("the Blender kit loads: 3 LODs per seat type and every hall module", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.kit()), { timeout: 30_000 }).toEqual({
    standard: 3,
    recliner: 3,
    hallModules: 18,
  });
});

test("if the kit cannot load, the phase-1 seats still show and the grid still works", async ({ page }) => {
  await page.route("**/models/kit/**", (r) => r.abort());
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.seatMeshes()), { timeout: 15_000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__focalpass!.kit())).toBeNull();
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  await expect(page.getByTestId("seat-grid").getByRole("button", { name: /Row [A-Z] Seat \d+/ }).first()).toBeVisible();
});
