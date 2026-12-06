"""The opening's rendered film (specs docs/superpowers/specs/2026-12-04-opening-light-transition-design.md,
2026-12-04-opening-reel-design.md, 2026-12-03-opening-design.md).

One unbroken shot, 103 frames at 24 fps (frame f shows t = (f - 1) / 24 after the press):
  f1-48    the whole reel face-on (inside the 2.39:1 band); it spins up and the camera pulls back round the operator side
  f49      the booth work light goes off; near dark, only the port's spill
  f61      the lamp strikes: light leaks from the lamphouse, then the lens; the beam forms in the haze
  f61-96   the camera swings on along the beam, the look turning from the lens round to the shaft, and follows
           it out through the port (f80-89, as the letterbox bars open); one C2 spline, <= 2 m/s^2 (v3 fixes)
  f97      the seam: exactly the live opening's first pose (layout export "opening.portPose"), moving
  f98-103  the overlap: the live ride's own samples; the page crossfades the video out over these
The hall seen through the port is the real venue (art/kit/vignette.py) in its film lighting state.
Landscape 16:9 and portrait 1:2 are composed separately (portrait is not a crop).

Headless: python art/build.py --opening  (scene build + renders + ffmpeg encode into public/opening/).
"""
import json
import math
import os
import subprocess
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
REPO = os.path.dirname(ART)
for p in (HERE, os.path.join(ART, "kit"), os.path.join(ART, "tools")):
    if p not in sys.path:
        sys.path.insert(0, p)
from booth import LAYOUT, VENUE, build_booth, to_blender  # noqa: E402

FPS = 24
FRAMES = 103
SEAM_F = 97          # t = 4.0 s
LIGHTS_OFF_F = 49    # t = 2.0 s
STRIKE_F = 61        # t = 2.5 s
PORT_IN_F = 80       # t = 3.3 s: the camera enters the port and the letterbox bars start to open (v3 fixes)
BEAM_SPOT_DEG = 10.0   # the lamp's beam, full angle: narrow enough to clear the port's top edge (a 14 deg one lit it: the hotspot);
                      # src/venue/beamRide.ts PORT_BEAM_HALF_ANGLE is half of this
HAZE_LENS, HAZE_PORT = 0.045, 0.007   # booth haze density at the lens / at the port
BLOOM = {"threshold": 1.0, "strength": 0.5, "size": 0.55}   # compositor glow round blown highlights
HALL_EV = {"16x9": -0.35, "portrait": 0.2}   # exposure of the hall seen from the port, relative to the booth shots (see _hall_exposure);
                                              # portrait frames more of the dark screen, so its seam read 0.03 darker than the live hall (2026-12-06)
HALL_BEAM_DENSITY = 0.0004            # the hall's faint shaft starts at this (a seventeenth of the booth's at the port): tuned so the film's seam brightness
                                      # stays near the live hall's (opening-seam luma test); 0.0025 was a milky veil, 0.0008 still too bright
LETTERBOX = 2.39     # landscape window shape while the film is in the booth (v3 fixes 4b; portrait is 1:1)
PORT_VFOV = 40.0
ASPECTS = {"16x9": (1920, 1080), "portrait": (1080, 2160)}
OUT_FRAMES = os.path.join(ART, "out", "opening")
PUBLIC = os.path.join(REPO, "public", "opening")


def window_region(aspect, win=None):
    """The part of the film frame (camera NDC x0, x1, y0, y1; y up) that stays visible in the narrowest
    windows the page letterboxes it into (src/opening/Opening.tsx: object-cover video, bars over it).
    Landscape: a 16:10 laptop window (the tightest of the common ones) under the 2.39:1 bars; portrait: a
    390x844 phone under the 1:1 window."""
    win = win or (1.6 if aspect == "16x9" else 390 / 844)
    vid = 16 / 9 if aspect == "16x9" else 0.5
    x = min(1.0, win / vid)                                    # cover on a narrower window crops the sides
    band = win / LETTERBOX if aspect == "16x9" else win        # bars leave this share of the window height
    return ((1 - x) / 2, (1 + x) / 2, (1 - band) / 2, (1 + band) / 2)


def beats_ok(lay):
    """The Python side's frame numbers must agree with src/opening/timeline.ts (via the layout export)."""
    import projector
    b = lay["opening"]["beats"]
    fr = lambda t: round(t * FPS) + 1          # noqa: E731
    assert (fr(b["seam"]), fr(b["lightsOff"]), fr(b["strike"]), fr(b["portIn"])) == (SEAM_F, LIGHTS_OFF_F, STRIKE_F, PORT_IN_F), b
    assert abs(FRAMES / FPS - (b["seam"] + lay["opening"]["overlap"])) < 1 / FPS, lay["opening"]["overlap"]   # video length
    bars = lay["opening"]["bars"]
    assert abs(bars["from"] - b["portIn"]) < 1e-9 and 0 < b["seam"] - bars["to"] < 0.5, bars
    assert projector.LEAK_STRIKE_F == STRIKE_F
    assert abs(lay["opening"]["beamHalfAngleDeg"] * 2 - BEAM_SPOT_DEG) < 1e-9, (lay["opening"]["beamHalfAngleDeg"], BEAM_SPOT_DEG)   # the live hall's shaft matches the render's


