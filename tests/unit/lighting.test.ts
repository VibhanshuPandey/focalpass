import { describe, expect, test } from "vitest";
import { blendLighting, lightingValues, LIGHTING_STATES } from "@/venue/lighting";

const [pre, tr, film] = LIGHTING_STATES.map(lightingValues);

describe("lighting states", () => {
  test("states run pre-show, trailers, film", () => {
    expect(LIGHTING_STATES).toEqual(["preshow", "trailers", "film"]);
  });

  test("house lights and coves strictly dim from pre-show to trailers to film", () => {
    expect(pre.house).toBeGreaterThan(tr.house);
    expect(tr.house).toBeGreaterThan(film.house);
    expect(pre.coveEmissive).toBeGreaterThan(tr.coveEmissive);
    expect(tr.coveEmissive).toBeGreaterThan(film.coveEmissive);
    expect(pre.cloudEmissive).toBeGreaterThan(tr.cloudEmissive);
    expect(tr.cloudEmissive).toBeGreaterThan(film.cloudEmissive);
    expect(pre.ambient).toBeGreaterThan(film.ambient);
  });

  test("the screen is brighter for trailers and the film than for pre-show", () => {
    expect(tr.screen).toBeGreaterThan(pre.screen);
    expect(film.screen).toBeGreaterThan(pre.screen);
    expect(tr.spill).toBeGreaterThan(pre.spill);
  });

  test("film is never pitch black (rows must stay readable)", () => {
    expect(film.ambient).toBeGreaterThan(0);
  });

  test("blendLighting interpolates between two states", () => {
    expect(blendLighting(pre, film, 0)).toEqual(pre);
    expect(blendLighting(pre, film, 1)).toEqual(film);
    expect(blendLighting(pre, film, 0.5).house).toBeCloseTo((pre.house + film.house) / 2, 9);
  });
});
