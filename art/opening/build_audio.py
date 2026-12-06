"""Sound layers for the opening (spec 2026-12-03, v2 spec 2026-12-06). Host Python + ffmpeg, no Blender.

python art/opening/build_audio.py [--violin <violin or cue id>] [--audition]
    -> public/opening/audio/{reel,lightsoff,strike,hum,whoosh,music,room}.{m4a,ogg}
       art/out/opening/mix-preview.wav (the 10 s mix as the site schedules it, hum muffled like the site)
    --audition also writes art/out/opening/audition/mix-<id>.wav for every entry of AUDITION (the exciting cues,
    no music, and the old violin), each loudness-normalised exactly like the real build. The site uses
    DEFAULT_MUSIC (the "fanfare" cue since 2026-12-06).

Sources are CC0 downloads in art/opening/raw/<layer>/ (fetch_sounds.py; git-ignored; URLs and licences in
SOUNDS.md). Room tone and the low hit are generated. Levels: each layer gets a relative gain, then one common
gain brings the 10 s mix to TARGET_LUFS (quieter than broadcast: a web page should not shout).
"""
import array
import json
import math
import os
import re
import subprocess
import sys
import wave

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
REPO = os.path.dirname(ART)
RAW = os.path.join(HERE, "raw")
WORK = os.path.join(ART, "out", "opening", "audio")
PUBLIC = os.path.join(REPO, "public", "opening", "audio")
SR = 48000
TARGET_LUFS = -22.0
PEAK_MAX = -1.5          # dBFS per layer and for the mix (AAC adds a little overshoot)
LAYERS = ["reel", "lightsoff", "strike", "hum", "whoosh", "music", "room"]
# seconds after the press, and the relative level of each layer (dB) - mirrors src/opening/audio.ts SCHEDULE and
# src/opening/timeline.ts BEATS (lightsOff 2.0, strike 2.5, portIn 3.3, seam 4.0)
SCHEDULE = {"reel": 0.0, "lightsoff": 2.0, "strike": 2.5, "hum": 2.5, "whoosh": 3.3, "music": 4.0, "room": 4.0}
HUM_UNTIL = 6.0          # projector noise falls away into the room during the ride
HUM_MUFFLE = (8000.0, 600.0)   # low-pass cutoff (Hz) at portIn -> at the seam, exponential: the booth falls behind
MUSIC_SECONDS = 6.0      # seam -> end
TITLE_AT = 4.0           # seconds into the music layer when the title lands (BEATS.titleOn 8.0 - seam 4.0)
# music sits ~8 dB under the strike peak (as the old cello note did); hum is +6 dB over v1 so the muffle is audible
GAIN_DB = {"reel": -6.0, "lightsoff": -4.0, "strike": -3.0, "hum": -6.0, "whoosh": -2.0, "music": -13.0, "room": -14.0}

# The audition phrases. Each is a stretch of one real violin recording (source id in raw/violin/), trimmed to
# start..start+dur (read at 'tempo'), with the swell/chord pitched by 'shift' semitones from the pad's own
# G (392 Hz) to the phrase's tonic, and a low hit at 'tonic_hz'. 'gain' trims the phrase after it is levelled.
# Tonal centres were estimated from an FFT (chroma against key profiles + the held note's pitch), see the ledger.
VIOLINS = {
    "377258a": dict(source=377258, start=0.5, dur=5.4, tempo=1.0, shift=2, tonic_hz=110.0, gain=0.0,
                    note="Cunningar0807 'Sad Violin': E-F#-G-A rising in steps, A4 held and swelling to the title"),
    "377258b": dict(source=377258, start=13.0, dur=5.8, tempo=1.0, shift=2, tonic_hz=110.0, gain=0.0,
                    note="same violin: A4 then a climb A4-B4-C5-D5-E5-F#5-G5 reaching B5 on the title, A5 held"),
    "429671": dict(source=429671, start=0.0, dur=4.65, tempo=0.9, shift=2, tonic_hz=110.0, gain=-3.0,
                   note="violinsimma legato phrase: A4, B4, chromatic rise to E5 held on the title (slowed to 0.9x)"),
    "448198": dict(source=448198, start=2.3, dur=5.75, tempo=1.0, shift=-5, tonic_hz=73.42, gain=-6.0,
                   note="wilLOCK baroque line falling D5-C#5-B4 to A4 held (D major)"),
}
DEFAULT_VIOLIN = "377258b"   # picked by the owner (audition, 2026-12-06)

