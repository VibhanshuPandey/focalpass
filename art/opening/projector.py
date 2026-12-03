"""Generic 35 mm film projector for the opening's close-ups (render only, never exported).

No real model's look: a plain graphite mechanism body, a finned lamphouse with a chimney, a front lens
barrel, and upright feed / take-up reels on side arms. Local frame: lens axis along -Y, lens front at
the origin, Z up; booth.py places the root on the beam.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

REEL_R = 0.19          # 15 in (2000 ft) reel
PACK_R = 0.16          # film wound on it
REEL_W = 0.045         # flange to flange
FEED_AT = Vector((0.0, 0.40, 0.66))
TAKEUP_AT = Vector((0.0, 0.40, -0.66))
SLIDE = 0.22           # the reel starts this far out along +X and slides onto the spindle
SEATED_FRAME = 9       # BEATS.reelSeated 0.35 s at 24 fps
SPIN_FROM = 12


def _mat(name, rgb, rough, metal=0.0, emit=None, transmission=0.0, breakup=True):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if transmission:
        b.inputs["Transmission Weight"].default_value = transmission
        b.inputs["IOR"].default_value = 1.52
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 0.0
    if breakup and not transmission and emit is None:
        _rough_breakup(m, b, rough)
    return m


def _rough_breakup(m, bsdf, base):
    """Fingerprints and handling: small roughness variation so metal is not CG-perfect."""
    nt = m.node_tree
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 22.0
    noise.inputs["Detail"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["To Min"].default_value = max(0.02, base - 0.08)
    ramp.inputs["To Max"].default_value = min(1.0, base + 0.08)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])


def materials():
    return {
        "enamel": _mat("M_ProjEnamel", (0.035, 0.045, 0.043), 0.3),
        "steel": _mat("M_ProjSteel", (0.56, 0.56, 0.58), 0.28, 1.0),
        "black": _mat("M_ProjBlack", (0.012, 0.012, 0.013), 0.55),
        "alu": _mat("M_ReelAlu", (0.80, 0.80, 0.82), 0.22, 1.0),
        "film": _mat("M_FilmStock", (0.045, 0.028, 0.018), 0.22, breakup=False),
        "glass": _mat("M_LensGlass", (0.9, 0.95, 1.0), 0.02, transmission=1.0),
        "lamp": _mat("M_ProjLamp", (1.0, 0.96, 0.9), 0.3, emit=(1.0, 0.93, 0.82)),
    }


def _obj(name, coll, build, mat, parent=None, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    if bevel:
        mod = ob.modifiers.new("Bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 2, "ANGLE"
    for p in me.polygons:
        p.use_smooth = True
    if parent is not None:
        ob.parent = parent
    return ob


def _box(name, coll, size, center, mat, parent=None, bevel=0.006):
    return _obj(name, coll, lambda bm: bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation(center) @ Matrix.Diagonal((*size, 1))), mat, parent, bevel)


def _cyl(name, coll, r, depth, matrix, mat, parent=None, segs=48, r2=None, bevel=0.0):
    return _obj(name, coll, lambda bm: bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=depth, matrix=matrix),
        mat, parent, bevel)


ALONG_Y = Matrix.Rotation(math.pi / 2, 4, "X")
ALONG_X = Matrix.Rotation(math.pi / 2, 4, "Y")


def _reel(name, coll, M, pack_r, parent):
    """Reel with its origin at the hub centre, axis along X: two 3-spoke flanges, the film pack, a hub."""
    hub = _cyl(name, coll, 0.035, REEL_W + 0.01, ALONG_X, M["steel"], parent, 32)
    parts = []
    for side in (-1, 1):
        x = side * (REEL_W / 2)
        ring = _obj(f"{name}_Flange{side}", coll, lambda bm, x=x: _flange(bm, x), M["alu"], hub)
        parts.append(ring)
    _cyl(f"{name}_Pack", coll, pack_r, REEL_W - 0.006, ALONG_X, M["film"], hub, 96)
    return hub


def _flange(bm, x):
    """Thin aluminium flange: outer rim + three spokes + inner ring (open between spokes)."""
    t = 0.0025
    rim = bmesh.ops.create_circle(bm, cap_ends=False, segments=96, radius=REEL_R)["verts"]
    inner = bmesh.ops.create_circle(bm, cap_ends=False, segments=96, radius=REEL_R - 0.018)["verts"]
    bmesh.ops.bridge_loops(bm, edges=[e for e in bm.edges])
    for i in range(3):
        a = i * 2 * math.pi / 3
        g = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        bmesh.ops.scale(bm, vec=(REEL_R - 0.03, 0.028, t), verts=g)
        bmesh.ops.translate(bm, vec=((REEL_R - 0.03) / 2 + 0.02, 0, 0), verts=g)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, "Z"), verts=g)
    hub_ring = bmesh.ops.create_circle(bm, cap_ends=True, segments=48, radius=0.05)["verts"]
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Y"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(x, 0, 0), verts=bm.verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    bmesh.ops.translate(bm, vec=(t, 0, 0), verts=[v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)])
    del rim, inner, hub_ring


def _sprocket(name, coll, M, at, r, parent):
    """Drum (axis X) with a ring of teeth on each edge."""
    drum = _cyl(name, coll, r, 0.042, ALONG_X, M["steel"], parent, 48)
    drum.location = at
    for side in (-1, 1):
        for i in range(16):
            a = i * 2 * math.pi / 16
            t = _box(f"{name}_T{side}_{i}", coll, (0.004, 0.006, 0.006),
                     (side * 0.017, (r + 0.002) * math.cos(a), (r + 0.002) * math.sin(a)), M["steel"], drum, 0.0)
    return drum


def build_projector(coll):
    """Builds the projector under an empty FP_Projector (local frame, see module doc). Returns its parts."""
    M = materials()
    root = bpy.data.objects.new("FP_Projector", None)
    coll.objects.link(root)
    P = {"root": root}
    P["lens"] = _cyl("SM_Proj_Lens", coll, 0.058, 0.24, Matrix.Translation((0, 0.12, 0)) @ ALONG_Y, M["black"], root, 64)
    # the lens origin sits at the front glass, so its -Y axis is the beam
    _cyl("SM_Proj_LensRing", coll, 0.072, 0.05, Matrix.Translation((0, 0.21, 0)) @ ALONG_Y, M["steel"], root, 64)
    P["lamp"] = _cyl("SM_Proj_LensGlow", coll, 0.05, 0.004, Matrix.Translation((0, 0.004, 0)) @ ALONG_Y, M["lamp"], root, 64)
    _cyl("SM_Proj_LensGlass", coll, 0.054, 0.006, Matrix.Translation((0, -0.001, 0)) @ ALONG_Y, M["glass"], root, 64)
    # mechanism: open on the operator side (+X) so the film path, sprockets and loops show
    E = M["enamel"]
    _box("SM_Proj_BodyInner", coll, (0.02, 0.44, 0.48), (-0.035, 0.48, 0.0), E, root, 0.004)
    _box("SM_Proj_BodyBack", coll, (0.12, 0.44, 0.48), (-0.105, 0.48, 0.0), E, root, 0.02)
    _box("SM_Proj_BodyTop", coll, (0.30, 0.44, 0.05), (0, 0.48, 0.215), E, root, 0.012)
    _box("SM_Proj_BodyBottom", coll, (0.30, 0.44, 0.05), (0, 0.48, -0.215), E, root, 0.012)
    _box("SM_Proj_BodyFront", coll, (0.30, 0.04, 0.48), (0, 0.28, 0.0), E, root, 0.012)
    P["body"] = _box("SM_Proj_Body", coll, (0.30, 0.04, 0.48), (0, 0.68, 0.0), E, root, 0.012)
    for z in (0.19, -0.19):
        _box(f"SM_Proj_Rim{z > 0}", coll, (0.012, 0.40, 0.012), (0.152, 0.48, z), M["steel"], root, 0.003)
    P["gate"] = _box("SM_Proj_Gate", coll, (0.07, 0.014, 0.09), (0, 0.31, 0.0), M["steel"], root, 0.003)
    for name, at, r in (("Upper", (0, 0.42, 0.14), 0.032), ("Inter", (0, 0.33, -0.09), 0.022), ("Lower", (0, 0.42, -0.15), 0.032)):
        _sprocket(f"SM_Proj_Sprocket{name}", coll, M, Vector(at), r, root)
    _box("SM_Proj_Motor", coll, (0.14, 0.18, 0.16), (-0.22, 0.52, -0.12), E, root, 0.02)
    # lens: barrel, two knurled rings, hood
    _cyl("SM_Proj_LensFocus", coll, 0.064, 0.035, Matrix.Translation((0, 0.08, 0)) @ ALONG_Y, M["steel"], root, 72)
    _cyl("SM_Proj_LensHood", coll, 0.07, 0.03, Matrix.Translation((0, -0.012, 0)) @ ALONG_Y, M["black"], root, 64, r2=0.062)
    P["lamphouse"] = _box("SM_Proj_Lamphouse", coll, (0.36, 0.56, 0.56), (0, 0.98, 0.03), M["enamel"], root, 0.05)
    _box("SM_Proj_LampDoor", coll, (0.012, 0.36, 0.36), (0.186, 0.98, 0.0), M["enamel"], root, 0.01)
    for i, z in enumerate((-0.12, 0.12)):
        _box(f"SM_Proj_Latch{i}", coll, (0.02, 0.05, 0.025), (0.196, 0.82, z), M["steel"], root, 0.004)
    for i in range(9):
        _box(f"SM_Proj_Fin{i}", coll, (0.37, 0.012, 0.04), (0, 0.76 + i * 0.055, 0.33), M["steel"], root, 0.002)
    _cyl("SM_Proj_Chimney", coll, 0.075, 0.55, Matrix.Translation((0, 1.02, 0.61)), M["steel"], root, 48)
    # reel arms on the -X side, spindles point +X toward the operator
    for tag, at in (("Feed", FEED_AT), ("Takeup", TAKEUP_AT)):
        z0, z1 = (0.24, at.z) if at.z > 0 else (at.z, -0.24)
        _box(f"SM_Proj_{tag}Arm", coll, (0.03, 0.06, z1 - z0 + 0.04), (-0.06, at.y, (z0 + z1) / 2), M["enamel"], root, 0.004)
        _box(f"SM_Proj_{tag}ArmFoot", coll, (0.08, 0.06, 0.05), (-0.06, at.y, at.z), M["enamel"], root, 0.004)
    P["spindle"] = _cyl("SM_Proj_FeedSpindle", coll, 0.011, 0.11, Matrix.Translation((-0.045, 0, 0)) @ ALONG_X, M["steel"], root, 24)
    P["spindle"].location = FEED_AT
    P["takeup_spindle"] = _cyl("SM_Proj_TakeupSpindle", coll, 0.011, 0.11, Matrix.Translation((-0.045, 0, 0)) @ ALONG_X,
                               M["steel"], root, 24)
    P["takeup_spindle"].location = TAKEUP_AT
    P["feed_reel"] = _reel("SM_Reel_Feed", coll, M, PACK_R, root)
    P["takeup_reel"] = _reel("SM_Reel_Takeup", coll, M, 0.07, root)
    P["takeup_reel"].location = TAKEUP_AT
    P["film_path"] = _film_path(coll, M, root)
    _animate_reels(P)
    return P


def _film_path(coll, M, root):
    """35 mm ribbon (width along X) from the feed pack, over the upper sprocket, a loop, through the gate
    behind the lens, the intermittent sprocket, a second loop, the lower sprocket, down to the take-up."""
    path = [(FEED_AT.y - 0.02, FEED_AT.z - PACK_R), (0.455, 0.25), (0.452, 0.14), (0.47, 0.07), (0.50, 0.03),
            (0.42, 0.04), (0.33, 0.04), (0.32, 0.0), (0.325, -0.05), (0.355, -0.09), (0.47, -0.10),
            (0.49, -0.13), (0.452, -0.15), (0.455, -0.25), (TAKEUP_AT.y - 0.06, TAKEUP_AT.z + 0.04)]
    me = bpy.data.meshes.new("SM_Proj_Film")
    bm = bmesh.new()
    rows = [(bm.verts.new((-0.0175, y, z)), bm.verts.new((0.0175, y, z))) for y, z in path]
    for (a0, a1), (b0, b1) in zip(rows, rows[1:]):
        bm.faces.new((a0, a1, b1, b0))
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("SM_Proj_Film", me)
    coll.objects.link(ob)
    me.materials.append(M["film"])
    ob.parent = root
    sol = ob.modifiers.new("Thickness", "SOLIDIFY")
    sol.thickness = 0.0006
    return ob


def _animate_reels(P):
    """Action FP_ReelSeat: the reel slides onto the spindle (seated at frame 9), then spins up from 12.
    Feed and take-up turn the same way, the take-up faster (smaller pack)."""
    reel = P["feed_reel"]
    reel.location = FEED_AT + Vector((SLIDE, 0, 0))
    reel.keyframe_insert("location", frame=1)
    reel.location = FEED_AT + Vector((0.012, 0, 0))
    reel.keyframe_insert("location", frame=SEATED_FRAME - 2)
    reel.location = FEED_AT
    reel.keyframe_insert("location", frame=SEATED_FRAME)
    reel.rotation_euler = (0, 0, 0)
    reel.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM)
    # spin-up: about 1.5 turns over the next second, then 2 turns per second (film at 24 fps on a full reel)
    reel.rotation_euler = (-2 * math.pi * 1.5, 0, 0)
    reel.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM + 24)
    reel.rotation_euler = (-2 * math.pi * 5.5, 0, 0)
    reel.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM + 72)
    reel.animation_data.action.name = "FP_ReelSeat"
    tk = P["takeup_reel"]
    tk.rotation_euler = (0, 0, 0)
    tk.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM)
    tk.rotation_euler = (-2 * math.pi * 3.5, 0, 0)
    tk.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM + 24)
    tk.rotation_euler = (-2 * math.pi * 12.5, 0, 0)
    tk.keyframe_insert("rotation_euler", index=0, frame=SPIN_FROM + 72)
    tk.animation_data.action.name = "FP_TakeupSpin"
