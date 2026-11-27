"""Premium recliner: base (seat, walnut-topped arms, plinth), hinged back and footrest.
Origin = floor under seat centre, front faces -Y. Back/Footrest origins sit on their hinges.

The sitter's eye is NOT rigid with the back: a reclining body slides and the head pitches only
~17 deg while the back turns 50 deg, so EMPTY_Eye follows the spec's measured eye path
(upright 1.12 m -> reclined 0.95 m, 0.30 m back) instead of riding the back."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import (DIMS, box, box_uv, join_into, loft, material, new_object, reset_collection,
                    set_mats, tris, vendor)

D = DIMS["recliner"]
COLL = "COL_Recliner"
PARTS = ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Footrest", "SM_Recliner_Glow",
         "SM_Recliner_Linkage"]
HALF = D["width"] / 2          # 0.40
ARM_IN = 0.30                  # arm inner face |x|
FRONT = -0.36                  # base front face y
HINGE_BACK = (0.0, 0.20, 0.50)
HINGE_FOOT = (0.0, FRONT - 0.0015, 0.40)
BACK_LEN = 0.61                # hinge -> back top along the back
BACK_THICK = 0.14
FOOT_LEN, FOOT_THICK = 0.36, 0.06
FOOT_OPEN_DEG = 82             # hangs down closed -> 8 deg below horizontal open
EYE_UP = (0.0, 0.0, D["eye_upright"])                        # spec: no fore/aft offset upright
EYE_RECL = (0.0, D["eye_back_shift"], D["eye_reclined"])     # spec: about 0.30 m back when reclined
_SLIDE = [0.0]                 # footrest linkage travel at t = 1, solved at build for the spec reach

_A0 = math.radians(D["back_deg"][0])
_DIR = Vector((0.0, -math.cos(_A0), math.sin(_A0)))     # up the back, upright pose
_NRM = Vector((0.0, -math.sin(_A0), -math.cos(_A0)))    # out of the back's front face


def _bp(x, s, u):
    """Back-local point: x across, s up the back from the hinge, u out of the front face."""
    return Vector((x, 0, 0)) + _DIR * s + _NRM * u


def _back(coll):
    rings = []
    for s in (0.0, 0.05, 0.25, 0.42, 0.50, 0.56, 0.61):
        k = max(0.0, (s - 0.42) / 0.19)
        w = 0.27 + 0.025 * k                                   # wings flare at the head
        bulge = 0.03 * math.exp(-((s - 0.22) / 0.10) ** 2) + 0.05 * math.exp(-((s - 0.54) / 0.05) ** 2)
        front = []
        for x in (-w, -w + 0.025, -0.10, -0.09, -0.08, 0.08, 0.09, 0.10, w - 0.025, w):
            u = bulge + (0.035 * k if abs(x) > w - 0.03 else 0.0)  # wings wrap forward
            if abs(abs(x) - 0.09) < 1e-6 and 0.03 < s < 0.6:
                u -= 0.007                                      # channel stitches
            if abs(x) == w:
                u -= 0.012
            front.append(_bp(x, s, u))
        T = BACK_THICK  # rear upholstery panel framed by a reveal seam down each side
        rear = [_bp(x, s, -T + du) for x, du in (
            (w - 0.01, 0.0), (w - 0.04, 0.0), (w - 0.045, 0.012), (w - 0.05, 0.0),
            (-w + 0.05, 0.0), (-w + 0.045, 0.012), (-w + 0.04, 0.0), (-w + 0.01, 0.0))]
        rings.append(front + rear)
    ob = loft("SM_Recliner_Back", rings, coll)
    vendor("apply_stack").run(objects=[ob.name], preset="midpoly", apply=True, width=0.01, segments=2)
    # hinge axle, coaxial with the hinge line: stays put while the back turns, touches both arms
    axle = bmesh.new()
    bmesh.ops.create_cone(axle, cap_ends=True, segments=8, radius1=0.02, radius2=0.02,
                          depth=2 * (ARM_IN - 0.001), matrix=Matrix.Rotation(math.radians(90), 4, "Y"))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tmp = bpy.data.meshes.new("SM_tmp_axle")
    axle.to_mesh(tmp)
    axle.free()
    bm.from_mesh(tmp)
    bm.to_mesh(ob.data)
    bm.free()
    bpy.data.meshes.remove(tmp)
    ob.location = HINGE_BACK
    return ob


def _glow(coll, back):
    """Stitch-line glow strip along the back's rear top edge (emission mask); child of the back."""
    ob = box("SM_Recliner_Glow", (0.50, 0.014, 0.014), (0, 0, 0), coll)
    m = Matrix((( 1, 0, 0), (0, -_NRM.y, _DIR.y), (0, -_NRM.z, _DIR.z))).to_4x4()
    # columns: x, -n (toward rear), up the back
    m = Matrix(((1, 0, 0, 0), (0, -_NRM.y, _DIR.y, 0), (0, -_NRM.z, _DIR.z, 0), (0, 0, 0, 1)))
    ob.data.transform(m)
    ob.location = _bp(0, BACK_LEN - 0.012, -BACK_THICK + 0.004)
    ob.parent = back
    ob.matrix_parent_inverse = Matrix.Identity(4)
    return ob


