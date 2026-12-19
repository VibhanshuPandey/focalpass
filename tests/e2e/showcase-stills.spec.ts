import { test } from "@playwright/test";
import { TOUR } from "../../src/showcase/tour";

/**
 * Writes the no-WebGL stills of the three film stops (the writer also emits your-turn-*.png: not used, that stop shows its screen card) (public/showcase/, converted to WebP by the caller):
 * STILLS=1 SHOT_DIR=<dir> pnpm exec playwright test showcase-stills --project=desktop --project=phone-390
 * Not a test: skipped unless STILLS=1.
 */
test("write the tour stills", async ({ page }, info) => {
  test.skip(process.env.STILLS !== "1", "writer, not a test");
  test.setTimeout(120_000);
  const aspect = info.project.name === "desktop" ? "16x9" : "portrait";
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  for (const b of TOUR) {
    await page.getByTestId("tour-card-" + b.id).evaluate((el) => el.scrollIntoView());
    await page.waitForFunction((id) => window.__focalpass!.view().seatId === id, b.seatId);
    await page.waitForTimeout(b.recline ? 4200 : 2800);
    // the picture only: no cards, hint, Back or dev panel
    await page.addStyleTag({ content: '[data-testid^="tour-card-"], [data-testid="scroll-hint"], [data-testid="tour-back"], .\\!right-0 { visibility: hidden !important; }' });
    await page.screenshot({ path: `${process.env.SHOT_DIR}/${b.id}-${aspect}.png` });
    await page.addStyleTag({ content: '[data-testid^="tour-card-"] { visibility: visible !important; }' });
  }
});
