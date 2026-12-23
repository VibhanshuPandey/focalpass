"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import cinemaData from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Seat } from "@/venue/layout";
import { createViewStore, type ViewStore } from "@/state/view";
import { demoOccupancy } from "@/state/occupancy";
import { hasWebGL } from "@/lib/webgl";
import { VenueScene } from "@/scene/VenueScene";
import { ViewBar } from "@/components/ViewBar";
import { SeatGrid } from "@/components/SeatGrid";
import { ModeToggle, type Display } from "@/components/ModeToggle";
import { PriceLegend } from "@/components/PriceLegend";
import { SeatDock } from "@/components/SeatDock";
import { MiniMap, MiniMapPhone } from "@/components/MiniMap";
import { useStore } from "zustand";
import { loadScores } from "@/venue/scores";

const venue = parseVenue(cinemaData);
const layout = layoutVenue(venue);
const occupancy = demoOccupancy(layout);
/** Inspector scores, only while they were made from this exact venue (null otherwise). */
const venueScores = loadScores(cinemaData, undefined, { venue, layout });
const noop = () => () => {};

/** The venue the cinema page shows (the home page's opening drives the same one). */
export const cinema = { venue, layout, scores: venueScores } as const;

type CinemaViewProps = {
  /** "split" (default): on phones the 3D stage is 72svh so the page scrolls; "full": the stage fills the screen. */
  stage?: "split" | "full";
  /** Open straight into this seat's view (no fly-in). */
  initialSeat?: string;
  /** Hide the controls over the 3D view (the opening shows them when it ends). */
  uiHidden?: boolean;
  onReady?: () => void;
  /** Drive an existing store (the opening needs to reach the camera and screen). */
  store?: ViewStore;
  /** Stop drawing the 3D view (it is covered, e.g. by the opening film). */
  paused?: boolean;
  /** Called once when the 3D view is unavailable or fails and the seat grid takes over. */
  onFallback?: () => void;
  /** The stage stays pinned (sticky) while `overlay` scrolls over it (the home page's tour cards). */
  stickyStage?: boolean;
  overlay?: ReactNode;
  /** Rendered after the stage instead of the venue notes. */
  after?: ReactNode;
  /** "scroll": one finger scrolls the page in every view (the home page, where the stage is a full screen). */
  touch?: "default" | "scroll";
  /** The stage ignores pointer input (the tour drives the camera). */
  inputOff?: boolean;
  /** The pinned stage scrolled fully out of view, or back (sticky stage only). */
  onStageVisible?: (visible: boolean) => void;
  /** At the top level, Back leaves for this page (the full cinema page passes the home page). */
  homeHref?: string;
};

