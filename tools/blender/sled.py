"""Mallintaa moottorikelkan ja sen kuljettajan ja vie ne GLB-tiedostoksi.

blender -b --factory-startup -P tools/blender/sled.py -- --out public/models/kelkka.glb
blender -b --factory-startup -P tools/blender/sled.py -- --preview kansio [--views front,rear,side,top,back,face]

Kelkka on keksitty malli. Mitat metreinä: keula osoittaa +Y-suuntaan (pelissä -z) ja lumen pinta on tasolla z = 0.
Osat: Body, SkiL ja SkiR (kiertyvät ohjatessa), LinkL ja LinkR (tukivarret), Track (telamatto, jonka muoto "step" siirtää
matto yhden harjan verran eteenpäin), Bars (ohjaustanko) ja Rider (kuljettajan luut).
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rider  # noqa: E402
import shapes as s  # noqa: E402

ORANGE = (0.86, 0.185, 0.012)
SKI_X = 0.52
SKI_Y = 0.86  # olka-akselin kohta
BAR = Vector((0, 0.20, 1.10))
LUG_PITCH = 0.082

POSE = {
    'pelvis': (0, -0.43, 1.005), 'waist': (0, -0.375, 1.135), 'neck': (0, -0.195, 1.505), 'crown': (0, -0.115, 1.735),
}
for name_, (x_, y_, z_) in {
    'shoulder': (0.196, -0.235, 1.425), 'elbow': (0.385, -0.085, 1.215), 'wrist': (0.352, 0.125, 1.140), 'grip': (0.335, 0.190, 1.118),
    'hip': (0.098, -0.415, 0.965), 'knee': (0.268, -0.045, 0.880), 'ankle': (0.318, -0.215, 0.480), 'toe': (0.330, -0.040, 0.405),
}.items():
    POSE[name_ + 'R'] = (x_, y_, z_)
    POSE[name_ + 'L'] = (-x_, y_, z_)


def materials():
    return {
        'paint': s.material('paint', ORANGE, 0.24, 0.05),
        'black': s.material('trim', (0.012, 0.013, 0.015), 0.5),
        'white': s.material('plate', (0.72, 0.73, 0.74), 0.4),
        'glass': s.material('glass', (0.012, 0.014, 0.018), 0.05, 0.0, alpha=0.55),
        'seat': s.material('interior', (0.018, 0.019, 0.022), 0.85),
        'steel': s.material('steel', (0.46, 0.48, 0.51), 0.32, 0.9),
        'rubber': s.material('rubber', (0.014, 0.014, 0.015), 0.85),
        'head': s.material('head', (0.88, 0.94, 1.0), 0.2, emit=3.0),
        'tail': s.material('tail', (1.0, 0.012, 0.006), 0.3, emit=0.9),
        'tailDark': s.material('tailDark', (0.16, 0.004, 0.003), 0.15),
        'spring': s.material('spring', ORANGE, 0.4),
        'snow': s.material('snow', (0.80, 0.86, 0.93), 0.9),
    }


# ---------------------------------------------------------------- katteet

# Asemat keulasta istuimeen: (y, [(x, z) pohjan keskeltä kyljen kautta harjalle])
HULL = [
    (1.265, [(0.028, 0.548), (0.084, 0.560), (0.104, 0.590), (0.092, 0.622), (0.046, 0.636), (0.0, 0.640)]),
    (1.165, [(0.060, 0.470), (0.166, 0.498), (0.196, 0.584), (0.166, 0.676), (0.086, 0.706), (0.0, 0.712)]),
    (0.985, [(0.090, 0.408), (0.236, 0.440), (0.290, 0.584), (0.232, 0.742), (0.112, 0.790), (0.0, 0.800)]),
    (0.760, [(0.110, 0.372), (0.264, 0.396), (0.348, 0.584), (0.272, 0.806), (0.126, 0.876), (0.0, 0.888)]),
    (0.520, [(0.130, 0.360), (0.270, 0.388), (0.362, 0.590), (0.286, 0.850), (0.138, 0.944), (0.0, 0.955)]),
    (0.300, [(0.150, 0.380), (0.250, 0.416), (0.318, 0.610), (0.250, 0.850), (0.128, 0.946), (0.0, 0.957)]),
    (0.110, [(0.150, 0.430), (0.222, 0.466), (0.242, 0.640), (0.186, 0.808), (0.106, 0.884), (0.0, 0.894)]),
    (-0.060, [(0.150, 0.500), (0.190, 0.520), (0.196, 0.640), (0.150, 0.756), (0.090, 0.812), (0.0, 0.820)]),
]


def hull_at(y):
    """Kylkien pisteet kohdassa y suoraan asemien väliltä."""
    for (y0, a), (y1, b) in zip(HULL, HULL[1:]):
        if y1 <= y <= y0:
            t = (y0 - y) / (y0 - y1)
            return [(p[0] * (1 - t) + q[0] * t, p[1] * (1 - t) + q[1] * t) for p, q in zip(a, b)]
    return HULL[-1][1]


def on_hull(side, y, row, lift=0.004):
    """Piste katteen pinnalla: row 0…5 on kohta poikkileikkauksessa."""
    points = hull_at(y)
    i = min(int(row), 4)
    (x0, z0), (x1, z1) = points[i], points[i + 1]
    f = row - i
    normal = Vector((z1 - z0, x0 - x1)).normalized()
    if normal.x < 0 and i < 3:
        normal = -normal
    if normal.y < 0 and i >= 3:
        normal = -normal
    return Vector((side * (x0 + (x1 - x0) * f + normal.x * lift), y, z0 + (z1 - z0) * f + normal.y * lift))


def patch(outline, mat, lift=0.005, depth=0.02, bevel=0.0025):
    """Katteen pintaa seuraava levy kummallekin kyljelle. outline: [(y, row)]."""
    parts = []
    for side in (-1, 1):
        # Tiheä reuna, jotta levy taipuu katteen mukana
        dense = []
        for (y0, r0), (y1, r1) in zip(outline, outline[1:] + outline[:1]):
            steps = max(int(max(abs(y1 - y0) / 0.05, abs(r1 - r0) / 0.34)), 1)
            dense += [(y0 + (y1 - y0) * k / steps, r0 + (r1 - r0) * k / steps) for k in range(steps)]
        cy = sum(p[0] for p in dense) / len(dense)
        cr = sum(p[1] for p in dense) / len(dense)
        n = len(dense)
        verts, faces = [], []
        scales = (1, 0.985, 0.66, 0.33)
        for k, shrink in enumerate(scales):
            verts += [on_hull(side, cy + (y - cy) * shrink, cr + (r - cr) * shrink, -depth if k == 0 else lift) for y, r in dense]
        for k in range(len(scales) - 1):
            faces += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
        verts.append(on_hull(side, cy, cr, lift))
        faces += [((len(scales) - 1) * n + i, (len(scales) - 1) * n + (i + 1) % n, len(verts) - 1) for i in range(n)]
        parts.append(s.outward(s.mesh_object('patch', verts, faces, mat)))
    return parts


def build_hull(m):
    rings = [[(x, y, z) for x, z in half] + [(-x, y, z) for x, z in reversed(half[:-1])] for y, half in HULL]
    hull = s.loft('hull', rings, m['paint'])
    # Alaosa ja etuhelma ovat mustaa muovia.
    hull.data.materials.append(m['black'])
    for poly in hull.data.polygons:
        if poly.center.z < 0.53 or abs(poly.normal.z + 1) < 0.4:
            poly.material_index = 1
    hull = s.bevel(hull, 0.016, 3, 14)
    parts = [hull]
    parts += patch([(1.02, 2.10), (0.78, 2.42), (0.50, 2.46), (0.60, 2.08), (0.86, 1.92)], m['black'])  # ilmanottoaukko
    parts += patch([(0.50, 1.15), (0.24, 1.18), (0.16, 1.92), (0.30, 2.05), (0.46, 1.98)], m['black'])  # kylkiluukku
    parts += patch([(1.10, 2.95), (0.40, 2.92), (0.24, 3.08), (0.36, 3.20), (1.06, 3.16)], m['white'], 0.0035)  # raita
    parts += patch([(0.70, 1.20), (0.55, 1.18), (0.44, 2.02), (0.56, 2.06)], m['white'], 0.0035)
    parts += patch([(0.96, 3.62), (0.62, 3.70), (0.60, 4.05), (0.92, 4.12)], m['black'])  # konepellin aukko
    for row in (2.16, 2.26, 2.36):  # säleet
        parts += patch([(0.86, row), (0.62, row + 0.03), (0.62, row + 0.055), (0.86, row + 0.025)], m['steel'], 0.009)
    parts += patch([(0.22, 1.3), (-0.045, 1.35), (-0.045, 2.75), (0.10, 2.85), (0.20, 2.1)], m['black'])  # polvien kohta
    # Ajovalo: kaksi kapeaa umpiota ja tumma kehys
    for side in (-1, 1):
        frame = s.loft('bezel', [[on_hull(side, y, r, lift) for y, r in ((1.235, 2.95), (1.03, 3.05), (1.04, 3.52), (1.228, 3.80))] for lift in (-0.02, 0.007)], m['black'])
        parts.append(s.bevel(frame, 0.004))
        lens = s.loft('lens', [[on_hull(side, y, r, lift) for y, r in ((1.222, 3.10), (1.055, 3.15), (1.062, 3.42), (1.215, 3.62))] for lift in (0.0, 0.012)], m['head'])
        parts.append(s.bevel(lens, 0.003))
    # Etupuskuri
    for z, reach in ((0.500, 1.300), (0.585, 1.315)):
        path = s.bend([(-0.215, 1.02, z - 0.015), (-0.175, 1.20, z), (-0.085, reach, z + 0.01), (0.085, reach, z + 0.01), (0.175, 1.20, z), (0.215, 1.02, z - 0.015)], 5)
        parts.append(s.tube('bumper', path, 0.0125, m['black'], 8))
    # Tuulilasi
    rings = []
    for z, y, w, back in ((0.955, 0.625, 0.215, 0.13), (1.05, 0.555, 0.222, 0.14), (1.155, 0.470, 0.205, 0.135), (1.235, 0.400, 0.165, 0.11), (1.262, 0.375, 0.120, 0.075)):
        front = [(w * math.sin(a), y - back * (1 - math.cos(a)) * 1.7, z) for a in [math.radians(-78 + 156 * i / 14) for i in range(15)]]
        rings.append(front + [(x * 0.975, yy - 0.006, zz) for x, yy, zz in reversed(front)])
    parts.append(s.loft('screen', rings, m['glass']))
    # Mittaristo
    parts.append(s.box('dash', (0, 0.365, 1.012), (0.23, 0.15, 0.055), m['black'], 0.014))
    return parts


# ---------------------------------------------------------------- tunneli, istuin ja astinlaudat

def build_tunnel(m):
    parts = []
    section = [(0.215, 0.30), (0.222, 0.30), (0.222, 0.560), (0.190, 0.598), (-0.190, 0.598), (-0.222, 0.560), (-0.222, 0.30), (-0.215, 0.30), (-0.215, 0.555), (-0.186, 0.590), (0.186, 0.590), (0.215, 0.555)]
    tunnel = s.loft('tunnel', [[(x, y, z) for x, z in section] for y in (0.20, -0.4, -1.0, -1.36)], m['steel'])
    parts.append(tunnel)
    for side in (-1, 1):
        # Astinlauta: reikälevy, reunaputki ja jalkatila edessä
        parts.append(s.box('board', (side * 0.330, -0.50, 0.322), (0.215, 1.36, 0.016), m['black']))
        for k in range(17):
            parts.append(s.box('tread', (side * 0.330, 0.10 - 0.077 * k, 0.333), (0.180, 0.016, 0.012), m['steel']))
        parts.append(s.tube('edge', s.bend([(side * 0.225, -1.24, 0.330), (side * 0.420, -1.15, 0.322), (side * 0.442, -0.6, 0.322), (side * 0.442, 0.12, 0.330), (side * 0.40, 0.27, 0.42), (side * 0.30, 0.34, 0.52)], 6), 0.013, m['black'], 8))
        parts.append(s.tube('hook', s.bend([(side * 0.235, 0.10, 0.45), (side * 0.36, 0.09, 0.485), (side * 0.440, 0.02, 0.40), (side * 0.442, -0.03, 0.325)], 5), 0.011, m['black'], 8))
        decal = s.prism('decal', [(-0.12, 0.42), (-0.86, 0.42), (-0.96, 0.54), (-0.20, 0.54)], 'x', side * 0.2222, side * 0.2245, m['paint'])
        parts += [decal, s.lettering('TUISKU', 0.098, (side * 0.2262, -0.545, 0.446), side, 0.22, m['white'])]
        # Astinlaudoille ja koteloihin pakkautunut lumi
        parts.append(clump((side * 0.330, -0.86, 0.332), (0.090, 0.30, 0.030), m['snow'], side))
        parts.append(clump((side * 0.300, 0.13, 0.345), (0.075, 0.13, 0.045), m['snow'], side + 5))
    parts.append(clump((0, -1.22, 0.600), (0.165, 0.13, 0.022), m['snow'], 9))
    # Istuin: matala edestä, takana koholla
    outline = [(0.02, 0.60), (0.03, 0.80), (-0.10, 0.865), (-0.45, 0.875), (-0.80, 0.895), (-0.99, 0.905), (-1.05, 0.86), (-1.02, 0.70), (-0.96, 0.60)]
    seat = []
    for x, inset in ((-1.0, 0.05), (-0.93, 0.012), (-0.72, 0), (0.72, 0), (0.93, 0.012), (1.0, 0.05)):
        ring = []
        for y, z in outline:
            wide = 0.118 + 0.052 * min(max((-y) / 0.9, 0), 1)
            low = z < 0.65
            ring.append((x * (wide * (1.12 if low else 1)), y + (inset * 0.8 if y > -0.5 else -inset * -0.8), z - (0 if low else inset * 0.75)))
        seat.append(ring)
    parts.append(s.bevel(s.loft('seat', seat, m['seat']), 0.014, 3, 18))
    for side in (-1, 1):
        parts.append(s.prism('trim', [(-0.14, 0.700), (-0.90, 0.735), (-0.97, 0.775), (-0.16, 0.727)], 'x', side * 0.12, side * 0.1765, m['paint']))
    # Takapää: valo, putkikaari ja roiskeläppä
    parts.append(s.box('light', (0, -1.052, 0.800), (0.200, 0.05, 0.060), m['black'], 0.012))
    parts.append(s.box('tail', (0, -1.078, 0.804), (0.168, 0.014, 0.034), m['tail'], 0.004))
    parts.append(s.tube('rack', s.bend([(-0.205, -1.10, 0.560), (-0.200, -1.36, 0.640), (-0.150, -1.455, 0.665), (0.150, -1.455, 0.665), (0.200, -1.36, 0.640), (0.205, -1.10, 0.560)], 6), 0.0145, m['black'], 8))
    flap = s.loft('flap', [[(x, y, z) for x in (-0.205, -0.1, 0.1, 0.205)] + [(x, y - 0.012, z) for x in (0.205, 0.1, -0.1, -0.205)] for y, z in ((-1.35, 0.592), (-1.44, 0.540), (-1.505, 0.420), (-1.535, 0.270))], m['black'])
    parts.append(flap)
    parts.append(s.box('band', (0, -1.496, 0.462), (0.25, 0.012, 0.050), m['paint'], 0.003))
    # Pakoputken pää ja lämmönvaihtimen rivat
    parts.append(s.tube('exhaust', [(0.20, 0.62, 0.40), (0.255, 0.60, 0.335)], 0.026, m['steel'], 12))
    return parts


def clump(center, size, mat, seed):
    from mathutils import noise
    obj = s.ball('clump', (0, 0, 0), (1, 1, 1), mat, 16, 10)
    for v in obj.data.vertices:
        k = 1 + 0.45 * noise.noise(v.co * 1.9 + Vector((seed * 7.3, 0, 0)))
        v.co = Vector((center[0] + v.co.x * size[0] * k, center[1] + v.co.y * size[1] * k, center[2] + max(v.co.z, -0.1) * size[2] * k))
    return obj


# ---------------------------------------------------------------- telamatto

def convex_path():
    """Pyörien ympäri kireällä oleva matto: ulompien pisteiden kupera verho tiheänä monikulmiona."""
    wheels = [((0.335, 0.385), 0.110), ((0.045, 0.142), 0.110), ((-1.165, 0.150), 0.118)]
    cloud = [(y + r * math.cos(a), z + r * math.sin(a)) for (y, z), r in wheels for a in [2 * math.pi * k / 48 for k in range(48)]]
    cloud = sorted(set(cloud))

    def half(points):
        chain = []
        for p in points:
            while len(chain) > 1 and (chain[-1][0] - chain[-2][0]) * (p[1] - chain[-2][1]) - (chain[-1][1] - chain[-2][1]) * (p[0] - chain[-2][0]) <= 0:
                chain.pop()
            chain.append(p)
        return chain[:-1]
    ring = half(cloud) + half(cloud[::-1])  # vastapäivään (y, z)-tasossa
    ring = [Vector(p) for p in ring]
    lengths = [0]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1]

    def at(d):
        d %= total
        i = next(k for k in range(len(ring)) if lengths[k + 1] >= d)
        a, b = ring[i], ring[(i + 1) % len(ring)]
        f = (d - lengths[i]) / max(lengths[i + 1] - lengths[i], 1e-9)
        return a + (b - a) * f

    def frame(d):
        along = (at(d + 0.012) - at(d - 0.012)).normalized()
        return at(d), along, Vector((along.y, -along.x))  # paikka, suunta ja ulospäin
    return frame, total


def build_track(m):
    frame, total = convex_path()
    count = 2 * round(total / LUG_PITCH / 2)  # harjat toistuvat joka toisen välein
    pitch = total / count
    verts, faces = [], []

    def add(shape, d):
        """shape: [(x, pitkin mattoa, ulospäin)] kahdeksana kulmana."""
        base = len(verts)
        for x, along, out in shape:
            p, _, normal = frame(d + along)
            q = p + normal * out
            verts.append((x, q.x, q.y))
        faces.extend([tuple(base + i for i in face) for face in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))])

    for k in range(count):
        d = k * pitch
        # Matto neljänä palana harjaa kohti, jotta se kiertää pyörät pyöreästi
        for part in range(2):
            a, b = pitch * part / 2, pitch * (part + 1) / 2
            add([(-0.195, a, -0.008), (0.195, a, -0.008), (0.195, b, -0.008), (-0.195, b, -0.008), (-0.195, a, 0.004), (0.195, a, 0.004), (0.195, b, 0.004), (-0.195, b, 0.004)], d)
        # Harjat vuorotellen reunoilla ja keskellä
        spans = [(-0.190, -0.075), (0.075, 0.190)] if k % 2 else [(-0.105, 0.105)]
        for x0, x1 in spans:
            add([(x0, -0.007, 0), (x1, -0.007, 0), (x1, 0.007, 0), (x0, 0.007, 0), (x0, -0.004, 0.044), (x1, -0.004, 0.044), (x1, 0.004, 0.044), (x0, 0.004, 0.044)], d + pitch * 0.25)
    return s.outward(s.mesh_object('Track', verts, faces, m['rubber']))


def build_skid(m):
    """Liukukisko ja pyörät maton sisällä."""
    parts = []
    for x in (-0.115, 0.115):
        parts.append(s.box('rail', (x, -0.53, 0.082), (0.022, 1.10, 0.050), m['black'], 0.006))
        for y, z, r in ((0.045, 0.142, 0.096), (-0.35, 0.098, 0.058), (-0.75, 0.098, 0.058), (-1.165, 0.150, 0.104)):
            parts.append(s.tube('wheel', [(x - 0.022, y, z), (x + 0.022, y, z)], r, m['black'], 18))
    parts.append(s.tube('axle', [(-0.2, -1.165, 0.150), (0.2, -1.165, 0.150)], 0.012, m['steel'], 8))
    parts.append(s.tube('axle', [(-0.2, 0.335, 0.385), (0.2, 0.335, 0.385)], 0.090, m['black'], 14))
    for a, b in (((0, -0.15, 0.10), (0, 0.10, 0.44)), ((0, -0.98, 0.12), (0, -0.62, 0.46))):
        parts.append(s.tube('shock', [a, b], 0.024, m['spring'], 10))
        parts.append(s.tube('arm', [(-0.10, a[1], a[2]), (-0.10, b[1] - 0.1, b[2])], 0.012, m['steel'], 8))
        parts.append(s.tube('arm', [(0.10, a[1], a[2]), (0.10, b[1] - 0.1, b[2])], 0.012, m['steel'], 8))
    return parts


# ---------------------------------------------------------------- sukset, tukivarret ja tanko

def build_ski(side, m):
    x = side * SKI_X
    path = [(-0.62, 0.030), (-0.50, 0.016), (-0.2, 0.012), (0.15, 0.012), (0.40, 0.022), (0.54, 0.070), (0.62, 0.142), (0.665, 0.215)]
    rings = []
    for i, (dy, z) in enumerate(path):
        w = (0.060, 0.078, 0.084, 0.084, 0.080, 0.070, 0.052, 0.030)[i]
        rings.append([(x - w, SKI_Y + dy, z + 0.012), (x - w * 0.35, SKI_Y + dy, z), (x + w * 0.35, SKI_Y + dy, z), (x + w, SKI_Y + dy, z + 0.012), (x + w, SKI_Y + dy, z + 0.030), (x + w * 0.55, SKI_Y + dy, z + 0.020), (x - w * 0.55, SKI_Y + dy, z + 0.020), (x - w, SKI_Y + dy, z + 0.030)])
    ski = s.loft('ski', rings, m['paint'])
    loop = s.tube('loop', s.bend([(x, SKI_Y + 0.655, 0.222), (x, SKI_Y + 0.66, 0.300), (x, SKI_Y + 0.55, 0.292), (x, SKI_Y + 0.36, 0.190), (x, SKI_Y + 0.20, 0.052)], 6), 0.013, m['black'], 8)
    runner = s.box('runner', (x, SKI_Y - 0.05, 0.004), (0.012, 0.72, 0.016), m['steel'])
    saddle = s.prism('saddle', [(SKI_Y - 0.13, 0.034), (SKI_Y + 0.13, 0.034), (SKI_Y + 0.055, 0.135), (SKI_Y - 0.055, 0.135)], 'x', x - 0.030, x + 0.030, m['black'])
    leg = s.tube('leg', [(x, SKI_Y, 0.12), (x - side * 0.045, SKI_Y - 0.075, 0.430)], 0.024, m['black'], 12)
    snow = clump((x, SKI_Y - 0.36, 0.036), (0.062, 0.21, 0.030), m['snow'], side + 3)
    obj = s.join([s.bevel(ski, 0.004), loop, runner, s.bevel(saddle, 0.006), leg, snow], 'SkiR' if side > 0 else 'SkiL')
    return s.pivot(s.smooth(obj, 40), (x, SKI_Y - 0.03, 0.20))


def build_arm(side, m):
    """Tukivarret ja iskunvaimennin: kiertyvät kelkan kyljen ympäri, kun suksi nousee."""
    outer = Vector((side * (SKI_X - 0.040), SKI_Y - 0.055, 0.30))
    parts = []
    for z, drop in ((0.545, 0.085), (0.440, -0.030)):
        tip = outer + Vector((0, -0.01, drop))
        parts.append(s.tube('a', [(side * 0.185, SKI_Y + 0.13, z), tip], 0.0135, m['black'], 8))
        parts.append(s.tube('a', [(side * 0.185, SKI_Y - 0.21, z), tip], 0.0135, m['black'], 8))
    low, high = outer.lerp(Vector((side * 0.185, SKI_Y, 0.44)), 0.22) + Vector((0, 0.02, 0.02)), Vector((side * 0.215, SKI_Y + 0.03, 0.715))
    parts.append(s.tube('damper', [low, high], 0.0175, m['steel'], 10))
    turns = 7
    coil = []
    axis = high - low
    a = axis.cross(Vector((0, 1, 0))).normalized()
    b = axis.normalized().cross(a)
    for k in range(turns * 10 + 1):
        t = 0.24 + 0.62 * k / (turns * 10)
        angle = 2 * math.pi * k / 10
        coil.append(low + axis * t + (a * math.cos(angle) + b * math.sin(angle)) * 0.034)
    parts.append(s.tube('coil', coil, 0.0055, m['spring'], 5))
    obj = s.join(parts, 'LinkR' if side > 0 else 'LinkL')
    return s.pivot(s.smooth(obj, 40), (side * 0.185, SKI_Y, 0.47))


def build_bars(m):
    """Ohjaustanko, kädensijat, käsisuojat ja vivut."""
    x, y, z = BAR
    parts = [s.tube('post', [(0, 0.330, 0.93), (0, y + 0.01, z + 0.005)], 0.022, m['black'], 10)]
    parts.append(s.box('pad', (0, y + 0.012, z + 0.012), (0.150, 0.052, 0.058), m['paint'], 0.016))
    bar = s.bend([(-0.400, y - 0.028, z + 0.018), (-0.285, y - 0.010, z + 0.018), (-0.120, y, z), (0.120, y, z), (0.285, y - 0.010, z + 0.018), (0.400, y - 0.028, z + 0.018)], 6)
    parts.append(s.tube('bar', bar, 0.0115, m['black'], 8))
    for side in (-1, 1):
        parts.append(s.tube('grip', [(side * 0.268, y - 0.006, z + 0.018), (side * 0.405, y - 0.028, z + 0.018)], 0.0175, m['rubber'], 12))
        guard = []
        for t, w in ((0, 0.030), (0.3, 0.052), (0.7, 0.056), (1, 0.034)):
            gx = side * (0.200 + 0.225 * t)
            gy = y + 0.040 + 0.062 * math.sin(math.pi * (0.25 + 0.6 * t))
            guard.append([(gx, gy, z + 0.030 - w), (gx, gy + 0.008, z + 0.030 - w), (gx, gy + 0.013, z + 0.030), (gx, gy + 0.008, z + 0.030 + w), (gx, gy, z + 0.030 + w), (gx, gy + 0.004, z + 0.030)])
        parts.append(s.bevel(s.loft('guard', guard, m['paint']), 0.003))
        parts.append(s.tube('lever', s.bend([(side * 0.225, y + 0.020, z + 0.016), (side * 0.30, y + 0.042, z + 0.012), (side * 0.375, y + 0.034, z + 0.012)], 4), 0.006, m['steel'], 6))
    return s.pivot(s.smooth(s.join(parts, 'Bars'), 40), (0, 0.27, 1.0))


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = materials()
    only = s.argument('--only')  # esikatselussa voi rakentaa pelkän kelkan tai kuljettajan
    if only == 'rider':
        return [build_bars(m)], rider.build_rider(POSE, ORANGE)[1]
    body = s.smooth(s.join(build_hull(m) + build_tunnel(m) + build_skid(m), 'Body'), 32)
    parts = [body, build_track(m), build_bars(m)]
    for side in (-1, 1):
        parts += [build_ski(side, m), build_arm(side, m)]
    return parts, None if only else rider.build_rider(POSE, ORANGE)[1]


def add_step(track):
    """Telamaton toinen muoto: jokainen piste kaksi harjaväliä eteenpäin, joten matto näyttää samalta kuin alussa."""
    frame, total = convex_path()
    pitch = total / (2 * round(total / LUG_PITCH / 2))
    # Pisteen paikka maton pituudella ja etäisyys siitä haetaan tiheästä taulukosta.
    table = [(k * total / 2400, *frame(k * total / 2400)) for k in range(2400)]
    track.shape_key_add(name='Basis')
    step = track.shape_key_add(name='step')
    for v in track.data.vertices:
        p = Vector((v.co.y, v.co.z))
        d, base, along, out = min(table, key=lambda row: (row[1] - p).length_squared)
        lift, shift = (p - base).dot(out), (p - base).dot(along)
        q, along2, out2 = frame(d - 2 * pitch)
        q = q + out2 * lift + along2 * shift
        step.data[v.index].co = (v.co.x, q.x, q.y)


def main():
    parts, skin = build()
    print('KOLMIOT', s.triangles(parts), '+ kuljettaja', s.triangles([skin] if skin else []))
    if s.argument('--preview'):
        s.preview(s.argument('--preview'))
    elif s.argument('--out'):
        track = next(p for p in parts if p.name == 'Track')
        skin.modifiers['bones'].show_render = False
        s.bake_shadows([*parts, skin])
        skin.modifiers['bones'].show_render = True
        add_step(track)
        s.export(s.argument('--out'))


main()
