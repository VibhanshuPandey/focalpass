"""Review hall: the real venue (src/venue/venues/grand-cinema.json) assembled from the kit, using
the same seat layout maths as src/venue/layout.ts. Review only, never exported.

Axes: engine (x right, y up, z = distance from the screen) -> Blender (X = -x, Y = z, Z = y), which
keeps handedness, so seat 1 stays on the same side as in the app. Seats face the screen centre."""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import ART, material, reset_collection

COLL = "COL_Vignette"
VENUE = os.path.join(os.path.dirname(ART), "src", "venue", "venues", "grand-cinema.json")
STD = ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_Plate", "SM_SeatStd_Leg"]
WALL_X, BACK_Y, CEIL = 8.8, 20.5, 11.0
SEAT_FRONT = {"std": 0.55, "rec": 0.95}   # band in front of the seat origin (seat + legroom)


def layout(venue):
    """Port of layoutVenue(): one record per seat, engine coordinates + Blender transform."""
    seats = []
    for tier in venue["tiers"]:
        for r, row in enumerate(tier["rows"]):
            radius = tier["curveRadius"] + r * tier["rowSpacingZ"]
            apex = tier["baseZ"] + r * tier["rowSpacingZ"]
            centre_z = apex - radius
            y = tier["baseY"] + r * tier["rakeStepY"]
            slots = row["seats"] + len(row["aisles"])
            for n in range(1, row["seats"] + 1):
                block = sum(1 for a in row["aisles"] if a < n)
                slot = n - 1 + block
                th = (slot - (slots - 1) / 2) * tier["seatSpacingX"] / radius
                x, z = radius * math.sin(th), centre_z + radius * math.cos(th)
                X, Y = -x, z
                block_end = n == row["seats"] or n in row["aisles"]
                seats.append(dict(tier=tier["id"], row=row["label"], n=n, cat=row["category"], r=r,
                                  loc=(X, Y, y), yaw=math.atan2(-X, Y), block_end=block_end))
    return seats


def _mesh_obj(coll, name, build, mat):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def _slab(coll, name, x0, x1, y0, y1, z0, z1, mat):
    return _mesh_obj(coll, name, lambda bm: bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
        @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1))), mat)


def _band(coll, name, centre_y, r0, r1, z, mat, segs=40, half_width=None):
    """Curved step: annular sector (centre on the hall axis) from the floor up to z. Spans wall to
    wall, or +-half_width (metres along the arc) when given, leaving side aisles free."""
    th = math.asin(min(1.0, WALL_X / r1))
    if half_width is not None:
        th = min(th, half_width / r1)

    def build(bm):
        ring = []
        for rad in (r0, r1):
            pts = [(-rad * math.sin(t), centre_y + rad * math.cos(t))
                   for t in [-th + 2 * th * i / segs for i in range(segs + 1)]]
            ring.append(pts if rad == r0 else pts[::-1])
        outline = ring[0] + ring[1]
        bot = [bm.verts.new((x, y, 0.0)) for x, y in outline]
        top = [bm.verts.new((x, y, z)) for x, y in outline]
        bm.faces.new(top)
        bm.faces.new(bot[::-1])
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            bm.faces.new((bot[i], bot[j], top[j], top[i]))
    return _mesh_obj(coll, name, build, mat)


STAIR_RISE = 0.17


def _stair(coll, name, x0, x1, y_start, y_top, h0, h1, mat, nose, light_every=2):
    """Straight flight along +Y from (y_start, h0) up to (y_top, h1): solid carpeted steps, metal
    nosing on each edge, a step light on every n-th riser."""
    n = max(1, round((h1 - h0) / STAIR_RISE))
    rise, tread = (h1 - h0) / n, (y_top - y_start) / n
    for i in range(n):
        y0, top = y_start + i * tread, h0 + (i + 1) * rise
        _slab(coll, f"{name}_{i}", x0, x1, y0, y_top + 0.3, 0.0, top, mat)
        _slab(coll, f"{name}_n{i}", x0 + 0.002, x1 - 0.002, y0 - 0.004, y0 + 0.03, top - 0.003, top + 0.004, nose)
        if light_every and i % light_every == 0:
            _place(coll, "SM_StepLight", f"{name}_L{i}", (x0 + 0.2, y0 - 0.001, top - rise / 2), 0.0)
    return n


