import { expect, test } from "vitest";
import { flagWords } from "@/components/scoreWords";

test("visitor words for inspector flags; internal QA flags never show", () => {
  expect(flagWords(["too close"])).toEqual(["Very close to the screen"]);
  expect(flagWords(["footrest clash"])).toEqual(["With the footrest out, your feet reach over the reclined seat in front"]);
  expect(flagWords(["camera clearance", "fly-in clearance", "screen too dark (film)"])).toEqual([]);
});
