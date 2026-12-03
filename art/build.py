"""Host wrapper: python art/build.py -> runs art/kit/build_all.py in headless Blender and prints the
summary JSON. Exit code 1 if QA or a budget fails. Blender path: env BLENDER_EXE or the default."""
import json
import os
import subprocess
import sys

DEFAULT_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
ROOT = os.path.dirname(os.path.abspath(__file__))


def main():
    exe = os.environ.get("BLENDER_EXE", DEFAULT_EXE)
    picture = "--picture" in sys.argv
    opening = "--opening" in sys.argv
    script = os.path.join(ROOT, "screen", "build_picture.py") if picture else os.path.join(ROOT, "kit", "build_all.py")
    extra = []
    if opening:
        from layout_export import ensure_layout
        ensure_layout()
        script = os.path.join(ROOT, "opening", "build_opening.py")
        extra = ["--python-expr", "import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)"]
    r = subprocess.run([exe, "-b", "--factory-startup", "--python-exit-code", "1", *extra, "-P", script, "--", "--opening-main"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    line = next((ln for ln in r.stdout.splitlines() if ln.startswith("@@SUMMARY ")), None)
    if line is None:
        print(r.stdout[-4000:], r.stderr[-4000:])
        return 1
    print(json.dumps(json.loads(line[len("@@SUMMARY "):]), indent=2))
    return r.returncode


if __name__ == "__main__":
    sys.exit(main())
