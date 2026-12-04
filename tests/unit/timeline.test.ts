import { describe, expect, test } from "vitest";
import { BEATS, HOLD_MAX, OVERLAP, VIDEO_SECONDS, barsAt, filmCheck, holdState, phaseAt } from "@/opening/timeline";

describe("opening timeline", () => {
  test("beats match the spec", () => {
    expect(BEATS).toEqual({ lightsOff: 2.0, strike: 2.5, portIn: 3.6, seam: 4.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 });
    expect(HOLD_MAX).toBe(1.5);
    expect(OVERLAP).toBe(0.3);
    expect(VIDEO_SECONDS).toBeCloseTo(4.3, 9);
  });

  test("phase by story time (hold excluded)", () => {
    expect(phaseAt(-1)).toBe("gate");
    expect(phaseAt(0)).toBe("film");
    expect(phaseAt(1)).toBe("film");
    expect(phaseAt(3.9)).toBe("film");
    expect(phaseAt(4)).toBe("ride");
    expect(phaseAt(5)).toBe("ride");
    expect(phaseAt(9)).toBe("title");
    expect(phaseAt(10)).toBe("done");
  });

  test("hold waits for the live scene at most HOLD_MAX", () => {
    expect(holdState(0.01, false)).toBe("hold");
    expect(holdState(1.49, false)).toBe("hold");
    expect(holdState(1.6, false)).toBe("go");
    expect(holdState(0.2, true)).toBe("go");
  });

  test("film check: keep the picture on the story clock, give up on a long stall", () => {
    expect(filmCheck(1.0, 0.95, false, 0)).toBe("ok");
    expect(filmCheck(1.5, 1.0, false, 0)).toBe("resync");
    expect(filmCheck(1.0, 1.5, false, 0)).toBe("resync");
    expect(filmCheck(1.5, 1.0, true, 0.3)).toBe("ok");
    expect(filmCheck(1.5, 1.0, true, 0.7)).toBe("give-up");
    // the last 0.1 s of the film is left alone (it is fading out under the live scene)
    expect(filmCheck(VIDEO_SECONDS - 0.05, 3.5, false, 0)).toBe("ok");
    expect(filmCheck(3.0, 2.5, false, 0)).toBe("resync");
  });

  test("letterbox bars: closed through the booth, open into the hall", () => {
    expect(barsAt(-1)).toBe(1);
    expect(barsAt(0)).toBe(1);
    expect(barsAt(3.59)).toBe(1);
    expect(barsAt(4.2)).toBe(0);
    expect(barsAt(9)).toBe(0);
    let prev = 1;
    for (let t = 3.6; t <= 4.2; t += 0.01) {
      const b = barsAt(t);
      expect(b).toBeLessThanOrEqual(prev + 1e-12);
      prev = b;
    }
  });
});
