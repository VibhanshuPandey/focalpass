import { expect, test, type Page } from "@playwright/test";
import { TOUR } from "../../src/showcase/tour";

type Tour = { mode: "free" | "tour"; beat: number | null };
const tour = (page: Page) => page.evaluate(() => (window as unknown as { __focalpassOpening: { tour(): Tour } }).__focalpassOpening.tour());
const seatId = (page: Page) => page.evaluate(() => window.__focalpass!.view().seatId);

/** Home with the opening already seen: lands in the seat view at Row F Seat 9. */
async function openHome(page: Page) {
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  await page.goto("/");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  await page.waitForFunction(() => (window as unknown as { __focalpassOpening?: { phase(): string } }).__focalpassOpening?.phase() === "done");
}

/** Scrolls so card i's top sits at frac of the viewport height. */
async function cardAt(page: Page, i: number, frac = 0.4) {
  await page.evaluate(
    ([id, f]) => {
      const el = document.querySelector(`[data-testid="tour-card-${id}"]`)!;
      window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - window.innerHeight * (f as number));
    },
    [TOUR[i].id, frac] as const,
  );
}

test("the page cannot scroll during the opening", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const start = page.getByRole("button", { name: "Start the show" });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();
  // what a visitor can do: wheel and keys (a script can always scroll; visitors cannot)
  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 2000);
  await page.keyboard.press("PageDown");
  await page.keyboard.press("End");
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("button", { name: "Skip" }).click();
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("each card flies to its seat; the last one reclines and dims the lights", async ({ page }) => {
  await openHome(page);
  for (let i = 0; i < 3; i++) {
    await cardAt(page, i);
    await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe(TOUR[i].seatId);
  }
  // reclined backs report a negative angle (fully reclined -50, as dock.spec.ts reads it)
  await expect.poll(() => page.evaluate(() => window.__focalpass!.backDeg("recliners-L-6") ?? 0), { timeout: 6_000 }).toBeLessThan(-30);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()?.state)).toBe("film");
});

test("the tour hides the controls and input; the top gives them back", async ({ page }, info) => {
  await openHome(page);
  await expect(page.getByTestId("scroll-hint")).toBeVisible();
  await cardAt(page, 0);
  await expect.poll(() => tour(page)).toEqual({ mode: "tour", beat: 0 });
  await expect(page.getByTestId("scroll-hint")).toBeHidden();
  expect(await page.getByTestId("venue-canvas").evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  if (info.project.name === "desktop") await expect(page.getByTestId("minimap")).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => tour(page)).toEqual({ mode: "free", beat: null });
  expect(await page.getByTestId("venue-canvas").evaluate((el) => getComputedStyle(el).pointerEvents)).not.toBe("none");
  if (info.project.name === "desktop") await expect(page.getByTestId("minimap")).toBeVisible();
  expect(await seatId(page)).toBe("stalls-F-9");
});

test("scrolling back replays the earlier beat", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 2);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
  await cardAt(page, 1);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-A-11");
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()?.state)).toBe("preshow");
});

test("a fast flick goes straight to the last card: one flight", async ({ page }) => {
  await openHome(page);
  const before = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
  await cardAt(page, 2, 0.2);
  // the first second only: once landed the recliner leans back (1.4 s), which moves the eye on purpose
  const starts = new Set<number>();
  const t0 = Date.now();
  while (Date.now() - t0 < 1000) {
    const s = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
    if (s !== null && s !== before) starts.add(s);
    await page.waitForTimeout(50);
  }
  expect(starts.size).toBe(1);
  expect(await seatId(page)).toBe("recliners-L-6");
});

test("own seat at the top, then the tour takes over", async ({ page }) => {
  await openHome(page);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await expect.poll(() => seatId(page)).toBe("stalls-C-10");
  await cardAt(page, 0);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-F-9");
});

test("a resize mid-tour recomputes the beat", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 1);
  await expect.poll(() => tour(page)).toEqual({ mode: "tour", beat: 1 });
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await page.waitForTimeout(400);
  const expected = await page.evaluate((ids) => {
    let beat: number | null = null;
    ids.forEach((id, i) => {
      if (document.querySelector(`[data-testid="tour-card-${id}"]`)!.getBoundingClientRect().top <= window.innerHeight / 2) beat = i;
    });
    return beat;
  }, TOUR.map((b) => b.id));
  expect((await tour(page)).beat).toBe(expected);
});

test("draw calls stay under the cap at every beat", async ({ page }) => {
  await openHome(page);
  for (let i = 0; i < 3; i++) {
    await cardAt(page, i);
    await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe(TOUR[i].seatId);
    await page.waitForTimeout(2600);
    expect(await page.evaluate(() => window.__focalpass!.renderInfo().calls)).toBeLessThanOrEqual(60);
  }
});

test("phone: one finger on the stage scrolls the page", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390");
  await openHome(page);
  await expect(page.getByTestId("venue-canvas")).toHaveAttribute("data-touch", "scroll");
  // one finger scrolls here, so the bar must not say "drag"
  await expect(page.getByTestId("view-bar")).toContainText("two fingers to look around");
  const b = (await page.getByTestId("venue-canvas").boundingBox())!;
  const x = b.x + b.width / 2;
  const y0 = b.y + b.height * 0.7;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - 22 * i }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});
