"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { ViewStore } from "@/state/view";
import { RECLINE_DELAY_MS, TOUR, tourState, type CardRect } from "./tour";

export type TourView = { mode: "free" | "tour"; beat: number | null };

/** The scroll must rest this long before a new beat's flight starts: a flick through the cards flies once, to where it stops. */
export const BEAT_SETTLE_MS = 150;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drives the home page's stage from the caption cards' positions (src/showcase/tour.ts). A beat is applied only
 * when it changes, so scrolling within a card never restarts its flight; the recline waits for the fly-in to land.
 * disarm() keeps it free (Your turn's scroll back up passes the cards) until the visitor is back above them.
 */
export function useTour(
  store: ViewStore,
  cards: RefObject<(HTMLElement | null)[]>,
  enabled: boolean,
  /** the visitor scrolled back above the cards (the tour is over): the page puts the overview back */
  onLeave?: () => void,
): TourView & { disarm(): void } {
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  }, [onLeave]);
  const wasTour = useRef(false);
  const [view, setView] = useState<TourView>({ mode: "free", beat: null });
  const armed = useRef(true);
  const beat = useRef<number | null>(null);
  const timer = useRef(0);
  const settle = useRef(0);
  const applied = useRef<number | null>(null);
  const applying = useRef(false);

  const apply = useCallback(
    (i: number) => {
      const b = TOUR[i];
      const st = store.getState();
      window.clearTimeout(timer.current);
      // The best seat and Your turn share Row L but are not adjacent, so the flight back to L-6 comes from
      // the not-sameSeat path (a new seat flies in upright first).
      // The seat changes before the picture, so anything watching the screen sees the stop's seat already in place.
      const sameSeat = st.mode === "seat" && st.seatId === b.seatId;
      if (!sameSeat) {
        applying.current = true;
        st.selectSeat(b.seatId);
        applying.current = false;
      }
      st.setPicture(b.picture);
      st.setLighting(b.lighting);
      st.setExposure(b.exposure ?? 1);
      if (sameSeat) {
        st.setRecline(b.recline);
        return;
      }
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
      // the stage's own height (the cards start right below it), not the window's: on phones the window grows
      // past 100svh when the address bar collapses, which would put card 1 "on screen" at the very top
      const stageH = cards.current?.[0]?.parentElement?.offsetTop || window.innerHeight;
      const h = Math.min(window.innerHeight, stageH);
      if (!armed.current && tourState(rects, h, true).mode === "free") armed.current = true;
      const s = tourState(rects, h, armed.current);
      if (wasTour.current && s.mode === "free" && armed.current) leave.current?.();
      wasTour.current = s.mode === "tour";
      beat.current = s.beat;
      // every scroll restarts the wait; once the page rests, fly to the beat it rests on (if it is a new one)
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        const b = beat.current;
        if (b !== null && b !== applied.current) {
          applied.current = b;
          apply(b);
        } else if (b === null) applied.current = null;
      }, BEAT_SETTLE_MS);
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
      window.clearTimeout(settle.current);
    };
  }, [enabled, cards, apply]);

  // a seat the visitor picks wins over a stop still waiting for the scroll to rest (Your turn's controls show
  // before its stop is applied): drop the wait and count the stop as done, so it does not fly back over the pick
  useEffect(() => {
    if (!enabled) return;
    return store.subscribe((s, prev) => {
      if (applying.current || !s.seatId || s.seatId === prev.seatId) return;
      window.clearTimeout(settle.current);
      if (beat.current !== null) applied.current = beat.current;
    });
  }, [enabled, store]);

  const disarm = useCallback(() => {
    window.clearTimeout(settle.current);
    window.clearTimeout(timer.current);
    armed.current = false;
    beat.current = null;
    applied.current = null;
    wasTour.current = false;
    setView({ mode: "free", beat: null });
  }, []);

  return { ...view, disarm };
}
