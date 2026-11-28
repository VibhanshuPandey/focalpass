import { describe, expect, test } from "vitest";
import { silhouetteGeometry } from "@/scene/audience/silhouette";

describe("silhouetteGeometry", () => {
  const g = silhouetteGeometry();
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const tris = (g.index ? g.index.count : g.getAttribute("position").count) / 3;

  test("is cheap: at most 80 triangles", () => {
    expect(tris).toBeLessThanOrEqual(80);
  });

  test("head top is 0.12 m above the eye (the spec's sightline head)", () => {
    expect(Math.abs(b.max.y - 0.12)).toBeLessThan(0.005);
  });

  test("sits in the seat: nothing below -0.45 m, shoulders 0.40-0.50 m wide", () => {
    expect(b.min.y).toBeGreaterThanOrEqual(-0.45 - 1e-6);
    expect(b.max.x - b.min.x).toBeGreaterThanOrEqual(0.4);
    expect(b.max.x - b.min.x).toBeLessThanOrEqual(0.5);
  });
});
