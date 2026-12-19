"""her, out of Nuke84's Jun (CC BY 4.0,
https://smutba.se/project/48e7ccc0-b4f0-4291-bfd7-d73f0992761a/).
the site is behind a bot check so download the .blend yourself:
  python make_jun.py -- ~/Downloads/Jun_MDRGF_v1(Public).blend
writes webapp/scene/3d/ski/her.glb, make_anon.py writes him"""
import os
import re
import sys

import bpy
import bmesh
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, export, tris  # noqa: E402
from ski_kit import bake, poles, skis  # noqa: E402

PARTS = {'Jun_Bod': 'Human', 'Jun_Hair': 'hair', 'Jun_Hoodie': 'hoodie', 'Jun_Pants': 'pants', 'Jun_shoes': 'shoes'}
CLOTHES = ('Jun_Hoodie', 'Jun_Pants', 'Jun_shoes')
# the 50 shape keys include the adult ones, only the face survives
KEEP_KEY = re.compile(r'^(base|[emb]\.)(?!.*(blowjob|ahegao))')
MATS = {'Jun_Limbs': 'Jun_Body', 'Jun_Face.Emissive': 'Jun_Face'}
TEX_MAX = 2048

# ski_kit.py poses by game_engine names. ARP splits each limb
# in twist + stretch halves, so a bone runs head of the first to tail
# of the last, the extras (fingers, hair, breasts) fold in
SIDES = ('l', 'r')
BONES = [('pelvis', ('root.x',), None, ()),
         ('spine_01', ('spine_01.x',), 'pelvis', ()),
         ('spine_02', ('spine_02.x',), 'spine_01', ()),
         ('spine_03', ('spine_03.x', 'spine_04.x'), 'spine_02', ('Breast_L', 'Breast_R')),
         ('neck_01', ('neck.x',), 'spine_03', ()),
         ('head', ('head.x',), 'neck_01', ('Eye.', 'Hair'))]
for s in SIDES:
    BONES += [(f'clavicle_{s}', (f'shoulder.{s}',), 'spine_03', ()),
              (f'upperarm_{s}', (f'c_arm_twist_offset.{s}', f'arm_stretch.{s}'), f'clavicle_{s}', ()),
              (f'lowerarm_{s}', (f'forearm_stretch.{s}', f'forearm_twist.{s}'), f'upperarm_{s}', ()),
              (f'hand_{s}', (f'hand.{s}',), f'lowerarm_{s}', ('pinky', 'ring', 'middle', 'index', 'thumb', 'c_fist')),
              (f'thigh_{s}', (f'thigh_twist.{s}', f'thigh_stretch.{s}'), 'pelvis', (f'Butt.{s.upper()}',)),
              (f'calf_{s}', (f'leg_stretch.{s}', f'leg_twist.{s}'), f'thigh_{s}', ()),
              (f'foot_{s}', (f'foot.{s}',), f'calf_{s}', ()),
              (f'ball_{s}', (f'toes_01.{s}',), f'foot_{s}', ())]


def target(group):
    for name, chain, _, extra in BONES:
        if group in chain or group in extra:
            return name
        side = name[-2:] in ('_l', '_r') and '.' + name[-1]
        if any(e in group for e in extra) and (not side or group.endswith(side)):
            return name
    return None


def skeleton(src):
    arm = bpy.data.armatures.new('rig')
    ob = bpy.data.objects.new('rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    sb = src.data.bones
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for name, chain, parent, _ in BONES:
        eb = arm.edit_bones.new(name)
        eb.head = src.matrix_world @ sb[chain[0]].head_local
        eb.tail = src.matrix_world @ sb[chain[-1]].tail_local
        if parent:
            eb.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def regroup(ob, arm, target=target, bones=BONES):
    names = {g.index: g.name for g in ob.vertex_groups}
    moved = [{} for _ in ob.data.vertices]
    for v in ob.data.vertices:
        for g in v.groups:
            t = target(names[g.group])
            if t and g.weight > 0:
                moved[v.index][t] = moved[v.index].get(t, 0) + g.weight
    loose = sum(not w for w in moved)
    if loose:
        raise SystemExit(f'{ob.name}: {loose} vertices on no bone, extend BONES')
    ob.vertex_groups.clear()
    for name, *_ in bones:
        ob.vertex_groups.new(name=name)
    for i, w in enumerate(moved):
        total = sum(w.values()) or 1
        for t, x in w.items():
            ob.vertex_groups[t].add([i], x / total, 'REPLACE')
    ob.modifiers.clear()
    ob.parent = arm
    ob.modifiers.new('rig', 'ARMATURE').object = arm


def strip_keys(ob):
    keys = ob.data.shape_keys
    if not keys:
        return
    for k in list(keys.key_blocks)[1:]:
        if not KEEP_KEY.match(k.name):
            ob.shape_key_remove(k)


def merge_slots(ob):
    mats = ob.data.materials
    old = [MATS.get(m.name, m.name) if m else '' for m in mats]
    kept = [n for n in dict.fromkeys(old) if n and not n.startswith('Outline')]
    faces = [kept.index(old[p.material_index]) for p in ob.data.polygons]
    mats.clear()
    for n in kept:
        mats.append(bpy.data.materials[n])
    ob.data.polygons.foreach_set('material_index', faces)


def cover(body, clothes, reach=0.04):
    """drop the skin under the outfit. it never shows, pokes through
    the hoodie when she bends, and carries the bits we don't ship"""
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(c, dg) for c in clothes]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.normal_update()
    hidden = set()
    for v in bm.verts:
        for t in trees:
            if t.ray_cast(v.co + v.normal * 0.001, v.normal, reach)[0] is not None:
                hidden.add(v.index)
                break
    dead = [f for f in bm.faces if all(v.index in hidden for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(body.data)
    bm.free()
    return len(dead)


def flat(mat):
    """base colour only, she's drawn toon. the normal maps and the
    blush mix don't survive glTF anyway"""
    nt = mat.node_tree
    img = next(n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image
               and n.image.name.endswith('_BaseColor.png') and 'Blush' not in n.image.name)
    if max(img.size) > TEX_MAX:
        img.scale(TEX_MAX, TEX_MAX)
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs[0], out.inputs[0])


def build(path):
    bpy.ops.wm.open_mainfile(filepath=path)
    src = bpy.data.objects['Jun_rig']
    src.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    arm = skeleton(src)
    parts = []
    for name in PARTS:
        ob = bpy.data.objects[name]
        ob.hide_set(False)
        ob.hide_render = False
        strip_keys(ob)
        merge_slots(ob)
        parts.append(ob)
    print('skin under clothes:', cover(bpy.data.objects['Jun_Bod'], [bpy.data.objects[c] for c in CLOTHES]), 'faces')
    for ob in parts:
        regroup(ob, arm)
        ob.matrix_parent_inverse.identity()
    for ob, name in zip(parts, PARTS.values()):
        ob.name = ob.data.name = name
    for m in {m for ob in parts for m in ob.data.materials}:
        flat(m)
    keep = set(parts) | {arm}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    extra = skis(arm) + poles(arm)
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    bake(arm)
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    print('her', sum(tris(o) for o in parts + extra), 'tris')
    return arm, parts + extra


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not args:
        raise SystemExit(__doc__)
    arm, parts = build(os.path.expanduser(args[0]))
    export(os.path.join(OUT, 'ski', 'her.glb'), [arm] + parts, animations=True, shape_keys=True, images='JPEG')


if __name__ == '__main__':
    main()
