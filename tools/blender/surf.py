"""Shortboard ja surffaaja. Ajo:

blender -b --factory-startup -P tools/blender/surf.py -- --out public/models/surffi.glb
blender -b --factory-startup -P tools/blender/surf.py -- --preview kansio [--views front,rear,side,left,top,back,face]

Keula osoittaa suuntaan +y ja pohja on tasolla z = 0. Merkit ja kuviointi ovat keksittyjä.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shapes as s  # noqa: E402
import surfer  # noqa: E402

LONG = 1.84  # 6'0"
HALF = LONG / 2
TEAL = (0.010, 0.215, 0.235)
CORAL = (0.72, 0.120, 0.045)
FIN_AT = {'side': (-0.60, 0.128), 'back': (-0.785, 0.0)}


def materials():
    return {
        'board': s.material('paint', (0.80, 0.80, 0.77), 0.16),
        'teal': s.material('stripe', TEAL, 0.18),
        'coral': s.material('stripe2', CORAL, 0.18),
        'wax': s.material('wax', (0.66, 0.65, 0.60), 0.9),
        'pad': s.material('pad', (0.022, 0.024, 0.027), 0.85),
        'stringer': s.material('stringer', (0.30, 0.19, 0.09), 0.35),
        'fin': s.material('fin', (0.020, 0.030, 0.034), 0.22),
        'finEdge': s.material('finEdge', CORAL, 0.25),
        'ink': s.material('ink', (0.030, 0.035, 0.040), 0.3),
        'plug': s.material('plug', (0.03, 0.03, 0.03), 0.5),
    }


def outline(y):
    """Laudan puolikas leveys: terävä nokka, levein kohta hieman keskikohdan takana ja pyöristetty squash-pyrstö."""
    t = (y + HALF) / LONG  # 0 pyrstö, 1 nokka
    wide = 0.245
    if t > 0.45:
        k = (t - 0.45) / 0.55
        return wide * max(1 - k ** 2.35, 0) ** 0.86
    k = (0.45 - t) / 0.45
    return wide * (1 - 0.46 * k ** 2.1) * min(1, (max(t, 0) / 0.012) ** 0.35 if t < 0.012 else 1)


def rocker(y):
    t = (y + HALF) / LONG
    return 0.125 * max((t - 0.42) / 0.58, 0) ** 2.5 + 0.050 * max((0.42 - t) / 0.42, 0) ** 2.2


def thick(y):
    t = (y + HALF) / LONG
    return 0.060 * (1 - 0.72 * abs((t - 0.52) / 0.52) ** 2.6) + 0.002


def deck_at(x, y):
    """Kannen korkeus: hieman kupera."""
    w = max(outline(y), 1e-4)
    return rocker(y) + thick(y) * (1 - 0.42 * min(abs(x) / w, 1) ** 2.6)


def build_hull(m):
    rows = 74
    rings = []
    for i in range(rows + 1):
        a = i / rows
        y = -HALF + LONG * (a - 0.06 * math.sin(2 * math.pi * a) / math.pi)
        w, h, base = max(outline(y), 0.0012), thick(y), rocker(y)
        ring = []
        for k in range(17):  # kansi oikealta vasemmalle
            x = 1 - 2 * k / 16
            x = math.copysign(abs(x) ** 0.86, x)
            ring.append(Vector((x * w * 0.965, y, deck_at(x * w * 0.965, y))))
        for x, z in ((-1.0, 0.40), (-0.985, 0.20), (-0.90, 0.055), (-0.62, 0.028), (-0.30, 0.050), (0.0, 0.030), (0.30, 0.050), (0.62, 0.028), (0.90, 0.055), (0.985, 0.20), (1.0, 0.40)):
            ring.append(Vector((x * w, y, base + h * z)))
        rings.append(ring)
    hull = s.loft('hull', rings, m['board'])
    # Kuviointi leikataan pintaan, joten rajat ovat terävät: vino leveä raita nokassa ja kaksi kapeaa pyrstössä.
    for name in ('teal', 'coral', 'stringer'):
        hull.data.materials.append(m[name])
    slant = Vector((0.55, 1, 0)).normalized()
    marks = [(0.500, 0.615, 1), (0.640, 0.668, 2), (-0.440, -0.425, 1), (-0.405, -0.390, 2)]
    bm = bmesh.new()
    bm.from_mesh(hull.data)
    cuts = [(slant * d, slant) for low, high, _ in marks for d in (low, high)] + [(Vector((x, 0, 0)), Vector((1, 0, 0))) for x in (-0.0028, 0.0028)]
    for point, normal in cuts:
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=point, plane_no=normal, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(hull.data)
    bm.free()
    for poly in hull.data.polygons:
        d = poly.center.dot(slant)
        poly.material_index = next((kind for low, high, kind in marks if low < d < high), 3 if abs(poly.center.x) < 0.0028 else 0)
    return s.smooth(hull, 50)


def patch(name, inside, lift, mat, step=0.011, y0=-0.9, y1=0.7):
    """Ohut kerros kannen päällä alueella inside(x, y)."""
    nx, ny = round(0.5 / step), round((y1 - y0) / step)
    verts, faces, ids = [], [], {}
    for i in range(ny + 1):
        for k in range(nx + 1):
            x, y = -0.25 + 0.5 * k / nx, y0 + (y1 - y0) * i / ny
            if inside(x, y):
                ids[(i, k)] = len(verts)
                edge = min(inside(x + dx, y + dy) for dx, dy in ((step, 0), (-step, 0), (0, step), (0, -step)))
                verts.append(Vector((x, y, deck_at(x, y) + (lift(x, y) if edge else -0.001))))
    for (i, k), a in ids.items():
        corners = [ids.get(c) for c in ((i, k + 1), (i + 1, k + 1), (i + 1, k))]
        if None not in corners:
            faces.append((a, *corners))
    return s.mesh_object(name, verts, faces, mat)


def build_wax(m):
    """Vahakerros: nystyinen ja epätasainen reunasta, kulunut jalkojen kohdalta."""
    def inside(x, y):
        rag = 0.030 * noise.noise(Vector((x * 9, y * 9, 1.0))) + 0.014 * noise.noise(Vector((x * 31, y * 31, 5.0)))
        return -0.50 + rag < y < 0.44 + rag * 2 and abs(x) < outline(y) - 0.050 + rag and abs(x) > 0.0

    def lift(x, y):
        bump = noise.noise(Vector((x * 85, y * 85, 0)))
        worn = math.exp(-((y - 0.24) / 0.10) ** 2 - (x / 0.13) ** 2)
        return 0.0012 + 0.0022 * max(bump, -0.2) * (1 - 0.7 * worn)
    return s.smooth(patch('wax', inside, lift, m['wax'], 0.0125, -0.56, 0.52), 70)


def build_pad(m):
    """Takajalan tarramatto: kolme palaa, urat ja korotettu takareuna."""
    parts = []
    for low, high in ((-0.112, -0.040), (-0.034, 0.034), (0.040, 0.112)):
        def inside(x, y, low=low, high=high):
            return -0.845 < y < -0.535 + 0.10 * abs(x) and low < x < high and abs(x) < outline(y) - 0.02

        def lift(x, y):
            kick = max((-0.775 - y) / 0.07, 0)
            groove = 0.0012 if round((x + y) / 0.011) % 2 else 0
            return 0.0045 + groove + 0.024 * min(kick, 1) ** 1.5
        parts.append(patch('pad', inside, lift, m['pad'], 0.0068, -0.86, -0.50))
    return s.smooth(s.join(parts, 'pad'), 40)


def fin(place, cant, toe, size, m):
    """Evä: taaksepäin kaartuva profiili, joka ohenee reunoihin."""
    rings = []
    for i in range(9):
        t = i / 8
        lead = 0.058 - 0.110 * t ** 1.35  # etureuna taaksepäin
        trail = -0.052 - 0.062 * t ** 0.8 + 0.004 * math.sin(math.pi * t)
        if t == 1:
            lead = trail + 0.010
        fat = 0.0042 * (1 - 0.72 * t)
        ring = []
        for k in range(10):
            a = 2 * math.pi * k / 10
            along = (lead + trail) / 2 + (lead - trail) / 2 * math.cos(a)
            ring.append(Vector((fat * math.sin(a), along, -t * 0.114)) * size)
        rings.append(ring)
    obj = s.loft('fin', rings, m['fin'])
    obj.data.materials.append(m['finEdge'])
    for poly in obj.data.polygons:
        if poly.center.z < -0.080 * size:
            poly.material_index = 1
    obj.data.transform(Matrix.Translation(place) @ Matrix.Rotation(toe, 4, 'Z') @ Matrix.Rotation(cant, 4, 'Y'))
    return s.smooth(obj, 45)


def build_marks(m):
    """Keksitty merkki kannessa nokan lähellä ja pohjassa."""
    parts = []
    for text, height, y, side in (('ULAPPA', 0.062, 0.30, -1), ('ULAPPA', 0.110, 0.02, -1), ('6\'0"', 0.026, -0.06, 1)):
        word = s.lettering(text, height, (0, 0, 0), 1, 0.12, m['ink'])  # teksti yz-tasossa
        for v in word.data.vertices:
            along, up, out = v.co.y, v.co.z - height * 0.35, v.co.x
            if side < 0:
                x, yy = -up, y + along  # pohja: luetaan alhaalta
                w, h = max(outline(yy), 1e-3), thick(yy)
                v.co = (x, yy, rocker(yy) + h * 0.030 - 0.0015 - max(out, 0))
            else:
                x, yy = 0.075 + along * 0.0 + up, y + along
                v.co = (x, yy, deck_at(x, yy) + 0.0012 + max(out, 0) * 0.3)
        parts.append(word)
    return parts


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = materials()
    parts = [build_hull(m), build_wax(m), build_pad(m), *build_marks(m)]
    y, x = FIN_AT['side']
    for way in (-1, 1):
        parts.append(fin((way * x, y, rocker(y) + 0.004), way * math.radians(-7), way * math.radians(3), 1.0, m))
    y, x = FIN_AT['back']
    parts.append(fin((x, y, rocker(y) + 0.004), 0, 0, 0.94, m))
    plug = Vector((0, -0.872, deck_at(0, -0.872) + 0.003))
    parts.append(s.tube('plug', [plug + Vector((0, 0, -0.006)), plug + Vector((0, 0, 0.002))], 0.013, m['plug'], 14))
    board = s.join(parts, 'Board')
    if s.argument('--only') == 'board':
        return [board], None
    deck = [deck_at(0, 0.235) + 0.002, deck_at(0, -0.545) + 0.005]
    return [board], surfer.build(TEAL, deck, plug)[1]


def main():
    parts, skin = build()
    print('KOLMIOT', ' '.join(f'{p.name} {s.triangles([p])}' for p in parts), '+ surffaaja', s.triangles([skin] if skin else []))
    if s.argument('--preview'):
        s.preview(s.argument('--preview'), (0, -0.1, 0.8))
    elif s.argument('--out'):
        if skin:
            skin.modifiers['bones'].show_render = False
        s.bake_shadows([*parts, *([skin] if skin else [])])
        if skin:
            skin.modifiers['bones'].show_render = True
        s.export(s.argument('--out'))


main()
