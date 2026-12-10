"""pines and rocks for ski.html, out of Quaternius' Stylized Nature
MegaKit (CC0). writes webapp/scene/3d/ski/nature.glb"""
import os
import sys

import bpy
import bmesh  # noqa: I100, bpy has to load first

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, empty_scene, export, fetch, flat_material, ground, import_joined, snow, tris, unzip  # noqa: E402

KIT = ('https://opengameart.org/sites/default/files/stylized_nature_megakitstandard.zip',
       '298f6732b872e4cf7b30e6e7abf9641c7f6dc6b326df37ac089533ed7e3d58c9')
# name: (source, height in m). heights match the old cone pines
PINES = {'pine_1': ('Pine_1', 3.9), 'pine_2': ('Pine_3', 4.3), 'pine_3': ('Pine_4', 3.6)}
ROCKS = {'rock_1': 'Rock_Medium_1', 'rock_2': 'Rock_Medium_2', 'rock_3': 'Rock_Medium_3'}
MASK = 256
TEX = 512


def trunk(ob, height):
    """the kit's bark is a pile of strips that only read as wood with
    its texture on. swap it for one tapered cylinder"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == 0], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    r = height * 0.03
    made = bmesh.ops.create_cone(bm, cap_ends=False, segments=9, radius1=r, radius2=r * 0.15, depth=height * 0.85)
    for v in made['verts']:
        v.co.z += height * 0.425
        # a bit of root flare, a perfect cylinder reads as a pole
        v.co.x *= 1 + 0.6 * max(0, 0.08 - v.co.z / height) / 0.08
        v.co.y *= 1 + 0.6 * max(0, 0.08 - v.co.z / height) / 0.08
    for f in {f for v in made['verts'] for f in v.link_faces}:
        f.material_index = 0
        f.smooth = True
    bm.to_mesh(ob.data)
    bm.free()


def shrink(mat, size, name):
    """keep the base colour map only, at `size`"""
    mat.name = name
    nodes = mat.node_tree.nodes
    for n in list(nodes):
        if n.type == 'NORMAL_MAP' or (n.type == 'TEX_IMAGE' and n.image.name.endswith('_Normal')):
            nodes.remove(n)
    img = next(n.image for n in nodes if n.type == 'TEX_IMAGE')
    img.scale(size, size)
    return mat


def main():
    src = os.path.join(unzip(fetch(*KIT), ['glTF/']), 'glTF')
    empty_scene()
    trunk_mat = flat_material('trunk', (0.2, 0.11, 0.06))
    leaves = bark = rock = None
    out = []
    for name, (file, height) in PINES.items():
        ob = import_joined(os.path.join(src, file + '.gltf'), name)
        ground(ob, height)
        if leaves is None:
            leaves = next(m for m in ob.data.materials if 'Leaves' in m.name)
            leaves.name = 'leaves'
            img = next(n.image for n in leaves.node_tree.nodes if n.type == 'TEX_IMAGE')
            img.scale(MASK, MASK)
        if bark is None:
            bark = shrink(ob.data.materials[0], TEX, 'bark')
        ob.data.materials[0] = bark
        ob.data.materials[1] = leaves
        snow(ob, cards={0, 1})
        # the forest is 270 of these, the full bark there is ~1M tris
        far = ob.copy()
        far.data = ob.data.copy()
        far.name = far.data.name = name + '_far'
        bpy.context.collection.objects.link(far)
        far.data.materials[0] = trunk_mat
        trunk(far, height)
        snow(far, cards={1})
        out += [ob, far]
    for name, file in ROCKS.items():
        ob = import_joined(os.path.join(src, file + '.gltf'), name)
        ground(ob)
        k = 1.1 / max(max(abs(v.co.x), abs(v.co.y)) for v in ob.data.vertices)
        for v in ob.data.vertices:
            v.co *= k
        if rock is None:
            rock = shrink(ob.data.materials[0], TEX, 'rock')
        ob.data.materials[0] = rock
        snow(ob, up=0.35)
        out.append(ob)
    for ob in out:
        print(ob.name, tris(ob), 'tris')
    export(os.path.join(OUT, 'ski', 'nature.glb'), out)


if __name__ == '__main__':
    main()
