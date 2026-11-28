import { createStore, type StoreApi } from "zustand/vanilla";
import type { Layout } from "@/venue/layout";

export type ViewMode = "overview" | "section" | "seat";

export type ViewState = {
  mode: ViewMode;
  sectionId?: string;
  seatId?: string;
  /** Recline of the selected seat, 0 upright .. 1 fully reclined (recliners only). */
  recline: number;
  selectSection(id: string): void;
  selectSeat(id: string): void;
  back(): void;
  setRecline(t: number): void;
};

export type ViewStore = StoreApi<ViewState>;

export function createViewStore(layout: Layout): ViewStore {
  const seatSection = new Map(layout.seats.map((s) => [s.id, s.sectionId]));
  const sections = new Set(layout.sections.map((s) => s.id));
  return createStore<ViewState>()((set, get) => ({
    mode: "overview",
    recline: 0,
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
    setRecline(t) {
      set({ recline: Math.min(1, Math.max(0, t)) });
    },
  }));
}
