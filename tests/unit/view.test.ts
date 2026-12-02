import { beforeEach, describe, expect, test } from "vitest";
import cinema from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { createViewStore, type ViewStore } from "@/state/view";

const layout = layoutVenue(parseVenue(cinema));
let store: ViewStore;
beforeEach(() => {
  store = createViewStore(layout);
});
const s = () => store.getState();

describe("view store", () => {
  test("starts in overview", () => {
    expect(s().mode).toBe("overview");
    expect(s().sectionId).toBeUndefined();
    expect(s().seatId).toBeUndefined();
  });

  test("selectSection moves to section mode", () => {
    s().selectSection("stalls-1");
    expect(s().mode).toBe("section");
    expect(s().sectionId).toBe("stalls-1");
  });

  test("selectSeat from a section moves to seat mode", () => {
    s().selectSection("stalls-1");
    s().selectSeat("stalls-F-7");
    expect(s().mode).toBe("seat");
    expect(s().seatId).toBe("stalls-F-7");
  });

  test("selectSeat from overview also sets the seat's section", () => {
    s().selectSeat("stalls-A-1");
    expect(s().mode).toBe("seat");
    expect(s().sectionId).toBe("stalls-0");
  });

  test("selectSeat while in seat mode switches seats", () => {
    s().selectSeat("stalls-A-1");
    s().selectSeat("recliners-K-3");
    expect(s().seatId).toBe("recliners-K-3");
    expect(s().sectionId).toBe("recliners-0");
  });

  test("back goes seat -> section -> overview and stays there", () => {
    s().selectSeat("stalls-F-7");
    s().back();
    expect(s().mode).toBe("section");
    expect(s().seatId).toBeUndefined();
    expect(s().sectionId).toBe("stalls-1");
    s().back();
    expect(s().mode).toBe("overview");
    expect(s().sectionId).toBeUndefined();
    s().back();
    expect(s().mode).toBe("overview");
  });

  test("recline starts upright and is clamped to 0..1", () => {
    expect(s().recline).toBe(0);
    s().selectSeat("recliners-K-4");
    s().setRecline(1);
    expect(s().recline).toBe(1);
    s().setRecline(3);
    expect(s().recline).toBe(1);
    s().setRecline(-1);
    expect(s().recline).toBe(0);
  });

  test("changing or leaving the seat puts the recline back upright", () => {
    s().selectSeat("recliners-K-4");
    s().setRecline(1);
    s().selectSeat("recliners-K-5");
    expect(s().recline).toBe(0);
    s().setRecline(1);
    s().back();
    expect(s().recline).toBe(0);
  });

  test("picture format defaults to Scope and seats start empty (no audience)", () => {
    expect(s().format).toBe("scope");
    expect(s().audience).toBe(false);
    s().setFormat("flat");
    s().setAudience(true);
    expect(s().format).toBe("flat");
    expect(s().audience).toBe(true);
  });

  test("format and audience are visitor preferences: they survive seat changes and Back", () => {
    s().setFormat("flat");
    s().setAudience(true);
    s().selectSeat("stalls-F-7");
    s().selectSeat("recliners-K-4");
    s().back();
    s().back();
    expect(s().format).toBe("flat");
    expect(s().audience).toBe(true);
  });

  test("unknown ids are ignored", () => {
    s().selectSeat("nope-Z-99");
    s().selectSection("nope");
    expect(s().mode).toBe("overview");
  });

  test("Best views is shared view state and survives seat changes", () => {
    expect(store.getState().bestOnly).toBe(false);
    store.getState().setBestOnly(true);
    expect(store.getState().bestOnly).toBe(true);
    store.getState().selectSeat("stalls-F-9");
    store.getState().back();
    expect(store.getState().bestOnly).toBe(true);
  });
});
