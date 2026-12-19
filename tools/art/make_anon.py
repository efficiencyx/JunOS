"""him, out of VRoid's HairSample_Male (CC0, the licence is in the
VRM's own meta). writes webapp/scene/3d/ski/him.glb, same 22-bone
skeleton as make_jun.py's her so the ride bake fits both"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, export, fetch, tris  # noqa: E402
from make_jun import regroup  # noqa: E402
from ski_kit import bake, mesh_object, poles, skis, steady, turn, weighted  # noqa: E402

VRM = ('https://github.com/madjin/vrm-samples/raw/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/HairSample_Male.vrm',
       '7aeca142dabbc26ba0f5b9c998c8f3cb6df341287d67788427ac837223785a3f')
PARTS = {'Body': 'Human', 'Face': 'face', 'Hair001': 'hair'}
# his hoodie is as white as hers, multiplied into his RIDERS jacket blue
TINT = {'M00_006_01_Tops_01': (0.31, 0.53, 0.88)}
A_POSE = math.radians(40)
BLOCKS = 8

# name, VRM joint, the joint its tail sits on (None keeps the VRM
# tail), parent, extra VRM groups that fold in
BONES = [('pelvis', 'C_Hips', 'C_Spine', None, ()),
         ('spine_01', 'C_Spine', 'C_Chest', 'pelvis', ()),
         ('spine_02', 'C_Chest', 'C_UpperChest', 'spine_01', ()),
         ('spine_03', 'C_UpperChest', 'C_Neck', 'spine_02', ('J_Sec_C_Hood', 'HoodString')),
         ('neck_01', 'C_Neck', 'C_Head', 'spine_03', ()),
         ('head', 'C_Head', None, 'neck_01', ('FaceEye', 'HairJoint'))]
for s, S in (('l', 'L'), ('r', 'R')):
    BONES += [(f'clavicle_{s}', f'{S}_Shoulder', f'{S}_UpperArm', 'spine_03', ()),
              (f'upperarm_{s}', f'{S}_UpperArm', f'{S}_LowerArm', f'clavicle_{s}', ()),
              (f'lowerarm_{s}', f'{S}_LowerArm', f'{S}_Hand', f'upperarm_{s}', ()),
              (f'hand_{s}', f'{S}_Hand', f'{S}_Middle1', f'lowerarm_{s}', tuple(f'J_Bip_{S}_{f}' for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little'))),
              (f'thigh_{s}', f'{S}_UpperLeg', f'{S}_LowerLeg', 'pelvis', ()),
              (f'calf_{s}', f'{S}_LowerLeg', f'{S}_Foot', f'thigh_{s}', ()),
              (f'foot_{s}', f'{S}_Foot', f'{S}_ToeBase', f'calf_{s}', ()),
              (f'ball_{s}', f'{S}_ToeBase', None, f'foot_{s}', ())]


def target(group):
    for name, joint, _, _, extra in BONES:
        if group == 'J_Bip_' + joint or any(e in group for e in extra):
            return name
    return None


def skeleton(src):
    arm = bpy.data.armatures.new('rig')
    ob = bpy.data.objects.new('rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    sb = src.data.bones
    at = {b.name: src.matrix_world @ b.head_local for b in sb}
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for name, joint, tip, parent, _ in BONES:
        eb = arm.edit_bones.new(name)
        eb.head = at['J_Bip_' + joint]
        eb.tail = at['J_Bip_' + tip] if tip else src.matrix_world @ sb['J_Bip_' + joint].tail_local
        if parent:
            eb.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def lower_arms(arm, parts):
    """VRoid rests in a T-pose, the ride bake was tuned on A-poses.
    pose the arms down, bake that into the meshes, make it the rest"""
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    for s, side in (('_l', 1), ('_r', -1)):
        turn(arm, 'upperarm' + s, Vector((0, 1, 0)), side * A_POSE)
    for ob in parts:
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='rig')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply()
    bpy.ops.object.mode_set(mode='OBJECT')
    for ob in parts:
        ob.modifiers.new('rig', 'ARMATURE').object = arm


def tint(img, rgb):
    px = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(px)
    px.reshape(-1, 4)[:, :3] *= rgb
    img.pixels.foreach_set(px)
    img.pack()


def box(ob, mats):
    """x span, front y and z span of the verts on materials `mats`"""
    idx = {i for i, m in enumerate(ob.data.materials) if m and any(k in m.name for k in mats)}
    vi = {i for p in ob.data.polygons if p.material_index in idx for i in p.vertices}
    vs = [ob.data.vertices[i].co for i in vi]
    return (min(v.x for v in vs), max(v.x for v in vs), min(v.y for v in vs), max(v.y for v in vs),
            min(v.z for v in vs), max(v.z for v in vs))


def censor(arm, face):
    """bodycam mosaic: his own face rendered flat, averaged into
    BLOCKS x BLOCKS squares on a card just in front of it. the head
    hides the card from behind, nothing has to run in the browser"""
    x0, x1, front, _, z0, z1 = box(face, ('EyeWhite', 'FaceBrow', 'FaceMouth'))
    side = max(x1 - x0, z1 - z0) + 0.03
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = side
    cam.location = (cx, front - 1, cz)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = BLOCKS * 16
    sc.render.filepath = os.path.join(bpy.app.tempdir, 'face.png')
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(sc.render.filepath)
    px = np.empty(len(shot.pixels), np.float32)
    shot.pixels.foreach_get(px)
    blocks = px.reshape(BLOCKS, 16, BLOCKS, 16, 4).mean(axis=(1, 3))
    bpy.data.images.remove(shot)
    bpy.data.objects.remove(cam)
    img = bpy.data.images.new('censor', BLOCKS, BLOCKS)
    img.pixels.foreach_set(np.ascontiguousarray(blocks).ravel())
    img.pack()
    mat = bpy.data.materials.new('censor')
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    h, y = side / 2, front - 0.012
    me = bpy.data.meshes.new('censor')
    me.from_pydata([(cx - h, y, cz - h), (cx + h, y, cz - h), (cx + h, y, cz + h), (cx - h, y, cz + h)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for lp, co in zip(me.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[lp.index].uv = co
    me.materials.append(mat)
    ob = bpy.data.objects.new('censor', me)
    sc.collection.objects.link(ob)
    weighted(ob, arm, [{'head': 1.0}] * 4)
    return ob


def beanie(arm, hair):
    """a dome fitted to the hair's box (the spikes never poke out of
    a box), a cuff round the brow, in RIDERS' beanie navy"""
    x0, x1, y0, y1, _, top = box(hair, ('Hair',))
    brow = top - 0.11
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2 + 0.008, brow))
    r = Vector(((x1 - x0) / 2 * 1.06, (y1 - y0) / 2 * 1.02, top - brow + 0.012))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context='VERTS')
    steady(bm)
    for v in bm.verts:
        v.co = c + Vector((v.co.x * r.x, v.co.y * r.y, v.co.z * r.z))
    dome = mesh_object('beanie', bm, ['beanie'])
    bm = bmesh.new()
    n, lo, hi = 48, [], []
    for i in range(n):
        th = i / n * math.tau
        d = Vector((math.cos(th) * (r.x + 0.01), math.sin(th) * (r.y + 0.01), 0))
        lo.append(bm.verts.new(c + d + Vector((0, 0, -0.012))))
        hi.append(bm.verts.new(c + d * 1.01 + Vector((0, 0, 0.04))))
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    band = mesh_object('beanie_band', bm, ['beanie'])
    out = [dome, band]
    for ob in out:
        sol = ob.modifiers.new('sol', 'SOLIDIFY')
        sol.thickness = 0.008
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='sol')
        weighted(ob, arm, [{'head': 1.0}] * len(ob.data.vertices))
    return out


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=fetch(*VRM))
    src = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    # VRoid faces +y in blender, every other rider faces -y
    flip = Matrix.Rotation(math.pi, 4, 'Z')
    src.data.transform(flip)
    parts = []
    for old, new in PARTS.items():
        ob = bpy.data.objects[old]
        ob.data.transform(flip)
        if ob.data.shape_keys:
            ob.shape_key_clear()
        parts.append(ob)
    bpy.context.view_layer.update()
    arm = skeleton(src)
    for ob, name in zip(parts, PARTS.values()):
        regroup(ob, arm, target, BONES)
        ob.matrix_parent_inverse.identity()
        ob.name = ob.data.name = name
    for o in list(bpy.data.objects):
        if o not in parts and o is not arm:
            bpy.data.objects.remove(o)
    lower_arms(arm, parts)
    for img in bpy.data.images:
        if img.name in TINT:
            tint(img, TINT[img.name])
    face, hair = parts[1], parts[2]
    extra = [censor(arm, face)] + beanie(arm, hair) + skis(arm) + poles(arm)
    bake(arm)
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    print('him', sum(tris(o) for o in parts + extra), 'tris')
    return arm, parts + extra


def main():
    arm, parts = build()
    export(os.path.join(OUT, 'ski', 'him.glb'), [arm] + parts, animations=True)


if __name__ == '__main__':
    main()
