"""Surffaaja märkäpuvussa. Luut ja sidonta ovat samat kuin muilla kuljettajilla (rider.py), mutta puku, pää ja paljaat jalat ovat omat.

Vartalo muotoillaan kasvot kohti +y ja jalat levällään sivuille, ja lopuksi se käännetään laudan päälle: surffaaja seisoo
sivuttain vasen jalka edessä ja rinta aaltoa (+x) kohti.
"""
import math

import bpy
from mathutils import Matrix, Vector, noise

import rider as r
import shapes as s

POSE = {
    'pelvis': (0, -0.10, 0.790), 'waist': (0, -0.055, 0.925), 'neck': (0, 0.075, 1.345), 'crown': (0, 0.125, 1.600),
}
for side_, way_ in (('L', -1), ('R', 1)):
    front = way_ < 0
    POSE.update({
        'shoulder' + side_: (way_ * 0.180, 0.045, 1.290), 'elbow' + side_: (way_ * 0.425, 0.090, 1.150), 'wrist' + side_: (way_ * 0.625, 0.215, 1.130), 'grip' + side_: (way_ * 0.690, 0.265, 1.125),
        'hip' + side_: (way_ * 0.095, -0.095, 0.765), 'knee' + side_: (way_ * 0.275, 0.185, 0.455), 'ankle' + side_: (way_ * 0.390, -0.030, 0.085),
        'toe' + side_: (way_ * 0.390 + (-0.085 if front else 0.015), 0.120 if front else 0.140, 0.022),
    })


def materials(accent):
    return {
        'suit': s.material('neoprene', (0.012, 0.014, 0.018), 0.42),
        'panel': s.material('panel', accent, 0.5),
        'seam': s.material('seam', (0.30, 0.33, 0.35), 0.6),
        'skin': s.material('skin', (0.47, 0.255, 0.160), 0.55),
        'lips': s.material('lips', (0.36, 0.135, 0.105), 0.5),
        'hair': s.material('hair', (0.055, 0.032, 0.018), 0.38),
        'eye': s.material('eye', (0.62, 0.60, 0.57), 0.2),
        'iris': s.material('iris', (0.03, 0.022, 0.016), 0.15),
    }


def limb(points, radii, mat):
    return r.limb(points, radii, mat)


