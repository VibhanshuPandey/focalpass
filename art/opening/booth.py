"""Projection booth behind the hall's back wall, built from the layout export so the projector's lens
sits exactly on the opening's beam (art/out/layout/grand-cinema.json "opening.portPose", written by
src/venue/beamRide.ts). Render only."""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from projector import build_projector  # noqa: E402

LAYOUT = os.path.join(ART, "out", "layout", "grand-cinema.json")
VENUE = os.path.join(os.path.dirname(ART), "src", "venue", "venues", "grand-cinema.json")
WALL_T = 0.3
PORT_W, PORT_H = 1.2, 0.5
LENS_BEHIND_WALL = 1.2        # lens front, behind the wall's booth face, metres along the beam (room for a visible shaft)
BOOTH = {"depth": 3.6, "half_width": 3.0, "floor_below_lens": 1.25, "height": 2.9}


def to_blender(p):
    """Engine (x, y up, z toward the back) -> Blender (X, Y, Z up): (-x, z, y)."""
    return (-p[0], p[2], p[1])


def _coll(name):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    for ob in list(c.all_objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    return c


def _mat(name, rgb, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m


def _slab(coll, name, lo, hi, mat):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    s = [b - a for a, b in zip(lo, hi)]
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1)))
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def build_booth(lay=None):
    """Booth + back wall with the port opening + projector on the beam. Returns the projector parts
    plus port_centre (Vector) and port_plane_y (the wall's booth face)."""
    lay = lay or json.load(open(LAYOUT))
    venue = json.load(open(VENUE))
    back = venue["hall"]["backZ"]
    ceil = venue["hall"]["height"]
    pose = lay["opening"]["portPose"]
    cam = Vector(to_blender(pose["position"]))
    aim = (Vector(to_blender(pose["target"])) - cam).normalized()
    port_c = Vector((0.0, back, ceil - 2.1))

    coll = _coll("COL_Booth")
    wall = _mat("M_BoothWall", (0.03, 0.03, 0.032), 0.85)
    floor = _mat("M_BoothFloor", (0.045, 0.042, 0.04), 0.7)
    # back wall of the hall with the port cut out (four slabs around the opening)
    y0, y1 = back, back + WALL_T
    hw = BOOTH["half_width"] + 1.0
    _slab(coll, "SM_Booth_WallLow", (-hw, y0, port_c.z - 3.5), (hw, y1, port_c.z - PORT_H / 2), wall)
    _slab(coll, "SM_Booth_WallHigh", (-hw, y0, port_c.z + PORT_H / 2), (hw, y1, port_c.z + 2.5), wall)
    _slab(coll, "SM_Booth_WallL", (-hw, y0, port_c.z - PORT_H / 2), (-PORT_W / 2, y1, port_c.z + PORT_H / 2), wall)
    _slab(coll, "SM_Booth_WallR", (PORT_W / 2, y0, port_c.z - PORT_H / 2), (hw, y1, port_c.z + PORT_H / 2), wall)

    # projector: lens front on the beam line, LENS_BEHIND_WALL behind the booth face of the wall
    t = (y1 + LENS_BEHIND_WALL - cam.y) / aim.y        # aim.y < 0: negative t walks back up the beam
    lens_at = cam + aim * t
    P = build_projector(coll)
    root = P["root"]
    root.location = lens_at
    # local -Y must point along aim: tilt about X
    root.rotation_euler = (math.asin(-aim.z), 0.0, math.atan2(-aim.x, -aim.y) if abs(aim.x) > 1e-9 else 0.0)
    bpy.context.view_layer.update()

    fl = lens_at.z - BOOTH["floor_below_lens"]
    d, w, h = BOOTH["depth"], BOOTH["half_width"], BOOTH["height"]
    _slab(coll, "SM_Booth_Floor", (-w, y1, fl - 0.1), (w, y1 + d, fl), floor)
    _slab(coll, "SM_Booth_Ceiling", (-w, y1, fl + h), (w, y1 + d, fl + h + 0.1), wall)
    _slab(coll, "SM_Booth_Back", (-w, y1 + d, fl), (w, y1 + d + 0.1, fl + h), wall)
    _slab(coll, "SM_Booth_SideL", (-w - 0.1, y1, fl), (-w, y1 + d, fl + h), wall)
    _slab(coll, "SM_Booth_SideR", (w, y1, fl), (w + 0.1, y1 + d, fl + h), wall)
    # pedestal from the floor up to the body, vertical (not tilted with the projector)
    body_c = P["body"].matrix_world @ Vector((0, 0.48, -0.24))
    _slab(coll, "SM_Proj_Pedestal", (body_c.x - 0.14, body_c.y - 0.2, fl), (body_c.x + 0.14, body_c.y + 0.2, body_c.z), floor)
    _slab(coll, "SM_Proj_Base", (body_c.x - 0.35, body_c.y - 0.45, fl), (body_c.x + 0.35, body_c.y + 0.45, fl + 0.08), floor)
    P["port_centre"] = port_c
    P["port_plane_y"] = y1
    P["collection"] = coll
    return P