# Exciting cues (owner 2026-12-06: the violin felt sad, "people should be happy when they pick a movie").
# Each part: (raw/music source id, start in the source, when it enters the music layer, length, gain dB after
# levelling, fade in, fade out). The big hit of every cue lands on TITLE_AT (measured from each clip's envelope).
RISER = (500656, 2.1, 0.0, 4.0, -4.0, 0.8, 0.12)   # Reg1n0ld 'Jingle Riser': builds to its peak, cut as the hit lands
CUES = {
    "fanfare": dict(parts=[RISER, (592096, 0.0, 2.0, 4.0, 0.0, 0.02, 0.6)],
                    note="riser, then Empiremonkey 'triumph tada horns': brass pickup, full chord on the title"),
    "epic": dict(parts=[(360740, 9.45, 0.0, 6.0, 0.0, 1.0, 0.8)],
                 note="MichaelMalong 'Epic Intro' (orchestra), its climax on the title"),
    "celebration": dict(parts=[RISER, (812468, 0.0, 2.0, 4.0, 0.0, 0.02, 0.6)],
                        note="riser, then qubodup 'Angelic Fanfare 2': bright brass and chimes on the title"),
    "trailer": dict(parts=[RISER, (427803, 0.0, 3.75, 2.25, 0.0, 0.01, 0.5)],
                    note="riser, then DeVern 'Cinematic Hit With Horns' on the title"),
    "none": dict(parts=[], note="no music: sound effects only"),
}
AUDITION = ["fanfare", "epic", "celebration", "trailer", "none", DEFAULT_VIOLIN]
DEFAULT_MUSIC = "fanfare"    # picked by the owner (audition, 2026-12-06): replaces the violin


LEVEL_DB = -22.0         # mean level every cut-in source is brought to before the relative gains below
SWELL_DB = -3.0          # the pad at its loudest (t = TITLE_AT), against the violin's mean
FIFTH_DB, OCTAVE_DB = -8.0, -12.0   # the closing chord's fifth and octave (the pad itself is the root)
HIT_DB = -6.0            # the soft low hit, against its own full scale
BOOM_BELOW_THUNK_DB = 8.0
AUDITION_DIR = os.path.join(ART, "out", "opening", "audition")
PREVIEW = os.path.join(ART, "out", "opening", "mix-preview.wav")


def ff(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def src(layer, sid=None):
    d = os.path.join(RAW, layer)
    if sid is not None:
        return os.path.join(d, f"{sid}.ogg")
    files = [f for f in os.listdir(d) if not f.startswith(".")]
    assert files, f"no source in {d}"
    return os.path.join(d, sorted(files)[0])


def wav(name):
    return os.path.join(WORK, name + ".wav")


def read(path):
    with wave.open(path) as w:
        assert w.getsampwidth() == 2 and w.getframerate() == SR and w.getnchannels() == 1, path
        return array.array("h", w.readframes(w.getnframes()))


def write(path, samples):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(samples.tobytes())


def cut(layer, start, dur, extra="", source=None, name=None):
    """Mono 48 kHz 16-bit slice of a source with short fades, plus an optional filter chain."""
    chain = f"atrim={start}:{start + dur},asetpts=N/SR/TB,aformat=sample_fmts=s16:channel_layouts=mono,aresample={SR}"
    if extra:
        chain += "," + extra
    out = wav(name or layer)
    ff("-i", src(source or layer), "-af", chain, "-ar", str(SR), "-ac", "1", out)
    return out


def loop_seamless(path, xfade=0.4):
    """Make a clip loop without a click: crossfade its tail into its head (equal power), drop the tail."""
    s = read(path)
    n = int(xfade * SR)
    body = s[: len(s) - n]
    tail = s[len(s) - n:]
    out = array.array("h", body)
    for i in range(n):
        k = i / n
        a, b = (1 - k) ** 0.5, k ** 0.5
        out[i] = max(-32768, min(32767, int(body[i] * b + tail[i] * a)))
    write(path, out)


def _stat(path, af, pattern):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", af, "-f", "null", "-"],
                       capture_output=True, text=True)
    return float(re.findall(pattern, r.stderr)[-1])


