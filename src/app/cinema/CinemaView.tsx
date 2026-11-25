"use client";

import { useState } from "react";
import cinemaData from "@/venue/venues/grand-cinema.json";
import { parseVenue } from "@/venue/schema";
import { layoutVenue } from "@/venue/layout";
import { createViewStore } from "@/state/view";
import { VenueScene } from "@/scene/VenueScene";
import { ViewBar } from "@/components/ViewBar";

const venue = parseVenue(cinemaData);
const layout = layoutVenue(venue);

export function CinemaView() {
  const [store] = useState(() => createViewStore(layout));
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#0b0d12]">
      <VenueScene venue={venue} layout={layout} store={store} className="absolute inset-0" />
      <ViewBar venue={venue} layout={layout} store={store} />
    </div>
  );
}
