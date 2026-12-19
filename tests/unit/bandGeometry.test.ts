import { describe, expect, test } from "vitest";
import { bandGeometry, flightGeometry, shellGeometry } from "@/scene/hall/bandGeometry";
import { Vector3 } from "three";
import type { Band, Flight } from "@/venue/hall";

const band: Band = { tierId: "stalls", row: "C", centreZ: -14, inner: 21.45, outer: 22.45, halfAngle: 0.3, height: 0.64 };

describe("bandGeometry", () => {
  test("bounding box matches the band's radii, angle and height", () => {
    const g = bandGeometry(band);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    const tol = 0.01;
    expect(Math.abs(b.max.x - band.outer * Math.sin(band.halfAngle))).toBeLessThan(tol);
    expect(Math.abs(b.min.x + band.outer * Math.sin(band.halfAngle))).toBeLessThan(tol);
    expect(Math.abs(b.max.z - (band.centreZ + band.outer))).toBeLessThan(tol);
    expect(Math.abs(b.min.z - (band.centreZ + band.inner * Math.cos(band.halfAngle)))).toBeLessThan(tol);
    expect(Math.abs(b.min.y)).toBeLessThan(tol);
    expect(Math.abs(b.max.y - band.height)).toBeLessThan(tol);
  });
});

describe("shellGeometry", () => {
  test("walls and ceiling face into the room (a camera outside sees in)", () => {
    const hall = { width: 19.2, backZ: 20.5, height: 11 };
    const { walls } = shellGeometry(hall);
    const pos = walls.getAttribute("position");
    const nor = walls.getAttribute("normal");
    const centre = new Vector3(0, hall.height / 2, hall.backZ / 2);
    for (let i = 0; i < pos.count; i++) {
      const p = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = new Vector3(nor.getX(i), nor.getY(i), nor.getZ(i));
      expect(n.dot(centre.clone().sub(p))).toBeGreaterThan(0);
    }
  });
});

describe("flightGeometry", () => {
  const f: Flight = { id: "t", origin: [0, 0, 0], rotationY: 0, x0: 7, x1: 8.8, z0: 5, z1: 6.2, y0: 0, y1: 0.68, risers: 4, landing: 1 };

  test("has a top face at every riser height", () => {
    const g = flightGeometry(f);
    const pos = g.getAttribute("position");
    const carpet = g.groups[0];
    const ys = new Set<string>();
    const idx = g.index!;
    for (let i = carpet.start; i < carpet.start + carpet.count; i++) ys.add(pos.getY(idx.getX(i)).toFixed(3));
    for (let i = 1; i <= f.risers; i++) expect(ys.has((f.y0 + (i * (f.y1 - f.y0)) / f.risers).toFixed(3))).toBe(true);
  });

  test("steps plus landing run from z0 to z1 + landing, within x0..x1", () => {
    const g = flightGeometry(f);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.min.x).toBeCloseTo(f.x0, 2);
    expect(b.max.x).toBeCloseTo(f.x1, 2);
    expect(b.min.z).toBeLessThanOrEqual(f.z0 + 0.001);
    expect(b.max.z).toBeCloseTo(f.z1 + f.landing, 2);
  });

  test("nosing strips are a second group", () => {
    const g = flightGeometry(f);
    expect(g.groups).toHaveLength(2);
    expect(g.groups[1].materialIndex).toBe(1);
    expect(g.groups[1].count).toBeGreaterThan(0);
  });

  test("a rotated flight is placed by its origin and yaw", () => {
    const g = flightGeometry({ ...f, x0: -0.25, x1: 0.25, z0: -0.42, z1: 0, landing: 0, risers: 1, y1: 0.16, origin: [3, 0, 10], rotationY: Math.PI / 2 });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    // yaw 90 deg: local +z -> world +x
    expect(b.max.x).toBeCloseTo(3, 2);
    expect(b.min.x).toBeCloseTo(3 - 0.43, 1);
    expect(b.min.z).toBeCloseTo(9.75, 2);
    expect(b.max.z).toBeCloseTo(10.25, 2);
  });
});
