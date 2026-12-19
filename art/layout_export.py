"""Keeps art/out/layout/<venue>.json fresh: re-runs `pnpm export:layout` when the export is missing or
older than anything it is made from. Used by art/run_tests.py and art/inspect_seats.py."""
import glob
import os
import subprocess

ART = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(ART)
LAYOUT = os.path.join(ART, "out", "layout", "grand-cinema.json")


def ensure_layout():
    srcs = [os.path.join(REPO, "src", "venue", "venues", "grand-cinema.json"),
            os.path.join(REPO, "scripts", "export-layout.ts"),
            os.path.join(REPO, "public", "models", "kit", "manifest.json")]
    srcs += glob.glob(os.path.join(REPO, "src", "venue", "*.ts"))
    newest = max(os.path.getmtime(p) for p in srcs if os.path.exists(p))
    if os.path.exists(LAYOUT) and os.path.getmtime(LAYOUT) >= newest:
        return
    print("== pnpm export:layout (layout export missing or stale)", flush=True)
    subprocess.run("pnpm export:layout", cwd=REPO, shell=True, check=True)
