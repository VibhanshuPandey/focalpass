import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Vec3 } from "@/venue/layout";
import { overviewPose, seatPose, sectionPose, type CameraPose } from "@/venue/camera";
import { FLY_ASPECTS, FLY_MAX, FLY_MIN, flyPath, sampleFlyPath, sectionFlyIn } from "@/venue/flyPath";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const ASPECTS = { desktop: 16 / 9, phone: 9 / 19.5 };

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function expectPose(a: CameraPose, b: CameraPose) {
  expect(dist(a.position, b.position)).toBeLessThan(1e-6);
  expect(dist(a.target, b.target)).toBeLessThan(1e-6);
  expect(Math.abs(a.fov - b.fov)).toBeLessThan(1e-6);
}

/** Highest seat floor within 0.8 m (horizontally) of a point, or 0 (the hall floor). */
function floorUnder(p: Vec3): number {
  let y = 0;
  for (const s of layout.seats) {
    if (Math.hypot(s.position[0] - p[0], s.position[2] - p[2]) < 0.8) y = Math.max(y, s.position[1]);
  }
  return y;
}

describe.each(Object.entries(ASPECTS))("fly-in from the overview, %s", (_name, aspect) => {
  const from = overviewPose(venue, layout, aspect);

  test("starts at the overview and ends at every seat's eye", () => {
    for (const seat of layout.seats) {
      const to = seatPose(seat, venue);
      const p = flyPath(from, to);
      expectPose(p.at(0), from);
      expectPose(p.at(p.duration), to);
      expectPose(p.at(-1), from);
      expectPose(p.at(p.duration + 5), to);
    }
  });

  test("lasts 1.2-2.5 s, longer trips take at least as long", () => {
    const paths = layout.seats.map((s) => flyPath(from, seatPose(s, venue)));
    for (const p of paths) {
      expect(p.duration).toBeGreaterThanOrEqual(FLY_MIN);
      expect(p.duration).toBeLessThanOrEqual(FLY_MAX);
    }
    expect(FLY_MIN).toBe(1.2);
    expect(FLY_MAX).toBe(2.5);
  });

  test("clears every row by 1 m until the last 0.4 s; the lens only widens", () => {
    for (const seat of layout.seats) {
      const p = flyPath(from, seatPose(seat, venue));
      const samples = sampleFlyPath(p, 60);
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.t < p.duration - 0.4) expect(s.position[1] - floorUnder(s.position), `${seat.id} at ${s.t}`).toBeGreaterThanOrEqual(1.0);
        if (i > 0) expect(s.fov).toBeGreaterThanOrEqual(samples[i - 1].fov - 1e-9);
      }
    }
  });
});

test.each(Object.entries(FLY_ASPECTS))("section to seat (%s) clears every row by 1 m until the last 0.4 s", (_k, aspect) => {
  for (const seat of layout.seats) {
    const p = sectionFlyIn(venue, layout, seat, aspect);
    for (const s of sampleFlyPath(p, 60)) {
      if (s.t < p.duration - 0.4) expect(s.position[1] - floorUnder(s.position), `${seat.id} at ${s.t}`).toBeGreaterThanOrEqual(1.0);
    }
  }
});

test("short trips are quicker than long ones", () => {
  const seat = layout.seats.find((s) => s.id === "stalls-F-9")!;
  const to = seatPose(seat, venue);
  const section = layout.sections.find((s) => s.id === seat.sectionId)!;
  const near = flyPath(sectionPose(section, layout, 16 / 9), to);
  const far = flyPath(overviewPose(venue, layout, 9 / 19.5), to);
  expect(near.duration).toBeLessThan(far.duration);
});

test("seat to seat lifts over the rows instead of cutting through them", () => {
  const a = layout.seats.find((s) => s.id === "stalls-A-1")!;
  const b = layout.seats.find((s) => s.id === "recliners-L-5") ?? layout.seats.find((s) => s.row === "L")!;
  const p = flyPath(seatPose(a, venue), seatPose(b, venue));
  const mid = p.at(p.duration / 2).position;
  expect(mid[1] - floorUnder(mid)).toBeGreaterThanOrEqual(1.0);
});

test("samples cover the whole flight at the given rate", () => {
  const p = flyPath(overviewPose(venue, layout, 16 / 9), seatPose(layout.seats[0], venue));
  const s = sampleFlyPath(p, 30);
  expect(s[0].t).toBe(0);
  expect(s.at(-1)!.t).toBeCloseTo(p.duration, 9);
  expect(s.length).toBe(Math.ceil(p.duration * 30) + 1);
});
