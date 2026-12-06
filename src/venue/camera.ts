import type { Venue } from "./schema";
import type { Layout, Seat, Section, Vec3 } from "./layout";
import { eyeOffset } from "./seatTypes";
import { bestView, clampInside, hallInterior, range } from "./bounds";

export type CameraPose = { position: Vec3; target: Vec3; fov: number };

/** Standard seat eye height, from the kit manifest. */
export const EYE_HEIGHT = eyeOffset("standard", 0).up;
export const SEAT_FOV = 70;
export const OVERVIEW_FOV = 50;

export function screenCenter(venue: Venue): Vec3 {
  return [0, venue.screen.elevation + venue.screen.height / 2, 0];
}

/** Eye point of a seat at recline t: up from the floor point, and "back" away from the screen along the seat's facing. */
export function eyePoint(seat: Seat, recline = 0): Vec3 {
  const e = eyeOffset(seat.seatType, recline);
  const [x, y, z] = seat.position;
  return [x - e.back * Math.sin(seat.rotationY), y + e.up, z - e.back * Math.cos(seat.rotationY)];
}

/** Seat view: eye point (recline-aware), looking at the screen centre. */
export function seatPose(seat: Seat, venue: Venue, recline = 0): CameraPose {
  return { position: eyePoint(seat, recline), target: screenCenter(venue), fov: SEAT_FOV };
}

type Sphere = { center: Vec3; radius: number };

function boundingSphere(points: Vec3[]): Sphere {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  }
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let radius = 0;
  for (const p of points) radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]));
  return { center, radius: Math.max(radius, 1) };
}

/** The free views' widest lens (wider reads as a fish-eye). */
export const INSIDE_MAX_FOV = 75;
const LENSES = [55, 60, 65, 70, 75];

/**
 * Whole room from high at the back wall, inside the hall (owner 2026-12-06: the camera never goes beyond the
 * walls): the whole screen, and every seat on landscape screens (portrait phones lose the rows right under the
 * camera: there is no room to back off).
 */
export function overviewPose(venue: Venue, layout: Layout, aspect: number): CameraPose {
  const a = viewAspect(aspect);
  return memo(layout, `overview|${a}`, () => computeOverview(venue, layout, a));
}

/**
 * Screens wider than 16:10 use the 16:10 view: a wider frame only adds picture at the sides, so it still shows
 * everything the 16:10 one does, and every laptop and desktop gets the same view (and the same exported fly-in).
 */
const WIDEST_SEARCHED = 1.6;
function viewAspect(aspect: number): number {
  return Math.min(aspect, WIDEST_SEARCHED);
}

/** The views are a search (bounds.ts bestView): cached per layout, view and aspect. */
const cache = new WeakMap<Layout, Map<string, CameraPose>>();
function memo(layout: Layout, key: string, make: () => CameraPose): CameraPose {
  let m = cache.get(layout);
  if (!m) cache.set(layout, (m = new Map()));
  let p = m.get(key);
  if (!p) m.set(key, (p = make()));
  return { position: [...p.position], target: [...p.target], fov: p.fov };
}

function computeOverview(venue: Venue, layout: Layout, aspect: number): CameraPose {
  const box = hallInterior(venue);
  const { width, height, elevation } = venue.screen;
  const must: Vec3[] = [[-width / 2, elevation, 0], [width / 2, elevation, 0], [-width / 2, elevation + height, 0], [width / 2, elevation + height, 0]];
  return bestView(
    {
      show: layout.seats.map((s) => s.position),
      must,
      // top down: of equal views the first (highest) wins, looking down over the seat backs
      positions: range(box.max[1] - 2.4, box.max[1], 0.4).reverse().map((y) => [0, y, box.max[2] - 0.1] as Vec3),
      targets: range(0, 5, 0.5).flatMap((ty) => range(0, 12, 1).map((tz) => [0, ty, tz] as Vec3)),
      fovs: LENSES,
    },
    aspect,
  );
}

/** Lowest the camera may be over a section: 7 m up, clear of every seat (the top recliners are at 4.45 m). */
const SECTION_MIN_Y = 7;

/** One section from above and behind it, inside the hall, every one of its seats in frame (to tap single seats). */
export function sectionPose(section: Section, layout: Layout, aspect: number, venue: Venue): CameraPose {
  const a = viewAspect(aspect);
  return memo(layout, `section|${section.id}|${a}`, () => computeSection(section, layout, a, venue));
}

function computeSection(section: Section, layout: Layout, aspect: number, venue: Venue): CameraPose {
  const box = hallInterior(venue);
  const ids = new Set(section.seatIds);
  const pts = layout.seats.filter((s) => ids.has(s.id)).map((s) => s.position);
  const c = boundingSphere(pts).center;
  const xs = [c[0], c[0] / 2, 0];
  return bestView(
    {
      show: pts,
      // top down: of equal views the highest wins, so seat backs hide as little of the row in front as possible
      positions: range(SECTION_MIN_Y, box.max[1], 0.4).reverse().flatMap((y) =>
        // furthest behind first: of equal views the one looking forward over the section toward the screen wins
        range(2, 10, 0.5).reverse().flatMap((dz) => xs.map((x) => clampInside([x, y, c[2] + dz], box))),
      ),
      targets: [c],
      fovs: LENSES,
    },
    aspect,
  );
}
