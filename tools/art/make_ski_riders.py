"""the two skiers for ski.html. MakeHuman bodies (MPFB, CC0 output)
with the ski kit modelled on top, a game_engine rig and two poses the
game blends by speed. writes webapp/scene/3d/ski/{her,him}.glb"""
import math
import os
import sys

import bpy
import addon_utils  # noqa: I100, bpy has to load first
import bmesh
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, export, fetch, tris  # noqa: E402

MPFB = ('https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip',
        'c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad')

RIDERS = {
    'her': {'macros': {'gender': 0.0, 'age': 0.45, 'muscle': 0.5, 'weight': 0.42, 'height': 0.3, 'proportions': 0.85, 'cupsize': 0.5, 'firmness': 0.5},
            'head': 'beanie'},
    'him': {'macros': {'gender': 1.0, 'age': 0.5, 'muscle': 0.55, 'weight': 0.5, 'height': 0.55, 'proportions': 0.85},
            'head': 'helmet'},
}
# how far each garment stands off the skin, m
PUFF = {'skin': 0.0, 'jacket': 0.03, 'trim': 0.032, 'pants': 0.014, 'boots': 0.035, 'gloves': 0.014, 'hair': 0.012}
BODY_TRIS = 9000


def mpfb():
    if not addon_utils.check('bl_ext.user_default.mpfb')[0]:
        try:
            addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
        except Exception:
            bpy.ops.extensions.package_install_files(filepath=fetch(*MPFB), repo='user_default', enable_on_install=True)
    from bl_ext.user_default.mpfb.entities.rig import Rig
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.locationservice import LocationService
    from bl_ext.user_default.mpfb.services.rigservice import RigService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    return Rig, HumanService, LocationService, RigService, TargetService


def human(macros):
    Rig, HumanService, LocationService, RigService, TargetService = mpfb()
    body = HumanService.create_human(scale=0.1, detailed_helpers=False, extra_vertex_groups=True, feet_on_ground=False)
    m = TargetService.get_default_macro_info_dict()
    m.update(macros)
    TargetService.reapply_macro_details(body, m)
    # the rig fits to the mesh's base coordinates, so the shape has to
    # be baked in first or the bones sit on the default body
    bpy.context.view_layer.objects.active = body
    if body.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    rigs = os.path.join(LocationService.get_mpfb_data('rigs'), 'standard')
    arm = Rig.from_json_file_and_basemesh(os.path.join(rigs, 'rig.game_engine.json'), body).create_armature_and_fit_to_basemesh()
    RigService.load_weights(arm, body, os.path.join(rigs, 'weights.game_engine.json'))
    body.parent = arm
    for mod in list(body.modifiers):
        body.modifiers.remove(mod)
    keep = body.vertex_groups['body'].index
    bm = bmesh.new()
    bm.from_mesh(body.data)
    dl = bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if keep not in v[dl]], context='VERTS')
    bm.to_mesh(body.data)
    bm.free()
    for g in list(body.vertex_groups):
        if g.name not in arm.data.bones:
            body.vertex_groups.remove(g)
    lift = -min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z += lift
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for eb in arm.data.edit_bones:
        eb.head.z += lift
        eb.tail.z += lift
    bpy.ops.object.mode_set(mode='OBJECT')
    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    return arm, body


ARM = ('lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')
LEG = ('thigh', 'calf', 'foot', 'ball')
BOOT_TOP = 0.27


def cuts(arm):
    """(bone prefixes, plane point, plane normal) the seams get cut on,
    so hems are straight lines and not the weight map's zigzag"""
    b = arm.data.bones
    hem = Vector((0, 0, b['spine_01'].head_local.z + 0.02))
    out = [(('pelvis', 'spine', 'thigh', 'upperarm', 'lowerarm', 'hand'), hem, Vector((0, 0, 1))),
           (LEG, Vector((0, 0, BOOT_TOP)), Vector((0, 0, 1))),
           (('neck', 'head', 'spine_03', 'clavicle'), b['neck_01'].head_local + Vector((0, 0, 0.03)), Vector((0, 0, 1)))]
    for side in ('_l', '_r'):
        wrist = b['hand' + side].head_local
        along = (wrist - b['lowerarm' + side].head_local).normalized()
        out.append((ARM, wrist, along))
        out.append((ARM, wrist - along * 0.05, along))
    return out, hem, b


