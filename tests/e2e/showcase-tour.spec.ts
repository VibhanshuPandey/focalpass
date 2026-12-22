import { expect, test, type Page } from "@playwright/test";
import { BEST_SEAT_EXPOSURE, TOUR } from "../../src/showcase/tour";
import cinema from "../../src/venue/venues/grand-cinema.json";
import { cameraSettled, meanLuminance } from "./helpers";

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

test("each card flies to its seat; the best seat reclines and dims the lights", async ({ page }) => {
  await openHome(page);
  for (let i = 0; i < 4; i++) {
    await cardAt(page, i);
    await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe(TOUR[i].seatId);
  }
  // the last card is back on L-6: reclined backs report a negative angle (fully reclined -50, as dock.spec.ts reads it)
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
  // back above the cards: the overview again, the screen asking to scroll (showcase v2)
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as { picture(): { picture: string } }).picture().picture)).toBe("scroll");
});

test("the home page opens on the overview with the screen asking to scroll", async ({ page }) => {
  await openHome(page);
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as { picture(): { picture: string } }).picture().picture)).toBe("scroll");
  // leaving the overview at the top (a block, a seat) puts the film back on the screen
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await expect.poll(() => page.evaluate(() => (window.__focalpass as unknown as { picture(): { picture: string } }).picture().picture)).toBe("film");
});

test("scrolling back replays the earlier beat", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
  await cardAt(page, 2);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-F-9");
  await expect.poll(() => page.evaluate(() => window.__focalpass!.lighting()?.state)).toBe("preshow");
});

test("a fast flick goes straight to the last card: one flight", async ({ page }) => {
  await openHome(page);
  const before = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
  await cardAt(page, 3, 0.2);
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
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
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
  for (let i = 0; i < 4; i++) {
    await cardAt(page, i);
    await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe(TOUR[i].seatId);
    await page.waitForTimeout(2600);
    expect(await page.evaluate(() => window.__focalpass!.renderInfo().calls)).toBeLessThanOrEqual(60);
  }
});

/**
 * The hall frame at a stop with the cards hidden: mean luma of the whole frame and of the picture's bounding box,
 * and the picture's width as a share of the frame (unclipped). Scope picture on the curved screen.
 */
async function stopFrame(page: Page) {
  const { width: W, height: H, curveRadius: R, elevation: E } = cinema.screen;
  const ph = W / 2.39;
  const bottom = E + (H - ph) / 2;
  const a = W / R / 2;
  const ex = R * Math.sin(a);
  const ez = R * (1 - Math.cos(a));
  const pts: [number, number, number][] = [[-ex, bottom, ez], [ex, bottom, ez], [-ex, bottom + ph, ez], [ex, bottom + ph, ez], [0, bottom, 0], [0, bottom + ph, 0]];
  const hide = await page.addStyleTag({ content: '[data-testid^="tour-card-"], [data-testid="scroll-hint"] { visibility: hidden !important; }' });
  const vp = page.viewportSize()!;
  const sp = await page.evaluate((p) => p.map((w) => window.__focalpass!.worldScreen(w)), pts);
  const xs = sp.map((p) => p.x);
  const ys = sp.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs));
  const x1 = Math.min(vp.width, Math.max(...xs));
  const y0 = Math.max(0, Math.min(...ys));
  const y1 = Math.min(vp.height, Math.max(...ys));
  const frame = await meanLuminance(page);
  const screen = await meanLuminance(page, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  await hide.evaluate((el) => el.parentNode?.removeChild(el));
  return { frame, screen, width: (Math.max(...xs) - Math.min(...xs)) / vp.width };
}

// owner review 2026-12-18: the best seat looked darker and smaller than the flagged front-row seat. Measured (task 3):
// before, the best seat's frame was 0.33x the front row's on desktop (0.07 vs 0.22) while its picture was brighter.
// The camera and lens stay honest (a farther screen is smaller), so the width is only held at the measured geometry.
const FAIR_FRAME = 0.55;
const HONEST_WIDTH: Record<string, number> = { desktop: 0.37, "phone-390": 1.0, "phone-360": 1.0 };
test("best seat is not darker than the flagged seat", async ({ page }, info) => {
  await openHome(page);
  await cardAt(page, 0);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
  await expect.poll(() => page.evaluate(() => window.__focalpass!.backDeg("recliners-L-6") ?? 0), { timeout: 6_000 }).toBeLessThan(-30);
  await cameraSettled(page);
  await page.waitForTimeout(1400); // the lights and exposure ease over 1.2 s
  const best = await stopFrame(page);
  await cardAt(page, 1);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-A-11");
  await cameraSettled(page);
  await page.waitForTimeout(1400);
  const close = await stopFrame(page);
  console.log(`stop frames ${info.project.name}: best ${JSON.stringify(best)} tooClose ${JSON.stringify(close)}`);
  expect(best.frame).toBeGreaterThanOrEqual(FAIR_FRAME * close.frame);
  expect(best.screen).toBeGreaterThanOrEqual(0.85 * close.screen);
  expect(best.width).toBeGreaterThanOrEqual(HONEST_WIDTH[info.project.name]);
});

