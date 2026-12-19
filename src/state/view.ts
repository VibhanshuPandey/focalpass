import { createStore, type StoreApi } from "zustand/vanilla";
import type { Layout } from "@/venue/layout";
import type { LightingState } from "@/venue/lighting";
import type { PictureFormat } from "@/venue/screen";
import type { FlyPath } from "@/venue/flyPath";

/**
 * What the screen shows: our film picture, the opening's title card, nothing (unlit cloth), or one of the home
 * page's cards (scroll prompt, your turn).
 */
export type ScreenPicture = "film" | "title" | "dark" | "scroll" | "yourturn";
/** A camera move the page drives (the opening's beam ride); startMs is performance.now() time, later = hold at the start. */
export type CameraScript = { path: FlyPath; startMs: number };

export type ViewMode = "overview" | "section" | "seat";

export type ViewState = {
  mode: ViewMode;
  sectionId?: string;
  seatId?: string;
  /** Recline of the selected seat, 0 upright .. 1 fully reclined (recliners only). */
  recline: number;
  lighting: LightingState;
  /** Tone-mapping exposure of the hall (1 = as lit). The home tour lifts it at Row L Seat 6 only (the best seat and Your turn); the screen picture is not tone-mapped, so it stays as it is. */
  exposure: number;
  /** Visitor preferences: kept across seat changes. */
  format: PictureFormat;
  audience: boolean;
  /** "Best views" filter, shared by the seat grid and the mini map. */
  bestOnly: boolean;
  setBestOnly(on: boolean): void;
  picture: ScreenPicture;
  setPicture(p: ScreenPicture): void;
  script: CameraScript | null;
  /** Bumped when the next camera change must be an instant cut, not a fly-in. */
  cut: number;
  playScript(path: FlyPath, startMs: number): void;
  /** Stops the script and lands in that seat's view with an instant cut (the path already ends there). */
  endScript(seatId: string): void;
  selectSection(id: string): void;
  /** The whole hall from the back (the home page lands and returns here); cut = instant, no camera move. */
  showOverview(cut?: boolean): void;
  selectSeat(id: string): void;
  back(): void;
  setRecline(t: number): void;
  setLighting(state: LightingState): void;
  setExposure(exposure: number): void;
  setFormat(format: PictureFormat): void;
  setAudience(on: boolean): void;
};

export type ViewStore = StoreApi<ViewState>;

export function createViewStore(layout: Layout): ViewStore {
  const seatSection = new Map(layout.seats.map((s) => [s.id, s.sectionId]));
  const sections = new Set(layout.sections.map((s) => s.id));
  return createStore<ViewState>()((set, get) => ({
    mode: "overview",
    recline: 0,
    lighting: "preshow",
    exposure: 1,
    format: "scope",
    bestOnly: false,
    setBestOnly(bestOnly) {
      set({ bestOnly });
    },
    picture: "film",
    setPicture(picture) {
      set({ picture });
    },
    script: null,
    cut: 0,
    playScript(path, startMs) {
      set({ script: { path, startMs } });
    },
    endScript(seatId) {
      const sectionId = seatSection.get(seatId);
      if (!sectionId) return set({ script: null });
      set({ script: null, mode: "seat", sectionId, seatId, recline: 0, cut: get().cut + 1 });
    },
    audience: false, // owner 2026-11-28: show empty seats; visitors can switch the audience on
    showOverview(cut = false) {
      set({ mode: "overview", sectionId: undefined, seatId: undefined, recline: 0, cut: cut ? get().cut + 1 : get().cut });
    },
    selectSection(id) {
      if (!sections.has(id)) return;
      set({ mode: "section", sectionId: id, seatId: undefined, recline: 0 });
    },
    selectSeat(id) {
      const sectionId = seatSection.get(id);
      if (!sectionId) return;
      set({ mode: "seat", sectionId, seatId: id, recline: get().seatId === id ? get().recline : 0 });
    },
    back() {
      const { mode } = get();
      if (mode === "seat") set({ mode: "section", seatId: undefined, recline: 0 });
      else if (mode === "section") set({ mode: "overview", sectionId: undefined, recline: 0 });
    },
    setFormat(format) {
      set({ format });
    },
    setAudience(audience) {
      set({ audience });
    },
    setLighting(lighting) {
      set({ lighting });
    },
    setExposure(exposure) {
      set({ exposure });
    },
    setRecline(t) {
      set({ recline: Math.min(1, Math.max(0, t)) });
    },
  }));
}