def _seat_collection(name, parts, gold=False, recline=0.0):
    """A hidden collection holding one seat (linked meshes) to instance many times."""
    import seat_recliner as sr
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    for o in list(c.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for p in parts:
        src = bpy.data.objects[p]
        ob = bpy.data.objects.new(f"{name}_{p}", src.data)
        c.objects.link(ob)
        if p == "SM_Recliner_Back":
            ob.location = sr.HINGE_BACK
            ob.rotation_euler.x = -math.radians(50 * recline)
        elif p == "SM_Recliner_Footrest" or p == "SM_Recliner_Linkage":
            ob.location = (sr.HINGE_FOOT[0], sr.HINGE_FOOT[1] - sr._SLIDE[0] * recline, sr.HINGE_FOOT[2])
            if p == "SM_Recliner_Footrest":
                ob.rotation_euler.x = -math.radians(sr.FOOT_OPEN_DEG * recline)
        if p == "SM_Recliner_Glow":
            ob.parent = next(o for o in c.objects if o.name.endswith("SM_Recliner_Back"))
            ob.matrix_parent_inverse.identity()
            ob.location = src.location
        if gold and p in ("SM_SeatStd_Shell", "SM_SeatStd_Cushion"):
            for s in ob.material_slots:
                if s.material and s.material.name.startswith("M_Fabric"):
                    s.link = "OBJECT"
                    s.material = bpy.data.materials["M_FabricGold"]
    return c


def _instance(coll, name, src_coll, loc, yaw):
    e = bpy.data.objects.new(name, None)
    e.instance_type, e.instance_collection = "COLLECTION", src_coll
    e.location, e.rotation_euler = loc, (0, 0, yaw)
    e.empty_display_size = 0.2
    coll.objects.link(e)
    return e


def _place(coll, src, name, loc, yaw=0.0):
    s = bpy.data.objects[src]
    ob = bpy.data.objects.new(name, s.data)
    coll.objects.link(ob)
    ob.location, ob.rotation_euler = loc, (0, 0, yaw)
    return ob


# Real-cinema lighting states (spec item 3). Step lights, aisle/rail LEDs and exit signs stay on
# in every state (egress lighting); house lights and coves dim; the screen takes over.
LIGHT_STATES = ("pre-show", "trailers", "film")
LIGHT_LEVELS = {             # value per state: pre-show, trailers, film
    "down": (900.0, 110.0, 0.0),      # warm house downlights (W)
    "cove": (160.0, 55.0, 6.0),       # wall-wash coves (W)
    "spill": (1800.0, 6000.0, 6000.0),  # light thrown back from the screen (W)
    "screen": (0.45, 1.4, 1.4),       # screen emission (pre-show: ad slide, then picture)
}


def _drive(id_block, path, values, ctrl):
    """Driver: path follows ctrl["lighting"] (0, 1, 2) through the three values. Plain arithmetic
    (a quadratic through the three points), so it runs without Python auto-exec."""
    id_block.driver_remove(path)
    fc = id_block.driver_add(path)
    d = fc.driver
    d.type = "SCRIPTED"
    v = d.variables.new()
    v.name, v.type = "s", "SINGLE_PROP"
    v.targets[0].id = ctrl
    v.targets[0].data_path = '["lighting"]'
    a, b, c = values
    d.expression = f"{a}*(s-1)*(s-2)/2 - {b}*s*(s-2) + {c}*s*(s-1)/2"
    return fc


def set_lighting(state):
    """0 / 'pre-show', 1 / 'trailers', 2 / 'film'."""
    i = LIGHT_STATES.index(state) if isinstance(state, str) else int(state)
    bpy.data.objects["VG_Lighting"]["lighting"] = i
    bpy.context.view_layer.update()
    return LIGHT_STATES[i]


def _lighting_rig(coll, screen_mat):
    ctrl = bpy.data.objects.new("VG_Lighting", None)
    ctrl.empty_display_type, ctrl.empty_display_size = "SPHERE", 0.4
    coll.objects.link(ctrl)
    ctrl.location = (0, BACK_Y - 1.0, CEIL - 1.0)
    ctrl["lighting"] = 0
    ui = ctrl.id_properties_ui("lighting")
    ui.update(min=0, max=2, soft_min=0, soft_max=2, default=0,
              description="Hall lighting: 0 pre-show (house up), 1 trailers (dimmed), 2 film (dark)")
    for ob in coll.objects:
        if ob.type != "LIGHT":
            continue
        key = "down" if ob.name.startswith("VG_Down") else "cove" if ob.name.startswith("VG_CoveLight") \
            else "spill" if ob.name == "VG_ScreenSpill" else None
        if key:
            _drive(ob.data, "energy", LIGHT_LEVELS[key], ctrl)
    b = next(n for n in screen_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _drive(screen_mat.node_tree, b.inputs["Emission Strength"].path_from_id("default_value"),
           LIGHT_LEVELS["screen"], ctrl)
    return ctrl


def build_vignette(reclined_seats=(("K", 3), ("L", 6), ("L", 7)), seat_cam=("F", 9)):
    from materials import apply_materials
    import seat_recliner as sr
    venue = json.load(open(VENUE))
    coll = reset_collection(COLL)
    apply_materials("hall")
    apply_materials("standard", "silver")
    for c in [c for c in bpy.data.collections if c.name.startswith("COL_VG_")]:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    carpet, riser = bpy.data.materials["M_Carpet"], bpy.data.materials["M_MetalDark"]
    shell = bpy.data.materials["M_AcousticFabric"]
    screen = material("M_Screen", (0.6, 0.65, 0.75, 1))
    b = next(n for n in screen.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)   # the image is light, not a lit surface
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Emission Color"].default_value = (0.55, 0.62, 0.8, 1)
    b.inputs["Emission Strength"].default_value = 1.4

    kinds = {
        "silver": _seat_collection("COL_VG_Silver", STD),
        "gold": _seat_collection("COL_VG_Gold", STD, gold=True),
        "end_silver": _seat_collection("COL_VG_EndSilver", ["SM_SeatStd_ArmEnd"]),
        "rec_up": _seat_collection("COL_VG_RecUp", ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Glow",
                                                   "SM_Recliner_Footrest", "SM_Recliner_Linkage"]),
        "rec_down": _seat_collection("COL_VG_RecDown", ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Glow",
                                                       "SM_Recliner_Footrest", "SM_Recliner_Linkage"], recline=1.0),
    }
    for c in kinds.values():  # source collections live outside the scene; only instances render
        if c.name in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.unlink(c)

    # floor, curved stadium steps, cross-aisle wall, shell
    _slab(coll, "VG_Floor", -WALL_X, WALL_X, -2.0, BACK_Y, -0.05, 0.0, carpet)
    for tier in venue["tiers"]:
        kind = "rec" if tier["id"] == "recliners" else "std"
        cy = tier["baseZ"] - tier["curveRadius"]
        rows = tier["rows"]
        for r in range(len(rows)):
            rad = tier["curveRadius"] + r * tier["rowSpacingZ"]
            r0 = rad - SEAT_FRONT[kind]
            last = r == len(rows) - 1
            r1 = (BACK_Y - cy + 2) if (last and kind == "rec") else rad - SEAT_FRONT[kind] + tier["rowSpacingZ"]
            if last and kind == "std":
                r1 = rad + 1.2          # cross-aisle in front of the recliner wall
            z = tier["baseY"] + r * tier["rakeStepY"]
            slots = rows[r]["seats"] + len(rows[r]["aisles"])
            half = None if kind == "rec" else (slots - 1) / 2 * tier["seatSpacingX"] + 0.45  # stalls stop at the row ends
            if z > 0:
                _band(coll, f"VG_Step_{tier['id']}_{r}", cy, r0, r1, z, carpet, half_width=half)
                _band(coll, f"VG_Nose_{tier['id']}_{r}", cy, r0 - 0.004, r0 + 0.03, z + 0.004, riser, half_width=half)
    for side in (-1, 1):
        _slab(coll, f"VG_Wall_{side}", min(side * WALL_X, side * (WALL_X + 0.1)), max(side * WALL_X, side * (WALL_X + 0.1)),
              -2.0, BACK_Y, 0.0, CEIL, shell)
    _slab(coll, "VG_Ceiling", -WALL_X, WALL_X, -2.0, BACK_Y, CEIL, CEIL + 0.1, shell)
    _slab(coll, "VG_BackWall", -WALL_X, WALL_X, BACK_Y, BACK_Y + 0.1, 0.0, CEIL, shell)
    _slab(coll, "VG_ScreenWall", -WALL_X, WALL_X, -1.6, -1.5, 0.0, CEIL, shell)

    # seats from the venue layout
    seats = layout(venue)
    want_recline = set(reclined_seats)
    cam_seat = None
    for s in seats:
        nm = f"VG_{s['row']}{s['n']}"
        if s["tier"] == "recliners":
            k = "rec_down" if (s["row"], s["n"]) in want_recline else "rec_up"
        else:
            k = "gold" if s["cat"] == "gold" else "silver"
        _instance(coll, nm, kinds[k], s["loc"], s["yaw"])
        if s["tier"] != "recliners" and s["block_end"]:
            _instance(coll, nm + "_end", kinds["end_silver"], s["loc"], s["yaw"])
        if (s["row"], s["n"]) == tuple(seat_cam):
            cam_seat = s

    # curved Scope screen (16 m, radius 22) and Flat masking curtains beside it
    scr = venue["screen"]
    R, half = scr["curveRadius"], scr["width"] / 2

    def screen_mesh(bm):
        n = 32
        th = half / R
        verts = []
        for i in range(n + 1):
            t = -th + 2 * th * i / n
            x, y = R * math.sin(t), R - R * math.cos(t)
            verts.append((bm.verts.new((x, y, scr["elevation"])), bm.verts.new((x, y, scr["elevation"] + scr["height"]))))
        for (a0, a1), (b0, b1) in zip(verts, verts[1:]):
            bm.faces.new((a0, b0, b1, a1))
    scr_ob = _mesh_obj(coll, "VG_Screen", screen_mesh, screen)
    for p in scr_ob.data.polygons:
        p.use_smooth = True
    for side in (-1, 1):
        for j in range(2):
            x = side * (half + 0.5 + j * 0.98)
            _place(coll, "SM_MaskCurtain", f"VG_Mask_{side}_{j}", (x, 0.35 + j * 0.02, scr["elevation"] + scr["height"] + 0.2))

    # wall dressing: panels, coves, speakers, exits, step lights, handrails
    for side in (-1, 1):
        rz = math.radians(-90 * side)
        x = side * WALL_X
        for j in range(int((BACK_Y - 0.5) / 1.2)):
            _place(coll, "SM_WallPanel", f"VG_Panel_{side}_{j}", (x, 0.3 + 1.2 * j, 0.0), rz)
            _place(coll, "SM_WallPanel", f"VG_PanelHi_{side}_{j}", (x, 0.3 + 1.2 * j, 3.0), rz)
        for j in range(10):
            _place(coll, "SM_CoveStrip", f"VG_Cove_{side}_{j}", (x, 0.5 + 2.0 * j, 6.0), rz)
        for j, y in enumerate((4.0, 8.0, 12.0, 16.0, 19.5)):
            _place(coll, "SM_Speaker", f"VG_Spk_{side}_{j}", (x, y, 7.2), rz)
        _place(coll, "SM_ExitSign", f"VG_ExitFront_{side}", (x, 1.2, 2.6), rz)
        _place(coll, "SM_ExitSign", f"VG_ExitBack_{side}", (x, 18.0, 7.0), rz)
    # stalls aisles: a half-step in front of every row riser (0.32 m row rise -> two 0.16 m steps)
    stalls = next(t for t in venue["tiers"] if t["id"] == "stalls")
    cy_s = stalls["baseZ"] - stalls["curveRadius"]
    for r, row in enumerate(stalls["rows"]):
        if r == 0:
            continue
        rad_seat = stalls["curveRadius"] + r * stalls["rowSpacingZ"]
        r0 = rad_seat - SEAT_FRONT["std"]
        z_prev = stalls["baseY"] + (r - 1) * stalls["rakeStepY"]
        z = z_prev + stalls["rakeStepY"]
        slots = row["seats"] + len(row["aisles"])
        for k, a in enumerate(row["aisles"]):
            th = (a + k - (slots - 1) / 2) * stalls["seatSpacingX"] / rad_seat
            X, Y = -r0 * math.sin(th), cy_s + r0 * math.cos(th)
            yaw = math.atan2(-X, Y)
            hs = _slab(coll, f"VG_Half_{r}_{k}", -0.25, 0.25, -0.42, 0.0, 0.0, z_prev + stalls["rakeStepY"] / 2, carpet)
            hs.location, hs.rotation_euler = (X, Y, 0), (0, 0, yaw)
            hn = _slab(coll, f"VG_HalfN_{r}_{k}", -0.248, 0.248, -0.424, -0.39, z_prev + 0.157, z_prev + 0.164, riser)
            hn.location, hn.rotation_euler = (X, Y, 0), (0, 0, yaw)
            _place(coll, "SM_StepLight", f"VG_StepL_{r}_{k}", (X, Y - 0.001, z - 0.08), yaw)

    # side-aisle stairs along both walls: floor -> recliner tier (row K), then K -> L
    rec = next(t for t in venue["tiers"] if t["id"] == "recliners")
    cy_r = rec["baseZ"] - rec["curveRadius"]
    k_front_r = rec["curveRadius"] - SEAT_FRONT["rec"]
    l_front_r = k_front_r + rec["rowSpacingZ"]
    sx0, sx1 = 6.95, WALL_X - 0.05
    xc = (sx0 + sx1) / 2
    k_front = cy_r + math.sqrt(k_front_r ** 2 - xc ** 2)
    l_front = cy_r + math.sqrt(l_front_r ** 2 - xc ** 2)
    stairs = 0
    for side in (-1, 1):
        a, b = sorted((side * sx0, side * sx1))
        n = round(rec["baseY"] / STAIR_RISE)
        stairs += _stair(coll, f"VG_Side_{side}", a, b, k_front - n * 0.30, k_front, 0.0, rec["baseY"], carpet, riser)
        stairs += _stair(coll, f"VG_SideKL_{side}", a, b, l_front - 3 * 0.30, l_front, rec["baseY"],
                         rec["baseY"] + rec["rakeStepY"], carpet, riser, light_every=1)
    # raked handrail on the open (seat-side) edge of each side flight + level extension at the top
    from common import DIMS
    run = DIMS["stair"]["rail_run"]
    n_side = round(rec["baseY"] / STAIR_RISE)
    rise_act = rec["baseY"] / n_side
    for side in (-1, 1):
        x = side * (sx0 + 0.06)
        y0 = k_front - n_side * 0.30
        segs = int(n_side * 0.30 // run)
        for j in range(segs):
            _place(coll, "SM_StairRail", f"VG_StairRail_{side}_{j}", (x, y0 + j * run, rise_act * (1 + j * run / 0.30)))
        _place(coll, "SM_HandRail", f"VG_StairRailTop_{side}", (x, y0 + segs * run, rec["baseY"] + 0.05))
    # centre recliner aisle: K -> L
    k_c, l_c = cy_r + k_front_r, cy_r + l_front_r
    stairs += _stair(coll, "VG_CentreKL", -0.5, 0.5, l_c - 3 * 0.30, l_c, rec["baseY"],
                     rec["baseY"] + rec["rakeStepY"], carpet, riser, light_every=1)
    rec = next(t for t in venue["tiers"] if t["id"] == "recliners")
    cy, rad = rec["baseZ"] - rec["curveRadius"], rec["curveRadius"] - SEAT_FRONT["rec"]
    for j in range(-5, 5):
        t = (j + 0.5) * 1.25 / rad
        X, Y = rad * math.sin(t), cy + rad * math.cos(t)
        _place(coll, "SM_HandRail", f"VG_Rail_{j}", (X + 0.6 * math.cos(t), Y - 0.6 * math.sin(t) + 0.05, rec["baseY"]),
               math.atan2(-X, Y) + math.radians(90))

    # light: wall-wash coves, warm pre-show downlights, screen spill
    for side in (-1, 1):
        for j in range(10):
            ld = bpy.data.lights.get(f"VG_CoveLight_{side}_{j}") or bpy.data.lights.new(f"VG_CoveLight_{side}_{j}", "AREA")
            ld.energy, ld.size, ld.color = 160, 1.9, (1.0, 0.8, 0.6)
            ob = bpy.data.objects.new(f"VG_CoveLight_{side}_{j}", ld)
            coll.objects.link(ob)
            ob.location = (side * (WALL_X - 0.06), 0.5 + 2.0 * j, 6.02)
            ob.rotation_euler = (0, math.radians(180 - 15 * side), 0)
    i = 0
    for x in (-5.0, 0.0, 5.0):
        for y in (5.0, 10.0, 15.0, 19.0):
            ld = bpy.data.lights.get(f"VG_Down_{i}") or bpy.data.lights.new(f"VG_Down_{i}", "SPOT")
            ld.energy, ld.color, ld.spot_size, ld.spot_blend = 900, (1.0, 0.82, 0.62), math.radians(75), 0.6
            ob = bpy.data.objects.new(f"VG_Down_{i}", ld)
            coll.objects.link(ob)
            ob.location = (x, y, CEIL - 0.2)
            i += 1
    ld = bpy.data.lights.get("VG_ScreenSpill") or bpy.data.lights.new("VG_ScreenSpill", "AREA")
    ld.energy, ld.size, ld.color = 6000, 16.0, (0.6, 0.68, 0.9)
    sp = bpy.data.objects.new("VG_ScreenSpill", ld)
    coll.objects.link(sp)
    sp.location, sp.rotation_euler = (0, 0.6, 4.7), (math.radians(-90), 0, 0)

    # cameras: overview from the back corner, and the app's seat view
    cam_d = bpy.data.cameras.get("VG_Cam") or bpy.data.cameras.new("VG_Cam")
    cam_d.lens = 18
    cam = bpy.data.objects.new("VG_Cam", cam_d)
    coll.objects.link(cam)
    cam.location = (WALL_X - 0.8, BACK_Y - 0.6, 8.6)
    cam.rotation_euler = (Vector((-1.5, 2.0, 2.2)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sd = bpy.data.cameras.get("VG_SeatCam") or bpy.data.cameras.new("VG_SeatCam")
    sd.sensor_fit, sd.angle = "HORIZONTAL", math.radians(70)
    seat = bpy.data.objects.new("VG_SeatCam", sd)
    coll.objects.link(seat)
    eye = Vector(cam_seat["loc"]) + Vector((0, 0, 1.15))
    seat.location = eye
    seat.rotation_euler = (Vector((0, 0.5, scr["elevation"] + scr["height"] / 2)) - eye).to_track_quat("-Z", "Y").to_euler()
    stair_d = bpy.data.cameras.get("VG_StairCam") or bpy.data.cameras.new("VG_StairCam")
    stair_d.lens = 20
    stair = bpy.data.objects.new("VG_StairCam", stair_d)
    coll.objects.link(stair)
    stair.location = (-xc, k_front - round(rec["baseY"] / STAIR_RISE) * 0.30 - 2.2, 1.65)
    stair.rotation_euler = (Vector((-xc + 1.2, l_front + 1.0, rec["baseY"] + 0.6)) - stair.location
                            ).to_track_quat("-Z", "Y").to_euler()
    _lighting_rig(coll, screen)
    bpy.context.scene.camera = cam
    return {"seats": len(seats), "objects": len(coll.objects), "stair_steps": stairs,
            "seat_cam": f"{seat_cam[0]}{seat_cam[1]}"}
