"""Tiny test harness for Blender-side tests: run(globals()) runs every test_* function."""
import sys
import traceback


def run(ns):
    failed = 0
    names = sorted(k for k, v in ns.items() if k.startswith("test_") and callable(v))
    for name in names:
        try:
            ns[name]()
            print(f"PASS {name}")
        except Exception:
            failed += 1
            print(f"FAIL {name}")
            traceback.print_exc()
    print(f"{len(names) - failed}/{len(names)} passed")
    sys.stdout.flush()
    if failed:
        sys.exit(1)
