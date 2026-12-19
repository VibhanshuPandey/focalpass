"""Seat inspector CLI (`pnpm inspect`): every seat, or --seat <id> (repeatable), --render for full-size
seat-view PNGs, --no-lighting to skip the lighting renders. Writes art/out/inspector/<venue>/<seat>.json,
summary.json and summary.csv (full runs), and src/venue/scores/<venue>.json from the full run.
--scores-only rewrites the scores file from the last summary without Blender. Runs headless Blender; the layout export is refreshed first."""
import os
import subprocess
import sys

ART = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ART)
from layout_export import ensure_layout  # noqa: E402

DEFAULT_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"


def scores_only():
    """Rewrite src/venue/scores/<venue>.json from the last full run's summary (no Blender)."""
    import json
    sys.path.insert(0, os.path.join(ART, "inspector"))
    import scores
    ensure_layout()
    summ = json.load(open(os.path.join(ART, "out", "inspector", "grand-cinema", "summary.json")))
    lay = json.load(open(os.path.join(ART, "out", "layout", f"{summ['venue']}.json")))
    repo = os.path.dirname(ART)
    scores.write_scores(summ["reports"], os.path.join(repo, "src", "venue", "venues", f"{summ['venue']}.json"),
                        os.path.join(repo, "src", "venue", "scores", f"{summ['venue']}.json"), layout=lay)
    print(f"wrote scores for {summ['seats']} seats from the last summary")
    return 0


def main(argv):
    if "--scores-only" in argv:
        return scores_only()
    ensure_layout()
    exe = os.environ.get("BLENDER_EXE", DEFAULT_EXE)
    script = os.path.join(ART, "inspector", "blender_inspect.py")
    r = subprocess.run([exe, "-b", "--factory-startup", "--python-exit-code", "1", "-P", script, "--", *argv])
    return r.returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