export function CinemaView({
  stage = "split",
  initialSeat,
  uiHidden = false,
  onReady,
  store: given,
  paused = false,
  onFallback,
  stickyStage = false,
  overlay,
  after,
  touch = "default",
  inputOff = false,
  onStageVisible,
  homeHref,
}: CinemaViewProps = {}) {
  const pinRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = pinRef.current;
    if (!el || !onStageVisible) return;
    // the pinned block (stage + cards) has left the screen: stop drawing the 3D view
    const io = new IntersectionObserver(([e]) => onStageVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [onStageVisible]);
  const [store] = useState(() => {
    const st = given ?? createViewStore(layout);
    if (initialSeat) st.getState().selectSeat(initialSeat);
    return st;
  });
  const [chosen, setDisplay] = useState<Display>("3d");
  // the tour drives the 3D camera: never run it behind the seat grid (the visitor may have picked Seats at the top)
  const display: Display = inputOff ? "3d" : chosen;
  const canWebGL = useSyncExternalStore(noop, hasWebGL, () => true);
  const [sceneFailed, setSceneFailed] = useState(false);
  const webgl = canWebGL && !sceneFailed;
  const showGrid = !webgl || display === "grid";
  // the seat grid starts below the top bar (88-116 px: one to three lines), so scrolled seats never slide under it
  const [barH, setBarH] = useState(80);
  useEffect(() => {
    const bar = stageRef.current?.querySelector<HTMLElement>('[data-testid="view-bar"]');
    if (!bar) return;
    const ro = new ResizeObserver(() => setBarH(Math.ceil(bar.getBoundingClientRect().height)));
    ro.observe(bar);
    return () => ro.disconnect();
  }, [uiHidden, display, webgl]);
  const mode = useStore(store, (s) => s.mode);
  const showDock = webgl && display === "3d" && mode === "seat";
  const [scores, setScores] = useState(venueScores);
  // where one finger scrolls the page (touch "scroll"), touch screens look around with two fingers
  const coarse = useSyncExternalStore(noop, () => window.matchMedia("(pointer: coarse)").matches, () => false);
  const lookHint = touch === "scroll" && coarse ? "two fingers to look around" : "drag to look around";
  useEffect(() => {
    if (!webgl) onFallback?.();
  }, [webgl, onFallback]);

  useEffect(() => {
    // Same gate as the scene's test hooks: Next's dev server does not pass NEXT_PUBLIC_TEST_HOOKS from the
    // shell into client code, so dev mode alone must switch the hook on (production stays flag-only).
    if (process.env.NEXT_PUBLIC_TEST_HOOKS !== "1" && process.env.NODE_ENV !== "development") return;
    const w = window as unknown as { __focalpassScores?: { set(on: boolean): void } };
    w.__focalpassScores = { set: (on) => setScores(on ? venueScores : null) };
    return () => {
      delete w.__focalpassScores;
    };
  }, []);

  const pickFromGrid = (seat: Seat) => {
    store.getState().selectSeat(seat.id);
    if (webgl) setDisplay("3d");
  };

  return (
    <main className="min-h-dvh bg-[#0b0d12] text-white">
      {/* Phones: 72svh stage (svh, not dvh: the URL bar must not resize the 3D view) so the page always has room to scroll; desktop: full screen. */}
      <div ref={pinRef} className={stickyStage ? "relative" : "contents"}>
      <section ref={stageRef} className={`${stickyStage ? "sticky top-0" : "relative"} w-full overflow-hidden ${stage === "full" ? "h-svh" : "h-[72svh] md:h-svh"}`}>
        {webgl && (
          <VenueScene
            venue={venue}
            layout={layout}
            store={store}
            occupancy={occupancy}
            // never hidden: on a phone GPU (Adreno 619) hiding a live WebGL canvas and showing it again loses the
            // context a moment later, which drops the page to the no-3D fallback. Seats covers it instead.
            className={`absolute inset-0 ${inputOff ? "pointer-events-none" : ""}`}
            onFail={() => setSceneFailed(true)}
            onReady={onReady}
            paused={paused}
            touch={touch}
          />
        )}
        {webgl && display === "grid" && <div aria-hidden data-testid="grid-cover" className="absolute inset-0 bg-[#0b0d12]" />}
        {showGrid && (
          <SeatGrid
            venue={venue}
            layout={layout}
            store={store}
            occupancy={occupancy}
            onPick={pickFromGrid}
            scores={scores}
            className="absolute inset-x-0 bottom-20 overflow-y-auto"
            style={{ top: barH }}
          />
        )}
        {!uiHidden && webgl && display === "3d" && (
          <>
            <MiniMap venue={venue} layout={layout} store={store} occupancy={occupancy} scores={scores} onPick={(seat) => store.getState().selectSeat(seat.id)} />
            <MiniMapPhone venue={venue} layout={layout} store={store} occupancy={occupancy} scores={scores} onPick={(seat) => store.getState().selectSeat(seat.id)} />
          </>
        )}
        {!uiHidden && <ViewBar venue={venue} layout={layout} store={store} in3d={webgl && display === "3d"} scores={scores} lookHint={lookHint} homeHref={homeHref} pick={coarse ? "Tap" : "Click"} occupancy={occupancy} />}
        {uiHidden ? null : webgl ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex flex-col items-center gap-2">
            {showDock && <SeatDock layout={layout} store={store} />}
            <ModeToggle value={display} onChange={setDisplay} />
          </div>
        ) : (
          <p className="absolute inset-x-0 bottom-0 z-10 bg-black/70 px-4 py-3 text-center text-sm text-white/80">
            3D view is not available on this device
          </p>
        )}
      </section>
      {overlay}
      </div>

      {after ?? (
      <section className="mx-auto flex min-h-[45dvh] max-w-3xl flex-col gap-4 px-5 py-8">
        <h2 className="text-lg font-semibold">{venue.name}</h2>
        <PriceLegend venue={venue} />
        <p className="text-sm leading-6 text-white/70">
          {coarse ? "Tap" : "Click"} a block of seats to zoom in, then {coarse ? "tap" : "click"} a seat to see the screen from it. Switch
          to Seats for the classic seat map.
        </p>
      </section>
      )}
    </main>
  );
}
