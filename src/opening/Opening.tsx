"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Big_Shoulders } from "next/font/google";
import { CinemaView, cinema } from "@/app/cinema/CinemaView";
import { createViewStore } from "@/state/view";
import { beamRide } from "@/venue/beamRide";
import { hasWebGL } from "@/lib/webgl";
import { BEATS, OPENING_SEAT, OVERLAP, barsAt, filmCheck, holdState, phaseAt, type OpeningPhase } from "./timeline";
import { createOpeningAudio, loadOpeningAudio, type OpeningAudio } from "./audio";
import { hasSeenOpening, markOpeningSeen, openingMuted, prefersReducedMotion, setOpeningMuted } from "./useFirstVisit";
import { TOUR } from "@/showcase/tour";
import { useTour } from "@/showcase/useTour";
import { TourCards } from "@/showcase/TourCards";
import { Sections } from "@/showcase/Sections";

// adjustFontFallback off: Next has no size-adjust metrics for this family (it warns otherwise); only button labels use it
const display = Big_Shoulders({ subsets: ["latin"], weight: ["500", "800"], adjustFontFallback: false });
const hooksOn = process.env.NEXT_PUBLIC_TEST_HOOKS === "1" || process.env.NODE_ENV === "development";
/** Seconds the no-WebGL fallback shows the title over the bloom before the seat grid. */
const FALLBACK_TITLE = 2;
/** Enable Start even if the video has not said it can play through (slow network): never trap the visitor. */
const READY_TIMEOUT_MS = 2500;
/** Scene rendering pauses under the film and restarts this long before the seam (phones decode video and draw 3D on one GPU). */
const WAKE_BEFORE_SEAM = 0.8;
/**
 * The film's frame while it plays through the booth (spec v3): 2.39:1 on landscape screens (shot 1 is framed so
 * the whole reel fits the band on 16:9 and 16:10, art/opening LETTERBOX), 1:1 on portrait.
 */
const WINDOW_ASPECT = { "16x9": 2.39, portrait: 1 } as const;

type Phase = OpeningPhase | "boot";
type Aspect = "16x9" | "portrait";
const videoSrc = (a: Aspect) => {
  const webm = typeof document !== "undefined" && document.createElement("video").canPlayType('video/webm; codecs="vp9"') !== "";
  return `/opening/opening-${a}.${webm ? "webm" : "mp4"}`;
};

/**
 * The home page: the cinema view full screen at Row F Seat 9 under the opening film (spec
 * docs/superpowers/specs/2026-12-03-opening-design.md, v3 2026-12-04-opening-light-transition-design.md).
 * First visit only: a press starts the film (the reel, the projector, the lamp, the beam out through the
 * port, 4 s, letterboxed), which crossfades into the live hall at the port as the bars open; the camera
 * rides on to the seat, the screen lights with the title, and the normal seat view takes over at 10 s.
 * If the live scene is late at the seam, the white bloom holds instead (up to HOLD_MAX).
 */
