import { expect, type Page } from "@playwright/test";

export type Vec = [number, number, number];
export type Hooks = {
  ready: boolean;
  view(): { mode: string; sectionId?: string; seatId?: string };
  selectSeat(id: string): void;
  selectSection(id: string): void;
  showOverview(cut?: boolean): void;
  back(): void;
  camera(): { position: Vec; direction: Vec; fov: number };
  seatPose(id: string): { position: Vec; direction: Vec; fov: number };
  seatMeshes(): number;
  seatScreen(id: string, local?: Vec): { x: number; y: number };
  sectionPose(id: string): { position: Vec; direction: Vec; fov: number };
  kit(): { standard: number; recliner: number; hallModules: number } | null;
  instancesTotal(): number | null;
  heroInstances(): number | null;
  seatStatus(id: string): "available" | "sold" | "selected" | null;
  setRecline(t: number): void;
  backDeg(id: string): number | null;
  hitAt(x: number, y: number): { seatId: string; part: string } | null;
  lookAtSeatFront(id: string): void;
  lookDir(yawDeg: number, pitchDeg: number): void;
  partScreen(id: string, part: string): { x: number; y: number } | null;
  cameraRest(): boolean;
  hallInstances(): Record<string, number> | null;
  renderInfo(): { calls: number; triangles: number };
  /** frames drawn so far (stops while the canvas is paused) */
  frame(): number;
  portBeam(): { meshes: number; opacity: number };
  setPortBeamVisible(v: boolean): void;
  setLighting(state: "preshow" | "trailers" | "film"): void;
  /** the renderer's tone-mapping exposure now (eases to the store's value) */
  exposure(): number;
  /** set the hall exposure (store) */
  setExposure(e: number): void;
  lighting(): { state: string; settled: boolean };
  worldScreen(p: Vec): { x: number; y: number };
  setFormat(f: "scope" | "flat"): void;
  format(): { format: string; settled: boolean } | null;
  curtainTravel(): number;
  setAudience(on: boolean): void;
  audienceInstances(): { placed: number; drawn: number } | null;
  nearestSilhouette(): number | null;
  markers(): { wheelchair: number; companion: number } | null;
  /** last seat fly-in: wall-clock start/end (performance.now ms), elapsed seconds at the last drawn frame */
  fly(): { startMs: number; duration: number; endMs: number | null; frameElapsed: number | null } | null;
  /** position of the last fly-in path at t seconds */
  flyAt(t: number): Vec | null;
};

declare global {
  interface Window {
    __focalpass?: Hooks;
  }
}

export async function openCinema(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/cinema");
  await page.waitForFunction(() => window.__focalpass?.ready === true, null, { timeout: 30_000 });
  return errors;
}

/** Mean luminance and the share of fully clipped pixels (any channel at 255) of a screenshot region. */
export async function regionStats(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<{ mean: number; clipped: number }> {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let clipped = 0;
    for (let i = 0; i < d.length; i += 4) {
      sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      if (d[i] === 255 && d[i + 1] === 255 && d[i + 2] === 255) clipped++;
    }
    const n = d.length / 4;
    return { mean: sum / n / 255, clipped: clipped / n };
  }, png.toString("base64"));
}

/** Mean luminance (0..1, Rec. 709 on sRGB values) of a screenshot region; region in CSS px. */
export async function meanLuminance(page: Page, clip?: { x: number; y: number; width: number; height: number }): Promise<number> {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + b64;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return sum / (d.length / 4) / 255;
  }, png.toString("base64"));
}

export async function cameraGap(page: Page, seatId: string): Promise<{ pos: number; dir: number }> {
  return page.evaluate((id) => {
    const h = window.__focalpass!;
    const c = h.camera();
    const p = h.seatPose(id);
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    return { pos: d(c.position, p.position), dir: d(c.direction, p.direction) };
  }, seatId);
}

/**
 * Waits until the camera has reached camera-controls' end pose and stopped moving (two reads 250 ms
 * apart within 1 mm). The end-pose check stops one long frame from looking like "settled".
 */
export async function cameraSettled(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__focalpass!.cameraRest()), { timeout: 40_000, intervals: [200] }).toBe(true);
  const read = () => page.evaluate(() => window.__focalpass!.camera().position);
  await expect
    .poll(
      async () => {
        const a = await read();
        await page.waitForTimeout(250);
        const b = await read();
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      },
      { timeout: 40_000, intervals: [300] },
    )
    .toBeLessThan(0.001);
}