const exposureOf = (page: Page) => page.evaluate(() => window.__focalpass!.exposure());
test("the lifted exposure is Row L's only: the next stop and the top are back at 1", async ({ page }) => {
  await openHome(page);
  const exposure = () => exposureOf(page);
  expect(await exposure()).toBe(1);
  await cardAt(page, 0);
  await expect.poll(exposure, { timeout: 6_000 }).toBeGreaterThan(2);
  await cardAt(page, 1);
  await expect.poll(exposure, { timeout: 6_000 }).toBe(1);
  await cardAt(page, 0);
  await expect.poll(exposure, { timeout: 6_000 }).toBeGreaterThan(2);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(exposure, { timeout: 6_000 }).toBe(1);
  // Back from the best seat too
  await cardAt(page, 0);
  await expect.poll(exposure, { timeout: 6_000 }).toBeGreaterThan(2);
  await page.getByTestId("tour-back").click();
  await expect.poll(exposure, { timeout: 6_000 }).toBe(1);
});

test("Your turn ends on Row L as bright as the tour began, and a seat picked there goes back to 1", async ({ page }) => {
  await openHome(page);
  const exposure = () => exposureOf(page);
  await cardAt(page, 3);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
  await expect.poll(exposure, { timeout: 6_000 }).toBeCloseTo(BEST_SEAT_EXPOSURE, 2);
  await page.waitForTimeout(400); // past the beat settle, so the stop is not re-applied over the pick
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await expect.poll(exposure, { timeout: 6_000 }).toBe(1);
  await expect.poll(() => pic(page)).toBe("film");
});

test("other Lights picked at Your turn put the exposure back to 1", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("recliners-L-6");
  await expect.poll(() => exposureOf(page), { timeout: 6_000 }).toBeCloseTo(BEST_SEAT_EXPOSURE, 2);
  await page.waitForTimeout(400); // past the beat settle
  await page.evaluate(() => window.__focalpass!.setLighting("preshow"));
  await expect.poll(() => exposureOf(page), { timeout: 6_000 }).toBe(1);
  // scrolling back up to the best seat lifts it again
  await cardAt(page, 0);
  await expect.poll(() => exposureOf(page), { timeout: 6_000 }).toBeGreaterThan(2);
});

test("phone: one finger on the stage scrolls the page", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390");
  await openHome(page);
  await expect(page.getByTestId("venue-canvas")).toHaveAttribute("data-touch", "scroll");
  // one finger scrolls here, so a seat view's bar must not say "drag" (the page now opens on the overview)
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-F-9"));
  await expect(page.getByTestId("view-bar")).toContainText("two fingers to look around");
  await page.evaluate(() => window.__focalpass!.showOverview(true));
  const b = (await page.getByTestId("venue-canvas").boundingBox())!;
  const x = b.x + b.width / 2;
  const y0 = b.y + b.height * 0.7;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - 22 * i }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test("a real wheel flick past every card flies only to the last seat", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "mouse wheel");
  await openHome(page);
  await page.evaluate(() => {
    const w = window as unknown as { __seats: string[] };
    w.__seats = [];
    const tick = () => {
      const s = window.__focalpass!.view().seatId ?? "";
      if (w.__seats[w.__seats.length - 1] !== s) w.__seats.push(s);
      requestAnimationFrame(tick);
    };
    tick();
  });
  await page.mouse.move(700, 450);
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => (window as unknown as { __seats: string[] }).__seats);
  // from the overview (no seat) straight to the last stop's seat: one flight
  expect(seen).toEqual(["", "recliners-L-6"]);
});

test("the tour shows the 3D hall even if the visitor switched to the seat grid at the top", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "the 3D/Seats toggle on phones");
  await openHome(page);
  await page.getByRole("button", { name: "Seats" }).click();
  await expect(page.getByTestId("seat-grid")).toBeVisible();
  await cardAt(page, 0);
  await expect.poll(() => tour(page)).toEqual({ mode: "tour", beat: 0 });
  await expect(page.getByTestId("seat-grid")).toBeHidden();
  await expect(page.getByTestId("venue-canvas")).toBeVisible();
});

test("a stage shorter than the window (mobile address bar hidden) is still free mode at the top", async ({ page }) => {
  await openHome(page);
  // svh < innerHeight, as on a phone whose URL bar has collapsed
  await page.addStyleTag({ content: "section.sticky { height: calc(100svh - 120px) !important; }" });
  await page.evaluate(() => window.scrollTo(0, 1));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  expect(await tour(page)).toEqual({ mode: "free", beat: null });
});

