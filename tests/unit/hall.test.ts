import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { layoutHall, blenderToEngine, mountSurface, hiddenSurfaces, CUTAWAY_ZONE } from "@/venue/hall";
import { kit } from "@/venue/kitManifest";
import { eyePoint } from "@/venue/camera";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const hall = layoutHall(venue, layout);
const count = (m: string) => hall.placements.filter((p) => p.module === m).length;

describe("blenderToEngine", () => {
  test("a yaw-only Blender placement maps to rotationY = yaw + pi and x = -X, y = Z, z = Y", () => {
    const p = blenderToEngine("SM_Speaker", [2, 5, 7], [0, 0, 0.3]);
    expect(p.position[0]).toBeCloseTo(-2, 9);
    expect(p.position[1]).toBeCloseTo(7, 9);
    expect(p.position[2]).toBeCloseTo(5, 9);
    expect(Math.cos(p.rotationY)).toBeCloseTo(Math.cos(0.3 + Math.PI), 9);
    expect(Math.sin(p.rotationY)).toBeCloseTo(Math.sin(0.3 + Math.PI), 9);
    expect(p.rotationX).toBeCloseTo(0, 9);
    expect(p.rotationZ).toBeCloseTo(0, 9);
  });

  test("a ceiling grille tipped 90 deg about Blender X faces down in the engine", () => {
    const p = blenderToEngine("SM_AirGrille", [0, 0, 11], [Math.PI / 2, 0, 0]);
    // three Euler YXZ: front (+Z local) -> R_y(ry) R_x(rx) (0,0,1)
    const fy = -Math.sin(p.rotationX);
    expect(fy).toBeCloseTo(-1, 6);
  });

  test("Blender scale (sx, sy, sz) becomes glTF-local (sx, sz, sy)", () => {
    const p = blenderToEngine("SM_RailPost", [0, 0, 0], [0, 0, 0], [1, 1, 0.9]);
    expect(p.scale).toEqual([1, 0.9, 1]);
  });
});

/** a placement's local axis in engine space (three Euler YXZ) */
function axis(p: { rotationX: number; rotationY: number; rotationZ: number }, local: [number, number, number]) {
  const [x, y, z] = local;
  // R = Ry * Rx * Rz applied to the vector
  const cz = Math.cos(p.rotationZ), sz = Math.sin(p.rotationZ);
  const v1 = [x * cz - y * sz, x * sz + y * cz, z];
  const cx = Math.cos(p.rotationX), sx = Math.sin(p.rotationX);
  const v2 = [v1[0], v1[1] * cx - v1[2] * sx, v1[1] * sx + v1[2] * cx];
  const cy = Math.cos(p.rotationY), sy = Math.sin(p.rotationY);
  return [v2[0] * cy + v2[2] * sy, v2[1], -v2[0] * sy + v2[2] * cy];
}
const deg = (r: number) => (r * 180) / Math.PI;

describe("module orientation follows the row arcs", () => {
  test("no handrail across the recliner front: it blocked row K's view of the screen", () => {
    expect(hall.placements.filter((q) => q.module === "SM_HandRail")).toHaveLength(0);
  });

  test("aisle step lights face straight down their aisle", () => {
    const stalls = venue.tiers[0];
    const cy = stalls.baseZ - stalls.curveRadius;
    const lights = hall.placements.filter((q) => q.module === "SM_StepLight" && q.position[1] < 3.5 && Math.abs(q.position[0]) < 6);
    expect(lights.length).toBeGreaterThan(0);
    for (const p of lights) {
      const front = axis(p, [0, 0, 1]);
      const toCentre = [-p.position[0], 0, cy - p.position[2]];
      const len = Math.hypot(toCentre[0], toCentre[2]);
      const c = (front[0] * toCentre[0] + front[2] * toCentre[2]) / len;
      expect(deg(Math.acos(Math.min(1, c))), JSON.stringify(p.position)).toBeLessThan(2);
    }
  });
});

