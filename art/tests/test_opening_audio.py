"""Opening sound layers (plan Task 4). Runs in Blender's Python via art/run_tests.py, but needs only ffmpeg."""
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
    assert d["strike"] <= 1.0, d
    assert 2.0 <= d["hum"] <= 4.0, d
    assert 5.5 <= d["note"] <= 6.2, d
    assert d["room"] >= 3.5, d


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
    assert set(FS.SOURCES) == {"violin", "swell", "boom", "whoosh"}, FS.SOURCES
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
    for l in ("reel", "strike", "hum", "note"):
        name = sorted(os.listdir(os.path.join(A.RAW, l)))[0]
        sid = os.path.splitext(name)[0].replace("bigsoundbank-", "")
        assert sid in credits, (l, sid)
    assert credits.count("CC0") >= 5


harness.run(globals())
