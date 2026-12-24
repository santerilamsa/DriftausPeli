"""Mallintaa motocrosspyörän ja sen kuljettajan ja vie ne GLB-tiedostoksi.

blender -b --factory-startup -P tools/blender/bike.py -- --out public/models/motocross.glb
blender -b --factory-startup -P tools/blender/bike.py -- --preview kansio [--views front,rear,side,left,top,back,face]

Pyörä on keksitty malli. Mitat metreinä: keula osoittaa +Y-suuntaan (pelissä -z) ja maan pinta on tasolla z = 0.
Osat: Body, Bars (tanko, haarukan yläosat, etulokasuoja ja keulakilpi, kiertyvät ohjausakselin ympäri), ForkLow
(liukuvat jalat), WheelF ja WheelR, Arm (takahaarukka ja ketju) ja Rider (kuljettajan luut).
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rider  # noqa: E402
import shapes as s  # noqa: E402

RED = (0.60, 0.018, 0.012)
FRONT = Vector((0, 0.742, 0.345))  # akselit
REAR = Vector((0, -0.740, 0.340))
RAKE = math.radians(27)
STEM = Vector((0, 0.372, 0.985))  # ohjausakselin kiertopiste
AXIS = Vector((0, -math.sin(RAKE), math.cos(RAKE)))
PIVOT = Vector((0, -0.165, 0.408))  # takahaarukan nivel
FORK_X = 0.108

POSE = {
    'pelvis': (0, -0.235, 1.045), 'waist': (0, -0.175, 1.170), 'neck': (0, 0.030, 1.525), 'crown': (0, 0.120, 1.750),
}
for name_, (x_, y_, z_) in {
    'shoulder': (0.196, -0.005, 1.445), 'elbow': (0.425, 0.090, 1.270), 'wrist': (0.372, 0.248, 1.152), 'grip': (0.352, 0.312, 1.136),
    'hip': (0.098, -0.215, 1.005), 'knee': (0.205, 0.180, 0.830), 'ankle': (0.232, -0.135, 0.530), 'toe': (0.248, 0.042, 0.455),
}.items():
    POSE[name_ + 'R'] = (x_, y_, z_)
    POSE[name_ + 'L'] = (-x_, y_, z_)


def materials():
    return {
        'paint': s.material('paint', RED, 0.30, 0.0),
        'black': s.material('trim', (0.012, 0.013, 0.015), 0.5),
        'white': s.material('plate', (0.74, 0.75, 0.75), 0.4),
        'seat': s.material('interior', (0.020, 0.021, 0.024), 0.9),
        'steel': s.material('steel', (0.52, 0.53, 0.55), 0.35, 0.9),
        'alloy': s.material('alloy', (0.40, 0.41, 0.43), 0.45, 0.8),
        'case': s.material('case', (0.115, 0.112, 0.108), 0.5, 0.6),
        'pipe': s.material('pipe', (0.34, 0.27, 0.22), 0.3, 0.9),
        'rubber': s.material('rubber', (0.014, 0.014, 0.015), 0.9),
        'gold': s.material('gold', (0.55, 0.36, 0.10), 0.35, 0.8),
        'number': s.material('number', (0.010, 0.010, 0.012), 0.5),
    }


def lerp(a, b, t):
    return a + (b - a) * t


def ease(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- muovit

def panel(outline, face, mat, sides=(-1, 1), thick=0.004, lift=0.0, rings=(1, 0.93, 0.72, 0.42)):
    """Kupera muovilevy sivulle. outline: [(y, z)], face(y, z) antaa etäisyyden keskilinjasta."""
    parts = []
    smooth = s.bend([(0, y, z) for y, z in [*outline, outline[0]]], 5)[:-1]
    edge = [(p.y, p.z) for p in smooth]
    cy, cz = sum(p[0] for p in edge) / len(edge), sum(p[1] for p in edge) / len(edge)
    n = len(edge)
    for side in sides:
        verts = []
        levels = [(1, -thick * 3.5), *[(k, 0 if k < 1 else -thick * 0.8) for k in rings]]
        for k, inset in levels:
            verts += [(side * (face(cy + (y - cy) * k, cz + (z - cz) * k) + inset + lift), cy + (y - cy) * k, cz + (z - cz) * k) for y, z in edge]
        faces = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(len(levels) - 1) for i in range(n)]
        verts.append((side * (face(cy, cz) + lift), cy, cz))
        faces += [((len(levels) - 1) * n + i, (len(levels) - 1) * n + (i + 1) % n, len(verts) - 1) for i in range(n)]
        parts.append(s.outward(s.mesh_object('panel', verts, faces, mat)))
        # Umpinainen selkäpuoli, jottei levyn läpi näe
        back = [(side * (face(y, z) - thick * 3.5 + lift), y, z) for y, z in edge]
        parts.append(s.mesh_object('back', [*back, (side * (face(cy, cz) - thick * 4 + lift), cy, cz)], [(i, (i + 1) % n, n) if side < 0 else ((i + 1) % n, i, n) for i in range(n)], mat))
    return parts


def shroud(y, z):
    """Jäähdyttimen kate: levein edessä, kapenee polvien kohdalta satulaan."""
    wide = 0.098 + 0.092 * ease((y + 0.10) / 0.42)
    return wide - 0.050 * ease((z - 0.86) / 0.12) + 0.010 * math.sin((z - 0.62) * 9)


def tail(y, z):
    return 0.118 - 0.030 * ease((-y - 0.36) / 0.32) + 0.010 * math.sin((z - 0.64) * 11)


def strip(name, stations, mat, thick=0.004):
    """Lokasuoja: poikkileikkaus kohdittain (y, z, puolileveys, reunan laskeuma, harjan korkeus)."""
    rings = []
    for y, z, wide, drop, crown in stations:
        top = []
        for k in range(13):
            t = k / 12 * 2 - 1
            top.append((wide * t, y, z + crown * (1 - abs(t) ** 2.2) - drop * abs(t) ** 6))
        rings.append(top + [(x * 0.97, yy, zz - thick) for x, yy, zz in reversed(top)])
    return s.loft(name, rings, mat)


def build_plastics(m):
    parts = []
    shape = [(0.395, 0.925), (0.455, 0.850), (0.405, 0.700), (0.318, 0.598), (0.225, 0.640), (0.075, 0.765), (-0.150, 0.838), (-0.165, 0.875), (0.02, 0.912), (0.215, 0.955)]
    parts += panel(shape, shroud, m['paint'])
    # Kate jatkuu mustana ilma-aukkona, ja päällä ovat vaalea tarra ja merkki.
    parts += panel([(0.372, 0.880), (0.415, 0.838), (0.372, 0.712), (0.316, 0.650), (0.290, 0.700), (0.318, 0.800)], shroud, m['black'], lift=0.0035)
    parts += panel([(0.262, 0.905), (0.235, 0.855), (0.060, 0.818), (-0.125, 0.846), (-0.130, 0.862), (0.040, 0.862)], shroud, m['white'], lift=0.0030)
    for side in (-1, 1):
        text = s.lettering('VIRMA', 0.062, (0, 0, 0), side, 0.2, m['white'])
        for v in text.data.vertices:
            v.co.y += 0.150
            v.co.z += 0.752 + (v.co.y - 0.150) * 0.20
            v.co.x = side * (shroud(v.co.y, v.co.z) + 0.0045 + abs(v.co.x) * 0.5)
        parts.append(text)
    for k in range(5):  # jäähdyttimen säleet
        z = 0.700 + 0.034 * k
        for side in (-1, 1):
            parts.append(s.box('slat', (side * (shroud(0.36, z) + 0.004), 0.352 + 0.010 * k, z + 0.012), (0.006, 0.058, 0.007), m['alloy']))
    # Sivukilvet numeroineen
    plate = [(-0.205, 0.875), (-0.390, 0.905), (-0.600, 0.922), (-0.655, 0.880), (-0.590, 0.745), (-0.430, 0.655), (-0.270, 0.668), (-0.215, 0.760)]
    parts += panel(plate, tail, m['white'])
    parts += panel([(-0.205, 0.876), (-0.330, 0.897), (-0.345, 0.852), (-0.300, 0.682), (-0.258, 0.672), (-0.213, 0.762)], tail, m['paint'], lift=0.0032)
    for side in (-1, 1):
        number = s.lettering('73', 0.150, (side * 0.100, -0.468, 0.748), side, 0.12, m['number'])
        for v in number.data.vertices:
            v.co.x = side * (tail(v.co.y, v.co.z) + 0.0035 + abs(abs(v.co.x) - 0.100) * 0.4)
        parts.append(number)
    # Takalokasuoja
    parts.append(strip('fender', [(-0.300, 0.935, 0.080, 0.020, 0.012), (-0.480, 0.948, 0.092, 0.040, 0.016), (-0.660, 0.972, 0.096, 0.045, 0.020), (-0.830, 1.008, 0.088, 0.034, 0.020), (-0.960, 1.040, 0.072, 0.020, 0.014), (-1.020, 1.052, 0.050, 0.008, 0.006)], m['paint'], 0.005))
    parts.append(strip('spine', [(-0.640, 0.9715, 0.030, 0.0, 0.0245), (-0.820, 1.0085, 0.026, 0.0, 0.0245), (-0.975, 1.0445, 0.018, 0.0, 0.0165)], m['white'], 0.002))
    # Satula: matala ja pitkä, nousee tankin päälle
    ridge = [(0.235, 0.968, 0.030), (0.180, 0.985, 0.050), (0.060, 0.968, 0.066), (-0.120, 0.955, 0.076), (-0.340, 0.962, 0.088), (-0.520, 0.976, 0.090), (-0.640, 0.985, 0.078), (-0.690, 0.976, 0.050)]
    rings = []
    for y, z, w in ridge:
        rings.append([(-w * 1.18, y, z - 0.085), (-w * 1.10, y, z - 0.032), (-w * 0.82, y, z - 0.006), (-w * 0.40, y, z + 0.002), (0, y, z + 0.004), (w * 0.40, y, z + 0.002), (w * 0.82, y, z - 0.006), (w * 1.10, y, z - 0.032), (w * 1.18, y, z - 0.085)])
    parts.append(s.modify(s.loft('seat', rings, m['seat']), 'SUBSURF', levels=1, render_levels=1))
    for k in range(9):  # pitoharjat satulassa
        y = -0.10 - 0.055 * k
        w = 0.070 + 0.018 * min(k / 5, 1)
        z = 0.957 + 0.026 * max((k - 3) / 6, 0)
        parts.append(s.tube('rib', s.bend([(-w * 0.95, y, z - 0.010), (-w * 0.5, y, z + 0.0015), (0, y, z + 0.004), (w * 0.5, y, z + 0.0015), (w * 0.95, y, z - 0.010)], 3), 0.0045, m['black'], 5))
    # Tankki ja korkki katteiden välissä
    rings = []
    for y, z, w in ((0.330, 0.930, 0.040), (0.290, 0.975, 0.080), (0.200, 0.990, 0.098), (0.080, 0.950, 0.095), (0.0, 0.900, 0.080)):
        rings.append([(-w, y, z - 0.20), (-w, y, z - 0.04), (-w * 0.7, y, z - 0.008), (0, y, z), (w * 0.7, y, z - 0.008), (w, y, z - 0.04), (w, y, z - 0.20)])
    parts.append(s.bevel(s.loft('tank', rings, m['black']), 0.010, 2, 25))
    parts.append(s.tube('cap', [(0, 0.262, 0.965), (0, 0.268, 1.004)], 0.030, m['black'], 18))
    parts.append(s.tube('hose', s.bend([(0, 0.268, 1.004), (0, 0.300, 1.050), (0, 0.352, 1.062), (0, 0.376, 1.030)], 5), 0.004, m['black'], 6))
    # Ilmanpuhdistimen kotelo
    parts.append(s.bevel(s.loft('airbox', [[(-w, y, z0), (w, y, z0), (w, y, z1), (-w, y, z1)] for y, w, z0, z1 in ((-0.16, 0.070, 0.74, 0.90), (-0.36, 0.084, 0.70, 0.92), (-0.58, 0.066, 0.80, 0.93))], m['black']), 0.012))
    return parts


# ---------------------------------------------------------------- runko ja moottori

def beam(name, path, wide, tall, mat):
    """Suorakaideprofiili polkua pitkin (sivukuvassa). path: [(x, y, z)]."""
    rings = []
    path = [Vector(p) for p in path]
    for i, p in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        up = Vector((0, -along.z, along.y)).normalized()
        w, t = (wide(i) if callable(wide) else wide) / 2, (tall(i) if callable(tall) else tall) / 2
        rings.append([p + Vector((a * w, 0, 0)) + up * (b * t) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return s.bevel(s.loft(name, rings, mat), 0.007, 2, 40)


def disc(name, center, radius, width, mat, sides=28, axis=(1, 0, 0), round_=0.006):
    c, a = Vector(center), Vector(axis).normalized()
    obj = s.tube(name, [c - a * width / 2, c + a * width / 2], radius, mat, sides)
    return s.bevel(obj, round_, 2, 50) if round_ else obj


def bolts(center, radius, count, x, mat, size=0.007):
    y, z = center
    return [disc('bolt', (x, y + radius * math.cos(a), z + radius * math.sin(a)), size, 0.010, mat, 6, round_=0) for a in [2 * math.pi * k / count + 0.3 for k in range(count)]]


def build_frame(m):
    parts = [s.tube('neck', [STEM - AXIS * 0.105, STEM + AXIS * 0.035], 0.036, m['alloy'], 18)]
    for side in (-1, 1):
        spar = s.bend([(side * 0.040, 0.345, 0.930), (side * 0.100, 0.200, 0.840), (side * 0.125, 0.020, 0.710), (side * 0.118, -0.130, 0.560), (side * 0.100, -0.170, 0.400), (side * 0.080, -0.150, 0.300)], 4)
        parts.append(beam('spar', spar, 0.030, lambda i: 0.074 - 0.012 * math.sin(i * 0.3), m['alloy']))
        cradle = s.bend([(0, 0.350, 0.860), (side * 0.020, 0.318, 0.640), (side * 0.060, 0.262, 0.360), (side * 0.080, 0.140, 0.262), (side * 0.085, -0.100, 0.262), (side * 0.080, -0.160, 0.310)], 4)
        parts.append(beam('cradle', cradle, 0.026, 0.034, m['alloy']))
        parts.append(s.tube('sub', [(side * 0.075, -0.080, 0.850), (side * 0.080, -0.640, 0.925)], 0.011, m['alloy'], 8))
        parts.append(s.tube('sub', [(side * 0.110, -0.170, 0.600), (side * 0.080, -0.560, 0.905)], 0.011, m['alloy'], 8))
        # Jalkatapit ja niiden hampaat
        x = side * 0.168
        parts.append(s.box('peg', (side * 0.215, -0.075, 0.410), (0.110, 0.052, 0.014), m['steel'], 0.004))
        parts += [s.box('tooth', (side * (0.170 + 0.018 * k), -0.075 + dy, 0.421), (0.005, 0.008, 0.012), m['steel']) for k in range(6) for dy in (-0.020, 0.020)]
        parts.append(s.box('bracket', (x - side * 0.022, -0.085, 0.395), (0.050, 0.040, 0.052), m['alloy'], 0.006))
        # Jäähdyttimet
        parts.append(s.box('radiator', (side * 0.118, 0.330, 0.775), (0.096, 0.034, 0.235), m['black'], 0.006))
        parts += [s.box('fin', (side * 0.118, 0.348, 0.675 + 0.0105 * k), (0.084, 0.004, 0.0035), m['alloy']) for k in range(20)]
    parts.append(s.box('plate', (0, 0.040, 0.248), (0.190, 0.330, 0.010), m['black'], 0.004))
    parts.append(s.prism('plate', [(0.20, 0.243), (0.292, 0.330), (0.298, 0.400), (0.286, 0.402), (0.278, 0.340), (0.196, 0.254)], 'x', -0.085, 0.085, m['black']))
    # Takaiskunvaimennin ja jousi satulan alla
    low, high = Vector((0, -0.235, 0.430)), Vector((0, -0.105, 0.780))
    parts.append(s.tube('damper', [low, high], 0.021, m['steel'], 12))
    parts.append(s.tube('reservoir', [(0.052, -0.100, 0.72), (0.055, -0.160, 0.82)], 0.022, m['gold'], 12))
    across = (high - low).cross(Vector((1, 0, 0))).normalized()
    coil = [low.lerp(high, 0.22 + 0.62 * k / 84) + (Vector((1, 0, 0)) * math.cos(k * 2 * math.pi / 12) + across * math.sin(k * 2 * math.pi / 12)) * 0.041 for k in range(85)]
    parts.append(s.tube('spring', coil, 0.0065, m['paint'], 6))
    return parts


def build_engine(m):
    parts = []
    # Kampikammio
    outline = [(-0.150, 0.330), (-0.120, 0.285), (0.120, 0.278), (0.205, 0.330), (0.225, 0.420), (0.170, 0.500), (0.080, 0.525), (-0.070, 0.520), (-0.150, 0.470)]
    parts.append(s.bevel(s.prism('cases', outline, 'x', -0.088, 0.092, m['case']), 0.014, 3, 25))
    # Kytkimen ja magneeton kannet
    parts.append(disc('clutch', (0.112, -0.030, 0.398), 0.088, 0.050, m['case'], 36, round_=0.012))
    parts.append(disc('clutch', (0.139, -0.030, 0.398), 0.062, 0.008, m['alloy'], 32, round_=0.003))
    parts += bolts((-0.030, 0.398), 0.076, 7, 0.138, m['steel'], 0.006)
    parts.append(disc('water', (0.112, 0.128, 0.372), 0.046, 0.044, m['case'], 24, round_=0.010))
    parts.append(disc('oil', (0.112, 0.105, 0.470), 0.032, 0.036, m['alloy'], 20))
    parts.append(disc('magneto', (-0.108, 0.080, 0.392), 0.080, 0.044, m['case'], 36, round_=0.012))
    parts.append(disc('magneto', (-0.131, 0.080, 0.392), 0.040, 0.006, m['alloy'], 28, round_=0.002))
    parts += bolts((0.080, 0.392), 0.069, 6, -0.130, m['steel'], 0.006)
    parts.append(s.bevel(s.prism('guard', [(-0.150, 0.370), (-0.070, 0.345), (-0.035, 0.400), (-0.070, 0.470), (-0.150, 0.455)], 'x', -0.108, -0.092, m['black']), 0.005))
    # Sylinteri ja kansi: hieman eteen kallellaan
    tilt = Matrix.Translation((0.004, 0.092, 0.500)) @ Matrix.Rotation(math.radians(-9), 4, 'X')
    for z0, z1, w, d, mat in ((0.000, 0.105, 0.070, 0.074, 'case'), (0.105, 0.118, 0.080, 0.084, 'alloy'), (0.118, 0.195, 0.076, 0.080, 'case'), (0.195, 0.245, 0.068, 0.074, 'paint')):
        block = s.bevel(s.prism('block', [(-w, -d), (w, -d), (w, d), (-w, d)], 'z', z0, z1, m[mat]), 0.012 if mat == 'paint' else 0.007, 2)
        block.data.transform(tilt)
        parts.append(block)
    for z in (0.025, 0.045, 0.065, 0.085):
        fin = s.box('fin', (0, 0, z), (0.152, 0.160, 0.005), m['alloy'])
        fin.data.transform(tilt)
        parts.append(fin)
    # Pakoputki: kannen edestä oikealle, sivulla eteenpäin kiertävä resonaattori ja takana äänenvaimennin
    header = s.bend([(0.005, 0.195, 0.655), (0.010, 0.262, 0.628), (0.045, 0.286, 0.555), (0.105, 0.235, 0.500), (0.140, 0.120, 0.520), (0.142, -0.030, 0.585), (0.140, -0.170, 0.650), (0.142, -0.300, 0.700)], 7)
    parts.append(s.tube('header', header, lambda t: 0.021 + 0.004 * t + 0.010 * math.exp(-((t - 0.50) / 0.07) ** 2), m['pipe'], 16))
    can = [Vector((0.146, -0.290, 0.697)), Vector((0.150, -0.345, 0.716)), Vector((0.150, -0.375, 0.727)), Vector((0.148, -0.660, 0.832)), Vector((0.146, -0.710, 0.850)), Vector((0.146, -0.735, 0.858))]
    parts.append(s.tube('muffler', can, lambda t: (0.026, 0.040, 0.050, 0.050, 0.044, 0.026)[min(round(t * 5), 5)], m['alloy'], 20))
    parts.append(s.tube('tip', [(0.146, -0.730, 0.856), (0.146, -0.752, 0.864)], 0.019, m['black'], 14))
    parts.append(s.tube('strap', [(0.150, -0.540, 0.788), (0.150, -0.560, 0.795)], 0.0525, m['black'], 20))
    # Letkut, polkimet ja vaihdevipu
    for side in (-1, 1):
        parts.append(s.tube('hose', s.bend([(side * 0.105, 0.318, 0.880), (side * 0.070, 0.235, 0.830), (side * 0.020, 0.170, 0.730)], 5), 0.011, m['black'], 8))
        parts.append(s.tube('hose', s.bend([(side * 0.110, 0.318, 0.672), (side * 0.112, 0.250, 0.560), (0.105, 0.160, 0.410)], 5), 0.011, m['black'], 8))
    parts.append(s.tube('pedal', s.bend([(0.135, -0.085, 0.360), (0.158, 0.010, 0.345), (0.165, 0.100, 0.378), (0.190, 0.110, 0.380)], 5), 0.007, m['alloy'], 8))
    parts.append(s.tube('shift', s.bend([(-0.110, -0.050, 0.400), (-0.155, 0.020, 0.405), (-0.165, 0.080, 0.418), (-0.200, 0.085, 0.418)], 5), 0.007, m['alloy'], 8))
    parts.append(s.tube('intake', [(0, 0.010, 0.690), (0, -0.160, 0.760)], 0.030, m['black'], 14))
    return parts


# ---------------------------------------------------------------- pyörät

def knob(verts, faces, frame, across, along, low, high, taper=0.82):
    """Yksi nappula. frame(poikki, kierto, korkeus) antaa pisteen."""
    base = len(verts)
    (a0, a1), (b0, b1) = across, along
    ma, mb = (a0 + a1) / 2, (b0 + b1) / 2
    for h, k in ((low, 1), (high, taper)):
        for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1)):
            verts.append(frame(ma + (a - ma) * k, mb + (b - mb) * k, h))
    faces.extend([tuple(base + i for i in f) for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))])


def build_wheel(name, center, radius, rim, width, rows, count, m, sprocket):
    """Rengas nappuloineen, vanne, pinnat ja napa. width on renkaan leveys ja rows nappulat askelta kohti."""
    parts = []
    tall = radius - rim - 0.014  # nappulan juuri
    middle = rim + tall / 2

    def surface(a, turn, lift):
        """a on kulma renkaan poikkileikkauksessa (0 on kulutuspinta)."""
        r = middle + (tall / 2 + lift) * math.cos(a)
        return (math.sin(a) * (width / 2 + lift * 0.8), r * math.cos(turn), r * math.sin(turn))
    steps, slices = 64, 14
    rings = [[surface(-2.35 + 4.7 * k / slices, 2 * math.pi * i / steps, 0) for k in range(slices + 1)] for i in range(steps)]
    rings.append(rings[0])
    parts.append(s.loft('tyre', rings, m['rubber'], caps=False, closed=False))
    verts, faces = [], []
    pitch = 2 * math.pi / count
    for i in range(count):
        for a0, a1, b0, b1 in rows[i % len(rows)]:
            for way in ((1,) if a0 < 0 < a1 else (-1, 1)):
                knob(verts, faces, surface, sorted((a0 * way, a1 * way)), ((i + b0) * pitch, (i + b1) * pitch), -0.003, 0.0135)
    parts.append(s.outward(s.mesh_object('knobs', verts, faces, m['rubber'])))
    # Vanne
    profile = [(-0.5, 0.016), (-0.42, 0.018), (-0.40, 0.006), (-0.22, -0.004), (0.22, -0.004), (0.40, 0.006), (0.42, 0.018), (0.5, 0.016), (0.46, -0.004), (0.24, -0.015), (-0.24, -0.015), (-0.46, -0.004)]
    wide = width * 0.62
    rings = [[(x * wide, (rim + h) * math.cos(t), (rim + h) * math.sin(t)) for x, h in profile] for t in [2 * math.pi * i / 56 for i in range(57)]]
    parts.append(s.loft('rim', rings, m['black'], caps=False))
    # Napa ja pinnat
    parts.append(disc('hub', (0, 0, 0), 0.026, 0.110, m['paint'], 20, round_=0.004))
    for x in (-0.045, 0.045):
        parts.append(disc('flange', (x, 0, 0), 0.046, 0.007, m['paint'], 24, round_=0.002))
    spokes = 32
    for k in range(spokes):
        side = -1 if k % 2 else 1
        a = 2 * math.pi * k / spokes
        b = a + (0.42 if k % 4 < 2 else -0.42)
        parts.append(s.tube('spoke', [(side * 0.045, 0.043 * math.cos(b), 0.043 * math.sin(b)), (side * 0.006, (rim - 0.012) * math.cos(a), (rim - 0.012) * math.sin(a))], 0.0021, m['steel'], 4, caps=False))
        parts.append(s.tube('nipple', [(side * 0.0085, (rim - 0.030) * math.cos(a), (rim - 0.030) * math.sin(a)), (side * 0.006, (rim - 0.010) * math.cos(a), (rim - 0.010) * math.sin(a))], 0.0040, m['gold'], 5, caps=False))
    # Jarrulevy aaltoreunalla
    x, outer = (0.066, 0.122) if sprocket else (-0.066, 0.135)
    waves = [(outer + 0.004 * math.sin(t * 10)) for t in [2 * math.pi * i / 80 for i in range(80)]]
    for r0, r1, w in ((outer - 0.030, None, 0.0035),):
        ring = []
        for i in range(81):
            t = 2 * math.pi * i / 80
            r1 = waves[i % 80]
            ring.append([(x - w / 2, r0 * math.cos(t), r0 * math.sin(t)), (x - w / 2, r1 * math.cos(t), r1 * math.sin(t)), (x + w / 2, r1 * math.cos(t), r1 * math.sin(t)), (x + w / 2, r0 * math.cos(t), r0 * math.sin(t))])
        parts.append(s.loft('brake', ring, m['steel'], caps=False))
    for k in range(6):
        t = 2 * math.pi * k / 6
        parts.append(s.tube('leg', [(x, 0.034 * math.cos(t), 0.034 * math.sin(t)), (x, (outer - 0.026) * math.cos(t + 0.35), (outer - 0.026) * math.sin(t + 0.35))], 0.0045, m['black'], 5))
    if sprocket:
        ring = []
        for i in range(97):
            t = 2 * math.pi * i / 96
            r = 0.104 + (0.006 if i % 2 else -0.003)
            ring.append([(-0.077, 0.080 * math.cos(t), 0.080 * math.sin(t)), (-0.077, r * math.cos(t), r * math.sin(t)), (-0.071, r * math.cos(t), r * math.sin(t)), (-0.071, 0.080 * math.cos(t), 0.080 * math.sin(t))])
        parts.append(s.loft('sprocket', ring, m['gold'], caps=False))
        for k in range(6):
            t = 2 * math.pi * k / 6
            parts.append(s.box('leg', (0, 0, 0), (0.005, 0.050, 0.016), m['gold']))
            parts[-1].data.transform(Matrix.Rotation(t, 4, 'X') @ Matrix.Translation((-0.074, 0.062, 0)))
    wheel = s.smooth(s.join(parts, name), 40)
    wheel.location = center
    return wheel


FRONT_KNOBS = [[(-0.16, 0.16, 0.10, 0.52), (0.62, 0.92, 0.05, 0.50)], [(0.20, 0.50, 0.05, 0.50), (0.98, 1.22, 0.1, 0.60)]]
REAR_KNOBS = [[(-0.24, 0.24, 0.08, 0.46), (0.52, 0.86, 0.05, 0.46)], [(0.10, 0.42, 0.08, 0.46), (0.88, 1.18, 0.05, 0.56)]]


# ---------------------------------------------------------------- haarukat ja tanko

def along_fork(x, d, ahead=0.0):
    """Piste haarukan putkella: d metriä kiertopisteestä ylöspäin akselin suuntaan."""
    return STEM + AXIS * d + Vector((x, 0, 0)) + Vector((0, math.cos(RAKE), math.sin(RAKE))) * (0.030 + ahead)


def build_fork_low(m):
    parts = []
    reach = (FRONT - along_fork(0, 0)).dot(AXIS)
    for side in (-1, 1):
        x = side * FORK_X
        foot = along_fork(x, reach, 0.0)
        parts.append(s.tube('leg', [along_fork(x, -0.30), foot + AXIS * 0.06], 0.0235, m['steel'], 16))
        parts.append(s.tube('lug', s.bend([foot + AXIS * 0.085, foot + AXIS * 0.03, Vector((x, FRONT.y, FRONT.z)) - AXIS * 0.01], 4), lambda t: 0.028 - 0.002 * t, m['black'], 14))
        parts.append(disc('clamp', (x, FRONT.y, FRONT.z), 0.027, 0.048, m['black'], 18))
        # Jalan suojus
        rings = []
        for k in range(8):
            d = reach + 0.05 + 0.245 * k / 7
            w = 0.034 - 0.006 * abs(k / 7 * 2 - 1)
            rings.append([along_fork(x, d) + Vector((math.sin(a) * w * 1.05, math.cos(a) * w * math.cos(RAKE), math.cos(a) * w * math.sin(RAKE))) for a in [math.radians(-80 + 160 * i / 8) for i in range(9)]]
                         + [along_fork(x, d) + Vector((math.sin(a) * w * 0.9, math.cos(a) * w * 0.86 * math.cos(RAKE), math.cos(a) * w * 0.86 * math.sin(RAKE))) for a in [math.radians(80 - 160 * i / 8) for i in range(9)]])
        parts.append(s.loft('guard', rings, m['white'] if side else m['paint']))
    parts.append(s.tube('axle', [(-0.145, FRONT.y, FRONT.z), (0.145, FRONT.y, FRONT.z)], 0.012, m['steel'], 12))
    caliper = Vector((-0.080, FRONT.y - 0.105, FRONT.z + 0.060))
    parts.append(s.box('caliper', caliper, (0.052, 0.062, 0.090), m['black'], 0.012))
    fork = s.smooth(s.join(parts, 'ForkLow'), 40)
    return s.pivot(fork, FRONT)


def build_bars(m):
    parts = []
    for side in (-1, 1):
        x = side * FORK_X
        parts.append(s.tube('upper', [along_fork(x, 0.080), along_fork(x, -0.120), along_fork(x, -0.125), along_fork(x, -0.330)], lambda t: 0.0300 if t < 0.5 else 0.0270, m['black'], 18))
        parts.append(s.tube('capf', [along_fork(x, 0.078), along_fork(x, 0.092)], 0.022, m['paint'], 14))
        parts.append(s.tube('seal', [along_fork(x, -0.322), along_fork(x, -0.342)], 0.0295, m['black'], 18))
    # Kolmiopalat
    for d, tall in ((0.050, 0.030), (-0.115, 0.038)):
        rings = []
        for x in (-0.142, -0.120, -0.050, 0.050, 0.120, 0.142):
            deep = 0.036 if abs(x) > 0.13 else 0.044
            back = 0.0 if abs(x) > 0.08 else 0.030
            center = along_fork(x, d)
            fore = Vector((0, math.cos(RAKE), math.sin(RAKE)))
            rings.append([center - fore * (deep + back) - AXIS * tall / 2, center + fore * deep - AXIS * tall / 2, center + fore * deep + AXIS * tall / 2, center - fore * (deep + back) + AXIS * tall / 2])
        parts.append(s.bevel(s.loft('clamp', rings, m['paint'] if d > 0 else m['black']), 0.006))
    y, z = 0.330, 1.108
    for x in (-0.050, 0.050):
        parts.append(s.box('mount', (x, y + 0.004, z - 0.026), (0.030, 0.040, 0.062), m['black'], 0.006))
    bar = s.bend([(-0.405, 0.300, 1.142), (-0.285, 0.322, 1.140), (-0.200, 0.336, 1.128), (-0.090, y, z), (0.090, y, z), (0.200, 0.336, 1.128), (0.285, 0.322, 1.140), (0.405, 0.300, 1.142)], 6)
    parts.append(s.tube('bar', bar, 0.0135, m['black'], 12))
    pad = [[(x, y + 0.034 * math.cos(a) * w, z + 0.018 + 0.034 * math.sin(a) * w) for a in [2 * math.pi * k / 14 for k in range(14)]] for x, w in ((-0.100, 0.72), (-0.088, 1), (0.088, 1), (0.100, 0.72))]
    parts.append(s.loft('pad', pad, m['paint']))
    parts.append(s.box('label', (0, y - 0.033, z + 0.022), (0.110, 0.004, 0.026), m['white'], 0.001))
    for side in (-1, 1):
        parts.append(s.tube('grip', [(side * 0.288, 0.3215, 1.140), (side * 0.292, 0.321, 1.140), (side * 0.408, 0.2995, 1.142)], lambda t: 0.0230 if t < 0.2 else 0.0172, m['rubber'], 14))
        parts.append(s.box('perch', (side * 0.248, 0.342, 1.136), (0.036, 0.036, 0.026), m['black'], 0.006))
        parts.append(s.tube('lever', s.bend([(side * 0.245, 0.356, 1.134), (side * 0.300, 0.382, 1.128), (side * 0.395, 0.368, 1.130)], 5), 0.0055, m['steel'], 7))
    parts.append(s.box('master', (0.205, 0.366, 1.152), (0.040, 0.040, 0.030), m['black'], 0.006))
    parts.append(s.tube('throttle', [(0.262, 0.326, 1.140), (0.288, 0.3215, 1.140)], 0.026, m['black'], 14))
    parts.append(s.tube('line', s.bend([(0.205, 0.372, 1.140), (0.120, 0.395, 1.060), (-0.040, 0.395, 0.900), (-0.142, 0.500, 0.760), (-0.145, 0.590, 0.600)], 6), 0.0045, m['black'], 6))
    parts.append(s.tube('cable', s.bend([(-0.245, 0.360, 1.134), (-0.130, 0.395, 1.085), (-0.030, 0.385, 0.980), (0.030, 0.330, 0.880)], 6), 0.004, m['black'], 6))
    # Keulakilpi
    fore = Vector((0, math.cos(RAKE), math.sin(RAKE)))
    outline = [(-0.090, 0.100), (0.090, 0.100), (0.108, 0.030), (0.098, -0.065), (0.060, -0.135), (-0.060, -0.135), (-0.098, -0.065), (-0.108, 0.030)]
    dense = [(p.x, p.y) for p in s.bend([(a, b, 0) for a, b in [*outline, outline[0]]], 4)[:-1]]
    front = lambda u, v, d: along_fork(u, v + 0.010, 0.050 + d - 2.6 * u * u)
    rings = [[front(u * k, v * k, d) for u, v in dense] for k, d in ((1, -0.012), (1, 0.0), (0.92, 0.004), (0.5, 0.006), (0.04, 0.007))]
    parts.append(s.loft('board', rings, m['white']))
    number = s.lettering('73', 0.145, (0, 0, 0), 1, 0.0, m['number'])
    for v in number.data.vertices:
        # Teksti on (y, z)-tasossa: käännetään kilven pinnalle, edestä luettavaksi
        v.co = front(-v.co.y, v.co.z - 0.058, 0.0085 + v.co.x)
    parts.append(s.outward(number))
    # Etulokasuoja
    parts.append(strip('fender', [(0.430, 0.868, 0.050, 0.010, 0.010), (0.540, 0.900, 0.066, 0.020, 0.016), (0.700, 0.925, 0.072, 0.030, 0.020), (0.860, 0.920, 0.068, 0.030, 0.020), (1.010, 0.890, 0.056, 0.022, 0.016), (1.110, 0.852, 0.038, 0.010, 0.010), (1.140, 0.838, 0.020, 0.004, 0.004)], m['paint'], 0.005))
    bars = s.smooth(s.join(parts, 'Bars'), 40)
    return s.pivot(bars, STEM)


def build_arm(m):
    parts = []
    for side in (-1, 1):
        path = [(side * 0.080, PIVOT.y, PIVOT.z), (side * 0.092, -0.300, 0.400), (side * 0.108, -0.520, 0.372), (side * 0.108, -0.700, 0.345)]
        parts.append(beam('arm', path, 0.030, lambda i: (0.062, 0.066, 0.052, 0.042)[i], m['alloy']))
        parts.append(s.box('block', (side * 0.108, REAR.y, REAR.z), (0.036, 0.090, 0.046), m['black'], 0.006))
        parts.append(s.box('slot', (side * 0.1275, REAR.y + 0.004, REAR.z), (0.003, 0.060, 0.016), m['steel'], 0.001))
    parts.append(s.box('bridge', (0, -0.318, 0.402), (0.180, 0.050, 0.050), m['alloy'], 0.008))
    parts.append(s.tube('axle', [(-0.142, REAR.y, REAR.z), (0.142, REAR.y, REAR.z)], 0.013, m['steel'], 12))
    parts.append(s.tube('pin', [(-0.115, PIVOT.y, PIVOT.z), (0.115, PIVOT.y, PIVOT.z)], 0.014, m['steel'], 12))
    parts.append(s.box('caliper', (0.070, REAR.y + 0.095, REAR.z + 0.074), (0.046, 0.070, 0.050), m['black'], 0.010))
    # Ketju: lenkit rattaiden ympäri
    (y0, z0, r0), (y1, z1, r1) = (-0.062, 0.418, 0.034), (REAR.y, REAR.z, 0.105)
    gap = math.hypot(y1 - y0, z1 - z0)
    facing = math.atan2(z1 - z0, y1 - y0)
    lean = math.acos((r0 - r1) / gap)
    path = [(y0 + r0 * math.cos(a), z0 + r0 * math.sin(a)) for a in [facing + lean + (2 * math.pi - 2 * lean) * k / 10 for k in range(11)]]
    path += [(y1 + r1 * math.cos(a), z1 + r1 * math.sin(a)) for a in [facing - lean + 2 * lean * k / 20 for k in range(21)]]
    ring = [Vector((0, *p)) for p in path]
    lengths = [0]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        lengths.append(lengths[-1] + (b - a).length)

    def at(d):
        d %= lengths[-1]
        i = next(k for k in range(len(ring)) if lengths[k + 1] >= d)
        return ring[i].lerp(ring[(i + 1) % len(ring)], (d - lengths[i]) / max(lengths[i + 1] - lengths[i], 1e-9))
    links = 2 * round(lengths[-1] / 0.0159 / 2)
    step = lengths[-1] / links
    verts, faces = [], []
    for k in range(links):
        a, b = at((k - 0.12) * step), at((k + 1.12) * step)
        along = (b - a).normalized()
        up = Vector((0, -along.z, along.y)) * 0.0062
        wide = 0.0085 if k % 2 else 0.0060
        base = len(verts)
        for x in (-0.074 - wide, -0.074 + wide):
            verts += [Vector((x, 0, 0)) + p for p in (a - up, b - up, b + up, a + up)]
        faces += [tuple(base + i for i in f) for f in ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (3, 2, 6, 7))]
    parts.append(s.outward(s.mesh_object('chain', verts, faces, m['gold'])))
    parts.append(s.bevel(s.prism('guide', [(-0.600, 0.200), (-0.520, 0.215), (-0.510, 0.290), (-0.560, 0.320), (-0.625, 0.300)], 'x', -0.092, -0.056, m['black']), 0.004))
    parts.append(disc('front', (-0.074, y0, z0), 0.034, 0.008, m['steel'], 14, round_=0))
    return s.pivot(s.smooth(s.join(parts, 'Arm'), 40), PIVOT)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = materials()
    only = s.argument('--only')
    if only == 'rider':
        return [build_bars(m)], rider.build_rider(POSE, RED, 'moto')[1]
    body = s.smooth(s.join(build_plastics(m) + build_frame(m) + build_engine(m), 'Body'), 34)
    parts = [
        body, build_bars(m), build_fork_low(m), build_arm(m),
        build_wheel('WheelF', FRONT, 0.345, 0.272, 0.080, FRONT_KNOBS, 52, m, False),
        build_wheel('WheelR', REAR, 0.340, 0.246, 0.112, REAR_KNOBS, 46, m, True),
    ]
    return parts, None if only else rider.build_rider(POSE, RED, 'moto')[1]


def main():
    parts, skin = build()
    print('KOLMIOT', ' '.join(f'{p.name} {s.triangles([p])}' for p in parts), '+ kuljettaja', s.triangles([skin] if skin else []))
    if s.argument('--preview'):
        s.preview(s.argument('--preview'))
    elif s.argument('--out'):
        if skin:
            skin.modifiers['bones'].show_render = False
        s.bake_shadows([*parts, *([skin] if skin else [])])
        if skin:
            skin.modifiers['bones'].show_render = True
        s.export(s.argument('--out'))


main()