def build_suit(j, m):
    """Ihonmyötäinen puku: lihakset näkyvät, ja neopreeni poimuttuu vain taipeissa."""
    mat = m['suit']
    back = math.atan2(j['neck'].y - j['waist'].y, j['neck'].z - j['waist'].z)
    spine = lambda t: j['waist'].lerp(j['neck'], t)
    parts = [
        r.oval(j['pelvis'] + Vector((0, -0.004, 0.0)), (0.156, 0.112, 0.120), 0, mat),
        r.oval(j['pelvis'].lerp(j['waist'], 0.55), (0.148, 0.103, 0.17), -back, mat),
        r.oval(spine(0.12), (0.142, 0.099, 0.20), -back, mat),
        r.oval(spine(0.32), (0.146, 0.102, 0.20), -back, mat),
        r.oval(spine(0.58) + Vector((0, 0.006, 0)), (0.166, 0.113, 0.185), -back, mat),
        r.oval(spine(0.80), (0.168, 0.092, 0.095), -back, mat),
        r.oval(j['neck'] + Vector((0, -0.010, -0.030)), (0.072, 0.066, 0.070), 0, mat),
        *limb([spine(0.93), j['neck'].lerp(j['crown'], 0.12)], [0.062, 0.056], mat),
    ]
    for way in (-1, 1):  # rintalihakset ja lapaluut
        parts.append(r.oval(spine(0.68) + Vector((way * 0.078, 0.072, 0)), (0.080, 0.042, 0.066), -back, mat))
        parts.append(r.oval(spine(0.70) + Vector((way * 0.085, -0.068, 0)), (0.072, 0.036, 0.095), -back, mat))
        parts.append(r.oval(j['pelvis'] + Vector((way * 0.066, -0.048, -0.030)), (0.080, 0.068, 0.088), 0, mat))
    for side in 'LR':
        sh, el, wr = j['shoulder' + side], j['elbow' + side], j['wrist' + side]
        hip, knee, ankle = j['hip' + side], j['knee' + side], j['ankle' + side]
        parts += limb([sh.lerp(spine(0.86), 0.5), sh], [0.070, 0.068], mat)
        parts += limb([sh, el], [0.069, 0.056, 0.047, 0.042], mat)
        parts += limb([el, wr], [0.042, 0.047, 0.038, 0.029], mat)
        parts += limb([hip, knee], [0.092, 0.088, 0.074, 0.058], mat)
        parts += limb([knee, ankle], [0.056, 0.053, 0.042, 0.035], mat)
        shin = (ankle - knee).normalized()
        calf = Vector((0, -shin.z, shin.y)).normalized() if shin.z else Vector((0, -1, 0))
        calf = calf if calf.y < 0 else -calf
        parts += limb([knee.lerp(ankle, 0.14) + calf * 0.014, knee.lerp(ankle, 0.32) + calf * 0.026, knee.lerp(ankle, 0.62) + calf * 0.010], [0.036, 0.047, 0.030], mat)
        parts.append(s.ball('kneecap', knee + Vector((0, 0.020, 0.004)), (0.046, 0.042, 0.050), mat, 14, 8))
    suit = s.join(parts, 'suit')
    s.modify(suit, 'REMESH', mode='VOXEL', voxel_size=0.0095, use_smooth_shade=True)
    s.modify(suit, 'SMOOTH', factor=0.5, iterations=14)
    joints = [(j[a + side], j[b + side] if b + side in j else j[b], j[c + side], deep) for side in 'LR' for a, b, c, deep in
              (('elbow', 'shoulder', 'wrist', 1.0), ('knee', 'hip', 'ankle', 1.0), ('hip', 'waist', 'knee', 0.9), ('shoulder', 'neck', 'elbow', 0.6), ('ankle', 'knee', 'toe', 0.6))]
    normals = [v.normal.copy() for v in suit.data.vertices]
    for v, normal in zip(suit.data.vertices, normals):
        p, lift = v.co, 0.0
        for joint, a, b, deep in joints:
            near = math.exp(-((p - joint).length / 0.075) ** 2) * deep
            if near > 0.03:
                lift += near * 0.0032 * math.sin(((p - joint).dot((b - a).normalized()) + 0.012 * noise.noise(p * 16)) * 260)
        v.co = p + normal * lift
    return suit


def dress(suit, j, m):
    """Tumma puku, värilliset olkapäät ja kyljet, vaaleat saumat ja lyhyempi lahje."""
    suit.data.materials.clear()
    order = ['suit', 'panel', 'seam']
    for name in order:
        suit.data.materials.append(m[name])
    up = (j['neck'] - j['waist']).normalized()
    planes = [(j['waist'] + up * h, up, None) for h in (0.262, 0.254)]
    bands = []
    for side in 'LR':
        for a, b, places in (('shoulder', 'elbow', (0.60, 0.635)), ('hip', 'knee', (0.70, 0.725)), ('elbow', 'wrist', (0.86, 0.90))):
            a, b = j[a + side], j[b + side]
            bands.append((a, b, places))
            planes += [(a.lerp(b, t), (b - a).normalized(), (a, b)) for t in places]
    r.cut(suit, planes, 1e-5)
    for poly in suit.data.polygons:
        p = poly.center
        near = [(*r.segment_distance(p, a, b), places) for a, b, places in bands]
        distance, t, (low, high) = min(near, key=lambda n: n[0])
        kind = [0, 1, 2][near.index(min(near, key=lambda n: n[0])) % 3]
        height = (p - j['waist']).dot(up)
        name = 'suit'
        if kind == 0 and distance < 0.085 and 0.02 < t:
            name = 'panel' if t < low else 'seam' if t < high else 'suit'
        elif kind == 1 and distance < 0.12 and t > 0.05:
            name = 'seam' if low < t < high else 'suit'
        elif kind == 2 and distance < 0.06:
            name = 'seam' if low < t < high else 'suit'
        elif height > 0.254:
            name = 'panel' if height > 0.262 else 'seam'
        poly.material_index = order.index(name)
    return suit


def lettered(j, m, text, height, up_part, behind, surface_of):
    """Keksitty merkki puvun rinnassa tai selässä: teksti painetaan pinnan muotoon."""
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromObject(surface_of, bpy.context.evaluated_depsgraph_get())
    word = s.lettering(text, height, (0, 0, 0), 1, 0.0, m['seam'])
    up = (j['neck'] - j['waist']).normalized()
    out = Vector((0, -up.z, up.y)).normalized() * (1 if behind else -1)
    middle = j['waist'].lerp(j['neck'], up_part)
    for v in word.data.vertices:
        x = v.co.y * (1 if behind else -1)
        place, normal, _, _ = tree.ray_cast(middle + Vector((x, 0, 0)) + up * v.co.z + out * 0.5, -out)
        if place:
            v.co = place + normal * (0.0015 + max(v.co.x, 0))
    return word


