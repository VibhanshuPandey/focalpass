import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Vec3 } from "@/venue/layout";
import { screenCenter, seatPose, type CameraPose } from "@/venue/camera";
import { sampleFlyPath } from "@/venue/flyPath";
import { BEATS, OPENING_SEAT } from "@/opening/timeline";
import { PORT_BEAM_FADE_FROM, PORT_BEAM_HALF_ANGLE, PORT_BEAM_PEAK, PORT_BEAM_SECONDS, PORT_BEAM_SHAFT, RIDE_START_SPEED, beamRide, portBeamAlpha, portBeamOutside, portBeamShape, portBeamSide, portPose } from "@/venue/beamRide";

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const seat = layout.seats.find((s) => s.id === OPENING_SEAT)!;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function expectPose(a: CameraPose, b: CameraPose) {
  expect(dist(a.position, b.position)).toBeLessThan(1e-6);
  expect(dist(a.target, b.target)).toBeLessThan(1e-6);
  expect(Math.abs(a.fov - b.fov)).toBeLessThan(1e-6);
}
/** Highest seat floor within 0.8 m (horizontally) of a point, or 0. */
function floorUnder(p: Vec3): number {
  let y = 0;
  for (const s of layout.seats) if (Math.hypot(s.position[0] - p[0], s.position[2] - p[2]) < 0.8) y = Math.max(y, s.position[1]);
  return y;
}
/** Distance from p to the line through a and b. */
function lineDist(p: Vec3, a: Vec3, b: Vec3): number {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.hypot(d[0], d[1], d[2]);
  const v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const c = [v[1] * d[2] - v[2] * d[1], v[2] * d[0] - v[0] * d[2], v[0] * d[1] - v[1] * d[0]];
  return Math.hypot(c[0], c[1], c[2]) / n;
}

describe("faint beam in the live hall (v3 fixes 3)", () => {
  const shape = portBeamShape(venue);
  const port = portPose(venue);
  const screen = screenCenter(venue);

  test("seam level inside the beam, a shaft once the camera is out under it, gone as the ride lands", () => {
    expect(PORT_BEAM_SECONDS).toBe(BEATS.rideEnd - BEATS.seam);
    expect(portBeamAlpha(0.5, 0.5)).toBe(PORT_BEAM_PEAK); // inside the cone: matched to the film at the seam
    expect(portBeamAlpha(2, 3)).toBe(PORT_BEAM_SHAFT); // well outside: the shaft
    expect(portBeamAlpha(2, 1.5)).toBeGreaterThan(PORT_BEAM_PEAK);
    expect(portBeamAlpha(2, 1.5)).toBeLessThan(PORT_BEAM_SHAFT);
    expect(portBeamSide(0.5)).toBe(0);
    expect(portBeamSide(3)).toBe(1);
    expect(portBeamOutside(shape, port.position)).toBeLessThan(1e-6); // the port pose is on the axis
    expect(portBeamAlpha(PORT_BEAM_SECONDS - 0.01, 3)).toBeLessThan(0.01);
    expect(portBeamAlpha(-5)).toBe(PORT_BEAM_PEAK); // held at the port before the ride starts
    expect(portBeamAlpha(Number.NEGATIVE_INFINITY)).toBe(PORT_BEAM_PEAK);
    expect(portBeamAlpha(0)).toBe(PORT_BEAM_PEAK);
    expect(portBeamAlpha(PORT_BEAM_SECONDS)).toBe(0);
    expect(portBeamAlpha(PORT_BEAM_SECONDS + 3)).toBe(0);
    let prev = Infinity;
    for (let t = PORT_BEAM_FADE_FROM; t <= PORT_BEAM_SECONDS; t += 0.02) {
      const a = portBeamAlpha(t, 3);
      expect(a).toBeLessThanOrEqual(prev + 1e-12);
      prev = a;
    }
    expect(PORT_BEAM_PEAK).toBeGreaterThan(0);
    expect(PORT_BEAM_PEAK).toBeLessThanOrEqual(0.2); // faint
  });

  test("is the projector's beam: apex behind the port on the beam line, widening toward the screen", () => {
    expect(PORT_BEAM_HALF_ANGLE).toBeCloseTo((5 * Math.PI) / 180, 6); // the render's 10 degree spot
    expect(lineDist(shape.apex, port.position, screen)).toBeLessThan(1e-6);
    expect(lineDist(shape.mouth, port.position, screen)).toBeLessThan(1e-6);
    expect(lineDist(shape.end, port.position, screen)).toBeLessThan(1e-6);
    // the apex (the lens) is 1.5 m behind the hall face of the back wall: z beyond backZ
    expect(shape.apex[2]).toBeGreaterThan(venue.hall.backZ + 1.2);
    // the mouth is at the hall face of the wall (it starts where the port is), the end at the screen
    expect(shape.mouth[2]).toBeCloseTo(venue.hall.backZ, 6);
    // ...and stops 0.6 m short of the screen centre (the curved screen's edges would hide a cap that reached it)
    expect(dist(shape.end, screen)).toBeCloseTo(0.6, 6);
    expect(shape.mouthRadius).toBeCloseTo(dist(shape.apex, shape.mouth) * Math.tan(PORT_BEAM_HALF_ANGLE), 6);
    expect(shape.endRadius).toBeGreaterThan(shape.mouthRadius * 5);
  });
});

