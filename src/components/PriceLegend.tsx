import type { Venue } from "@/venue/schema";
import { ACCESS_BLUE } from "@/scene/AccessMarkers";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function PriceLegend({ venue }: { venue: Venue }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/80">
      {Object.entries(venue.categories).map(([key, c]) => (
        <li key={key} className="flex items-center gap-2">
          <span className="size-3 rounded-sm" style={{ backgroundColor: c.color }} />
          {titleCase(key)} <span className="text-white/50">₹{c.price}</span>
        </li>
      ))}
      {venue.accessibility.wheelchair.length > 0 && (
        <li className="flex items-center gap-2">
          <span aria-hidden className="flex size-4 items-center justify-center rounded-sm text-[10px] text-white" style={{ backgroundColor: ACCESS_BLUE }}>
            ♿
          </span>
          Wheelchair space
        </li>
      )}
      {venue.accessibility.companion.length > 0 && (
        <li className="flex items-center gap-2">
          <span aria-hidden className="size-3 rounded-sm ring-2" style={{ ["--tw-ring-color" as string]: ACCESS_BLUE }} />
          Companion seat
        </li>
      )}
    </ul>
  );
}