def region(name, c, hem, b):
    if name.startswith(('head', 'neck')) and c.z > b['neck_01'].head_local.z + 0.03:
        return 'skin'
    if name.startswith(ARM):
        side = name[-2:]
        wrist = b['hand' + side].head_local
        along = (wrist - b['lowerarm' + side].head_local).normalized()
        d = (c - wrist).dot(along)
        return 'gloves' if d > 0 else 'trim' if d > -0.05 else 'jacket'
    if name.startswith(LEG) or name == 'pelvis':
        if c.z < BOOT_TOP and name.startswith(LEG):
            return 'boots'
        return 'jacket' if c.z > hem.z else 'pants'
    return 'jacket'


def bone_of(body):
    """dominant deform bone per vertex"""
    names = {g.index: g.name for g in body.vertex_groups}
    out = []
    for v in body.data.vertices:
        best = max(v.groups, key=lambda g: g.weight, default=None)
        out.append(names[best.group] if best else 'pelvis')
    return out


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    return m


def dress(arm, body):
    """garments are the skin pushed out along its normals, one material
    per region, then the puffy bits relaxed so seams read as hems"""
    me = body.data
    names = {g.index: g.name for g in body.vertex_groups}
    planes, hem, bones = cuts(arm)
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.active

    def bone(v):
        w = v[dl]
        return names[max(w.keys(), key=lambda g: w[g])] if w else 'pelvis'

    for prefixes, co, no in planes:
        faces = [f for f in bm.faces if any(bone(v).startswith(prefixes) for v in f.verts)]
        geom = list({e for f in faces for e in f.edges}) + faces + list({v for f in faces for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)
    mats = ['skin', 'jacket', 'trim', 'pants', 'boots', 'gloves']
    me.materials.clear()
    for n in mats:
        me.materials.append(material(n))
    vreg = {}
    for f in bm.faces:
        votes = [bone(v) for v in f.verts]
        r = region(max(set(votes), key=votes.count), f.calc_center_median(), hem, bones)
        f.material_index = mats.index(r)
        for v in f.verts:
            if PUFF[r] >= PUFF[vreg.get(v, 'skin')]:
                vreg[v] = r
    boot = mats.index('boots')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == boot], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * PUFF[vreg.get(v, 'skin')]
    inner = [v for v in bm.verts if len({f.material_index for f in v.link_faces}) == 1
             and vreg.get(v) in ('jacket', 'trim', 'boots', 'gloves')]
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in bm.verts:
        v.co.z = max(v.co.z, 0.0)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    bpy.context.view_layer.objects.active = body
    m = body.modifiers.new('dec', 'DECIMATE')
    m.ratio = BODY_TRIS / tris(body)
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')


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


def head_frame(arm):
    b = arm.data.bones
    h = b['head']
    top = max(v.co.z for v in bpy.data.objects['Human'].data.vertices)
    return h.head_local.copy(), top


def surface(body_bvh, origin, direction, far=0.5):
    hit = body_bvh.ray_cast(origin + direction * far, -direction, far)
    return hit[0]