describe("cutaway", () => {
  const box = venue.hall;
  test("modules are tagged by the surface they hang on", () => {
    const of = (m: string) => hall.placements.filter((p) => p.module === m).map((p) => mountSurface(p, box));
    expect(new Set(of("SM_CeilingCloud"))).toEqual(new Set(["ceiling"]));
    expect(new Set(of("SM_ProjectionPort"))).toEqual(new Set(["back"]));
    expect(new Set(of("SM_Speaker"))).toEqual(new Set(["left", "right"]));
    expect(new Set(of("SM_RowMarker"))).toEqual(new Set(["interior"]));
  });

  test("a camera inside hides nothing; above and behind hides the ceiling and the back wall", () => {
    expect(hiddenSurfaces([0, 2, 10], box)).toEqual([]);
    expect(hiddenSurfaces([0, 30, 40], box).sort()).toEqual(["back", "ceiling"]);
    expect(hiddenSurfaces([-20, 5, 10], box)).toEqual(["left"]);
  });

  test("ceiling modules stay hidden until the camera is below the cloud layer (fly-in dives through it)", () => {
    expect(hiddenSurfaces([0, box.height - 0.5, 10], box)).toEqual(["ceiling"]);
    expect(hiddenSurfaces([0, box.height - CUTAWAY_ZONE - 0.01, 10], box)).toEqual([]);
    expect(CUTAWAY_ZONE).toBe(1);
  });

  test("walls stay cut away until the camera is 1 m inside (section fly-ins enter through them)", () => {
    expect(hiddenSurfaces([-box.width / 2 + 0.5, 5, 10], box)).toEqual(["left"]);
    expect(hiddenSurfaces([box.width / 2 - 0.5, 5, 10], box)).toEqual(["right"]);
    expect(hiddenSurfaces([0, 5, box.backZ - 0.5], box)).toEqual(["back"]);
    expect(hiddenSurfaces([-box.width / 2 + 1.01, 5, box.backZ - 1.01], box)).toEqual([]);
  });

  test("no seat's eye is inside the cutaway zone, so seat views never lose a wall", () => {
    for (const s of layoutVenue(venue).seats) {
      const e = eyePoint(s, s.seatType === "recliner" ? 1 : 0);
      expect(hiddenSurfaces(e, box), s.id).toEqual([]);
    }
  });
});

