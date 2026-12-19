"""the ski kit both riders share: skis, poles, the pose turns and the
one 'ride' clip. make_jun.py and make_anon.py build the bodies and
call into this, it writes nothing on its own"""
import math

import bpy
import bmesh
from mathutils import Matrix, Vector


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    return m


def weighted(ob, arm, weights):
    """weights: vertex -> {bone: w}"""
    for i, ws in enumerate(weights):
        for bone, w in ws.items():
            g = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
            g.add([i], w, 'REPLACE')
    ob.parent = arm
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def mesh_object(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(material(m))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def steady(bm):
    """create_uvsphere comes out in a new vertex order every run, so
    the glb churns. sort it"""
    for seq, key in ((bm.verts, lambda v: tuple(round(c, 5) for c in v.co)),
                     (bm.faces, lambda f: sorted(v.index for v in f.verts))):
        rank = {e: i for i, e in enumerate(sorted(seq, key=key))}
        seq.sort(key=rank.__getitem__)
        seq.index_update()


def ball(arm, at, r, name, mat, bone='head'):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=r, matrix=Matrix.Translation(at))
    steady(bm)
    ob = mesh_object(name, bm, [mat])
    weighted(ob, arm, [{bone: 1.0}] * len(ob.data.vertices))
    return ob


def loft(bm, rows, mat=0, cap=True):
    """rings of verts joined into a tube, rows[i] a list of points"""
    rings = [[bm.verts.new(p) for p in r] for r in rows]
    n = len(rings[0])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k])).material_index = mat
    if cap:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat
        bm.faces.new(rings[-1]).material_index = mat
    return rings


def box(bm, lo, hi, mat):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    loft(bm, [[(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)] for y in (y0, y1)], mat)


def skis(arm):
    """she faces -y, so the shovel (the curled tip) is at -y. a rounded
    deck, sidecut (waist narrower than tip and tail), the top stripe in
    the jacket colour and a toe + heel binding"""
    out = []
    L, T = 1.6, 0.02
    prof = [(math.cos(a), math.sin(a)) for a in (math.pi * (i + 0.5) / 4 for i in range(4))]
    for side in ('_l', '_r'):
        foot = arm.data.bones['foot' + side]
        ball_b = arm.data.bones['ball' + side]
        c = Vector((foot.head_local.x, (foot.head_local.y + ball_b.head_local.y) / 2, 0.0))
        bm = bmesh.new()
        segs = 48
        rows, mid = [], []
        for i in range(segs + 1):
            t = i / segs
            y = c.y - 0.55 * L + t * L
            tip = max(0.0, 1 - t / 0.14)
            tail = max(0.0, (t - 0.94) / 0.06)
            z = 0.008 + 0.11 * tip ** 2.2 + 0.02 * tail ** 2
            w = 0.085 + 0.022 * (2 * t - 1.1) ** 2
            w *= min(1.0, 0.55 + 4 * min(t, 1 - t))
            th = T * (0.55 + 0.45 * min(1.0, 6 * min(t, 1 - t)))
            ring = [(c.x - w / 2, y, z - th / 2), (c.x + w / 2, y, z - th / 2)]
            ring += [(c.x + w / 2 - 0.006 * (1 - px), y, z + th / 2 * py) for px, py in prof[:2]]
            ring += [(c.x - w / 2 + 0.006 * (1 + px), y, z + th / 2 * py) for px, py in prof[2:]]
            rows.append(ring)
            mid.append((y, z + th / 2 + 0.0008, w))
        loft(bm, rows)
        toe = ball_b.head_local.y
        heel = foot.head_local.y + 0.07
        box(bm, (c.x - 0.032, toe - 0.07, 0.012), (c.x + 0.032, heel + 0.11, 0.022), 2)
        for y0, y1, h in ((toe - 0.075, toe - 0.005, 0.055), (heel, heel + 0.1, 0.07)):
            box(bm, (c.x - 0.04, y0, 0.02), (c.x + 0.04, y1, h), 3)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        for (y0, z0, w0), (y1, z1, w1) in zip(mid[2:-3], mid[3:-2]):
            v = [bm.verts.new(p) for p in ((c.x - 0.012, y0, z0), (c.x + 0.012, y0, z0),
                                           (c.x + 0.012, y1, z1), (c.x - 0.012, y1, z1))]
            bm.faces.new(v).material_index = 1
        ob = mesh_object('ski' + side, bm, ['skis', 'jacket', 'poles', 'ink'])
        weighted(ob, arm, [{'foot' + side: 1.0}] * len(ob.data.vertices))
        out.append(ob)
    return out


