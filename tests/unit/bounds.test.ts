import { describe, expect, test } from "vitest";
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from "three";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { overviewPose, sectionPose, type CameraPose } from "@/venue/camera";
import { clampInside, hallInterior } from "@/venue/bounds";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const box = hallInterior(venue);
const SCREEN_CORNERS: [number, number, number][] = [[-8, 1.2, 0], [8, 1.2, 0], [-8, 8.2, 0], [8, 8.2, 0]];

function frustumOf(pose: CameraPose, aspect: number): Frustum {
  const cam = new PerspectiveCamera(pose.fov, aspect, 0.05, 500);
  cam.position.set(...pose.position);
  cam.lookAt(new Vector3(...pose.target));
  cam.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
}
const isInside = (p: number[]) => p.every((v, i) => v >= box.min[i] - 1e-9 && v <= box.max[i] + 1e-9);

describe("the camera stays inside the theatre (owner 2026-12-06)", () => {
  test("hall interior is the hall inset from walls, ceiling, floor and screen wall", () => {
    expect(box.min).toEqual([-9.2, 0.3, 1.0]);
    expect(box.max[0]).toBeCloseTo(9.2, 9);
    expect(box.max[1]).toBeCloseTo(10.6, 9);
    expect(box.max[2]).toBeCloseTo(21.1, 9);
  });

  test("clampInside pulls a point back into the box and leaves inside points alone", () => {
    expect(clampInside([30, -5, 40], box)).toEqual([box.max[0], box.min[1], box.max[2]]);
    expect(clampInside([1, 2, 3], box)).toEqual([1, 2, 3]);
  });

  for (const aspect of [16 / 9, 1.6, 390 / 664, 360 / 640]) {
    test(`overview at aspect ${aspect.toFixed(2)} is inside, shows the whole screen, lens at most 75 deg`, () => {
      const p = overviewPose(venue, layout, aspect);
      expect(isInside(p.position)).toBe(true);
      expect(p.fov).toBeLessThanOrEqual(75);
      const f = frustumOf(p, aspect);
      for (const c of SCREEN_CORNERS) expect(f.containsPoint(new Vector3(...c))).toBe(true);
      const shown = layout.seats.filter((s) => f.containsPoint(new Vector3(...s.position))).length / layout.seats.length;
      // landscape: every seat; portrait phones: the rows right under the camera fall out of frame (inside the hall there is no room to back off)
      expect(shown).toBeGreaterThanOrEqual(aspect >= 1 ? 1 : 0.75);
    });

    test(`every section view at aspect ${aspect.toFixed(2)} is inside, high above the seats, and frames all its seats`, () => {
      for (const sec of layout.sections) {
        const p = sectionPose(sec, layout, aspect, venue);
        expect(isInside(p.position)).toBe(true);
        expect(p.position[1]).toBeGreaterThanOrEqual(7);
        expect(p.fov).toBeLessThanOrEqual(75);
        const f = frustumOf(p, aspect);
        for (const id of sec.seatIds) {
          const s = layout.seats.find((x) => x.id === id)!;
          expect(f.containsPoint(new Vector3(...s.position))).toBe(true);
        }
      }
    });
  }
});