def build_head(j, m):
    """Pää lyhyillä märillä hiuksilla. Muoto sulautetaan perusosista."""
    c = j['neck'].lerp(j['crown'], 0.60)
    skin = m['skin']
    parts = [
        s.ball('skull', (0, -0.012, 0.030), (0.076, 0.096, 0.088), skin, 28, 18),
        s.ball('face', (0, 0.026, -0.020), (0.062, 0.066, 0.078), skin, 24, 16),
        s.ball('jaw', (0, 0.036, -0.066), (0.046, 0.050, 0.036), skin, 20, 12),
        s.ball('chin', (0, 0.072, -0.084), (0.020, 0.016, 0.015), skin, 14, 8),
        s.ball('brow', (0, 0.070, 0.022), (0.046, 0.018, 0.012), skin, 18, 10),
        *[s.ball('cheek', (way * 0.036, 0.058, -0.022), (0.022, 0.024, 0.022), skin, 14, 8) for way in (-1, 1)],
        *r.limb([(0, 0.082, 0.014), (0, 0.098, -0.012), (0, 0.101, -0.022)], [0.008, 0.011, 0.0125], skin),
        *[s.ball('nostril', (way * 0.009, 0.090, -0.025), (0.008, 0.010, 0.007), skin, 10, 6) for way in (-1, 1)],
        s.ball('mouth', (0, 0.080, -0.050), (0.022, 0.012, 0.012), skin, 14, 8),
        *[s.ball('ear', (way * 0.077, -0.004, -0.004), (0.009, 0.020, 0.030), skin, 12, 8) for way in (-1, 1)],
        *r.limb([(0, -0.012, -0.050), (0, -0.030, -0.120), (0, -0.040, -0.165)], [0.052, 0.050, 0.055], skin),
    ]
    head = s.join(parts, 'head')
    s.modify(head, 'REMESH', mode='VOXEL', voxel_size=0.0048, use_smooth_shade=True)
    s.modify(head, 'SMOOTH', factor=0.5, iterations=4)
    for v in head.data.vertices:  # silmäkuopat
        for way in (-1, 1):
            d = Vector(((v.co.x - way * 0.029) / 0.017, (v.co.z - 0.004) / 0.012))
            if v.co.y > 0.04:
                v.co.y -= 0.010 * math.exp(-d.length_squared)
    s.modify(head, 'DECIMATE', ratio=0.32)
    head.data.materials.clear()
    head.data.materials.append(skin)
    head.data.materials.append(m['lips'])
    for poly in head.data.polygons:
        x, y, z = poly.center
        if y > 0.075 and -0.060 < z < -0.043 and abs(x) < 0.021:
            poly.material_index = 1
        poly.use_smooth = True
    extra = []
    for way in (-1, 1):
        extra.append(s.ball('eye', (way * 0.029, 0.0685, 0.003), (0.0125, 0.009, 0.0068), m['eye'], 14, 8))
        extra.append(s.ball('iris', (way * 0.0285, 0.0755, 0.003), (0.0050, 0.0028, 0.0054), m['iris'], 10, 6))
        extra.append(s.tube('eyebrow', s.bend([(way * 0.013, 0.087, 0.021), (way * 0.029, 0.084, 0.026), (way * 0.045, 0.071, 0.020)], 4), 0.0032, m['hair'], 6))
    # Märät hiukset: tuppoja, jotka valuvat otsalta taaksepäin ja niskaan
    hair = s.ball('hair', (0, 0, 0), (0.082, 0.103, 0.094), m['hair'], 44, 28)
    for v in hair.data.vertices:
        x, y, z = v.co
        a = math.atan2(x, y)
        clump = 0.5 + 0.5 * math.sin(a * 17 + 9 * noise.noise(v.co * 14) + z * 26)
        v.co *= 1 + 0.030 * (clump - 0.55) + 0.018 * noise.noise(v.co * 32)
        v.co += Vector((0, -0.014, 0.031))
    line = lambda x, y: 0.050 + 0.024 * (y > 0.03) - 0.05 * min(max((0.055 - y) / 0.05, 0), 1) - 0.085 * min(max((0.0 - y) / 0.06, 0), 1)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < line(v.co.x, v.co.y) + 0.010 * noise.noise(v.co * 60)], context='VERTS')
    bm.to_mesh(hair.data)
    bm.free()
    s.modify(hair, 'SOLIDIFY', thickness=0.010, offset=-1)
    locks = []
    for k in range(15):
        a = math.radians(-128 + 256 * k / 14)
        back = 0.5 - 0.5 * math.cos(a)
        x, y = 0.079 * math.sin(a), -0.014 + 0.096 * math.cos(a)
        if y > 0.0:
            continue
        top = Vector((x, y, line(x, y) + 0.018))
        fall = 0.028 + 0.030 * back + 0.012 * noise.noise(Vector((k * 1.7, 0, 0)))
        locks.append(s.tube('lock', s.bend([top + Vector((-x * 0.10, 0.008, 0.012)), top + Vector((-x * 0.10, 0.010, -fall * 0.5)), top + Vector((-x * 0.22, 0.022, -fall))], 3), lambda t: 0.013 * (1 - 0.8 * t) + 0.001, m['hair'], 6))
    head = s.join([head, *extra, s.smooth(hair, 60), *locks], 'head')
    head.data.transform(Matrix.Translation(c) @ Matrix.Rotation(math.radians(-3), 4, 'X'))
    return head


