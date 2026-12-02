"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import cinemaData from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue, type Seat } from "@/venue/layout";
import { createViewStore } from "@/state/view";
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

export function CinemaView() {
  const [store] = useState(() => createViewStore(layout));
  const [display, setDisplay] = useState<Display>("3d");
  const canWebGL = useSyncExternalStore(noop, hasWebGL, () => true);
  const [sceneFailed, setSceneFailed] = useState(false);
  const webgl = canWebGL && !sceneFailed;
  const showGrid = !webgl || display === "grid";
  const mode = useStore(store, (s) => s.mode);
  const showDock = webgl && display === "3d" && mode === "seat";
  const [scores, setScores] = useState(venueScores);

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
      <section className="relative h-[72svh] w-full overflow-hidden md:h-svh">
        {webgl && (
          <VenueScene
            venue={venue}
            layout={layout}
            store={store}
            occupancy={occupancy}
            className={display === "3d" ? "absolute inset-0" : "hidden"}
            onFail={() => setSceneFailed(true)}
          />
        )}
        {showGrid && (
          <SeatGrid
            venue={venue}
            layout={layout}
            store={store}
            occupancy={occupancy}
            onPick={pickFromGrid}
            scores={scores}
            className="absolute inset-0 overflow-y-auto pt-20"
          />
        )}
        {webgl && display === "3d" && (
          <>
            <MiniMap venue={venue} layout={layout} store={store} occupancy={occupancy} scores={scores} onPick={(seat) => store.getState().selectSeat(seat.id)} />
            <MiniMapPhone venue={venue} layout={layout} store={store} occupancy={occupancy} scores={scores} onPick={(seat) => store.getState().selectSeat(seat.id)} />
          </>
        )}
        <ViewBar venue={venue} layout={layout} store={store} in3d={webgl && display === "3d"} scores={scores} />
        {webgl ? (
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

      <section className="mx-auto flex min-h-[45dvh] max-w-3xl flex-col gap-4 px-5 py-8">
        <h2 className="text-lg font-semibold">{venue.name}</h2>
        <PriceLegend venue={venue} />
        <p className="text-sm leading-6 text-white/70">
          Tap a block of seats to zoom in, then tap a seat to see the screen from it. Switch to Seats for the
          classic seat map.
        </p>
      </section>
    </main>
  );
}