def peak(path):
    return _stat(path, "volumedetect", r"max_volume: (-?[\d.]+)")


def mean_db(path):
    return _stat(path, "volumedetect", r"mean_volume: (-?[\d.]+)")


def loudness(path):
    return _stat(path, "ebur128", r"I:\s+(-?[\d.]+) LUFS")


def rms_db(path, a, b):
    """RMS level (dBFS) of a stretch of a mono 16-bit wav."""
    s = read(path)[int(a * SR): int(b * SR)]
    ms = sum(x * x for x in s) / max(len(s), 1)
    return 10 * math.log10(max(ms, 1e-3) / 32768.0 ** 2)


def f32(name, *args):
    """Run ffmpeg to a float wav in WORK and return its path."""
    out = wav(name)
    ff(*args, "-ar", str(SR), "-ac", "1", "-c:a", "pcm_f32le", out)
    return out


def pitched(inp, name, semis, dur):
    """A float wav pitched by 'semis' semitones at the same length (asetrate + atempo: fine for a pad)."""
    r = 2 ** (semis / 12)
    k = 1 / r
    tempo = f"atempo={k:.6f}" if k >= 0.5 else f"atempo=0.5,atempo={k / 0.5:.6f}"   # atempo only takes 0.5-100
    return f32(name, "-i", inp, "-af", f"asetrate={SR}*{r:.6f},aresample={SR},{tempo},atrim=0:{dur},asetpts=N/SR/TB")


def build_music(vid):
    """music layer (6.0 s from the seam): violin phrase + swell rising to TITLE_AT + resolve chord + low hit."""
    v = VIOLINS[vid]
    n = v["dur"] / v["tempo"]
    assert n <= MUSIC_SECONDS - 0.2, (vid, n)
    chain = f"atrim={v['start']}:{v['start'] + v['dur']},asetpts=N/SR/TB,aformat=channel_layouts=mono,aresample={SR}"
    if v["tempo"] != 1.0:
        chain += f",atempo={v['tempo']}"
    vraw = f32("music_violin_raw", "-i", src("violin", v["source"]), "-af", chain)
    gv = LEVEL_DB - mean_db(vraw) + v["gain"]
    # the pad: a steady stretch (G4 with C and D), levelled, then pitched to the phrase's tonic
    praw = f32("music_pad_raw", "-i", src("swell"), "-af",
               f"atrim=13:{13 + MUSIC_SECONDS + 0.6},asetpts=N/SR/TB,aformat=channel_layouts=mono,aresample={SR},lowpass=f=3200")
    pnorm = f32("music_pad", "-i", praw, "-af", f"volume={LEVEL_DB - mean_db(praw)}dB")
    root = pitched(pnorm, "music_pad_root", v["shift"], MUSIC_SECONDS)
    fifth = pitched(pnorm, "music_pad_fifth", v["shift"] + 7, MUSIC_SECONDS)
    octave = pitched(pnorm, "music_pad_octave", v["shift"] + 12, MUSIC_SECONDS)
    f0 = v["tonic_hz"]
    hit = f32("music_hit", "-f", "lavfi", "-i",
              f"aevalsrc='(sin(2*PI*{f0}*t)*exp(-t*2.4)+0.25*sin(4*PI*{f0}*t)*exp(-t*3.5))*min(t/0.03,1)*0.6':s={SR}:d=2.5")
    t_title = TITLE_AT
    swell_env = f"if(lt(t,{t_title}),-1.9*(1-t/{t_title}),-(t-{t_title})/2)"
    chord_env = f"if(lt(t,{t_title - 0.15}),0,if(lt(t,{t_title + 0.35}),(t-{t_title - 0.15})/0.5,pow(10,-(t-{t_title + 0.35})/3)))"
    graph = (
        f"[0]volume={gv}dB,afade=t=in:d=0.4,afade=t=out:st={n - 0.6}:d=0.6,apad=whole_dur={MUSIC_SECONDS}[v];"
        f"[1]volume={SWELL_DB}dB,volume='pow(10,{swell_env})':eval=frame[s];"
        f"[2]volume={FIFTH_DB}dB[f];[3]volume={OCTAVE_DB}dB[o];"
        f"[f][o]amix=inputs=2:normalize=0,volume='{chord_env}':eval=frame[c];"
        f"[4]volume={HIT_DB}dB,adelay={int((t_title - 0.05) * 1000)}[h];"
        f"[v][s][c][h]amix=inputs=4:normalize=0,atrim=0:{MUSIC_SECONDS},asetpts=N/SR/TB,"
        f"afade=t=out:st={t_title + 0.5}:d=1.4:curve=qsin[m]"
    )
    mixf = f32("music_f32", "-i", vraw, "-i", root, "-i", fifth, "-i", octave, "-i", hit,
               "-filter_complex", graph, "-map", "[m]")
    # a pre-gain level shared by every phrase: peak at -3 dBFS before the relative gains
    ff("-i", mixf, "-af", f"volume={-3.0 - peak(mixf)}dB", "-ar", str(SR), "-ac", "1", wav("music"))