def build_foot(j, side, m):
    """Paljas jalka: kantapää, jalkapöytä ja varpaat."""
    ankle, toe = j['ankle' + side], j['toe' + side]
    ahead = Vector((toe.x - ankle.x, toe.y - ankle.y, 0)).normalized()
    out = Vector((ahead.y, -ahead.x, 0)) * (1 if side == 'R' else -1)  # ulkosyrjä
    sole = 0.0
    rings = []
    for d, w, top, shift in ((-0.062, 0.018, 0.034, 0), (-0.050, 0.030, 0.058, 0), (-0.018, 0.034, 0.090, 0), (0.030, 0.034, 0.082, 0.002), (0.080, 0.040, 0.054, 0.004), (0.125, 0.047, 0.036, 0.002), (0.152, 0.046, 0.027, 0.0)):
        middle = Vector((ankle.x, ankle.y, sole)) + ahead * d + out * shift
        rings.append([middle + out * (w * x) + Vector((0, 0, top * h)) for x, h in ((-0.70, 0.0), (0.70, 0.0), (0.98, 0.16), (1.0, 0.42), (0.72, 0.80), (0.0, 1.0), (-0.72, 0.84), (-1.0, 0.46), (-0.98, 0.16))])
    parts = [s.modify(s.loft('foot', rings, m['skin']), 'SUBSURF', levels=1, render_levels=1)]
    base = Vector((ankle.x, ankle.y, sole)) + ahead * 0.140
    for k, (x, long, size) in enumerate(((-0.034, 0.058, 0.0150), (-0.012, 0.054, 0.0105), (0.006, 0.046, 0.0098), (0.022, 0.037, 0.0092), (0.036, 0.026, 0.0088))):
        a = base + out * x + Vector((0, 0, size * 1.05))
        parts += r.limb([a, a + ahead * long * 0.55 + Vector((0, 0, 0.003)), a + ahead * long], [size * 1.05, size, size * 0.92], m['skin'])
    parts += r.limb([ankle + Vector((0, 0, -0.022)), ankle.lerp(j['knee' + side], 0.14)], [0.034, 0.033], m['skin'])
    return s.smooth(s.modify(s.join(parts, 'foot'), 'DECIMATE', ratio=0.4), 80)


