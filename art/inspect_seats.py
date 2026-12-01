"""Seat inspector CLI (`pnpm inspect`): every seat, or --seat <id> (repeatable), --render for full-size
seat-view PNGs, --no-lighting to skip the lighting renders. Writes art/out/inspector/<venue>/<seat>.json,
summary.json and summary.csv (full runs). Runs headless Blender; the layout export is refreshed first."""
import os
import subprocess
import sys

ART = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ART)
from layout_export import ensure_layout  # noqa: E402

DEFAULT_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"


def main(argv):
    ensure_layout()
    exe = os.environ.get("BLENDER_EXE", DEFAULT_EXE)
    script = os.path.join(ART, "inspector", "blender_inspect.py")
    r = subprocess.run([exe, "-b", "--factory-startup", "--python-exit-code", "1", "-P", script, "--", *argv])
    return r.returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
