import grandCinema from "./scores/grand-cinema.json";
import { eyePoint } from "./camera";
import type { Layout } from "./layout";
import type { Venue } from "./schema";
import { pictureRect } from "./screen";

/**
 * Seat scores written by the seat inspector (`pnpm inspect`, art/inspector/scores.py) and committed.
 * A scores file is only trusted for the venue it was made from: its venueHash must equal the SHA-1 of
 * the venue JSON in canonical form (sorted keys, no spaces). After any venue change, re-run
 * `pnpm inspect` and commit src/venue/scores/<venue>.json; until then the site shows no scores.
 * layoutHash also covers what the venue JSON alone does not: every seat's eye points (kit manifest),
 * position and facing (layout code) and the picture rectangles, so a kit or layout change also
 * makes the file stale.
 */
export type SeatScore = { score: number; rankInCategory: number; rankInVenue: number; category: string; flags: string[] };
export type Scores = { venue: string; venueHash: string; layoutHash: string; formula: string; seats: Record<string, SeatScore> };

const FILES: Record<string, Scores> = { "grand-cinema": grandCinema as Scores };

/** Sorted keys, no spaces: the same text as canonical() in art/inspector/scores.py. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ":" + canonicalJson(o[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

/** SHA-1 hex of a string's UTF-8 bytes (synchronous; Web Crypto's digest is async). */
export function sha1(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const len = bytes.length;
  const words = new Uint32Array((((len + 8) >> 6) + 1) * 16);
  for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
  words[words.length - 1] = len * 8;
  let [a, b, c, d, e] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Uint32Array(80);
  const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  for (let i = 0; i < words.length; i += 16) {
    for (let t = 0; t < 80; t++) w[t] = t < 16 ? words[i + t] : rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let [A, B, C, D, E] = [a, b, c, d, e];
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (B & C) | (~B & D) : t < 40 ? B ^ C ^ D : t < 60 ? (B & C) | (B & D) | (C & D) : B ^ C ^ D;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const tmp = (rotl(A, 5) + f + E + k + w[t]) >>> 0;
      [E, D, C, B, A] = [D, C, rotl(B, 30) >>> 0, A, tmp];
    }
    [a, b, c, d, e] = [(a + A) >>> 0, (b + B) >>> 0, (c + C) >>> 0, (d + D) >>> 0, (e + E) >>> 0];
  }
  return [a, b, c, d, e].map((x) => x.toString(16).padStart(8, "0")).join("");
}

/** Same rounding as art/inspector/scores.py (floor(x * 1e4 + 0.5) / 1e4), so both sides print the same digits. */
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const r4v = (v: readonly number[]) => v.map(r4);

/** SHA-1 of the seat geometry and picture the scores were measured on (see fingerprint() in scores.py). */
export function layoutHash(venue: Venue, layout: Layout): string {
  const seats = layout.seats.map((s) => ({
    id: s.id,
    category: s.category,
    seatType: s.seatType,
    access: s.access ?? null,
    position: r4v(s.position),
    rotationY: r4(s.rotationY),
    eye: r4v(eyePoint(s, 0)),
    eyeReclined: s.seatType === "recliner" ? r4v(eyePoint(s, 1)) : null,
  }));
  const formats = Object.fromEntries(
    (["scope", "flat"] as const).map((f) => {
      const r = pictureRect(f, venue.screen);
      return [f, { width: r4(r.width), height: r4(r.height), bottom: r4(r.bottom) }];
    }),
  );
  return sha1(canonicalJson({ seats, screen: { curveRadius: r4(venue.screen.curveRadius), formats } }));
}

/**
 * Scores for a venue, given the venue JSON as authored (before parsing): null when there is no scores
 * file for it or the file was made from a different version of the venue. With `check` (the parsed
 * venue and its layout) the seat geometry must match too.
 */
export function loadScores(
  venueJson: { id: string },
  file: Scores | null | undefined = FILES[venueJson.id],
  check?: { venue: Venue; layout: Layout },
): Scores | null {
  if (!file || file.venue !== venueJson.id) return null;
  if (file.venueHash !== sha1(canonicalJson(venueJson))) return null;
  if (check && file.layoutHash !== layoutHash(check.venue, check.layout)) return null;
  return file;
}

/** Seats ranked 1 in their category (ties included). */
export function bestInCategory(scores: Scores, category: string): string[] {
  return Object.entries(scores.seats)
    .filter(([, s]) => s.category === category && s.rankInCategory === 1)
    .map(([id]) => id);
}
