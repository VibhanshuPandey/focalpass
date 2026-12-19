import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "inspector"))
sys.path.insert(0, HERE)

import harness  # noqa: E402
import blender_inspect as bi  # noqa: E402

bi.setup()
F9 = bi.inspect_seat("stalls-F-9")
K4 = next(s["id"] for s in bi._STATE["lay"]["seats"] if s["row"] == "K" and s["number"] == 4)
K4R = bi.inspect_seat(K4, lighting=False, path=False)


def test_kit_reach_is_measured_from_the_reclined_recliner():
    k = bi._STATE["kit"]
    assert 0.6 < k["tip_reach"] < 1.4 and 0.2 < k["back_reach"] < 1.0, k


def test_clearance_f9_upright_and_k4_reclined():
    assert F9["checks"]["clearance"]["value"] >= 0.25, F9["checks"]["clearance"]
    c = K4R["checks"]["clearance"]
    assert c["reclined"] is not None and c["reclined"] >= 0.25, c


def test_clearance_sees_a_seat_back():
    # sanity: a point 10 cm in front of F9's own seat back is reported as too close
    import mathutils
    s = bi._STATE["seats"]["stalls-F-9"]
    eye = bi._blender(s["eye"])
    probe = eye + mathutils.Vector((0, 0, -0.5))
    d, _ = bi.clearance(probe)
    assert d < 0.25, d


def test_f9_fly_in_has_no_clearance_failure():
    cp = F9["checks"]["camera_path"]
    assert all(v["ok"] for k, v in cp.items() if isinstance(v, dict)), cp
    assert cp["desktop"]["zoom"]  # the lens widens on purpose; reported, not failed


def test_f9_section_fly_ins_are_inspected_too():
    cp = F9["checks"]["camera_path"]
    for k in ("section:desktop", "section:phone", "section:phoneTall", "desktop", "phone", "phoneTall"):
        assert k in cp and cp[k]["ok"], (k, sorted(cp))


def test_path_clearance_catches_a_thin_panel_between_samples():
    # a 2 cm panel crossed between two samples 3 m apart (about 90 m/s at 30 fps) must be caught
    import bpy
    import bmesh
    me = bpy.data.meshes.new("IN_ThinPanel")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("IN_ThinPanel", me)
    bpy.data.collections["COL_Vignette"].objects.link(ob)
    ob.location, ob.scale = (0.0, 10.0, 6.0), (2.0, 0.02, 2.0)
    bpy.context.view_layer.update()
    try:
        # engine coords: Blender (X, Y, Z) = (-x, z, y); the panel sits at engine z = 10, y = 6
        sam = [{"t": i / 30, "position": [0.0, 6.0, 8.5 + 3.0 * i], "fov": 70} for i in range(2)]
        r = bi.path_check(sam)
        assert not r["ok"] and r["nearest"] == "IN_ThinPanel", r
    finally:
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.context.view_layer.update()


def test_side_section_fly_in_enters_through_the_cut_away_wall_cleanly():
    # A1's section views start outside the left wall; the wall must stay cut away until the camera is
    # 1 m inside (CUTAWAY_ZONE), so the wall never shows within 0.25 m of the lens
    a1 = bi.inspect_seat("stalls-A-1", lighting=False)
    bad = {k: v for k, v in a1["checks"]["camera_path"].items() if isinstance(v, dict) and not v["ok"]}
    assert not bad, bad


def test_film_state_screen_is_neither_dark_nor_clipped():
    lum = F9["checks"]["lighting"]
    assert lum["visible"] > 0.5, lum
    assert 0.12 < lum["film"]["mean"] < 0.9 and lum["film"]["clipped"] < 0.02, lum


def test_camera_check_agrees_with_the_python_port():
    # replay F9's desktop fly-in as a keyframed camera and run the repo's camera_check on it
    import bpy
    sys.path.insert(0, os.path.join(HERE, "..", "tools"))
    import camera_check
    sam = bi._STATE["lay"]["flyIns"]["stalls-F-9"]["desktop"]
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = 30, 1
    cam = bpy.data.objects.new("CC_Fly", bpy.data.cameras.new("CC_Fly"))
    sc.collection.objects.link(cam)
    for i, s in enumerate(sam):
        cam.location = bi._blender(s["position"])
        cam.keyframe_insert("location", frame=i + 1)
    for fc in cam.animation_data.action.fcurves if hasattr(cam.animation_data.action, "fcurves") else []:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    r = camera_check.run("CC_Fly", rig="drone", start=1, end=len(sam), clearance=0.0)
    speed = [f for f in r["first_of_each"] if f["issue"] == "speed"]
    port = bi.geometry.path_motion(sam, 30)
    # same verdict on speed against the drone rig
    assert bool(speed) == (port["max_speed"] > 15.0), (r, port)


harness.run(globals())
