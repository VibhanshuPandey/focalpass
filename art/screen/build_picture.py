"""Our own screen picture (spec goal 6): a desert valley at golden hour with a stone monolith,
built entirely by this script and rendered to public/pictures/screen.webp (2390 x 1000, 2.39:1).
Flat (1.85:1) shows the centre 1850 px, so the subject stays in the middle.

Run headless: python art/build.py --picture"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "pictures", "screen.webp")
W, H = 2390, 1000
SEED = 11
SUN_EL = 6.0      # degrees above the horizon: golden hour
SUN_AZ = -42.0    # degrees left of the view direction (+Y): just out of frame, back-lit horizon
SUN_ROT = 90.0 + SUN_AZ  # Blender sky: rotation 0 puts the sun on +X; 90 on +Y


def _material(name, color, rough=0.9, emission=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*emission[0], 1)
        b.inputs["Emission Strength"].default_value = emission[1]
    return m


def _terrain(name, size_x, size_y, y0, height, scale, mat, res=160, offset=0.0, ridge=False, rolling=False):
    """Noise-displaced grid; y0 = distance of its front edge from the camera."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=res, y_segments=max(8, res // 3), size=1.0)
    for v in bm.verts:
        x, y = v.co.x * size_x / 2, (v.co.y + 1) * size_y / 2 + y0
        n = noise.fractal(Vector((x * scale + offset, y * scale, 0.0)), 1.0, 2.0, 6)
        if ridge:
            n = 1.0 - abs(n)
        back = (v.co.y + 1) / 2  # 0 at the front edge, 1 at the back
        rise = back * back * (3 - 2 * back)  # meets the ground at its front edge (no floating cliff)
        h = (n * 0.5 + 0.5) if rolling else max(0.0, n)  # rolling dunes never flatten into patches
        v.co = Vector((x, y, h * height * (1.0 if rolling else rise)))
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _monolith(mat):
    """Weathered standing stone: a tapered, subdivided block roughened by noise."""
    me = bpy.data.meshes.new("Monolith")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=10, use_grid_fill=True)
    for v in bm.verts:
        z = v.co.z + 0.5                       # 0 bottom .. 1 top
        taper = 1.0 - 0.28 * z
        v.co.x *= 4.2 * taper
        v.co.y *= 2.4 * taper
        rough = noise.fractal(v.co * 0.9 + Vector((3.0, 1.0, 7.0)), 1.0, 2.0, 5)
        v.co += v.co.normalized() * 0.45 * rough
        v.co.z = z * 19.0
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new("Monolith", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (2.0, 62.0, 0.0)
    ob.rotation_euler = (0.0, math.radians(2.5), math.radians(18))
    return ob


def _sky(world):
    world.use_nodes = True
    nt = world.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    sky = nt.nodes.new("ShaderNodeTexSky")
    kinds = [i.identifier for i in sky.bl_rna.properties["sky_type"].enum_items]
    for k in ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING", "HOSEK_WILKIE"):
        if k in kinds:
            sky.sky_type = k
            break
    for attr, val in (("sun_elevation", math.radians(SUN_EL)), ("sun_rotation", math.radians(SUN_ROT)),
                      ("altitude", 200.0), ("air_density", 1.0), ("aerosol_density", 4.0), ("sun_size", math.radians(1.2))):
        if hasattr(sky, attr):
            try:
                setattr(sky, attr, val)
            except (TypeError, AttributeError):
                pass
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.35
    return sky


def _gpu(scene):
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == kind]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                return kind
    except Exception:  # noqa: BLE001 - CPU is always available
        pass
    return "CPU"


def build():
    random.seed(SEED)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    try:
        scene.render.engine = "CYCLES"
    except TypeError:
        pass
    device = _gpu(scene)
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = W, H
    scene.render.resolution_percentage = 100
    scene.view_settings.exposure = -1.45

    sand = _material("Sand", (0.62, 0.38, 0.2), 0.95)
    rock_near = _material("RockNear", (0.36, 0.2, 0.12), 0.85)
    rock_far = _material("RockFar", (0.42, 0.33, 0.36), 0.9)
    stone = _material("Stone", (0.3, 0.17, 0.1), 0.7)

    ground = bpy.data.meshes.new("Ground")
    gb = bmesh.new()
    bmesh.ops.create_grid(gb, x_segments=1, y_segments=1, size=1500)
    gb.to_mesh(ground)
    gb.free()
    ground.materials.append(sand)
    scene.collection.objects.link(bpy.data.objects.new("Ground", ground))
    _terrain("Dunes", 300, 120, -6, 2.2, 0.03, sand, res=420, offset=3.1, rolling=True)
    _terrain("RidgeNear", 420, 90, 60, 26, 0.012, rock_near, res=300, offset=9.7, ridge=True)
    _terrain("RangeFar", 900, 160, 150, 70, 0.006, rock_far, res=300, offset=21.3, ridge=True)
    _monolith(stone)

    world = bpy.data.worlds.new("World")
    scene.world = world
    _sky(world)
    sun_d = bpy.data.lights.new("Sun", "SUN")
    sun_d.energy, sun_d.angle = 5.0, math.radians(1.5)
    sun_d.color = (1.0, 0.66, 0.4)
    sun = bpy.data.objects.new("Sun", sun_d)
    scene.collection.objects.link(sun)
    el, az = math.radians(SUN_EL), math.radians(SUN_AZ)
    to_sun = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    sun.rotation_euler = (-to_sun).to_track_quat("-Z", "Y").to_euler()

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens, cam_d.sensor_fit, cam_d.sensor_width = 30, "HORIZONTAL", 36
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    cam.location = (0.0, -6.0, 3.2)
    cam.rotation_euler = (Vector((0.0, 60.0, 8.5)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    fmts = [i.identifier for i in bpy.types.ImageFormatSettings.bl_rna.properties["file_format"].enum_items]
    s = scene.render.image_settings
    s.file_format = "WEBP" if "WEBP" in fmts else "PNG"
    s.color_mode = "RGB"
    if hasattr(s, "quality"):
        s.quality = 82
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    scene.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    return {"file": OUT, "bytes": os.path.getsize(OUT), "device": device, "format": s.file_format}


if __name__ == "__main__":
    print("@@SUMMARY " + json.dumps(build()))
