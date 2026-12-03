import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
sys.path.insert(0, os.path.join(HERE, "..", "opening"))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import harness  # noqa: E402
from booth import LAYOUT, build_booth, to_blender  # noqa: E402

LAY = json.load(open(LAYOUT))
P = build_booth(LAY)
POSE = LAY["opening"]["portPose"]
PORT = Vector(to_blender(POSE["position"]))
AIM = (Vector(to_blender(POSE["target"])) - PORT).normalized()
KEYS = ["body", "lamphouse", "lens", "spindle", "feed_reel", "takeup_reel", "film_path", "gate"]


def _axis(ob):
    return (ob.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()


def test_parts_exist():
    for k in KEYS:
        assert k in P and P[k] is not None and P[k].name in bpy.data.objects, k


def test_reel_seats_on_spindle():
    reel = P["feed_reel"]
    act = reel.animation_data and reel.animation_data.action
    assert act is not None and act.name == "FP_ReelSeat", act
    scene = bpy.context.scene
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    bag = action_get_channelbag_for_slot(act, reel.animation_data.action_slot)
    last = int(max(k.co.x for fc in bag.fcurves if fc.data_path == "location" for k in fc.keyframe_points))
    assert last <= 9, last
    scene.frame_set(1)
    start = reel.matrix_world.translation.copy()
    scene.frame_set(last)
    seat = P["spindle"].matrix_world.translation
    gap = (reel.matrix_world.translation - seat).length
    assert gap < 0.002, gap
    assert (start - seat).length > 0.08, (start - seat).length   # it visibly slides on


def test_reel_spins_after_seating():
    reel = P["feed_reel"]
    scene = bpy.context.scene
    scene.frame_set(12)
    a = reel.matrix_world.to_euler()
    scene.frame_set(48)
    b = reel.matrix_world.to_euler()
    assert abs(b.x - a.x) > 0.5 or abs(reel.rotation_euler.x) > 0.5, (a, b)


def test_lens_on_the_beam():
    lens = P["lens"]
    o = lens.matrix_world.translation
    d = _axis(lens)
    ang = math.degrees(d.angle(AIM))
    assert ang < 1.0, ang
    # the lens axis passes through the live opening's first camera position
    t = (PORT - o).dot(d)
    miss = (o + d * t - PORT).length
    assert t > 0 and miss < 0.01, (t, miss)


def test_beam_crosses_the_port_opening():
    lens = P["lens"]
    o, d = lens.matrix_world.translation, _axis(lens)
    wall_y = P["port_plane_y"]
    t = (wall_y - o.y) / d.y
    hit = o + d * t
    c = P["port_centre"]
    assert abs(hit.x - c.x) < 0.5 and abs(hit.z - c.z) < 0.2, (hit, c)


def test_no_brand_names():
    bad = re.compile(r"christie|barco|kinoton|imax|nec|sony|cinemeccanica|simplex|century|bauer", re.I)
    names = [o.name for o in bpy.data.objects] + [m.name for m in bpy.data.materials]
    hits = [n for n in names if bad.search(n)]
    assert not hits, hits
    texts = [o for o in bpy.data.objects if o.type == "FONT"]
    assert not texts, [o.name for o in texts]


def test_lamp_starts_dark():
    lamp = P["lamp"]
    m = lamp.active_material
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    assert b.inputs["Emission Strength"].default_value == 0.0


harness.run(globals())