describe("layoutHall on grand-cinema", () => {
  test("every placement uses a kit hall module", () => {
    const known = new Set(kit.hall.modules);
    for (const p of hall.placements) expect(known.has(p.module), p.module).toBe(true);
  });

  test("every flight has a comfortable riser and tread", () => {
    expect(hall.flights.length).toBeGreaterThan(0);
    for (const f of hall.flights) {
      const rise = (f.y1 - f.y0) / f.risers;
      const tread = (f.z1 - f.z0) / f.risers;
      expect(rise, f.id).toBeGreaterThanOrEqual(0.15 - 1e-9); // floor heights are sums of rises: 0.6 - 0.3 = 0.2999...
      expect(rise, f.id).toBeLessThanOrEqual(0.178 + 1e-9);
      expect(tread, f.id).toBeGreaterThanOrEqual(0.28);
      expect(f.risers, f.id).toBeLessThanOrEqual(16);
    }
  });

  test("recliner platforms reach 1.2 m in front of each seat: extended footrest (0.86 m) + 0.3 m walkway", () => {
    for (const b of hall.bands.filter((x) => x.tierId === "recliners")) {
      const tier = venue.tiers.find((t) => t.id === "recliners")!;
      const r = tier.rows.findIndex((row) => row.label === b.row);
      expect(tier.curveRadius + r * tier.rowSpacingZ - b.inner, b.row).toBeCloseTo(1.2, 6);
    }
  });

  test("a 1.2 m cross-aisle runs behind the last stalls row, floored up to the recliner riser", () => {
    const stalls = venue.tiers[0];
    const rec = venue.tiers.find((t) => t.seatType === "recliner")!;
    const lastApex = stalls.baseZ + (stalls.rows.length - 1) * stalls.rowSpacingZ;
    const kFront = rec.baseZ - 1.2;
    expect(kFront - (lastApex + 0.35)).toBeGreaterThanOrEqual(1.2);
    const j = hall.bands.find((b) => b.tierId === "stalls" && b.row === stalls.rows.at(-1)!.label)!;
    expect(j.centreZ + j.outer).toBeGreaterThanOrEqual(kFront);
  });

  test("recliner rows are 2 m apart so an extended footrest clears the reclined seat in front", () => {
    const rec = venue.tiers.find((t) => t.seatType === "recliner")!;
    expect(rec.rowSpacingZ - 0.86 - 0.8).toBeGreaterThanOrEqual(0.3);
  });

  test("side stairs reach the recliner tier through a landing", () => {
    const rec = venue.tiers.find((t) => t.seatType === "recliner")!;
    for (const side of ["L", "R"]) {
      const a = hall.flights.find((f) => f.id === `side-${side}-1`)!;
      const b = hall.flights.find((f) => f.id === `side-${side}-2`)!;
      expect(a.y0).toBeCloseTo(0, 6);
      expect(a.landing).toBeGreaterThan(1.0);
      expect(b.y0).toBeCloseTo(a.y1, 6);
      expect(b.y1).toBeCloseTo(rec.baseY, 6);
    }
  });

  test("each side flight has rail pieces on both edges", () => {
    const rails = hall.placements.filter((p) => p.module === "SM_StairRail" || p.module === "SM_RailLevel");
    for (const side of ["L", "R"]) {
      const a = hall.flights.find((f) => f.id === `side-${side}-1`)!;
      const b = hall.flights.find((f) => f.id === `side-${side}-2`)!;
      const tread = (a.z1 - a.z0) / a.risers;
      const want = a.risers + b.risers - 1 + Math.round(a.landing / tread) + 4;
      const xs = [a.x0, a.x1];
      const near = rails.filter((p) => p.position[0] >= a.x0 - 0.01 && p.position[0] <= a.x1 + 0.01 && p.position[2] >= a.z0 - 0.5);
      for (const edge of xs) {
        const onEdge = near.filter((p) => Math.abs(p.position[0] - edge) < 0.15);
        expect(onEdge.length, `${side} edge ${edge}`).toBe(want);
      }
    }
  });

  test("one row marker per block start and block end seat", () => {
    const ends = layout.seats.reduce((n, s) => n + (s.blockStart ? 1 : 0) + (s.blockEnd ? 1 : 0), 0);
    expect(count("SM_RowMarker")).toBe(ends);
  });

  test("stalls bands stop short of the side stairs", () => {
    const stairX = Math.min(...hall.flights.filter((f) => f.id.startsWith("side-")).map((f) => Math.min(Math.abs(f.x0), Math.abs(f.x1))));
    for (const b of hall.bands.filter((b) => b.tierId === "stalls")) {
      expect(b.outer * Math.sin(b.halfAngle)).toBeLessThan(stairX);
    }
  });

  test("nothing is placed outside the hall", () => {
    for (const p of hall.placements) {
      expect(Math.abs(p.position[0]), p.module).toBeLessThanOrEqual(venue.hall.width / 2 + 0.2);
      expect(p.position[2], p.module).toBeLessThanOrEqual(venue.hall.backZ + 0.2);
      expect(p.position[1], p.module).toBeLessThanOrEqual(venue.hall.height);
    }
  });

  test("the hall is dressed: exits, doors, speakers, clouds, stage, ports", () => {
    expect(count("SM_ExitSign")).toBe(4);
    expect(count("SM_ExitDoor")).toBe(4);
    expect(count("SM_Speaker")).toBe(10);
    expect(count("SM_CeilingCloud")).toBe(15);
    expect(count("SM_StageSegment")).toBeGreaterThan(0);
    expect(count("SM_ProjectionPort")).toBe(2);
    expect(count("SM_StepLight")).toBeGreaterThan(0);
  });

  test("layoutHall is deterministic", () => {
    expect(layoutHall(venue, layout)).toEqual(hall);
  });
});
