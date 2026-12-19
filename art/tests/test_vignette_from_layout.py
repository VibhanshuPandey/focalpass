import json
import math
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
import harness  # noqa: E402
from hall_modules import build_hall  # noqa: E402
from seat_recliner import build_recliner  # noqa: E402
from seat_standard import build_standard  # noqa: E402
from vignette import LAYOUT, build_vignette  # noqa: E402

build_standard()
build_recliner()
build_hall()
R = build_vignette(LAYOUT)
LAY = json.load(open(LAYOUT))
O = bpy.data.objects


def _blender(p):
    return Vector((-p[0], p[2], p[1]))


def test_every_seat_sits_on_its_exported_position():
    seats = [s for s in LAY["seats"] if s.get("access") != "wheelchair"]
    for s in seats:
        ob = O[f"VG_{s['row']}{s['number']}"]
        assert (ob.matrix_world.translation - _blender(s["position"])).length < 1e-3, s["id"]
        # the seat front (local -Y) points the way the engine seat faces (local +z)
        front = (ob.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
        want = Vector((-math.sin(s["rotationY"]), math.cos(s["rotationY"]), 0))
        assert (front - want).length < 1e-4, (s["id"], tuple(front), tuple(want))


def test_seat_count_skips_wheelchair_spaces():
    wheel = [s for s in LAY["seats"] if s.get("access") == "wheelchair"]
    assert wheel, "the venue has wheelchair spaces"
    for s in wheel:
        assert f"VG_{s['row']}{s['number']}" not in O, s["id"]
    assert R["seats"] == len(LAY["seats"]) - len(wheel)


def test_hall_module_counts_match_the_export():
    want = Counter(p["module"] for p in LAY["hall"]["placements"])
    got = Counter(ob["fp_module"] for ob in O if ob.name.startswith("VG_P_"))
    assert got == want, (got, want)
    assert R["bands"] == len(LAY["hall"]["bands"]) and R["flights"] == len(LAY["hall"]["flights"])


def _engine_euler(ob):
    """Port of blenderToEngine() in src/venue/hall.ts: object rotation -> three.js YXZ Euler."""
    g2b = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    b2e = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))
    m = b2e @ ob.matrix_world.to_3x3().normalized() @ g2b
    m12 = max(-1.0, min(1.0, m[1][2]))
    x = math.asin(-m12)
    if abs(m12) < 0.9999999:
        return x, math.atan2(m[0][2], m[2][2]), math.atan2(m[1][0], m[1][1])
    return x, math.atan2(-m[2][0], m[0][0]), 0.0


def test_placements_round_trip_to_engine_space():
    for i, p in enumerate(LAY["hall"]["placements"]):
        ob = O[f"VG_P_{i}"]
        assert (ob.matrix_world.translation - _blender(p["position"])).length < 1e-4, (i, p["module"])
        x, y, z = _engine_euler(ob)
        a = Matrix.Rotation(y, 3, "Y") @ Matrix.Rotation(x, 3, "X") @ Matrix.Rotation(z, 3, "Z")
        b = Matrix.Rotation(p["rotationY"], 3, "Y") @ Matrix.Rotation(p["rotationX"], 3, "X") @ Matrix.Rotation(p["rotationZ"], 3, "Z")
        assert max(abs(a[r][c] - b[r][c]) for r in range(3) for c in range(3)) < 1e-4, (i, p["module"])
        s = ob.matrix_world.to_scale()
        assert abs(s.x - p["scale"][0]) < 1e-4 and abs(s.y - p["scale"][2]) < 1e-4 and abs(s.z - p["scale"][1]) < 1e-4, (i, p)


def test_room_matches_the_venue_hall_box():
    venue = json.load(open(os.path.join(os.path.dirname(LAYOUT), "..", "..", "..", "src", "venue", "venues", "grand-cinema.json")))
    half = venue["hall"]["width"] / 2
    xs = [(O["VG_Wall_1"].matrix_world @ Vector(c)).x for c in O["VG_Wall_1"].bound_box]
    assert abs(min(xs) - half) < 1e-3, (min(xs), half)
    seat = O["VG_SeatCam"]
    f9 = next(s for s in LAY["seats"] if s["id"] == "stalls-F-9")
    assert (seat.matrix_world.translation - _blender(f9["eye"])).length < 1e-4


def test_only_the_review_hall_is_live():
    # kit source objects (built in front of the screen) must not render or block inspector rays
    live = [ob for ob in bpy.context.view_layer.objects if ob.type == "MESH" and ob.visible_get()]
    stray = [ob.name for ob in live if COLL_NAME not in [c.name for c in ob.users_collection]]
    assert not stray, stray[:10]


COLL_NAME = "COL_Vignette"


harness.run(globals())