def build_cue(cid):
    """music layer from CUES[cid]: each part levelled to LEVEL_DB, placed, faded; peak at -3 dBFS like build_music."""
    parts = CUES[cid]["parts"]
    if not parts:   # no music: a near-silent bed so the layer still exists (the site schedules it)
        ff("-f", "lavfi", "-i", f"anoisesrc=color=brown:amplitude=0.00005:sample_rate={SR}:duration={MUSIC_SECONDS}",
           "-ar", str(SR), "-ac", "1", wav("music"))
        return
    ins, graph = [], []
    for i, (sid, s0, at, dur, gain, fin, fout) in enumerate(parts):
        raw = f32(f"music_part{i}_raw", "-i", src("music", sid), "-af",
                  f"atrim={s0}:{s0 + dur},asetpts=N/SR/TB,aformat=channel_layouts=mono,aresample={SR}")
        ins += ["-i", raw]
        graph.append(f"[{i}]volume={LEVEL_DB - mean_db(raw) + gain}dB,afade=t=in:d={fin},"
                     f"afade=t=out:st={max(0.0, dur - fout)}:d={fout},adelay={int(at * 1000)},apad=whole_dur={MUSIC_SECONDS}[p{i}]")
    n = len(parts)
    graph.append("".join(f"[p{i}]" for i in range(n)) +
                 f"amix=inputs={n}:normalize=0,atrim=0:{MUSIC_SECONDS},asetpts=N/SR/TB,afade=t=out:st={MUSIC_SECONDS - 0.8}:d=0.8[m]")
    mixf = f32("music_f32", *ins, "-filter_complex", ";".join(graph), "-map", "[m]")
    ff("-i", mixf, "-af", f"volume={-3.0 - peak(mixf)}dB", "-ar", str(SR), "-ac", "1", wav("music"))


def build_any(mid):
    """The music layer for a violin phrase id or a cue id."""
    if mid in CUES:
        build_cue(mid)
    else:
        build_music(mid)


