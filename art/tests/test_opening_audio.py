"""Opening sound layers (plan Task 4). Runs in Blender's Python via art/run_tests.py, but needs only ffmpeg."""
import math
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "opening"))
sys.path.insert(0, HERE)
import harness  # noqa: E402
import build_audio as A  # noqa: E402
import fetch_sounds as FS  # noqa: E402

REPO = A.REPO
PUB = A.PUBLIC
PREVIEW = os.path.join(A.ART, "out", "opening", "mix-preview.wav")


def _probe(path, af):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", af, "-f", "null", "-"], capture_output=True, text=True)
    return r.stderr


def _dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(r.stdout.strip())


def _peak(path):
    return float(re.search(r"max_volume: (-?[\d.]+)", _probe(path, "volumedetect")).group(1))


def test_every_layer_exists_in_both_formats():
    for l in A.LAYERS:
        for ext in (".m4a", ".ogg"):
            assert os.path.exists(os.path.join(PUB, l + ext)), (l, ext)


def test_durations():
    d = {l: _dur(os.path.join(PUB, l + ".m4a")) for l in A.LAYERS}
    assert 2.4 <= d["reel"] <= 2.6, d
    assert d["lightsoff"] <= 0.4, d
    assert d["strike"] <= 3.0, d
    assert d["whoosh"] <= 1.2, d
    assert 2.0 <= d["hum"] <= 4.0, d
    assert 5.9 <= d["music"] <= 6.1, d
    assert d["room"] >= 3.5, d
    assert "note" not in A.LAYERS


def test_layers_and_schedule_follow_the_plan():
    assert A.LAYERS == ["reel", "lightsoff", "strike", "hum", "whoosh", "music", "room"], A.LAYERS
    assert A.SCHEDULE == {"reel": 0.0, "lightsoff": 2.0, "strike": 2.5, "hum": 2.5, "whoosh": 3.3, "music": 4.0, "room": 4.0}, A.SCHEDULE
    assert A.DEFAULT_VIOLIN in A.VIOLINS and len(A.VIOLINS) >= 3, list(A.VIOLINS)
    assert A.DEFAULT_MUSIC in A.CUES and A.CUES[A.DEFAULT_MUSIC]["parts"], A.DEFAULT_MUSIC   # owner picked "fanfare" 2026-12-06
    for cid, c in A.CUES.items():
        for part in c["parts"]:
            sid, s0, at, dur = part[:4]
            assert sid in FS.SOURCES["music"] and at + dur <= A.MUSIC_SECONDS + 1e-9, (cid, part)
    for vid, v in A.VIOLINS.items():
        assert {"source", "start", "dur", "shift", "gain"} <= set(v), (vid, v)


def _beats():
    """BEATS from src/opening/timeline.ts: the single source of the picture's beat times."""
    text = open(os.path.join(REPO, "src", "opening", "timeline.ts"), encoding="utf-8").read()
    body = re.search(r"export const BEATS = \{([^}]*)\}", text).group(1)
    return {k: float(v) for k, v in re.findall(r"(\w+):\s*([\d.]+)", body)}


def test_schedule_mirrors_the_beats():
    b = _beats()
    want = {"reel": 0.0, "lightsoff": b["lightsOff"], "strike": b["strike"], "hum": b["strike"],
            "whoosh": b["portIn"], "music": b["seam"], "room": b["seam"]}
    assert A.SCHEDULE == want, (A.SCHEDULE, want)
    # The site side (src/opening/audio.ts) is compared once Task 4 has moved it to the new layers: until then it
    # still schedules the old cello 'note', so this half is deliberately gated, not skipped silently.
    ts = open(os.path.join(REPO, "src", "opening", "audio.ts"), encoding="utf-8").read()
    if "whoosh" in ts:
        body = re.search(r"SCHEDULE[^=]*=\s*\{([^}]*)\}", ts).group(1)
        site = {}
        for k, v in re.findall(r"(\w+):\s*([\w.]+)", body):
            site[k] = b[v.split(".")[1]] if v.startswith("BEATS.") else float(v)
        assert site == A.SCHEDULE, (site, A.SCHEDULE)


def _rms_db(path, a, b):
    s = A.read(path)
    seg = s[int(a * A.SR): int(b * A.SR)]
    ms = sum(x * x for x in seg) / max(len(seg), 1)
    return 10 * math.log10(max(ms, 1e-3) / (32768.0 ** 2))