def _key(obj, path, frame, value, index=-1, interp="BEZIER"):
    if index >= 0:
        getattr(obj, path)[index] = value
    else:
        setattr(obj, path, value)
    obj.keyframe_insert(path, index=index, frame=frame)


def _hall():
    """The real venue through the port: kit + review hall from the layout export, film lighting, dark
    screen (the live scene's state at the seam). The kit's source objects are kept out of the render; the
    hall's own back wall and centre projection port make way for the booth's wall and port."""
    from hall_modules import build_hall
    from seat_recliner import build_recliner
    from seat_standard import build_standard
    import vignette
    sc = bpy.context.scene
    build_standard()
    build_recliner()
    build_hall()
    for c in list(sc.collection.children):               # kit sources: not rendered
        sc.collection.children.unlink(c)
    for o in list(sc.collection.objects):
        sc.collection.objects.unlink(o)
    vignette.build_vignette(reclined_seats=())
    vignette.set_lighting("film")
    for o in list(bpy.data.collections["COL_Vignette"].objects):
        if o.name == "VG_BackWall" or o.type == "CAMERA" or (o.get("fp_module") == "SM_ProjectionPort" and abs(o.matrix_world.translation.x) < 0.5):
            bpy.data.objects.remove(o, do_unlink=True)
    # picture "dark" until the title, like the live hall: the review hall's screen glow and its spill light
    # are driven by its lighting switch, so the screen gets its own unlit material and the spill goes off
    dark = bpy.data.materials.new("M_OpScreenDark")
    b = next(n for n in dark.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.05, 0.05, 0.055, 1)        # the live dark screen reads dark grey
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Emission Color"].default_value = (0.55, 0.6, 0.75, 1)      # (portrait is mostly screen: a black one
    b.inputs["Emission Strength"].default_value = 0.008                   #  went darker than the live hall)
    scr = bpy.data.objects["VG_Screen"]
    scr.data.materials.clear()
    scr.data.materials.append(dark)
    spill = bpy.data.objects.get("VG_ScreenSpill")
    if spill is not None:                                  # the dark screen's faint blue bounce, as in the live hall
        spill.data.driver_remove("energy")
        spill.data.energy = 3500.0                         # tuned against the live hall's first frames (desktop-5-cross)
        spill.data.color = (0.45, 0.55, 0.95)
    return bpy.data.collections["COL_Vignette"]


def _world():
    sc = bpy.context.scene
    w = bpy.data.worlds.new("W_Opening")
    sc.world = w
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.003, 0.003, 0.004, 1)
    # no world fog: the live hall has none, and the beam (light linking can't exclude a world volume) would
    # light it into a white wash as the camera leaves the port


def _dust(nt, vec, scale, lo, hi, drift=0.02):
    """Dust in the shaft: a 4D noise (drifting with the frame) mapped to a density factor lo..hi, so the haze is
    patchy and shimmers instead of a flat fog."""
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.65
    drv = noise.inputs["W"].driver_add("default_value").driver
    drv.type = "SCRIPTED"
    drv.expression = f"frame*{drift}"
    nt.links.new(vec, noise.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 0.3, 0.7
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = lo, hi
    mr.clamp = True
    nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
    return mr.outputs["Result"]


def _math(nt, op, a=None, b=None):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs["Value"]


def _vmath(nt, op, a, b=None):
    n = nt.nodes.new("ShaderNodeVectorMath")
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (tuple, list, Vector)):
            n.inputs[i].default_value = tuple(v)
        else:
            nt.links.new(v, n.inputs[i])
    return n


def _booth_haze(P):
    """Projection-booth haze (dust in the lamp's light): a volume box from the projector through the port, so
    the beam reads as a shaft. Densest at the lens (the beam is brightest there), thinning toward the port but
    not to nothing: the hall beam (_hall_beam) takes over at the same density, so the shaft carries on through
    the wall. Patchy: dust drifts through it."""
    import booth
    m = bpy.data.materials.new("M_BoothHaze")
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == "BSDF_PRINCIPLED":
            nt.nodes.remove(n)
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    c = P["port_centre"]
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value = c.y
    rng.inputs["From Max"].default_value = c.y + 1.6
    rng.inputs["To Min"].default_value = HAZE_PORT
    rng.inputs["To Max"].default_value = HAZE_LENS
    rng.clamp = True
    nt.links.new(geo.outputs["Position"], xyz.inputs["Vector"])
    nt.links.new(xyz.outputs["Y"], rng.inputs["Value"])
    dust = _dust(nt, geo.outputs["Position"], 7.0, 0.35, 1.7)
    nt.links.new(_math(nt, "MULTIPLY", rng.outputs["Result"], dust), vol.inputs["Density"])
    vol.inputs["Anisotropy"].default_value = 0.35            # dust forward-scatters the lamp's light
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    # booth only, ending at the port's hall face
    booth._slab(P["collection"], "OP_Haze", (c.x - 2.5, c.y + 0.02, c.z - 2.0), (c.x + 2.5, c.y + 3.0, c.z + 1.5), m)


