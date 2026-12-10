"""the arcade hall's machines, out of Kenney's Mini Arcade (CC0).
writes webapp/scene/3d/arcade/props.glb"""
import os
import sys

import bpy  # noqa: F401, bmesh needs it loaded first
import bmesh

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, empty_scene, export, fetch, ground, import_joined, tris, unzip  # noqa: E402

KIT = ('https://opengameart.org/sites/default/files/kenney_mini-arcade_1.zip',
       '2acfe5cb44d392e834f77cf5488528c7cd45427cdf5fb941ce99856276158c19')
# kit units to m. the cabinets come out 1.73 tall, the hall is 5
SCALE = 2.4
PROPS = ['arcade-machine', 'dance-machine', 'basketball-game', 'pinball', 'air-hockey', 'gambling-machine',
         'vending-machine', 'ticket-machine', 'prize-wheel', 'prizes', 'cash-register']


def drop_glass(ob):
    """glass is a second material, hall props are seen from metres
    away and a transparent pass per machine isn't worth it"""
    glass = [i for i, m in enumerate(ob.data.materials) if m.name.startswith('glass')]
    if not glass:
        return
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in glass], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(ob.data)
    bm.free()
    for i in reversed(glass):
        ob.data.materials.pop(index=i)


def main():
    src = os.path.join(unzip(fetch(*KIT), ['Models/GLB format/']), 'Models', 'GLB format')
    empty_scene()
    out = []
    for name in PROPS:
        ob = import_joined(os.path.join(src, name + '.glb'), name)
        drop_glass(ob)
        if out:
            ob.data.materials[0] = out[0].data.materials[0]
        ground(ob)
        for v in ob.data.vertices:
            v.co *= SCALE
        ob.data.update()
        print(name, tris(ob), 'tris')
        out.append(ob)
    export(os.path.join(OUT, 'arcade', 'props.glb'), out)


if __name__ == '__main__':
    main()
