"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { ViewStore } from "@/state/view";
import { RECLINE_DELAY_MS, TOUR, tourState, type CardRect } from "./tour";

export type TourView = { mode: "free" | "tour"; beat: number | null };

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drives the home page's stage from the caption cards' positions (src/showcase/tour.ts). A beat is applied only
 * when it changes, so scrolling within a card never restarts its flight; the recline waits for the fly-in to land.
 * disarm() keeps it free (Your turn's scroll back up passes the cards) until the visitor is back above them.
 */
export function useTour(store: ViewStore, cards: RefObject<(HTMLElement | null)[]>, enabled: boolean): TourView & { disarm(): void } {
  const [view, setView] = useState<TourView>({ mode: "free", beat: null });
  const armed = useRef(true);
  const beat = useRef<number | null>(null);
  const timer = useRef(0);

  const apply = useCallback(
    (i: number) => {
      const b = TOUR[i];
      const st = store.getState();
      window.clearTimeout(timer.current);
      st.setPicture("film");
      st.setLighting(b.lighting);
      st.selectSeat(b.seatId);
      st.setRecline(0);
      if (b.recline)
        timer.current = window.setTimeout(
          () => {
            if (store.getState().seatId === b.seatId) store.getState().setRecline(b.recline);
          },
          reducedMotion() ? 0 : RECLINE_DELAY_MS,
        );
    },
    [store],
  );

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      const rects: CardRect[] = (cards.current ?? []).map((el) => {
        const r = el?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom } : { top: Infinity, bottom: Infinity };
      });
      const h = window.innerHeight;
      if (!armed.current && tourState(rects, h, true).mode === "free") armed.current = true;
      const s = tourState(rects, h, armed.current);
      if (s.beat !== null && s.beat !== beat.current) apply(s.beat);
      beat.current = s.beat;
      setView((v) => (v.mode === s.mode && v.beat === s.beat ? v : s));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      window.clearTimeout(timer.current);
    };
  }, [enabled, cards, apply]);

  const disarm = useCallback(() => {
    armed.current = false;
    beat.current = null;
    setView({ mode: "free", beat: null });
  }, []);

  return { ...view, disarm };
}