export function OpeningHome() {
  const [store] = useState(() => createViewStore(cinema.layout));
  const [phase, setPhaseState] = useState<Phase>("boot");
  const [aspect, setAspect] = useState<Aspect>("16x9");
  const aspectRef = useRef<Aspect>("16x9");
  useEffect(() => {
    aspectRef.current = aspect;
  }, [aspect]);
  const [videoReady, setVideoReady] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const canStart = (videoReady && audioReady) || timedOut;
  const [paused, setPaused] = useState(false);
  const skipRef = useRef<HTMLButtonElement>(null);
  const [muted, setMuted] = useState(false);
  const [bloom, setBloom] = useState(0);
  const [titleFallback, setTitleFallback] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const barTop = useRef<HTMLDivElement>(null);
  const barBottom = useRef<HTMLDivElement>(null);
  const [videoOut, setVideoOut] = useState(false);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const [stageVisible, setStageVisible] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [webglOk, setWebglOk] = useState(true);
  const live = useRef(false);
  const s = useRef({
    phase: "boot" as Phase,
    t0: 0,
    held: 0,
    holdStart: null as number | null,
    rideStart: null as number | null,
    titled: false,
    bufferingSince: null as number | null,
    resting: false,
    raf: 0,
    ctx: null as AudioContext | null,
    audio: null as OpeningAudio | null,
    webgl: true,
    story: 0,
    fadeFrom: null as number | null,
    landPending: false,
  });

  /** Letterbox bars: sized to the film's window for this screen, closed by barsAt(story). */
  const placeBars = useCallback((story: number, a: Aspect) => {
    const t = barTop.current;
    const b = barBottom.current;
    if (!t || !b) return;
    const h = Math.max(0, (window.innerHeight - window.innerWidth / WINDOW_ASPECT[a]) / 2);
    const k = barsAt(story);
    for (const el of [t, b]) {
      el.style.height = `${h}px`;
      el.style.transform = `scaleY(${k})`;
    }
  }, []);

  const setPhase = useCallback((p: Phase) => {
    s.current.phase = p;
    setPhaseState(p);
  }, []);

  /** Repeat visits: from the boot screen to the overview, the screen asking to scroll. */
  const land = useCallback(() => {
    const c = s.current;
    if (!c.landPending) return;
    c.landPending = false;
    const st = store.getState();
    if (c.webgl) {
      st.showOverview(true);
      st.setPicture("scroll");
    }
    setPhase("done");
  }, [store, setPhase]);

  const ride = useCallback(() => {
    const seat = cinema.layout.seats.find((x) => x.id === OPENING_SEAT)!;
    return beamRide(cinema.venue, seat);
  }, []);

  const finish = useCallback(
    (natural: boolean) => {
      const c = s.current;
      if (c.phase === "done") return;
      cancelAnimationFrame(c.raf);
      videoRef.current?.pause();
      const st = store.getState();
      st.endScript(OPENING_SEAT);
      st.setLighting("preshow");
      if (s.current.webgl) {
        // showcase v2: the home page lands on the whole hall (the screen asking the visitor to scroll)
        // endScript cuts to Row F; the rise must start on a later frame or it would land in the same cut
        // a skip cuts there (spec v2: "straight to the overview"), the full film rises; either way Row F is drawn for a
        // moment first, compiling the seat-view shaders before the tour needs them
        window.setTimeout(() => store.getState().showOverview(!natural), 60);
        st.setPicture("scroll");
      } else st.setPicture("film"); // no 3D: the seat grid opens on Row F Seat 9
      if (c.audio) {
        const a = c.audio;
        const ctx = c.ctx;
        // the music and room tone fade out at the natural end too: a cut would click
        a.fadeOut(natural ? 900 : 300);
        setTimeout(
          () => {
            a.stop();
            void ctx?.close().catch(() => undefined);
          },
          natural ? 1000 : 400,
        );
      }
      setPaused(false);
      setBloom(0);
      c.fadeFrom = null;
      markOpeningSeen();
      setPhase("done");
    },
    [store, setPhase],
  );

  // the 3D view gave up (no WebGL, or the scene failed): the film ends on the title over the bloom
  const onFallback = useCallback(() => {
    s.current.webgl = false;
    setWebglOk(false);
    land();
  }, [land]);

  const onReady = useCallback(() => {
    const d = hooksOn
      ? (
          window as unknown as {
            __focalpassOpeningTest?: { delayReadyMs?: number };
          }
        ).__focalpassOpeningTest?.delayReadyMs
      : 0;
    if (d) setTimeout(() => (live.current = true), d);
    else live.current = true;
    // repeat visit: the seat view has now been drawn (shaders compiled); give it one more frame, then land
    if (s.current.landPending) requestAnimationFrame(() => requestAnimationFrame(land));
  }, [land]);

  // boot: repeat visit or reduced motion -> straight to the seat; otherwise the gate
  useEffect(() => {
    const c = s.current;
    let timer = 0;
    const raf = requestAnimationFrame(() => {
      c.webgl = hasWebGL();
      if (hasSeenOpening() || prefersReducedMotion()) {
        markOpeningSeen();
        // land on the overview, but only once the scene has drawn Row F's seat view behind the black boot screen:
        // that first draw compiles every seat-view shader, which otherwise blocks the page ~1 s at the first tour stop
        c.landPending = true;
        if (!c.webgl) land();
        else if (live.current) requestAnimationFrame(() => requestAnimationFrame(land)); // the scene was already ready
        // never wait on the black boot screen for slow 3D files: land anyway (the first stop may then stall once)
        else timer = window.setTimeout(land, READY_TIMEOUT_MS);
        return;
      }
      setMuted(openingMuted());
      const st = store.getState();
      st.setPicture("dark");
      st.setLighting("film");
      st.playScript(ride(), Infinity); // hold at the port until the seam
      setPhase("gate");
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        c.ctx = new Ctx();
        void loadOpeningAudio(c.ctx)
          .then((b) => {
            if (c.ctx) c.audio = createOpeningAudio(c.ctx, b);
          })
          .catch((e) => console.warn(e))
          .finally(() => setAudioReady(true));
      } catch {
        c.ctx = null; // no Web Audio: the film plays silent
        setAudioReady(true);
      }
      timer = window.setTimeout(() => setTimedOut(true), READY_TIMEOUT_MS);
    });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [store, ride, setPhase, land]);

  // the right video for the screen's shape; swapped in place if the phone turns mid-film
  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const pick = () => setAspect(mq.matches ? "portrait" : "16x9");
    const raf = requestAnimationFrame(pick);
    mq.addEventListener("change", pick);
    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", pick);
    };
  }, []);
  // React swaps the src when the aspect changes, which restarts the video: put it back on the story clock
  useEffect(() => {
    const v = videoRef.current;
    if (!v || s.current.phase !== "film") return;
    const resume = () => {
      v.currentTime = Math.max(0, (performance.now() - s.current.t0) / 1000 - s.current.held);
      void v.play().catch(() => undefined);
    };
    v.addEventListener("loadedmetadata", resume, { once: true });
    return () => v.removeEventListener("loadedmetadata", resume);
  }, [aspect]);

  const tickRef = useRef<() => void>(() => undefined);
  const loop = useCallback(() => tickRef.current(), []);
  const tick = useCallback(() => {
    const c = s.current;
    const now = performance.now();
    let story = (now - c.t0) / 1000 - c.held;
    const v = videoRef.current;
    if (v && story < BEATS.seam) {
      // keep the picture on the story clock (the sound runs on it); a long stall ends the film
      const buffering = (v.readyState < 3 || v.seeking) && !v.ended;
      if (buffering) c.bufferingSince ??= now;
      else c.bufferingSince = null;
      const check = filmCheck(story, v.currentTime, buffering, c.bufferingSince === null ? 0 : (now - c.bufferingSince) / 1000);
      if (check === "give-up") return finish(false);
      if (check === "resync") v.currentTime = story;
    }
    // rest the 3D view under the film once it is ready; wake it before the seam
    const rest = live.current && story < BEATS.seam - WAKE_BEFORE_SEAM && c.phase === "film";
    if (rest !== c.resting) {
      c.resting = rest;
      setPaused(rest);
    }
    if (story >= BEATS.seam && c.rideStart === null) {
      if (!c.webgl) {
        if (c.holdStart === null) {
          c.holdStart = now;
          setBloom(1);
          setTitleFallback(true);
          setPhase("title");
          setTimeout(() => finish(true), FALLBACK_TITLE * 1000);
        }
        return;
      }
      if (c.holdStart === null && live.current) {
        // the normal hand-over: the live ride starts on the film's own pose and speed; the film runs on
        // for OVERLAP along the same ride and fades out over it (no bloom)
        c.rideStart = now;
        c.fadeFrom = now;
        // put the film back on the story clock once, so the crossfade blends matching frames
        if (v && Math.abs(v.currentTime - BEATS.seam) > 1 / 24) v.currentTime = BEATS.seam;
        store.getState().playScript(ride(), now);
        c.story = story;
        if (c.phase !== "ride") setPhase("ride");
        c.raf = requestAnimationFrame(loop);
        return;
      }
      if (c.holdStart === null) {
        c.holdStart = now;
        setBloom(1);
        setVideoOut(true);
        // if the scene is not ready, hold the sound too: hum full, ride sounds wait for the ride
        if (!live.current && c.ctx) c.audio?.hold(c.ctx.currentTime);
      }
      const waited = (now - c.holdStart) / 1000;
      placeBars(BEATS.end, aspectRef.current); // held on the bloom: the bars are already open
      if (holdState(waited, live.current) === "hold") {
        if (c.phase !== "hold") setPhase("hold");
        c.raf = requestAnimationFrame(loop);
        return;
      }
      c.held = Math.max(0, waited);
      c.rideStart = now;
      store.getState().playScript(ride(), now);
      if (c.held > 0.02 && c.ctx) c.audio?.holdUntil(c.ctx.currentTime);
      requestAnimationFrame(() => setBloom(0));
      story = (now - c.t0) / 1000 - c.held;
    }
    c.story = story;
    // after a held seam the bars are already open: never close them again over the fading bloom
    placeBars(c.held > 0 || c.holdStart !== null ? Math.max(story, BEATS.end) : story, aspectRef.current);
    if (c.fadeFrom !== null && v) {
      const k = 1 - (now - c.fadeFrom) / 1000 / OVERLAP;
      v.style.opacity = String(Math.max(0, k));
      if (k <= 0) {
        c.fadeFrom = null;
        setVideoOut(true);
      }
    }
    const p = phaseAt(story);
    if (p === "title" && !c.titled) {
      c.titled = true;
      store.getState().setPicture("title");
      store.getState().setLighting("preshow");
    }
    if (p === "done") return finish(true);
    if (p !== c.phase) setPhase(p);
    c.raf = requestAnimationFrame(loop);
  }, [finish, ride, setPhase, store, loop, placeBars]);
  useEffect(() => {
    tickRef.current = tick;
  }, [tick]);

  const press = useCallback(() => {
    const c = s.current;
    const v = videoRef.current;
    if (!v || c.phase !== "gate") return;
    // the Start button goes away: keep keyboard focus on the controls
    skipRef.current?.focus();
    void c.ctx?.resume();
    v.currentTime = 0;
    // a play() that never settles (stalled network, odd browser) must not trap the visitor
    const guard = window.setTimeout(() => finish(false), 2500);
    v.play()
      .then(() => {
        clearTimeout(guard);
        if (c.phase !== "gate") return; // Skipped or Esc'd while the video was starting: stay done
        c.t0 = performance.now();
        if (c.ctx && c.audio) {
          c.audio.start(c.ctx.currentTime);
          c.audio.setMuted(openingMuted());
        }
        setPhase("film");
        c.raf = requestAnimationFrame(loop);
      })
      .catch(() => {
        clearTimeout(guard);
        finish(false);
      });
  }, [finish, setPhase, loop]);

  // Esc skips; leaving the tab ends the film rather than leaving sound over a frozen frame
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && s.current.phase !== "done" && s.current.phase !== "boot") finish(false);
    };
    const vis = () => {
      const p = s.current.phase;
      if (document.visibilityState === "hidden" && p !== "done" && p !== "boot" && p !== "gate") finish(false);
    };
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [finish]);

  useEffect(() => {
    if (!hooksOn) return;
    const c = s.current;
    (window as unknown as { __focalpassOpening?: unknown }).__focalpassOpening = {
      phase: () => c.phase,
      t: () => c.story,
      audio: () => ({
        ctx: !!c.ctx,
        level: c.audio ? c.audio.level() : null,
        humLoop: c.audio?.debug().humLoop ?? false,
      }),
    };
  }, []);

  // the gate shows the film's first frame letterboxed; keep the bars right on resize / rotation
  useEffect(() => {
    if (phase === "done" || phase === "boot") return;
    const put = () =>
      placeBars(phase === "gate" ? -1 : phase === "hold" || s.current.holdStart !== null ? BEATS.end : s.current.story, aspect);
    put();
    window.addEventListener("resize", put);
    return () => window.removeEventListener("resize", put);
  }, [phase, aspect, placeBars]);

  // the guided tour below the opening (docs/superpowers/specs/2026-12-06-showcase-page-design.md)
  const backToOverview = useCallback(() => {
    const st = store.getState();
    st.showOverview(prefersReducedMotion());
    st.setPicture("scroll");
    st.setLighting("preshow");
    st.setExposure(1);
  }, [store]);
  const tour = useTour(store, cardRefs, phase === "done", backToOverview);
  const tourRef = useRef(tour);
  useEffect(() => {
    tourRef.current = tour;
  }, [tour]);
  useEffect(() => {
    if (!hooksOn) return;
    const w = window as unknown as { __focalpassOpening?: Record<string, unknown> };
    if (w.__focalpassOpening) w.__focalpassOpening.tour = () => ({ mode: tourRef.current.mode, beat: tourRef.current.beat });
  }, []);
  // at the top, the screen asks to scroll while the visitor is on the overview, and shows the film once they go
  // into a block or a seat themselves (showcase v2)
  useEffect(() => {
    if (phase !== "done") return;
    return store.subscribe((st, prev) => {
      const t = tourRef.current;
      const atControls = t.mode === "tour" && t.beat !== null && TOUR[t.beat].controls;
      // the last stop: a seat picked on the map shows the film, as anywhere else (scrolling back up re-applies the stops)
      // (the tour's own move into Row L is not a pick: only a seat other than the stop's own counts)
      // the stop's lifted exposure belongs to Row L, so it goes back to 1 with the pick
      if (atControls && st.picture === "yourturn" && (st.mode !== "seat" || st.seatId !== TOUR[t.beat!].seatId)) {
        // the picture first: setExposure notifies this listener again, and by then the stop no longer matches
        st.setPicture("film");
        return st.setExposure(1);
      }
      // other Lights picked in the dock at the last stop: the lift was for Row L's film lights only
      // (the guard stops setExposure's own notification from coming back here)
      if (atControls && st.lighting !== TOUR[t.beat!].lighting && st.exposure !== 1) return st.setExposure(1);
      if (st.mode === prev.mode || t.mode === "tour") return;
      if (prev.mode === "overview" && st.picture === "scroll") st.setPicture("film");
    });
  }, [phase, store]);
  // nothing scrolls under the film: the tour must not start (or the page move) before the opening is done
  useEffect(() => {
    if (phase === "done") return;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, [phase]);
  // the Scroll hint goes once the visitor has scrolled (Zeigarnik: it only has to start them)
  useEffect(() => {
    if (phase !== "done") return;
    // once scrolled, the hint stays gone (it only has to start the visitor; Your turn must not bring it back)
    const on = () => setScrolled((s) => s || window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [phase]);

  // the last stop gives the controls back (showcase v2); Back takes the visitor out of the tour to the overview
  const stop = tour.beat !== null ? TOUR[tour.beat] : null;
  const touring = tour.mode === "tour" && !stop?.controls;
  const leaveTour = useCallback(() => {
    tourRef.current.disarm();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    backToOverview();
    // the Back button goes away: keep keyboard focus on the page, on the top bar, once back at the top
    const t0 = performance.now();
    const land = () => {
      const bar = document.querySelector<HTMLElement>('[data-testid="view-bar"]');
      if (window.scrollY <= 1 && bar) return bar.focus();
      if (performance.now() - t0 < 4000) requestAnimationFrame(land);
    };
    requestAnimationFrame(land);
  }, [backToOverview]);

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    setOpeningMuted(m);
    s.current.audio?.setMuted(m);
  };

  const filmOn = (phase === "gate" || phase === "film" || phase === "hold" || phase === "ride") && !videoOut;
  const overlay = phase !== "done" && phase !== "boot";
  return (
    <>
      <CinemaView
        stage="full"
        initialSeat={OPENING_SEAT}
        uiHidden={phase !== "done" || touring}
        onReady={onReady}
        store={store}
        paused={paused || !stageVisible}
        onFallback={onFallback}
        stickyStage
        touch="scroll"
        inputOff={touring}
        onStageVisible={setStageVisible}
        overlay={<TourCards beats={TOUR} cardRefs={cardRefs} scores={cinema.scores} display={display.className} webgl={webglOk} beat={tour.beat} />}
        after={<Sections />}
      />
      {phase === "done" && (
        <p
          data-testid="scroll-hint"
          aria-hidden={scrolled}
          className={`${display.className} pointer-events-none fixed inset-x-0 bottom-[9.5rem] z-20 text-center text-sm font-medium tracking-[0.3em] text-white/70 uppercase transition-opacity duration-500 ${scrolled ? "opacity-0" : "opacity-100"}`}
          style={{ visibility: scrolled ? "hidden" : "visible", transitionProperty: "opacity, visibility" }}
        >
          Scroll for the tour
          <span aria-hidden className="mt-1 block motion-safe:animate-bounce">↓</span>
        </p>
      )}
      {phase === "done" && touring && (
        <button
          type="button"
          data-testid="tour-back"
          onClick={leaveTour}
          className="fixed top-3 left-3 z-20 h-11 min-w-11 rounded-full bg-white/10 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20"
        >
          Back
        </button>
      )}
      {phase === "boot" && <div className="fixed inset-0 z-50 bg-black" aria-hidden />}
      {overlay && (
        <div data-testid="opening" className={`${display.className} pointer-events-none fixed inset-0 z-50`}>
          <video
            ref={videoRef}
            data-aspect={aspect}
            src={videoSrc(aspect)}
            poster={`/opening/poster-${aspect}.webp`}
            muted
            playsInline
            preload="auto"
            onLoadedData={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            className={`absolute inset-0 h-full w-full bg-black object-cover ${filmOn ? "" : "invisible"}`}
          />
          <div
            data-testid="bloom"
            className="absolute inset-0 bg-[#fbf8f2] transition-opacity duration-[600ms] ease-out"
            style={{
              opacity: bloom,
              transitionDuration: bloom ? "0ms" : "600ms",
            }}
          />
          {titleFallback && (
            // eslint-disable-next-line @next/next/no-img-element -- a plain still over the bloom, no layout shift to optimise
            <img
              data-testid="title-fallback"
              src="/pictures/title.webp"
              alt="FocalPass: see the view from your seat before you book"
              className="absolute inset-0 m-auto w-[min(92vw,1100px)]"
            />
          )}
          {/* letterbox: above the film and the bloom, below the controls (barsAt opens them into the hall) */}
          <div ref={barTop} data-testid="bars-top" aria-hidden className="absolute inset-x-0 top-0 origin-top bg-black" style={{ height: 0 }} />
          <div ref={barBottom} data-testid="bars-bottom" aria-hidden className="absolute inset-x-0 bottom-0 origin-bottom bg-black" style={{ height: 0 }} />
          {/* Start sits above the Skip/Mute corner row (2.75rem tall + 1rem gap) so the two never share a thumb on phones */}
          {phase === "gate" && (
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-black/80 to-transparent px-6 pt-24 pb-[calc(max(1rem,env(safe-area-inset-bottom))_+_3.75rem)]">
              <button
                type="button"
                onClick={press}
                disabled={!canStart}
                aria-busy={!canStart}
                className="pointer-events-auto h-14 min-w-[13rem] rounded-full border border-[#e9c995]/70 px-8 text-lg font-extrabold tracking-[0.22em] text-[#f4ecde] uppercase shadow-[0_0_40px_-6px_rgba(233,180,110,0.55)] transition hover:border-[#f4d9a8] hover:shadow-[0_0_56px_-4px_rgba(233,180,110,0.75)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f4ecde] disabled:opacity-45 disabled:shadow-none"
              >
                Start the show
              </button>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {phase !== "gate" ? (
              <button
                type="button"
                onClick={toggleMute}
                className="pointer-events-auto h-11 min-w-11 rounded-full bg-black/35 px-4 text-sm font-medium tracking-[0.18em] text-white/75 uppercase backdrop-blur-sm hover:text-white"
              >
                {muted ? "Unmute" : "Mute"}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              ref={skipRef}
              onClick={() => finish(false)}
              className="pointer-events-auto h-11 min-w-11 rounded-full bg-black/35 px-4 text-sm font-medium tracking-[0.18em] text-white/75 uppercase backdrop-blur-sm hover:text-white"
            >
              Skip
            </button>
          </div>
        </div>
      )}
    </>
  );
}
