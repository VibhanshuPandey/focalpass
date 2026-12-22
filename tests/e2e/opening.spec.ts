import { expect, test, type Page } from "@playwright/test";

type OpeningHook = {
  phase(): string;
  t(): number;
  audio(): { ctx: boolean; level: number | null; humLoop: boolean };
};
declare global {
  interface Window {
    __focalpassOpening?: OpeningHook;
    __focalpassOpeningTest?: { delayReadyMs?: number };
  }
}

const phase = (page: Page) => page.evaluate(() => window.__focalpassOpening?.phase() ?? "none");
const start = (page: Page) => page.getByRole("button", { name: "Start the show" });

async function fresh(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(start(page)).toBeEnabled({ timeout: 30_000 });
}

const overview = (page: Page) => page.evaluate(() => window.__focalpass!.view().mode);
const screenPic = (page: Page) => page.evaluate(() => (window.__focalpass as unknown as { picture(): { picture: string } }).picture().picture);

test("first visit: one action and Skip, then the film runs to the overview in about 10 s", async ({ page }) => {
  await fresh(page);
  await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
  const box = (await start(page).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await phase(page)).toBe("gate");
  await start(page).click();
  const t0 = Date.now();
  const seen = new Set<string>();
  while (Date.now() - t0 < 14_000) {
    const p = await phase(page);
    seen.add(p);
    if (p === "done") break;
    await page.waitForTimeout(150);
  }
  expect((Date.now() - t0) / 1000).toBeLessThan(11.5);
  expect([...seen]).toEqual(expect.arrayContaining(["film", "ride", "title", "done"]));
  // showcase v2 (owner 2026-12-06): the title at Row F, then the camera rises to the overview, where the screen
  // tells the visitor to scroll
  await expect.poll(() => overview(page)).toBe("overview");
  expect(await page.evaluate(() => window.__focalpass!.lighting().state)).toBe("preshow");
  await expect.poll(() => screenPic(page)).toBe("scroll");
  await expect(page.getByTestId("opening")).toHaveCount(0);
  // the room tone and music fade out instead of being cut
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.audio().level ?? 0), { timeout: 1500, intervals: [50] }).toBeLessThan(0.02);
});

test("Skip ends it at once and fades the sound", async ({ page }) => {
  await fresh(page);
  await start(page).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Skip" }).click();
  const clicked = Date.now();
  await expect.poll(() => phase(page), { timeout: 500, intervals: [50] }).toBe("done");
  // the 0.3 s fade, measured from the click (the audio clock trails the wall clock by a render quantum or two)
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.audio().level ?? 0), { timeout: 1000, intervals: [50] }).toBeLessThan(0.02);
  expect(Date.now() - clicked).toBeLessThan(600);
  await expect.poll(() => overview(page)).toBe("overview");
  await expect.poll(() => screenPic(page)).toBe("scroll");
});

test("Esc during the ride skips too", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard");
  await fresh(page);
  await start(page).click();
  await expect.poll(() => phase(page), { timeout: 8_000 }).toBe("ride");
  await page.keyboard.press("Escape");
  await expect.poll(() => phase(page), { timeout: 500 }).toBe("done");
  await expect.poll(() => overview(page), { timeout: 500, intervals: [16] }).toBe("overview");
});

test("a later visit lands straight in the overview, silent", async ({ page }) => {
  await fresh(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await page.reload();
  await page.waitForFunction(() => window.__focalpassOpening?.phase() === "done");
  await expect(start(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__focalpassOpening!.audio().ctx)).toBe(false);
  await page.waitForFunction(() => window.__focalpass?.ready === true);
  await expect.poll(() => overview(page)).toBe("overview");
  await expect.poll(() => screenPic(page)).toBe("scroll");
});

test("reduced motion: no film, no sound", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__focalpassOpening?.phase() === "done");
  await expect(start(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__focalpassOpening!.audio().ctx)).toBe(false);
  await page.waitForFunction(() => window.__focalpass?.ready === true);
  await expect.poll(() => overview(page)).toBe("overview");
  await expect.poll(() => screenPic(page)).toBe("scroll");
  // reduced motion: a cut, no rise (the camera is already on the overview pose, not flying)
  const g = await page.evaluate(() => {
    const h = window.__focalpass!;
    const a = h.camera().position;
    return new Promise<number>((res) => setTimeout(() => { const b = h.camera().position; res(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }, 400));
  });
  expect(g).toBeLessThan(0.01);
});