def hair_sheet(arm, body, name='hair', arc=(-112, 112), cols=34, drop=0.34, lock=False):
    """long straight hair: columns round the back of the skull down to
    the nape, then straight down, never closer to the back than the
    row above, so it falls like a curtain instead of hugging the neck.
    arc is degrees round the head, 0 the back, + her left (+x)"""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    neck, top = head_frame(arm)
    axis = Vector((neck.x, neck.y + 0.01, 0))
    nape = neck.z - 0.02
    shoulder = arm.data.bones['upperarm_l'].head_local.z
    bm = bmesh.new()
    rows = 34
    grid = []
    for c in range(cols + 1):
        u = c / cols * 2 - 1
        th = math.radians(arc[0] + (arc[1] - arc[0]) * c / cols)
        d = Vector((math.sin(th), math.cos(th), 0))
        end = shoulder - drop * (1 - 0.45 * u * u) + 0.008 * math.sin(c * 2.3)
        col = []
        hang = None
        for r in range(rows + 1):
            z = top - 0.01 - (top - 0.01 - end) * r / rows
            if z >= nape:
                hit = surface(bvh, Vector((axis.x, axis.y, z)), d)
                rad = ((hit - Vector((axis.x, axis.y, z))).length if hit else 0.09) + (0.02 if lock else 0.014) + 0.003 * math.sin(c * 1.9)
                p = Vector((axis.x, axis.y, z)) + d * rad
                hang = p.copy()
            else:
                t = (nape - z) / (nape - end)
                x = axis.x + (hang.x - axis.x) * (1 + 0.25 * t)
                back = None if lock else bvh.ray_cast(Vector((x, axis.y + 1, z)), Vector((0, -1, 0)), 2)[0]
                y = max(hang.y, back.y + 0.03 if back else hang.y)
                hang.y = y
                p = Vector((x, y, z))
            col.append(bm.verts.new(p))
        grid.append(col)
    faces = []
    for c in range(cols):
        u = (c + 0.5) / cols * 2 - 1
        for r in range(rows):
            f = bm.faces.new((grid[c][r], grid[c][r + 1], grid[c + 1][r + 1], grid[c + 1][r]))
            faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    ob = mesh_object(name, bm, [name])
    sol = ob.modifiers.new('sol', 'SOLIDIFY')
    sol.thickness = 0.012
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='sol')
    names = {g.index: g.name for g in body.vertex_groups}
    kd = KDTree(len(body.data.vertices))
    for v in body.data.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    ws = []
    for v in ob.data.vertices:
        if v.co.z > nape:
            ws.append({'head': 1.0})
            continue
        near = body.data.vertices[kd.find(v.co)[1]]
        ws.append({names[g.group]: g.weight for g in near.groups if g.weight > 0.01})
    weighted(ob, arm, ws)
    return ob


def shell(arm, body, below, puff, name, mats=None):
    """the skull above z=`below` pushed out `puff`: caps, beanies, helmets"""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bones = bone_of(body)
    head = {i for i, b in enumerate(bones) if b in ('head',)}
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(v.index in head and v.co.z > below for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * puff
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for f in bm.faces:
        f.material_index = 0
    ob = mesh_object(name, bm, mats or [name])
    sol = ob.modifiers.new('sol', 'SOLIDIFY')
    sol.thickness = 0.01
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='sol')
    weighted(ob, arm, [{'head': 1.0}] * len(ob.data.vertices))
    return ob


def ring(arm, z, r_scale, puff, name, mat, height=0.03, front=None):
    """a band round the head at z, sized off the skull there"""
    body = bpy.data.objects['Human']
    neck, top = head_frame(arm)
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    bm = bmesh.new()
    n = 40
    lo, hi = [], []
    for i in range(n):
        th = i / n * math.tau
        d = Vector((math.sin(th), math.cos(th), 0))
        hit = surface(bvh, Vector((neck.x, neck.y, z)), d)
        rad = ((hit - Vector((neck.x, neck.y, z))).length if hit else 0.09) * r_scale + puff
        lo.append(bm.verts.new(Vector((neck.x, neck.y, z - height / 2)) + d * rad))
        hi.append(bm.verts.new(Vector((neck.x, neck.y, z + height / 2)) + d * rad))
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
        f.material_index = 1 if front and abs((i + 0.5) / n * math.tau - math.pi) < 1.05 else 0
    ob = mesh_object(name, bm, [mat] + ([front] if front else []))
    sol = ob.modifiers.new('sol', 'SOLIDIFY')
    sol.thickness = 0.012
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='sol')
    weighted(ob, arm, [{'head': 1.0}] * len(ob.data.vertices))
    return ob


def ball(arm, at, r, name, mat, bone='head'):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=r, matrix=Matrix.Translation(at))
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