def build_layers(vid=None):
    os.makedirs(WORK, exist_ok=True)
    # reel: the projector's own switch click (onset 0.02 s in the recording) = the press, then its motor
    # spin-up, ducked hard by 2.0 s to a faint bed 44 dB down that carries through the silence beat (2.0-2.5; near-silence, not a dropout). 5 ms fade-in keeps the snap.
    cut("reel", 0.01, 2.5, "afade=t=in:d=0.005,volume='if(lt(t,2.0),pow(10,-2.3*max(t-1.6,0)/0.4),0.0063)':eval=frame,alimiter=limit=0.45:attack=0.5:release=40:level=disabled")
    # lightsoff: the same kind of switch click, for the booth work light going off at 2.0 s (a tick, then nothing)
    cut("lightsoff", 0.01, 0.3, "afade=t=in:d=0.005,afade=t=out:st=0.015:d=0.03,alimiter=limit=0.45:attack=0.5:release=40:level=disabled", source="reel")
    # strike: the heavy switch click and its body, with the low boom under it (one file, boom tail fading by 2.9 s)
    thunk = cut("strike", 2.42, 0.9, "afade=t=out:st=0.5:d=0.4", name="strike_thunk")
    boom = cut("boom", 0.0, 2.9, "lowpass=f=220:poles=2,afade=t=in:d=0.02", name="strike_boom")
    gb = peak(thunk) - BOOM_BELOW_THUNK_DB - peak(boom)
    ff("-i", thunk, "-i", boom, "-filter_complex",
       f"[0]apad=whole_dur=2.9[a];[1]volume={gb}dB[b];[a][b]amix=inputs=2:normalize=0,afade=t=out:st=2.1:d=0.8,alimiter=limit=0.9:level=disabled",
       "-ar", str(SR), "-ac", "1", wav("strike"))
    # hum: a steady stretch, made loopable
    cut("hum", 4.0, 3.4, "highpass=f=40")
    loop_seamless(wav("hum"))
    # whoosh: a soft air pass, peak 0.5 s in (the camera is in the port at ~3.5-3.8 s)
    cut("whoosh", 1.05, 1.2, "highpass=f=120,afade=t=in:d=0.25,afade=t=out:st=0.8:d=0.4")
    # music: the chosen cue (or a violin phrase), 6 s from the seam
    build_any(vid or DEFAULT_VIOLIN)
    # room: generated, very low brown noise with the top rolled off (an empty hall's air)
    ff("-f", "lavfi", "-i", f"anoisesrc=color=brown:amplitude=0.05:sample_rate={SR}:duration=4.4", "-af",
       "lowpass=f=500,highpass=f=30", "-ar", str(SR), "-ac", "1", wav("room"))
    loop_seamless(wav("room"))


def muffle_commands():
    """The site's hum muffle as ffmpeg commands: low-pass cutoff ramps exponentially portIn -> seam (hum-relative time)."""
    t0 = SCHEDULE["whoosh"] - SCHEDULE["hum"]
    t1 = SCHEDULE["music"] - SCHEDULE["hum"]
    steps = 14
    out = []
    for k in range(steps + 1):
        f = HUM_MUFFLE[0] * (HUM_MUFFLE[1] / HUM_MUFFLE[0]) ** (k / steps)
        out.append(f"{t0 + (t1 - t0) * k / steps:.3f} lowpass@mf frequency {f:.1f}")
    return ";".join(out)


