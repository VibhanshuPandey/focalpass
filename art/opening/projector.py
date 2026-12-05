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
PACK_R = 0.176         # film wound on it: a near-full 2000 ft reel, past the window ends
REEL_W = 0.045         # flange to flange
FEED_AT = Vector((0.0, 0.40, 0.66))
TAKEUP_AT = Vector((0.0, 0.40, -0.66))
SPIN_FROM = 2          # frame 1 is the poster (still); the press starts the spin
SPIN_REV_S = 0.8       # steady feed speed; real 35 mm on a full reel is ~0.45 rev/s, pushed so the motion reads
SPIN_UP_TO = 20        # eased up to speed by this frame
TAKEUP_PACK = 0.09
LEAK_LEVELS = (6.0, 1.0, 5.0, 2.0, 4.0)   # emission at the strike frame and the flicker after it (was 45, 6, 38, 14, 30: blown-out white lines)
LEAK_STRIKE_F = 61     # the lamp strikes on this frame (build_opening.STRIKE_F): light leaks out of the lamphouse first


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
        "glass": _mat("M_LensGlass", (0.9, 0.95, 1.0), 0.02, transmission=1.0),
        "lamp": _mat("M_ProjLamp", (1.0, 0.96, 0.9), 0.3, emit=(1.0, 0.93, 0.82)),
    } | _reel_materials()


