/**
 * Inspector flags in plain words for visitors. Only flags backed by the inspector's numbers are listed;
 * internal QA flags (clearance, lighting) are never shown.
 */
const WORDS: Record<string, string> = {
  "too close": "Very close to the screen",
  "too far": "Far from the screen",
  "low sightline": "Head in front may block the bottom of the screen",
  "low sightline reclined": "Reclined, the head in front may block the bottom of the screen",
  steep: "You look up steeply at the screen",
  "off centre": "Off to the side of the screen",
  "tight footrest walkway": "Little room to walk past with the footrest out",
  "footrest clash": "With the footrest out, your feet reach over the reclined seat in front",
};

export function flagWords(flags: string[]): string[] {
  return flags.flatMap((f) => (WORDS[f] ? [WORDS[f]] : []));
}