const pic = (page: Page) => page.evaluate(() => (window.__focalpass as unknown as { picture(): { picture: string } }).picture().picture);
const inputOff = (page: Page) => page.getByTestId("venue-canvas").evaluate((el) => getComputedStyle(el).pointerEvents === "none");

test("the scroll cue says what scrolling does", async ({ page }) => {
  await openHome(page);
  await expect(page.getByTestId("scroll-hint")).toContainText("Scroll for the tour");
});

test("the last stop: Your turn on the screen and the controls come back by themselves", async ({ page }, info) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => pic(page), { timeout: 5_000 }).toBe("yourturn");
  await expect.poll(() => inputOff(page)).toBe(false);
  await expect(page.getByTestId("tour-back")).toHaveCount(0);
  await expect(page.getByTestId("view-bar")).toBeVisible();
  if (info.project.name === "desktop") await expect(page.getByTestId("minimap")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pick any seat" })).toHaveCount(0);
});

test("scrolling up from the last stop to the one before it hides the controls again on F-9", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => inputOff(page), { timeout: 5_000 }).toBe(false);
  await cardAt(page, 2);
  await expect.poll(() => inputOff(page)).toBe(true);
  await expect.poll(() => pic(page)).toBe("film");
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-F-9");
});

test("a seat picked at the last stop, then back to the top: the overview", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => inputOff(page), { timeout: 5_000 }).toBe(false);
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await expect.poll(() => seatId(page)).toBe("stalls-C-10");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode), { timeout: 5_000 }).toBe("overview");
  await expect.poll(() => pic(page)).toBe("scroll");
});

test("at Your turn the cards before it clear off the controls", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 2);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-F-9");
  // Your turn has started (its top is past the middle) while Row F's card is still on screen, over the view bar
  await cardAt(page, 3, 0.45);
  await expect.poll(() => inputOff(page), { timeout: 5_000 }).toBe(false);
  const caption = page.getByTestId("tour-card-your-seat").getByTestId("tour-caption");
  const box = (await caption.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(0); // still in the viewport
  await expect.poll(() => caption.evaluate((el) => getComputedStyle(el).opacity), { timeout: 3_000 }).toBe("0");
  await expect(caption).toHaveCSS("visibility", "hidden");
  // back up to Row F: its card is there again
  await cardAt(page, 2);
  await expect.poll(() => caption.evaluate((el) => getComputedStyle(el).opacity), { timeout: 3_000 }).toBe("1");
});

test("a seat picked the moment the controls come back at Your turn is kept", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 2);
  await expect.poll(() => seatId(page), { timeout: 5_000 }).toBe("stalls-F-9");
  await cardAt(page, 3);
  // pick on the very frame the controls come back, inside the 150 ms the stop waits for the scroll to rest
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid="venue-canvas"]')!).pointerEvents !== "none", null, { polling: "raf", timeout: 5_000 });
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await page.waitForTimeout(600); // past the beat settle and the recline delay
  expect(await seatId(page)).toBe("stalls-C-10");
});

test("Back during the tour returns to the overview, with no flight after it", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 1);
  await page.waitForTimeout(300); // the stop has started flying
  await page.getByTestId("tour-back").click();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
  await page.waitForTimeout(400);
  const fly = await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__focalpass!.fly()?.startMs ?? null)).toBe(fly);
  expect(await page.evaluate(() => window.__focalpass!.view().mode)).toBe("overview");
  await expect.poll(() => pic(page)).toBe("scroll");
});

test("a seat picked at the last stop shows the film, not the Your turn card", async ({ page }) => {
  await openHome(page);
  await cardAt(page, 3);
  await expect.poll(() => pic(page), { timeout: 5_000 }).toBe("yourturn");
  await page.evaluate(() => window.__focalpass!.selectSeat("stalls-C-10"));
  await expect.poll(() => pic(page), { timeout: 3_000 }).toBe("film");
});

test("Back keeps keyboard focus on the page, not lost to the body", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard");
  await openHome(page);
  await cardAt(page, 1);
  await page.getByTestId("tour-back").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).toBe("view-bar");
});

test("a repeat visit with slow 3D files does not wait on a black screen", async ({ page }) => {
  await page.route(/\/models\/kit\/|\/pictures\/screen\.webp/, async (route) => {
    await new Promise((r) => setTimeout(r, 12_000));
    await route.continue();
  });
  await page.addInitScript(() => localStorage.setItem("focalpass.opening.seen", "1"));
  const t0 = Date.now();
  await page.goto("/");
  await page.waitForFunction(() => (window as unknown as { __focalpassOpening?: { phase(): string } }).__focalpassOpening?.phase() === "done", null, { timeout: 15_000 });
  expect(Date.now() - t0).toBeLessThan(6_000);
});
