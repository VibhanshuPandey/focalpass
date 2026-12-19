/**
 * The opening's sound (spec 2026-12-03): a few short layers scheduled on one Web Audio clock from the
 * visitor's press. The reel layer opens with the projector's own switch click (the press). Files and levels come from art/opening/build_audio.py (CC0 sources in SOUNDS.md).
 * Sound v2 (spec 2026-12-06): silence before the strike, boom with the strike, a whoosh at the port, the hum
 * low-passed (muffled) from the port to the seam, then one pre-mixed music layer (a rising build into a brass fanfare on the title).
 * At the seam the live scene may still be loading: the hum keeps looping (muffled) and holdUntil() moves the
 * ride's music and room tone to when the ride really starts.
 */
import { BEATS } from "./timeline";

export const LAYERS = ["reel", "lightsoff", "strike", "hum", "whoosh", "music", "room"] as const;
export type Layer = (typeof LAYERS)[number];
/** Seconds after the press, from the picture's beats (mirrors SCHEDULE in art/opening/build_audio.py). */
export const SCHEDULE: Record<Layer, number> = {
  reel: 0,
  lightsoff: BEATS.lightsOff,
  strike: BEATS.strike,
  hum: BEATS.strike,
  whoosh: BEATS.portIn,
  music: BEATS.seam,
  room: BEATS.seam,
};
/** The hum is low-passed from the port to the seam as the booth falls behind (art/opening/build_audio.py HUM_MUFFLE). */
export const MUFFLE = { from: 8000, to: 600 } as const;
/** The hum falls away into the room over the first 2 s of the ride. */
const HUM_FADE = { from: 0.5, to: 2.0 };
const ROOM_FADE_IN = 1.5;
export const AUDIO_BASE = "/opening/audio/";

export type OpeningAudio = {
  start(at: number): void;
  /** The seam is holding (live scene not ready): keep the hum full, drop the ride sounds not yet started. */
  hold(at: number): void;
  holdUntil(rideStart: number): void;
  setMuted(m: boolean): void;
  fadeOut(ms: number): void;
  stop(): void;
  debug(): { master: string; humLoop: boolean };
  /** current master gain (0 when muted or faded out) */
  level(): number;
};

type Src = AudioBufferSourceNode;

export function createOpeningAudio(ctx: AudioContext, buffers: Record<Layer, AudioBuffer>): OpeningAudio {
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const humGain = ctx.createGain();
  humGain.connect(master);
  const humFilter = ctx.createBiquadFilter();
  humFilter.type = "lowpass";
  humFilter.connect(humGain);
  const roomGain = ctx.createGain();
  roomGain.connect(master);
  const live: Src[] = [];
  let ride: { music: Src; room: Src } | null = null;
  let hum: Src | null = null;
  let muted = false;

  const play = (layer: Layer, when: number, out: AudioNode = master, loop = false): Src => {
    const s = ctx.createBufferSource();
    s.buffer = buffers[layer];
    s.loop = loop;
    s.connect(out);
    s.start(when);
    live.push(s);
    return s;
  };

  const scheduleRide = (at: number) => {
    ride = { music: play("music", at), room: play("room", at, roomGain, true) };
    roomGain.gain.cancelScheduledValues(0);
    roomGain.gain.setValueAtTime(0, at);
    roomGain.gain.linearRampToValueAtTime(1, at + ROOM_FADE_IN);
    humGain.gain.cancelScheduledValues(0);
    humGain.gain.setValueAtTime(1, at + HUM_FADE.from);
    humGain.gain.linearRampToValueAtTime(0, at + HUM_FADE.to);
  };

  return {
    start(at) {
      play("reel", at + SCHEDULE.reel);
      play("lightsoff", at + SCHEDULE.lightsoff);
      play("strike", at + SCHEDULE.strike);
      hum = play("hum", at + SCHEDULE.hum, humFilter, true);
      // bright in the booth, muffled by the seam; never reset (a held seam keeps it muffled)
      humFilter.frequency.cancelScheduledValues(0);
      humFilter.frequency.setValueAtTime(MUFFLE.from, at + SCHEDULE.whoosh);
      humFilter.frequency.exponentialRampToValueAtTime(MUFFLE.to, at + SCHEDULE.music);
      play("whoosh", at + SCHEDULE.whoosh);
      scheduleRide(at + SCHEDULE.music);
    },
    hold(at) {
      if (ride) {
        ride.music.stop(0);
        ride.room.stop(0);
        ride = null;
      }
      humGain.gain.cancelScheduledValues(0);
      humGain.gain.setValueAtTime(1, at);
    },
    holdUntil(rideStart) {
      if (ride) {
        ride.music.stop(0);
        ride.room.stop(0);
      }
      scheduleRide(rideStart);
    },
    setMuted(m) {
      muted = m;
      master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02);
    },
    fadeOut(ms) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(muted ? 0 : 1, now);
      master.gain.linearRampToValueAtTime(0, now + ms / 1000);
    },
    stop() {
      for (const s of live) {
        try {
          s.stop(0);
        } catch {
          // already stopped
        }
      }
      live.length = 0;
    },
    debug: () => ({ master: (master as unknown as { id?: string }).id ?? "master", humLoop: !!hum?.loop }),
    level: () => master.gain.value,
  };
}

/** Fetches and decodes every layer; AAC first, Ogg Vorbis where AAC does not decode. */
export async function loadOpeningAudio(ctx: AudioContext, base = AUDIO_BASE): Promise<Record<Layer, AudioBuffer>> {
  const one = async (l: Layer) => {
    for (const ext of [".m4a", ".ogg"]) {
      try {
        const r = await fetch(base + l + ext);
        if (!r.ok) continue;
        return await ctx.decodeAudioData(await r.arrayBuffer());
      } catch {
        // try the next format
      }
    }
    throw new Error("FocalPass: opening sound " + l + " could not load");
  };
  const list = await Promise.all(LAYERS.map(one));
  return Object.fromEntries(LAYERS.map((l, i) => [l, list[i]])) as Record<Layer, AudioBuffer>;
}