test("a slow scene holds the bloom at most 1.5 s, with the hum still going", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "timing covered on desktop and 390");
  await page.addInitScript(() => {
    window.__focalpassOpeningTest = { delayReadyMs: 6000 };
  });
  await fresh(page);
  await start(page).click();
  await expect.poll(() => phase(page), { timeout: 7_000 }).toBe("hold"); // the seam is at 4.0 s (spec v3)
  const held = Date.now();
  expect(await page.evaluate(() => window.__focalpassOpening!.audio().humLoop)).toBe(true);
  await expect.poll(() => phase(page), { timeout: 2_500 }).toBe("ride");
  expect(Date.now() - held).toBeLessThan(2_000);
});

test("if the video cannot play, the visitor still lands in the seat view", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new Error("NotAllowedError"));
  });
  await fresh(page);
  await start(page).click();
  await expect.poll(() => phase(page), { timeout: 2_000 }).toBe("done");
});

test("leaving the tab mid-film ends it instead of playing on", async ({ page }) => {
  await fresh(page);
  await start(page).click();
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => phase(page), { timeout: 1_000 }).toBe("done");
  await expect.poll(() => page.evaluate(() => window.__focalpassOpening!.audio().level ?? 0), { timeout: 1_000 }).toBeLessThan(0.02);
});

test("without WebGL: the title over the bloom, then the seat grid", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await fresh(page);
  await start(page).click();
  await expect(page.getByTestId("title-fallback")).toBeVisible({ timeout: 6_000 });
  await expect.poll(() => phase(page), { timeout: 6_000 }).toBe("done");
  await expect(page.getByRole("button", { name: /Row F Seat 9/ }).first()).toBeVisible();
});

test("rotating the phone mid-film swaps the video and keeps playing", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390", "one phone is enough");
  await fresh(page);
  await expect(page.locator("video")).toHaveAttribute("data-aspect", "portrait");
  await start(page).click();
  await page.waitForTimeout(600);
  await page.setViewportSize({ width: 664, height: 390 });
  await expect(page.locator("video")).toHaveAttribute("data-aspect", "16x9");
  await expect
    .poll(() => page.evaluate(() => Math.abs((document.querySelector("video") as HTMLVideoElement).currentTime - window.__focalpassOpening!.t())), { timeout: 1500 })
    .toBeLessThan(0.35);
  expect(await phase(page)).toBe("film");
});

