"""Fetch the opening-sound-v2 sources from Freesound (plan 2026-12-06 Task 1).

python art/opening/fetch_sounds.py  ->  art/opening/raw/<key>/<id>.ogg (the HQ OGG preview)

Every id is checked against the API `license` field and skipped unless it is CC0 ("publicdomain/zero").
The token is read from the FREESOUND_API_KEY environment variable (on Windows also from the user
environment) and is never printed or written anywhere. Downloaded audio is untrusted data: nothing here
reads it, only ffmpeg/ffprobe do later.
"""
import json
import os
import subprocess
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
API = "https://freesound.org/apiv2/sounds/"

# key -> Freesound ids. Picks and rejects, with reasons, are in the ledger
# (.superpowers/sdd/2026-12-06-opening-sound/progress.md); the credits are in SOUNDS.md and CREDITS.md.
SOURCES = {
    "violin": [377258, 429671, 448198],   # the three audition phrases (a real violin each)
    "swell": [238904],                    # warm sustained strings pad (G / C / D), shaped into the swell
    "boom": [150550],                     # low tuned boom with a long tail
    "whoosh": [521043],                   # soft air pass
    # exciting cues (2026-12-06): the site uses 500656 + 592096 ("fanfare"); the rest are the other auditions
    "music": [592096, 500656, 360740, 812468, 427803],
}


def token():
    t = os.environ.get("FREESOUND_API_KEY", "").strip()
    if not t and os.name == "nt":
        r = subprocess.run(["powershell", "-NoProfile", "-Command",
                            "[Environment]::GetEnvironmentVariable('FREESOUND_API_KEY','User')"],
                           capture_output=True, text=True)
        t = r.stdout.strip()
    if not t:
        sys.exit("FREESOUND_API_KEY is not set")
    return t


def meta(sid, tok):
    with urllib.request.urlopen(f"{API}{sid}/?fields=id,name,username,license,previews&token={tok}") as r:
        return json.load(r)


def fetch(key, sid, tok):
    """Download one preview; returns True when the file is in place, False when skipped (not CC0)."""
    m = meta(sid, tok)
    if "publicdomain/zero" not in m["license"]:
        print(f"skip {key}/{sid}: licence is {m['license']}, not CC0")
        return False
    dest = os.path.join(RAW, key, f"{sid}.ogg")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with urllib.request.urlopen(m["previews"]["preview-hq-ogg"]) as r, open(dest, "wb") as f:
        f.write(r.read())
    print(f"ok   {key}/{sid}  {m['username']} - {m['name']}  ({os.path.getsize(dest)} bytes)")
    return True


def main():
    tok = token()
    ok = all([fetch(k, i, tok) for k, ids in SOURCES.items() for i in ids])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
