"""Mallintaa pelin auton ja vie sen GLB-tiedostoksi.

blender -b --factory-startup -P tools/blender/car.py -- --out public/models/car.glb
blender -b --factory-startup -P tools/blender/car.py -- --preview kansio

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
    mod = obj.modifiers.new('bool', 'BOOLEAN')
    mod.object = cutter
    mod.operation = operation
    mod.solver = 'EXACT'
    mod.material_mode = 'TRANSFER'
    bpy.context.view_layer.update()
    apply_modifiers(obj)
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

top_z = curve([
    (2.30, 0.61), (2.275, 0.655), (2.2, 0.70), (2.05, 0.735), (1.35, 0.82), (0.8, 0.875), (0, 0.895),
    (-1.35, 0.925), (-1.65, 0.94), (-2.1, 0.95), (-2.25, 0.94), (-2.29, 0.91),
])
half_w = curve([
    (2.30, 0.60), (2.275, 0.70), (2.2, 0.785), (2.05, 0.84), (1.7, 0.868), (1.35, 0.878), (0.8, 0.86), (0, 0.852),
    (-0.8, 0.865), (-1.35, 0.885), (-1.9, 0.872), (-2.15, 0.845), (-2.25, 0.80), (-2.29, 0.73),
])
side_profile = curve([(0, 0.935), (0.2, 0.968), (0.5, 0.996), (0.68, 1.0), (1, 0.968)])
CORNER = 0.07


def side_x(y, z):
    """Korin puolileveys kohdassa y korkeudella z."""
    shoulder = top_z(y) - CORNER
    x = half_w(y) * side_profile((z - BOTTOM) / (shoulder - BOTTOM))
    distance = min(math.hypot(y - AXLE, z - WHEEL_R), math.hypot(y + AXLE, z - WHEEL_R))
    return x + 0.02 * math.exp(-((distance - ARCH_R) / 0.045) ** 2)


def deck_z(x, y):
    """Konepellin ja takaluukun korkeus. Konepellissä on matala korostettu keskiosa."""
    edge = side_x(y, top_z(y) - CORNER) - CORNER
    f = min(abs(x) / edge, 1)
    bulge = 0.0
    if 0.7 < y < 2.15:
        fade = min((2.15 - y) / 0.5, 1)
        bulge = 0.014 * fade * (1 - min(max((abs(x) - 0.4) / 0.06, 0), 1))
    return top_z(y) + 0.028 * (1 - f * f) + bulge


def body_ring(y):
    shoulder = top_z(y) - CORNER
    half = []
    for i in range(17):
        z = BOTTOM + (shoulder - BOTTOM) * i / 16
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


# ---------------------------------------------------------------- ohjaamo

CABIN_BASE, CABIN_TOP = 0.85, 1.295


def cabin_edges(z):
    """Ohjaamon puolileveys, etureuna ja takareuna korkeudella z."""
    t = (z - CABIN_BASE) / (CABIN_TOP - CABIN_BASE)
    arc = math.sin(math.pi * min(max(t, 0), 1))
    return 0.775 - 0.165 * t + 0.02 * arc, 0.95 - 0.80 * t + 0.025 * arc, -1.66 + 0.70 * t - 0.03 * arc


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


# ---------------------------------------------------------------- auton osat

def build_materials():
    return {
        'paint': material('paint', (0.52, 0.55, 0.60), 0.22, 0.55),
        'stripe': material('stripe', (0.008, 0.075, 0.55), 0.28, 0.2),
        'glass': material('glass', (0.006, 0.009, 0.013), 0.05, 0.3),
        'lens': material('lens', (0.8, 0.88, 0.95), 0.04, 0.0, alpha=0.18),
        'trim': material('trim', (0.012, 0.013, 0.015), 0.55),
        'gap': material('gap', (0.004, 0.004, 0.005), 0.9),
        'rubber': material('rubber', (0.012, 0.012, 0.013), 0.85),
        'rim': material('rim', (0.62, 0.36, 0.055), 0.25, 0.85),
        'steel': material('steel', (0.50, 0.52, 0.55), 0.25, 0.95),
        'caliper': material('caliper', (0.45, 0.02, 0.015), 0.4),
        'tail': material('tail', (1.0, 0.012, 0.006), 0.3, emit=0.9),
        'tailDark': material('tailDark', (0.16, 0.004, 0.003), 0.15),
        'head': material('head', (0.85, 0.93, 1.0), 0.2, emit=3.0),
        'amber': material('amber', (0.85, 0.22, 0.01), 0.3, emit=0.4),
        'plate': material('plate', (0.55, 0.57, 0.6), 0.5),
    }


def ends():
    fine = [0, 0.008, 0.016, 0.025, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16]
    middle = [-2.10 + 4.21 * i / 84 for i in range(1, 84)]
    return sorted(set([2.30 - d for d in fine] + [-2.29 + d for d in fine] + [y for y in middle if -2.12 < y < 2.13]))


def body_rings():
    """Korin poikkileikkaukset. Päädyissä on sisäkkäisiä renkaita, jotta varjostus on niissäkin tasainen."""
    rings = [body_ring(y) for y in ends()]

    def cap(ring):
        return [[(x * k, y, 0.55 + (z - 0.55) * k) for x, y, z in ring] for k in (0.94, 0.85, 0.72, 0.58, 0.44, 0.3, 0.15)]
    return cap(rings[0])[::-1] + rings + cap(rings[-1])


def build_shell(m):
    body = loft('Body', body_rings(), m['paint'])
    solid = duplicate(body, 'solid')
    extras = []

    # Pyöräkotelot
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            boolean(body, prism('arch', circle(axle, WHEEL_R, ARCH_R, 72), 'x', side * 0.56, side * 1.2, m['gap']))

    # Ajovalot: syvennys koriin ja kirkas kupu samasta pinnasta
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.40, 0.545), (0.87, 0.575), (0.87, 0.70), (0.42, 0.67))], 0.025)
        boolean(body, prism('light', shape, 'y', 2.03, 2.5, m['trim']))
        lens = duplicate(solid, 'lens')
        lens.data.materials.clear()
        lens.data.materials.append(m['lens'])
        extras.append(boolean(lens, prism('light', shape, 'y', 2.10, 2.5, m['lens']), 'INTERSECT'))
        extras.append(box('housing', (side * 0.60, 2.04, 0.622), (0.44, 0.02, 0.12), m['steel']))
        for x, y in ((0.50, 2.16), (0.665, 2.13)):
            extras.append(prism('ring', circle(side * x, 0.615, 0.049, 32), 'y', 2.03, y, m['steel']))
            extras.append(prism('bulb', circle(side * x, 0.615, 0.039, 32), 'y', 2.03, y + 0.006, m['head']))
        extras.append(box('indicator', (side * 0.775, 2.07, 0.625), (0.05, 0.05, 0.05), m['amber'], 0.008))

    # Maski, alailma-aukko ja sivukanavat
    front_openings = [
        ([(-0.34, 0.565), (0.34, 0.565), (0.35, 0.625), (-0.35, 0.625)], 0.015),
        ([(-0.47, 0.285), (0.47, 0.285), (0.52, 0.465), (-0.52, 0.465)], 0.03),
        ([(0.60, 0.30), (0.75, 0.31), (0.75, 0.42), (0.60, 0.44)], 0.02),
        ([(-0.60, 0.30), (-0.75, 0.31), (-0.75, 0.42), (-0.60, 0.44)], 0.02),
    ]
    for shape, radius in front_openings:
        boolean(body, prism('open', round_poly(shape, radius), 'y', 2.12, 2.5, m['gap']))
    for z in (0.58, 0.595, 0.61):
        extras.append(box('slat', (0, 2.27, z), (0.70, 0.012, 0.005), m['trim']))
    extras.append(box('cooler', (0, 2.15, 0.375), (0.86, 0.04, 0.17), m['steel']))
    for i in range(7):
        extras.append(box('fin', (0, 2.175, 0.30 + i * 0.025), (0.88, 0.012, 0.006), m['gap']))

    # Takavalojen syvennykset
    for side in (-1, 1):
        for x, r in ((0.625, 0.098), (0.385, 0.085)):
            boolean(body, prism('tail', circle(side * x, 0.735, r + 0.01), 'y', -2.6, -2.235, m['gap']))
            for radius, depth, mat in ((r, -2.262, 'tail'), (r * 0.70, -2.266, 'tailDark'), (r * 0.36, -2.27, 'tail')):
                extras.append(prism('tail', circle(side * x, 0.735, radius), 'y', -2.22, depth, m[mat]))
    boolean(body, prism('plate', round_poly([(-0.27, 0.44), (0.27, 0.44), (0.27, 0.585), (-0.27, 0.585)], 0.02),
                        'y', -2.6, -2.268, m['trim']))
    boolean(body, prism('diffuser', round_poly([(-0.52, 0.1), (0.52, 0.1), (0.46, 0.33), (-0.46, 0.33)], 0.03),
                        'y', -2.6, -2.14, m['trim']))
    for x in (-0.36, -0.18, 0.0, 0.18):
        extras.append(box('strake', (x, -2.2, 0.245), (0.012, 0.18, 0.13), m['trim']))

    # Saumat: ovet, konepelti, takaluukku ja puskurit
    g = m['gap']
    for side in (-1, 1):
        door = [(0.66, 0.86), (0.72, 0.72), (0.73, 0.5), (0.70, 0.30), (0.62, 0.262),
                (-0.36, 0.262), (-0.50, 0.32), (-0.60, 0.52), (-0.62, 0.70), (-0.55, 0.86)]
        boolean(body, side_groove(side, door, g))
        boolean(body, side_groove(side, [(1.70, 0.50), (2.02, 0.56)], g))
        boolean(body, side_groove(side, [(-1.71, 0.50), (-1.95, 0.52), (-2.20, 0.52)], g))
        boolean(body, side_groove(side, [(-0.99, 0.275), (-0.7, 0.262), (-0.36, 0.262)], g))
    boolean(body, deck_groove([(-0.735, 0.80), (-0.70, 1.4), (-0.64, 2.12), (-0.40, 2.17), (0, 2.18),
                               (0.40, 2.17), (0.64, 2.12), (0.70, 1.4), (0.735, 0.80)], g))
    boolean(body, deck_groove([(-0.70, -1.62), (-0.70, -2.24)], g))
    boolean(body, deck_groove([(0.70, -1.62), (0.70, -2.24)], g))
    boolean(body, box('trunk', (0, -2.30, 0.862), (1.44, 0.05, 0.007), g))

    boolean(body, box('bumper', (0, -2.30, 0.612), (1.60, 0.05, 0.007), g))

    # Pohja tummaksi
    body.data.materials.append(m['trim']) if m['trim'].name not in body.data.materials else None
    dark = body.data.materials.find(m['trim'].name)
    for poly in body.data.polygons:
        if poly.normal.z < -0.9 and poly.center.z < BOTTOM + 0.01:
            poly.material_index = dark

    bpy.data.objects.remove(solid)
    return [smooth(body)] + [smooth(e) for e in extras]


def build_cabin(m):
    shell = cabin('Cabin', 0, m['paint'])
    glass = cabin('Glass', 0.012, m['glass'])

    def edge(z, which, offset):
        return cabin_edges(z)[which] + offset

    low, high = 0.935, 1.272
    side_front = [(edge(low, 1, -0.20), low), (edge(1.1, 1, -0.19), 1.1), (edge(high, 1, -0.19), high),
                  (-0.42, high), (-0.42, low)]
    side_rear = [(-0.49, low), (-0.49, high), (edge(high, 2, 0.26), high), (edge(low, 2, 0.36), low)]
    for shape in (side_front, side_rear):
        boolean(shell, prism('window', round_poly(shape, 0.03), 'x', -1, 1, m['gap']))

    def screen(bottom, margin):
        right = [(edge(z, 0, -margin), z) for z in (bottom, 1.1, high + 0.004)]
        return round_poly(right + [(-x, z) for x, z in reversed(right)], 0.035)
    boolean(shell, prism('screen', screen(0.88, 0.07), 'y', 0.05, 1.3, m['gap']))
    boolean(shell, prism('screen', screen(0.955, 0.10), 'y', -2.2, -0.86, m['gap']))
    return [smooth(shell), smooth(glass)]


def build_details(m):
    parts = []
    # Etulippa ja helmat seuraavat korin muotoa
    ys = [1.76 + 0.02 * i for i in range(26)] + [2.275, 2.29, 2.30]
    outline = [(half_w(y) * 0.955 + 0.022, y + 0.03 * (y - 1.76) / 0.54) for y in ys]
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
                       'y', 0.50, 0.60, m['paint'])
        mirror.data.transform(Matrix.Diagonal((side, 1, 1, 1)))
        fix_normals(mirror)
        parts.append(add_bevel(mirror, 0.022, 4))
        parts.append(box('mirrorGlass', (side * 0.893, 0.499, 1.0), (0.145, 0.004, 0.07), m['glass']))
        parts.append(box('mirrorArm', (side * 0.77, 0.565, 0.945), (0.12, 0.05, 0.028), m['trim'], 0.006))

        # Ovenkahva ja sivuvilkku
        x = side_x(-0.42, 0.735)
        parts.append(box('handle', (side * (x + 0.006), -0.42, 0.735), (0.022, 0.16, 0.026), m['paint'], 0.008))
        parts.append(box('handleGap', (side * (x - 0.004), -0.42, 0.722), (0.012, 0.13, 0.04), m['gap']))
        parts.append(box('repeater', (side * side_x(0.86, 0.66), 0.86, 0.66), (0.012, 0.07, 0.022), m['amber'], 0.004))

        # Pyyhin
        wiper = box('wiper', (0, 0, 0), (0.50, 0.012, 0.01), m['trim'])
        wiper.data.transform(Matrix.Rotation(-0.06, 4, 'Z'))
        wiper.data.transform(Matrix.Translation((side * 0.27 - 0.03, 0.83, 0.935)))
        parts.append(wiper)

        # Takasiiven jalka ja päätylevy
        foot = [(-1.90, 0.93), (-2.10, 0.93), (-2.17, 1.12), (-2.03, 1.12)]
        parts.append(add_bevel(prism('foot', foot, 'x', side * 0.55, side * 0.585, m['paint']), 0.006))
        plate = round_poly([(-1.93, 1.085), (-2.26, 1.10), (-2.27, 1.20), (-1.98, 1.155)], 0.02)
        parts.append(add_bevel(prism('endplate', plate, 'x', side * 0.765, side * 0.783, m['paint']), 0.004))

    # Siipi
    blade = []
    for i in range(13):
        t = i / 12
        blade.append((-1.96 - 0.27 * t, 1.118 + 0.035 * t + 0.022 * math.sin(math.pi * t ** 0.7)))
    for i in range(12, -1, -1):
        t = i / 12
        blade.append((-1.96 - 0.27 * t, 1.112 + 0.035 * t))
    parts.append(prism('blade', blade, 'x', -0.768, 0.768, m['paint']))

    # Pakoputki
    pipe = lathe_x('exhaust', [(0.045, 0.0), (0.048, 0.20), (0.056, 0.205), (0.058, 0.195), (0.058, 0.0)], m['steel'], 40)
    pipe.data.transform(Matrix.Translation((0.40, -2.14, 0.262))
                        @ Matrix.Rotation(-math.pi / 2, 4, 'Z'))
    parts.append(pipe)
    parts.append(prism('pipeDark', circle(0.40, 0.262, 0.045, 32), 'y', -2.2, -2.26, m['gap']))

    # Rekisterikilpi
    parts.append(box('plate', (0, -2.272, 0.512), (0.46, 0.008, 0.11), m['plate'], 0.003))
    text = bpy.data.curves.new('plateText', 'FONT')
    text.body = 'DRIFT-1'
    text.size = 0.095
    text.align_x = text.align_y = 'CENTER'
    text.resolution_u = 2
    label = bpy.data.objects.new('plateText', text)
    bpy.context.collection.objects.link(label)
    label.rotation_euler = (math.pi / 2, 0, 0)
    label.location = (0, -2.2775, 0.512)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(label.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mesh.transform(label.matrix_world)
    mesh.materials.clear()
    mesh.materials.append(m['gap'])
    bpy.data.objects.remove(label)
    label = bpy.data.objects.new('plateLabel', mesh)
    bpy.context.collection.objects.link(label)
    parts.append(label)
    return [smooth(p) for p in parts]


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

    for side in (-1, 1):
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

        lo, hi = 0.10, 0.33
        for y0, y1 in ((2.165, 0.86), (-1.70, -2.22)):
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
    parts.append(prism('back', circle(0, 0, 0.203, 48), 'x', -0.06, -0.05, m['gap']))
    parts.append(add_bevel(prism('disc', circle(0, 0, 0.168, 64), 'x', -0.012, 0.012, m['steel']), 0.003, 2))
    parts.append(add_bevel(prism('bell', circle(0, 0, 0.09, 48), 'x', 0.0, 0.03, m['gap']), 0.004, 2))

    # Kuusi puolaa, jotka kaartuvat navasta vanteen reunaan
    spokes = []
    for i in range(6):
        rings = []
        for k in range(9):
            t = k / 8
            radius = 0.035 + 0.178 * t
            half = 0.027 + 0.004 * (1 - t) + 0.009 * max(0, t - 0.7) / 0.3
            face = 0.066 + 0.036 * t ** 1.5
            back = face - 0.034 + 0.008 * t
            rings.append([(back, radius, -half), (face, radius, -half), (face, radius, half), (back, radius, half)])
        spoke = loft('spoke', rings, m['rim'])
        spoke.data.transform(Matrix.Rotation(i * math.pi / 3, 4, 'X'))
        spokes.append(add_bevel(spoke, 0.0045, 2))
    parts += spokes
    parts.append(add_bevel(prism('hub', circle(0, 0, 0.066, 48), 'x', 0.03, 0.074, m['rim']), 0.005, 2))
    parts.append(add_bevel(prism('cap', circle(0, 0, 0.028, 32), 'x', 0.07, 0.084, m['trim']), 0.003, 2))
    for i in range(5):
        a = 2 * math.pi * i / 5
        nut = [(0.048 * math.cos(a) + 0.0085 * math.cos(b), 0.048 * math.sin(a) + 0.0085 * math.sin(b))
               for b in (math.pi / 3 * j for j in range(6))]
        parts.append(prism('nut', nut, 'x', 0.07, 0.088, m['steel']))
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
    livery = join(build_livery(m), 'Livery')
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
    livery.hide_render = True
    bake_shadows([body, wheels[0], *calipers])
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
    use_cycles(40)
    scene = bpy.context.scene
    scene.cycles.use_denoising = True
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
    for name, location in views.items():
        camera.location = location
        camera.rotation_euler = (Vector((0, 0, 0.58)) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(folder), name + '.png')
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    body, livery, wheels, calipers = build_car()
    print('KOLMIOT', sum(len(p.vertices) - 2 for o in (body, livery) for p in o.data.polygons),
          '+ 4 x', sum(len(p.vertices) - 2 for p in wheels[0].data.polygons))
    if '--preview' in args:
        preview(args[args.index('--preview') + 1])
    elif '--out' in args:
        export(body, livery, wheels, calipers, args[args.index('--out') + 1])


main()
