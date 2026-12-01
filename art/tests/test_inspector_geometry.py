"""Pure-Python inspector geometry. Runs in Blender (art/run_tests.py) and in plain Python:
python art/tests/test_inspector_geometry.py"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "inspector"))
sys.path.insert(0, HERE)

import harness  # noqa: E402
import geometry as g  # noqa: E402

LAYOUT = os.path.join(HERE, "..", "out", "layout", "grand-cinema.json")
LAY = json.load(open(LAYOUT))
KIT = {"tip_reach": 1.0, "back_reach": 0.35}


def _screen(bottom=1.2, top=8.0, half_width=8.0, radius=1e9):
    return {"curveRadius": radius, "formats": {"scope": {"bottom": bottom, "top": top, "width": 2 * half_width}}}


def test_c_value_known_two_row_case():
    # screen bottom at 1.2 m on the z = 0 line; viewer eye 3.0 m high, 10 m back; the head in front
    # (eye 2.55 m, 9 m back) tops out at 2.67 m; the sightline is at 2.82 m there -> C = 150 mm
    c = g.c_value((0, 3.0, 10.0), (0, 2.55, 9.0), (0, 1.2, 0))
    assert abs(c - 150.0) < 1e-6, c


def test_angles_on_a_flat_screen():
    s = _screen(bottom=1.0, top=5.0, half_width=4.0)
    eye = (0, 1.0, 4.0)
    assert abs(g.vertical_angle(eye, s, "scope") - 45.0) < 1e-6
    assert abs(g.horizontal_angle(eye, s, "scope") - 90.0) < 1e-6
    assert abs(g.off_centre((4.0, 1.0, 4.0)) - 45.0) < 1e-6
    assert abs(g.off_centre((0.0, 1.0, 4.0))) < 1e-9


def test_footrest_walkway_to_the_seat_in_front_and_the_platform_edge():
    seat = {"position": [0, 0.51, 11.4], "rotationY": 3.14159265}
    front = {"position": [0, 0.0, 10.0], "rotationY": 3.14159265}
    # 1.4 m apart: 1.4 - 1.0 tip - 0.35 back = 0.05 m; the platform edge 0.95 m ahead does not bind
    assert abs(g.footrest_walkway(seat, front, KIT, edge=1.5) - 0.05) < 1e-6
    assert abs(g.footrest_walkway(seat, None, KIT, edge=1.5) - 0.5) < 1e-6


def test_f9_is_too_close_and_flagged():
    r = g.seat_report(LAY, "stalls-F-9", KIT)
    h = r["upright"]["horizontal_deg"]["scope"]
    # plan said 70-75 deg (flat-screen estimate, 2 atan(8 / 11) = 72); the screen curves toward the
    # audience (edges 1.44 m nearer), so F9 really sees 78 deg
    assert 76 <= h <= 80, h
    assert r["checks"]["horizontal_angle"]["flag"] == "too close"
    assert "too close" in r["flags"]


def test_recliner_reports_upright_and_reclined_scores_use_upright():
    sid = next(s["id"] for s in LAY["seats"] if s["row"] == "L" and s["number"] == 5)
    r = g.seat_report(LAY, sid, KIT)
    assert r["upright"] and r["reclined"], r
    assert r["reclined"]["eye"] != r["upright"]["eye"]
    assert r["score_input"] == "upright"
    assert r["checks"]["footrest_walkway"]["value"] is not None


def test_wheelchair_space_is_inspected_at_its_eye_point():
    a1 = next(s for s in LAY["seats"] if s["id"] == "stalls-A-1")
    assert a1["access"] == "wheelchair"
    r = g.seat_report(LAY, "stalls-A-1", KIT)
    assert r["kind"] == "wheelchair" and r["reclined"] is None
    assert r["upright"]["eye"] == a1["eye"]
    assert r["checks"]["footrest_walkway"]["value"] is None


def test_overlapping_footrest_is_a_clash_not_a_tight_walkway():
    kit = {"tip_reach": 0.86, "back_reach": 0.7966}
    l5 = g.seat_report(LAY, next(s["id"] for s in LAY["seats"] if s["row"] == "L" and s["number"] == 5), kit)
    assert l5["checks"]["footrest_walkway"]["value"] < 0
    assert "footrest clash" in l5["flags"] and "tight footrest walkway" not in l5["flags"], l5["flags"]
    k5 = g.seat_report(LAY, next(s["id"] for s in LAY["seats"] if s["row"] == "K" and s["number"] == 5), kit)
    assert 0 <= k5["checks"]["footrest_walkway"]["value"] < 0.3 and "tight footrest walkway" in k5["flags"]


def test_every_seat_has_every_check():
    want = {"c_value", "vertical_angle", "horizontal_angle", "off_centre", "footrest_walkway"}
    for s in LAY["seats"]:
        r = g.seat_report(LAY, s["id"], KIT)
        assert want <= set(r["checks"]), (s["id"], r["checks"].keys())
        for k in want:
            assert "pass" in r["checks"][k], (s["id"], k)


def test_front_row_has_no_head_in_front():
    r = g.seat_report(LAY, "stalls-A-11", KIT)
    assert r["upright"]["c_value_mm"]["scope"] is None and r["checks"]["c_value"]["pass"]


def test_path_motion_matches_camera_check_maths():
    samples = [{"t": i / 30, "position": [i * 0.1, 0, 0], "fov": 50} for i in range(31)]
    m = g.path_motion(samples, 30)
    assert abs(m["max_speed"] - 3.0) < 1e-6 and m["max_accel"] < 1e-6 and not m["zoom"]
    samples[-1]["fov"] = 70
    assert g.path_motion(samples, 30)["zoom"]


harness.run(globals())