describe("beam ride", () => {
  const port = portPose(venue);
  const ride = beamRide(venue, seat);

  test("port pose sits at the centre projection port, looking at the screen", () => {
    expect(port.position[0]).toBeCloseTo(0, 6);
    expect(port.position[1]).toBeCloseTo(venue.hall.height - 2.1, 6);
    expect(venue.hall.backZ - port.position[2]).toBeGreaterThanOrEqual(0.3);
    expect(venue.hall.backZ - port.position[2]).toBeLessThan(0.5);
    expect(port.target).toEqual(screenCenter(venue));
    expect(port.fov).toBe(40);
  });

  test("lasts the ride beat and ends exactly on the seat view", () => {
    expect(ride.duration).toBe(BEATS.rideEnd - BEATS.seam);
    expectPose(ride.at(0), port);
    expectPose(ride.at(ride.duration), seatPose(seat, venue));
    expectPose(ride.at(-1), port);
    expectPose(ride.at(99), seatPose(seat, venue));
  });

  test("stays inside the hall and above the seats", () => {
    const { width, height, backZ } = venue.hall;
    for (const s of sampleFlyPath(ride, 30)) {
      const [x, y, z] = s.position;
      expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 - 0.3);
      expect(y).toBeLessThanOrEqual(height - 0.3);
      expect(z).toBeLessThanOrEqual(backZ - 0.3);
      expect(y - floorUnder(s.position)).toBeGreaterThanOrEqual(0.5);
    }
  });

  test("follows the beam for the first second", () => {
    for (const s of sampleFlyPath(ride, 30).filter((s) => s.t <= 1)) {
      expect(lineDist(s.position, port.position, screenCenter(venue))).toBeLessThan(0.5);
    }
  });

  test("ride starts at the film's speed", () => {
    const v = dist(ride.at(0).position, ride.at(0.05).position) / 0.05;
    expect(RIDE_START_SPEED).toBe(1.0);
    expect(Math.abs(v - RIDE_START_SPEED) / RIDE_START_SPEED).toBeLessThan(0.25);
  });

  test("never goes backwards along the curve", () => {
    const toSeat = seatPose(seat, venue).position;
    let prev = Infinity;
    for (let i = 0; i <= 200; i++) {
      const d = dist(ride.at((i / 200) * ride.duration).position, toSeat);
      expect(d).toBeLessThanOrEqual(prev + 0.02);
      prev = d;
    }
  });

  test("no jumps at 30 fps", () => {
    const xs = sampleFlyPath(ride, 30);
    for (let i = 1; i < xs.length; i++) expect(dist(xs[i].position, xs[i - 1].position)).toBeLessThan(0.6);
  });
});
