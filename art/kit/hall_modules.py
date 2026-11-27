"""Premium hall modules. Each origin is its mounting point; wall-mounted modules have their back
face on the wall plane (local y = 0) and stick out toward -Y. Carpet is a material only."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import DIMS, box_uv, join_into, loft, new_object, reset_collection, set_mats, tris, vendor
from materials import apply_materials

COLL = "COL_Hall"
MODULES = ["SM_WallPanel", "SM_CoveStrip", "SM_StepLight", "SM_MaskCurtain", "SM_Speaker", "SM_ExitSign",
           "SM_HandRail", "SM_StairRail", "SM_RailLevel", "SM_RailPost", "SM_ProjectionPort", "SM_StageSegment", "SM_BaffleSegment",
           "SM_MaskTrack", "SM_CeilingCloud", "SM_AirGrille", "SM_RowMarker", "SM_ExitDoor"]
# where the modules sit when built (a display line-up; the engine places instances itself)
SHOWCASE = {"SM_WallPanel": (-3.0, 3.0, 0.0), "SM_CoveStrip": (-0.8, 3.0, 2.6),
            "SM_StepLight": (0.6, 3.0, 0.1), "SM_MaskCurtain": (1.6, 3.0, 7.0),
            "SM_Speaker": (2.8, 3.0, 2.2), "SM_ExitSign": (2.8, 3.0, 2.9), "SM_HandRail": (4.0, 1.8, 0.0), "SM_StairRail": (5.0, 1.8, 0.0), "SM_RailLevel": (5.0, 2.3, 0.0), "SM_RailPost": (5.0, 2.8, 0.0),
            "SM_ProjectionPort": (6.5, 3.0, 2.5), "SM_StageSegment": (-3.0, -1.0, 0.0), "SM_BaffleSegment": (0.0, -1.0, 2.0),
            "SM_MaskTrack": (1.6, -1.0, 3.5), "SM_CeilingCloud": (-0.5, 0.5, 4.5), "SM_AirGrille": (4.0, 3.0, 3.5),
            "SM_RowMarker": (6.5, 3.0, 1.0), "SM_ExitDoor": (7.5, 3.0, 0.0)}


def _mats():
    apply_materials("hall")
    M = bpy.data.materials
    return [M["M_AcousticFabric"], M["M_MetalDark"], M["M_CoveLight"], M["M_ExitGreen"], M["M_ArmPad"],
            M["M_PortGlass"], M["M_RowSign"], M["M_Carpet"], M["M_CloudLight"]]
FAB, METAL, LIGHT, EXIT, MATTE, GLASS, SIGN, CARPET, CLOUD = range(9)


def _mesh_part(name, coll, build, mats, idx):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    ob = new_object(name, me, coll)
    set_mats(ob, mats, idx)
    return ob


def _box(name, coll, size, center, mats, idx, bevel=None):
    def b(bm):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(center) @ Matrix.Diagonal((*size, 1)))
    ob = _mesh_part(name, coll, b, mats, idx)
    if bevel:
        vendor("apply_stack").run(objects=[ob.name], preset="midpoly", apply=True, width=bevel, segments=1)
    return ob


def _cyl(name, coll, r, depth, matrix, mats, idx, segs=12):
    return _mesh_part(name, coll, lambda bm: bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=depth, matrix=matrix), mats, idx)


def _finish(main, parts):
    join_into(main, parts)
    box_uv(main)
    return main


def wall_panel(coll, mats):
    """1.2 x 3.0 m acoustic panel: dark backing tray + faceted fabric pad, 7.5 mm reveal each side
    (15 mm shadow line between neighbours)."""
    back = _box("SM_WallPanel", coll, (1.2, 0.02, 3.0), (0, -0.01, 1.5), mats, METAL)
    hw, n = 0.5925, 3
    xs = [-hw + 2 * hw * i / (2 * n) for i in range(2 * n + 1)]
    front = [(x, -0.032 if i % 2 == 0 else -0.044) for i, x in enumerate(xs)]   # three broad, shallow facets
    ring = front + [(hw, -0.012), (-hw, -0.012)]
    pad = loft("SM_tmp_pad", [[(x, y, z) for x, y in ring] for z in (0.0075, 2.9925)], coll)
    vendor("apply_stack").run(objects=[pad.name], preset="midpoly", apply=True, width=0.004, segments=1)
    set_mats(pad, mats, FAB)
    return _finish(back, [pad])


def cove_strip(coll, mats):
    """2.0 m indirect cove: a trough whose fascia hides the LED; the light washes up the wall.
    Origin on the wall plane at the trough's base."""
    prof = [(0, 0.0), (0, 0.04), (-0.008, 0.04), (-0.008, 0.008), (-0.112, 0.008), (-0.112, 0.07),
            (-0.12, 0.07), (-0.12, 0.0)]
    shelf = loft("SM_CoveStrip", [[(x, y, z) for y, z in prof] for x in (-1.0, 1.0)], coll)
    set_mats(shelf, mats, METAL)
    diff = _box("SM_tmp_diff", coll, (1.99, 0.03, 0.006), (0, -0.03, 0.0105), mats, LIGHT)  # LED line, faces up
    return _finish(shelf, [diff])