def test_music_builds_to_the_title():
    m = A.wav("music")
    start, peak, end = _rms_db(m, 0.0, 1.0), _rms_db(m, 3.6, 4.4), _rms_db(m, 5.8, 6.0)
    assert peak - start >= 20 * math.log10(1.5), (start, peak)       # RMS ratio >= 1.5
    assert end - peak <= -20.0, (peak, end)                          # RMS ratio < 0.1 by the end


def test_silence_beat():
    quiet, before = _rms_db(PREVIEW, 2.05, 2.45), _rms_db(PREVIEW, 0.3, 1.8)
    assert before - quiet >= 20.0, (before, quiet)
    assert quiet > -80.0, quiet      # a faint bed, not digital silence (that reads as an audio dropout)


def test_whoosh_peaks_half_a_second_in():
    s = A.read(A.wav("whoosh"))
    step = int(0.05 * A.SR)
    env = [max(abs(x) for x in s[i:i + step]) for i in range(0, len(s) - step, step)]
    t_peak = env.index(max(env)) * 0.05
    assert 0.3 <= t_peak <= 0.8, t_peak


def test_audition_mixes_exist():
    d = os.path.join(A.ART, "out", "opening", "audition")
    for vid in A.AUDITION:
        p = os.path.join(d, f"mix-{vid}.wav")
        assert os.path.exists(p), p
        assert abs(_dur(p) - 10.0) <= 0.05, (vid, _dur(p))
        lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", _probe(p, "ebur128"))[-1])
        assert abs(lufs - A.TARGET_LUFS) <= 1.0, (vid, lufs)
        assert _peak(p) <= -1.0, (vid, _peak(p))


def test_mix_loudness_and_peaks():
    lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", _probe(PREVIEW, "ebur128"))[-1])
    assert abs(lufs - A.TARGET_LUFS) <= 1.0, lufs
    assert _peak(PREVIEW) <= -1.0, _peak(PREVIEW)
    for l in A.LAYERS:
        assert _peak(os.path.join(PUB, l + ".m4a")) <= -1.0, l


def test_loops_have_no_click_at_the_seam():
    for l in ("hum", "room"):
        s = A.read(A.wav(l))
        jump = abs(s[0] - s[-1])
        typical = sorted(abs(s[i] - s[i - 1]) for i in range(1, len(s), 7))[int(len(s) / 7 * 0.99)]
        assert jump <= max(typical * 2, 200), (l, jump, typical)


def test_lightsoff_is_a_click():
    s = A.read(A.wav("lightsoff"))
    head = max(abs(x) for x in s[: int(0.06 * A.SR)])
    tail = max(abs(x) for x in s[int(0.2 * A.SR):]) if len(s) > int(0.2 * A.SR) else 0
    assert head >= 3 * max(tail, 1), (head, tail)


def test_reel_starts_with_click():
    s = A.read(A.wav("reel"))
    head = max(abs(x) for x in s[: int(0.15 * A.SR)])
    body = sorted(abs(x) for x in s[int(0.5 * A.SR): int(1.5 * A.SR)])[-int(0.01 * A.SR)]
    assert head >= body * 1.5, (head, body)    # a transient louder than the running motor


def test_new_sources_are_cc0_and_credited():
    sounds = open(os.path.join(A.HERE, "SOUNDS.md"), encoding="utf-8").read()
    credits = open(os.path.join(A.HERE, "CREDITS.md"), encoding="utf-8").read()
    assert set(FS.SOURCES) == {"violin", "swell", "boom", "whoosh", "music"}, FS.SOURCES
    for key, ids in FS.SOURCES.items():
        assert ids, key
        for sid in ids:
            assert str(sid) in credits, ("CREDITS.md", key, sid)
            row = [ln for ln in sounds.splitlines() if f"/{sid}/" in ln]
            assert row, ("SOUNDS.md", key, sid)
            assert "CC0" in row[0], ("SOUNDS.md row not CC0", key, sid)
            assert os.path.exists(os.path.join(A.RAW, key, f"{sid}.ogg")), ("not fetched", key, sid)


def test_every_source_is_credited():
    credits = open(os.path.join(A.HERE, "SOUNDS.md"), encoding="utf-8").read()
    for l in ("reel", "strike", "hum"):
        name = sorted(os.listdir(os.path.join(A.RAW, l)))[0]
        sid = os.path.splitext(name)[0].replace("bigsoundbank-", "")
        assert sid in credits, (l, sid)
    assert credits.count("CC0") >= 5


harness.run(globals())