def poles(arm):
    """tapered shaft, a moulded grip with a strap, the basket a ring
    with four spokes, then the spike"""
    out = []
    L = 1.15
    for side in ('_l', '_r'):
        hand = arm.data.bones['hand' + side]
        grip = hand.head_local + (hand.tail_local - hand.head_local) * 0.9
        g = Vector((grip.x, grip.y, grip.z))
        bm = bmesh.new()

        def turn(z, r, n=10, dx=0.0):
            return [(g.x + dx + r * math.cos(2 * math.pi * k / n), g.y + r * math.sin(2 * math.pi * k / n), g.z + z)
                    for k in range(n)]

        loft(bm, [turn(z, r) for z, r in ((-L, 0.0045), (-0.1, 0.009), (-0.06, 0.0095))])
        loft(bm, [turn(z, r) for z, r in ((-0.1, 0.0125), (-0.07, 0.016), (-0.02, 0.0145),
                                          (0.03, 0.0155), (0.07, 0.019), (0.085, 0.014))], 1)
        loft(bm, [turn(z, r, 6) for z, r in ((-L - 0.04, 0.0005), (-L, 0.004))], 0)
        bz = -L + 0.09
        ring = [[(g.x + (0.05 + dr) * math.cos(2 * math.pi * k / 16), g.y + (0.05 + dr) * math.sin(2 * math.pi * k / 16), g.z + bz + dz)
                 for k in range(16)] for dr, dz in ((-0.006, -0.003), (0.006, -0.003), (0.006, 0.003), (-0.006, 0.003))]
        loft(bm, [[ring[j][k] for j in range(4)] for k in range(16)] + [[ring[j][0] for j in range(4)]], 1, cap=False)
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            ca, sa = math.cos(a), math.sin(a)
            loft(bm, [[(g.x + r * ca - 0.003 * sa, g.y + r * sa + 0.003 * ca, g.z + bz + dz) for dz in (-0.002, 0.002)]
                      + [(g.x + r * ca + 0.003 * sa, g.y + r * sa - 0.003 * ca, g.z + bz + dz) for dz in (0.002, -0.002)]
                      for r in (0.008, 0.046)], 1)
        strap = [(g.x + 0.03 * math.sin(math.pi * k / 10), g.y, g.z + 0.08 - 0.13 * (1 - math.cos(math.pi * k / 10)) / 2)
                 for k in range(11)]
        loft(bm, [[(x - 0.002, y - 0.009, z), (x + 0.002, y - 0.009, z), (x + 0.002, y + 0.009, z), (x - 0.002, y + 0.009, z)]
                  for x, y, z in strap], 1)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        ob = mesh_object('pole' + side, bm, ['poles', 'ink'])
        weighted(ob, arm, [{'hand' + side: 1.0}] * len(ob.data.vertices))
        out.append(ob)
    return out


POSE_BONES = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
              'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r',
              'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r')


def turn(arm, name, axis, angle):
    """rotate a pose bone round its own head, axis in armature space"""
    pb = arm.pose.bones[name]
    m = pb.matrix.copy()
    head = m.to_translation()
    pb.matrix = Matrix.Translation(head) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-head) @ m
    bpy.context.view_layer.update()


def pose(arm, k):
    """k 0 is standing on the skis, 1 the full tuck"""
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    bpy.context.view_layer.update()
    X = Vector((1, 0, 0))
    a = 0.3 + 0.6 * k
    ankles = {s: arm.pose.bones['foot' + s].head.copy() for s in ('_l', '_r')}
    for s in ('_l', '_r'):
        turn(arm, 'thigh' + s, X, -a)
        turn(arm, 'calf' + s, X, 2 * a)
        turn(arm, 'foot' + s, X, -a)
    drop = sum((arm.pose.bones['foot' + s].head - ankles[s] for s in ('_l', '_r')), Vector()) / 2
    pb = arm.pose.bones['pelvis']
    pb.matrix = Matrix.Translation(-drop) @ pb.matrix
    bpy.context.view_layer.update()
    lean = 0.25 + 0.55 * k
    for b in ('spine_01', 'spine_02', 'spine_03'):
        turn(arm, b, X, lean / 3)
    turn(arm, 'neck_01', X, -lean * 0.4)
    turn(arm, 'head', X, -lean * 0.4)
    for s, side in (('_l', 1), ('_r', -1)):
        turn(arm, 'upperarm' + s, Vector((0, 1, 0)), side * 0.5)
        turn(arm, 'upperarm' + s, X, -(0.35 + 0.8 * k))
        turn(arm, 'lowerarm' + s, X, -(0.7 - 0.2 * k))
        turn(arm, 'hand' + s, X, 1.2 + 0.6 * k)
    return {b: arm.pose.bones[b].matrix_basis.copy() for b in POSE_BONES}


def bake(arm, steps=8):
    """one 'ride' clip, frame i is the crouch at k = i/steps. three
    scrubs it by time. blending a stand and a tuck clip instead
    slerps the thighs round a wobbly axis and the skis go sideways"""
    act = bpy.data.actions.new('ride')
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    prev = {}
    for i in range(steps + 1):
        for b, m in pose(arm, i / steps).items():
            pb = arm.pose.bones[b]
            pb.matrix_basis = m
            q = m.to_quaternion()
            if b in prev and q.dot(prev[b]) < 0:
                q.negate()
            pb.rotation_quaternion = prev[b] = q
            pb.keyframe_insert('location', frame=i)
            pb.keyframe_insert('rotation_quaternion', frame=i)
    track = arm.animation_data.nla_tracks.new()
    track.name = 'ride'
    track.strips.new('ride', 0, act)
    arm.animation_data.action = None