def step_light(coll, mats):
    """Riser light: bronze housing with a 0.12 x 0.04 m warm lens."""
    housing = _box("SM_StepLight", coll, (0.14, 0.03, 0.06), (0, -0.015, 0), mats, METAL, bevel=0.003)
    lens = _box("SM_tmp_lens", coll, (0.12, 0.004, 0.04), (0, -0.031, -0.004), mats, LIGHT)
    hood = _box("SM_tmp_hood", coll, (0.136, 0.022, 0.008), (0, -0.04, 0.022), mats, METAL)  # shields eyes, throws light onto the tread
    return _finish(housing, [lens, hood])


def mask_curtain(coll, mats):
    """Pleated black velour masking panel, 1.0 x 7.0 m, hangs from its track (origin top centre)."""
    n = 48
    xs = [-0.5 + i / (n - 1) for i in range(n)]
    yf = [-0.035 - 0.025 * math.sin(2 * math.pi * 12 * (x + 0.5)) for x in xs]
    ring = [(x, y) for x, y in zip(xs, yf)] + [(x, y + 0.008) for x, y in reversed(list(zip(xs, yf)))]
    ob = loft("SM_MaskCurtain", [[(x, y, z) for x, y in ring] for z in (0.0, -7.0)], coll)
    set_mats(ob, mats, FAB)
    box_uv(ob)
    return ob


def speaker(coll, mats):
    """Surround speaker 0.35 x 0.25 x 0.5 m: bronze cabinet, fabric grille."""
    cab = _box("SM_Speaker", coll, (0.35, 0.25, 0.5), (0, -0.125, 0), mats, MATTE, bevel=0.008)
    grille = _box("SM_tmp_grille", coll, (0.31, 0.012, 0.46), (0, -0.2535, 0), mats, FAB, bevel=0.003)
    return _finish(cab, [grille])