def build_hand(j, side, m):
    """Avoin käsi, sormet hieman harallaan ja peukalo sivulla."""
    wrist, grip = j['wrist' + side], j['grip' + side]
    ahead = (grip - wrist).normalized()
    up = Vector((0, 0, 1))
    across = up.cross(ahead).normalized() * (1 if side == 'R' else -1)  # peukalon puoli (eteen)
    up = ahead.cross(across).normalized()
    up = up if up.z > 0 else -up
    skin = m['skin']
    parts = r.limb([wrist.lerp(j['elbow' + side], 0.14), wrist, wrist + ahead * 0.025], [0.028, 0.026, 0.026], skin)
    rings = []
    for d, w, h in ((0.010, 0.026, 0.017), (0.040, 0.037, 0.016), (0.075, 0.041, 0.013), (0.092, 0.039, 0.011)):
        rings.append([wrist + ahead * d + across * (w * math.cos(a)) + up * (h * math.sin(a)) for a in [2 * math.pi * k / 12 for k in range(12)]])
    parts.append(s.loft('palm', rings, skin))
    for k, (x, long) in enumerate(((0.030, 0.070), (0.010, 0.079), (-0.011, 0.073), (-0.030, 0.057))):
        a = wrist + ahead * 0.086 + across * x
        way = (ahead + across * (x * 4.2)).normalized()
        parts += r.limb([a, a + way * long * 0.5 + up * 0.004, a + way * long - up * 0.006], [0.0098, 0.0088, 0.0072], skin)
    a = wrist + ahead * 0.026 + across * 0.028
    parts += r.limb([a, a + ahead * 0.026 + across * 0.026, a + ahead * 0.056 + across * 0.040], [0.0125, 0.0105, 0.0085], skin)
    return s.smooth(s.modify(s.join(parts, 'hand'), 'DECIMATE', ratio=0.4), 80)


def build_leash(ankle, plug, m):
    """Turvanaru: nilkan tarra ja naru, joka laskeutuu kannelle ja kulkee pyrstön kiinnikkeeseen."""
    cuff = s.tube('cuff', [ankle + Vector((0, 0, 0.012)), ankle + Vector((0, 0, 0.058))], 0.043, m['suit'], 18)
    cord = s.bend([ankle + Vector((-0.040, -0.012, 0.030)), ankle + Vector((-0.095, -0.075, -0.030)), Vector((-0.120, plug.y + 0.10, plug.z + 0.022)), Vector((-0.050, plug.y + 0.02, plug.z + 0.012)), plug], 8)
    return cuff, s.tube('leash', cord, 0.0038, m['panel'], 6)


def build(accent, deck, plug):
    """Palauttaa surffaajan laudan päällä. deck on kannen korkeus jalkojen alla [vasen, oikea] ja plug narun kiinnike."""
    j = {name: Vector(place) for name, place in POSE.items()}
    m = materials(accent)
    suit = build_suit(j, m)
    s.modify(suit, 'DECIMATE', ratio=0.30)
    dress(suit, j, m)
    for poly in suit.data.polygons:
        poly.use_smooth = True
    parts = [(suit, None), (build_head(j, m), 'Head'), (lettered(j, m, 'ULAPPA', 0.050, 0.72, True, suit), 'Torso'), (lettered(j, m, 'U', 0.045, 0.74, False, suit), 'Torso')]
    for side in 'LR':
        parts += [(build_foot(j, side, m), 'Foot' + side), (build_hand(j, side, m), 'Hand' + side)]
    # Sivuttain laudan päälle: kasvot +x, vasen jalka eteen. Jalat ovat evien ja keskikohdan päällä.
    turn = Matrix.Translation((0.0, -0.155, sum(deck) / 2)) @ Matrix.Rotation(math.radians(-90), 4, 'Z')
    for part, _ in parts:
        part.data.transform(turn)
    j = {name: turn @ place for name, place in j.items()}
    j.update({'deck': plug, 'deckTop': plug + Vector((0, 0, 0.05))})
    cuff, cord = build_leash(j['ankleR'], plug, m)
    parts += [(cuff, 'FootR'), (cord, 'cord')]
    return bind(parts, j)


def bind(parts, j):
    """Kuten rider.bind, mutta naru venyy nilkan ja paikallaan pysyvän kannen (Deck) välissä."""
    cord = next(part for part, bone in parts if bone == 'cord')
    ends = [Vector(v.co) for v in cord.data.vertices]
    span = (j['ankleR'] - j['deck']).length
    share = [min(max((p - j['deck']).length / span, 0), 1) for p in ends]
    r.BONES.append(('Deck', 'deck', 'deckTop'))
    rig, skin = r.bind([(part, 'Deck' if bone == 'cord' else bone) for part, bone in parts], j)
    # Liitoksen jälkeen narun kärjet ovat viimeisinä.
    first = len(skin.data.vertices) - len(ends)
    for i, t in enumerate(share):
        skin.vertex_groups['Deck'].add([first + i], 1 - t, 'REPLACE')
        skin.vertex_groups['FootR'].add([first + i], t, 'REPLACE')
    return rig, skin