def _footrest(coll):
    ob = box("SM_Recliner_Footrest", (0.54, FOOT_THICK, FOOT_LEN), (0, 0, 0), coll)
    ob.data.transform(Matrix.Translation((0, -FOOT_THICK / 2, -FOOT_LEN / 2)))
    vendor("apply_stack").run(objects=[ob.name], preset="midpoly", apply=True, width=0.012, segments=2)
    ob.location = HINGE_FOOT
    return ob


def _base(coll, leather, walnut, metal):
    mats = [leather, walnut, metal]
    w = 0.29
    sec = [(-w, 0.34), (-w, 0.455), (-w + 0.015, 0.478), (-0.11, 0.482), (-0.098, 0.47), (-0.086, 0.482),
           (0.086, 0.482), (0.098, 0.47), (0.11, 0.482), (w - 0.015, 0.478), (w, 0.455), (w, 0.34)]
    # rear bolster rises to 0.53 so the back's hinge axle is hidden from the front
    rings = [[(x, y, z - drop if z > 0.4 else z) for x, z in sec]
             for y, drop in ((FRONT + 0.02, 0.035), (FRONT + 0.05, 0.0), (0.0, 0.0), (0.10, 0.0),
                             (0.15, -0.035), (0.18, -0.05))]
    cushion = loft("SM_Recliner_Base", rings, coll)
    vendor("apply_stack").run(objects=[cushion.name], preset="midpoly", apply=True, width=0.012, segments=2)
    set_mats(cushion, mats, 0)
    parts = []
    plinth = box("SM_tmp_plinth", (2 * w - 0.02, 0.52, 0.36), (0, FRONT + 0.26, 0.18), coll)
    set_mats(plinth, mats, 2)
    parts.append(plinth)
    st = vendor("apply_stack")
    for sgn in (-1, 1):
        cx = sgn * (ARM_IN + HALF) / 2
        side = box(f"SM_tmp_arm{sgn}", (HALF - ARM_IN, 0.58, 0.62), (cx, FRONT + 0.29, 0.31), coll)
        st.run(objects=[side.name], preset="midpoly", apply=True, width=0.025, segments=3)
        set_mats(side, mats, 0)
        # upholstered outer panel (reads as a stitched inset, not a flat slab, from the aisle)
        panel = box(f"SM_tmp_panel{sgn}", (0.012, 0.46, 0.40), (sgn * (HALF + 0.002), FRONT + 0.30, 0.31), coll)
        st.run(objects=[panel.name], preset="midpoly", apply=True, width=0.005, segments=2)
        set_mats(panel, mats, 0)
        parts.append(panel)
        top = box(f"SM_tmp_top{sgn}", (HALF - ARM_IN + 0.004, 0.57, 0.04), (cx, -0.07, 0.635), coll)
        cut = box(f"CUT_cup{sgn}", (0.001, 0.001, 0.001), (0, 0, 0), coll)
        cme = bmesh.new()
        bmesh.ops.create_cone(cme, cap_ends=True, segments=16, radius1=0.034, radius2=0.034, depth=0.08)
        cme.to_mesh(cut.data)
        cme.free()
        cut.location = (cx, FRONT + 0.09, 0.675)
        bpy.context.view_layer.update()
        st.run(objects=[top.name], preset="midpoly", cutters=[cut.name], apply=True, width=0.004, segments=1)
        cm = cut.data
        bpy.data.objects.remove(cut, do_unlink=True)
        bpy.data.meshes.remove(cm)
        set_mats(top, mats, 1)
        parts += [side, top]
    join_into(cushion, parts)
    bm = bmesh.new()  # bevel clamping can collapse a face where grooves sit close: clean them up
    bm.from_mesh(cushion.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
    bm.to_mesh(cushion.data)
    bm.free()
    return cushion


def _linkage(coll, slide):
    """Steel slide bars under the footrest: they travel with the footrest (no rotation) and sit
    inside the plinth when closed, so the open footrest never floats."""
    me = bpy.data.meshes.new("SM_Recliner_Linkage")
    bm = bmesh.new()
    length = slide + 0.06
    for x in (-0.18, 0.18):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((x, length / 2 - 0.005, -0.035))
                              @ Matrix.Diagonal((0.02, length, 0.03, 1)))
    bm.to_mesh(me)
    bm.free()
    ob = new_object("SM_Recliner_Linkage", me, coll)
    ob.location = HINGE_FOOT
    return ob