def _rings(nt, scale, distortion=0.0):
    """Wave texture as rings around the reel axis (X), in the object's own space so they turn with it."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    w = nt.nodes.new("ShaderNodeTexWave")
    w.wave_type, w.rings_direction = "RINGS", "X"
    w.inputs["Scale"].default_value = scale
    w.inputs["Distortion"].default_value = distortion
    w.inputs["Detail"].default_value = 0.0
    nt.links.new(tc.outputs["Object"], w.inputs["Vector"])
    return w


def _reel_materials():
    """Brushed aluminium (concentric lathe lines, anisotropic) and wound film (layered wraps)."""
    alu = bpy.data.materials.get("M_ReelAlu") or bpy.data.materials.new("M_ReelAlu")
    nt = alu.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    b.inputs["Base Color"].default_value = (0.62, 0.62, 0.63, 1)
    b.inputs["Metallic"].default_value = 1.0
    b.inputs["Anisotropic"].default_value = 0.6
    tan = nt.nodes.new("ShaderNodeTangent")
    tan.direction_type, tan.axis = "RADIAL", "X"
    nt.links.new(tan.outputs["Tangent"], b.inputs["Tangent"])
    lines = _rings(nt, 420.0, 0.6)                          # fine lathe lines
    rough = nt.nodes.new("ShaderNodeMapRange")
    rough.inputs["To Min"].default_value, rough.inputs["To Max"].default_value = 0.34, 0.5
    smudge = nt.nodes.new("ShaderNodeTexNoise")              # handling marks
    smudge.inputs["Scale"].default_value = 9.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "FLOAT"
    mix.inputs["Factor"].default_value = 0.35
    nt.links.new(lines.outputs["Fac"], mix.inputs["A"])
    nt.links.new(smudge.outputs["Fac"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], rough.inputs["Value"])
    nt.links.new(rough.outputs["Result"], b.inputs["Roughness"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0002
    nt.links.new(lines.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])

    film = bpy.data.materials.get("M_FilmStock") or bpy.data.materials.new("M_FilmStock")
    nt = film.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    b.inputs["Roughness"].default_value = 0.3
    b.inputs["Coat Weight"].default_value = 0.5
    b.inputs["Coat Roughness"].default_value = 0.12             # base side sheen
    wraps = _rings(nt, 500.0, 0.0)                         # film layers, fine concentric lines
    bands = _rings(nt, 18.0, 0.3)                           # slightly uneven winding tension
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.012, 0.010, 0.009, 1)
    ramp.color_ramp.elements[1].color = (0.022, 0.017, 0.014, 1)
    nt.links.new(bands.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.05
    bump.inputs["Distance"].default_value = 0.0003
    nt.links.new(wraps.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return {"alu": alu, "film": film}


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
    """35 mm projection reel, origin at the hub centre, axis along X: two pressed aluminium flanges with
    WINDOWS teardrop cut-outs and a rolled rim, a steel hub with a square drive hole and key slot, and the
    wound film pack. Returns (hub, [flange, flange])."""
    hub = _obj(name, coll, _hub_bm, M["steel"], parent)
    flanges = []
    for side in (-1, 1):
        x = side * (REEL_W / 2)
        fl = _obj(f"{name}_Flange{side}", coll, lambda bm, x=x, side=side: _flange(bm, x, side), M["alu"], hub)
        for p in fl.data.polygons:                     # pressed sheet: flat faces, long fill triangles
            p.use_smooth = False
        flanges.append(fl)
    _cyl(f"{name}_Pack", coll, pack_r, REEL_W - 0.004, ALONG_X, M["film"], hub, 128)
    return hub, flanges


def _hub_bm(bm):
    """Hub boss through both flanges with a square drive hole (16 mm) and a key slot, axis X."""
    segs, r, hole, w = 48, 0.032, 0.008, REEL_W / 2 + 0.006
    outer = [Vector((0, r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs))) for i in range(segs)]
    # inner outline: a square with a key notch, resampled to the same vertex count so rings bridge cleanly
    sq = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        c, s = math.cos(a), math.sin(a)
        k = hole / max(abs(c), abs(s))
        if abs(a - math.pi / 2) < 0.12:                 # key slot on top
            k = hole * 1.6
        sq.append(Vector((0, k * c, k * s)))
    rings = []
    for x in (-w, w):
        rings.append(([bm.verts.new(p + Vector((x, 0, 0))) for p in outer], [bm.verts.new(p + Vector((x, 0, 0))) for p in sq]))
    (o0, i0), (o1, i1) = rings
    for j in range(segs):
        k = (j + 1) % segs
        bm.faces.new((o0[j], o0[k], o1[k], o1[j]))        # outside
        bm.faces.new((i1[j], i1[k], i0[k], i0[j]))        # drive hole wall
        bm.faces.new((o0[k], o0[j], i0[j], i0[k]))        # back face
        bm.faces.new((o1[j], o1[k], i1[k], i1[j]))        # front face
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


WINDOWS = 6
WIN_IN = (0.068, 0.016)     # (centre radius, circle radius) of each window's narrow end
WIN_OUT = (0.138, 0.034)    # ... and its wide end


def _window_outline(a0, n=40):
    """Teardrop window (convex hull of two circles on the ray at angle a0), flange-plane (y, z) points."""
    def circ(rc, rr, k):
        return [(rc * math.cos(a0) + rr * math.cos(t), rc * math.sin(a0) + rr * math.sin(t))
                for t in (2 * math.pi * i / k for i in range(k))]
    pts = circ(*WIN_IN, n) + circ(*WIN_OUT, n)
    pts.sort()
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def _inside(poly, y, z):
    c, j = False, len(poly) - 1
    for i in range(len(poly)):
        (yi, zi), (yj, zj) = poly[i], poly[j]
        if (zi > z) != (zj > z) and y < (yj - yi) * (z - zi) / (zj - zi) + yi:
            c = not c
        j = i
    return c


def _flange(bm, x, side):
    """Pressed aluminium flange in the plane x (axis X), 2.5 mm thick: rim circle, hub hole and the teardrop
    windows as closed outlines, filled between them (so the windows stay open with smooth edges), then a
    rolled bead on the rim."""
    t = 0.0025

    def loop(pts):
        vs = [bm.verts.new((x, y, z)) for y, z in pts]
        return [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]

    A = 192
    edges = loop([(REEL_R * math.cos(2 * math.pi * j / A), REEL_R * math.sin(2 * math.pi * j / A)) for j in range(A)])
    edges += loop([(0.03 * math.cos(2 * math.pi * j / 48), 0.03 * math.sin(2 * math.pi * j / 48)) for j in range(48)])
    for i in range(WINDOWS):
        edges += loop(_window_outline(math.pi / 2 + i * 2 * math.pi / WINDOWS))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges, normal=Vector((side, 0, 0)))
    ext = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    bmesh.ops.translate(bm, vec=(side * t, 0, 0), verts=[v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.create_cone(bm, cap_ends=False, segments=A, radius1=REEL_R + 0.002, radius2=REEL_R + 0.002,
                          depth=0.007, matrix=Matrix.Translation((x + side * 0.0025, 0, 0)) @ ALONG_X)
    # a pressed stiffening ring between the windows and the rim
    bmesh.ops.create_cone(bm, cap_ends=False, segments=A, radius1=0.176, radius2=0.176, depth=0.004,
                          matrix=Matrix.Translation((x + side * 0.0035, 0, 0)) @ ALONG_X)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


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
    P["leaks"] = _leaks(coll, root)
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
    P["feed_reel"], P["feed_flanges"] = _reel("SM_Reel_Feed", coll, M, PACK_R, root)
    P["feed_reel"].location = FEED_AT
    P["takeup_reel"], P["takeup_flanges"] = _reel("SM_Reel_Takeup", coll, M, TAKEUP_PACK, root)
    P["takeup_reel"].location = TAKEUP_AT
    P["film_path"] = _film_path(coll, M, root)
    _animate_reels(P)
    return P


def _leaks(coll, root):
    """Light leaking out of the lamphouse when the lamp strikes: thin glowing gaps round the door (operator
    side), between the cooling fins on top, and the chimney's mouth. Emission is keyed off until
    LEAK_STRIKE_F, then flickers up (the arc catching) before it settles."""
    m = bpy.data.materials.get("M_LampLeak") or bpy.data.materials.new("M_LampLeak")
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    b.inputs["Emission Color"].default_value = (1.0, 0.86, 0.62, 1)
    s = b.inputs["Emission Strength"]
    for f, e in ((1, 0.0), (LEAK_STRIKE_F - 1, 0.0), (LEAK_STRIKE_F, LEAK_LEVELS[0]), (LEAK_STRIKE_F + 1, LEAK_LEVELS[1]),
                 (LEAK_STRIKE_F + 2, LEAK_LEVELS[2]), (LEAK_STRIKE_F + 3, LEAK_LEVELS[3]), (LEAK_STRIKE_F + 5, LEAK_LEVELS[4])):
        s.default_value = e
        s.keyframe_insert("default_value", frame=f)
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    ad = m.node_tree.animation_data
    for fc in action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves:
        for k in fc.keyframe_points:
            k.interpolation = "CONSTANT"                 # a flicker, not a fade
    out = []
    # door seam: four slivers just proud of the door edge (door: x 0.186, 0.36 x 0.36 at y 0.98, z 0.0)
    for name, size, at in (("Top", (0.004, 0.37, 0.006), (0.193, 0.98, 0.183)),
                           ("Bottom", (0.004, 0.37, 0.006), (0.193, 0.98, -0.183)),
                           ("Front", (0.004, 0.006, 0.36), (0.193, 0.797, 0.0)),
                           ("Back", (0.004, 0.006, 0.36), (0.193, 1.163, 0.0))):
        out.append(_box(f"SM_Proj_Leak{name}", coll, size, at, m, root, 0.0))
    # vents: glow in the gaps under the fins on top of the lamphouse
    out.append(_box("SM_Proj_LeakVents", coll, (0.34, 0.5, 0.004), (0, 0.98, 0.312), m, root, 0.0))
    # chimney mouth
    out.append(_cyl("SM_Proj_LeakChimney", coll, 0.06, 0.004, Matrix.Translation((0, 1.02, 0.884)), m, root, 32))
    return out


def _film_path(coll, M, root):
    """35 mm ribbon (width along X) from the feed pack, over the upper sprocket, a loop, through the gate
    behind the lens, the intermittent sprocket, a second loop, the lower sprocket, down to the take-up."""
    path = [(FEED_AT.y - 0.02, FEED_AT.z - PACK_R), (0.455, 0.25), (0.452, 0.14), (0.47, 0.07), (0.50, 0.03),
            (0.42, 0.04), (0.33, 0.04), (0.32, 0.0), (0.325, -0.05), (0.355, -0.09), (0.47, -0.10),
            (0.49, -0.13), (0.452, -0.15), (0.455, -0.25), (TAKEUP_AT.y - 0.01, TAKEUP_AT.z + TAKEUP_PACK)]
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


def _spin_angle(frame, rev_s):
    """Reel angle (rad) at a frame: still until SPIN_FROM, a smooth ramp of speed to rev_s by SPIN_UP_TO."""
    f = frame - SPIN_FROM
    if f <= 0:
        return 0.0
    ramp = SPIN_UP_TO - SPIN_FROM
    w = 2 * math.pi * rev_s / 24.0              # rad per frame at speed
    if f < ramp:
        u = f / ramp                            # speed = w * smoothstep(u); integrate
        return w * ramp * (u ** 3 - 0.5 * u ** 4)
    return w * (ramp * 0.5 + (f - ramp))


def _animate_reels(P):
    """Actions FP_ReelSpin / FP_TakeupSpin: both reels are mounted from frame 1 and start turning on the
    press. Same direction; the take-up turns faster (smaller pack, same film speed)."""
    for key, rate, name in (("feed_reel", SPIN_REV_S, "FP_ReelSpin"),
                            ("takeup_reel", SPIN_REV_S * PACK_R / TAKEUP_PACK, "FP_TakeupSpin")):
        reel = P[key]
        for f in range(1, 73):
            reel.rotation_euler = (_spin_angle(f, rate), 0, 0)
            reel.keyframe_insert("rotation_euler", index=0, frame=f)
        reel.animation_data.action.name = name
        from bpy_extras.anim_utils import action_get_channelbag_for_slot
        ad = reel.animation_data
        for fc in action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves:
            for k in fc.keyframe_points:
                k.interpolation = "LINEAR"
            fc.extrapolation = "LINEAR"
