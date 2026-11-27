"""Standard cinema seat (Silver/Gold), hero mesh. Origin = floor under seat centre, front faces -Y."""
import math

import bmesh
import bpy
from mathutils import Matrix

from common import DIMS, apply_modifiers, box, box_uv, loft, material, new_object, reset_collection, tris, vendor

D = DIMS["standard"]
HALF = 0.235            # shell half width; arm at x -0.31..-0.24 keeps shell + arm inside 0.55
ARM_X, ARM_W = -0.275, 0.07
COLL = "COL_SeatStandard"
PARTS = ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_ArmEnd",
         "SM_SeatStd_Plate", "SM_SeatStd_Leg"]

# Side section of the shell (y, z): seat pan + lumbar-curved back, 10 deg past vertical.
_T = math.tan(math.radians(D["back_tilt_deg"]))
PROFILE = [
    (-0.29, 0.33), (-0.30, 0.36), (-0.28, 0.385), (0.16, 0.385), (0.17, 0.42),
    (0.178, 0.55), (0.20, 0.70), (0.25, 0.86), (0.285, 1.035), (0.30, 1.055),
    (0.345, 1.05), (0.358, 1.00), (0.30, 0.68), (0.245, 0.38), (0.22, 0.33),
]


def _shell(coll):
    xs = sorted([-HALF + 2 * HALF * i / 8 for i in range(9) if i not in (3, 5)] + [s * v for s in (-1, 1) for v in (0.066, 0.078, 0.09)])
    rings = []
    for x in xs:
        xn = x / HALF
        groove = abs(abs(x) - 0.078) < 1e-6      # vertical channel seams on the back's face
        ring = []
        for i, (y, z) in enumerate(PROFILE):
            if groove and 5 <= i <= 7:
                y += 0.012
            t = max(0.0, (z - 0.45) / 0.6)
            yy = y - 0.04 * xn * xn * t            # cupped back: sides wrap forward
            zz = z - 0.025 * xn * xn * max(0.0, (z - 0.9) / 0.15)  # wing-shaped top
            ring.append((x, yy, zz))
        rings.append(ring)
    ob = loft("SM_SeatStd_Shell", rings, coll)
    return ob


def _cushion(coll):
    w = D["cushion_width"] / 2
    sec = [(-w, 0.375), (-w, 0.43), (-w + 0.012, 0.452), (-0.09, 0.457), (-0.078, 0.446),
           (-0.066, 0.457), (0.066, 0.457), (0.078, 0.446), (0.09, 0.457), (w - 0.012, 0.452),
           (w, 0.43), (w, 0.375)]
    rings = []
    for y, drop in ((-0.295, 0.03), (-0.285, 0.008), (-0.26, 0.0), (0.0, 0.0), (0.15, 0.0)):
        rings.append([(x, y, z - drop if z > 0.4 else z) for x, z in sec])
    return loft("SM_SeatStd_Cushion", rings, coll)


def _arm(name, x, coll):
    """Post + padded top joined into one mesh, cupholder recess cut at the front."""
    pad = box(name, (ARM_W, 0.46, 0.04), (x, -0.04, 0.64), coll)
    post = box(name + "_post", (0.03, 0.26, 0.625), (x, 0.02, 0.3125), coll)
    cut_me = bpy.data.meshes.new("CUT_Cup")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.026, radius2=0.026, depth=0.07)
    bm.to_mesh(cut_me)
    bm.free()
    cut = bpy.data.objects.new("CUT_Cup", cut_me)
    coll.objects.link(cut)
    cut.location = (x, -0.21, 0.665)
    bpy.context.view_layer.update()
    st = vendor("apply_stack")
    st.run(objects=[name], preset="midpoly", cutters=["CUT_Cup"], apply=True, width=0.004, segments=2)
    st.run(objects=[post.name], preset="midpoly", apply=True, width=0.004, segments=1)
    bpy.data.objects.remove(cut, do_unlink=True)
    bpy.data.meshes.remove(cut_me)
    # join post into pad (data API: bmesh merge)
    bm = bmesh.new()
    bm.from_mesh(pad.data)
    tmp = post.data.copy()
    tmp.transform(Matrix.Translation(post.location - pad.location))
    bm.from_mesh(tmp)
    bm.to_mesh(pad.data)
    bm.free()
    nm = post.data
    bpy.data.objects.remove(post, do_unlink=True)
    bpy.data.meshes.remove(nm)
    bpy.data.meshes.remove(tmp)
    return pad


def _assign(ob, mats, pick=None):
    ob.data.materials.clear()
    for m in mats:
        ob.data.materials.append(m)
    if pick:
        for p in ob.data.polygons:
            p.material_index = pick(p)


def build_standard():
    coll = reset_collection(COLL)
    fabric = material("M_FabricSeat", (0.05, 0.06, 0.09, 1))
    armpad = material("M_ArmPad", (0.03, 0.03, 0.03, 1))
    metal = material("M_MetalDark", (0.08, 0.07, 0.06, 1))
    glow = material("M_Glow", (1, 1, 1, 1))

    shell = _shell(coll)
    cushion = _cushion(coll)
    arm_l = _arm("SM_SeatStd_ArmL", ARM_X, coll)
    arm_end = _arm("SM_SeatStd_ArmEnd", -ARM_X, coll)
    plate = box("SM_SeatStd_Plate", (0.09, 0.016, 0.03), (0.0, 0.356, 0.985), coll)
    plate.rotation_euler = (math.radians(-10), 0, 0)
    leg = box("SM_SeatStd_Leg", (0.10, 0.20, 0.335), (0.0, 0.02, 0.1675), coll)
    bpy.context.view_layer.update()

    for ob in (plate, leg):
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob],
                                       selected_editable_objects=[ob]):
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    st = vendor("apply_stack")
    st.run(objects=[shell.name], preset="midpoly", apply=True, width=0.008, segments=2)
    st.run(objects=[cushion.name], preset="midpoly", apply=True, width=0.004, segments=2)
    st.run(objects=[plate.name, leg.name], preset="midpoly", apply=True, width=0.003, segments=1)

    # piping strip on the back's top edge drives the status glow
    _assign(shell, [fabric, glow], lambda p: 1 if p.center.z > 1.0 and p.normal.z > 0.6 else 0)
    _assign(cushion, [fabric])
    for arm in (arm_l, arm_end):
        _assign(arm, [armpad, metal], lambda p, a=arm: 0 if p.center.z + a.location.z > 0.617 else 1)
    _assign(plate, [metal])
    _assign(leg, [metal])
    for n in PARTS:
        box_uv(bpy.data.objects[n])
    return {"objects": list(PARTS), "tris": sum(tris(bpy.data.objects[n]) for n in PARTS)}
