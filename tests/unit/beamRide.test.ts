import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Vec3 } from "@/venue/layout";
import { screenCenter, seatPose, type CameraPose } from "@/venue/camera";
import { sampleFlyPath } from "@/venue/flyPath";
import { BEATS, OPENING_SEAT } from "@/opening/timeline";
import { RIDE_START_SPEED, beamRide, portPose } from "@/venue/beamRide";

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
