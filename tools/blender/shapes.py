"""Yhteiset muotoilun apufunktiot ajoneuvoille, joissa on kuljettaja (sled.py, bike.py). Autoilla on omansa (car.py)."""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector


def argument(name, default=None):
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return args[args.index(name) + 1] if name in args else default


def material(name, color, rough=0.5, metal=0.0, emit=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for key, value in (('Base Color', (*color, 1)), ('Roughness', rough), ('Metallic', metal), ('Alpha', alpha)):
        bsdf.inputs[key].default_value = value
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        mat.surface_render_method = 'BLENDED'
    return mat


def mesh_object(name, verts, faces, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.materials.append(mat)
    mesh.validate()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def outward(obj):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def loft(name, rings, mat, caps=True, closed=True):
    """Yhdistää samankokoiset pisterenkaat pinnaksi."""
    n = len(rings[0])
    faces = []
    for r in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    if caps:
        faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return outward(mesh_object(name, [p for ring in rings for p in ring], faces, mat))


def apply_modifiers(obj):
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    obj.modifiers.clear()
    obj.data = mesh
    return obj


def modify(obj, kind, **values):
    mod = obj.modifiers.new(kind.lower(), kind)
    for key, value in values.items():
        setattr(mod, key, value)
    return apply_modifiers(obj)


def bevel(obj, width, segments=2, angle=30):
    return modify(obj, 'BEVEL', width=width, segments=segments, limit_method='ANGLE', angle_limit=math.radians(angle))


def prism(name, outline, axis, a, b, mat):
    """Pursottaa monikulmion akselin suuntaan. axis x: (y, z), axis y: (x, z), axis z: (x, y)."""
    place = {'x': lambda p, d: (d, *p), 'y': lambda p, d: (p[0], d, p[1]), 'z': lambda p, d: (*p, d)}[axis]
    return loft(name, [[place(p, d) for p in outline] for d in (a, b)], mat)


def box(name, center, size, mat, round_=0.0):
    (x, y, z), (w, d, h) = center, [s / 2 for s in size]
    obj = prism(name, [(x - w, y - d), (x + w, y - d), (x + w, y + d), (x - w, y + d)], 'z', z - h, z + h, mat)
    return bevel(obj, round_) if round_ else obj


def bend(points, steps=8):
    """Sileä käyrä pisteiden läpi (Catmull-Rom)."""
    points = [Vector(p) for p in points]
    ends = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    path = []
    for i in range(1, len(ends) - 2):
        a, b, c, d = ends[i - 1:i + 3]
        for k in range(steps):
            t = k / steps
            path.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [*path, points[-1]]


def tube(name, path, radius, mat, sides=10, caps=True):
    """Putki pisteiden läpi. radius on luku tai funktio matkasta 0…1."""
    path = [Vector(p) for p in path]
    rings, side = [], None
    for i, point in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
        side = (side - along * side.dot(along)).normalized()
        up = along.cross(side)
        r = radius(i / (len(path) - 1)) if callable(radius) else radius
        rings.append([point + (side * math.cos(2 * math.pi * k / sides) + up * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)])
    return loft(name, rings, mat, caps=caps)


def ball(name, center, radii, mat, segments=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1)
    obj = bpy.context.object
    obj.name = name
    obj.data.transform(Matrix.Translation(center) @ Matrix.Diagonal((*radii, 1)))
    obj.data.materials.append(mat)
    return obj


def lettering(text, height, place, facing, slant, mat):
    """Ohut teksti pinnan päällä. facing on sivu: 1 oikea ja -1 vasen."""
    curve = bpy.data.curves.new('text', 'FONT')
    curve.body, curve.size, curve.extrude, curve.shear = text, height, 0.001, slant
    curve.align_x = 'CENTER'
    curve.offset = height * 0.02
    curve.resolution_u = 2
    obj = bpy.data.objects.new('text', curve)
    bpy.context.collection.objects.link(obj)
    turn = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))) if facing > 0 else Matrix(((0, 0, -1), (-1, 0, 0), (0, 1, 0)))
    obj.matrix_world = Matrix.Translation(place) @ turn.to_4x4()
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mesh.transform(obj.matrix_world)
    mesh.materials.clear()
    mesh.materials.append(mat)
    result = bpy.data.objects.new('letters', mesh)
    bpy.context.collection.objects.link(result)
    bpy.data.objects.remove(obj)
    return result


def smooth(obj, angle=35):
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return modify(obj, 'WEIGHTED_NORMAL', keep_sharp=True)


def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    objects[0].name = name
    return objects[0]


def pivot(obj, place):
    """Siirtää kappaleen kiertopisteen muuttamatta sen paikkaa."""
    obj.data.transform(Matrix.Translation(-Vector(place)))
    obj.location = place
    return obj


def triangles(objects):
    return sum(len(p.vertices) - 2 for obj in objects for p in obj.data.polygons)


def use_cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.device = 'CPU'


def bake_shadows(objects):
    """Laskee kontaktivarjot (AO) valmiiksi verteksiväreihin."""
    use_cycles(32)
    scene = bpy.context.scene
    scene.world = scene.world or bpy.data.worlds.new('World')
    scene.world.light_settings.distance = 0.3
    scene.render.bake.target = 'VERTEX_COLORS'
    for obj in objects:
        obj.data.color_attributes.active_color = obj.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type='AO')


def export(path):
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(path), export_format='GLB', export_yup=True, export_apply=False, export_texcoords=False,
        export_vertex_color='ACTIVE', export_animations=False, export_morph=True, export_morph_normal=False, export_skins=True,
    )


VIEWS = {'front': (-3.0, 3.9, 1.5), 'rear': (2.2, -4.0, 1.9), 'side': (5.4, 0.0, 1.1), 'left': (-5.4, 0.0, 1.1), 'top': (-2.0, 3.0, 3.6), 'back': (0.0, -4.6, 1.9), 'face': (-1.0, 1.9, 1.7)}


def preview(folder, target=(0, 0, 0.75)):
    """Studiokuvat mallin tarkistamiseen."""
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 16
    world = bpy.data.worlds.new('Studio')
    scene.world = world
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.42, 0.5, 0.62, 1)
    box('floor', (0, 0, -0.03), (60, 60, 0.02), material('floor', (0.7, 0.74, 0.8), 0.8))
    for location, size, energy in (((0, 0, 5), 5, 160), ((-5, 4, 3), 2, 260), ((5, -4, 3), 3, 160)):
        light = bpy.data.lights.new('area', 'AREA')
        light.size, light.energy = size, energy
        obj = bpy.data.objects.new('area', light)
        obj.location = location
        obj.rotation_euler = (Vector((0, 0, 0.5)) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(obj)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.lens = 50
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    for name in argument('--views', 'front,rear').split(','):
        location = Vector(VIEWS[name])
        aim = Vector((0, -0.05, 1.45)) if name == 'face' else Vector(target)
        camera.location = location
        camera.rotation_euler = (aim - location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(folder), name + '.png')
        bpy.ops.render.render(write_still=True)
