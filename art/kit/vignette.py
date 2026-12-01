"""Review hall: the real venue built in Blender from the layout export (art/out/layout/<venue>.json,
written by `pnpm export:layout` from the TypeScript engine). Seats, stadium steps, stair flights and
every hall module placement come from that file, so the review hall, the seat inspector and the app
always agree; this file never re-implements the layout. Review only, never exported.

Axes: engine (x right, y up, z = distance from the screen) -> Blender (X = -x, Y = z, Z = y), which
keeps handedness, so seat 1 stays on the same side as in the app. Kit meshes are Blender-local; an
engine placement (three.js YXZ Euler of the glTF-local mesh) is turned back into a Blender transform by
inverting blenderToEngine() in src/venue/hall.ts."""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import ART, material, reset_collection

COLL = "COL_Vignette"
VENUE = os.path.join(os.path.dirname(ART), "src", "venue", "venues", "grand-cinema.json")
LAYOUT = os.path.join(ART, "out", "layout", "grand-cinema.json")
STD = ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_Plate", "SM_SeatStd_Leg"]
REC = ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Glow", "SM_Recliner_Footrest", "SM_Recliner_Linkage"]
# glTF local (x, y, z) -> Blender local (x, -z, y); Blender world -> engine (-X, Z, Y). Both orthonormal.
G2B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
B2E = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))


def to_blender(p):
    return Vector((-p[0], p[2], p[1]))


def load_layout(path=LAYOUT):
    if not os.path.exists(path):
        raise FileNotFoundError(f"{path} missing: run `pnpm export:layout` first (art/run_tests.py does it for you)")
    return json.load(open(path))


def seat_records(lay):
    """One record per exported seat, in Blender space. yaw turns the kit seat (front = local -Y) to face
    the way the engine seat faces (local +z rotated by rotationY)."""
    out = []
    for s in lay["seats"]:
        out.append(dict(id=s["id"], tier=s["tierId"], row=s["row"], n=s["number"], cat=s["category"],
                        seat_type=s["seatType"], variant=s["variant"], access=s.get("access"),
                        loc=tuple(to_blender(s["position"])), yaw=s["rotationY"] + math.pi,
                        block_start=s["blockStart"], block_end=s["blockEnd"],
                        eye=tuple(to_blender(s["eye"])),
                        eye_reclined=tuple(to_blender(s["eyeReclined"])) if "eyeReclined" in s else None))
    return out


def placement_matrix(p):
    """Engine placement -> Blender world matrix of the kit module's Blender-local mesh."""
    m = (Matrix.Rotation(p["rotationY"], 3, "Y") @ Matrix.Rotation(p["rotationX"], 3, "X")
         @ Matrix.Rotation(p["rotationZ"], 3, "Z"))
    rot = B2E.transposed() @ m @ G2B.transposed()
    s = p["scale"]
    return Matrix.Translation(to_blender(p["position"])) @ rot.to_4x4() @ Matrix.Diagonal((s[0], s[2], s[1], 1.0))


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
    # film keeps a faint glow (real halls never go fully black; a seat-view product must still show rows)
    "down": (900.0, 160.0, 0.0),      # warm house downlights (W)
    "cove": (160.0, 70.0, 22.0),      # wall-wash coves (W)
    "cloud": (140.0, 45.0, 8.0),      # indirect light above the ceiling clouds (W)
    "cloud_led": (2.0, 0.6, 0.08),    # visible LED edge of the clouds (emission)
    "spill": (1800.0, 5200.0, 3600.0),  # light thrown back from the screen onto the audience (W)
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