def _hall_beam(P, lay):
    """The beam carries on past the port into the hall as a faint shaft (v3 fixes 3), the same 'dust in the
    light' volume: a cone from the port to just short of the screen, density continuous with the booth's at the
    port and falling off along the beam and toward the cone's edge (no hard cone). Lit by the projector's spot
    (light linking, see _lights), never the hall's seats or screen. The live hall has a matching faint shaft
    for the first second of the ride (src/scene/PortBeam.tsx)."""
    op = lay["opening"]
    cam = Vector(to_blender(op["portPose"]["position"]))
    screen = Vector(to_blender(op["portPose"]["target"]))
    aim = (screen - cam).normalized()
    lens = P["lens"].matrix_world.translation.copy()
    c = P["port_centre"]
    t_m = (c.y - cam.y) / aim.y                       # the hall face of the back wall, on the beam line
    mouth = cam + aim * t_m
    end = screen - aim * 0.6
    length = (end - mouth).length
    a0 = (mouth - lens).length
    half = math.radians(BEAM_SPOT_DEG / 2)
    me = bpy.data.meshes.new("OP_HallBeam")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=a0 * math.tan(half) * 1.05, radius2=(a0 + length) * math.tan(half) * 1.05, depth=length)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("OP_HallBeam", me)
    ob.location = (mouth + end) / 2
    ob.rotation_euler = aim.to_track_quat("Z", "Y").to_euler()
    m = bpy.data.materials.new("M_HallBeam")
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == "BSDF_PRINCIPLED":
            nt.nodes.remove(n)
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    rel = _vmath(nt, "SUBTRACT", geo.outputs["Position"], tuple(lens))
    dirn = tuple(aim)
    a = _vmath(nt, "DOT_PRODUCT", rel.outputs["Vector"], dirn).outputs["Value"]
    proj = _vmath(nt, "SCALE", dirn, None)
    nt.links.new(a, proj.inputs["Scale"])
    perp = _vmath(nt, "SUBTRACT", rel.outputs["Vector"], proj.outputs["Vector"])
    r = _vmath(nt, "LENGTH", perp.outputs["Vector"]).outputs["Value"]
    R = _math(nt, "MULTIPLY", a, math.tan(half))
    u = _math(nt, "DIVIDE", r, _math(nt, "MAXIMUM", R, 1e-3))
    edge = nt.nodes.new("ShaderNodeMapRange")                # soft falloff toward the cone's edge
    edge.interpolation_type = "SMOOTHSTEP"
    edge.inputs["From Min"].default_value, edge.inputs["From Max"].default_value = 0.15, 1.0
    edge.inputs["To Min"].default_value, edge.inputs["To Max"].default_value = 1.0, 0.0
    edge.clamp = True
    nt.links.new(u, edge.inputs["Value"])
    along = nt.nodes.new("ShaderNodeMapRange")               # brightest near the lens, gone by the screen
    along.inputs["From Min"].default_value, along.inputs["From Max"].default_value = a0, a0 + length
    along.inputs["To Min"].default_value, along.inputs["To Max"].default_value = 1.0, 0.0
    along.clamp = True
    nt.links.new(a, along.inputs["Value"])
    dens = _math(nt, "MULTIPLY", _math(nt, "POWER", edge.outputs["Result"], 2.0), _math(nt, "POWER", along.outputs["Result"], 1.5))
    dust = _dust(nt, geo.outputs["Position"], 7.0, 0.35, 1.7)
    dens = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", dens, dust), HALL_BEAM_DENSITY)
    nt.links.new(dens, vol.inputs["Density"])
    vol.inputs["Anisotropy"].default_value = 0.35
    outn = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.links.new(vol.outputs["Volume"], outn.inputs["Volume"])
    me.materials.append(m)
    ob.visible_shadow = False
    coll = bpy.data.collections.new("COL_HallBeam")
    coll.objects.link(ob)
    return coll


