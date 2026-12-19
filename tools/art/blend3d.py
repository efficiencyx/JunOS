"""shared bits for the 3d generators. run them with a python that has
bpy (pip install bpy==5.3.1), they write .glb into webapp/scene/3d/"""
import hashlib
import os
import urllib.request
import zipfile

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'webapp', 'scene', '3d')
CACHE = os.path.join(os.environ.get('XDG_CACHE_HOME', os.path.expanduser('~/.cache')), 'junos-art')


def fetch(url, sha256):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, sha256[:16] + '-' + url.rsplit('/', 1)[-1].split('?')[0])
    if not os.path.exists(path):
        print('fetching', url)
        tmp = path + '.part'
        urllib.request.urlretrieve(url, tmp)
        os.replace(tmp, path)
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    if h.hexdigest() != sha256:
        os.remove(path)
        raise SystemExit(f'{url}: sha256 is {h.hexdigest()}, expected {sha256}')
    return path


def unzip(path, names):
    out = os.path.join(CACHE, os.path.basename(path) + '.d')
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if any(n.startswith(p) for p in names) and not os.path.exists(os.path.join(out, n)):
                z.extract(n, out)
    return out


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_joined(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    names = [o.name for o in new]
    meshes = [o for o in new if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for n in names:
        if n != ob.name and n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n])
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = ob.data.name = name
    return ob


def ground(ob, height=None):
    """origin at the bottom centre, optionally scaled to a height"""
    me = ob.data
    zs = [v.co.z for v in me.vertices]
    lo, hi = min(zs), max(zs)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    c = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, lo))
    k = (height / (hi - lo)) if height else 1
    for v in me.vertices:
        v.co = (v.co - c) * k
    me.update()


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def decimate(ob, target, only=None):
    """collapse toward `target` triangles. `only` is a material index,
    the other materials keep every face"""
    have = tris(ob)
    if have <= target:
        return
    vg = None
    if only is not None:
        vg = ob.vertex_groups.new(name='decimate')
        idx = {i for p in ob.data.polygons if p.material_index == only for i in p.vertices}
        vg.add(list(idx), 1.0, 'REPLACE')
        part = sum(len(p.vertices) - 2 for p in ob.data.polygons if p.material_index == only)
        ratio = max(0.02, (target - (have - part)) / part)
    else:
        ratio = target / have
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    if vg:
        m.vertex_group = vg.name
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)
    # the apply rebuilds the mesh, vg points at freed memory now
    if only is not None:
        ob.vertex_groups.remove(ob.vertex_groups['decimate'])


def snow(ob, up=0.25, reach=6.0, cards=()):
    """snow on faces looking up with nothing above them, in the alpha of
    COLOR_0. rgb keeps the kit's own shading colour (white without one).
    `cards` are material indices drawn double sided, either face counts"""
    me = ob.data
    bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
    amount = [0.0] * len(me.vertices)
    count = [0] * len(me.vertices)
    for p in me.polygons:
        nz = abs(p.normal.z) if p.material_index in cards else p.normal.z
        face = max(0.0, (nz - up) / (1 - up))
        for i in p.vertices:
            amount[i] += face
            count[i] += 1
    for i, v in enumerate(me.vertices):
        if not count[i]:
            continue
        a = amount[i] / count[i]
        if a > 0:
            hit = bvh.ray_cast(v.co + Vector((0, 0, 0.03)), Vector((0, 0, 1)), reach)
            if hit[0] is not None:
                a *= 0.25
        amount[i] = a
    shade = [(1.0, 1.0, 1.0)] * len(me.loops)
    if me.color_attributes:
        src = me.color_attributes[0]
        for lp in me.loops:
            c = src.data[lp.index if src.domain == 'CORNER' else lp.vertex_index].color
            shade[lp.index] = (c[0], c[1], c[2])
    for old in list(me.color_attributes):
        me.color_attributes.remove(old)
    # FLOAT_COLOR, a byte colour would go out sRGB decoded
    attr = me.color_attributes.new('snow', 'FLOAT_COLOR', 'CORNER')
    for lp in me.loops:
        attr.data[lp.index].color = (*shade[lp.index], min(1, amount[lp.vertex_index]))
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


def flat_material(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*color, 1)
    return m


def export(path, objects, animations=False, shape_keys=False, images='AUTO'):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_normals=True, export_texcoords=True, export_tangents=False,
        export_materials='EXPORT', export_image_format=images, export_jpeg_quality=90,
        # applying modifiers drops every shape key
        export_yup=True, export_apply=not shape_keys, export_morph=shape_keys, export_animations=animations,
        export_animation_mode='NLA_TRACKS', export_skins=True, export_def_bones=True,
    )
    print(os.path.relpath(path), os.path.getsize(path), 'bytes')