def exit_sign(coll, mats):
    """0.35 x 0.15 m sign, ISO 7010 style: lit green face, white EXIT letters (always on)."""
    housing = _box("SM_ExitSign", coll, (0.35, 0.04, 0.15), (0, -0.02, 0), mats, METAL, bevel=0.004)
    face = _box("SM_tmp_face", coll, (0.33, 0.004, 0.13), (0, -0.0405, 0), mats, EXIT)
    cu = bpy.data.curves.new("SM_tmp_text", "FONT")
    cu.body, cu.size, cu.extrude = "EXIT", 0.09, 0.002
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.resolution_u = 2
    tob = bpy.data.objects.new("SM_tmp_text", cu)
    coll.objects.link(tob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tob, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.transform(Matrix.Translation((0, -0.0428, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"))
    me.name = "SM_tmp_letters"
    letters = new_object("SM_tmp_letters", me, coll)
    set_mats(letters, mats, LIGHT)
    return _finish(housing, [face, letters])


def hand_rail(coll, mats):
    """1.2 m aisle rail at 0.9 m on two posts, warm LED line under the rail. Origin: floor at post 1."""
    rot_y = Matrix.Rotation(math.radians(90), 4, "X")
    rail = _cyl("SM_HandRail", coll, 0.022, 1.26, Matrix.Translation((0, 0.6, 0.9)) @ rot_y, mats, METAL)
    parts = []
    for i, y in enumerate((0.0, 1.2)):
        parts.append(_cyl(f"SM_tmp_post{i}", coll, 0.018, 0.894, Matrix.Translation((0, y, 0.453)), mats, METAL, 10))
        parts.append(_cyl(f"SM_tmp_plate{i}", coll, 0.05, 0.012, Matrix.Translation((0, y, 0.006)), mats, METAL, 16))
    parts.append(_box("SM_tmp_led", coll, (0.012, 1.1, 0.006), (0, 0.6, 0.9 - 0.02), mats, LIGHT))
    for p in parts[:-1] + [rail]:
        for f in p.data.polygons:
            f.use_smooth = len(f.vertices) == 4
    return _finish(rail, parts)


def _rail_piece(name, coll, mats, run, rise):
    """One tread of handrail (no post): tube from the nosing line + rail height at y = 0 to the
    next tread, LED line under it. Sloped when rise > 0, level when rise == 0."""
    h, r_rail = DIMS["stair"]["rail_height"], 0.022
    slope = math.atan2(rise, run)
    length = math.hypot(run, rise)
    mid = Vector((0, run / 2, h - r_rail + rise / 2))
    rail = _cyl(name, coll, r_rail, length, Matrix.Translation(mid) @ Matrix.Rotation(-(math.pi / 2 - slope), 4, "X"),
                mats, METAL)
    for f in rail.data.polygons:
        f.use_smooth = len(f.vertices) == 4
    down = Vector((0, math.sin(slope), -math.cos(slope)))
    led = _box(f"SM_tmp_{name}_led", coll, (0.012, length - 0.01, 0.006), (0, 0, 0), mats, LIGHT)
    led.data.transform(Matrix.Translation(mid + down * (r_rail - 0.002)) @ Matrix.Rotation(slope, 4, "X"))
    return _finish(rail, [led])


def stair_rail(coll, mats):
    """Sloped handrail for one tread (rail top rail_height above the nosing line). Tiled one per
    tread up a flight; scaled uniformly by the engine when the venue's step differs (keeps the pitch)."""
    s = DIMS["stair"]
    return _rail_piece("SM_StairRail", coll, mats, s["tread"], s["rise"])


def rail_level(coll, mats):
    """Level handrail for one tread length: landings and the top extension."""
    return _rail_piece("SM_RailLevel", coll, mats, DIMS["stair"]["tread"], 0.0)


def rail_post(coll, mats):
    """Handrail post with base plate; origin = base on the nosing / landing. Every post_every treads
    and at each end of a run."""
    h = DIMS["stair"]["rail_height"] - 0.022
    post = _cyl("SM_RailPost", coll, 0.018, h - 0.006, Matrix.Translation((0, 0, (h + 0.006) / 2)), mats, METAL, 10)
    plate = _cyl("SM_tmp_rpplate", coll, 0.05, 0.012, Matrix.Translation((0, 0, 0.006)), mats, METAL, 16)
    for p in (post, plate):
        for f in p.data.polygons:
            f.use_smooth = len(f.vertices) == 4
    return _finish(post, [plate])


def projection_port(coll, mats):
    """Booth port high on the back wall: 1.4 x 0.7 m dark frame, recessed glass, faint lens glow."""
    frame = _box("SM_ProjectionPort", coll, (1.4, 0.06, 0.7), (0, -0.03, 0), mats, MATTE, bevel=0.006)
    glass = _box("SM_tmp_pglass", coll, (1.2, 0.01, 0.5), (0, -0.0605, 0), mats, GLASS)
    lens = _cyl("SM_tmp_plens", coll, 0.06, 0.006, Matrix.Translation((0.25, -0.064, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"),
                mats, LIGHT, 16)
    return _finish(frame, [glass, lens])


def stage_segment(coll, mats):
    """2.0 m stage front: carpeted platform (0.6 m high, 2.4 m deep, runs back along +Y from the
    front edge), black fascia facing -Y, warm LED under the top lip. Origin: floor, front edge centre."""
    plat = _box("SM_StageSegment", coll, (2.0, 2.4, 0.6), (0, 1.2 + 0.02, 0.3), mats, CARPET)
    fascia = _box("SM_tmp_fascia", coll, (2.0, 0.02, 0.56), (0, 0.01, 0.28), mats, FAB)
    lip = _box("SM_tmp_lip", coll, (2.0, 0.06, 0.04), (0, 0.03, 0.62), mats, METAL)
    led = _box("SM_tmp_sled", coll, (1.99, 0.012, 0.006), (0, 0.006 - 0.0005, 0.597), mats, LIGHT)
    return _finish(plat, [fascia, lip, led])


def baffle_segment(coll, mats):
    """1.0 x 0.8 m black velour border tile; framed around the screen (top run + both sides)."""
    ob = _box("SM_BaffleSegment", coll, (1.0, 0.05, 0.8), (0, -0.025, 0), mats, FAB)
    box_uv(ob)
    return ob


def mask_track(coll, mats):
    """2.0 m aluminium track the masking curtains hang from (ceiling/wall bracket at y = 0)."""
    rail = _box("SM_MaskTrack", coll, (2.0, 0.08, 0.06), (0, -0.04, 0), mats, METAL, bevel=0.004)
    brackets = [_box(f"SM_tmp_mbr{i}", coll, (0.03, 0.04, 0.12), (x, -0.02, 0.09), mats, METAL) for i, x in enumerate((-0.9, 0.9))]
    return _finish(rail, brackets)


def ceiling_cloud(coll, mats):
    """2.4 x 2.4 m acoustic cloud hung 0.3 m below the ceiling (origin = ceiling mount, top centre),
    soft LED edge for indirect light."""
    panel = _box("SM_CeilingCloud", coll, (2.4, 2.4, 0.08), (0, 0, -0.34), mats, FAB, bevel=0.01)
    hangers = [_cyl(f"SM_tmp_hang{i}", coll, 0.006, 0.3, Matrix.Translation((sx * 1.0, sy * 1.0, -0.15)), mats, METAL, 6)
               for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1)))]
    edge = [_box(f"SM_tmp_cedge{i}", coll, sz, c, mats, LIGHT) for i, (sz, c) in enumerate((
        ((2.38, 0.01, 0.012), (0, -1.2 + 0.0045, -0.304)), ((2.38, 0.01, 0.012), (0, 1.2 - 0.0045, -0.304)),
        ((0.01, 2.38, 0.012), (-1.2 + 0.0045, 0, -0.304)), ((0.01, 2.38, 0.012), (1.2 - 0.0045, 0, -0.304))))]
    for e in edge:
        set_mats(e, mats, CLOUD)
    return _finish(panel, hangers + edge)


def air_grille(coll, mats):
    """1.2 x 0.15 m linear slot diffuser, low contrast (origin on the mounting surface)."""
    frame = _box("SM_AirGrille", coll, (1.2, 0.03, 0.15), (0, -0.015, 0), mats, MATTE, bevel=0.003)
    slots = [_box(f"SM_tmp_slot{i}", coll, (1.12, 0.004, 0.018), (0, -0.031, z), mats, GLASS)
             for i, z in enumerate((-0.045, -0.015, 0.015, 0.045))]
    return _finish(frame, slots)


def row_marker(coll, mats):
    """Row plaque for aisle-end seats: 0.12 x 0.08 m soft-glow face in a dark bezel; the engine draws
    the row letter on it. Origin on the mounting face (seat side / riser)."""
    bezel = _box("SM_RowMarker", coll, (0.13, 0.012, 0.09), (0, -0.006, 0), mats, METAL, bevel=0.002)
    face = _box("SM_tmp_rface", coll, (0.112, 0.003, 0.072), (0, -0.0125, 0), mats, SIGN)
    return _finish(bezel, [face])


def exit_door(coll, mats):
    """Double exit door 1.8 x 2.1 m in a frame, push bars, kick plates (origin floor centre on the
    wall plane, front -Y). The exit sign goes above it."""
    frame = _box("SM_ExitDoor", coll, (2.0, 0.08, 2.2), (0, -0.04, 1.1), mats, METAL, bevel=0.006)
    parts = []
    for sx in (-1, 1):
        parts.append(_box(f"SM_tmp_leaf{sx}", coll, (0.885, 0.05, 2.08), (sx * 0.4475, -0.085, 1.05), mats, MATTE, bevel=0.004))
        parts.append(_box(f"SM_tmp_bar{sx}", coll, (0.7, 0.05, 0.05), (sx * 0.45, -0.135, 1.0), mats, METAL, bevel=0.008))
        parts.append(_box(f"SM_tmp_kick{sx}", coll, (0.82, 0.004, 0.25), (sx * 0.4475, -0.1115, 0.16), mats, METAL))
    return _finish(frame, parts)


BUILDERS = [wall_panel, cove_strip, step_light, mask_curtain, speaker, exit_sign, hand_rail, stair_rail, rail_level, rail_post,
            projection_port, stage_segment, baffle_segment, mask_track, ceiling_cloud, air_grille, row_marker,
            exit_door]


def build_hall():
    coll = reset_collection(COLL)
    mats = _mats()
    for fn in BUILDERS:
        fn(coll, mats)
    for n, loc in SHOWCASE.items():
        bpy.data.objects[n].location = loc
    bpy.context.view_layer.update()
    return {"objects": list(MODULES), "tris": {n: tris(bpy.data.objects[n]) for n in MODULES}}
