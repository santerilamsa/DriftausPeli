"""Mallintaa pelin autot ja vie ne GLB-tiedostoiksi.

blender -b --factory-startup -P tools/blender/car.py -- --car viima --out public/models/car.glb
blender -b --factory-startup -P tools/blender/car.py -- --car viima --preview kansio [--views front,rear,side,top]

Autot ovat viima (Nissan Skyline GT-R R34), kulma (Toyota Corolla AE86), jyry (Ford Mustang),
varjo (Mazda RX-7) ja karhu (Volvo 740). Akseliväli ja renkaat ovat kaikissa samat, koska ajomalli on yhteinen.

Mitat metreinä. Blenderissä keula osoittaa +Y-suuntaan (pelissä -z).
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

AXLE = 1.35
WHEEL_R = 0.33
WHEEL_X = 0.775
ARCH_R = 0.372
BOTTOM = 0.2


# ---------------------------------------------------------------- autojen muodot ja tyylit

STYLES = {
    # Nykyaikaisempi japanilaistyylinen coupé
    'viima': dict(
        top=[(2.30, 0.64), (2.28, 0.685), (2.2, 0.73), (2.05, 0.76), (1.35, 0.835), (0.8, 0.88), (0, 0.90),
             (-1.35, 0.925), (-1.65, 0.94), (-2.1, 0.95), (-2.25, 0.94), (-2.29, 0.91)],
        width=[(2.30, 0.66), (2.275, 0.745), (2.2, 0.80), (2.05, 0.84), (1.7, 0.868), (1.35, 0.878), (0.8, 0.86),
               (0, 0.852), (-0.8, 0.865), (-1.35, 0.892), (-1.9, 0.880), (-2.15, 0.855), (-2.25, 0.82), (-2.29, 0.765)],
        profile=[(0, 0.935), (0.2, 0.968), (0.5, 0.996), (0.68, 1.0), (1, 0.968)],
        corner=0.055, bulge=(0.018, 0.42),
        cabin=dict(top=1.325, width=0.775, taper=0.145, front=0.92, front_rake=0.70, rear=-1.60, rear_rake=0.56),
        belt=0.935, rear_glass=0.955, pillar=-0.455, quarter=(0.27, 0.40), door_shift=0.0,
        paint=(0.30, 0.33, 0.38), metal=0.6, accent=(0.008, 0.075, 0.55), rim=(0.62, 0.36, 0.055),
        spokes=(6, 0.027), lights='round', tail='round', spoiler='wing', livery='slashes', exhausts=(0.40,),
        plate='DRIFT-1', flare=0.05, crease=0.015, stickers=False,
    ),
    # Kulmikas 80-luvun viistoperä
    'kulma': dict(
        top=[(2.30, 0.60), (2.28, 0.655), (2.2, 0.695), (2.05, 0.715), (1.35, 0.79), (0.8, 0.87), (0, 0.90),
             (-1.35, 0.915), (-1.9, 0.92), (-2.2, 0.915), (-2.27, 0.90), (-2.29, 0.87)],
        width=[(2.30, 0.72), (2.28, 0.79), (2.2, 0.825), (2.05, 0.845), (1.35, 0.876), (0.6, 0.858), (0, 0.854),
               (-0.7, 0.86), (-1.35, 0.88), (-2.1, 0.855), (-2.25, 0.83), (-2.29, 0.77)],
        profile=[(0, 0.95), (0.2, 0.975), (0.5, 0.998), (0.75, 1.0), (1, 0.962)],
        corner=0.045, bulge=(0.010, 0.5),
        cabin=dict(top=1.31, width=0.765, taper=0.125, front=0.90, front_rake=0.68, rear=-2.04, rear_rake=0.86),
        belt=0.935, rear_glass=0.97, pillar=-0.50, quarter=(0.14, 0.46), door_shift=-0.05,
        paint=(0.46, 0.018, 0.014), metal=0.15, accent=(0.012, 0.013, 0.015), rim=(0.72, 0.74, 0.76),
        spokes=(8, 0.017), lights='square', tail='blocks', spoiler='lip', livery='two-tone', exhausts=(0.42,),
        plate='DRIFT-2', flare=0.05, crease=0.009, number='86', tyre='ROUTA', badge='COROLLA',
    ),
    # Leveä ja pitkäkeulainen V8-coupé
    'jyry': dict(
        top=[(2.30, 0.69), (2.28, 0.735), (2.2, 0.77), (2.05, 0.79), (1.35, 0.85), (0.7, 0.895), (0, 0.915),
             (-0.8, 0.93), (-1.35, 0.955), (-1.9, 0.96), (-2.2, 0.955), (-2.27, 0.94), (-2.29, 0.91)],
        width=[(2.30, 0.76), (2.28, 0.815), (2.2, 0.845), (2.05, 0.862), (1.35, 0.888), (0.5, 0.858), (0, 0.85),
               (-0.6, 0.864), (-1.35, 0.905), (-2.0, 0.885), (-2.2, 0.862), (-2.27, 0.83), (-2.29, 0.78)],
        profile=[(0, 0.92), (0.25, 0.955), (0.55, 0.985), (0.8, 1.0), (1, 0.975)],
        corner=0.06, bulge=(0.022, 0.32),
        cabin=dict(top=1.265, width=0.78, taper=0.19, front=0.62, front_rake=0.72, rear=-1.98, rear_rake=0.98),
        belt=0.975, rear_glass=1.0, pillar=-0.62, quarter=(0.06, 0.52), door_shift=-0.20,
        paint=(0.72, 0.17, 0.012), metal=0.3, accent=(0.010, 0.010, 0.012), rim=(0.30, 0.31, 0.33),
        spokes=(5, 0.040), lights='grille', tail='bars', spoiler='duck', livery='stripes', exhausts=(-0.50, 0.50),
        plate='DRIFT-3', flare=0.04, crease=0.016, number='08', tyre='JYLHÄ', badge='MUSTANG',
    ),
    # Matala ja pyöreälinjainen japanilaiscoupé leveällä korisarjalla
    'varjo': dict(
        top=[(2.30, 0.50), (2.28, 0.545), (2.2, 0.595), (2.05, 0.645), (1.7, 0.735), (1.35, 0.795), (0.8, 0.845), (0, 0.87),
             (-0.8, 0.90), (-1.35, 0.93), (-1.75, 0.92), (-2.1, 0.885), (-2.24, 0.855), (-2.29, 0.81)],
        width=[(2.30, 0.50), (2.28, 0.60), (2.2, 0.70), (2.05, 0.79), (1.7, 0.862), (1.35, 0.885), (0.8, 0.862),
               (0, 0.845), (-0.8, 0.866), (-1.35, 0.90), (-1.9, 0.878), (-2.12, 0.835), (-2.24, 0.775), (-2.29, 0.70)],
        profile=[(0, 0.93), (0.2, 0.962), (0.5, 0.995), (0.7, 1.0), (1, 0.955)],
        corner=0.095, bulge=(0.012, 0.36),
        cabin=dict(top=1.205, width=0.755, taper=0.20, front=0.80, front_rake=0.80, rear=-1.86, rear_rake=1.06),
        belt=0.925, rear_glass=0.965, pillar=-0.52, quarter=(0.20, 0.72), door_shift=-0.06,
        paint=(0.0075, 0.008, 0.0095), metal=0.35, accent=(0.012, 0.012, 0.013), rim=(0.022, 0.023, 0.025),
        spokes=(5, 0.028), lights='slim', tail='ovals', spoiler='swan', livery='plain', exhausts=(0.36,),
        plate='DRIFT-4', flare=0.052, crease=0.012, stickers=False, tyre='KUURA',
    ),
    # Kulmikas pohjoismainen farmari
    'karhu': dict(
        top=[(2.30, 0.68), (2.285, 0.715), (2.2, 0.745), (2.05, 0.765), (1.35, 0.825), (0.8, 0.875), (0, 0.905),
             (-1.35, 0.92), (-2.2, 0.92), (-2.27, 0.91), (-2.29, 0.88)],
        width=[(2.30, 0.76), (2.285, 0.805), (2.2, 0.83), (2.05, 0.845), (1.35, 0.872), (0.6, 0.86), (0, 0.858),
               (-0.7, 0.862), (-1.35, 0.876), (-2.1, 0.862), (-2.25, 0.845), (-2.29, 0.80)],
        profile=[(0, 0.955), (0.2, 0.978), (0.5, 0.998), (0.75, 1.0), (1, 0.968)],
        corner=0.04, bulge=(0.008, 0.45),
        cabin=dict(top=1.375, width=0.785, taper=0.115, front=0.86, front_rake=0.62, rear=-2.25, rear_rake=0.26),
        belt=0.94, rear_glass=0.985, pillar=-0.22, more_pillars=(-1.08,), quarter=(0.17, 0.16), door_shift=0.36,
        paint=(0.085, 0.088, 0.098), metal=0.55, accent=(0.012, 0.013, 0.015), rim=(0.66, 0.68, 0.70),
        spokes=(12, 0.011), lights='sedan', tail='tall', spoiler='none', livery='plain', exhausts=(0.44,),
        plate='DRIFT-5', flare=0.028, crease=0.006, stickers=False,
    ),
}


def argument(name, default=None):
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return args[args.index(name) + 1] if name in args else default


STYLE = STYLES[argument('--car', 'viima')]


# ---------------------------------------------------------------- apufunktiot

def curve(points):
    """Monotoninen kuutiokäyrä pisteiden (x, arvo) läpi."""
    points = sorted(points)
    slopes = [(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(points, points[1:])]
    tangents = [slopes[0]]
    for a, b in zip(slopes, slopes[1:]):
        tangents.append(0 if a * b <= 0 else 2 * a * b / (a + b))
    tangents.append(slopes[-1])

    def value(x):
        i = 0
        while i < len(points) - 2 and x > points[i + 1][0]:
            i += 1
        (x0, v0), (x1, v1) = points[i], points[i + 1]
        h = x1 - x0
        t = min(max((x - x0) / h, 0), 1)
        return ((2 * t**3 - 3 * t**2 + 1) * v0 + (t**3 - 2 * t**2 + t) * h * tangents[i]
                + (3 * t**2 - 2 * t**3) * v1 + (t**3 - t**2) * h * tangents[i + 1])
    return value


def material(name, color, rough=0.5, metal=0.0, emit=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Alpha'].default_value = alpha
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    if alpha < 1 and hasattr(mat, 'surface_render_method'):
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


def fix_normals(obj):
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
    verts = [p for ring in rings for p in ring]
    faces = []
    for r in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    if caps:
        faces.append(tuple(range(n)))
        faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return fix_normals(mesh_object(name, verts, faces, mat))


def round_poly(points, radius, steps=5):
    """Pyöristää 2D-monikulmion kulmat."""
    result = []
    for i, p in enumerate(points):
        p = Vector(p)
        a = Vector(points[i - 1]) - p
        b = Vector(points[(i + 1) % len(points)]) - p
        r = min(radius, a.length * 0.45, b.length * 0.45)
        start, end = p + a.normalized() * r, p + b.normalized() * r
        for k in range(steps + 1):
            t = k / steps
            result.append(start * (1 - t) ** 2 + p * 2 * t * (1 - t) + end * t**2)
    return result


def prism(name, poly, axis, a, b, mat):
    """Pursottaa monikulmion akselin suuntaan. axis x: (y, z), axis y: (x, z), axis z: (x, y)."""
    place = {
        'x': lambda p, d: (d, p[0], p[1]),
        'y': lambda p, d: (p[0], d, p[1]),
        'z': lambda p, d: (p[0], p[1], d),
    }[axis]
    return loft(name, [[place(p, d) for p in poly] for d in (a, b)], mat)


def circle(cx, cy, r, n=48):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def lathe_x(name, profile, mat, segments=48):
    """Pyöräyttää profiilin (säde, x) x-akselin ympäri."""
    rings = [[(x, r * math.cos(2 * math.pi * i / segments), r * math.sin(2 * math.pi * i / segments))
              for i in range(segments)] for r, x in profile]
    return loft(name, rings, mat, caps=False)


def box(name, center, size, mat, bevel=0.0):
    x, y, z = center
    w, d, h = (s / 2 for s in size)
    obj = prism(name, [(x - w, y - d), (x + w, y - d), (x + w, y + d), (x - w, y + d)], 'z', z - h, z + h, mat)
    if bevel:
        add_bevel(obj, bevel)
    return obj


def apply_modifiers(obj):
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    obj.modifiers.clear()
    obj.data = mesh
    return obj


def add_bevel(obj, width, segments=3, angle=35):
    mod = obj.modifiers.new('bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(angle)
    return apply_modifiers(obj)


def boolean(obj, cutter, operation='DIFFERENCE', keep=False):
    bpy.context.view_layer.update()
    before = obj.data
    for solver in ('MANIFOLD', 'EXACT'):  # nopea ensin, tarkka jos nopea ei kelpuuta muotoa
        mod = obj.modifiers.new('bool', 'BOOLEAN')
        mod.object = cutter
        mod.operation = operation
        mod.solver = solver
        mod.material_mode = 'TRANSFER'
        apply_modifiers(obj)
        changed = len(obj.data.polygons) != len(before.polygons) or len(obj.data.vertices) != len(before.vertices)
        if len(obj.data.polygons) and changed:
            break
        if solver == 'MANIFOLD':
            print('EXACT tarvitaan:', obj.name, cutter.name)
            obj.data = before
    if not keep:
        bpy.data.objects.remove(cutter)
    return obj


def duplicate(obj, name):
    copy = obj.copy()
    copy.data = obj.data.copy()
    copy.name = name
    bpy.context.collection.objects.link(copy)
    return copy


def smooth(obj, angle=32):
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    for poly in obj.data.polygons:
        poly.use_smooth = True
    mod = obj.modifiers.new('normals', 'WEIGHTED_NORMAL')
    mod.keep_sharp = True
    return apply_modifiers(obj)


def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    return objects[0]


# ---------------------------------------------------------------- korin pinta

top_z = curve(STYLE['top'])
half_w = curve(STYLE['width'])
side_profile = curve(STYLE['profile'])
CORNER = STYLE['corner']
SIDE_ROWS = 24
CREASE = 18 / SIDE_ROWS  # kylkilinjan korkeus osuu pisteriviin, joten taite pysyy terävänä
BULGE, BULGE_WIDTH = STYLE['bulge']


def ramp(value, low, high):
    t = min(max((value - low) / (high - low), 0), 1)
    return t * t * (3 - 2 * t)


def arch_distance(y, z):
    """Etäisyys lähimmän pyöräaukon reunasta."""
    return min(math.hypot(y - AXLE, z - WHEEL_R), math.hypot(y + AXLE, z - WHEEL_R)) - ARCH_R


def side_x(y, z):
    """Korin puolileveys kohdassa y korkeudella z."""
    shoulder = top_z(y) - CORNER
    x = half_w(y) * side_profile((z - BOTTOM) / (shoulder - BOTTOM))
    distance = arch_distance(y, z)
    # Levennetty lokasuoja: tasainen kaista pyöräaukon ympärillä ja selvä taite koriin
    x += STYLE['flare'] * (1 - ramp(distance, 0.055, 0.15))
    # Kylkilinja: terävä taite, jonka alla ovi kaartuu sisäänpäin
    below = CREASE - (z - BOTTOM) / (shoulder - BOTTOM)
    if below > 0:
        hollow = math.sin(math.pi * min(below / CREASE, 1) ** 0.62)
        x -= STYLE['crease'] * hollow * ramp(distance, 0.06, 0.24) * (1 - ramp(abs(y), 1.75, 2.1))
    return x


def deck_z(x, y):
    """Konepellin ja takaluukun korkeus. Konepellissä on matala korostettu keskiosa."""
    edge = side_x(y, top_z(y) - CORNER) - CORNER
    f = min(abs(x) / edge, 1)
    bulge = 0.0
    if 0.7 < y < 2.15:
        fade = min((2.15 - y) / 0.5, 1)
        bulge = BULGE * fade * (1 - min(max((abs(x) - BULGE_WIDTH) / 0.06, 0), 1))
    return top_z(y) + 0.028 * (1 - f * f) + bulge


def body_ring(y):
    shoulder = top_z(y) - CORNER
    half = []
    for i in range(SIDE_ROWS + 1):
        z = BOTTOM + (shoulder - BOTTOM) * i / SIDE_ROWS
        half.append((side_x(y, z), z))
    edge = half[-1][0]
    for i in range(1, 7):
        a = i / 6 * math.pi / 2
        half.append((edge - CORNER * (1 - math.cos(a)), shoulder + CORNER * math.sin(a)))
    for i in range(1, 13):
        x = (edge - CORNER) * (1 - i / 12)
        half.append((x, deck_z(x, y)))
    full = half + [(-x, z) for x, z in reversed(half[:-1])]
    return [(x, y, z) for x, z in full]


def groove(name, points, normal_of, mat, width=0.008, depth=0.014):
    """Pintaa seuraava saumaleikkuri. points: pinnan pisteet, normal_of(p): pinnan normaali."""
    points = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(points):
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        normal = Vector(normal_of(p)).normalized()
        across = tangent.cross(normal).normalized() * width / 2
        rings.append([p + across - normal * depth, p + across + normal * 0.02,
                      p - across + normal * 0.02, p - across - normal * depth])
    return loft(name, rings, mat)


def dense(points, step=0.03):
    result = [points[0]]
    for a, b in zip(points, points[1:]):
        n = max(1, round(math.dist(a, b) / step))
        result += [tuple(a[k] + (b[k] - a[k]) * i / n for k in range(2)) for i in range(1, n + 1)]
    return result


def side_groove(side, path, mat, **kwargs):
    path = [tuple(p) for p in path]
    return groove('g', [(side * side_x(y, z), y, z) for y, z in dense(path)], lambda p: (side, 0, 0.05), mat, **kwargs)


def deck_groove(path, mat, **kwargs):
    return groove('g', [(x, y, deck_z(x, y)) for x, y in dense(path)], lambda p: (0, 0, 1), mat, **kwargs)


def patch(name, columns, rows, point, mat):
    verts = [point(u / columns, v / rows) for v in range(rows + 1) for u in range(columns + 1)]
    n = columns + 1
    faces = [(v * n + u, v * n + u + 1, (v + 1) * n + u + 1, (v + 1) * n + u)
             for v in range(rows) for u in range(columns)]
    return mesh_object(name, verts, faces, mat)


def lettering(body, size, place, normal, mat, spacing=1.0):
    """Teksti, joka seuraa pintaa. place(u, v) antaa paikan, kun u kulkee tekstin suuntaan ja v ylös."""
    import bmesh
    text = bpy.data.curves.new('text', 'FONT')
    text.body = body
    text.size = size
    text.space_character = spacing
    text.offset = min(size * 0.03, 0.0028)  # lihavointi
    text.align_x = text.align_y = 'CENTER'
    text.resolution_u = 2
    source = bpy.data.objects.new('text', text)
    bpy.context.collection.objects.link(source)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(source)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(3):  # isot kirjaimet tihennetään, jotta ne taipuvat korin mukaan
        long = [e for e in bm.edges if e.calc_length() > 0.07]
        if long:
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
            bmesh.ops.triangulate(bm, faces=bm.faces)
    for vert in bm.verts:
        vert.co = Vector(place(vert.co.x, vert.co.y))
    bm.normal_update()
    flipped = [face for face in bm.faces if face.normal.dot(Vector(normal)) < 0]
    bmesh.ops.reverse_faces(bm, faces=flipped)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.clear()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new('text', mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def on_side(side, y, z, lift=0.004, slant=0.0):
    """Paikka kyljessä: teksti luetaan aina auton ulkopuolelta."""
    def place(u, v):
        py, pz = y + side * (u + slant * v), z + v
        return (side * (side_x(py, pz) + lift), py, pz)
    return place


def on_back(x, z, y=-2.293):
    return lambda u, v: (x + u, y, z + v)


def roundel(side, y, z, radius, mat, lift=0.003):
    place = on_side(side, y, z, lift)
    disc = patch('roundel', 32, 5, lambda u, v: place(radius * v * math.cos(2 * math.pi * u), radius * v * math.sin(2 * math.pi * u)), mat)
    return face_to(disc, (side, 0, 0))


def face_to(obj, direction):
    """Kääntää ohuen pinnan näkymään annettuun suuntaan."""
    total = sum((p.normal * p.area for p in obj.data.polygons), Vector())
    if total.dot(Vector(direction)) < 0:
        obj.data.flip_normals()
    return obj


# ---------------------------------------------------------------- ohjaamo

CABIN = STYLE['cabin']
CABIN_BASE, CABIN_TOP = 0.85, CABIN['top']
COWL = CABIN['front'] - 0.95  # tuulilasin siirtymä perusautoon nähden
DOOR = STYLE['door_shift']


def cabin_edges(z):
    """Ohjaamon puolileveys, etureuna ja takareuna korkeudella z."""
    t = (z - CABIN_BASE) / (CABIN_TOP - CABIN_BASE)
    arc = math.sin(math.pi * min(max(t, 0), 1))
    return (CABIN['width'] - CABIN['taper'] * t + 0.02 * arc, CABIN['front'] - CABIN['front_rake'] * t + 0.025 * arc,
            CABIN['rear'] + CABIN['rear_rake'] * t - 0.03 * arc)


def cabin_ring(w, front, rear, z, radius, bow=0.07):
    points = []

    def add(x, y):
        middle = (front + rear) / 2
        reach = (y - middle) / (front - middle if y > middle else middle - rear)
        points.append((x, y - math.copysign(bow * (x / max(w, 1e-4)) ** 2 * abs(reach) ** 3, reach), z))

    def corner(cx, cy, start):
        for i in range(7):
            a = start + i / 6 * math.pi / 2
            add(cx + radius * math.cos(a), cy + radius * math.sin(a))

    def edge(a, b, n):
        for i in range(1, n):
            add(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)

    r = radius
    corner(w - r, front - r, 0)
    edge((w - r, front), (r - w, front), 14)
    corner(r - w, front - r, math.pi / 2)
    edge((-w, front - r), (-w, rear + r), 24)
    corner(r - w, rear + r, math.pi)
    edge((r - w, rear), (w - r, rear), 14)
    corner(w - r, rear + r, math.pi * 1.5)
    edge((w, rear + r), (w, front - r), 24)
    return points


def cabin(name, inset, mat):
    rings = []
    for i in range(15):
        z = CABIN_BASE + (CABIN_TOP - CABIN_BASE) * i / 14
        w, front, rear = cabin_edges(z)
        rings.append(cabin_ring(w - inset, front - inset, rear + inset, z, 0.12 - inset))
    # Katon reuna jatkaa lasien kaltevuutta ja taittuu pehmeästi vaakasuoraan.
    w, front, rear = cabin_edges(CABIN_TOP)

    def bend(t, tangent, end):
        return 2 * t * (1 - t) * tangent + t * t * end

    for i in range(1, 9):
        t = i / 8
        z = CABIN_TOP + bend(t, 0.03, 0.042) - inset * t
        rings.append(cabin_ring(w - inset - bend(t, 0.012, 0.09), front - inset - bend(t, 0.055, 0.17),
                                rear + inset + bend(t, 0.048, 0.17), z, 0.12 - inset))
    w, front, rear = w - inset - 0.09, front - inset - 0.17, rear + inset + 0.17
    middle, half_l = (front + rear) / 2, (front - rear) / 2
    for scale in (0.85, 0.65, 0.45, 0.25, 0.08):
        rings.append(cabin_ring(w * scale, middle + half_l * scale, middle - half_l * scale,
                                CABIN_TOP + 0.042 - inset + 0.024 * (1 - scale * scale), (0.12 - inset) * scale, 0.07 * scale))
    return loft(name, rings, mat)


def on_screen(front, z, lift=0.004):
    """Paikka tuuli- tai takalasin pinnalla."""
    def place(u, v):
        w, ahead, behind = cabin_edges(z + v)
        bow = 0.07 * (u / (w - 0.012)) ** 2
        return (u, ahead - 0.012 - bow + lift, z + v) if front else (u, behind + 0.012 + bow - lift, z + v)
    return place


# ---------------------------------------------------------------- auton osat

def build_materials():
    return {
        'paint': material('paint', STYLE['paint'], 0.22, STYLE['metal']),
        'stripe': material('stripe', STYLE['accent'], 0.28, 0.2),
        'glass': material('glass', (0.006, 0.009, 0.013), 0.05, 0.3),
        'lens': material('lens', (0.8, 0.88, 0.95), 0.04, 0.0, alpha=0.18),
        'trim': material('trim', (0.012, 0.013, 0.015), 0.55),
        'gap': material('gap', (0.004, 0.004, 0.005), 0.9),
        'rubber': material('rubber', (0.012, 0.012, 0.013), 0.85),
        'rim': material('rim', STYLE['rim'], 0.25, 0.85),
        'steel': material('steel', (0.50, 0.52, 0.55), 0.25, 0.95),
        'caliper': material('caliper', (0.45, 0.02, 0.015), 0.4),
        'tail': material('tail', (1.0, 0.012, 0.006), 0.3, emit=0.9),
        'tailDark': material('tailDark', (0.16, 0.004, 0.003), 0.15),
        'head': material('head', (0.85, 0.93, 1.0), 0.2, emit=3.0),
        'amber': material('amber', (0.85, 0.22, 0.01), 0.3, emit=0.4),
        'plate': material('plate', (0.55, 0.57, 0.6), 0.5),
        'decal': material('decal', (0.72, 0.73, 0.74), 0.45),
    }


def ends():
    fine = [0, 0.008, 0.016, 0.025, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16]
    middle = [-2.10 + 4.21 * i / 120 for i in range(1, 120)]
    return sorted(set([2.30 - d for d in fine] + [-2.29 + d for d in fine] + [y for y in middle if -2.12 < y < 2.13]))


def body_rings():
    """Korin poikkileikkaukset. Päädyissä on sisäkkäisiä renkaita, jotta varjostus on niissäkin tasainen."""
    rings = [body_ring(y) for y in ends()]

    def cap(ring):
        return [[(x * k, y, 0.55 + (z - 0.55) * k) for x, y, z in ring] for k in (0.94, 0.85, 0.72, 0.58, 0.44, 0.3, 0.15)]
    return cap(rings[0])[::-1] + rings + cap(rings[-1])


def round_front(body, solid, m):
    """Pyöreät ajovalot kirkkaan kuvun takana, kapea maski ja sivukanavat."""
    extras = []
    # Ajovalot: syvennys koriin ja kirkas kupu samasta pinnasta
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.42, 0.575), (0.87, 0.590), (0.87, 0.715), (0.45, 0.675))], 0.025)
        boolean(body, prism('light', shape, 'y', 2.03, 2.5, m['trim']))
        lens = duplicate(solid, 'lens')
        lens.data.materials.clear()
        lens.data.materials.append(m['lens'])
        extras.append(boolean(lens, prism('light', shape, 'y', 2.10, 2.5, m['lens']), 'INTERSECT'))
        extras.append(box('housing', (side * 0.62, 2.04, 0.640), (0.40, 0.02, 0.12), m['steel']))
        for x, y in ((0.52, 2.17), (0.665, 2.14)):
            extras.append(prism('ring', circle(side * x, 0.633, 0.045, 32), 'y', 2.03, y, m['steel']))
            extras.append(prism('bulb', circle(side * x, 0.633, 0.035, 32), 'y', 2.03, y + 0.006, m['head']))
        extras.append(box('indicator', (side * 0.775, 2.07, 0.645), (0.05, 0.05, 0.05), m['amber'], 0.008))

    # Maski, alailma-aukko ja sivukanavat
    front_openings = [
        ([(-0.36, 0.590), (0.36, 0.590), (0.38, 0.655), (-0.38, 0.655)], 0.012),
        ([(-0.50, 0.265), (0.50, 0.265), (0.56, 0.50), (-0.56, 0.50)], 0.03),
        ([(0.63, 0.31), (0.76, 0.32), (0.76, 0.40), (0.64, 0.42)], 0.02),
        ([(-0.63, 0.31), (-0.76, 0.32), (-0.76, 0.40), (-0.64, 0.42)], 0.02),
    ]
    for shape, radius in front_openings:
        boolean(body, prism('open', round_poly(shape, radius), 'y', 2.12, 2.5, m['gap']))
    for z in (0.606, 0.622, 0.638):
        extras.append(box('slat', (0, 2.27, z), (0.70, 0.012, 0.005), m['trim']))
    extras.append(box('cooler', (0, 2.15, 0.385), (0.96, 0.04, 0.22), m['steel']))
    for i in range(9):
        extras.append(box('fin', (0, 2.175, 0.285 + i * 0.025), (0.98, 0.012, 0.006), m['gap']))
    return extras


def square_front(body, solid, m):
    """Suorakulmaiset ajovalot, joiden välissä on säleikkö."""
    extras = []
    boolean(body, prism('open', round_poly([(-0.76, 0.545), (0.76, 0.545), (0.76, 0.648), (-0.76, 0.648)], 0.012),
                        'y', 2.20, 2.5, m['gap']))
    boolean(body, prism('open', round_poly([(-0.50, 0.27), (0.50, 0.27), (0.50, 0.375), (-0.50, 0.375)], 0.02),
                        'y', 2.16, 2.5, m['gap']))
    for side in (-1, 1):
        extras.append(box('housing', (side * 0.555, 2.215, 0.597), (0.36, 0.03, 0.092), m['steel']))
        for x in (0.47, 0.64):
            extras.append(box('bulb', (side * x, 2.235, 0.597), (0.145, 0.03, 0.07), m['head'], 0.008))
        extras.append(box('indicator', (side * 0.66, 2.285, 0.475), (0.15, 0.09, 0.05), m['amber'], 0.006))
    for z in (0.565, 0.585, 0.605, 0.625):
        extras.append(box('slat', (0, 2.245, z), (0.70, 0.012, 0.006), m['trim']))
    extras.append(box('cooler', (0, 2.18, 0.32), (0.92, 0.03, 0.09), m['steel']))
    return extras


def grille_front(body, solid, m):
    """Koko keulan levyinen musta säleikkö, jossa on neljä pyöreää valoa."""
    extras = []
    boolean(body, prism('open', round_poly([(-0.75, 0.52), (0.75, 0.52), (0.75, 0.672), (-0.75, 0.672)], 0.03),
                        'y', 2.17, 2.5, m['gap']))
    boolean(body, prism('open', round_poly([(-0.48, 0.28), (0.48, 0.28), (0.54, 0.40), (-0.54, 0.40)], 0.03),
                        'y', 2.14, 2.5, m['gap']))
    for side in (-1, 1):
        for x in (0.49, 0.65):
            extras.append(prism('ring', circle(side * x, 0.596, 0.064, 36), 'y', 2.16, 2.245, m['steel']))
            extras.append(prism('bulb', circle(side * x, 0.596, 0.053, 36), 'y', 2.16, 2.252, m['head']))
        extras.append(box('indicator', (side * 0.64, 2.28, 0.44), (0.13, 0.06, 0.04), m['amber'], 0.006))
    for i in range(6):
        extras.append(box('slat', (0, 2.23, 0.54 + i * 0.0225), (0.80, 0.012, 0.007), m['trim']))
    extras.append(box('bar', (0, 2.24, 0.597), (0.10, 0.02, 0.05), m['steel'], 0.006))
    return extras


def round_tail(body, solid, m):
    """Neljä pyöreää takavaloa."""
    extras = []
    # Takavalojen syvennykset
    for side in (-1, 1):
        for x, r in ((0.625, 0.098), (0.385, 0.085)):
            boolean(body, prism('tail', circle(side * x, 0.735, r + 0.01), 'y', -2.6, -2.235, m['gap']))
            for radius, depth, mat in ((r, -2.262, 'tail'), (r * 0.70, -2.266, 'tailDark'), (r * 0.36, -2.27, 'tail')):
                extras.append(prism('tail', circle(side * x, 0.735, radius), 'y', -2.22, depth, m[mat]))
    return extras


def block_tail(body, solid, m):
    """Leveä musta paneeli ja kulmikkaat takavalot vilkkuineen."""
    extras = []
    boolean(body, prism('tail', round_poly([(-0.75, 0.655), (0.75, 0.655), (0.75, 0.81), (-0.75, 0.81)], 0.012),
                        'y', -2.6, -2.255, m['gap']))
    for side in (-1, 1):
        for x, width, mat in ((0.405, 0.05, 'plate'), (0.515, 0.15, 'tail'), (0.665, 0.13, 'amber')):
            extras.append(box('tail', (side * x, -2.255, 0.732), (width, 0.03, 0.125), m[mat], 0.005))
        extras.append(box('tailLine', (side * 0.515, -2.271, 0.732), (0.15, 0.004, 0.012), m['tailDark']))
    return extras


def bar_tail(body, solid, m):
    """Kolme pystyä valopalkkia kummallakin puolella."""
    extras = []
    boolean(body, prism('tail', round_poly([(-0.74, 0.665), (0.74, 0.665), (0.74, 0.835), (-0.74, 0.835)], 0.02),
                        'y', -2.6, -2.25, m['gap']))
    for side in (-1, 1):
        for x in (0.40, 0.53, 0.66):
            extras.append(box('tail', (side * x, -2.25, 0.75), (0.095, 0.04, 0.135), m['tail'], 0.01))
            extras.append(box('tailCore', (side * x, -2.271, 0.75), (0.03, 0.006, 0.10), m['tailDark'], 0.002))
    return extras


def slim_front(body, solid, m):
    """Kapeat ajovalot, matala leveä ilma-aukko ja sivukanavat."""
    extras = []
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.44, 0.452), (0.86, 0.485), (0.86, 0.572), (0.50, 0.540))], 0.03)
        boolean(body, prism('light', shape, 'y', 1.96, 2.5, m['trim']))
        lens = duplicate(solid, 'lens')
        lens.data.materials.clear()
        lens.data.materials.append(m['lens'])
        extras.append(boolean(lens, prism('light', shape, 'y', 2.02, 2.5, m['lens']), 'INTERSECT'))
        for x, y in ((0.565, 2.145), (0.675, 2.085)):
            extras.append(prism('ring', circle(side * x, 0.507, 0.036, 28), 'y', 1.98, y, m['steel']))
            extras.append(prism('bulb', circle(side * x, 0.507, 0.028, 28), 'y', 1.98, y + 0.006, m['head']))
    for shape, radius in (([(-0.40, 0.235), (0.40, 0.235), (0.47, 0.375), (-0.47, 0.375)], 0.04),
                          ([(0.55, 0.245), (0.72, 0.25), (0.72, 0.37), (0.60, 0.38)], 0.02),
                          ([(-0.55, 0.245), (-0.72, 0.25), (-0.72, 0.37), (-0.60, 0.38)], 0.02)):
        boolean(body, prism('open', round_poly(shape, radius), 'y', 2.06, 2.5, m['gap']))
    extras.append(box('cooler', (0, 2.10, 0.305), (0.80, 0.03, 0.12), m['steel']))
    for i in range(6):
        extras.append(box('fin', (0, 2.12, 0.25 + i * 0.022), (0.82, 0.012, 0.005), m['gap']))
    return extras


def oval_tail(body, solid, m):
    """Musta kaareva paneeli, jossa on kolme pyöreää valoa kummallakin puolella."""
    extras = []
    boolean(body, prism('tail', round_poly([(-0.66, 0.635), (0.66, 0.635), (0.67, 0.755), (-0.67, 0.755)], 0.055, 8),
                        'y', -2.6, -2.225, m['gap']))
    for side in (-1, 1):
        for x, mat in ((0.60, 'tail'), (0.495, 'tail'), (0.39, 'amber')):
            extras.append(prism('tail', circle(side * x, 0.695, 0.046, 32), 'y', -2.20, -2.252, m[mat]))
            extras.append(prism('tailCore', circle(side * x, 0.695, 0.020, 24), 'y', -2.20, -2.256, m['tailDark']))
    return extras


def sedan_front(body, solid, m):
    """Isot suorakulmaiset ajovalot, kulmavilkut ja kromireunainen pystysäleikkö."""
    extras = []
    boolean(body, prism('open', round_poly([(-0.78, 0.545), (0.78, 0.545), (0.78, 0.685), (-0.78, 0.685)], 0.012),
                        'y', 2.18, 2.5, m['gap']))
    boolean(body, prism('open', round_poly([(-0.55, 0.26), (0.55, 0.26), (0.55, 0.35), (-0.55, 0.35)], 0.02),
                        'y', 2.16, 2.5, m['gap']))
    for side in (-1, 1):
        extras.append(box('housing', (side * 0.505, 2.205, 0.615), (0.33, 0.03, 0.125), m['steel']))
        extras.append(box('bulb', (side * 0.505, 2.225, 0.615), (0.30, 0.03, 0.10), m['head'], 0.008))
        for x in (0.43, 0.505, 0.58):
            extras.append(box('lensLine', (side * x, 2.242, 0.615), (0.004, 0.004, 0.10), m['steel']))
        extras.append(box('indicator', (side * 0.725, 2.215, 0.615), (0.09, 0.05, 0.12), m['amber'], 0.006))
    for z in (0.548, 0.688):
        extras.append(box('chrome', (0, 2.285, z), (0.62, 0.025, 0.012), m['steel'], 0.003))
    for x in (-0.31, 0.31):
        extras.append(box('chrome', (x, 2.285, 0.618), (0.012, 0.025, 0.15), m['steel'], 0.003))
    for i in range(17):
        extras.append(box('slat', (-0.28 + i * 0.035, 2.255, 0.618), (0.007, 0.012, 0.13), m['steel']))
    return extras


def tall_tail(body, solid, m):
    """Korkeat pystyvalot takaluukun kummallakin puolella."""
    extras = []
    for side in (-1, 1):
        boolean(body, prism('tail', round_poly([(side * 0.60, 0.555), (side * 0.77, 0.555), (side * 0.77, 0.862), (side * 0.60, 0.862)], 0.01),
                            'y', -2.6, -2.262, m['gap']))
        for z, height, mat in ((0.820, 0.066, 'tail'), (0.746, 0.066, 'amber'), (0.678, 0.054, 'plate'), (0.602, 0.082, 'tail')):
            extras.append(box('tail', (side * 0.685, -2.268, z), (0.155, 0.045, height), m[mat], 0.005))
        extras.append(box('tailLine', (side * 0.685, -2.292, 0.602), (0.15, 0.003, 0.006), m['tailDark']))
    return extras


FRONTS = {'sedan': sedan_front, 'slim': slim_front, 'round': round_front, 'square': square_front, 'grille': grille_front}
TAILS = {'tall': tall_tail, 'ovals': oval_tail, 'round': round_tail, 'blocks': block_tail, 'bars': bar_tail}


def build_shell(m):
    body = loft('Body', body_rings(), m['paint'])
    solid = duplicate(body, 'solid')
    extras = []

    # Pyöräkotelot
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            boolean(body, prism('arch', circle(axle, WHEEL_R, ARCH_R, 72), 'x', side * 0.56, side * 1.2, m['gap']))

    extras += FRONTS[STYLE['lights']](body, solid, m)
    extras += TAILS[STYLE['tail']](body, solid, m)
    boolean(body, prism('plate', round_poly([(-0.27, 0.44), (0.27, 0.44), (0.27, 0.585), (-0.27, 0.585)], 0.02),
                        'y', -2.6, -2.268, m['trim']))
    boolean(body, prism('diffuser', round_poly([(-0.52, 0.1), (0.52, 0.1), (0.46, 0.33), (-0.46, 0.33)], 0.03),
                        'y', -2.6, -2.14, m['trim']))
    for x in (-0.36, -0.18, 0.0, 0.18) if STYLE['tail'] in ('round', 'ovals') else ():
        extras.append(box('strake', (x, -2.2, 0.245), (0.012, 0.18, 0.13), m['trim']))

    # Saumat: ovet, konepelti, takaluukku ja puskurit
    g = m['gap']
    for side in (-1, 1):
        front, rear = COWL * 0.8, DOOR * 0.8
        door = [(0.66 + front, 0.86), (0.72 + front, 0.72), (0.73 + front, 0.5), (0.70 + front, 0.30),
                (0.62 + front, 0.262), (-0.36 + rear, 0.262), (-0.50 + rear, 0.32), (-0.60 + rear, 0.52),
                (-0.62 + rear, 0.70), (-0.55 + rear, 0.86)]
        boolean(body, side_groove(side, door, g))
        if 'more_pillars' in STYLE:
            boolean(body, side_groove(side, [(-0.30, 0.275), (-0.74, 0.275), (-0.87, 0.36), (-0.93, 0.58), (-0.99, 0.74),
                                             (-1.02, 0.86)], g))
        boolean(body, side_groove(side, [(1.70, 0.50), (2.02, 0.56)], g))
        boolean(body, side_groove(side, [(-1.71, 0.50), (-1.95, 0.52), (-2.20, 0.52)], g))
        boolean(body, side_groove(side, [(-0.99, 0.275), (-0.7, 0.262), (-0.36 + rear, 0.262)], g))
    boolean(body, deck_groove([(-0.735, 0.80 + COWL), (-0.70, 1.4), (-0.64, 2.12), (-0.40, 2.17), (0, 2.18),
                               (0.40, 2.17), (0.64, 2.12), (0.70, 1.4), (0.735, 0.80 + COWL)], g))
    if CABIN['rear'] > -2.15:  # farmarissa ei ole takakantta
        boolean(body, deck_groove([(-0.70, CABIN['rear'] + 0.04), (-0.70, -2.24)], g))
        boolean(body, deck_groove([(0.70, CABIN['rear'] + 0.04), (0.70, -2.24)], g))
    if top_z(-2.27) > 0.85:  # matalan perän takaluukku päättyy valopaneeliin
        boolean(body, box('trunk', (0, -2.30, 0.862), (1.44, 0.05, 0.007), g))

    boolean(body, box('bumper', (0, -2.30, 0.612), (1.60, 0.05, 0.007), g))

    # Pohja tummaksi
    body.data.materials.append(m['trim']) if m['trim'].name not in body.data.materials else None
    dark = body.data.materials.find(m['trim'].name)
    for poly in body.data.polygons:
        if poly.normal.z < -0.9 and poly.center.z < BOTTOM + 0.01:
            poly.material_index = dark
    if STYLE['livery'] == 'two-tone':
        paint = body.data.materials.find(m['paint'].name)
        for poly in body.data.polygons:
            _, y, z = poly.center
            low = (z - BOTTOM) / (top_z(y) - CORNER - BOTTOM) < 0.5 and -2.285 < y < 2.295
            under_bumper = (z < 0.42 and y <= -2.285) or (z < 0.45 and y >= 2.295)
            if poly.material_index == paint and (low or under_bumper):
                poly.material_index = dark

    bpy.data.objects.remove(solid)
    return [smooth(body)] + [smooth(e) for e in extras]


def build_cabin(m):
    shell = cabin('Cabin', 0, m['paint'])
    glass = cabin('Glass', 0.012, m['glass'])

    def edge(z, which, offset):
        return cabin_edges(z)[which] + offset

    low, high = STYLE['belt'], CABIN_TOP - 0.023
    pillar, (quarter_high, quarter_low) = STYLE['pillar'], STYLE['quarter']
    side_front = [(edge(low, 1, -0.20), low), (edge(1.1, 1, -0.19), 1.1), (edge(high, 1, -0.19), high),
                  (pillar + 0.035, high), (pillar + 0.035, low)]
    posts = [pillar, *STYLE.get('more_pillars', ())]
    side_rear = [(posts[-1] - 0.035, low), (posts[-1] - 0.035, high), (edge(high, 2, quarter_high), high),
                 (edge(low, 2, quarter_low), low)]
    middle = [[(a - 0.035, low), (a - 0.035, high), (b + 0.035, high), (b + 0.035, low)] for a, b in zip(posts, posts[1:])]
    for shape in (side_front, *middle, side_rear):
        boolean(shell, prism('window', round_poly(shape, 0.03), 'x', -1, 1, m['gap']))

    def screen(bottom, margin):
        right = [(edge(z, 0, -margin), z) for z in (bottom, 1.1, high + 0.004)]
        return round_poly(right + [(-x, z) for x, z in reversed(right)], 0.035)
    boolean(shell, prism('screen', screen(0.88 if BULGE < 0.02 else 0.94, 0.07), 'y', edge(high, 1, -0.13), 1.3, m['gap']))
    boolean(shell, prism('screen', screen(STYLE['rear_glass'], 0.10), 'y', -2.4, edge(high, 2, 0.13), m['gap']))

    parts = []
    for side in (-1, 1):
        def beside(y, z, lift):
            return (side * (cabin_edges(z)[0] + lift), y, z)
        # Musta ovipilari ja ikkunoiden alalista
        for at in posts:
            post = patch('post', 2, 8, lambda u, v: beside(at - 0.04 + 0.08 * u, low + (high - low) * v, 0.002), m['trim'])
            parts.append(face_to(post, (side, 0, 0)))
        start, end = edge(low, 1, -0.17), edge(low, 2, quarter_low - 0.05)
        parts.append(loft('beltline', [[beside(start + (end - start) * i / 20, low + dz, lift) for lift, dz in
                                        ((-0.01, -0.012), (0.008, -0.012), (0.008, 0.004), (-0.01, 0.006))]
                                       for i in range(21)], m['trim']))
    # Lisäjarruvalo takalasin alareunassa ja antenni katolla
    brake = on_screen(False, STYLE['rear_glass'] + 0.03, 0.006)
    parts.append(face_to(patch('brake', 6, 1, lambda u, v: brake(-0.13 + 0.26 * u, 0.018 * v), m['tail']), (0, -1, 0)))
    roof_rear = edge(CABIN_TOP, 2, 0.30)
    fin = [(roof_rear + 0.12, CABIN_TOP + 0.03), (roof_rear, CABIN_TOP + 0.03), (roof_rear + 0.005, CABIN_TOP + 0.105),
           (roof_rear + 0.03, CABIN_TOP + 0.10)]
    parts.append(add_bevel(prism('antenna', fin, 'x', -0.014, 0.014, m['trim']), 0.006, 2))
    return [smooth(shell), smooth(glass)] + [smooth(p) for p in parts]


def build_wing(m):
    """Korkea takasiipi jalkoineen."""
    parts = []
    for side in (-1, 1):
        foot = [(-1.90, 0.93), (-2.10, 0.93), (-2.17, 1.12), (-2.03, 1.12)]
        parts.append(add_bevel(prism('foot', foot, 'x', side * 0.55, side * 0.585, m['paint']), 0.006))
        plate = round_poly([(-1.93, 1.075), (-2.29, 1.085), (-2.32, 1.245), (-2.16, 1.215), (-1.97, 1.155)], 0.02)
        parts.append(add_bevel(prism('endplate', plate, 'x', side * 0.765, side * 0.783, m['paint']), 0.004))

    blade = []
    for i in range(13):
        t = i / 12
        blade.append((-1.96 - 0.27 * t, 1.118 + 0.035 * t + 0.022 * math.sin(math.pi * t ** 0.7)))
    for i in range(12, -1, -1):
        t = i / 12
        blade.append((-1.96 - 0.27 * t, 1.112 + 0.035 * t))
    parts.append(prism('blade', blade, 'x', -0.768, 0.768, m['paint']))
    # Säädettävä yläsiiveke, jonka takareuna nousee
    flap = [(-2.17, 1.185), (-2.30, 1.232), (-2.305, 1.226), (-2.175, 1.176)]
    parts.append(prism('flapBlade', flap, 'x', -0.768, 0.768, m['trim']))
    return parts


def build_swan_wing(m):
    """Iso kilpasiipi, jonka kaarevat jalat tarttuvat siipeen yläpuolelta."""
    parts = []
    blade = []
    for i in range(13):
        t = i / 12
        blade.append((-1.98 - 0.33 * t, 1.300 + 0.050 * t + 0.030 * math.sin(math.pi * t ** 0.7)))
    for i in range(12, -1, -1):
        t = i / 12
        blade.append((-1.98 - 0.33 * t, 1.290 + 0.050 * t))
    parts.append(prism('blade', blade, 'x', -0.86, 0.86, m['trim']))
    flap = [(-2.27, 1.375), (-2.37, 1.425), (-2.375, 1.418), (-2.275, 1.366)]
    parts.append(prism('flapBlade', flap, 'x', -0.86, 0.86, m['trim']))
    for side in (-1, 1):
        plate = round_poly([(-1.93, 1.20), (-2.26, 1.13), (-2.40, 1.22), (-2.42, 1.45), (-2.20, 1.41), (-1.94, 1.32)], 0.03)
        parts.append(add_bevel(prism('endplate', plate, 'x', side * 0.86, side * 0.875, m['trim']), 0.004))
        # Joutsenkaula: ohut kaareva jalka luukulta siiven päälle
        line = curve([(0, -1.90), (0.35, -1.83), (0.7, -1.88), (1, -2.03)])
        base = deck_z(0.48, -1.90) - 0.02
        rings = []
        for i in range(17):
            t = i / 16
            y, z = line(t), base + (1.375 - base) * math.sin(t * math.pi / 2) ** 0.9
            half = 0.055 - 0.018 * t
            x = side * 0.48
            rings.append([(x - 0.007, y - half, z), (x + 0.007, y - half, z), (x + 0.007, y + half, z), (x - 0.007, y + half, z)])
        parts.append(loft('swan', rings, m['trim']))
        parts.append(box('grip', (side * 0.48, -2.09, 1.352), (0.020, 0.14, 0.045), m['trim'], 0.004))
    return parts


def build_wide_kit(m):
    """Leveän korisarjan erilliset lokasuojat, konepellin iso ritilä ja kylkien ilma-aukot."""
    parts = []
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            def cover(u, v):
                a = math.radians(-16 + 212 * u)
                radius = ARCH_R - 0.004 + 0.085 * v
                y = axle + radius * math.cos(a)
                z = min(max(WHEEL_R + radius * math.sin(a), BOTTOM), top_z(y) - CORNER)
                rise = 0.016 if 0 < v < 1 else -0.008
                return (side * (side_x(y, z) + rise), y, z)
            parts.append(face_to(patch('flare', 56, 5, cover, m['paint']), (side, 0, 0)))
        # Pystysuorat rivat etulokasuojan takana
        for i in range(4):
            y = 0.80 - i * 0.062
            x = side_x(y, 0.55)
            slot = on_side(side, y, 0.46, 0.003)
            parts.append(face_to(patch('gill', 2, 8, lambda u, v: slot(side * 0.036 * u, 0.20 * v), m['gap']), (side, 0, 0)))
            parts.append(box('rib', (side * (x + 0.004), y - 0.012, 0.56), (0.035, 0.012, 0.215), m['paint'], 0.004))
        # Sivuhelman nouseva siiveke
        fin = [(-0.90, 0.17), (-0.90, 0.32), (-0.72, 0.21), (0.70, 0.18), (0.70, 0.17)]
        x = side_x(-0.8, 0.22) + 0.045
        parts.append(prism('skirtFin', fin, 'x', side * x, side * (x + 0.010), m['trim']))
        # Takalasin sivun ilmanotto
        intake = on_side(side, -0.86, 0.60, 0.004)
        parts.append(face_to(patch('intake', 3, 6, lambda u, v: intake(side * (0.09 * u - 0.05 * v), 0.13 * v), m['gap']), (side, 0, 0)))

    # Konepellin aukko, jonka läpi moottori pilkottaa punaisena
    def vent(u, v):
        x, y = -0.27 + 0.54 * u, 1.02 + 0.50 * v
        return (x, y, deck_z(x, y) + 0.003)
    parts.append(face_to(patch('vent', 12, 10, vent, m['gap']), (0, 0, 1)))
    parts.append(box('engine', (0.06, 1.30, deck_z(0, 1.30) + 0.004), (0.30, 0.10, 0.006), m['caliper'], 0.002))
    for i in range(4):
        y = 1.10 + i * 0.115
        slat = box('slat', (0, 0, 0), (0.54, 0.062, 0.008), m['paint'], 0.003)
        slat.data.transform(Matrix.Translation((0, y, deck_z(0, y) + 0.022)) @ Matrix.Rotation(-0.42, 4, 'X'))
        parts.append(slat)
    for x in (-0.28, 0.28):
        rim = [(x + dx, y) for dx, y in ((-0.012, 1.00), (0.012, 1.00), (0.012, 1.54), (-0.012, 1.54))]
        frame = prism('ventFrame', rim, 'z', -0.01, 0.022, m['paint'])
        for vert in frame.data.vertices:
            vert.co.z += deck_z(vert.co.x, vert.co.y)
        parts.append(frame)
    return parts


def build_canards(m, levels):
    parts = []
    for side in (-1, 1):
        for low in levels:
            canard = [(side * (side_x(2.17, low) - 0.02), 2.17), (side * (side_x(1.93, low) - 0.02), 1.93),
                      (side * (side_x(1.93, low) + 0.05), 1.93), (side * (side_x(2.10, low) + 0.012), 2.12)]
            blade = prism('canard', canard, 'z', low, low + 0.007, m['trim'])
            for vert in blade.data.vertices:
                vert.co.z += (2.17 - vert.co.y) * 0.16
            parts.append(blade)
    return parts


def build_wagon(m):
    """Farmarin kattotelineet, takapyyhin, kylkilistat ja toinen kahva."""
    parts = []
    for side in (-1, 1):
        x = side * 0.545
        parts.append(add_bevel(prism('rail', [(0.02, CABIN_TOP + 0.075), (0.0, CABIN_TOP + 0.098), (-1.72, CABIN_TOP + 0.098),
                                             (-1.74, CABIN_TOP + 0.075)], 'x', x - 0.013, x + 0.013, m['trim']), 0.005, 2))
        for y in (-0.03, -0.85, -1.68):
            parts.append(box('railFoot', (x, y, CABIN_TOP + 0.055), (0.03, 0.07, 0.05), m['trim'], 0.004))
        rings = []
        for i in range(31):
            y = -0.93 + 1.86 * i / 30
            rings.append([(side * (side_x(y, 0.50) + dx), y, z) for dx, z in
                          ((-0.01, 0.478), (0.012, 0.482), (0.012, 0.522), (-0.01, 0.526))])
        parts.append(loft('moulding', rings, m['trim']))
        x = side_x(-0.83, 0.735)
        parts.append(box('handle', (side * (x + 0.006), -0.80, 0.735), (0.022, 0.16, 0.026), m['trim'], 0.008))
    # Takapyyhin lasin pinnassa
    place = on_screen(False, STYLE['rear_glass'] + 0.045, 0.012)
    wiper = [place(u, v) for u, v in ((0.02, 0.0), (-0.40, 0.055), (-0.40, 0.068), (0.02, 0.016))]
    parts.append(face_to(mesh_object('rearWiper', wiper, [(0, 1, 2, 3)], m['trim']), (0, -1, 0)))
    parts.append(box('gateHandle', (0, -2.292, 0.655), (0.30, 0.02, 0.03), m['trim'], 0.005))
    return parts


def build_lip(m, height, length):
    """Takaluukun reunasta nouseva matala spoileri."""
    base = top_z(-2.2) - 0.02
    parts = []
    rings = []
    for i in range(25):
        x = -1 + 2 * i / 24
        rise = height * (1 - 0.35 * abs(x) ** 6)
        rings.append([(x * 0.74, y, z) for y, z in (
            (-2.27 + length, base), (-2.27, base + rise * 0.8), (-2.30, base + rise), (-2.315, base + rise * 0.92), (-2.28, base))])
    parts.append(loft('spoiler', rings, m['paint']))
    return parts


def build_bumpers(m):
    """Mustat puskurit, jotka kiertävät kulmien ympäri."""
    parts = []
    for front, low in ((1, 0.40), (-1, 0.325)):
        ys = [1.80 + 0.02 * i for i in range(24)] + [2.275, 2.29, 2.30]
        outline = [(max(half_w(front * y), side_x(front * y, low + 0.06)) + 0.018 - 0.02 * max(0, (y - 2.2) / 0.1), front * (y + 0.05 * (y - 1.80) / 0.5)) for y in ys]
        outline += [(-x, y) for x, y in reversed(outline)]
        parts.append(add_bevel(prism('bumper', outline, 'z', low, low + 0.125, m['trim']), 0.012))
    return parts


def build_scoop(m):
    """Konepellin ilmanottoaukko."""
    z = deck_z(0, 1.25)
    shape = [(0.95, z - 0.03), (1.55, z - 0.05), (1.53, z + 0.05), (1.40, z + 0.068), (0.98, z + 0.035)]
    return [add_bevel(prism('scoop', shape, 'x', -0.21, 0.21, m['paint']), 0.014),
            box('scoopMouth', (0, 1.538, z + 0.012), (0.36, 0.022, 0.052), m['gap'])]


def build_fittings(m):
    """Pienet osat, jotka rikkovat sileät pinnat: tankin luukku, lukot, hinaussilmukat, pultit ja ritilät."""
    parts = []
    # Tankin luukun sauma oikeassa takakyljessä
    if STYLE['livery'] != 'slashes':  # Viimassa kohta jää raitojen alle
        y, z = -1.80, top_z(-1.80) - 0.155
        parts.append(roundel(1, y, z, 0.068, m['gap'], 0.0015))
        parts.append(roundel(1, y, z, 0.063, m['paint'], 0.003))
    for side in (-1, 1):
        at = -0.55 + DOOR
        x = side_x(at, 0.735)
        parts.append(prism('lock', circle(at, 0.735, 0.009, 12), 'x', side * (x - 0.004), side * (x + 0.004), m['steel']))
        # Heijastimet ja hinaussilmukat
        parts.append(box('reflector', (side * 0.68, -2.293, 0.40), (0.15, 0.01, 0.028), m['tailDark'], 0.003))
        parts.append(box('plateLamp', (side * 0.13, -2.285, 0.578), (0.05, 0.03, 0.012), m['steel'], 0.003))
    for y0, y1, x, z in ((-2.27, -2.335, -0.62, 0.30), (2.27, 2.35, 0.40, 0.235)):
        ring = lathe_x('hook', [(0.020, -0.006), (0.034, -0.006), (0.034, 0.006), (0.020, 0.006), (0.020, -0.006)], m['caliper'], 20)
        ring.data.transform(Matrix.Translation((x, y1, z)))
        parts.append(ring)
        parts.append(box('hookBar', (x, (y0 + y1) / 2, z), (0.014, abs(y1 - y0), 0.014), m['caliper']))

    # Tuulilasin alareunan ritilä
    z = deck_z(0, 0.88 + COWL)
    parts.append(box('cowl', (0, 0.86 + COWL, z - 0.006), (1.16, 0.07, 0.022), m['trim'], 0.005))

    if STYLE['spoiler'] == 'wing':
        # Konepellin ilmaritilät ja pikalukot, etupuskurin siivekkeet
        for side in (-1, 1):
            for i in range(5):
                y = 1.22 + i * 0.062
                def slot(u, v):
                    px, py = side * (0.41 + 0.17 * u), y + 0.03 * v
                    return (px, py, deck_z(px, py) + 0.003)
                parts.append(face_to(patch('slot', 4, 1, slot, m['gap']), (0, 0, 1)))
                parts.append(box('louvre', (side * 0.495, y + 0.041, deck_z(0.495, y + 0.04) + 0.003), (0.18, 0.02, 0.014), m['paint'], 0.004))
            pin = (side * 0.52, 2.03)
            parts.append(prism('pin', circle(*pin, 0.020, 20), 'z', deck_z(*pin) - 0.01, deck_z(*pin) + 0.005, m['steel']))
            parts.append(prism('pinTop', circle(*pin, 0.007, 10), 'z', deck_z(*pin), deck_z(*pin) + 0.016, m['trim']))
        parts += build_canards(m, (0.34, 0.455))
    elif STYLE['spoiler'] == 'swan':
        parts += build_canards(m, (0.27, 0.37))
    elif STYLE['spoiler'] != 'none':
        # Lokasuojien pultit
        for side in (-1, 1):
            for axle in (-AXLE, AXLE):
                for i in range(7):
                    a = math.radians(12 + 26 * i)
                    y, z = axle + (ARCH_R + 0.036) * math.cos(a), WHEEL_R + (ARCH_R + 0.036) * math.sin(a)
                    if z > top_z(y) - CORNER:
                        continue
                    x = side_x(y, z)
                    parts.append(prism('bolt', circle(y, z, 0.010, 8), 'x', side * (x - 0.01), side * (x + 0.012), m['steel']))
    if STYLE['spoiler'] == 'lip':
        # Mustat lokasuojan levikkeet ja rallin roiskeläpät
        for side in (-1, 1):
            for axle in (-AXLE, AXLE):
                def cover(u, v):
                    a = math.radians(-14 + 208 * u)
                    radius = ARCH_R - 0.004 + 0.066 * v
                    y = axle + radius * math.cos(a)
                    z = min(max(WHEEL_R + radius * math.sin(a), BOTTOM), top_z(y) - CORNER)
                    return (side * (side_x(y, z) + 0.006), y, z)
                parts.append(face_to(patch('flare', 56, 3, cover, m['trim']), (side, 0, 0)))
            for y in (AXLE - 0.41, -AXLE - 0.41):
                parts.append(box('flap', (side * 0.80, y, 0.20), (0.24, 0.008, 0.25), m['trim']))
        for side in (-1, 1):
            parts.append(prism('fogRing', circle(side * 0.36, 0.462, 0.066, 32), 'y', 2.30, 2.40, m['trim']))
            parts.append(prism('fog', circle(side * 0.36, 0.462, 0.056, 32), 'y', 2.30, 2.406, m['head']))
    if STYLE['spoiler'] == 'duck':
        # Ilma-aukot etulokasuojien takana
        for side in (-1, 1):
            for i in range(3):
                y = 0.80 - i * 0.055
                gill = patch('gill', 2, 6, lambda u, v: on_side(side, y, 0.50, 0.003)(side * (0.028 * u - 0.05 * v), 0.13 * v), m['gap'])
                parts.append(face_to(gill, (side, 0, 0)))
    return parts


def build_details(m):
    parts = []
    # Etulippa ja helmat seuraavat korin muotoa
    ys = [1.76 + 0.02 * i for i in range(26)] + [2.275, 2.29, 2.30]
    outline = [(max(half_w(y) * 0.955, side_x(y, BOTTOM)) + 0.022, y + 0.03 * (y - 1.76) / 0.54) for y in ys]
    outline = outline + [(-x, y) for x, y in reversed(outline)]
    parts.append(add_bevel(prism('lip', outline, 'z', 0.165, 0.205, m['trim']), 0.006))
    for side in (-1, 1):
        rings = []
        for i in range(41):
            y = -0.96 + 1.92 * i / 40
            x = side_x(y, 0.25)
            rings.append([(side * (x + dx), y, z) for dx, z in
                          ((-0.08, 0.16), (0.012, 0.16), (0.026, 0.175), (0.022, 0.225), (-0.004, 0.25), (-0.08, 0.25))])
        parts.append(loft('skirt', rings, m['trim']))

        # Peili
        mirror = prism('mirror', round_poly([(0.80, 0.935), (0.985, 0.955), (0.985, 1.05), (0.80, 1.045)], 0.03),
                       'y', 0.50, 0.60, m['paint' if STYLE['livery'] != 'two-tone' else 'trim'])
        mirror.data.transform(Matrix.Diagonal((side, 1, 1, 1)))
        mirror.data.transform(Matrix.Translation((0, COWL, 0.02 if COWL < -0.2 else 0)))
        fix_normals(mirror)
        parts.append(add_bevel(mirror, 0.022, 4))
        parts.append(box('mirrorGlass', (side * 0.893, 0.499 + COWL, 1.0), (0.145, 0.004, 0.07), m['glass']))
        parts.append(box('mirrorArm', (side * 0.77, 0.565 + COWL, 0.945), (0.12, 0.05, 0.05 if COWL < -0.2 else 0.028), m['trim'], 0.006))

        # Ovenkahva ja sivuvilkku
        at = -0.42 + DOOR
        x = side_x(at, 0.735)
        parts.append(box('handle', (side * (x + 0.006), at, 0.735), (0.022, 0.16, 0.026), m['paint'], 0.008))
        parts.append(box('handleGap', (side * (x - 0.004), at, 0.722), (0.012, 0.13, 0.04), m['gap']))
        parts.append(box('repeater', (side * side_x(0.86, 0.66), 0.86, 0.66), (0.012, 0.07, 0.022), m['amber'], 0.004))

        # Pyyhin
        wiper = box('wiper', (0, 0, 0), (0.50, 0.012, 0.01), m['trim'])
        wiper.data.transform(Matrix.Rotation(-0.06, 4, 'Z'))
        wiper.data.transform(Matrix.Translation((side * 0.27 - 0.03, 0.83 + COWL, 0.935 + (0.03 if COWL < -0.2 else 0))))
        parts.append(wiper)

    if STYLE['spoiler'] == 'wing':
        parts += build_wing(m)
    elif STYLE['spoiler'] == 'swan':
        parts += build_swan_wing(m) + build_wide_kit(m)
    elif STYLE['spoiler'] == 'lip':
        parts += build_lip(m, 0.075, 0.16) + build_bumpers(m)
    elif STYLE['spoiler'] == 'none':
        parts += build_wagon(m) + build_bumpers(m)
    else:
        parts += build_lip(m, 0.115, 0.26) + build_scoop(m)

    # Pakoputket
    for x in STYLE['exhausts']:
        pipe = lathe_x('exhaust', [(0.045, 0.0), (0.048, 0.20), (0.056, 0.205), (0.058, 0.195), (0.058, 0.0)], m['steel'], 40)
        pipe.data.transform(Matrix.Translation((x, -2.14, 0.262)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z'))
        parts.append(pipe)
        parts.append(prism('pipeDark', circle(x, 0.262, 0.045, 32), 'y', -2.2, -2.26, m['gap']))

    # Rekisterikilpi
    parts.append(box('plate', (0, -2.272, 0.512), (0.46, 0.008, 0.11), m['plate'], 0.003))
    parts.append(lettering(STYLE['plate'], 0.095, on_back(0, 0.512, -2.2775), (0, -1, 0), m['gap']))
    parts += build_fittings(m)
    return [smooth(p) for p in parts]


def build_stickers(m, look):
    """Kilpailunumerot, tukijat ja teipit."""
    parts = []
    white, dark = m['decal'], m['gap']

    def side_text(body, size, y, z, mat, slant=0.0, spacing=1.0):
        for side in (-1, 1):
            parts.append(lettering(body, size, on_side(side, y, z, 0.006, slant), (side, 0, 0), mat, spacing))

    # Auton nimi on oikea, mutta tukijat ovat keksittyjä
    if look == 'two-tone':
        for side in (-1, 1):
            parts.append(roundel(side, 0.10, 0.655, 0.165, white, 0.0035))
        side_text(STYLE['number'], 0.235, 0.10, 0.655, dark)
        side_text('ROUTA', 0.10, -0.02, 0.375, white, 0.0, 1.1)
        side_text('SAVU OIL', 0.052, -1.86, 0.70, white)
        side_text('KUURA', 0.045, 1.98, 0.62, white)
        side_text('RALLI', 0.05, 0.84, 0.80, white)
    else:
        side_text('MUSTANG', 0.12, -0.10, 0.60, m['stripe'], 0.2, 1.12)
        side_text('5.8 V8', 0.05, 0.98, 0.785, white)
        side_text('JYLHÄ', 0.05, -1.88, 0.60, dark)
        for side in (-1, 1):
            for low, high in ((0.300, 0.345), (0.357, 0.369)):
                place = on_side(side, 0, 0, 0.003)
                band = patch('band', 40, 2, lambda u, v: place(side * (-0.93 + 1.86 * u), low + (high - low) * v), m['stripe'])
                parts.append(face_to(band, (side, 0, 0)))

    # Tuulilasin yläreunan teippi, takalasin tarrat ja mallin nimi perässä
    high = CABIN_TOP - 0.03
    for front, depth in ((True, 0.085),):
        def strip(u, v):
            z = high - depth * v
            w = cabin_edges(z)[0] - 0.10
            return on_screen(front, z)(w * (2 * u - 1), 0)
        parts.append(face_to(patch('banner', 24, 3, strip, m['stripe']), (0, 1, 0)))
        banner = on_screen(True, high - depth * 0.52, 0.006)
        parts.append(lettering('DRIFT TEAM', 0.075, lambda u, v: banner(-u, v), (0, 1, 0), white, 1.25))
    glass = STYLE['rear_glass']
    for name, size, x, z in (('KUURA', 0.055, -0.33, 0.13), ('NOKI TURBO', 0.040, -0.33, 0.085), (STYLE['number'], 0.13, 0.38, 0.12)):
        place = on_screen(False, glass + z)
        parts.append(lettering(name, size, lambda u, v: place(x + u, v), (0, -1, 0), white))
    if look == 'stripes':
        parts.append(lettering(STYLE['badge'], 0.085, on_back(0, 0.75, -2.253), (0, -1, 0), m['steel'], 1.5))
    else:
        parts.append(lettering(STYLE['badge'], 0.042, on_back(-0.52, 0.845), (0, -1, 0), m['steel'], 1.2))
        parts.append(lettering('1.6 GT', 0.042, on_back(0.52, 0.845), (0, -1, 0), m['steel'], 1.1))
    return parts


def build_livery(m):
    lift = 0.003
    parts = []

    def slash(side, y, length, z, height, slant):
        """Vino raita, joka kallistuu ylhäältä perää kohti."""
        def point(u, v):
            py = y - u * length - v * slant
            pz = z + v * height
            return (side * (side_x(py, pz) + lift), py, pz)
        obj = patch('slash', 4, 5, point, m['stripe'])
        if obj.data.polygons[0].normal.x * side < 0:
            obj.data.flip_normals()
        parts.append(obj)

    look = STYLE['livery']

    if STYLE.get('stickers', True):
        parts += build_stickers(m, look)
    if look in ('two-tone', 'plain'):
        return [smooth(p) for p in parts]
    for side in (-1, 1):
        if STYLE['livery'] == 'slashes':
            rows = [(0.275, 0.085, 0.82), (0.385, 0.095, 0.50), (0.505, 0.105, 0.12), (0.635, 0.105, -0.28)]
            for z, height, start in rows:
                y = start
                while y > -0.80:
                    length = 0.07 + 0.075 * (0.85 - y) / 1.65
                    parts_y = y - length - 0.075
                    clear = math.hypot(parts_y + AXLE, z + height / 2 - WHEEL_R) > ARCH_R + 0.05
                    if clear and parts_y > -1.0:
                        slash(side, y, length, z, height, 0.075)
                    y -= length + 0.05
            for z, height in ((0.275, 0.085), (0.385, 0.095), (0.555, 0.08)):
                for y in (-1.80, -1.965):
                    slash(side, y, 0.12, z, height, 0.05)
            for i in range(6):
                slash(side, -0.93 - i * 0.185, 0.14, 0.735, 0.085, 0.06)

        lo, hi = (0.10, 0.33) if STYLE['livery'] == 'slashes' else (0.05, 0.27)
        spans = [(2.165, 0.86 + COWL)]
        if STYLE['livery'] == 'slashes':
            spans.append((CABIN['rear'] - 0.04, -2.22))
        for y0, y1 in spans:
            def deck(u, v, y0=y0, y1=y1):
                x = side * (lo + (hi - lo) * u)
                y = y0 + (y1 - y0) * v
                return (x, y, deck_z(x, y) + 2 * lift)
            obj = patch('deck', 5, 40, deck, m['stripe'])
            if obj.data.polygons[0].normal.z < 0:
                obj.data.flip_normals()
            parts.append(obj)
    return [smooth(p) for p in parts]


def build_wheel(m):
    """Oikean puolen pyörä: ulkopinta +x-suuntaan, keskipiste origossa."""
    r = WHEEL_R
    parts = [lathe_x('tyre', [
        (0.226, -0.105), (0.245, -0.122), (0.285, -0.127), (r - 0.018, -0.118), (r - 0.003, -0.10), (r, -0.085),
        (r, -0.048), (r - 0.008, -0.046), (r - 0.008, -0.036), (r, -0.034),
        (r, -0.006), (r - 0.008, -0.004), (r - 0.008, 0.004), (r, 0.006),
        (r, 0.034), (r - 0.008, 0.036), (r - 0.008, 0.046), (r, 0.048),
        (r, 0.085), (r - 0.003, 0.10), (r - 0.018, 0.118), (0.285, 0.127), (0.245, 0.122), (0.226, 0.105),
    ], m['rubber'])]
    parts.append(lathe_x('barrel', [
        (0.205, -0.10), (0.200, 0.02), (0.208, 0.075), (0.216, 0.108), (0.226, 0.118), (0.238, 0.120), (0.240, 0.112),
        (0.228, 0.104),
    ], m['rim']))
    # Kiillotettu ulkoreuna, jarrulevyn reiät ja renkaan kyljen teksti
    parts.append(lathe_x('lip', [(0.206, 0.066), (0.2145, 0.106), (0.2235, 0.1195), (0.236, 0.1225), (0.2405, 0.116)], m['steel']))
    for i in range(20):
        a = 2 * math.pi * i / 20
        radius = 0.118 + 0.018 * (i % 2) * 2
        parts.append(prism('hole', circle(radius * math.cos(a), radius * math.sin(a), 0.0055, 8), 'x', 0.0, 0.0135, m['gap']))
    for turn in (0, math.pi) if 'tyre' in STYLE else ():
        def around(u, v, turn=turn):
            a = turn + u / 0.265
            return (0.1285, (0.265 + v) * math.sin(a), (0.265 + v) * math.cos(a))
        parts.append(lettering(STYLE['tyre'], 0.042, around, (1, 0, 0), m['decal'], 1.2))
    parts.append(prism('back', circle(0, 0, 0.203, 48), 'x', -0.06, -0.05, m['gap']))
    parts.append(add_bevel(prism('disc', circle(0, 0, 0.168, 64), 'x', -0.012, 0.012, m['steel']), 0.003, 2))
    parts.append(add_bevel(prism('bell', circle(0, 0, 0.09, 48), 'x', 0.0, 0.03, m['gap']), 0.004, 2))

    # Puolat kaartuvat navasta vanteen reunaan
    count, thickness = STYLE['spokes']
    spokes = []
    for i in range(count):
        rings = []
        for k in range(9):
            t = k / 8
            radius = 0.035 + 0.178 * t
            half = thickness + 0.004 * (1 - t) + 0.009 * max(0, t - 0.7) / 0.3
            face = 0.052 + 0.050 * t ** 1.7  # kovera vanne
            back = face - 0.034 + 0.008 * t
            rings.append([(back, radius, -half), (face, radius, -half), (face, radius, half), (back, radius, half)])
        spoke = loft('spoke', rings, m['rim'])
        spoke.data.transform(Matrix.Rotation(i * 2 * math.pi / count, 4, 'X'))
        spokes.append(add_bevel(spoke, 0.0045, 2))
    parts += spokes
    parts.append(add_bevel(prism('hub', circle(0, 0, 0.066, 48), 'x', 0.02, 0.060, m['rim']), 0.005, 2))
    parts.append(add_bevel(prism('cap', circle(0, 0, 0.028, 32), 'x', 0.056, 0.072, m['trim']), 0.003, 2))
    for i in range(5):
        a = 2 * math.pi * i / 5
        nut = [(0.048 * math.cos(a) + 0.0085 * math.cos(b), 0.048 * math.sin(a) + 0.0085 * math.sin(b))
               for b in (math.pi / 3 * j for j in range(6))]
        parts.append(prism('nut', nut, 'x', 0.056, 0.074, m['steel']))
    return join([smooth(p) for p in parts], 'WheelMesh')


def build_calipers(m):
    """Jarrusatulat. Etusatulat ovat omia osiaan, koska ne kääntyvät pyörien mukana."""
    rear, front = [], []
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            arc = [(0.178 * math.cos(a), 0.178 * math.sin(a)) for a in (math.radians(20 + 10 * i) for i in range(8))]
            arc += [(0.105 * math.cos(a), 0.105 * math.sin(a)) for a in (math.radians(90 - 10 * i) for i in range(8))]
            shape = [(axle + y, WHEEL_R + z) for y, z in arc]
            x = side * WHEEL_X
            part = smooth(add_bevel(prism('caliper', shape, 'x', x - side * 0.02, x + side * 0.032, m['caliper']), 0.004, 2))
            if axle < 0:
                rear.append(part)
                continue
            part.name = 'CaliperFR' if side > 0 else 'CaliperFL'
            part.data.transform(Matrix.Translation((-x, -axle, -WHEEL_R)))
            part.location = (x, axle, WHEEL_R)
            front.append(part)
    return rear, front


def build_car():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = build_materials()
    rear_calipers, front_calipers = build_calipers(m)
    body = join(build_shell(m) + build_cabin(m) + build_details(m) + rear_calipers, 'Body')
    stripes = build_livery(m)
    livery = join(stripes, 'Livery') if stripes else None
    wheel = build_wheel(m)
    wheels = []
    for name, side, axle in (('WheelFR', 1, AXLE), ('WheelFL', -1, AXLE), ('WheelRR', 1, -AXLE), ('WheelRL', -1, -AXLE)):
        obj = bpy.data.objects.new(name, wheel.data)
        bpy.context.collection.objects.link(obj)
        obj.location = (side * WHEEL_X, axle, WHEEL_R)
        obj.rotation_euler = (0, 0, 0 if side > 0 else math.pi)
        wheels.append(obj)
    bpy.data.objects.remove(wheel)
    return body, livery, wheels, front_calipers


# ---------------------------------------------------------------- vienti ja esikatselu

def use_cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'CUDA'
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == 'CUDA'
        scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
    except (KeyError, TypeError):
        scene.cycles.device = 'CPU'


def bake_shadows(objects):
    """Laskee kontaktivarjot (AO) valmiiksi verteksiväreihin."""
    use_cycles(48)
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new('World')
    scene.world = world
    world.light_settings.distance = 0.35
    scene.render.bake.target = 'VERTEX_COLORS'
    for obj in objects:
        if not obj.data.color_attributes:
            attribute = obj.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
            obj.data.color_attributes.active_color = attribute
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.bake(type='AO')


def export(body, livery, wheels, calipers, path):
    # Raidat liitetään vasta varjojen laskun jälkeen, jotta ne eivät tummenna maalia ympäriltään.
    if livery:
        livery.hide_render = True
    bake_shadows([body, wheels[0], *calipers])
    if livery:
        livery.hide_render = False
        white = livery.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
        for item in white.data:
            item.color = (1, 1, 1, 1)
        join([body, livery], 'Body')
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(path), export_format='GLB', export_yup=True, export_apply=False,
        export_texcoords=False, export_vertex_color='ACTIVE', export_animations=False,
    )


def preview(folder):
    """Studiokuvat mallin vertaamiseen esikuviin."""
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'  # nopea: muotojen tarkistamiseen riittää tämä
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('Studio')
    scene.world = world
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.18, 0.21, 0.25, 1)
    floor = material('floor', (0.12, 0.12, 0.125), 0.45)
    box('floor', (0, 0, -0.01), (60, 60, 0.02), floor)
    for location, size, energy in (((0, 0, 5), 5, 260), ((-6, 5, 3), 3, 240), ((6, -5, 3), 3, 240)):
        light = bpy.data.lights.new('area', 'AREA')
        light.size = size
        light.energy = energy
        obj = bpy.data.objects.new('area', light)
        obj.location = location
        obj.rotation_euler = (Vector((0, 0, 0.5)) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(obj)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.lens = 50
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 960, 560
    views = {'front': (-4.6, 5.6, 1.25), 'rear': (4.4, -5.6, 1.6), 'side': (7.4, 0, 1.0), 'top': (-3.0, 4.6, 4.4)}
    for name in argument('--views', 'front,rear').split(','):
        location = views[name]
        camera.location = location
        camera.rotation_euler = (Vector((0, 0, 0.58)) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(folder), name + '.png')
        bpy.ops.render.render(write_still=True)


def main():
    body, livery, wheels, calipers = build_car()
    print('KOLMIOT', sum(len(p.vertices) - 2 for o in (body, livery) if o for p in o.data.polygons),
          '+ 4 x', sum(len(p.vertices) - 2 for p in wheels[0].data.polygons))
    if argument('--preview'):
        preview(argument('--preview'))
    elif argument('--out'):
        export(body, livery, wheels, calipers, argument('--out'))


main()
