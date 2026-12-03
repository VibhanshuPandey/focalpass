"""Sound layers for the opening (spec 2026-12-03, plan Task 4). Host Python + ffmpeg, no Blender.

python art/opening/build_audio.py  ->  public/opening/audio/{clack,reel,strike,hum,note,room}.{m4a,ogg}
                                       art/out/opening/mix-preview.wav (the 10 s mix as the site schedules it)

Sources are CC0 downloads in art/opening/raw/<layer>/ (git-ignored; URLs and licences in SOUNDS.md).
Room tone is generated (filtered brown noise). Levels: each layer gets a relative gain, then one common
gain brings the 10 s mix to TARGET_LUFS (quieter than broadcast: a web page should not shout).
"""
import array
import json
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
LAYERS = ["clack", "reel", "strike", "hum", "note", "room"]
# seconds after the press, and the relative level of each layer (dB) - mirrors src/opening/audio.ts SCHEDULE
SCHEDULE = {"clack": 0.0, "reel": 0.0, "strike": 2.3, "hum": 2.3, "note": 3.0, "room": 3.0}
HUM_UNTIL = 5.0          # projector noise falls away into the room during the ride
GAIN_DB = {"clack": -2.0, "reel": -6.0, "strike": -3.0, "hum": -12.0, "note": -4.0, "room": -14.0}


def ff(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def src(layer):
    d = os.path.join(RAW, layer)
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


def cut(layer, start, dur, extra=""):
    """Mono 48 kHz 16-bit slice of a source with short fades, plus an optional filter chain."""
    chain = f"atrim={start}:{start + dur},asetpts=N/SR/TB,aformat=sample_fmts=s16:channel_layouts=mono,aresample={SR}"
    if extra:
        chain += "," + extra
    out = wav(layer)
    ff("-i", src(layer), "-af", chain, "-ar", str(SR), "-ac", "1", out)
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


def build_layers():
    os.makedirs(WORK, exist_ok=True)
    # clack: the heaviest latch thud in the long recording, with the short clang under it for the metal edge
    cut("clack", 29.62, 0.7, "afade=t=out:st=0.35:d=0.35")
    clang = os.path.join(WORK, "clang.wav")
    ff("-i", os.path.join(RAW, "clack_alt", os.listdir(os.path.join(RAW, "clack_alt"))[0]), "-af",
       "aformat=sample_fmts=s16:channel_layouts=mono,aresample=48000,volume=-9dB,afade=t=out:st=0.25:d=0.3", "-ar", str(SR), "-ac", "1", clang)
    ff("-i", wav("clack"), "-i", clang, "-filter_complex", "amix=inputs=2:normalize=0:duration=first", "-ar", str(SR), "-ac", "1", wav("clack_mix"))
    os.replace(wav("clack_mix"), wav("clack"))
    # reel: the projector's own motor spin-up (after its switch click), gone by 2.0 s: the silence beat
    cut("reel", 0.30, 2.0, "afade=t=in:d=0.08,afade=t=out:st=1.6:d=0.4")
    # strike: the heavy switch click and its body
    cut("strike", 2.42, 0.9, "afade=t=out:st=0.5:d=0.4")
    # hum: a steady stretch, made loopable
    cut("hum", 4.0, 3.4, "highpass=f=40")
    loop_seamless(wav("hum"))
    # note: the cello's held stretch looped to 5 s (rising), then a soft fifth and octave join for the
    # closing chord, all fading by 7 s (= 10 s after the press)
    sustain = cut("note", 0.35, 1.9)
    loop_seamless(sustain, 0.5)
    held = read(sustain)
    seg = array.array("h")
    while len(seg) < int(7.0 * SR):
        seg.extend(held)
    seg = seg[: int(7.0 * SR)]
    write(wav("note_base"), seg)
    ff("-i", wav("note_base"), "-af", f"asetrate={SR}*1.5,aresample={SR},atempo=0.6667,volume=-13dB", "-ar", str(SR), wav("note_fifth"))
    ff("-i", wav("note_base"), "-af", f"asetrate={SR}*2,aresample={SR},atempo=0.5,volume=-16dB", "-ar", str(SR), wav("note_octave"))
    ff("-i", wav("note_base"), "-i", wav("note_fifth"), "-i", wav("note_octave"), "-filter_complex",
       "[1]atrim=0:2,asetpts=N/SR/TB,adelay=5000,afade=t=in:st=5:d=0.8[f];"
       "[2]atrim=0:2,asetpts=N/SR/TB,adelay=5000,afade=t=in:st=5:d=1.0[o];"
       "[0][f][o]amix=inputs=3:normalize=0:duration=first,"
       "volume='if(lt(t,4.5),0.12+0.88*t/4.5,1)':eval=frame,afade=t=out:st=5.6:d=1.4",
       "-ar", str(SR), "-ac", "1", wav("note"))
    # room: generated, very low brown noise with the top rolled off (an empty hall's air)
    ff("-f", "lavfi", "-i", f"anoisesrc=color=brown:amplitude=0.05:sample_rate={SR}:duration=4.4", "-af",
       "lowpass=f=500,highpass=f=30", "-ar", str(SR), "-ac", "1", wav("room"))
    loop_seamless(wav("room"))


def mix_preview(gains_db, path):
    """The 10 s the visitor hears with no hold, from the same SCHEDULE the site uses."""
    inputs, parts = [], []
    for i, l in enumerate(LAYERS):
        inputs += ["-stream_loop", "-1"] if l in ("hum", "room") else []
        inputs += ["-i", wav(l)]
        start = SCHEDULE[l]
        f = f"[{i}]atrim=0:{10 - start},asetpts=N/SR/TB,volume={gains_db[l]}dB"
        if l == "hum":
            f += f",afade=t=out:st={HUM_UNTIL - start - 1.5}:d=1.5"
        if l == "room":
            f += ",afade=t=in:d=1.5"
        f += f",adelay={int(start * 1000)}[l{i}]"
        parts.append(f)
    graph = ";".join(parts) + ";" + "".join(f"[l{i}]" for i in range(len(LAYERS))) + \
        f"amix=inputs={len(LAYERS)}:normalize=0,apad=whole_dur=10,atrim=0:10"
    ff(*inputs, "-filter_complex", graph, "-ar", str(SR), "-ac", "1", path)


def peak(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    return float(re.search(r"max_volume: (-?[\d.]+)", r.stderr).group(1))


def loudness(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True)
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1])


