"""Seamless detail tiles baked from the procedural materials (fabric weave, leather grain, carpet
pile normals; walnut figure colour), and hero ambient occlusion baked into vertex colours.

Tiles are cached in art/out/tiles and rebuilt when missing. Each is baked on a flat plane the size
of one tile (procedurals use object space, so scale matches the hero), then made seamless by
cross-fading with a half-offset copy (normals) or book-matching a half-size patch (walnut colour)."""
import os

import bmesh
import bpy
import numpy as np

from common import ART, vendor

TILE_DIR = os.path.join(ART, "out", "tiles")
RES = 512
# key: (source material, map, tile size m)
TILES = {"Fabric": ("M_FabricSilver", "normal", 0.10), "Leather": ("M_Leather", "normal", 0.12),
         "Walnut": ("M_Walnut", "basecolor", 0.40), "Carpet": ("M_Carpet", "normal", 0.25)}
SUFFIX = {"normal": "N", "basecolor": "BC"}
AO_FLOOR = 0.55   # vertex AO is remapped to [AO_FLOOR, 1] so it darkens contact, never blackens


def tile_path(key, kind=None):
    kind = kind or TILES[key][1]
    p = os.path.join(TILE_DIR, f"T_Tile_{key}_{SUFFIX[kind]}.png")
    if not os.path.isfile(p):
        bake_tiles()
    return p


def _plane(name, size):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    h = size / 2
    vs = [bm.verts.new(c) for c in ((-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0))]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")
    for lp, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = t
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _seamless(path, normal):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)
    b = np.roll(np.roll(a, h // 2, 0), w // 2, 1)
    u = 1 - np.abs(np.linspace(-1, 1, w))
    v = 1 - np.abs(np.linspace(-1, 1, h))
    m = np.clip(np.outer(v, u) * 2.2, 0, 1)[..., None]      # 1 inside, 0 at the edges
    out = a * m + b * (1 - m)
    if normal:
        n = out[..., :3] * 2 - 1
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
        out[..., :3] = n * 0.5 + 0.5
    out[..., 3] = 1
    img.pixels.foreach_set(out.astype(np.float32).ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)


def _bookmatch(path):
    """Mirror a patch into a 2 x 2 book-matched tile (seamless by construction, like real walnut
    veneer), then scale back to the bake resolution."""
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)
    top = np.concatenate([a, a[:, ::-1]], 1)
    big = np.concatenate([top, top[::-1]], 0)
    out = big.reshape(h, 2, w, 2, 4).mean((1, 3))
    out[..., 3] = 1
    img.pixels.foreach_set(out.astype(np.float32).ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)


def bake_tiles():
    from materials import build
    os.makedirs(TILE_DIR, exist_ok=True)
    bm = vendor("bake_maps")
    for key, (src, kind, size) in TILES.items():
        mat = build(src, procedural=True, as_name=f"M_tmp_tile_{key}")
        mirrored = kind == "basecolor"
        ob = _plane(f"SM_tmp_tile_{key}", size / 2 if mirrored else size)
        ob.data.materials.append(mat)
        try:
            bm.run(low=ob.name, maps=[kind], res=RES, samples=8, out=TILE_DIR, name=f"Tile_{key}", device="GPU")
        finally:
            me = ob.data
            bpy.data.objects.remove(ob, do_unlink=True)
            bpy.data.meshes.remove(me)
            bpy.data.materials.remove(mat)
        for img in [i for i in bpy.data.images if i.name.startswith(f"T_Tile_{key}")]:
            bpy.data.images.remove(img)
        path = os.path.join(TILE_DIR, f"T_Tile_{key}_{SUFFIX[kind]}.png")
        if mirrored:
            _bookmatch(path)
        else:
            _seamless(path, kind == "normal")
    return sorted(os.listdir(TILE_DIR))


def bake_hero_ao(kind, samples=64):
    """Ambient occlusion of the hero seat into a vertex colour 'AO' (exported as COLOR_0).
    Recliner moving parts are pulled apart first, like the texture bake."""
    from lods_bake import TARGETS, _explode_hero
    O = bpy.data.objects
    parts = [O[n] for n in TARGETS[kind]]
    sc = bpy.context.scene
    prev = sc.render.engine
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    vendor("bake_maps")._set_device(sc, "GPU")
    for ob in parts:
        me = ob.data
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        attr = me.color_attributes.new("AO", "BYTE_COLOR", "POINT")
        me.color_attributes.active_color = attr
        ob.hide_set(False)
        ob.hide_render = False
    _explode_hero(kind, +1)
    try:
        vl = bpy.context.view_layer
        for o in vl.objects:
            o.select_set(False)
        for ob in parts:
            ob.select_set(True)
        vl.objects.active = parts[0]
        sc.render.bake.target = "VERTEX_COLORS"
        with bpy.context.temp_override(active_object=parts[0], object=parts[0], selected_objects=parts,
                                       selected_editable_objects=parts):
            assert bpy.ops.object.bake(type="AO") == {"FINISHED"}
    finally:
        _explode_hero(kind, -1)
        sc.render.bake.target = "IMAGE_TEXTURES"
        sc.render.engine = prev
    for ob in parts:
        attr = ob.data.color_attributes["AO"]
        c = np.empty(len(attr.data) * 4, np.float32)
        attr.data.foreach_get("color", c)
        c = c.reshape(-1, 4)
        # 32 levels: removes invisible sampling noise that compresses badly (each GLB must stay <= 300 KB)
        c[:, :3] = AO_FLOOR + (1 - AO_FLOOR) * np.round(c[:, :3] * 32) / 32
        c[:, 3] = 1
        attr.data.foreach_set("color", c.ravel())
    return {ob.name: len(ob.data.color_attributes["AO"].data) for ob in parts}
