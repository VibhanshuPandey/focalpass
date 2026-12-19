import { describe, expect, test } from "vitest";
import manifestJson from "../../public/models/kit/manifest.json";
import { eyeOffset, SEAT_WIDTH } from "@/venue/seatTypes";
import { parseKitManifest } from "@/venue/kitManifest";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("eyeOffset", () => {
  test("standard seat eye is 1.15 m up, no recline", () => {
    const e = eyeOffset("standard", 0);
    expect(e.up).toBeCloseTo(1.15, 3);
    expect(e.back).toBeCloseTo(0, 3);
    expect(e.pitchDeg).toBeCloseTo(0, 3);
  });

  test("standard seat ignores recline", () => {
    expect(eyeOffset("standard", 1)).toEqual(eyeOffset("standard", 0));
  });

  test("recliner upright eye is 1.12 m up", () => {
    const e = eyeOffset("recliner", 0);
    expect(e.up).toBeCloseTo(1.12, 3);
    expect(e.back).toBeCloseTo(0, 3);
    expect(e.pitchDeg).toBeCloseTo(0, 3);
  });

  test("recliner fully reclined: 0.95 m up, 0.30 m back, head pitched 17 deg", () => {
    const e = eyeOffset("recliner", 1);
    expect(Math.abs(e.up - 0.95)).toBeLessThan(0.005);
    expect(Math.abs(e.back - 0.3)).toBeLessThan(0.005);
    expect(Math.abs(e.pitchDeg - 17)).toBeLessThan(0.005);
  });

  test("recline is clamped and linear", () => {
    const half = eyeOffset("recliner", 0.5);
    expect(half.up).toBeCloseTo((1.12 + 0.95) / 2, 3);
    expect(eyeOffset("recliner", 2)).toEqual(eyeOffset("recliner", 1));
    expect(eyeOffset("recliner", -1)).toEqual(eyeOffset("recliner", 0));
  });

  test("seat widths come from the manifest", () => {
    expect(SEAT_WIDTH.standard).toBeCloseTo(0.55, 3);
    expect(SEAT_WIDTH.recliner).toBeCloseTo(0.8, 3);
  });
});

describe("parseKitManifest", () => {
  test("parses the built manifest", () => {
    const k = parseKitManifest(manifestJson);
    expect(k.hall.modules).toHaveLength(18);
    expect(k.recliner.lodMeshes["1"]).toContain("SM_Recliner_Back_LOD1");
  });

  test("rejects a manifest without recliner hinges", () => {
    const bad = clone(manifestJson) as unknown as { recliner: Record<string, unknown> };
    delete bad.recliner.hinges;
    expect(() => parseKitManifest(bad)).toThrow(/recliner\.hinges/);
  });
});