def _area(name, loc, at, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def _lights(P, hall_beam):
    root = P["root"]
    W = root.matrix_world
    reel = W @ Vector((0.0, 0.40, 0.66))
    # booth work light: one warm practical above the operator side; switched off at show time
    work = _area("OP_WorkLight", W @ Vector((0.9, 0.6, 1.5)), W @ Vector((0.05, 0.45, 0.35)), 140.0, 0.8, (1.0, 0.78, 0.55))
    _key(work.data, "energy", LIGHTS_OFF_F - 1, 140.0)
    # low fill on the mechanism (bounce off the booth floor)
    fill = _area("OP_Fill", W @ Vector((1.0, 0.1, -0.6)), W @ Vector((0.1, 0.45, 0.0)), 25.0, 1.0, (1.0, 0.85, 0.7))
    _key(fill.data, "energy", LIGHTS_OFF_F - 1, 25.0)
    _key(fill.data, "energy", LIGHTS_OFF_F, 0.0)
    # the dark hall's faint spill through the port: silhouettes the lens and body edges in the dark beat
    _area("OP_PortSpill", W @ Vector((0.0, -0.45, 0.05)), W @ Vector((0.0, 0.6, 0.1)), 10.0, 0.8, (0.55, 0.62, 0.8))
    _key(work.data, "energy", LIGHTS_OFF_F, 0.0)
    # cool rim from the port side so the reel's edge separates from the dark
    _area("OP_Rim", W @ Vector((-0.6, -0.5, 1.1)), reel, 25.0, 0.3, (0.65, 0.75, 1.0))
    # the lamp: a spot on the lens axis, strike at STRIKE_F with a short flicker (after the leaks), plus the lens glow
    sd = bpy.data.lights.new("OP_Beam", "SPOT")
    sd.spot_size, sd.spot_blend, sd.color = math.radians(BEAM_SPOT_DEG), 0.95, (1.0, 0.95, 0.86)   # fits the port; almost all blend: a soft falloff, not a cone
    sd.shadow_soft_size = 0.02
    beam = bpy.data.objects.new("OP_Beam", sd)
    bpy.context.scene.collection.objects.link(beam)
    beam.parent = root
    # the beam lights the booth, its haze and the hall's own faint beam volume, never the hall's seats or screen
    # (light linking): the live hall at the seam has a dark screen and only a faint shaft to cross-fade into
    receivers = bpy.data.collections.new("COL_BeamReceivers")
    receivers.children.link(P["collection"])
    receivers.children.link(hall_beam)
    bpy.context.scene.collection.children.link(receivers)
    beam.light_linking.receiver_collection = receivers
    beam.location = (0, 0.02, 0)
    beam.rotation_euler = (math.radians(-90), 0, 0)       # spot looks down its -Z: Rx(-90) turns that to local -Y
    for f, e in ((STRIKE_F - 1, 0.0), (STRIKE_F, 22000.0), (STRIKE_F + 1, 6000.0), (STRIKE_F + 2, 26000.0),
                 (STRIKE_F + 4, 30000.0), (FRAMES, 30000.0)):
        _key(sd, "energy", f, e)
    # the leaks spill onto the lamphouse's surroundings: soft warm light from the door seams and the vents, so the
    # slivers read as light escaping a box (a glow on the enamel), not as neon outlines
    import projector
    spill_door = _area("OP_LeakSpillDoor", W @ Vector((0.34, 0.98, 0.04)), W @ Vector((0.0, 0.98, 0.0)), 1.0, 0.5, (1.0, 0.8, 0.55))
    spill_top = _area("OP_LeakSpillTop", W @ Vector((0.05, 0.98, 0.50)), W @ Vector((0.0, 0.98, 0.30)), 1.0, 0.5, (1.0, 0.8, 0.55))
    for lt, scale in ((spill_door, 9.0), (spill_top, 5.0)):
        for f, e in ((STRIKE_F - 1, 0.0), (STRIKE_F, projector.LEAK_LEVELS[0]), (STRIKE_F + 1, projector.LEAK_LEVELS[1]),
                     (STRIKE_F + 2, projector.LEAK_LEVELS[2]), (STRIKE_F + 3, projector.LEAK_LEVELS[3]), (STRIKE_F + 5, projector.LEAK_LEVELS[4])):
            _key(lt.data, "energy", f, e * scale)
        for fc in _fcurves(lt.data):
            for k in fc.keyframe_points:
                k.interpolation = "CONSTANT"
    glow = P["lamp"].active_material
    b = next(n for n in glow.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    s = b.inputs["Emission Strength"]
    for f, e in ((STRIKE_F - 1, 0.0), (STRIKE_F + 1, 0.0), (STRIKE_F + 2, 80.0), (STRIKE_F + 3, 30.0), (STRIKE_F + 5, 60.0)):
        s.default_value = e
        s.keyframe_insert("default_value", frame=f)


def _hall_exposure(aspect="16x9"):
    """The hall seen from the port is a touch brighter in the render than in the live hall (its walls are lifted by the
    render's bounce and the faint beam), which showed as a step at the crossfade: ease the exposure down by
    HALL_EV as the camera passes through the wall (v3 fixes; the booth shots keep their exposure)."""
    vs = bpy.context.scene.view_settings
    vs.exposure = 0.0
    vs.keyframe_insert("exposure", frame=PORT_IN_F + 2)
    vs.exposure = HALL_EV[aspect]
    vs.keyframe_insert("exposure", frame=PORT_IN_F + 12)
    vs.exposure = 0.0
    bpy.context.scene.frame_set(1)


def _bloom():
    """A little film glow round anything brighter than the picture can hold (the lens glow, the leaks, the beam's
    core): the compositor's bloom. Skipped, with a message, if this Blender has no compositor node group API."""
    sc = bpy.context.scene
    try:
        ng = bpy.data.node_groups.new("OP_Comp", "CompositorNodeTree")
        ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = ng.nodes.new("CompositorNodeRLayers")
        gl = ng.nodes.new("CompositorNodeGlare")
        out = ng.nodes.new("NodeGroupOutput")
        gl.inputs["Type"].default_value = "Bloom"
        gl.inputs["Quality"].default_value = "High"
        gl.inputs["Threshold"].default_value = BLOOM["threshold"]
        gl.inputs["Strength"].default_value = BLOOM["strength"]
        gl.inputs["Size"].default_value = BLOOM["size"]
        gl.inputs["Smoothness"].default_value = 0.5
        ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
        ng.links.new(gl.outputs["Image"], out.inputs["Image"])
        sc.compositing_node_group = ng
        sc.render.use_compositing = True
    except (AttributeError, KeyError, TypeError, RuntimeError) as e:        # pragma: no cover
        print("@@WARN bloom skipped:", e)


def _cam(name, lens=None, vfov=None, aspect="16x9"):
    d = bpy.data.cameras.new(name)
    if vfov is not None:
        d.sensor_fit, d.sensor_height = "VERTICAL", 24.0
        d.lens = 12.0 / math.tan(math.radians(vfov) / 2)
    else:
        d.sensor_fit = "HORIZONTAL" if aspect == "16x9" else "VERTICAL"
        d.sensor_width = d.sensor_height = 36.0
        d.lens = lens
    d.clip_start = 0.02
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    return o


def _look(o, at, up=Vector((0, 0, 1))):
    o.rotation_euler = (Vector(at) - o.location).to_track_quat("-Z", "Y").to_euler()


def _ease5(x):
    """Smootherstep: zero velocity AND acceleration at both ends, so a short, fast pan starts without a jolt."""
    return x * x * x * (x * (6 * x - 15) + 10)


def _ease(x):
    return x * x * (3 - 2 * x)


REVEAL = 34        # by this frame the whole projector (reel, body, lens, lamphouse) is in view
PULL_ACCEL = 0.8   # m/s^2 of the speed ramps (start, and the closing ramp to the ride's speed): well inside a crane's 1.5
REEL_SPAN = {"16x9": 0.58, "portrait": 0.72}   # 16x9: the whole reel fits the 2.39:1 band on a 16:10 window (v3 fixes 4b)   # reel diameter as a share of frame height / width at frame 1
END_OUT = {"16x9": 1.3, "portrait": 1.5}    # 3/4 view at frame 48: metres out from the lens on the operator side
END_UP = {"16x9": 0.40, "portrait": 0.45}
END_FWD = {"16x9": 0.4, "portrait": 0.5}    # reveal point: metres ahead of the lens along the beam
# swing waypoints after the reveal: (metres along the beam from the lens, toward the operator side, up)
SWING = {"16x9": [(1.0, 0.6, 0.1), (1.4, 0.1, 0.01), (1.6, 0.02, 0.0)], "portrait": [(1.0, 0.6, 0.1), (1.4, 0.1, 0.01), (1.6, 0.02, 0.0)]}
LOOK_BLEND = 0.8    # share of the pull-back over which the aim moves from the reel to the projector body
AIM_UP = {"16x9": 0.12, "portrait": 0.1}     # 16:9 is short: lift the aim so the reel top stays in


def _bezier(p0, c1, c2, p1, t):
    u = 1 - t
    return p0 * u ** 3 + c1 * 3 * u * u * t + c2 * 3 * u * t * t + p1 * t ** 3


class _Path:
    """A polyline sampled densely from a curve, walked by arc length."""

    def __init__(self, pts):
        self.pts = pts
        self.acc = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.acc.append(self.acc[-1] + (b - a).length)
        self.length = self.acc[-1]

    def at(self, s):
        s = max(0.0, min(self.length, s))
        lo, hi = 0, len(self.acc) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            lo, hi = (mid, hi) if self.acc[mid] <= s else (lo, mid)
        k = (s - self.acc[lo]) / max(1e-9, self.acc[hi] - self.acc[lo])
        return self.pts[lo].lerp(self.pts[hi], k)


def _spline(points, end_tangent, per=60):
    """C2 cubic spline through points (chord-length parameter): natural at the start (no curvature), the given
    unit tangent at the end. Densely sampled. Curvature is continuous, so a camera on it has no corner."""
    n = len(points) - 1
    h = [max(1e-6, (points[i + 1] - points[i]).length) for i in range(n)]
    d_end = end_tangent.normalized()
    M = []
    for c in range(3):
        y = [p[c] for p in points]
        A = [[0.0] * (n + 1) for _ in range(n + 1)]
        b = [0.0] * (n + 1)
        A[0][0] = 1.0
        for i in range(1, n):
            A[i][i - 1], A[i][i], A[i][i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            b[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1])
        A[n][n - 1], A[n][n] = h[n - 1], 2 * h[n - 1]
        b[n] = 6 * (d_end[c] * 1.0 - (y[n] - y[n - 1]) / h[n - 1])    # clamped: dy/ds = d_end (chord-length parameter ~ arc length)
        for i in range(n + 1):                                          # Gaussian elimination (tiny system)
            p = max(range(i, n + 1), key=lambda r: abs(A[r][i]))
            A[i], A[p], b[i], b[p] = A[p], A[i], b[p], b[i]
            for r in range(i + 1, n + 1):
                f = A[r][i] / A[i][i]
                for k in range(i, n + 1):
                    A[r][k] -= f * A[i][k]
                b[r] -= f * b[i]
        m = [0.0] * (n + 1)
        for i in range(n, -1, -1):
            m[i] = (b[i] - sum(A[i][k] * m[k] for k in range(i + 1, n + 1))) / A[i][i]
        M.append(m)
    out = []
    for i in range(n):
        for j in range(per):
            t = j / per
            a_, b_ = 1 - t, t
            out.append(Vector([a_ * points[i][c] + b_ * points[i + 1][c] + ((a_ ** 3 - a_) * M[c][i] + (b_ ** 3 - b_) * M[c][i + 1]) * h[i] ** 2 / 6 for c in range(3)]))
    out.append(points[-1].copy())
    return out


def _catmull(points, per=60):  # noqa: C901
    """Centripetal Catmull-Rom through points (ends extended linearly), densely sampled."""
    ext = [points[0] * 2 - points[1]] + list(points) + [points[-1] * 2 - points[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        t0 = 0.0
        t1 = t0 + max(1e-6, (p1 - p0).length ** 0.5)
        t2 = t1 + max(1e-6, (p2 - p1).length ** 0.5)
        t3 = t2 + max(1e-6, (p3 - p2).length ** 0.5)
        for j in range(per):
            t = t1 + (t2 - t1) * j / per
            a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
            a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
            a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
            b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
            b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
            out.append(b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1)))
    out.append(points[-1].copy())
    return out


# per aspect: frame the look starts to turn from the lens round to the shaft, frame it lands on it, and how far
# ahead of the camera's own station along the beam it settles, metres (portrait's window is 20 deg wide: it
# keeps the shaft crossing the window instead of holding the lens)
TURN = {"16x9": (60, 83, 4.0), "portrait": (58, 83, 3.0)}   # turn lands before the port (f79): the camera goes through looking down the beam, not panning past the wall (owner chose a faster pan over a longer film, 2026-12-06)
               # frames over which the look turns from side-on to ahead along the shaft
SMOOTH_FROM, SMOOTH_TO = 9999, 0   # (the rig-inertia smoothing of v3 is off: the camera path is a C2 spline now)
ARRIVE_HOLD = 0.8    # s at the ride's start speed before the seam: no speed change as the camera goes through the port (enters ~0.67 s before)


def _speed_curve(T, a, v0, v1, vc, hold=0.0):
    """Speed at t on [0, T]: from v0 at accel a up to the cruise vc, held, then (a ramp up or down at accel a)
    to v1 by T - hold, and v1 for the last hold seconds."""
    t_ramp = T - hold - abs(v1 - vc) / a              # where the closing ramp starts
    def v(t):
        up = min(vc, v0 + a * t)
        if t < t_ramp:
            return up
        return min(up, v1 + a * max(0.0, T - hold - t)) if vc >= v1 else min(v1, vc + a * (t - t_ramp))
    return v


def _integrate(fn, T, n=2000):
    dt = T / n
    out, s = [0.0], 0.0
    for i in range(n):
        s += 0.5 * (fn(i * dt) + fn((i + 1) * dt)) * dt
        out.append(s)
    return out


def _solve_cruise(T, a, v0, v1, length, hold=0.0):
    lo, hi = 0.2, 20.0
    for _ in range(60):
        vc = (lo + hi) / 2
        s = _integrate(_speed_curve(T, a, v0, v1, vc, hold), T)[-1]
        lo, hi = (vc, hi) if s < length else (lo, vc)
    return (lo + hi) / 2


def _profile(T, a, vA, tS, v1, hold):
    """Speed at t on [0, T]: up to the slow dwell speed vA at accel a (the reveal and the dark beat: the camera
    is unhurried until the lamp strikes at tS), held, then up to the ride's speed v1 at accel a, held for the
    last 'hold' seconds. (If the ramp does not fit before T - hold, the speed is cut off at v1 there.)"""
    t1 = vA / a
    t3 = tS + abs(v1 - vA) / a

    def v(t):
        if t < t1:
            return a * t
        if t < tS:
            return vA
        if t < t3:
            return vA + math.copysign(a, v1 - vA) * (t - tS)
        return v1
    return v


def _speeds(n_frames, length, v_end):
    """Distance along the path at each frame 1..SEAM_F: the speed profile above, with the dwell speed solved
    so the camera covers the whole path (to the port pose) by the seam, at the ride's start speed v_end."""
    T = n_frames / FPS
    tS = (STRIKE_F - 1) / FPS
    lo, hi = 0.15, 1.6
    for _ in range(60):
        vA = (lo + hi) / 2
        s = _integrate(_profile(T, PULL_ACCEL, vA, tS, v_end, ARRIVE_HOLD), T)[-1]
        lo, hi = (vA, hi) if s < length else (lo, vA)
    s = _integrate(_profile(T, PULL_ACCEL, vA, tS, v_end, ARRIVE_HOLD), T)
    out = []
    for f in range(1, SEAM_F + 1):
        x = (f - 1) / FPS / T * (len(s) - 1)               # interpolate: rounding to the table is a 1 mm jitter = 1 m/s^2 of noise
        i = min(len(s) - 2, int(x))
        out.append(s[i] + (s[i + 1] - s[i]) * (x - i))
    return out


def _shot(P, lay, aspect):
    """The whole film's camera for one aspect (see module doc). Same lens as the live port pose throughout."""
    import projector
    op = lay["opening"]
    reel = P["feed_reel"].matrix_world.translation.copy()
    ax = (P["feed_reel"].matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
    W = P["root"].matrix_world
    lens = P["lens"].matrix_world.translation.copy()
    aim = (W.to_3x3() @ Vector((0, -1, 0))).normalized()
    up = (W.to_3x3() @ Vector((0, 0, 1))).normalized()
    cam = _cam(f"CAM_Opening_{aspect}", vfov=PORT_VFOV)
    half = math.tan(math.radians(PORT_VFOV) / 2)
    w, h = ASPECTS[aspect]
    across = half if aspect == "16x9" else half * w / h
    start = reel + ax * ((projector.REEL_R + 0.002) / (REEL_SPAN[aspect] * across))
    lamp = P["lamphouse"]
    lamp_c = lamp.matrix_world @ (sum((Vector(v) for v in lamp.bound_box), Vector()) / 8)
    body = (reel + lens + lamp_c) / 3 + Vector((0, 0, AIM_UP[aspect]))
    reveal = lens + ax * END_OUT[aspect] + aim * END_FWD[aspect] + Vector((0, 0, END_UP[aspect]))   # forward: one arc, no hairpin
    port = Vector(to_blender(op["portPose"]["position"]))
    to_port = (port - lens).length
    # waypoints after the reveal (beam frame: metres along the beam from the lens, out toward the operator
    # side, up): a wide, gentle arc that comes in onto the beam axis before the wall, then straight out through
    # the port to the live pose. Radii stay above ~0.7 m so the swing is cablecam/crane class (<= 2 m/s^2).
    SW = SWING[aspect]
    wp = [lens + aim * a + ax * l + up * h for (a, l, h) in SW]
    mid = start.lerp(reveal, 0.5) + ax * 0.12 - Vector((0, 0, 0.04))
    # one smooth curve through every waypoint (no joints); the reveal marks where the look changes
    PER = 60
    # the spline runs on a little way past the port so its curvature dies away before the port pose
    way = [start, mid, reveal] + wp + [port, port + aim * 0.8]
    pts = _spline(way, aim, PER)
    path = _Path(pts)
    pull_len = path.acc[2 * PER]
    s_port = path.acc[(len(way) - 2) * PER]
    dist = _speeds(SEAM_F - 1, s_port, op["startSpeed"])
    pull = type("Pull", (), {"length": pull_len})
    rest = type("Rest", (), {"length": s_port - pull_len})
    # look: the reel -> the projector (pull-back); the lens as it strikes; then out along the beam
    look_keys = [(0.0, (reel - start)), (pull.length, (body - reveal))]

    focus_at = {}

    def look_dir(s, pos, frame):
        focus_at["d"] = None
        if s <= pull.length:
            u = s / pull.length
            tgt = reel.lerp(body, _ease(min(1.0, u / LOOK_BLEND)))
            return (tgt - pos).normalized()
        u = (s - pull.length) / rest.length
        d_body = (body - pos).normalized()
        d_lens = (lens + up * 0.05 - pos).normalized()
        if u < 0.25:
            return d_body.lerp(d_lens, _ease(u / 0.25)).normalized()
        # the light leads: the look turns from the lens (the strike) round to the shaft ahead along the beam
        # axis on a schedule of its own (frames TURN[aspect], eased), so the pan stays a smooth swing
        # (the camera is moving past the lens, a look aimed at a point would whip as it went by)
        a_cam = (pos - lens).dot(aim)
        ahead_pt = lens + aim * (a_cam + TURN[aspect][2]) - pos
        focus_at["d"] = max(0.3, ahead_pt.length)
        d_ahead = ahead_pt.normalized()
        f0, f1, ahead = TURN[aspect]
        k = _ease5(min(1.0, max(0.0, (frame - f0) / (f1 - f0))))
        d_back = d_body.lerp(d_lens, _ease(min(1.0, u / 0.25))).normalized()
        return d_back.slerp(d_ahead, k).normalized()

    del look_keys
    raw = [path.at(s) for s in dist]
    # a rig's inertia: smooth the positions over a few frames through the middle of the move (the reel
    # framing at the start and the exact port pose at the seam stay pinned)
    sm = list(raw)
    sig = 4.0
    for i in range(SMOOTH_FROM - 1, SMOOTH_TO):
        wsum, acc = 0.0, Vector()
        for j in range(max(0, i - 9), min(len(raw), i + 10)):
            w = math.exp(-((j - i) / sig) ** 2 / 2)
            wsum += w
            acc += raw[j] * w
        k = min(1.0, (i - (SMOOTH_FROM - 1)) / 6, (SMOOTH_TO - 1 - i) / 14)   # blend in and out
        sm[i] = raw[i].lerp(acc / wsum, _ease(max(0.0, k)))
    last = [None]

    def euler_for(direction):
        """Camera euler for a look direction, continuous with the previous frame's (a plain to_euler() flips
        +180 / -180 about Z behind the port, and motion blur then interpolates 360 degrees between two frames)."""
        e = direction.to_track_quat("-Z", "Y").to_euler("XYZ", last[0]) if last[0] is not None else direction.to_track_quat("-Z", "Y").to_euler()
        last[0] = e
        return e

    for f in range(1, SEAM_F + 1):
        s = dist[f - 1]
        pos = sm[f - 1]
        cam.location = pos
        d = look_dir(s, pos, f)
        cam.rotation_euler = euler_for(d)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        # sharp on what the shot is about: the reel, the lens, then the shaft; the hall (12 m) as the camera goes through the port
        focus = (reel - pos).length if f < 20 else focus_at["d"] if (f >= 50 and focus_at["d"]) else (lens - pos).length
        k_hall = min(1.0, max(0.0, (f - (PORT_IN_F - 4)) / 8))
        focus = focus + (12.0 - focus) * _ease(k_hall)
        cam.data.dof.focus_distance = max(0.1, focus)
        cam.data.dof.keyframe_insert("focus_distance", frame=f)
    cam.location = port
    cam.rotation_euler = euler_for(aim)
    cam.keyframe_insert("location", frame=SEAM_F)
    cam.keyframe_insert("rotation_euler", frame=SEAM_F)
    # the overlap: the live ride's own samples (same lens: the ride widens it, too little to see in 0.25 s)
    ride = op["ride"]

    def ride_at(t):
        for s0, s1 in zip(ride, ride[1:]):
            if s0["t"] <= t <= s1["t"]:
                k = (t - s0["t"]) / (s1["t"] - s0["t"])
                return (Vector(to_blender(s0["position"])).lerp(Vector(to_blender(s1["position"])), k),
                        Vector(to_blender(s0["target"])).lerp(Vector(to_blender(s1["target"])), k))
        return Vector(to_blender(ride[-1]["position"])), Vector(to_blender(ride[-1]["target"]))
    for f in range(SEAM_F + 1, FRAMES + 1):
        pos, tgt = ride_at((f - SEAM_F) / FPS)
        cam.location = pos
        cam.rotation_euler = euler_for(tgt - pos)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 4.0
    for fc in _fcurves(cam):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
    return cam


def _fcurves(ob):
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    ad = ob.animation_data
    return action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves


def build_scene():
    """Builds the whole opening scene from an empty file. Returns the parts and cameras."""
    lay = json.load(open(LAYOUT))
    venue = json.load(open(VENUE))
    beats_ok(lay)
    sc = bpy.context.scene
    sc.render.fps, sc.frame_start, sc.frame_end = FPS, 1, FRAMES
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError as e:
        print(e)
    _hall()
    P = build_booth(lay)
    _world()
    _booth_haze(P)
    hall_beam = _hall_beam(P, lay)
    _lights(P, hall_beam)
    _bloom()
    _hall_exposure()
    cams = {a: (_shot(P, lay, a),) for a in ASPECTS}
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.5
    sc.eevee.volumetric_end = 40.0
    sc.eevee.volumetric_tile_size = "2"
    sc.eevee.volumetric_samples = 128
    sc.view_settings.look = "AgX - Medium High Contrast" if "AgX - Medium High Contrast" in [
        i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items] else "None"
    return {"parts": P, "cams": cams, "layout": lay}


def bind(cams, aspect):
    """One camera per aspect for the whole film."""
    sc = bpy.context.scene
    sc.timeline_markers.clear()
    w, h = ASPECTS[aspect]
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.camera = cams[aspect][0]


def render(aspect, cams, frames=None, scale=100, samples=48):
    sc = bpy.context.scene
    bind(cams, aspect)
    _hall_exposure(aspect)
    sc.render.resolution_percentage = scale
    sc.eevee.taa_render_samples = samples
    sc.render.image_settings.file_format = "PNG"
    folder = os.path.join(OUT_FRAMES, f"frames_{aspect}")
    os.makedirs(folder, exist_ok=True)
    for f in frames or range(1, FRAMES + 1):
        sc.frame_set(f)
        sc.render.filepath = os.path.join(folder, f"f{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    return folder


def encode(aspect, folder):
    os.makedirs(PUBLIC, exist_ok=True)
    pat = os.path.join(folder, "f%04d.png")
    base = os.path.join(PUBLIC, f"opening-{aspect}")
    common = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", pat, "-an"]
    subprocess.run(common + ["-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p",
                             "-movflags", "+faststart", base + ".mp4"], check=True)
    subprocess.run(common + ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-row-mt", "1", base + ".webm"], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(folder, "f0001.png"), "-c:v", "libwebp",
                    "-quality", "78", os.path.join(PUBLIC, f"poster-{aspect}.webp")], check=True)
    return {k: os.path.getsize(base + k) for k in (".mp4", ".webm")}


def main():
    r = build_scene()
    sizes = {}
    for a in ASPECTS:
        sizes[a] = encode(a, render(a, r["cams"]))
    print("@@SUMMARY " + json.dumps({"frames": FRAMES, "sizes": sizes}))


if __name__ == "__main__" and "--opening-main" in sys.argv:
    main()
