"""the ranges round the ski run: one ring of ridged-noise terrain,
a near range and a taller one behind it, lower straight downhill so
the run opens onto a valley. the game never moves relative to them,
so they're rendered once (cycles) into a 360 panorama, two halves
webapp/scene/3d/ski/peaks_0.png + peaks_1.png, sky transparent"""
import math
import os
import sys

import bpy
import bmesh  # noqa: I100, bpy has to load first
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(__file__))
from blend3d import OUT, empty_scene  # noqa: E402

R0, R1 = 190.0, 365.0
SPOKES, RINGS = 2400, 140
EYE = 45.0  # scenery.js hangs the ring 45 m under the camera
LAT = (-24.0, 36.0)  # degrees under and over the eye the strip covers
HALF_W, H = 3072, 1024  # per 180 degrees. 4096 is the cap on old phones
SUN = Vector((-0.6, 0.62, 0.5)).normalized()  # scenery.js SUN in blender axes
SAMPLES = 64
DOWNHILL = math.pi / 2  # blender +y, three's -z, where the camera looks
SLOPE = 0.24  # run.js SLOPE, the ground drops this fast downhill
HAZE = '#dfe9f5'
ROCK, ROCK_DARK, SNOW = '#7d889c', '#4f5869', '#f4f8ff'


def linear(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return Vector([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c])


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bump(r, mid, half):
    return max(0.0, 1 - ((r - mid) / half) ** 2)


def ridges(p):
    w = noise.noise_vector(p / 160)
    v = noise.ridged_multi_fractal(p / 150 + w * 0.8, 1.0, 2.0, 6, 1.0, 2.0, noise_basis='PERLIN_ORIGINAL')
    return min(1.4, v / 1.6)


def height(x, y):
    r = math.hypot(x, y)
    th = math.atan2(y, x)
    p = Vector((x, y, 0))
    ahead = math.cos(th - DOWNHILL)
    front = max(0.0, ahead) ** 3
    near = bump(r, 262, 62) * (40 + 80 * ridges(p)) * (1 - 0.75 * front)
    far = bump(r, 340, 34) * (70 + 100 * ridges(p * 0.7 + Vector((400, 0, 0)))) * (1 - 0.45 * front)
    drop = max(0.0, ahead) * r * math.tan(SLOPE)
    return max(near, far) - 22 * (1 - smooth(R0, R0 + 30, r)) - drop


def build():
    bm = bmesh.new()
    grid = []
    for i in range(RINGS + 1):
        r = R0 + (R1 - R0) * (i / RINGS) ** 0.85
        row = []
        for j in range(SPOKES):
            th = j / SPOKES * math.tau
            x, y = r * math.cos(th), r * math.sin(th)
            row.append(bm.verts.new((x, y, height(x, y))))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for j in range(SPOKES):
            k = (j + 1) % SPOKES
            bm.faces.new((b[j], b[k], a[k], a[j]))
    bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.35, use_axis_z=True)
    me = bpy.data.meshes.new('peaks')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('peaks', me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def paint(ob):
    """snow where it's high and flat enough to stay, rock on the steep
    faces. alpha is the haze, mixed in after lighting by the shader so
    the backlit faces fade to sky instead of going black"""
    me = ob.data
    rock, dark, snow = linear(ROCK), linear(ROCK_DARK), linear(SNOW)
    shade = []
    for v in me.vertices:
        co, nz = v.co, v.normal.z
        r = math.hypot(co.x, co.y)
        foot = co.z + max(0.0, co.y) * math.tan(SLOPE)
        line = 38 + 18 * noise.noise(co / 45) + 0.25 * max(0.0, r - 300)
        cover = smooth(0.7, 0.88, nz + 0.12 * noise.noise(co / 9)) * smooth(line - 12, line + 12, foot)
        cover = max(cover, smooth(line + 90, line + 120, foot) * smooth(0.5, 0.68, nz))
        stone = rock.lerp(dark, smooth(0.6, 0.25, nz) * (0.6 + 0.4 * noise.noise(co / 12)))
        c = stone.lerp(snow, cover)
        mist = 0.12 + 0.3 * smooth(R0, R1, r) + 0.5 * (1 - smooth(-10, 60, foot))
        shade.append((*c, min(0.92, mist)))
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    attr = me.color_attributes.new('shade', 'FLOAT_COLOR', 'CORNER')
    for loop in me.loops:
        attr.data[loop.index].color = shade[loop.vertex_index]
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


def look(ob):
    m = bpy.data.materials.new('peaks')
    nt = m.node_tree
    nt.nodes.clear()
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'shade'
    lit = nt.nodes.new('ShaderNodeBsdfPrincipled')
    lit.inputs['Roughness'].default_value = 0.9
    air = nt.nodes.new('ShaderNodeEmission')
    air.inputs['Color'].default_value = (*linear(HAZE), 1)
    mix = nt.nodes.new('ShaderNodeMixShader')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(attr.outputs['Color'], lit.inputs['Base Color'])
    nt.links.new(attr.outputs['Alpha'], mix.inputs['Fac'])
    nt.links.new(lit.outputs[0], mix.inputs[1])
    nt.links.new(air.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    ob.data.materials.append(m)


def stage():
    sc = bpy.context.scene
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.data.angle = math.radians(3)
    sun.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (*linear('#9db8e0'), 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sc.world = world
    cam = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    cam.location = (0, 0, EYE)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    cam.data.type = 'PANO'
    cam.data.panorama_type = 'EQUIRECTANGULAR'
    cam.data.latitude_min, cam.data.latitude_max = (math.radians(a) for a in LAT)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = HALF_W, H
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    return cam


def main():
    empty_scene()
    ob = build()
    paint(ob)
    look(ob)
    cam = stage()
    for i, (lo, hi) in enumerate(((-180, 0), (0, 180))):
        cam.data.longitude_min, cam.data.longitude_max = math.radians(lo), math.radians(hi)
        path = os.path.join(OUT, 'ski', f'peaks_{i}.png')
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print(os.path.relpath(path), os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    main()
