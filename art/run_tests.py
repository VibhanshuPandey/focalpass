"""Host runner: python art/run_tests.py [filter] runs each art/tests/test_*.py inside headless Blender."""
import glob
import os
import subprocess
import sys

DEFAULT_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
from layout_export import ensure_layout  # noqa: E402




def main():
    exe = os.environ.get("BLENDER_EXE", DEFAULT_EXE)
    flt = sys.argv[1] if len(sys.argv) > 1 else ""
    files = sorted(f for f in glob.glob(os.path.join(ROOT, "tests", "test_*.py")) if flt in os.path.basename(f))
    if not files:
        print(f"no tests match {flt!r}")
        return 1
    ensure_layout()
    bad = []
    for f in files:
        print(f"== {os.path.basename(f)}", flush=True)
        # start from an EMPTY scene: the factory startup Cube sits at the origin and would occlude bakes
        r = subprocess.run([exe, "-b", "--factory-startup", "--python-exit-code", "1",
                            "--python-expr", "import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)", "-P", f],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        lines = [ln for ln in (r.stdout + r.stderr).splitlines()
                 if ln.startswith(("PASS", "FAIL", "Traceback", "  ", "Error", "ModuleNotFound", "AssertionError"))
                 or "passed" in ln or "Error" in ln]
        print("\n".join(lines))
        if r.returncode != 0:
            bad.append(os.path.basename(f))
    print("FAILED: " + ", ".join(bad) if bad else "ALL PASS")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
