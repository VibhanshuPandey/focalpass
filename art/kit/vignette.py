"""Review vignette: a slice of a premium hall assembled from the kit (linked meshes, no new
geometry except the floor tiers and screen). Used for owner looks; not exported."""
import math

import bpy
from mathutils import Vector

from common import material, reset_collection

COLL = "COL_Vignette"
STD = ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_Plate", "SM_SeatStd_Leg"]
REC = ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Footrest", "SM_Recliner_Linkage"]
WALL_X = 4.2


def _inst(coll, src, name, loc, rot_z=0.0, parent=None):
    s = bpy.data.objects[src]
    ob = bpy.data.objects.new(name, s.data)
    coll.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (s.rotation_euler.x if parent is None and src in ("SM_Recliner_Back",) else 0, 0, rot_z)
    if parent:
        ob.parent = parent
    return ob


def _slab(coll, name, x0, x1, y0, y1, z0, z1, mat):
    import bmesh
    from mathutils import Matrix
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
                          @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)))
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def build_vignette(recline=0.0, reclined_seats=()):
    """recline: pose for every recliner (0 upright .. 1 reclined); reclined_seats: recliner indices
    (0-5, left to right) fully reclined regardless. Adds VG_Cam (overview) and VG_SeatCam (eye of
    recliner 2: 70 deg FOV looking at the screen centre, the app's seat view)."""
    import seat_recliner as sr
    from materials import apply_materials
    coll = reset_collection(COLL)
    apply_materials("hall")
    for o in list(bpy.data.objects):
        if o.name.startswith("VG_") and o.users == 0:
            bpy.data.objects.remove(o)
    carpet = bpy.data.materials["M_Carpet"]
    riser = bpy.data.materials["M_MetalDark"]
    screen = material("M_Screen", (0.6, 0.65, 0.75, 1))
    b = next(n for n in screen.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Emission Color"].default_value = (0.55, 0.62, 0.8, 1)
    b.inputs["Emission Strength"].default_value = 1.4

    # floor + stadium tiers (rows: two standard, one recliner)
    _slab(coll, "VG_Floor", -WALL_X, WALL_X, -7.5, 4.5, -0.05, 0.0, carpet)
    rows = [("std", 0.0, 0.0), ("std", 1.05, 0.35), ("rec", 2.65, 0.75)]
    for i, (_, y, z) in enumerate(rows[1:], 1):
        _slab(coll, f"VG_Tier{i}", -WALL_X + 0.001 * i, WALL_X - 0.001 * i, y - 0.55, 4.5, 0.0, z, carpet)
        nose = _slab(coll, f"VG_Nose{i}", -WALL_X + 0.002 * i, WALL_X - 0.002 * i, y - 0.552, y - 0.548, z - 0.03, z, riser)
    n = 0
    for kind, y, z in rows:
        if kind == "std":
            for k in range(10):
                x = -2.475 + 0.55 * k
                for part in STD:
                    _inst(coll, part, f"VG_{part}_{n}", (x, y, z))
                n += 1
            _inst(coll, "SM_SeatStd_ArmEnd", f"VG_ArmEnd_{n}", (2.475, y, z))
        else:
            for k in range(6):
                x = -2.05 + 0.82 * k
                t = 1.0 if k in reclined_seats else recline
                base = _inst(coll, "SM_Recliner_Base", f"VG_RecBase_{n}", (x, y, z))
                h = sr.HINGE_BACK
                back = _inst(coll, "SM_Recliner_Back", f"VG_RecBack_{n}", (x, y + h[1], z + h[2]))
                back.rotation_euler.x = -math.radians(50 * t)
                glow = _inst(coll, "SM_Recliner_Glow", f"VG_RecGlow_{n}", bpy.data.objects["SM_Recliner_Glow"].location, parent=back)
                glow.matrix_parent_inverse.identity()
                hf = sr.HINGE_FOOT
                foot = _inst(coll, "SM_Recliner_Footrest", f"VG_RecFoot_{n}", (x, y + hf[1] - sr._SLIDE[0] * t, z + hf[2]))
                foot.rotation_euler.x = -math.radians(sr.FOOT_OPEN_DEG * t)
                if k == 2:
                    seat_eye = Vector((x, y, z)) + Vector(sr.EYE_UP).lerp(Vector(sr.EYE_RECL), t)
                _inst(coll, "SM_Recliner_Linkage", f"VG_RecLink_{n}", foot.location.copy())
                n += 1

    # shell: side walls behind the panels, ceiling (review scene only)
    shell = bpy.data.materials["M_AcousticFabric"]
    for side in (-1, 1):
        x = side * WALL_X
        _slab(coll, f"VG_Wall_{side}", min(x, x + side * 0.1), max(x, x + side * 0.1), -7.5, 4.5, 0.0, 7.5, shell)
    _slab(coll, "VG_Ceiling", -WALL_X, WALL_X, -7.5, 4.5, 7.5, 7.6, shell)
    _slab(coll, "VG_BackWall", -WALL_X, WALL_X, 4.5, 4.6, 0.0, 7.5, shell)
    # walls: acoustic panels both sides, cove strips, speakers, exit sign
    for side in (-1, 1):
        rz = math.radians(-90 * side)  # module front (-Y) turned to face into the room
        x = side * WALL_X
        for j in range(10):
            _inst(coll, "SM_WallPanel", f"VG_Panel_{side}_{j}", (x, -7.2 + 1.2 * j, 0.0), rz)
        for j in range(5):
            _inst(coll, "SM_CoveStrip", f"VG_Cove_{side}_{j}", (x, -6.0 + 2.0 * j, 3.3), rz)
        for j, y in enumerate((-3.0, 0.5, 3.0)):
            _inst(coll, "SM_Speaker", f"VG_Spk_{side}_{j}", (x, y, 2.6), rz)
    _inst(coll, "SM_ExitSign", "VG_Exit", (WALL_X, -5.0, 2.5), math.radians(-90))
    # aisle step lights on the riser noses + rail
    for i, (_, y, z) in enumerate(rows[1:], 1):
        _inst(coll, "SM_StepLight", f"VG_Step_{i}", (3.3, y - 0.552, z - 0.12))
    _inst(coll, "SM_HandRail", "VG_Rail", (3.75, 0.6, 0.35))

    # screen (Scope 2.39:1) and Flat masking curtains at its edges
    _slab(coll, "VG_Screen", -3.6, 3.6, -6.52, -6.5, 1.0, 1.0 + 7.2 / 2.39, screen)
    for side in (-1, 1):
        _inst(coll, "SM_MaskCurtain", f"VG_Mask_{side}", (side * 3.85, -6.4, 6.5))

    # practical light: cove wash on each wall + spill from the screen
    for side in (-1, 1):
        for j in range(5):
            ld = bpy.data.lights.get(f"VG_CoveLight_{side}_{j}") or bpy.data.lights.new(f"VG_CoveLight_{side}_{j}", "AREA")
            ld.energy, ld.size, ld.color, ld.shape = 90, 1.9, (1.0, 0.8, 0.6), "SQUARE"
            ob = bpy.data.objects.new(f"VG_CoveLight_{side}_{j}", ld)
            coll.objects.link(ob)
            ob.location = (side * (WALL_X - 0.06), -6.0 + 2.0 * j, 3.32)
            ob.rotation_euler = (0, math.radians(180 - 15 * side), 0)  # up, grazing the wall (indirect cove)
    ld = bpy.data.lights.get("VG_ScreenSpill") or bpy.data.lights.new("VG_ScreenSpill", "AREA")
    ld.energy, ld.size, ld.color = 900, 7.0, (0.6, 0.68, 0.9)
    sp = bpy.data.objects.new("VG_ScreenSpill", ld)
    coll.objects.link(sp)
    sp.location = (0, -6.3, 2.5)
    sp.rotation_euler = (math.radians(-90), 0, 0)

    # pre-show house lights: warm downlights over the seating
    for i, (x, y) in enumerate((x, y) for x in (-2.2, 0.0, 2.2) for y in (-0.2, 2.2)):
        ld = bpy.data.lights.get(f"VG_Down_{i}") or bpy.data.lights.new(f"VG_Down_{i}", "SPOT")
        ld.energy, ld.color, ld.spot_size, ld.spot_blend = 260, (1.0, 0.82, 0.62), math.radians(70), 0.6
        ob = bpy.data.objects.new(f"VG_Down_{i}", ld)
        coll.objects.link(ob)
        ob.location = (x, y, 6.0)

    cam_d = bpy.data.cameras.get("VG_Cam") or bpy.data.cameras.new("VG_Cam")
    cam_d.lens = 20
    cam = bpy.data.objects.new("VG_Cam", cam_d)
    coll.objects.link(cam)
    cam.location = (-3.6, 4.2, 2.9)
    d = Vector((0.6, -5.0, 1.4)) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    sd = bpy.data.cameras.get("VG_SeatCam") or bpy.data.cameras.new("VG_SeatCam")
    sd.sensor_fit, sd.angle = "HORIZONTAL", math.radians(70)
    seat = bpy.data.objects.new("VG_SeatCam", sd)
    coll.objects.link(seat)
    seat.location = seat_eye
    d = Vector((0.0, -6.5, 1.0 + 7.2 / 2.39 / 2)) - seat_eye
    seat.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return {"objects": len(coll.objects), "seat_eye": tuple(round(v, 3) for v in seat_eye)}