def boots(arm, body):
    """hard shells: a rounded sole the size of the foot, closing up into
    the ankle, then a cuff leaning forward over the shin. the body's own
    feet get deleted in dress() so nothing pokes through"""
    out = []
    n = 28
    for side in ('_l', '_r'):
        foot = arm.data.bones['foot' + side].head_local
        pts = [body.matrix_world @ v.co for v in body.data.vertices
               if any(body.vertex_groups[g.group].name in ('foot' + side, 'ball' + side) for g in v.groups if g.weight > 0.5)]
        x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
        y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
        sole = (Vector(((x0 + x1) / 2, (y0 + y1) / 2 + 0.01, 0)), (x1 - x0) / 2 + 0.022, (y1 - y0) / 2 + 0.03)
        ankle = (Vector((foot.x, foot.y + 0.005, 0)), 0.068, 0.075)
        cuff = (Vector((foot.x, foot.y - 0.035, 0)), 0.07, 0.078)

        def section(shape, z, e=2.6):
            c, hx, hy = shape
            out = []
            for k in range(n):
                a = math.tau * k / n
                ca, sa = math.cos(a), math.sin(a)
                out.append((c.x + hx * math.copysign(abs(ca) ** (2 / e), ca),
                            c.y + hy * math.copysign(abs(sa) ** (2 / e), sa), z))
            return out

        def mix(s0, s1, t):
            return (s0[0].lerp(s1[0], t), s0[1] + (s1[1] - s0[1]) * t, s0[2] + (s1[2] - s0[2]) * t)

        top = BOOT_TOP + 0.04
        plan = [(sole, 0.0, 3), (sole, 0.022, 3), (mix(sole, ankle, 0.0), 0.03, 0), (mix(sole, ankle, 0.15), 0.075, 0),
                (mix(sole, ankle, 0.55), 0.115, 0), (ankle, 0.15, 0), (mix(ankle, cuff, 0.5), 0.2, 0),
                (cuff, top - 0.035, 0), (cuff, top - 0.034, 3), (mix(cuff, cuff, 1), top, 3)]
        bm = bmesh.new()
        rings = [[bm.verts.new(p) for p in section(sh, z)] for sh, z, _ in plan]
        for (r0, r1), (_, _, m) in zip(zip(rings, rings[1:]), plan[1:]):
            for k in range(n):
                bm.faces.new((r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k])).material_index = m
        bm.faces.new(list(reversed(rings[0]))).material_index = 3
        inner = [bm.verts.new((v.co.x + (foot.x - v.co.x) * 0.25, v.co.y + (foot.y - 0.035 - v.co.y) * 0.25, top)) for v in rings[-1]]
        for k in range(n):
            bm.faces.new((rings[-1][k], rings[-1][(k + 1) % n], inner[(k + 1) % n], inner[k])).material_index = 3
        for z in (0.1, 0.17, 0.235):
            sh = cuff if z > 0.2 else mix(sole, ankle, 0.7) if z < 0.13 else ankle
            c, hx, hy = sh
            box(bm, (c.x - 0.022, c.y - hy - 0.012, z - 0.008), (c.x + 0.022, c.y - hy + 0.012, z + 0.008), 2)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        ob = mesh_object('boot' + side, bm, ['boots', 'jacket', 'buckles', 'ink'])
        ws = []
        for v in ob.data.vertices:
            t = min(1.0, max(0.0, (v.co.z - 0.11) / 0.08))
            ws.append({'foot' + side: 1 - t, 'calf' + side: t} if 0 < t < 1 else {('calf' if t else 'foot') + side: 1.0})
        weighted(ob, arm, ws)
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


def headwear(arm, body, who):
    neck, top = head_frame(arm)
    hb = arm.data.bones['head']
    out = []
    if who == 'her':
        out.append(shell(arm, body, top - 0.105, 0.012, 'cap', ['hair']))
        out.append(hair_sheet(arm, body))
        out.append(hair_sheet(arm, body, 'streak', arc=(-146, -120), cols=8, drop=0.22, lock=True))
        out.append(shell(arm, body, top - 0.085, 0.03, 'beanie'))
        out.append(ring(arm, top - 0.08, 1.0, 0.035, 'beanie_band', 'beanie', 0.035))
        out.append(ball(arm, Vector((hb.head_local.x, hb.head_local.y + 0.01, top + 0.045)), 0.045, 'pom', 'pom'))
    else:
        out.append(shell(arm, body, top - 0.11, 0.008, 'cap', ['hair']))
        out.append(shell(arm, body, top - 0.115, 0.04, 'helmet'))
        out.append(ring(arm, top - 0.1, 1.0, 0.05, 'goggles', 'ink', 0.05, front='lens'))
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


def build(who):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cfg = RIDERS[who]
    arm, body = human(cfg['macros'])
    arm.name = 'rig'
    body.name = 'Human'
    shoes = boots(arm, body)
    dress(arm, body)
    extra = headwear(arm, body, who) + shoes + skis(arm) + poles(arm)
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    bake(arm)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    parts = [body] + extra
    print(who, sum(tris(o) for o in parts), 'tris')
    return arm, parts


def main():
    who = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(RIDERS)
    for w in who:
        arm, parts = build(w)
        bpy.ops.object.select_all(action='DESELECT')
        export(os.path.join(OUT, 'ski', w + '.glb'), [arm] + parts, animations=True)


if __name__ == '__main__':
    main()
