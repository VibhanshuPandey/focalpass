import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import harness  # noqa: E402
from build_all import REVIEW, main  # noqa: E402
from common import ART  # noqa: E402

S = main(rebuild_tiles=False)


def test_build_all_from_empty():
    assert S["qa_pass"], S["qa_errors"]
    assert S["budgets_met"], S["budgets"]
    for n in ("seat_standard", "seat_recliner_upright", "seat_recliner_reclined", "hall_kit"):
        p = os.path.join(REVIEW, f"{n}.png")
        assert os.path.isfile(p) and os.path.getsize(p) > 10_000, p


harness.run(globals())
