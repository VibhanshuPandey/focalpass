import { describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Seat, type Vec3 } from "@/venue/layout";
import { assignLods, venueTriangles } from "@/venue/lod";
import { kit } from "@/venue/kitManifest";
import { eyePoint } from "@/venue/camera";

const { seats } = layoutVenue(parseVenue(cinema));
const policy = kit.standard.lodPolicy;
const byId = new Map(seats.map((s) => [s.id, s]));
const eyeOf = (s: Seat): Vec3 => eyePoint(s);

describe("assignLods", () => {
  test("every seat gets exactly one level in 0..2", () => {
    const lods = assignLods(seats, [0, 5, 25], policy);
    expect(lods).toHaveLength(seats.length);
    for (const l of lods) expect([0, 1, 2]).toContain(l);
  });

  test("no heroes without a selection", () => {
    const lods = assignLods(seats, [0, 5, 25], policy);
    expect([...lods].filter((l) => l === 0)).toHaveLength(0);
  });

  test("the selected seat and its 3 nearest neighbours are heroes", () => {
    const k4 = byId.get("recliners-K-4")!;
    const lods = assignLods(seats, eyeOf(k4), policy, k4.id);
    const heroes = seats.filter((_, i) => lods[i] === 0).map((s) => s.id);
    expect(heroes).toHaveLength(policy.heroInstances);
    expect(heroes).toContain("recliners-K-4");
    expect(heroes).toEqual(expect.arrayContaining(["recliners-K-3", "recliners-K-5"]));
  });

  test("LOD1 inside lod1Within of the eye, LOD2 beyond", () => {
    const eye: Vec3 = [0, 3, 12];
    const lods = assignLods(seats, eye, policy);
    seats.forEach((s, i) => {
      const d = Math.hypot(s.position[0] - eye[0], s.position[2] - eye[2]);
      expect(lods[i]).toBe(d < policy.lod1Within ? 1 : 2);
    });
  });

  test("the worst seat view stays inside the venue cap with a 25k hall allowance", () => {
    let worst = { tris: 0, id: "" };
    for (const v of seats) {
      const tris = venueTriangles(seats, assignLods(seats, eyeOf(v), policy, v.id));
      if (tris > worst.tris) worst = { tris, id: v.id };
    }
    console.log(`worst seat view: ${worst.tris} seat tris at ${worst.id}`);
    expect(worst.tris).toBeLessThanOrEqual(policy.venueTriCap - 25000);
  });
});
