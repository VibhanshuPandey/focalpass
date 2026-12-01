import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
import camera_check  # noqa: E402


def _camera(name, keys):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    bpy.context.scene.collection.objects.link(cam)
    for frame, loc in keys:
        cam.location = loc
        cam.keyframe_insert("location", frame=frame)
    return cam


def test_flags_a_ten_metre_jump_in_one_frame():
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, 3
    _camera("CC_Jump", [(1, (0, 0, 5)), (2, (10, 0, 5)), (3, (10, 0, 5))])
    r = camera_check.run("CC_Jump", rig="cablecam", start=1, end=3)
    assert not r["ok"] and any(f["issue"] == "speed" for f in r["first_of_each"]), r


def test_passes_a_still_camera():
    _camera("CC_Still", [(1, (0, 0, 5)), (3, (0, 0, 5))])
    r = camera_check.run("CC_Still", rig="cablecam", start=1, end=3)
    assert r["ok"], r


harness.run(globals())