def build_recliner():
    coll = reset_collection(COLL)
    leather = material("M_Leather", (0.22, 0.03, 0.03, 1))
    walnut = material("M_Walnut", (0.20, 0.10, 0.05, 1))
    metal = material("M_MetalDark", (0.08, 0.07, 0.06, 1))
    glow = material("M_Glow", (1, 1, 1, 1))
    base = _base(coll, leather, walnut, metal)
    back = _back(coll)
    set_mats(back, [leather, metal])
    for p in back.data.polygons:  # the hinge axle is bare metal
        if p.center.y ** 2 + p.center.z ** 2 < 0.025 ** 2:
            p.material_index = 1
    foot = _footrest(coll)
    set_mats(foot, [leather])
    strip = _glow(coll, back)
    set_mats(strip, [glow])
    eye = bpy.data.objects.new("EMPTY_Eye", None)
    eye.empty_display_size = 0.05
    coll.objects.link(eye)
    for n in PARTS[:4]:
        box_uv(bpy.data.objects[n])
    # solve the footrest linkage travel so the open footrest reaches the spec distance
    _SLIDE[0] = 0.0
    pose_recliner(1)
    lo = min((foot.matrix_world @ v.co).y for v in foot.data.vertices)
    _SLIDE[0] = max(0.0, lo - (FRONT - D["footrest_reach"]))
    link = _linkage(coll, _SLIDE[0])
    set_mats(link, [metal])
    box_uv(link)
    pose_recliner(0)
    from materials import apply_materials
    apply_materials("recliner")
    return {"objects": list(PARTS), "tris": sum(tris(bpy.data.objects[n]) for n in PARTS)}


def pose_recliner(t):
    """t 0 = upright, 1 = reclined: back 100 -> 150 deg, footrest swings out on its linkage."""
    t = min(1.0, max(0.0, t))
    O = bpy.data.objects
    O["SM_Recliner_Back"].rotation_euler.x = -math.radians((D["back_deg"][1] - D["back_deg"][0]) * t)
    foot = O["SM_Recliner_Footrest"]
    foot.rotation_euler.x = -math.radians(FOOT_OPEN_DEG * t)
    foot.location = (HINGE_FOOT[0], HINGE_FOOT[1] - _SLIDE[0] * t, HINGE_FOOT[2])
    if "SM_Recliner_Linkage" in O:
        O["SM_Recliner_Linkage"].location = foot.location
    O["EMPTY_Eye"].location = Vector(EYE_UP).lerp(Vector(EYE_RECL), t)
    bpy.context.view_layer.update()


def eye_point(t):
    pose_recliner(t)
    return tuple(bpy.data.objects["EMPTY_Eye"].matrix_world.translation)


def back_angle():
    """Current back angle from the horizontal seat, degrees (100 upright)."""
    d = bpy.data.objects["SM_Recliner_Back"].matrix_world.to_3x3() @ _DIR
    return math.degrees(math.atan2(d.z, -d.y))


def hinges():
    return {"back": list(HINGE_BACK), "footrest": list(HINGE_FOOT)}
