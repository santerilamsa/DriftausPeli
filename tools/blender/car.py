"""Mallintaa pelin autot ja vie ne GLB-tiedostoiksi.

blender -b --factory-startup -P tools/blender/car.py -- --car viima --out public/models/car.glb
blender -b --factory-startup -P tools/blender/car.py -- --car viima --preview kansio [--views front,rear,side,top]

Autot ovat viima (Nissan Skyline GT-R R34), varjo (Mazda RX-7), supra (Toyota Supra A80) ja bmw (BMW 2002 Turbo).
Akseliväli ja renkaat ovat kaikissa samat, koska ajomalli on yhteinen.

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
        paint=(0.52, 0.545, 0.58), metal=0.55, accent=(0.008, 0.075, 0.55), rim=(0.62, 0.36, 0.055),
        spokes=(6, 0.027), lights='round', tail='round', spoiler='wing', livery='slashes', exhausts=(0.40,),
        plate='DRIFT-1', flare=0.05, crease=0.015, badge=('GT-R', 0.045, 0.17, 0.80), skirt='paint',
        nose=dict(plan=0.17, power=2.6, lean=[(0.2, 0.045), (0.34, 0.0), (0.52, 0.0), (0.60, 0.035), (0.70, 0.085), (0.78, 0.15)]),
        tail_end=dict(plan=0.10, power=3.0, lean=[(0.2, 0.03), (0.30, 0.03), (0.42, 0.0), (0.59, 0.0), (0.63, 0.045), (0.88, 0.055), (0.95, 0.04)]),
        crown=0.030, right_hand=True, interior=(0.045, 0.047, 0.052), rim_r=0.252,
    ),
    # Matala ja pyöreälinjainen japanilaiscoupé leveällä korisarjalla
    'varjo': dict(
        top=[(2.30, 0.50), (2.28, 0.545), (2.2, 0.595), (2.05, 0.645), (1.7, 0.735), (1.35, 0.795), (0.8, 0.845), (0, 0.87),
             (-0.8, 0.90), (-1.35, 0.93), (-1.75, 0.92), (-2.1, 0.885), (-2.24, 0.855), (-2.29, 0.81)],
        width=[(2.30, 0.50), (2.28, 0.60), (2.2, 0.70), (2.05, 0.79), (1.7, 0.862), (1.35, 0.885), (0.8, 0.862),
               (0, 0.828), (-0.8, 0.862), (-1.35, 0.903), (-1.9, 0.878), (-2.12, 0.835), (-2.24, 0.775), (-2.29, 0.70)],
        profile=[(0, 0.915), (0.2, 0.952), (0.5, 0.992), (0.66, 1.0), (1, 0.935)],
        corner=0.115, bulge=(0.012, 0.36),
        cabin=dict(top=1.205, width=0.755, taper=0.20, front=0.80, front_rake=0.80, rear=-1.90, rear_rake=1.02, rear_arc=0.075),
        belt=0.925, rear_glass=0.965, pillar=-0.52, quarter=(0.20, 0.72), door_shift=-0.06,
        paint=(0.0075, 0.008, 0.0095), metal=0.35, accent=(0.012, 0.012, 0.013), rim=(0.022, 0.023, 0.025),
        spokes=(5, 0.0125), split=0.034, lights='slim', tail='ovals', spoiler='swan', livery='plain', exhausts=(0.36,),
        plate='DRIFT-4', flare=0.052, crease=0.004, badge=('RX-7', 0.036, 0.47, 0.80), skirt='paint',
        nose=dict(plan=0.27, power=2.2, lean=[(0.2, 0.05), (0.30, 0.0), (0.40, 0.012), (0.50, 0.06), (0.62, 0.14)]),
        tail_end=dict(plan=0.17, power=2.4, lean=[(0.2, 0.11), (0.45, 0.02), (0.58, 0.0), (0.72, 0.012), (0.88, 0.06)]),
        crown=0.024, right_hand=True, interior=(0.045, 0.045, 0.048), rim_r=0.254,
    ),
    # Pyöreä 90-luvun coupé: iso kilpasiipi, musta konepelti ja leveät lokasuojat
    'supra': dict(
        top=[(2.30, 0.555), (2.28, 0.605), (2.2, 0.665), (2.05, 0.722), (1.7, 0.790), (1.35, 0.835), (0.8, 0.880), (0, 0.900),
             (-0.8, 0.925), (-1.35, 0.955), (-1.75, 0.960), (-2.1, 0.945), (-2.24, 0.920), (-2.29, 0.875)],
        width=[(2.30, 0.56), (2.28, 0.66), (2.2, 0.745), (2.05, 0.815), (1.7, 0.872), (1.35, 0.888), (0.8, 0.858),
               (0, 0.838), (-0.8, 0.868), (-1.35, 0.908), (-1.9, 0.886), (-2.12, 0.850), (-2.24, 0.800), (-2.29, 0.73)],
        profile=[(0, 0.925), (0.2, 0.958), (0.5, 0.994), (0.66, 1.0), (1, 0.945)],
        corner=0.105, bulge=(0.014, 0.30),
        cabin=dict(top=1.215, width=0.765, taper=0.195, front=0.78, front_rake=0.78, rear=-2.27, rear_rake=1.33, rear_arc=0.085),
        belt=0.945, rear_glass=0.995, lid=-1.88, pillar=-0.50, quarter=(0.17, 0.80), door_shift=-0.03,
        paint=(0.47, 0.012, 0.009), metal=0.12, accent=(0.010, 0.0105, 0.012), rim=(0.25, 0.120, 0.046),
        spokes=(6, 0.0245), dish=0.036, spoke_shape=lambda t: 1.35 - 0.55 * t + 1.1 * max(0, t - 0.62) ** 1.5 / 0.234, rim_bolts=16, rim_lip='rim',
        lens=(0.30, 0.33, 0.36),
        lights='drops', tail='quads', spoiler='gt', livery='plain', exhausts=(-0.43,), exhaust_size=1.28,
        plate='DRIFT-3', flare=0.050, flare_reach=0.21, crease=0.005, badge=('SUPRA', 0.036, 0.52, 0.842), skirt='trim',
        plate_shift=0.090, bumper_seam=0.505, brake='lid',
        hood=[(0.735, 0.59), (0.715, 1.30), (0.665, 1.80), (0.58, 2.02), (0.42, 2.13), (0.20, 2.17), (0, 2.18)],
        nose=dict(plan=0.24, power=2.3, lean=[(0.2, 0.035), (0.30, 0.0), (0.46, 0.0), (0.56, 0.030), (0.72, 0.11)]),
        tail_end=dict(plan=0.17, power=2.5, lean=[(0.2, 0.10), (0.40, 0.004), (0.50, 0.0), (0.56, 0.026), (0.80, 0.030), (0.92, 0.072)]),
        crown=0.028, right_hand=True, interior=(0.045, 0.045, 0.048), rim_r=0.254,
    ),
    # Pieni kulmikas 70-luvun kaksiovinen. Mitat ovat oikean auton 4,22 x 1,62 x 1,41 m suurennettuna pelin
    # akseliväliin (2,50 -> 2,70 m), mutta ylitykset ovat lyhyet, joten auto on muita lyhyempi ja korkeampi.
    'bmw': dict(
        front=2.11, cap=0.655,
        top=[(2.11, 0.838), (2.07, 0.850), (1.95, 0.862), (1.35, 0.888), (0.8, 0.905), (0, 0.915),
             (-1.35, 0.915), (-1.8, 0.905), (-2.15, 0.888), (-2.25, 0.880), (-2.29, 0.868)],
        width=[(2.11, 0.765), (2.095, 0.792), (2.06, 0.814), (1.98, 0.826), (1.35, 0.836), (0, 0.840),
               (-1.35, 0.836), (-2.0, 0.824), (-2.18, 0.812), (-2.25, 0.794), (-2.274, 0.778), (-2.284, 0.764), (-2.29, 0.742)],
        profile=[(0, 0.945), (0.25, 0.978), (0.6, 1.0), (0.85, 0.996), (1, 0.985)],
        corner=0.040, bulge=(0.0, 0.42),
        cabin=dict(top=1.398, width=0.755, taper=0.150, front=0.745, front_rake=0.425, rear=-1.60, rear_rake=0.465, rear_arc=0.045),
        belt=0.957, rear_glass=0.975, pillar=-0.53, quarter=(0.155, 0.34), quarter_kink=(1.05, 0.185), a_pillar=0.115, door_shift=0.0,
        door=[(0.665, 0.866), (0.705, 0.74), (0.715, 0.50), (0.69, 0.32), (0.62, 0.268), (-0.45, 0.268), (-0.54, 0.32), (-0.575, 0.50), (-0.575, 0.866)],
        paint=(0.80, 0.80, 0.785), metal=0.0, rim=(0.56, 0.575, 0.60), caliper=(0.05, 0.052, 0.055),
        accent=(1.0, 1.0, 1.0), stripes=[(0.035, 0.235, 0.62), (0.045, 0.030, 0.215), (0.62, 0.018, 0.022)],
        spokes=(8, 0.0255), dish=0.040, spoke_shape=lambda t: 1.25 - 0.45 * t + 1.0 * max(0, t - 0.66) ** 1.5 / 0.2, rim_bolts=16,
        kit='classic', spoiler='rubber', livery='motorsport', exhausts=(-0.44,),
        flare=0.0, crease=0.004, window_trim='steel',
        nose=dict(start=1.80, end=2.11, plan=0.035, power=2.4, lean=[(0.2, 0.075), (0.48, 0.055), (0.60, 0.028), (0.80, 0.0), (0.86, 0.004)]),
        tail_end=dict(start=1.80, plan=0.045, power=2.6, lean=[(0.2, 0.050), (0.42, 0.020), (0.56, 0.0), (0.74, 0.006), (0.86, 0.030)]),
        crown=0.034, right_hand=False, interior=(0.030, 0.030, 0.032), rim_r=0.240,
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


def lathe_y(name, cx, cz, profile, mat, segments=28):
    """Pyöräyttää profiilin (säde, y) pisteen (cx, cz) kautta kulkevan y-akselin ympäri."""
    rings = [[(cx + r * math.cos(2 * math.pi * i / segments), y, cz + r * math.sin(2 * math.pi * i / segments))
              for i in range(segments)] for r, y in profile]
    return loft(name, rings, mat, caps=False)


def lamp(cx, cz, r, y, depth, m, bulb=0.55, cover=True):
    """Pyöreä ajovalo: kehys, kovera heijastin, polttimo pohjalla ja kupera lasi."""
    parts = [
        lathe_y('bezel', cx, cz, [(r * 1.06, y - depth), (r * 1.10, y), (r * 1.02, y + 0.006), (r * 0.95, y - 0.004)], m['steel']),
        lathe_y('bowl', cx, cz, [(r * 0.95, y - 0.004), (r * 0.84, y - depth * 0.55), (r * bulb, y - depth)], m['steel']),
        lathe_y('bulb', cx, cz, [(r * bulb, y - depth), (r * bulb * 0.8, y - depth + 0.012), (0.002, y - depth + 0.019)], m['head']),
    ]
    if cover:
        parts.append(lathe_y('cover', cx, cz, [(r * 0.96, y - 0.002), (r * 0.65, y + 0.009), (0.002, y + 0.014)], m['lens']))
    return parts


def across(outline, n=14):
    """Peilaa puolikkaan ääriviivan ja lisää väliin pisteitä, jotta leveä osa voi kaartua."""
    x, y = outline[-1]
    return outline + [(x - 2 * x * i / n, y) for i in range(1, n)] + [(-a, b) for a, b in reversed(outline)]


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


def warp(x, y, z):
    """Muotoilee keulan, perän ja katon. Kaikki osat rakennetaan suoraan koriin ja taivutetaan samalla säännöllä,
    joten valot, puskurit ja saumat seuraavat kaarevaa pintaa."""
    end, lean = (STYLE['nose'], NOSE_LEAN) if y > 0 else (STYLE['tail_end'], TAIL_LEAN)
    start = end.get('start', 1.76)
    if abs(y) > start:
        points = end['lean']
        inward = end['plan'] * min(abs(x) / 0.86, 1.15) ** end['power'] + lean(min(max(z, points[0][0]), points[-1][0]))
        y -= math.copysign(inward * ramp(abs(y), start, end.get('end', 2.30)), y)
    if z > 1.0:
        front, rear = CABIN['front'] - CABIN['front_rake'], CABIN['rear'] + CABIN['rear_rake']
        reach = min(abs(y - (front + rear) / 2 - 0.12) / ((front - rear) / 2), 1.5)
        z -= STYLE['crown'] * ramp(z, 1.0, CABIN['top']) * reach ** 2
    return x, y, z


def smooth(obj, angle=32):
    if not obj.get('straight'):
        for vert in obj.data.vertices:
            vert.co = warp(*vert.co)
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

NOSE = STYLE.get('front', 2.30)  # keulan kärki
top_z = curve(STYLE['top'])
half_w = curve(STYLE['width'])
side_profile = curve(STYLE['profile'])
CORNER = STYLE['corner']
SIDE_ROWS = 24
CREASE = 18 / SIDE_ROWS  # kylkilinjan korkeus osuu pisteriviin, joten taite pysyy terävänä
BULGE, BULGE_WIDTH = STYLE['bulge']
NOSE_LEAN = curve(STYLE['nose']['lean'])
TAIL_LEAN = curve(STYLE['tail_end']['lean'])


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
    x += STYLE['flare'] * (1 - ramp(distance, 0.055, STYLE.get('flare_reach', 0.15)))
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
LID = STYLE.get('lid', CABIN['rear'] + 0.04)  # takaluukun etureuna
# Konepellin sauman oikea puolikas (x, y) tuulilasilta keulaan
HOOD = STYLE.get('hood', [(0.735, 0.80 + COWL), (0.70, 1.4), (0.64, 2.12), (0.40, 2.17), (0, 2.18)])


def cabin_edges(z):
    """Ohjaamon puolileveys, etureuna ja takareuna korkeudella z."""
    t = (z - CABIN_BASE) / (CABIN_TOP - CABIN_BASE)
    arc = math.sin(math.pi * min(max(t, 0), 1))
    return (CABIN['width'] - CABIN['taper'] * t + 0.02 * arc, CABIN['front'] - CABIN['front_rake'] * t + 0.025 * arc,
            CABIN['rear'] + CABIN['rear_rake'] * t - CABIN.get('rear_arc', 0.03) * arc)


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


def cabin(name, inset, mat, below=0.0):
    rings = []
    for i in range(15):
        z = CABIN_BASE + (CABIN_TOP - CABIN_BASE) * i / 14
        w, front, rear = cabin_edges(z)
        rings.append(cabin_ring(w - inset, front - inset, rear + inset, z - (below if i == 0 else 0), 0.12 - inset))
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
        'glass': material('glass', (0.006, 0.009, 0.012), 0.05, 0.0, alpha=0.5),
        'lens': material('lens', STYLE.get('lens', (0.8, 0.88, 0.95)), 0.04, 0.0, alpha=0.18),
        'trim': material('trim', (0.012, 0.013, 0.015), 0.55),
        'gap': material('gap', (0.004, 0.004, 0.005), 0.9),
        'rubber': material('rubber', (0.012, 0.012, 0.013), 0.85),
        'rim': material('rim', STYLE['rim'], 0.25, 0.85),
        'steel': material('steel', (0.50, 0.52, 0.55), 0.25, 0.95),
        'caliper': material('caliper', STYLE.get('caliper', (0.45, 0.02, 0.015)), 0.4),
        'tail': material('tail', (1.0, 0.012, 0.006), 0.3, emit=0.9),
        'tailDark': material('tailDark', (0.16, 0.004, 0.003), 0.15),
        'head': material('head', (0.85, 0.93, 1.0), 0.2, emit=3.0),
        'amber': material('amber', (0.85, 0.22, 0.01), 0.3, emit=0.4),
        'plate': material('plate', (0.55, 0.57, 0.6), 0.5),
        'interior': material('interior', STYLE['interior'], 0.8),
    }


def ends():
    fine = [0, 0.008, 0.016, 0.025, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16]
    middle = [-2.10 + 4.21 * i / 120 for i in range(1, 120)]
    middle = [y for i, y in enumerate(middle) if i % 2 or abs(y) > 0.70]  # suora kylki pärjää harvemmalla
    return sorted(set([NOSE - d for d in fine] + [-2.29 + d for d in fine] + [y for y in middle if -2.12 < y < NOSE - 0.17]))


def body_rings():
    """Korin poikkileikkaukset. Päädyissä on sisäkkäisiä renkaita, jotta varjostus on niissäkin tasainen."""
    rings = [body_ring(y) for y in ends()]
    middle = STYLE.get('cap', 0.55)  # sisin rengas jää kilven taakse, jottei sen varjo leviä paneeliin

    def cap(ring):
        return [[(x * k, y, middle + (z - middle) * k) for x, y, z in ring] for k in (0.94, 0.85, 0.72, 0.58, 0.44, 0.3, 0.15)]
    return cap(rings[0])[::-1] + rings + cap(rings[-1])


def round_front(body, solid, m):
    """Pyöreät ajovalot kirkkaan kuvun takana, kapea maski ja sivukanavat."""
    extras = []
    # Ajovalot: syvennys koriin ja kirkas kupu samasta pinnasta
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.40, 0.585), (0.60, 0.558), (0.88, 0.575), (0.88, 0.722), (0.46, 0.690))], 0.022)
        boolean(body, prism('light', shape, 'y', 2.00, 2.5, m['trim']))
        lens = duplicate(solid, 'lens')
        lens.data.materials.clear()
        lens.data.materials.append(m['lens'])
        extras.append(boolean(lens, prism('light', shape, 'y', 2.03, 2.5, m['lens']), 'INTERSECT'))
        for x, y, r in ((0.525, 2.19, 0.047), (0.665, 2.17, 0.054)):
            extras += lamp(side * x, 0.632, r, y, 0.028, m, 0.74, cover=False)
        extras.append(box('indicator', (side * 0.775, 2.05, 0.640), (0.06, 0.05, 0.07), m['amber'], 0.010))
        extras.append(box('housing', (side * 0.60, 2.08, 0.576), (0.34, 0.12, 0.008), m['steel']))

    # Maski, alailma-aukko ja sivukanavat
    front_openings = [
        ([(-0.36, 0.590), (0.36, 0.590), (0.38, 0.655), (-0.38, 0.655)], 0.012),
        ([(-0.54, 0.265), (0.54, 0.265), (0.56, 0.50), (-0.56, 0.50)], 0.03),
        ([(0.63, 0.31), (0.76, 0.32), (0.76, 0.40), (0.64, 0.42)], 0.02),
        ([(-0.63, 0.31), (-0.76, 0.32), (-0.76, 0.40), (-0.64, 0.42)], 0.02),
    ]
    for shape, radius in front_openings:
        boolean(body, prism('open', round_poly(shape, radius), 'y', 2.12, 2.5, m['gap']))
    for z in (0.606, 0.622, 0.638):
        extras.append(box('slat', (0, 2.27, z), (0.70, 0.012, 0.005), m['trim']))
    extras.append(box('cooler', (0, 2.15, 0.385), (0.96, 0.04, 0.22), m['steel']))
    for i in range(9):
        extras.append(box('fin', (0, 2.175, 0.285 + i * 0.025), (1.02, 0.012, 0.006), m['gap']))
    for x in (-0.30, 0.30):
        extras.append(box('stay', (x, 2.215, 0.385), (0.018, 0.05, 0.25), m['trim'], 0.004))
    return extras


def round_tail(body, solid, m):
    """Neljä pyöreää takavaloa."""
    extras = []
    # Takavalojen syvennykset
    for side in (-1, 1):
        for x, r in ((0.625, 0.104), (0.395, 0.080)):
            boolean(body, prism('tail', circle(side * x, 0.735, r + 0.01), 'y', -2.6, -2.235, m['gap']))
            extras.append(lathe_y('tail', side * x, 0.735, [(r, -2.225), (r, -2.268), (r * 0.94, -2.276), (r * 0.72, -2.272),
                                                            (r * 0.68, -2.250)], m['tail'], 40))
            extras.append(lathe_y('tailDark', side * x, 0.735, [(r * 0.69, -2.252), (r * 0.40, -2.244)], m['tailDark'], 40))
            extras.append(lathe_y('tail', side * x, 0.735, [(r * 0.40, -2.242), (r * 0.38, -2.264), (r * 0.2, -2.272), (0.002, -2.274)],
                                  m['tail']))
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
        for x, y, r in ((0.555, 2.175, 0.036), (0.665, 2.135, 0.040)):
            extras += lamp(side * x, 0.508, r, y, 0.026, m, 0.76, cover=False)
        extras.append(box('indicator', (side * 0.77, 2.05, 0.520), (0.06, 0.04, 0.04), m['amber'], 0.008))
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
            extras.append(lathe_y('tail', side * x, 0.695, [(0.049, -2.215), (0.048, -2.250), (0.043, -2.257), (0.032, -2.254),
                                                            (0.030, -2.238)], m[mat]))
            extras.append(lathe_y('tailCore', side * x, 0.695, [(0.031, -2.240), (0.012, -2.234), (0.002, -2.234)], m['tailDark'], 20))
    return extras


def drop_front(body, solid, m):
    """Pyöreät ajovalot tummissa soikeissa umpioissa, joiden kirkas kupu nousee lokasuojan päälle. Alla iso ilma-aukko."""
    extras = []
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.385, 0.572), (0.60, 0.540), (0.785, 0.575), (0.800, 0.700), (0.70, 0.742), (0.43, 0.672))], 0.060, 8)
        boolean(body, prism('light', shape, 'y', 1.90, 2.5, m['trim']))
        lens = duplicate(solid, 'lens')
        lens.data.materials.clear()
        lens.data.materials.append(m['lens'])
        extras.append(boolean(lens, prism('light', shape, 'y', 1.94, 2.5, m['lens']), 'INTERSECT'))
        for x, y, z, r in ((0.487, 2.205, 0.609, 0.043), (0.612, 2.150, 0.628, 0.058)):
            extras += lamp(side * x, z, r, y, 0.034, m, 0.70, cover=False)
        extras += [lathe_y('indicator', side * 0.724, 0.646, [(0.036, 2.02), (0.036, 2.080), (0.026, 2.090), (0.002, 2.094)], m['amber'], 20)]
    for shape, radius in (([(-0.43, 0.235), (0.43, 0.235), (0.47, 0.455), (-0.47, 0.455)], 0.05),
                          ([(0.56, 0.255), (0.75, 0.265), (0.75, 0.40), (0.60, 0.435)], 0.03),
                          ([(-0.56, 0.255), (-0.75, 0.265), (-0.75, 0.40), (-0.60, 0.435)], 0.03)):
        boolean(body, prism('open', round_poly(shape, radius), 'y', 2.06, 2.5, m['gap']))
    extras.append(box('cooler', (0, 2.10, 0.345), (0.86, 0.03, 0.17), m['steel']))
    for i in range(8):
        extras.append(box('fin', (0, 2.12, 0.265 + i * 0.022), (0.90, 0.012, 0.006), m['gap']))
    extras.append(box('mouthBar', (0, 2.215, 0.345), (0.90, 0.02, 0.014), m['trim'], 0.004))
    return extras


def quad_tail(body, solid, m):
    """Neljä pyöreää valoa rivissä tummassa umpiossa kiiltävän kuvun takana."""
    extras = []
    for side in (-1, 1):
        shape = round_poly([(side * x, z) for x, z in ((0.318, 0.668), (0.74, 0.655), (0.792, 0.690), (0.797, 0.790), (0.76, 0.812), (0.335, 0.808))], 0.045, 8)
        boolean(body, prism('tail', shape, 'y', -2.6, -2.20, m['gap']))
        cover = duplicate(solid, 'cover')
        cover.data.materials.clear()
        cover.data.materials.append(m['lens'])
        extras.append(boolean(cover, prism('tail', shape, 'y', -2.6, -2.215, m['lens']), 'INTERSECT'))
        for x, r, mat in ((0.718, 0.059, 'tail'), (0.592, 0.059, 'tail'), (0.472, 0.053, 'tail'), (0.373, 0.038, 'plate')):
            z = 0.733
            extras.append(lathe_y('tailRing', side * x, z, [(r + 0.006, -2.20), (r + 0.006, -2.252), (r, -2.256), (r - 0.002, -2.246)], m['trim'], 24))
            extras.append(lathe_y('tail', side * x, z, [(r, -2.246), (r * 0.80, -2.255), (r * 0.60, -2.250)], m[mat], 24))
            core = 'tailDark' if mat == 'tail' else 'steel'
            extras.append(lathe_y('tailCore', side * x, z, [(r * 0.61, -2.250), (r * 0.42, -2.244)], m[core], 24))
            extras.append(lathe_y('tail', side * x, z, [(r * 0.42, -2.244), (r * 0.25, -2.254), (0.002, -2.257)], m[mat], 16))
    return extras


FRONTS = {'slim': slim_front, 'round': round_front, 'drops': drop_front}
TAILS = {'ovals': oval_tail, 'round': round_tail, 'quads': quad_tail}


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
    # Ohjaamon tila korin sisällä
    wide, ahead = CABIN['width'] - 0.05, CABIN['front'] - 0.34
    boolean(body, prism('tub', [(-wide, -0.95), (wide, -0.95), (wide, ahead), (-wide, ahead)], 'z', 0.40, 1.2, m['interior']))
    shift = STYLE.get('plate_shift', 0)
    boolean(body, prism('plate', round_poly([(-0.27, 0.44 + shift), (0.27, 0.44 + shift), (0.27, 0.585 + shift), (-0.27, 0.585 + shift)], 0.02),
                        'y', -2.6, -2.268, m['trim']))
    boolean(body, prism('diffuser', round_poly([(-0.52, 0.1), (0.52, 0.1), (0.46, 0.33), (-0.46, 0.33)], 0.03),
                        'y', -2.6, -2.14, m['trim']))
    away = -math.copysign(1, STYLE['exhausts'][0])  # evät väistävät pakoputkea
    for x in (0.36, 0.18, 0.0, -0.18):
        extras.append(box('strake', (away * x, -2.2, 0.245), (0.012, 0.18, 0.13), m['trim']))

    # Saumat: ovet, konepelti, takaluukku ja puskurit
    g = m['gap']
    for side in (-1, 1):
        front, rear = COWL * 0.8, DOOR * 0.8
        door = [(0.66 + front, 0.86), (0.72 + front, 0.72), (0.73 + front, 0.5), (0.70 + front, 0.30),
                (0.62 + front, 0.262), (-0.36 + rear, 0.262), (-0.50 + rear, 0.32), (-0.60 + rear, 0.52),
                (-0.62 + rear, 0.70), (-0.55 + rear, 0.86)]
        boolean(body, side_groove(side, door, g))
        boolean(body, side_groove(side, [(1.70, 0.50), (2.02, 0.56)], g))
        boolean(body, side_groove(side, [(-1.71, 0.50), (-1.95, 0.52), (-2.20, 0.52)], g))
        boolean(body, side_groove(side, [(-0.99, 0.275), (-0.7, 0.262), (-0.36 + rear, 0.262)], g))
    boolean(body, deck_groove([(-x, y) for x, y in HOOD] + HOOD[-2::-1], g))
    boolean(body, deck_groove([(-0.70, LID), (-0.70, -2.24)], g))
    boolean(body, deck_groove([(0.70, LID), (0.70, -2.24)], g))
    if top_z(-2.27) > 0.85:  # matalan perän takaluukku päättyy valopaneeliin
        boolean(body, box('trunk', (0, -2.30, 0.862), (1.44, 0.05, 0.007), g))

    boolean(body, box('bumper', (0, -2.30, STYLE.get('bumper_seam', 0.612)), (1.60, 0.05, 0.007), g))

    # Pohja tummaksi
    body.data.materials.append(m['trim']) if m['trim'].name not in body.data.materials else None
    dark = body.data.materials.find(m['trim'].name)
    for poly in body.data.polygons:
        if poly.normal.z < -0.9 and poly.center.z < BOTTOM + 0.01:
            poly.material_index = dark
    bpy.data.objects.remove(solid)
    return [smooth(body)] + [smooth(e) for e in extras]


def drop_faces(obj, faces):
    import bmesh
    drop = {f.index for f in faces}
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in drop], context='FACES')
    bm.to_mesh(obj.data)
    bm.free()


def build_interior(m):
    """Istuimet, kojelauta, ratti ja hattuhylly. Näkyvät lasien läpi."""
    parts = []
    dark, cloth = m['trim'], m['interior']
    driver = 1 if STYLE['right_hand'] else -1
    roof = CABIN_TOP
    back = STYLE['pillar'] + 0.06

    def seat(x, y, width, top, rest):
        cushion = [(y, 0.50), (y + 0.52, 0.55), (y + 0.55, 0.66), (y + 0.48, 0.70), (y + 0.10, 0.63), (y, 0.60)]
        parts.append(add_bevel(prism('seat', cushion, 'x', x - width / 2, x + width / 2, cloth), 0.025, 2))
        lean = [(y + 0.10, 0.58), (y + 0.13, 0.72), (y - 0.02, top), (y - 0.10, top), (y - 0.04, 0.58)]
        parts.append(add_bevel(prism('seat', lean, 'x', x - width / 2, x + width / 2, cloth), 0.035, 2))
        if rest:
            head = [(y - 0.03, top + 0.02), (y - 0.05, top + 0.13), (y - 0.12, top + 0.13), (y - 0.12, top + 0.02)]
            parts.append(add_bevel(prism('rest', head, 'x', x - 0.12, x + 0.12, cloth), 0.022, 2))
            for px in (-0.05, 0.05):
                parts.append(box('post', (x + px, y - 0.075, top + 0.01), (0.012, 0.012, 0.06), m['steel']))

    for side in (-1, 1):
        seat(side * 0.35, back, 0.47, roof - 0.27, True)
    seat(0, min(-0.80, back - 0.62), 1.20, min(roof - 0.32, 0.98), False)

    # Hattuhylly ja kojelaudan yläpinta seuraavat korin pintaa.
    def top(y0, y1, lift):
        def point(u, v):
            y = y0 + (y1 - y0) * v
            x = (2 * u - 1) * (CABIN['width'] - 0.035)
            return (x, y, deck_z(x, y) + lift)
        return face_to(patch('shelf', 10, 5, point, dark), (0, 0, 1))
    parts.append(top(-0.93, LID + 0.01, 0.006))
    dash = CABIN['front'] - 0.36
    parts.append(top(dash - 0.02, CABIN['front'] - 0.03, 0.010))
    z = deck_z(0, dash)
    face = [(dash + 0.10, 0.48), (dash - 0.08, 0.62), (dash - 0.10, z - 0.05), (dash - 0.05, z + 0.012), (dash + 0.10, z + 0.012)]
    wide = CABIN['width'] - 0.055
    parts.append(add_bevel(prism('dash', face, 'x', -wide, wide, dark), 0.02, 2))
    hood = [(dash - 0.13, z), (dash - 0.10, z + 0.045), (dash + 0.04, z + 0.045), (dash + 0.08, z)]
    parts.append(add_bevel(prism('cluster', hood, 'x', driver * 0.36 - 0.17, driver * 0.36 + 0.17, dark), 0.014, 2))
    parts.append(box('console', (0, dash - 0.35, 0.52), (0.20, 0.75, 0.18), dark, 0.02))

    # Ratti: kehä, puolat ja keskiö
    ring = lathe_x('wheel', [(0.180 + 0.012 * math.cos(a), 0.012 * math.sin(a)) for a in (math.pi / 3 * i for i in range(7))], dark, 24)
    bits = [ring, box('hub', (0, 0, 0), (0.02, 0.11, 0.08), dark, 0.006)]
    bits += [box('spoke', (0, 0, 0), (0.010, 0.345, 0.022), dark), box('spoke', (0, 0, -0.085), (0.010, 0.022, 0.17), dark)]
    for bit in bits:
        bit.data.transform(Matrix.Translation((driver * 0.36, dash - 0.24, z - 0.075)) @ Matrix.Rotation(math.radians(-22), 4, 'X')
                           @ Matrix.Rotation(-math.pi / 2, 4, 'Z'))
    parts += bits
    # Taustapeili
    parts.append(box('mirror', (0, CABIN['front'] - CABIN['front_rake'] - 0.05, roof - 0.055), (0.22, 0.02, 0.055), dark, 0.008))
    return parts


def build_cabin(m):
    shell = cabin('Cabin', 0, m['paint'])
    boolean(shell, cabin('inner', 0.034, m['interior'], 0.05))
    glass = cabin('Glass', 0.012, m['glass'])
    hidden = [p for p in glass.data.polygons if p.center.z > CABIN_TOP + 0.01 or abs(p.normal.z) > 0.95]
    drop_faces(glass, hidden)

    def edge(z, which, offset):
        return cabin_edges(z)[which] + offset

    low, high = STYLE['belt'], CABIN_TOP - 0.023
    pillar, (quarter_high, quarter_low) = STYLE['pillar'], STYLE['quarter']
    front_post = STYLE.get('a_pillar', 0.16)
    side_front = [(edge(low, 1, -front_post), low), (edge(1.1, 1, 0.005 - front_post), 1.1), (edge(high, 1, 0.005 - front_post), high),
                  (pillar + 0.035, high), (pillar + 0.035, low)]
    side_rear = [(pillar - 0.035, low), (pillar - 0.035, high), (edge(high, 2, quarter_high), high),
                 (edge(low, 2, quarter_low), low)]
    if 'quarter_kink' in STYLE:  # takaikkunan alakulma kääntyy eteenpäin
        z, offset = STYLE['quarter_kink']
        side_rear.insert(3, (edge(z, 2, offset), z))
    for shape in (side_front, side_rear):
        boolean(shell, prism('window', round_poly(shape, 0.03), 'x', -1, 1, m['gap']))

    def screen(bottom, margin):
        right = [(edge(z, 0, -margin), z) for z in (bottom, 1.1, high + 0.004)]
        return round_poly(right + [(-x, z) for x, z in reversed(right)], 0.035)
    boolean(shell, prism('screen', screen(0.88, 0.055), 'y', edge(high, 1, -0.13), 1.3, m['gap']))
    boolean(shell, prism('screen', screen(STYLE['rear_glass'], 0.08), 'y', -2.4, edge(high, 2, 0.13), m['gap']))

    parts = []
    # Lasien mustat tiivisteet
    def gasket(front, bottom, margin, width, start=0, lift=0.0145, mat='gap'):
        steps = [bottom + (high + 0.004 - bottom) * i / 8 for i in range(9)]
        right = [(z, edge(z, 0, -margin)) for z in steps]
        top = [(steps[-1], right[-1][1] * (1 - i / 6)) for i in range(1, 12)]
        low_edge = [(steps[0], -right[0][1] * (1 - i / 6)) for i in range(1, 12)]
        loop = right + top + [(z, -x) for z, x in reversed(right)] + low_edge
        middle = (steps[0] + steps[-1]) / 2
        half = middle - steps[0]
        rings = []
        for inset in (start, width):
            ring = []
            for z, x in loop:
                pz = middle + (z - middle) * (1 - inset / half)
                ring.append(on_screen(front, pz, lift)(x * (1 - inset / abs(right[0][1])), 0))
            rings.append(ring)
        strip = loft('gasket', rings, m[mat], caps=False)
        return face_to(strip, (0, 1 if front else -1, 0))
    parts.append(gasket(True, 0.88, 0.045, 0.024))
    parts.append(gasket(False, STYLE['rear_glass'] - 0.005, 0.070, 0.022))
    if 'window_trim' in STYLE:  # kromilista tiivisteen keskellä
        parts.append(gasket(True, 0.88, 0.045, 0.019, 0.007, 0.0185, STYLE['window_trim']))
        parts.append(gasket(False, STYLE['rear_glass'] - 0.005, 0.070, 0.018, 0.007, 0.0185, STYLE['window_trim']))
    for side in (-1, 1):
        def beside(y, z, lift):
            return (side * (cabin_edges(z)[0] + lift), y, z)
        # Musta ovipilari ja ikkunoiden alalista
        post = patch('post', 2, 8, lambda u, v: beside(pillar - 0.04 + 0.08 * u, low + (high - low) * v, 0.002), m['trim'])
        parts.append(face_to(post, (side, 0, 0)))
        start, end = edge(low, 1, -0.17), edge(low, 2, quarter_low - 0.05)
        parts.append(loft('beltline', [[beside(start + (end - start) * i / 20, low + dz, lift) for lift, dz in
                                        ((-0.01, -0.012), (0.008, -0.012), (0.008, 0.004), (-0.01, 0.006))]
                                       for i in range(21)], m[STYLE.get('window_trim', 'trim')]))
    # Lisäjarruvalo takalasin alareunassa
    if STYLE.get('brake') != 'lid' and STYLE.get('kit') != 'classic':
        brake = on_screen(False, STYLE['rear_glass'] + 0.03, 0.006)
        parts.append(face_to(patch('brake', 6, 1, lambda u, v: brake(-0.13 + 0.26 * u, 0.018 * v), m['tail']), (0, -1, 0)))
    parts += build_interior(m)
    return [smooth(shell), smooth(glass)] + [smooth(p) for p in parts]


def rod(a, b, radius, mat):
    """Ohut putki kahden pisteen välissä."""
    a, b = Vector(a), Vector(b)
    turn = (b - a).to_track_quat('Z', 'Y')
    return loft('rod', [[p + turn @ Vector((radius * math.cos(k * math.pi / 3), radius * math.sin(k * math.pi / 3), 0)) for k in range(6)]
                        for p in (a, b)], mat)


def build_wing(m):
    """Korkea tumma takasiipi, jota kannattavat teräksiset ristikkojalat."""
    parts = []
    for side in (-1, 1):
        for x in (0.25, 0.31):
            base = deck_z(x, -1.95)
            feet = [(side * x, y, base) for y in (-1.80, -1.98)]
            tops = [(side * x, y, 1.212) for y in (-1.97, -2.12)]
            middle = [Vector(f).lerp(Vector(t), 0.5) for f, t in zip(feet, tops)]
            parts += [rod(f, t, 0.0065, m['steel']) for f, t in zip(feet, tops)]
            parts += [rod(middle[0], middle[1], 0.005, m['steel']), rod(feet[1], middle[0], 0.005, m['steel']),
                      rod(middle[1], tops[0], 0.005, m['steel'])]
        for y in (-1.80, -1.98):
            parts.append(box('mount', (side * 0.28, y, deck_z(0.28, y) + 0.006), (0.10, 0.05, 0.016), m['trim'], 0.004))
        plate = round_poly([(-1.88, 1.175), (-2.06, 1.115), (-2.30, 1.150), (-2.36, 1.315), (-2.22, 1.305), (-1.93, 1.235)], 0.02)
        parts.append(add_bevel(prism('endplate', plate, 'x', side * 0.800, side * 0.814, m['trim']), 0.004))

    blade = []
    for i in range(13):
        t = i / 12
        blade.append((-1.92 - 0.30 * t, 1.205 + 0.035 * t + 0.026 * math.sin(math.pi * t ** 0.7)))
    for i in range(12, -1, -1):
        t = i / 12
        blade.append((-1.92 - 0.30 * t, 1.199 + 0.035 * t))
    parts.append(prism('blade', blade, 'x', -0.802, 0.802, m['trim']))
    # Säädettävä yläsiiveke, jonka takareuna nousee
    flap = [(-2.20, 1.262), (-2.32, 1.300), (-2.325, 1.293), (-2.205, 1.252)]
    parts.append(prism('flapBlade', flap, 'x', -0.802, 0.802, m['trim']))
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


def build_gt_wing(m):
    """Iso musta kilpasiipi katon korkeudella: pystyt levyjalat ja korkeat päätylevyt."""
    black, half, z = m['trim'], 0.84, 1.285
    upper = [(-1.99 - 0.31 * t, z + 0.030 * t + 0.030 * math.sin(math.pi * t ** 0.7)) for t in (i / 14 for i in range(15))]
    lower = [(-1.99 - 0.31 * t, z - 0.010 + 0.030 * t + 0.004 * math.sin(math.pi * t)) for t in (i / 14 for i in range(14, -1, -1))]
    parts = [prism('blade', upper + lower, 'x', -half, half, black),
             prism('gurney', [(-2.296, z + 0.030), (-2.304, z + 0.030), (-2.307, z + 0.058), (-2.301, z + 0.058)], 'x', -half, half, black)]
    for side in (-1, 1):
        plate = round_poly([(-1.95, z - 0.075), (-2.27, z - 0.095), (-2.35, z - 0.03), (-2.35, z + 0.105), (-2.24, z + 0.105), (-1.96, z + 0.035)], 0.03)
        parts.append(add_bevel(prism('endplate', plate, 'x', side * half, side * (half + 0.013), black), 0.004))
        x = side * 0.44
        base = deck_z(x, -2.02)
        leg = [(-1.90, base - 0.03), (-2.13, base - 0.03), (-2.115, base + 0.05), (-2.165, z - 0.09), (-2.225, z + 0.018),
               (-2.045, z + 0.010), (-2.055, z - 0.09), (-1.985, base + 0.07)]
        parts.append(add_bevel(prism('leg', round_poly(leg, 0.03, 4), 'x', x - 0.006, x + 0.006, black), 0.003, 2))
        parts.append(box('mount', (x, -2.015, base + 0.004), (0.07, 0.22, 0.014), black, 0.004))
        for y in (-1.94, -2.09):
            parts.append(prism('mountBolt', circle(x + side * 0.022, y, 0.007, 8), 'z', base, base + 0.016, m['steel']))
    return parts


def build_track_kit(m):
    """Musta hiilikuitukonepelti aukkoineen, etuhuuli, sivuhelmojen siivekkeet, takapyyhin ja luukun jarruvalo."""
    parts = []
    # Konepelti: korin pintaa seuraava levy sauman sisällä. Reunat taittuvat sauman pohjalle.
    edge = curve([(y, x) for x, y in HOOD])
    rear, front = HOOD[0][1] + 0.012, HOOD[-1][1] - 0.008
    rows, columns = 36, 24

    def hood(u, v):
        y = rear + (front - rear) * (1 - (1 - v) ** 1.6)  # tiheämpi kaarevassa etureunassa
        k = round(u * columns)
        x = (edge(y) - 0.007) * (2 * min(max((k - 1) / (columns - 2), 0), 1) - 1)
        return (x, y, deck_z(x, y) + (0.006 if 0 < k < columns and 0 < v < 1 else -0.010))
    parts.append(face_to(patch('hood', columns, rows, hood, m['stripe']), (0, 0, 1)))

    def on_hood(x, y, lift):
        return (x, y, deck_z(x, y) + 0.006 + lift)
    for side in (-1, 1):
        # Taaksepäin avautuvat aukot ja niiden säleet
        def vent(u, v):
            y = 1.17 + 0.40 * v
            return on_hood(side * (0.155 + 0.065 * v + (0.27 - 0.05 * v) * u), y, 0.002)
        parts.append(face_to(patch('vent', 6, 8, vent, m['gap']), (0, 0, 1)))
        for i in range(4):
            v = 0.16 + i * 0.25
            low, high = [], []
            for k in range(7):
                x, y, z = vent(k / 6, v)
                low.append((x, y + 0.050, z + 0.002))
                high.append((x, y - 0.034, z + 0.022))
            slat = [[a, b, (b[0], b[1], b[2] - 0.006), (a[0], a[1], a[2] - 0.006)] for a, b in zip(low, high)]
            parts.append(loft('slat', slat, m['stripe']))
        for u in (0, 1):
            frame = [[(x + dx, y, z + dz) for dx, dz in ((-0.009, -0.006), (-0.007, 0.016), (0.007, 0.016), (0.009, -0.006))]
                     for x, y, z in (vent(u, k / 10) for k in range(11))]
            parts.append(loft('ventFrame', frame, m['stripe']))
        # Konepellin lukot
        pin = (side * 0.40, 2.03)
        z = deck_z(*pin) + 0.006
        parts.append(prism('pin', circle(*pin, 0.020, 20), 'z', z - 0.01, z + 0.004, m['steel']))
        parts.append(prism('pinTop', circle(*pin, 0.007, 10), 'z', z, z + 0.014, m['trim']))
        # Sivuhelman nouseva siiveke
        fin = [(-0.92, 0.155), (-0.92, 0.315), (-0.74, 0.200), (0.88, 0.170), (0.88, 0.155)]
        x = side_x(-0.7, 0.22) + 0.040
        parts.append(prism('skirtFin', fin, 'x', side * x, side * (x + 0.010), m['trim']))

    # Etuhuuli työntyy puskurin alta eteen ja sivuille
    ys = [1.78 + 0.02 * i for i in range(25)] + [2.275, 2.29, 2.30]
    outline = [(max(half_w(y) * 0.955, side_x(y, BOTTOM)) + 0.030 + 0.030 * ramp(y, 1.78, 2.0), y + 0.085 * (y - 1.78) / 0.52) for y in ys]
    parts.append(add_bevel(prism('splitter', across(outline), 'z', 0.142, 0.160, m['trim']), 0.004, 2))

    # Takapyyhin
    place = on_screen(False, STYLE['rear_glass'] + 0.012, 0.010)
    wiper = [place(u, v) for u, v in ((0.02, 0.0), (-0.36, 0.060), (-0.36, 0.070), (0.02, 0.014))]
    parts.append(face_to(mesh_object('rearWiper', wiper, [(0, 1, 2, 3)], m['trim']), (0, -1, 0.5)))
    # Kolmas jarruvalo takaluukun matalassa kotelossa
    z = deck_z(0, -2.16)
    parts.append(add_bevel(prism('brakeCase', [(-2.08, z - 0.02), (-2.19, z - 0.03), (-2.19, z + 0.020), (-2.16, z + 0.022)], 'x', -0.17, 0.17, m['paint']), 0.006, 2))
    parts.append(box('brake', (0, -2.190, z + 0.004), (0.29, 0.006, 0.016), m['tail']))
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


def straight(parts):
    """Merkitsee osat, joita keulan ja perän taivutus ei koske."""
    for part in parts:
        part['straight'] = True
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
        parts.append(box('plateLamp', (side * 0.13, -2.285, 0.578 + STYLE.get('plate_shift', 0)), (0.05, 0.03, 0.012), m['steel'], 0.003))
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
    elif STYLE['spoiler'] == 'gt':
        parts += build_canards(m, (0.33,))
    return parts


def build_arch_lips(m):
    """Pyöräaukkojen sisään taittuva reuna, joka antaa pellille paksuuden."""
    parts = []
    steps = ((0.019, -0.006), (0.009, 0.008), (-0.008, 0.007), (-0.012, -0.045))
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            def point(u, v):
                a = math.radians(-20 + 220 * u)
                radius, out = ARCH_R + steps[round(v * 3)][0], steps[round(v * 3)][1]
                y, z = axle + radius * math.cos(a), max(WHEEL_R + radius * math.sin(a), BOTTOM)
                return (side * (side_x(y, z) + out), y, z)
            parts.append(face_to(patch('archLip', 44, 3, point, m['paint']), (side, 0, 0)))
    return parts


def build_details(m):
    parts = build_arch_lips(m)
    # Etulippa ja helmat seuraavat korin muotoa
    ys = [1.76 + 0.02 * i for i in range(26)] + [2.275, 2.29, 2.30]
    outline = [(max(half_w(y) * 0.955, side_x(y, BOTTOM)) + 0.022, y + 0.03 * (y - 1.76) / 0.54) for y in ys]
    parts.append(add_bevel(prism('lip', across(outline), 'z', 0.165, 0.205, m['trim']), 0.006))
    for side in (-1, 1):
        rings = []
        for i in range(25):
            y = -0.96 + 1.92 * i / 24
            x = side_x(y, 0.25)
            rings.append([(side * (x + dx), y, z) for dx, z in
                          ((-0.08, 0.16), (0.012, 0.16), (0.026, 0.175), (0.022, 0.225), (-0.004, 0.25), (-0.08, 0.25))])
        parts.append(loft('skirt', rings, m[STYLE['skirt']]))

        # Peili
        mirror = prism('mirror', round_poly([(0.80, 0.935), (0.985, 0.955), (0.985, 1.05), (0.80, 1.045)], 0.03),
                       'y', 0.50, 0.60, m['paint'])
        mirror.data.transform(Matrix.Diagonal((side, 1, 1, 1)))
        mirror.data.transform(Matrix.Translation((0, COWL, 0)))
        fix_normals(mirror)
        parts.append(add_bevel(mirror, 0.022, 4))
        parts.append(box('mirrorGlass', (side * 0.893, 0.499 + COWL, 1.0), (0.145, 0.004, 0.07), m['glass']))
        parts.append(box('mirrorArm', (side * 0.77, 0.565 + COWL, 0.945), (0.12, 0.05, 0.028), m['trim'], 0.006))

        # Ovenkahva ja sivuvilkku
        at = -0.42 + DOOR
        x = side_x(at, 0.735)
        parts.append(box('handle', (side * (x + 0.006), at, 0.735), (0.022, 0.16, 0.026), m['paint'], 0.008))
        parts.append(box('handleGap', (side * (x - 0.004), at, 0.722), (0.012, 0.13, 0.04), m['gap']))
        parts.append(box('repeater', (side * side_x(0.86, 0.66), 0.86, 0.66), (0.012, 0.07, 0.022), m['amber'], 0.004))

        # Pyyhin
        wiper = box('wiper', (0, 0, 0), (0.50, 0.012, 0.01), m['trim'])
        wiper.data.transform(Matrix.Rotation(-0.06, 4, 'Z'))
        wiper.data.transform(Matrix.Translation((side * 0.27 - 0.03, 0.83 + COWL, 0.935)))
        parts.append(wiper)

    if STYLE['spoiler'] == 'wing':
        parts += straight(build_wing(m))
    elif STYLE['spoiler'] == 'swan':
        parts += straight(build_swan_wing(m)) + build_wide_kit(m)
    elif STYLE['spoiler'] == 'gt':
        parts += straight(build_gt_wing(m)) + build_track_kit(m)

    # Pakoputket
    for x in STYLE['exhausts']:
        size = STYLE.get('exhaust_size', 1)
        pipe = lathe_x('exhaust', [(r * size, y) for r, y in ((0.045, 0.0), (0.048, 0.20), (0.056, 0.205), (0.058, 0.195), (0.058, 0.0))], m['steel'], 40)
        pipe.data.transform(Matrix.Translation((x, -2.14, 0.262)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z'))
        parts.append(pipe)
        parts.append(prism('pipeDark', circle(x, 0.262, 0.045 * size, 32), 'y', -2.2, -2.26, m['gap']))

    # Rekisterikilpi
    z = 0.512 + STYLE.get('plate_shift', 0)
    parts.append(box('plate', (0, -2.272, z), (0.46, 0.008, 0.11), m['plate'], 0.003))
    parts.append(lettering(STYLE['plate'], 0.095, on_back(0, z, -2.2775), (0, -1, 0), m['gap']))
    # Tehtaan pieni mallimerkki
    name, size, x, z = STYLE['badge']
    parts.append(lettering(name, size, on_back(x, z), (0, -1, 0), m['steel'], 1.15))
    parts += build_fittings(m)
    return [smooth(p) for p in parts]


def build_livery(m):
    """Viiman siniset raidat."""
    if STYLE['livery'] != 'slashes':
        return []
    lift = 0.006  # lokasuojan kovera kohta on mallissa hieman laskettua pintaa korkeammalla
    parts = []

    def arch_edge(z):
        """Pyöräaukon ja sen ympärille jäävän raon puolikas leveys korkeudella z."""
        return math.sqrt(max((ARCH_R + 0.035) ** 2 - (z - WHEEL_R) ** 2, 0))

    def slash(side, y, length, z, height, slant):
        """Vino maalattu lohko, joka kallistuu ylhäältä perää kohti. Pyöräaukko ja perän kulma leikkaavat sen."""
        behind = y - length / 2 < -AXLE

        def point(u, v):
            pz = z + v * height
            py = y - u * length - v * slant
            if 0 < arch_edge(pz):
                py = min(py, -AXLE - arch_edge(pz)) if behind else max(py, -AXLE + arch_edge(pz))
            py = max(py, -2.235)
            return (side * (side_x(py, pz) + lift), py, pz)
        parts.append(face_to(patch('slash', 7, 5, point, m['stripe']), (side, 0, 0)))

    for side in (-1, 1):
        # Kylki: kolme porrastettua riviä isoja vinoja lohkoja, jotka tihenevät perää kohti
        for z, height, start in ((0.265, 0.130, 0.86), (0.425, 0.130, 0.42), (0.585, 0.115, 0.02)):
            y = start
            while y > -0.80:
                length = 0.15 + 0.11 * (0.86 - y) / 1.6
                slash(side, y, length, z, height, 0.13)
                y -= length + 0.05
        # Takakulma: yläreunan rivi pyörän yli ja kaksi lohkoa pyörän takana
        for y, length in ((-0.86, 0.30), (-1.215, 0.33), (-1.60, 0.33), (-1.985, 0.40)):
            slash(side, y, length, 0.735, 0.110, 0.13)
        for low in (True, False):
            def wedge(u, v):
                def at(t, z):
                    front = -AXLE - arch_edge(z)
                    return front + (-2.235 - front) * t
                # Vino rako kulkee pyörän alareunasta perän yläkulmaan.
                line = 0.315 + 0.24 * u
                pz = 0.235 + (line - 0.018 - 0.235) * v if low else line + 0.018 + (0.612 - line - 0.018) * v
                py = at(u, pz)
                return (side * (side_x(py, pz) + lift), py, pz)
            parts.append(face_to(patch('slash', 16, 9, wedge, m['stripe']), (side, 0, 0)))

        # Konepellin ja takaluukun raidat
        for y0, y1 in ((2.165, 0.86 + COWL), (CABIN['rear'] - 0.04, -2.22)):
            def deck(u, v, y0=y0, y1=y1):
                x = side * (0.10 + 0.23 * u)
                y = y0 + (y1 - y0) * v
                return (x, y, deck_z(x, y) + lift)
            obj = patch('deck', 5, 40, deck, m['stripe'])
            if obj.data.polygons[0].normal.z < 0:
                obj.data.flip_normals()
            parts.append(obj)
    return [smooth(p) for p in parts]


def build_tyre(m, rim):
    """Rengas: pyöreä kylki, vannesuoja, pitkittäisurat ja olkapään poikkiurat."""
    r = WHEEL_R
    k = r - rim
    profile = [(rim - 0.012, 0.104), (rim + 0.004, 0.116), (rim + k * 0.12, 0.121), (rim + k * 0.16, 0.1255), (rim + k * 0.45, 0.1275),
               (rim + k * 0.72, 0.1235), (r - 0.013, 0.1145), (r - 0.003, 0.102), (r, 0.085), (r, 0.050), (r - 0.007, 0.048),
               (r - 0.007, 0.038), (r, 0.036), (r, 0.006), (r - 0.007, 0.004)]
    profile = [(radius, -x) for radius, x in profile] + profile[::-1]
    segments = 60
    rings = []
    for radius, x in profile:
        ring = []
        for i in range(segments):
            a = 2 * math.pi * i / segments
            cut = 0.0055 if i % 3 == 0 and 0.08 < abs(x) < 0.118 and radius > r - 0.02 else 0
            ring.append((x - math.copysign(cut * 0.6, x), (radius - cut) * math.cos(a), (radius - cut) * math.sin(a)))
        rings.append(ring)
    return loft('tyre', rings, m['rubber'], caps=False)


def build_wheel(m):
    """Oikean puolen pyörä: ulkopinta +x-suuntaan, keskipiste origossa."""
    rim = STYLE['rim_r']
    parts = [build_tyre(m, rim)]
    parts.append(lathe_x('barrel', [
        (rim - 0.028, -0.10), (rim - 0.034, 0.02), (rim - 0.026, 0.070), (rim - 0.018, 0.104), (rim - 0.008, 0.115),
        (rim + 0.001, 0.1185), (rim + 0.003, 0.112), (rim - 0.010, 0.104)], m['rim']))
    parts.append(lathe_x('lip', [(rim - 0.030, 0.062), (rim - 0.0205, 0.103), (rim - 0.0115, 0.1165), (rim + 0.001, 0.1200),
                                 (rim + 0.0045, 0.114)], m[STYLE.get('rim_lip', 'steel')]))
    # Jarrulevy: reiät, tuuletusrako ja keskiö
    disc = min(rim - 0.045, 0.180)
    parts.append(prism('back', circle(0, 0, rim - 0.032, 40), 'x', -0.06, -0.05, m['gap']))
    for x in (-0.014, 0.004):
        parts.append(prism('disc', circle(0, 0, disc, 56), 'x', x, x + 0.010, m['steel']))
    parts.append(prism('vent', circle(0, 0, disc - 0.006, 40), 'x', -0.004, 0.004, m['gap']))
    parts.append(add_bevel(prism('bell', circle(0, 0, 0.09, 36), 'x', 0.0, 0.034, m['gap']), 0.004, 2))
    for i in range(24):
        a = 2 * math.pi * i / 24
        radius = disc - 0.050 + 0.015 * (i % 3)
        parts.append(prism('hole', circle(radius * math.cos(a), radius * math.sin(a), 0.0045, 6), 'x', 0.006, 0.0150, m['gap']))

    # Puolat: (kulma, siirto sivulle navassa, siirto reunassa). Kaarteva pinta ja viistetyt kyljet.
    count, thickness = STYLE['spokes']
    split = STYLE.get('split', 0)
    lines = [(i * 2 * math.pi / count, way) for i in range(count) for way in ((-1, 1) if split else (0,))]
    steps = 6 if len(lines) > 8 else 8
    for turn, way in lines:
        rings = []
        for k in range(steps + 1):
            t = k / steps
            radius = 0.030 + (rim - 0.056) * t
            half = thickness * STYLE.get('spoke_shape', lambda t: 1 + 0.15 * (1 - t) + 0.3 * max(0, t - 0.75) / 0.25)(t)
            face = 0.050 + STYLE.get('dish', 0.050) * t ** 1.8  # kovera vanne
            back = face - 0.036 + 0.010 * t
            middle = way * split * (0.35 + 0.65 * t)
            rings.append([(back, radius, middle - half), (face - 0.010, radius, middle - half), (face, radius, middle - half * 0.62),
                          (face, radius, middle + half * 0.62), (face - 0.010, radius, middle + half), (back, radius, middle + half)])
        spoke = loft('spoke', rings, m['rim'])
        spoke.data.transform(Matrix.Rotation(turn, 4, 'X'))
        parts.append(spoke)
    parts.append(add_bevel(prism('hub', circle(0, 0, 0.066, 40), 'x', 0.02, 0.058, m['rim']), 0.006, 2))
    parts.append(add_bevel(prism('cap', circle(0, 0, 0.027, 28), 'x', 0.054, 0.068, m['trim']), 0.004, 2))
    for i in range(5):
        a = 2 * math.pi * (i + 0.5) / 5
        spot = (0.048 * math.cos(a), 0.048 * math.sin(a))
        parts.append(prism('nut', [(spot[0] + 0.0085 * math.cos(b), spot[1] + 0.0085 * math.sin(b))
                                   for b in (math.pi / 3 * j for j in range(6))], 'x', 0.054, 0.069, m['steel']))
    # Moniosaisen vanteen kehäpultit
    for i in range(STYLE.get('rim_bolts', 0)):
        a = 2 * math.pi * (i + 0.5) / STYLE['rim_bolts']
        parts.append(prism('rimBolt', circle((rim - 0.029) * math.cos(a), (rim - 0.029) * math.sin(a), 0.0048, 6), 'x', 0.07, 0.092, m['steel']))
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


# ---------------------------------------------------------------- BMW 2002 Turbo

def paint_corners(obj, color):
    """Värittää pinnan verteksiväreillä: monivärinen raita piirtyy yhdellä materiaalilla."""
    attribute = obj.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
    for item in attribute.data:
        item.color = (*color, 1)
    return obj


def sweep(name, path, section, mat, caps=True):
    """Vie poikkileikkauksen (ulospäin, ylös) pitkin polkua (x, y, z), joka kiertää autoa vastapäivään."""
    rings = []
    for i, (x, y, z) in enumerate(path):
        a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        out = Vector((b[1] - a[1], a[0] - b[0])).normalized()
        rings.append([(x + out.x * d, y + out.y * d, z + dz) for d, dz in section])
    return loft(name, rings, mat, caps=caps)


def around(z, start, end):
    """Korin pintaa seuraava polku oikealta kyljeltä (y = start) päädyn y = end ympäri vasemmalle. z(y) on korkeus."""
    ys = [y for y in ends() if min(start, end) <= y <= max(start, end)]
    ys = [y for i, y in enumerate(ys) if i % 4 == 0 or abs(y) > 1.9]  # suora kylki pärjää harvemmalla
    if end < start:
        ys.reverse()
    side = [(side_x(y, z(y)), y, z(y)) for y in ys]
    x, y, height = side[-1]
    side += [(x * (1 - i / 12), y, height) for i in range(1, 12)]
    path = side + [(0, y, height)] + [(-a, b, c) for a, b, c in reversed(side)]
    return path if end > start else path[::-1]


def frame(name, outline, y, width, mat, depth=0.02):
    """Kehys päädyn pinnassa. y on kehyksen ulkopinta."""
    way = math.copysign(1, y)
    cx = sum(p[0] for p in outline) / len(outline)
    cz = sum(p[1] for p in outline) / len(outline)

    def ring(inset, at):
        points = []
        for x, z in outline:
            reach = max(math.hypot(x - cx, z - cz), 1e-6)
            points.append((x - (x - cx) / reach * inset, at, z - (z - cz) / reach * inset))
        return points
    rings = [ring(0, y - way * depth), ring(0, y - way * 0.004), ring(width * 0.3, y), ring(width * 0.7, y),
             ring(width, y - way * 0.004), ring(width, y - way * depth)]
    return loft(name, rings, mat, caps=False)


FLARE_X = 0.918  # levikkeiden reuna
FLARE_R = ARCH_R + 0.078


def belt_line(y):
    return top_z(y) - CORNER


def classic_front(body, m):
    """Musta maski, jossa on pystyt munuaiset ja yksi pyöreä ajovalo kummallakin puolella."""
    y = NOSE
    parts = []
    mask = round_poly([(-0.705, 0.592), (0.705, 0.592), (0.705, 0.782), (-0.705, 0.782)], 0.022)
    boolean(body, prism('mask', mask, 'y', y - 0.075, y + 0.3, m['gap']))
    for i in range(9):
        z = 0.606 + i * 0.0203
        for side in (-1, 1):
            parts.append(box('slat', (side * 0.290, y - 0.030, z), (0.38, 0.030, 0.006), m['trim'], 0.002))
    for side in (-1, 1):
        parts.append(lathe_y('lampPlate', side * 0.592, 0.687, [(0.103, y - 0.05), (0.103, y - 0.020), (0.092, y - 0.020)], m['trim']))
        parts += lamp(side * 0.592, 0.687, 0.090, y - 0.004, 0.056, m, 0.70)
        # Munuainen: kromikehys ja pystysäleet
        kidney = round_poly([(side * x, z) for x, z in ((0.007, 0.568), (0.078, 0.568), (0.082, 0.806), (0.007, 0.806))], 0.026, 6)
        parts.append(prism('kidneyBack', kidney, 'y', y - 0.05, y - 0.006, m['gap']))
        parts.append(frame('kidney', kidney, y + 0.016, 0.0095, m['steel'], 0.045))
        for i in range(5):
            parts.append(box('bar', (side * (0.0205 + i * 0.0123), y - 0.001, 0.687), (0.0035, 0.014, 0.215), m['trim']))
        # Vilkku kiertää lokasuojan kulman ympäri
        corner = [p for p in around(lambda y: 0.728, 1.955, y) if p[0] > 0.70]
        if side < 0:
            corner = [(-a, b, c) for a, b, c in reversed(corner)]
        block = [(-0.01, -0.036), (0.006, -0.036), (0.013, -0.029), (0.013, 0.029), (0.006, 0.036), (-0.01, 0.036)]
        parts.append(sweep('indicator', corner, block, m['amber']))
        rim = [(-0.01, -0.042), (0.004, -0.042), (0.004, 0.042), (-0.01, 0.042)]
        parts.append(sweep('indicatorRim', corner, rim, m['trim']))
    return parts


def classic_tail(body, m):
    """Pienet kulmikkaat takavalot, kilpi niiden välissä ja kromipuskuri."""
    y = -2.29
    parts = []
    for side in (-1, 1):
        def cell(name, x0, x1, z0, z1, mat, out=0.010):
            shape = [(side * x0, z0), (side * x1, z0), (side * x1, z1), (side * x0, z1)]
            return add_bevel(prism(name, shape, 'y', y + 0.03, y - out, m[mat]), 0.004, 2)
        shape = round_poly([(side * x, z) for x, z in ((0.485, 0.575), (0.722, 0.575), (0.722, 0.738), (0.485, 0.738))], 0.014)
        boolean(body, prism('tail', shape, 'y', -2.6, y + 0.035, m['gap']))
        parts.append(frame('tailFrame', shape, y - 0.012, 0.009, m['steel'], 0.04))
        parts += [cell('tail', 0.496, 0.632, 0.636, 0.729, 'tail'), cell('reverse', 0.496, 0.632, 0.584, 0.631, 'plate'),
                  cell('indicator', 0.637, 0.712, 0.584, 0.729, 'amber')]
        for i in range(5):  # linssin urat
            parts.append(box('rib', (side * 0.564, y - 0.0105, 0.650 + i * 0.0165), (0.128, 0.003, 0.0035), m['tailDark']))
    # Takaluukun alareuna ja lukko
    g = m['gap']
    boolean(body, box('trunk', (0, y, 0.768), (1.14, 0.05, 0.007), g))
    parts.append(lathe_y('lidLock', 0, 0.790, [(0.017, y + 0.01), (0.017, y - 0.008), (0.012, y - 0.013), (0.002, y - 0.013)], m['steel'], 20))
    # Tyhjä kilpi ja sen valot
    parts.append(box('plateBase', (0, y - 0.003, 0.655), (0.50, 0.012, 0.128), m['trim'], 0.004))
    parts.append(box('plate', (0, y - 0.011, 0.655), (0.47, 0.008, 0.105), m['plate'], 0.003))
    for x in (-0.13, 0.13):
        parts.append(box('plateLamp', (x, y - 0.014, 0.733), (0.06, 0.03, 0.014), m['steel'], 0.004))
    # Puskuri kumilistoineen
    path = around(lambda y: 0.478, -1.865, y)
    blade = [(0.004, -0.052), (0.030, -0.050), (0.046, -0.036), (0.052, -0.015), (0.052, 0.015), (0.046, 0.036), (0.030, 0.050), (0.004, 0.052)]
    parts.append(sweep('bumper', path, blade, m['steel']))
    parts.append(sweep('bumperRubber', path, [(0.045, -0.017), (0.061, -0.013), (0.061, 0.013), (0.045, 0.017)], m['rubber']))
    return parts


def build_classic_shell(m):
    body = loft('Body', body_rings(), m['paint'])
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            boolean(body, prism('arch', circle(axle, WHEEL_R, ARCH_R, 72), 'x', side * 0.56, side * 1.2, m['gap']))
    extras = classic_front(body, m) + classic_tail(body, m)
    wide, ahead = CABIN['width'] - 0.05, CABIN['front'] - 0.34
    boolean(body, prism('tub', [(-wide, -0.95), (wide, -0.95), (wide, ahead), (-wide, ahead)], 'z', 0.40, 1.2, m['interior']))
    boolean(body, prism('mouth', DAM_MOUTH, 'y', 1.88, 2.5, m['gap']))
    # Perän alareuna nousee puskuria kohti
    boolean(body, prism('tuck', [(-1.86, 0.10), (-1.86, 0.199), (-2.40, 0.325), (-2.40, 0.10)], 'x', -1.2, 1.2, m['trim']))

    g = m['gap']
    for side in (-1, 1):
        boolean(body, side_groove(side, STYLE['door'], g))
        boolean(body, deck_groove([(side * 0.625, LID - 0.02), (side * 0.625, -2.26)], g))
    boolean(body, deck_groove([(-0.76, 0.845), (0.76, 0.845)], g))

    body.data.materials.append(m['trim']) if m['trim'].name not in body.data.materials else None
    dark = body.data.materials.find(m['trim'].name)
    for poly in body.data.polygons:
        if poly.normal.z < -0.9 and poly.center.z < BOTTOM + 0.01:
            poly.material_index = dark
    return [smooth(body)] + [smooth(e) for e in extras]


# Etuhelma tehdään valmiiseen muotoon ilman keulan taivutusta.
DAM = [(0, 2.128), (0.18, 2.122), (0.34, 2.106), (0.45, 2.078), (0.56, 2.010), (0.66, 1.900), (0.75, 1.790), (0.80, 1.728)]
DAM_X = [(0, 0.0), (0.18, 0.40), (0.34, 0.635), (0.45, 0.765), (0.56, 0.850), (0.66, 0.893), (0.75, 0.912), (0.80, FLARE_X)]
DAM_MOUTH = round_poly([(-0.405, 0.292), (0.405, 0.292), (0.425, 0.412), (-0.425, 0.412)], 0.022)
dam_y, dam_x = curve(DAM), curve(DAM_X)


def dam_point(s, z, lift=0.0):
    """Etuhelman pinnan paikka. s on -0.8 (oikea kylki) … 0.8 (vasen kylki)."""
    def at(s):
        return Vector((-math.copysign(dam_x(abs(s)), s), dam_y(abs(s))))
    spot = at(s)
    ahead = at(min(s + 0.004, 0.8)) - at(max(s - 0.004, -0.8))
    out = Vector((ahead.y, -ahead.x)).normalized() * (lift + dam_bulge(z))
    return spot.x + out.x, spot.y + out.y, z


dam_bulge = curve([(0.150, -0.004), (0.165, 0.014), (0.195, 0.010), (0.235, 0.0), (0.40, 0.004), (0.485, -0.004), (0.505, -0.022)])


def build_dam(m):
    """Syvä etuhelma, jonka keskellä on ilma-aukko. Helma jatkuu suoraan levikkeisiin."""
    heights = [0.150, 0.157, 0.165, 0.18, 0.195, 0.235, 0.30, 0.36, 0.42, 0.465, 0.485, 0.497, 0.505]
    rings = []
    for i in range(73):
        s = -0.8 + 1.6 * i / 72
        outer = [dam_point(s, z) for z in heights]
        inner = [dam_point(s, z, -0.09 - dam_bulge(z)) for z in (0.53, 0.150)]
        rings.append(outer + inner)
    dam = loft('dam', rings, m['paint'])
    boolean(dam, prism('mouth', DAM_MOUTH, 'y', 1.88, 2.5, m['gap']))
    parts = [dam, box('cooler', (0, 2.02, 0.352), (0.84, 0.02, 0.12), m['steel'])]
    for i in range(8):
        parts.append(box('fin', (0, 2.034, 0.302 + i * 0.0145), (0.84, 0.010, 0.0055), m['gap']))
    return straight(parts)


def build_flares(m):
    """Niitatut lokasuojien levikkeet."""
    parts = []
    # (säde, osuus korin pinnasta levikkeen reunaan, siirto)
    steps = [(FLARE_R, 0, -0.012), (FLARE_R, 0, 0.007), (FLARE_R - 0.004, 0, 0.011)]
    steps += [(FLARE_R - 0.018 - 0.046 * i / 6, math.sin(math.pi / 2 * i / 6) ** 1.25, 0.011 * (1 - i / 6)) for i in range(7)]
    steps += [(ARCH_R + 0.006, 1, 0.0), (ARCH_R - 0.001, 1, -0.004), (ARCH_R - 0.004, 1, -0.014), (ARCH_R - 0.004, 1, -0.10)]

    def surface(side, axle, a, step):
        radius, share, lift = step
        y, z = axle + radius * math.cos(a), max(WHEEL_R + radius * math.sin(a), 0.185)
        x = side_x(y, max(z, BOTTOM))
        return (side * (x + (FLARE_X - x) * share + lift), y, z)
    for side in (-1, 1):
        for axle in (-AXLE, AXLE):
            turn = lambda u: math.radians(-20 + 220 * u)
            rows = len(steps) - 1
            parts.append(face_to(patch('flare', 48, rows, lambda u, v: surface(side, axle, turn(u), steps[round(v * rows)]), m['paint']), (side, 0, 0)))
            for i in range(9):
                a = math.radians(2 + 22 * i)
                x, y, z = surface(side, axle, a, (FLARE_R - 0.013, 0, 0.010))
                parts.append(lathe_x('rivet', [(0.0062, x - side * 0.004), (0.0062, x + side * 0.0015), (0.0035, x + side * 0.004), (0.0004, x + side * 0.0045)], m['steel'], 10))
                parts[-1].data.transform(Matrix.Translation((0, y, z)))
    return parts


def build_rubber_lip(m):
    """Musta kumihuuli takaluukun takareunassa."""
    rings = []
    for i in range(33):
        x = -0.655 + 1.31 * i / 32
        rise = 0.062 * (1 - 0.75 * ramp(abs(x), 0.60, 0.655))
        base = deck_z(x, -2.10)
        rings.append([(x, -2.115, base - 0.012), (x, -2.125, base + 0.004), (x, -2.18, base + rise * 0.42), (x, -2.235, base + rise * 0.86),
                      (x, -2.272, base + rise), (x, -2.284, base + rise - 0.004), (x, -2.280, base + rise * 0.4), (x, -2.262, base - 0.040)])
    return [loft('lip', rings, m['rubber'])]


SPOILERS = {'rubber': build_rubber_lip}


def build_classic_details(m):
    parts = build_flares(m) + build_dam(m) + SPOILERS[STYLE['spoiler']](m)

    # Vyötärölinja kiertää koko auton: tumma rako ja sen keskellä kromilista
    nose = around(belt_line, -2.29, NOSE)
    x, y, z = nose[-1]
    loop = nose + [(x * (1 - i / 12), y, z) for i in range(1, 12)] + [(0, y, z)] + [(-x * i / 12, y, z) for i in range(1, 13)]
    parts.append(sweep('beltGap', loop, [(-0.006, -0.011), (0.0035, -0.011), (0.0035, 0.009), (-0.006, 0.009)], m['gap']))
    parts.append(sweep('belt', loop, [(-0.004, -0.006), (0.008, -0.005), (0.010, 0), (0.008, 0.004), (-0.004, 0.005)], m['steel']))

    for side in (-1, 1):
        # Helma levikkeiden välissä
        rings = []
        for i in range(25):
            y = -0.955 + 1.91 * i / 24
            x = side_x(y, 0.25)
            rings.append([(side * (x + dx), y, z) for dx, z in
                          ((-0.08, 0.165), (0.006, 0.165), (0.018, 0.176), (0.016, 0.222), (-0.004, 0.240), (-0.08, 0.240))])
        parts.append(loft('skirt', rings, m['paint']))
        # Ikkunoiden yläpuolinen vesikouru
        gutter = []
        w, ahead, behind = cabin_edges(CABIN_TOP - 0.004)
        for i in range(25):
            y = ahead - 0.085 + (behind + 0.085 - ahead + 0.085) * i / 24
            gutter.append([(side * (w + dx), y, CABIN_TOP - 0.004 + dz) for dx, dz in ((-0.01, -0.006), (0.010, -0.006), (0.012, 0.004), (-0.01, 0.006))])
        parts.append(loft('gutter', gutter, m['steel']))
        # Peili oven etukulmassa
        parts.append(box('mirror', (side * 0.905, 0.470, 1.012), (0.150, 0.055, 0.092), m['trim'], 0.018))
        parts.append(box('mirrorGlass', (side * 0.905, 0.441, 1.012), (0.128, 0.004, 0.072), m['glass']))
        parts.append(rod((side * 0.80, 0.50, 0.905), (side * 0.872, 0.478, 0.985), 0.010, m['trim']))
        # Kahva syvennyksineen
        x = side_x(-0.44, 0.795)
        parts.append(box('handleGap', (side * (x - 0.004), -0.44, 0.790), (0.012, 0.135, 0.036), m['gap']))
        parts.append(box('handle', (side * (x + 0.014), -0.44, 0.797), (0.016, 0.165, 0.020), m['steel'], 0.006))
        parts.append(prism('lock', circle(-0.545, 0.797, 0.009, 12), 'x', side * (x - 0.004), side * (x + 0.005), m['steel']))
    # Tankin luukku oikeassa takakyljessä
    parts.append(roundel(1, -1.955, 0.735, 0.056, m['gap'], 0.0015))
    parts.append(roundel(1, -1.955, 0.735, 0.052, m['paint'], 0.003))

    # Ilmaritilä konepellin ja tuulilasin välissä
    for side in (-1, 1):
        for i in range(12):
            def slot(u, v):
                x, y = side * (0.10 + 0.038 * i + 0.022 * u), 0.755 + 0.055 * v
                return (x, y, deck_z(x, y) + 0.0025)
            parts.append(face_to(patch('slot', 1, 1, slot, m['gap']), (0, 0, 1)))
        # Pyyhkimet lepäävät lasin alareunassa
        start, tip = (0.44, -0.10) if side > 0 else (-0.10, -0.62)
        place = on_screen(True, 0.952, 0.026)
        parts.append(rod(place(start, 0.0), place(tip, 0.024), 0.0055, m['trim']))
        parts.append(rod((start, 0.755, deck_z(start, 0.755)), place(start - 0.20, 0.016), 0.006, m['steel']))
    for x in STYLE['exhausts']:
        pipe = lathe_x('exhaust', [(0.028, 0.0), (0.028, 0.265), (0.0335, 0.270), (0.035, 0.262), (0.035, 0.0)], m['steel'], 32)
        pipe.data.transform(Matrix.Translation((x, -1.98, 0.198)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z'))
        parts.append(pipe)
        parts.append(prism('pipeDark', circle(x, 0.198, 0.028, 24), 'y', -2.10, -2.22, m['gap']))
    return [smooth(p) for p in parts]


def build_motorsport(m):
    """Sininen, violetti ja punainen raita kyljissä levikkeiden välissä ja etuhelmassa."""
    if STYLE['livery'] != 'motorsport':
        return []
    nodes = m['stripe'].node_tree
    tint = nodes.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'ao'
    nodes.links.new(tint.outputs['Color'], next(n for n in nodes.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
    parts = []
    for k, color in enumerate(STYLE['stripes']):
        def add(name, columns, point, direction):
            parts.append(paint_corners(face_to(patch(name, columns, 1, point, m['stripe']), direction), color))
        for side in (-1, 1):
            # Raita laskee etulevikkeen takana viistosti ja jatkuu vaakana takalevikkeeseen.
            width = 0.034
            line = [(0.868, 0.612), (0.775, 0.612), (0.672, 0.462), (-0.872, 0.462)]
            normals = [(0, 1), None, None, (0, 1)]
            slope = Vector((line[2][0] - line[1][0], line[2][1] - line[1][1])).normalized()
            miter = Vector((slope.y, -slope.x)) + Vector((0, 1))
            miter *= 1 / miter.dot(Vector((0, 1)))
            normals[1] = normals[2] = tuple(miter)
            route = []
            for (a, na), (b, nb) in zip(zip(line, normals), zip(line[1:], normals[1:])):
                n = max(2, round(math.dist(a, b) / 0.05))
                route += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n,
                           na[0] + (nb[0] - na[0]) * i / n, na[1] + (nb[1] - na[1]) * i / n) for i in range(n)]
            route.append((*line[-1], *normals[-1]))

            def flank(u, v):
                y, z, ny, nz = route[round(u * (len(route) - 1))]
                offset = (1 - k + (v - 0.5)) * width
                y, z = y + ny * offset, z + nz * offset
                return (side * (side_x(y, z) + 0.004), y, z)
            add('flank', len(route) - 1, flank, (side, 0, 0))

            def front(u, v):
                s = -side * (0.212 + 0.57 * u)
                return dam_point(s, 0.402 - 0.034 * (k + v), 0.003)
            add('damStripe', 40, front, (side, 1, 0))
    return [smooth(p) for p in straight(parts)]




def build_car():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = build_materials()
    rear_calipers, front_calipers = build_calipers(m)
    if STYLE.get('kit') == 'classic':
        shell, details, stripes = build_classic_shell(m), build_classic_details(m), build_motorsport(m)
    else:
        shell, details, stripes = build_shell(m), build_details(m), build_livery(m)
    body = join(shell + build_cabin(m) + details + rear_calipers, 'Body')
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
        if 'ao' not in livery.data.color_attributes:
            paint_corners(livery, (1, 1, 1))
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
    scene.eevee.taa_render_samples = 16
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
