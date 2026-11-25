import { expect, test } from "@playwright/test";

test("production build ships no dev panels and keeps one seat mesh per tier", async ({ page }) => {
  await page.goto("/cinema");
  await page.waitForFunction(() => (window as unknown as { __focalpass?: { ready: boolean } }).__focalpass?.ready === true);
  // Only the venue canvas: drei <Stats/> would add its own canvases.
  expect(await page.locator("canvas").count()).toBe(1);
  for (const id of ["stalls-0", "stalls-1", "stalls-2", "recliners-0", "recliners-1"]) {
    await page.evaluate((s) => (window as unknown as { __focalpass: { selectSection(x: string): void } }).__focalpass.selectSection(s), id);
  }
  const meshes = await page.evaluate(() => (window as unknown as { __focalpass: { seatMeshes(): number } }).__focalpass.seatMeshes());
  expect(meshes).toBe(2);
});
