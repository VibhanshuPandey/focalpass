import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { cameraSettled, openCinema } from "./helpers";

const seats = new Map(layoutVenue(parseVenue(cinema)).seats.map((s) => [s.id, s]));
const dock = (page: Page) => page.getByRole("toolbar", { name: "Seat view controls" });

async function sitIn(page: Page, id: string) {
  await page.evaluate((s) => window.__focalpass!.selectSeat(s), id);
  await cameraSettled(page);
}

test("the dock shows in 3D seat view only, with Recline only on recliners", async ({ page }) => {
  await openCinema(page);
  await expect(dock(page)).toHaveCount(0);
  await sitIn(page, "stalls-F-9");
  await expect(dock(page)).toBeVisible();
  await expect(dock(page).getByRole("radiogroup", { name: "Lights" })).toBeVisible();
  await expect(dock(page).getByRole("radiogroup", { name: "Picture" })).toHaveCount(1);
  await expect(dock(page).getByRole("button", { name: "Audience" })).toHaveCount(1);
  await expect(dock(page).getByRole("radiogroup", { name: "Recline" })).toHaveCount(0);
  await page.getByRole("group", { name: "View mode" }).getByRole("button", { name: "Seats" }).click();
  await expect(dock(page)).toHaveCount(0);
});

test("Reclined tips the seat and lowers the eye; leaving the seat leaves nothing reclined", async ({ page }) => {
  await openCinema(page);
  await sitIn(page, "recliners-K-4");
  await dock(page).getByRole("radio", { name: "Reclined" }).click();
  await expect.poll(() => page.evaluate(() => window.__focalpass!.backDeg("recliners-K-4")), { timeout: 3_000 }).toBeLessThan(-49.5);
  const k4 = seats.get("recliners-K-4")!;
  const pose = await page.evaluate(() => window.__focalpass!.seatPose("recliners-K-4"));
  expect(pose.position[1]).toBeCloseTo(k4.position[1] + 0.95, 3);
  await expect(dock(page).getByRole("radio", { name: "Reclined" })).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("view-bar").getByRole("button", { name: "Back" }).click();
  await expect(dock(page)).toHaveCount(0);
  await sitIn(page, "stalls-F-9");
  await expect(dock(page).getByRole("radiogroup", { name: "Recline" })).toHaveCount(0);
  const f9 = seats.get("stalls-F-9")!;
  expect((await page.evaluate(() => window.__focalpass!.camera().position))[1]).toBeCloseTo(f9.position[1] + 1.15, 2);
  await sitIn(page, "recliners-K-4");
  await expect(dock(page).getByRole("radio", { name: "Upright" })).toHaveAttribute("aria-checked", "true");
});

test("Lights, Picture and Audience drive the scene", async ({ page }) => {
  await openCinema(page);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()), { timeout: 30_000 }).not.toBeNull();
  await sitIn(page, "stalls-F-9");
  await dock(page).getByRole("radio", { name: "Film" }).click();
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()?.state)).toBe("film");
  await dock(page).getByRole("radio", { name: "Flat" }).click();
  await expect.poll(() => page.evaluate(() => window.__focalpass!.format()?.format)).toBe("flat");
  const audience = dock(page).getByRole("button", { name: "Audience" });
  await expect(audience).toHaveAttribute("aria-pressed", "false");
  expect((await page.evaluate(() => window.__focalpass!.audienceInstances()))!.drawn).toBe(0);
  await audience.click();
  await expect(audience).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()!.drawn)).toBeGreaterThan(0);
});

test("every dock control is reachable, 44 px tall and clear of the 3D/Seats toggle", async ({ page }) => {
  await openCinema(page);
  await sitIn(page, "recliners-K-4");
  const toggle = await page.getByRole("group", { name: "View mode" }).boundingBox();
  const vp = page.viewportSize()!;
  const controls = dock(page).locator("button");
  const n = await controls.count();
  expect(n).toBe(8); // Upright, Reclined, Pre-show, Trailers, Film, Scope, Flat, Audience
  for (let i = 0; i < n; i++) {
    const c = controls.nth(i);
    await c.evaluate((el) => el.scrollIntoView({ inline: "nearest", block: "nearest" }));
    await page.waitForTimeout(250);
    const b = (await c.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 0.5);
    const overlaps = toggle && b.x < toggle.x + toggle.width && b.x + b.width > toggle.x && b.y < toggle.y + toggle.height && b.y + b.height > toggle.y;
    expect(overlaps).toBeFalsy();
  }
});