test("controls are thumb-sized and the film covers the screen", async ({ page }) => {
  await fresh(page);
  const vp = page.viewportSize()!;
  for (const name of ["Start the show", "Skip"]) {
    const b = (await page.getByRole("button", { name }).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.width).toBeGreaterThanOrEqual(44);
  }
  // Start and Skip are separate targets: no overlap and a clear gap between them, at every width
  const s = (await start(page).boundingBox())!;
  const k = (await page.getByRole("button", { name: "Skip" }).boundingBox())!;
  const gapX = Math.max(k.x - (s.x + s.width), s.x - (k.x + k.width));
  const gapY = Math.max(k.y - (s.y + s.height), s.y - (k.y + k.height));
  expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(12);
  const poster = (await page.getByTestId("opening").boundingBox())!;
  expect(poster.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(poster.height).toBeGreaterThanOrEqual(vp.height - 1);
  await start(page).click();
  const mute = (await page.getByRole("button", { name: /Mute|Unmute/ }).boundingBox())!;
  expect(mute.height).toBeGreaterThanOrEqual(44);
  const v = (await page.locator("video").boundingBox())!;
  expect(v.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(v.height).toBeGreaterThanOrEqual(vp.height - 1);
});

test("Start never waits more than a moment, even if the video will not load", async ({ page }) => {
  await page.route("**/opening/opening-*", () => {
    // never answer: a stalled network
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // the gate's 2.5 s "never trap the visitor" timer runs from the gate (so audio has a fair chance to load)
  await expect(start(page)).toBeEnabled({ timeout: 5_000 });
  await start(page).click();
  await expect.poll(() => phase(page), { timeout: 5_000 }).toBe("done");
});

test("if the 3D scene fails after loading, the title shows over the bloom, then the grid", async ({ page }) => {
  await page.addInitScript(() => {
    let calls = 0;
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl") && ++calls > 1) return null; // the capability probe passes, the scene fails
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await fresh(page);
  await start(page).click();
  await expect(page.getByTestId("title-fallback")).toBeVisible({ timeout: 6_000 });
  await expect.poll(() => phase(page), { timeout: 6_000 }).toBe("done");
  await expect(page.getByRole("button", { name: /Row F Seat 9/ }).first()).toBeVisible();
});

test("the 3D scene rests while the film covers it, and is running for the hand-over", async ({ page }) => {
  await fresh(page);
  await start(page).click();
  const frameAt = async (t: number) => {
    await page.waitForFunction((t) => (window.__focalpassOpening?.t() ?? 0) >= t, t, { polling: 16 });
    return page.evaluate(() => (window.__focalpass as unknown as { frame(): number }).frame());
  };
  const a = await frameAt(0.6);
  const b = await frameAt(1.6);
  expect(b - a).toBeLessThanOrEqual(2);
  // wakes 0.8 s before the 4.0 s seam (spec v3)
  const c = await frameAt(3.3);
  const d = await frameAt(3.9);
  expect(d - c).toBeGreaterThan(5);
});

test("keyboard: Start moves focus to Skip", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keyboard");
  await fresh(page);
  await start(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Skip" })).toBeFocused();
});

test("bars never hide the controls", async ({ page }) => {
  await fresh(page);
  const onTop = async (name: string) => {
    const b = (await page.getByRole("button", { name }).boundingBox())!;
    return page.evaluate(([x, y, n]) => {
      const el = document.elementFromPoint(x as number, y as number);
      return !!el && (el.closest("button")?.textContent ?? "").trim().toLowerCase() === (n as string).toLowerCase();
    }, [b.x + b.width / 2, b.y + b.height / 2, name]);
  };
  expect(await onTop("Start the show")).toBe(true);
  expect(await onTop("Skip")).toBe(true);
  await start(page).click();
  await page.waitForTimeout(400);
  expect(await onTop("Skip")).toBe(true);
  expect(await onTop("Mute")).toBe(true);
});

test("landscape bars frame the film at 2.39:1, portrait at 1:1", async ({ page }, info) => {
  await fresh(page);
  const m = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="bars-top"]') as HTMLElement;
    return { bar: t.getBoundingClientRect().height, w: window.innerWidth, h: window.innerHeight };
  });
  const landscape = m.w > m.h;
  const want = Math.max(0, (m.h - m.w / (landscape ? 2.39 : 1)) / 2);
  expect(Math.abs(m.bar - want), info.project.name).toBeLessThan(1);
});

test("bars open into the hall", async ({ page }, info) => {
  test.skip(info.project.name === "phone-360", "timing covered on desktop and 390");
  await fresh(page);
  const barH = () => page.evaluate(() => {
    const t = document.querySelector('[data-testid="bars-top"]') as HTMLElement | null;
    return t ? t.getBoundingClientRect().height : -1;
  });
  expect(await barH()).toBeGreaterThan(0);
  await start(page).click();
  await page.waitForFunction(() => (window.__focalpassOpening?.t() ?? 0) >= 3.0, undefined, { polling: 16, timeout: 8_000 });
  expect(await barH()).toBeGreaterThan(0);
  // v3 fixes: closed until the camera reaches the port (3.3 s), open again 0.2 s before the seam
  await page.waitForFunction(() => (window.__focalpassOpening?.t() ?? 0) >= 3.9, undefined, { polling: 16, timeout: 8_000 });
  expect(await barH()).toBeLessThan(0.5);
  await page.waitForFunction(() => (window.__focalpassOpening?.t() ?? 0) >= 4.5, undefined, { polling: 16, timeout: 8_000 });
  expect(await barH()).toBeLessThan(0.5);
});

test("Skip while the video is still starting stays skipped", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "logic, one viewport is enough");
  await page.addInitScript(() => {
    const real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      // a slow start: resolves 800 ms later
      return new Promise<void>((res) => setTimeout(() => {
        real.call(this).catch(() => undefined);
        res();
      }, 800));
    };
  });
  await fresh(page);
  await start(page).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect.poll(() => phase(page), { timeout: 500 }).toBe("done");
  await page.waitForTimeout(1200);
  expect(await phase(page)).toBe("done");
});
