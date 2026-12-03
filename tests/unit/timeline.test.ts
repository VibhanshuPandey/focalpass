import { describe, expect, test } from "vitest";
import { BEATS, HOLD_MAX, VIDEO_SECONDS, holdState, phaseAt } from "@/opening/timeline";

describe("opening timeline", () => {
  test("beats match the spec", () => {
    expect(BEATS).toEqual({ reelSeated: 0.35, reelRun: 2.0, strike: 2.3, seam: 3.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 });
    expect(HOLD_MAX).toBe(1.5);
    expect(VIDEO_SECONDS).toBe(BEATS.seam);
  });

  test("phase by story time (hold excluded)", () => {
    expect(phaseAt(-1)).toBe("gate");
    expect(phaseAt(0)).toBe("film");
    expect(phaseAt(1)).toBe("film");
    expect(phaseAt(3)).toBe("ride");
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
});