def main():
    build_layers()
    prev = os.path.join(ART, "out", "opening", "mix-preview.wav")
    mix_preview(GAIN_DB, prev)
    shift = TARGET_LUFS - loudness(prev)
    gains = {l: g + shift for l, g in GAIN_DB.items()}
    # no layer louder than PEAK_MAX on its own
    for l in LAYERS:
        gains[l] = min(gains[l], PEAK_MAX - peak(wav(l)))
    mix_preview(gains, prev)
    # and the mix (where the clack and the reel start together): pull everything down together if needed
    over = peak(prev) - PEAK_MAX
    if over > 0:
        gains = {l: g - over for l, g in gains.items()}
        mix_preview(gains, prev)
    os.makedirs(PUBLIC, exist_ok=True)
    for l in LAYERS:
        base = os.path.join(PUBLIC, l)
        ff("-i", wav(l), "-af", f"volume={gains[l]}dB", "-c:a", "aac", "-b:a", "96k", base + ".m4a")
        ff("-i", wav(l), "-af", f"volume={gains[l]}dB", "-c:a", "libvorbis", "-q:a", "4", base + ".ogg")
    summary = {"lufs": round(loudness(prev), 2), "gains_db": {k: round(v, 2) for k, v in gains.items()},
               "sizes": {l: os.path.getsize(os.path.join(PUBLIC, l + ".m4a")) for l in LAYERS}}
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
