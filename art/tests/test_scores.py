"""Seat scores (pure Python). Runs in Blender via art/run_tests.py, or: python art/tests/test_scores.py"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "inspector"))
sys.path.insert(0, HERE)

import harness  # noqa: E402
import geometry as g  # noqa: E402
import scores as sc  # noqa: E402

LAY = json.load(open(os.path.join(HERE, "..", "out", "layout", "grand-cinema.json")))
VENUE = os.path.join(HERE, "..", "..", "src", "venue", "venues", "grand-cinema.json")
KIT = {"tip_reach": 0.86, "back_reach": 0.7966}
REPORTS = [g.seat_report(LAY, s["id"], KIT) for s in LAY["seats"]]


def _report(seat, c, v, h, o, category="gold", flags=()):
    return {"seat": seat, "category": category, "flags": list(flags),
            "checks": {"c_value": {"value": c}, "vertical_angle": {"value": v},
                       "horizontal_angle": {"value": h}, "off_centre": {"value": o}}}


def test_weights_sum_to_one():
    assert abs(sum(sc.WEIGHTS.values()) - 1.0) < 1e-12, sc.WEIGHTS


def test_perfect_report_scores_100_and_the_parts_follow_the_plan():
    assert sc.score(_report("x", 120, 25, 45, 0)) == 100
    assert sc.score(_report("x", None, 20, 45, 0)) == 100      # nobody in front
    assert sc.part_c(60) == 60 and sc.part_c(0) == 0 and sc.part_c(-5) == 0 and sc.part_c(200) == 100
    assert sc.part_vertical(45) == 0 and sc.part_vertical(35) == 50
    assert sc.part_horizontal(20) == 0 and sc.part_horizontal(80) == 0 and sc.part_horizontal(62.5) == 50
    assert sc.part_off_centre(40) == 0 and sc.part_off_centre(20) == 50


def test_f9_scores_below_the_best_gold_seat():
    by = {r["seat"]: sc.score(r) for r in REPORTS}
    best_gold = max(v for r, v in zip(REPORTS, by.values()) if r["category"] == "gold")
    assert by["stalls-F-9"] < best_gold, (by["stalls-F-9"], best_gold)


def test_equal_scores_share_a_rank():
    reps = [_report("a", 90, 20, 45, 5), _report("b", 90, 20, 45, 5), _report("c", 10, 40, 70, 30)]
    out = sc.rank(reps)
    assert out["a"]["rankInVenue"] == out["b"]["rankInVenue"] == 1 and out["c"]["rankInVenue"] == 3, out
    assert out["a"]["rankInCategory"] == 1 == out["b"]["rankInCategory"]


def test_write_scores_shape_and_hash():
    s = sc.write_scores(REPORTS, VENUE, out_path=None, layout=LAY)
    assert s["venue"] == "grand-cinema" and len(s["venueHash"]) == 40 and len(s["layoutHash"]) == 40 and "40%" in s["formula"]
    assert sc._r4(0.00005) == 0.0001 and sc._r4(-0.00005) == 0.0 and sc._r4(1.23456) == 1.2346
    assert set(s["seats"]) == {x["id"] for x in LAY["seats"]}
    one = s["seats"]["stalls-F-9"]
    assert set(one) == {"score", "rankInCategory", "rankInVenue", "category", "flags"} and "too close" in one["flags"]
    # canonical JSON: sorted keys, integral floats as ints (JavaScript prints 1.0 as 1)
    assert sc.canonical({"b": 1.0, "a": [0.5, "x"]}) == '{"a":[0.5,"x"],"b":1}'


harness.run(globals())
