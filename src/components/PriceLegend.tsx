import type { Venue } from "@/venue/schema";
import { ACCESS_BLUE } from "@/scene/AccessMarkers";
import { SELECTED, SOLD, SOLD_STRIKE } from "./seatColours";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Price colours plus what sold and your seat look like, so no colour on the map goes unexplained. */
export function PriceLegend({ venue, compact = false }: { venue: Venue; compact?: boolean }) {
  const sw = compact ? "size-2.5" : "size-3";
  return (
    <ul data-testid="seat-key" className={`flex flex-wrap ${compact ? "gap-x-3 gap-y-1 text-xs text-white/75" : "gap-x-5 gap-y-2 text-sm text-white/80"}`}>
      {Object.entries(venue.categories).map(([key, c]) => (
        <li key={key} className="flex items-center gap-1.5">
          <span className={`${sw} rounded-sm`} style={{ backgroundColor: c.color }} />
          {titleCase(key)} <span className="text-white/50">₹{c.price}</span>
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className={`${sw} rounded-sm ring-1 ring-white/25`} style={{ backgroundColor: SOLD, backgroundImage: SOLD_STRIKE }} />
        Sold
      </li>
      <li className="flex items-center gap-1.5">
        <span className={`${sw} rounded-sm`} style={{ backgroundColor: SELECTED }} />
        Your seat
      </li>
      {venue.accessibility.wheelchair.length > 0 && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="flex size-4 items-center justify-center rounded-sm text-[10px] text-white" style={{ backgroundColor: ACCESS_BLUE }}>
            ♿
          </span>
          Wheelchair space
        </li>
      )}
      {venue.accessibility.companion.length > 0 && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className={`${sw} rounded-sm ring-2`} style={{ ["--tw-ring-color" as string]: ACCESS_BLUE }} />
          Companion seat
        </li>
      )}
    </ul>
  );
}