def mix_preview(gains_db, path):
    """The 10 s the visitor hears with no hold, from the same SCHEDULE the site uses (hum muffled like the site)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    inputs, parts = [], []
    for i, l in enumerate(LAYERS):
        inputs += ["-stream_loop", "-1"] if l in ("hum", "room") else []
        inputs += ["-i", wav(l)]
        start = SCHEDULE[l]
        f = f"[{i}]atrim=0:{10 - start},asetpts=N/SR/TB,volume={gains_db[l]}dB"
        if l == "hum":
            f += f",asendcmd=c='{muffle_commands()}',lowpass@mf=f={HUM_MUFFLE[0]:.0f}"
            f += f",afade=t=out:st={HUM_UNTIL - start - 1.5}:d=1.5"
        if l == "room":
            f += ",afade=t=in:d=1.5"
        f += f",adelay={int(start * 1000)}[l{i}]"
        parts.append(f)
    graph = ";".join(parts) + ";" + "".join(f"[l{i}]" for i in range(len(LAYERS))) + \
        f"amix=inputs={len(LAYERS)}:normalize=0,apad=whole_dur=10,atrim=0:10"
    ff(*inputs, "-filter_complex", graph, "-ar", str(SR), "-ac", "1", path)


def solve_mix(path):
    """Write the 10 s mix at TARGET_LUFS with no layer or mix peak over PEAK_MAX; returns the per-layer gains (dB)."""
    mix_preview(GAIN_DB, path)
    shift = TARGET_LUFS - loudness(path)
    gains = {l: g + shift for l, g in GAIN_DB.items()}
    # no layer louder than PEAK_MAX on its own
    for l in LAYERS:
        gains[l] = min(gains[l], PEAK_MAX - peak(wav(l)))
    mix_preview(gains, path)
    # and the mix (where the reel's click and the strike peak): pull everything down together if needed
    over = peak(path) - PEAK_MAX
    if over > 0:
        gains = {l: g - over for l, g in gains.items()}
        mix_preview(gains, path)
    # the two transients (reel click, strike) set that peak and can leave the mix quieter than the target:
    # lift the bed (hum, whoosh, music, room) toward it while the mix stays under PEAK_MAX
    bed = ("hum", "whoosh", "music", "room")
    for _ in range(4):
        err = TARGET_LUFS - loudness(path)
        if err < 0.25:
            break
        trial = {l: (min(g + err, PEAK_MAX - peak(wav(l))) if l in bed else g) for l, g in gains.items()}
        mix_preview(trial, path)
        if peak(path) > PEAK_MAX:
            mix_preview(gains, path)
            break
        gains = trial
    return gains


def audition():
    """One 10 s mix per violin phrase, each levelled exactly like the real build. Returns {id: measurements}."""
    os.makedirs(AUDITION_DIR, exist_ok=True)
    report = {}
    for vid in AUDITION:
        build_any(vid)
        p = os.path.join(AUDITION_DIR, f"mix-{vid}.wav")
        solve_mix(p)
        report[vid] = {"lufs": round(loudness(p), 2), "peak_db": peak(p),
                       "silence_beat_db": round(rms_db(p, 2.05, 2.45), 1), "before_db": round(rms_db(p, 0.3, 1.8), 1)}
    return report


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    vid = DEFAULT_MUSIC
    if "--violin" in argv:
        vid = argv[argv.index("--violin") + 1]
        assert vid in VIOLINS or vid in CUES, (vid, list(VIOLINS), list(CUES))
    build_layers(vid)
    report = audition() if "--audition" in argv else None
    if report:
        build_any(vid)        # audition left the last phrase in place: put the chosen one back
    gains = solve_mix(PREVIEW)
    os.makedirs(PUBLIC, exist_ok=True)
    for l in LAYERS:
        base = os.path.join(PUBLIC, l)
        ff("-i", wav(l), "-af", f"volume={gains[l]}dB", "-c:a", "aac", "-b:a", "96k", base + ".m4a")
        ff("-i", wav(l), "-af", f"volume={gains[l]}dB", "-c:a", "libvorbis", "-q:a", "4", base + ".ogg")
    sizes = {l: os.path.getsize(os.path.join(PUBLIC, l + ".m4a")) for l in LAYERS}
    summary = {"music": vid, "lufs": round(loudness(PREVIEW), 2), "peak_db": peak(PREVIEW),
               "silence_beat_db": round(rms_db(PREVIEW, 2.05, 2.45), 1), "before_db": round(rms_db(PREVIEW, 0.3, 1.8), 1),
               "gains_db": {k: round(v, 2) for k, v in gains.items()},
               "sizes": sizes, "m4a_total": sum(sizes.values())}
    if report:
        summary["audition"] = report
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
