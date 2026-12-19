import { describe, expect, test } from "vitest";
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from "three";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { EYE_HEIGHT, SEAT_FOV, overviewPose, screenCenter, seatPose, sectionPose, type CameraPose } from "@/venue/camera";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);

function frustumOf(pose: CameraPose, aspect: number): Frustum {
  const cam = new PerspectiveCamera(pose.fov, aspect, 0.1, 500);
  cam.position.set(...pose.position);
  cam.lookAt(new Vector3(...pose.target));
  cam.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
}

describe("camera poses", () => {
  test("seatPose puts the eye 1.15 m above the seat, looking at the screen centre, 70 deg FOV", () => {
    const seat = layout.seats.find((s) => s.id === "stalls-F-7")!;
    const pose = seatPose(seat, venue);
    expect(EYE_HEIGHT).toBe(1.15);
    expect(SEAT_FOV).toBe(70);
    expect(pose.position).toEqual([seat.position[0], seat.position[1] + 1.15, seat.position[2]]);
    expect(pose.target).toEqual([0, 1.2 + 7 / 2, 0]);
    expect(screenCenter(venue)).toEqual([0, 4.7, 0]);
    expect(pose.fov).toBe(70);
  });

  test("a recliner's eye is 1.12 m up upright, and 0.95 m up and 0.30 m back when reclined", () => {
    const seat = layout.seats.find((s) => s.id === "recliners-K-4")!;
    const up = seatPose(seat, venue);
    expect(up.position[1]).toBeCloseTo(seat.position[1] + 1.12, 6);
    expect(up.position[0]).toBeCloseTo(seat.position[0], 6);
    const lay = seatPose(seat, venue, 1);
    expect(lay.position[1]).toBeCloseTo(seat.position[1] + 0.95, 6);
    // 0.30 m further from the screen, along the seat's facing
    const back = Math.hypot(lay.position[0] - seat.position[0], lay.position[2] - seat.position[2]);
    expect(back).toBeCloseTo(0.3, 6);
    expect(Math.hypot(lay.position[0], lay.position[2])).toBeGreaterThan(Math.hypot(seat.position[0], seat.position[2]));
    expect(lay.target).toEqual(screenCenter(venue));
  });

  for (const aspect of [16 / 9, 390 / 664, 360 / 640]) {
    // inside the hall (owner 2026-12-06) portrait phones cannot show every seat: tests/unit/bounds.test.ts holds that contract
    test.runIf(aspect >= 1)(`overviewPose shows every seat and the screen at aspect ${aspect.toFixed(2)}`, () => {
      const f = frustumOf(overviewPose(venue, layout, aspect), aspect);
      for (const s of layout.seats) expect(f.containsPoint(new Vector3(...s.position))).toBe(true);
      expect(f.containsPoint(new Vector3(-8, 1.2, 0))).toBe(true);
      expect(f.containsPoint(new Vector3(8, 8.2, 0))).toBe(true);
    });

    test(`sectionPose frames every seat of each section at aspect ${aspect.toFixed(2)}`, () => {
      for (const sec of layout.sections) {
        const f = frustumOf(sectionPose(sec, layout, aspect, venue), aspect);
        for (const id of sec.seatIds) {
          const s = layout.seats.find((x) => x.id === id)!;
          expect(f.containsPoint(new Vector3(...s.position))).toBe(true);
        }
      }
    });
  }

  test("sectionPose is closer to its section than the overview is", () => {
    const sec = layout.sections[1];
    const o = overviewPose(venue, layout, 16 / 9);
    const p = sectionPose(sec, layout, 16 / 9, venue);
    const d = (a: number[]) => Math.hypot(a[0] - sec.center[0], a[1] - sec.center[1], a[2] - sec.center[2]);
    expect(d(p.position)).toBeLessThan(d(o.position));
  });
});
