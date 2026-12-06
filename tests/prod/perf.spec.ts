import { expect, test, type Page } from "@playwright/test";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../../src/venue/schema";
import { layoutVenue } from "../../src/venue/layout";
import { assignLods, venueTriangles } from "../../src/venue/lod";
import { eyePoint } from "../../src/venue/camera";
import { kit } from "../../src/venue/kitManifest";
import { cameraSettled } from "../e2e/helpers";
import { TOUR } from "../../src/showcase/tour";

const TRI_CAP = 150_000;
const CALL_CAP = 60;
const KIT_BYTES = 2 * 1024 * 1024;
/** kit cap + the screen picture's 300 KB */
const ASSET_BYTES = KIT_BYTES + 300 * 1024;

const { seats } = layoutVenue(parseVenue(cinema));
/** The seat whose own view draws the most seat triangles under the manifest LOD policy (computed, not hard-coded). */
const ranked = seats
  .map((s) => ({ id: s.id, tris: venueTriangles(seats, assignLods(seats, eyePoint(s), kit.standard.lodPolicy, s.id)) }))
  .sort((a, b) => b.tris - a.tris);
const worst = ranked[0];
/** Hall triangles depend on where you look (per-placement culling), so the sweep covers the top seats. */
const SWEEP_SEATS = ranked.slice(0, 3).map((r) => r.id);

async function openReady(page: Page) {
  await page.goto("/cinema");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__focalpass!.hallInstances()), { timeout: 30_000 }).not.toBeNull();
  await expect.poll(() => page.evaluate(() => window.__focalpass!.instancesTotal()), { timeout: 30_000 }).toBe(seats.filter((s) => s.access !== "wheelchair").length);
  // heaviest visitor settings: audience shown, Flat (curtains in)
  await page.evaluate(() => {
    window.__focalpass!.setAudience(true);
    window.__focalpass!.setFormat("flat");
  });
  await expect.poll(() => page.evaluate(() => window.__focalpass!.audienceInstances()?.placed ?? 0)).toBeGreaterThan(0);
}

/** Render info of a frame drawn after the scene has settled. */
async function frameInfo(page: Page) {
  await page.waitForTimeout(400);
  return page.evaluate(() => window.__focalpass!.renderInfo());
}

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone-390", width: 390, height: 664 },
]) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`overview and the worst seat view (${worst.id}) stay within ${TRI_CAP} tris and ${CALL_CAP} draw calls`, async ({ page }) => {
      await openReady(page);
      const over = await frameInfo(page);
      await page.evaluate((id) => window.__focalpass!.selectSeat(id), worst.id);
      await cameraSettled(page);
      const seat = await frameInfo(page);
      console.log(vp.name, "overview", JSON.stringify(over), "seat", worst.id, JSON.stringify(seat));
      for (const r of [over, seat]) {
        expect(r.triangles).toBeLessThanOrEqual(TRI_CAP);
        expect(r.calls).toBeLessThanOrEqual(CALL_CAP);
      }
    });
  });
}

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone-390", width: 390, height: 664 },
]) {
  test.describe(`home tour, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test(`each tour seat stays within ${TRI_CAP} tris and ${CALL_CAP} draw calls`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
      await page.goto("/");
      await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
      for (const b of TOUR) {
        await page.getByTestId("tour-card-" + b.id).evaluate((el) => el.scrollIntoView());
        await expect.poll(() => page.evaluate(() => window.__focalpass!.view().seatId), { timeout: 10_000 }).toBe(b.seatId);
        await page.waitForTimeout(b.recline ? 3200 : 2600);
        const r = await frameInfo(page);
        console.log(vp.name, "tour", b.seatId, JSON.stringify(r));
        expect(r.triangles, b.seatId).toBeLessThanOrEqual(TRI_CAP);
        expect(r.calls, b.seatId).toBeLessThanOrEqual(CALL_CAP);
      }
    });
  });
}

test.describe("look-around", () => {
  test.use({ viewport: { width: 390, height: 664 } });
  test(`every look direction from the top seats (${SWEEP_SEATS.join(", ")}) stays within budget at 390x664`, async ({ page }) => {
    await openReady(page);
    let max = { triangles: 0, calls: 0, at: "" };
    for (const id of SWEEP_SEATS) {
      await page.evaluate((s) => window.__focalpass!.selectSeat(s), id);
      await cameraSettled(page);
      for (const pitch of [-35, 0, 45])
        for (let yaw = 0; yaw < 360; yaw += 45) {
          await page.evaluate(([y, p]) => window.__focalpass!.lookDir(y, p), [yaw, pitch]);
          const r = await frameInfo(page);
          if (r.triangles > max.triangles) max = { ...r, at: `${id} yaw ${yaw} pitch ${pitch}` };
          expect(r.triangles, `${id} yaw ${yaw} pitch ${pitch}`).toBeLessThanOrEqual(TRI_CAP);
          expect(r.calls, `${id} yaw ${yaw} pitch ${pitch}`).toBeLessThanOrEqual(CALL_CAP);
        }
    }
    console.log("look-around max", JSON.stringify(max));
  });
});

test("the kit and the screen picture download in at most 2.3 MB", async ({ page }) => {
  await openReady(page);
  const bytes = await page.evaluate(() =>
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .filter((e) => e.name.includes("/models/kit/") || e.name.includes("/pictures/"))
      .reduce((n, e) => n + (e.encodedBodySize || e.transferSize), 0),
  );
  console.log("kit bytes", bytes);
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThanOrEqual(ASSET_BYTES);
});

test("a lost WebGL context falls back to the seat grid", async ({ page }) => {
  await openReady(page);
  await page.evaluate(() => {
    const c = document.querySelector("[data-testid=venue-canvas] canvas") as HTMLCanvasElement;
    (c.getContext("webgl2") ?? c.getContext("webgl"))!.getExtension("WEBGL_lose_context")!.loseContext();
  });
  await expect(page.getByText("3D view is not available on this device")).toBeVisible();
  await expect(page.getByTestId("seat-grid")).toBeVisible();
});

test("production build ships no dev panels", async ({ page }) => {
  await openReady(page);
  // only the venue canvas: drei <Stats/> would add its own canvases
  expect(await page.locator("canvas").count()).toBe(1);
  expect(await page.evaluate(() => window.__focalpass!.seatMeshes())).toBeGreaterThan(0);
});