def _lighting_rig(coll, screen_mat, at):
    ctrl = bpy.data.objects.new("VG_Lighting", None)
    ctrl.empty_display_type, ctrl.empty_display_size = "SPHERE", 0.4
    coll.objects.link(ctrl)
    ctrl.location = at
    ctrl["lighting"] = 0
    ui = ctrl.id_properties_ui("lighting")
    ui.update(min=0, max=2, soft_min=0, soft_max=2, default=0,
              description="Hall lighting: 0 pre-show (house up), 1 trailers (dimmed), 2 film (dark)")
    for ob in coll.objects:
        if ob.type != "LIGHT":
            continue
        key = "down" if ob.name.startswith("VG_Down") else "cove" if ob.name.startswith("VG_CoveLight") \
            else "cloud" if ob.name.startswith("VG_CloudLight") else "spill" if ob.name == "VG_ScreenSpill" else None
        if key:
            _drive(ob.data, "energy", LIGHT_LEVELS[key], ctrl)
    cl = bpy.data.materials["M_CloudLight"]
    cb = next(n for n in cl.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _drive(cl.node_tree, cb.inputs["Emission Strength"].path_from_id("default_value"), LIGHT_LEVELS["cloud_led"], ctrl)
    b = next(n for n in screen_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _drive(screen_mat.node_tree, b.inputs["Emission Strength"].path_from_id("default_value"),
           LIGHT_LEVELS["screen"], ctrl)
    return ctrl


def _engine_mesh(coll, name, boxes, mat):
    """Boxes given in engine space as (x0, x1, y0, y1, z0, z1, frame) where frame = (origin, rotationY)
    places the box like three.js rotateY + translate; converted vertex by vertex to Blender."""
    def build(bm):
        for x0, x1, y0, y1, z0, z1, (origin, ry) in boxes:
            c, s = math.cos(ry), math.sin(ry)
            corners = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
            vs = []
            for x, y, z in corners:
                ex, ez = x * c + z * s, -x * s + z * c
                vs.append(bm.verts.new(to_blender((ex + origin[0], y + origin[1], ez + origin[2]))))
            # corner index = 4*ix + 2*iy + iz
            for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
                bm.faces.new([vs[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _mesh_obj(coll, name, build, mat)


def _sector(coll, name, centre_z, r0, r1, half, y0, y1, mat, segs=40):
    """Annular sector around (0, centre_z) in engine xz (x = r sin t, z = centre_z + r cos t), y0..y1."""
    def build(bm):
        ring = []
        for rad in (r0, r1):
            pts = [(rad * math.sin(t), centre_z + rad * math.cos(t))
                   for t in [-half + 2 * half * i / segs for i in range(segs + 1)]]
            ring.append(pts if rad == r0 else pts[::-1])
        outline = ring[0] + ring[1]
        bot = [bm.verts.new(to_blender((x, y0, z))) for x, z in outline]
        top = [bm.verts.new(to_blender((x, y1, z))) for x, z in outline]
        bm.faces.new(top)
        bm.faces.new(bot[::-1])
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            bm.faces.new((bot[i], bot[j], top[j], top[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _mesh_obj(coll, name, build, mat)


def _flight(coll, f, carpet, nose):
    """Same parts as flightParts() in src/scene/hall/bandGeometry.ts."""
    rise = (f["y1"] - f["y0"]) / f["risers"]
    tread = (f["z1"] - f["z0"]) / f["risers"]
    frame = (f["origin"], f["rotationY"])
    steps, noses = [], []
    for i in range(f["risers"]):
        z = f["z0"] + i * tread
        top = f["y0"] + (i + 1) * rise
        steps.append((f["x0"], f["x1"], 0.0, top, z, z + tread, frame))
        noses.append((f["x0"] + 0.002, f["x1"] - 0.002, top - 0.003, top + 0.004, z - 0.004, z + 0.03, frame))
    if f["landing"] > 0:
        steps.append((f["x0"], f["x1"], 0.0, f["y1"], f["z1"], f["z1"] + f["landing"], frame))
    _engine_mesh(coll, f"VG_Flight_{f['id']}", steps, carpet)
    _engine_mesh(coll, f"VG_FlightN_{f['id']}", noses, nose)


def build_vignette(layout_path=LAYOUT, reclined_seats=(("K", 3), ("L", 6), ("L", 7)), seat_cam=("F", 9)):
    from materials import apply_materials
    lay = load_layout(layout_path)
    venue = json.load(open(VENUE))
    hall = venue["hall"]
    WALL_X, BACK_Y, CEIL = hall["width"] / 2, hall["backZ"], hall["height"]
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
        "rec_up": _seat_collection("COL_VG_RecUp", REC),
        "rec_down": _seat_collection("COL_VG_RecDown", REC, recline=1.0),
    }
    for c in kinds.values():  # source collections live outside the scene; only instances render
        if c.name in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.unlink(c)

    # room shell (engine hall box: floor from the screen wall at z = -1.5 to the back wall)
    _slab(coll, "VG_Floor", -WALL_X, WALL_X, -1.5, BACK_Y, -0.05, 0.0, carpet)
    for side in (-1, 1):
        _slab(coll, f"VG_Wall_{side}", min(side * WALL_X, side * (WALL_X + 0.1)), max(side * WALL_X, side * (WALL_X + 0.1)),
              -1.5, BACK_Y, 0.0, CEIL, shell)
    _slab(coll, "VG_Ceiling", -WALL_X, WALL_X, -1.5, BACK_Y, CEIL, CEIL + 0.1, shell)
    _slab(coll, "VG_BackWall", -WALL_X, WALL_X, BACK_Y, BACK_Y + 0.1, 0.0, CEIL, shell)
    _slab(coll, "VG_ScreenWall", -WALL_X, WALL_X, -1.6, -1.5, 0.0, CEIL, shell)

    # curved stadium steps and their nosing, stair flights (incl. aisle half-steps)
    for bd in lay["hall"]["bands"]:
        tag = f"{bd['tierId']}_{bd['row']}"
        _sector(coll, f"VG_Step_{tag}", bd["centreZ"], bd["inner"], bd["outer"], bd["halfAngle"], 0.0, bd["height"], carpet)
        _sector(coll, f"VG_Nose_{tag}", bd["centreZ"], bd["inner"] - 0.004, bd["inner"] + 0.03, bd["halfAngle"],
                bd["height"] - 0.003, bd["height"] + 0.004, riser)
    for f in lay["hall"]["flights"]:
        _flight(coll, f, carpet, riser)

    # every hall module placement from the export
    for i, p in enumerate(lay["hall"]["placements"]):
        ob = bpy.data.objects.new(f"VG_P_{i}", bpy.data.objects[p["module"]].data)
        coll.objects.link(ob)
        ob.matrix_world = placement_matrix(p)
        ob["fp_module"] = p["module"]

    # seats (wheelchair spaces have no seat: the space is the floor marker the app draws)
    seats = [s for s in seat_records(lay) if s["access"] != "wheelchair"]
    want_recline = set(reclined_seats)
    cam_seat = None
    for s in seats:
        nm = f"VG_{s['row']}{s['n']}"
        if s["seat_type"] == "recliner":
            k = "rec_down" if (s["row"], s["n"]) in want_recline else "rec_up"
        else:
            k = "gold" if s["variant"] == "gold" else "silver"
        _instance(coll, nm, kinds[k], s["loc"], s["yaw"])
        if s["seat_type"] != "recliner" and s["block_end"]:
            _instance(coll, nm + "_end", kinds["end_silver"], s["loc"], s["yaw"])
        if (s["row"], s["n"]) == tuple(seat_cam):
            cam_seat = s

    # curved Scope screen (sagitta toward the audience, like the app's Screen)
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

    # lights: wall-wash coves at each cove strip, indirect light above each ceiling cloud, warm
    # downlights, screen spill
    placed = [(p["module"], placement_matrix(p).translation) for p in lay["hall"]["placements"]]
    j = 0
    for mod, loc in placed:
        if mod != "SM_CoveStrip":
            continue
        side = 1 if loc.x > 0 else -1
        ld = bpy.data.lights.get(f"VG_CoveLight_{j}") or bpy.data.lights.new(f"VG_CoveLight_{j}", "AREA")
        ld.energy, ld.size, ld.color = 160, 1.9, (1.0, 0.8, 0.6)
        ob = bpy.data.objects.new(f"VG_CoveLight_{j}", ld)
        coll.objects.link(ob)
        ob.location = (loc.x - side * 0.06, loc.y, loc.z + 0.02)
        ob.rotation_euler = (0, math.radians(180 - 15 * side), 0)
        j += 1
    j = 0
    for mod, loc in placed:
        if mod != "SM_CeilingCloud":
            continue
        ld = bpy.data.lights.get(f"VG_CloudLight_{j}") or bpy.data.lights.new(f"VG_CloudLight_{j}", "AREA")
        ld.energy, ld.size, ld.color = 140, 2.2, (1.0, 0.84, 0.66)
        lo = bpy.data.objects.new(f"VG_CloudLight_{j}", ld)
        coll.objects.link(lo)
        lo.location, lo.rotation_euler = (loc.x, loc.y, CEIL - 0.25), (math.pi, 0, 0)   # faces up, washes the ceiling
        j += 1
    i = 0
    for x in (-0.55 * WALL_X, 0.0, 0.55 * WALL_X):
        for y in (5.75, 9.25, 12.75, 16.25):
            ld = bpy.data.lights.get(f"VG_Down_{i}") or bpy.data.lights.new(f"VG_Down_{i}", "SPOT")
            ld.energy, ld.color, ld.spot_size, ld.spot_blend = 900, (1.0, 0.82, 0.62), math.radians(75), 0.6
            ob = bpy.data.objects.new(f"VG_Down_{i}", ld)
            coll.objects.link(ob)
            ob.location = (x, y, CEIL - 0.45)
            i += 1
    ld = bpy.data.lights.get("VG_ScreenSpill") or bpy.data.lights.new("VG_ScreenSpill", "AREA")
    ld.energy, ld.size, ld.color = 6000, 16.0, (0.6, 0.68, 0.9)
    sp = bpy.data.objects.new("VG_ScreenSpill", ld)
    coll.objects.link(sp)
    sp.location, sp.rotation_euler = (0, 0.6, 4.7), (math.radians(90), 0, 0)   # faces the audience (+Y)

    # cameras: overview from the back corner, the app's seat view, the side stairs
    centre = Vector((0, 0, scr["elevation"] + scr["height"] / 2))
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
    eye = Vector(cam_seat["eye"])
    seat.location = eye
    seat.rotation_euler = (centre - eye).to_track_quat("-Z", "Y").to_euler()
    side1 = next((f for f in lay["hall"]["flights"] if f["id"].startswith("side-") and f["id"].endswith("-1")), None)
    stair_d = bpy.data.cameras.get("VG_StairCam") or bpy.data.cameras.new("VG_StairCam")
    stair_d.lens = 20
    stair = bpy.data.objects.new("VG_StairCam", stair_d)
    coll.objects.link(stair)
    if side1:
        xc = (side1["x0"] + side1["x1"]) / 2
        foot = to_blender((xc, 0.0, side1["z0"] - 2.2))
        stair.location = (foot.x, foot.y, 1.65)
        aim = to_blender((xc, side1["y1"] + 0.6, side1["z1"] + 4.0))
        stair.rotation_euler = (aim - stair.location).to_track_quat("-Z", "Y").to_euler()
    _lighting_rig(coll, screen, (0, BACK_Y - 1.0, CEIL - 1.0))
    bpy.context.scene.camera = cam
    # the kit's source objects stay in the file but out of the view layer: they are parked in front of
    # the screen, and would render and stop the inspector's clearance rays
    for lc in bpy.context.view_layer.layer_collection.children:
        lc.exclude = lc.name != COLL
    bpy.context.view_layer.update()
    return {"seats": len(seats), "objects": len(coll.objects), "bands": len(lay["hall"]["bands"]),
            "flights": len(lay["hall"]["flights"]), "placements": len(lay["hall"]["placements"]),
            "seat_cam": f"{seat_cam[0]}{seat_cam[1]}"}
