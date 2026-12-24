"""Kuljettaja ajopuvussa, kypärässä ja ajolaseissa. Sama kuljettaja käy kelkkaan ja muihin ajoneuvoihin.

build_rider saa nivelten paikat ajoasennossa (pose) ja palauttaa yhden kappaleen, joka on kiinni luissa. Luut eivät ole
toistensa sisällä: peli laskee jokaisen paikan itse (src/riderPose.js), joten kädet pysyvät ohjaustangossa ja jalat
astinlaudoilla. Luun nimi on sama kuin sen alkupisteen nivel, ja kärki on seuraava nivel.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

import shapes as s

BONES = [('Pelvis', 'pelvis', 'waist'), ('Torso', 'waist', 'neck'), ('Head', 'neck', 'crown')]
for side_ in 'LR':
    BONES += [('Arm' + side_, 'shoulder' + side_, 'elbow' + side_), ('Fore' + side_, 'elbow' + side_, 'wrist' + side_),
              ('Hand' + side_, 'wrist' + side_, 'grip' + side_), ('Thigh' + side_, 'hip' + side_, 'knee' + side_),
              ('Shin' + side_, 'knee' + side_, 'ankle' + side_), ('Foot' + side_, 'ankle' + side_, 'toe' + side_)]


def materials(accent):
    return {
        'jacket': s.material('jacket', (0.028, 0.032, 0.040), 0.75),
        'accent': s.material('accent', accent, 0.7),
        'pale': s.material('pale', (0.62, 0.64, 0.66), 0.7),
        'pants': s.material('pants', (0.016, 0.018, 0.022), 0.8),
        'boot': s.material('boot', (0.010, 0.010, 0.012), 0.6),
        'shell': s.material('stripe', accent, 0.28, 0.0),
        'helmet': s.material('helmet', (0.70, 0.72, 0.74), 0.25),
        'pack': s.material('pack', (0.045, 0.052, 0.062), 0.8),
        'lens': s.material('goggle', (0.35, 0.10, 0.02), 0.06, 0.8),
        'dark': s.material('trim', (0.012, 0.013, 0.015), 0.55),
    }


def limb(points, radii, mat):
    path = s.bend(points, 7)
    count = len(path) - 1

    def radius(t):
        at = t * (len(radii) - 1)
        i = min(int(at), len(radii) - 2)
        f = at - i
        f = f * f * (3 - 2 * f)
        return radii[i] * (1 - f) + radii[i + 1] * f
    parts = [s.tube('limb', path, radius, mat, sides=16)]
    for point, r in ((path[0], radii[0]), (path[count], radii[-1])):
        parts.append(s.ball('cap', point, (r, r, r), mat, 14, 8))
    return parts


def oval(center, radii, tilt, mat):
    obj = s.ball('oval', (0, 0, 0), radii, mat, 24, 16)
    obj.data.transform(Matrix.Translation(center) @ Matrix.Rotation(tilt, 4, 'X'))
    return obj


def segment_distance(p, a, b):
    along = b - a
    t = min(max((p - a).dot(along) / max(along.length_squared, 1e-9), 0), 1)
    return (p - a - along * t).length, t


def build_suit(j, m):
    """Puku yhtenä pintana: kapselit sulautetaan yhteen, ja kankaaseen tulee poimuja nivelten kohdalle."""
    mat = m['jacket']
    back = math.atan2(j['neck'].y - j['waist'].y, j['neck'].z - j['waist'].z)
    parts = [
        oval(j['pelvis'] + Vector((0, 0, 0.015)), (0.182, 0.150, 0.130), 0, mat),
        oval((j['pelvis'] + j['waist']) / 2, (0.186, 0.146, 0.15), -back, mat),
        oval(j['waist'].lerp(j['neck'], 0.38), (0.190, 0.140, 0.20), -back, mat),
        oval(j['waist'].lerp(j['neck'], 0.70), (0.200, 0.128, 0.145), -back, mat),
        oval(j['neck'] + Vector((0, 0, -0.035)), (0.092, 0.086, 0.075), 0, mat),
    ]
    for side in 'LR':
        inner = j['shoulder' + side].lerp(j['waist'].lerp(j['neck'], 0.8), 0.45)
        parts += limb([inner, j['shoulder' + side]], [0.095, 0.083], mat)
        parts += limb([j['shoulder' + side], j['elbow' + side]], [0.083, 0.070, 0.063], mat)
        parts += limb([j['elbow' + side], j['wrist' + side]], [0.063, 0.058, 0.050], mat)
        parts += limb([j['hip' + side], j['knee' + side]], [0.118, 0.104, 0.083], mat)
        parts += limb([j['knee' + side], j['ankle' + side]], [0.083, 0.086, 0.080], mat)
    suit = s.join(parts, 'suit')
    s.modify(suit, 'REMESH', mode='VOXEL', voxel_size=0.0115, use_smooth_shade=True)
    s.modify(suit, 'SMOOTH', factor=0.5, iterations=5)

    at = lambda name, side: j.get(name + side) or j[name]
    joints = [(at(name, side), at(a, side), at(b, side), deep) for side in 'LR' for name, a, b, deep in
              (('elbow', 'shoulder', 'wrist', 1.0), ('knee', 'hip', 'ankle', 1.0), ('ankle', 'knee', 'toe', 0.9), ('wrist', 'elbow', 'grip', 0.8), ('hip', 'waist', 'knee', 0.8), ('shoulder', 'neck', 'elbow', 0.7))]
    normals = [v.normal.copy() for v in suit.data.vertices]
    for v, normal in zip(suit.data.vertices, normals):
        p = v.co
        lift = 0.0035 * noise.noise(p * 9) + 0.0016 * noise.noise(p * 27)
        for joint, a, b, deep in joints:
            near = math.exp(-((p - joint).length / 0.115) ** 2) * deep
            if near < 0.03:
                continue
            along = (b - a).normalized()
            wave = (p - joint).dot(along) + 0.022 * noise.noise(p * 14)
            lift += near * 0.0075 * math.sin(wave * 175)
        # Vyötärölle kertyvät poimut ja takin helma
        waist = math.exp(-((p - j['waist']).length / 0.22) ** 2)
        lift += 0.005 * waist * math.sin(p.z * 150 + 3 * noise.noise(p * 8))
        v.co = p + normal * lift
    return suit


def cut(suit, planes):
    """Leikkaa puvun värien rajoihin suorat saumat. planes: [(piste, normaali, lähin nivelväli tai None)]."""
    bm = bmesh.new()
    bm.from_mesh(suit.data)
    for point, normal, span in planes:
        faces = [f for f in bm.faces if span is None or segment_distance(f.calc_center_median(), *span)[0] < 0.125]
        near = set(faces)
        edges = {e for f in near for e in f.edges}
        verts = {v for f in near for v in f.verts}
        bmesh.ops.bisect_plane(bm, geom=[*verts, *edges, *faces], plane_co=point, plane_no=normal, dist=0.002)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(suit.data)
    bm.free()


def dress(suit, j, m):
    """Puvun värit: takki, housut, olkapäiden ja hihojen korostusvärit ja polvisuojat."""
    suit.data.materials.clear()
    order = ['jacket', 'accent', 'pale', 'pants', 'dark']
    for name in order:
        suit.data.materials.append(m[name])
    up = (j['neck'] - j['waist']).normalized()
    trunk = (j['pelvis'], j['neck'])
    planes = [(j['waist'] + up * h, up, trunk) for h in (0.245, 0.222, -0.115)]
    for side in 'LR':
        for a, b, places in (('shoulder', 'elbow', (0.40, 0.47)), ('elbow', 'wrist', (0.30, 0.42)), ('hip', 'knee', (0.42, 0.52))):
            a, b = j[a + side], j[b + side]
            planes += [(a.lerp(b, t), b - a, (a, b)) for t in places]
    cut(suit, planes)
    for poly in suit.data.polygons:
        p = poly.center
        best = min(('arm', side, *segment_distance(p, j['shoulder' + side], j['elbow' + side])) for side in 'LR')
        fore = min((segment_distance(p, j['elbow' + side], j['wrist' + side]) for side in 'LR'))
        leg = min(min(segment_distance(p, j['hip' + side], j['knee' + side])[0], segment_distance(p, j['knee' + side], j['ankle' + side])[0]) for side in 'LR')
        body = segment_distance(p, j['pelvis'], j['neck'])[0]
        height = (p - j['waist']).dot(up)
        name = 'jacket'
        if min(best[2], fore[0]) + 0.02 < body and min(best[2], fore[0]) < leg:
            t = best[3] if best[2] < fore[0] else 1 + fore[1]
            name = 'accent' if t < 0.40 else 'pale' if t < 0.47 else 'accent' if 1.30 < t < 1.42 else 'jacket'
        elif height < -0.115 or leg < body - 0.02:
            name = 'pants'
            for side in 'LR':
                along = segment_distance(p, j['hip' + side], j['knee' + side])
                if along[0] < 0.14 and 0.42 < along[1] < 0.52 and p.x * (1 if side == 'R' else -1) > j['knee' + side].x * (1 if side == 'R' else -1) - 0.03:
                    name = 'accent'
        else:
            name = 'accent' if height > 0.245 else 'pale' if height > 0.222 else 'jacket'
        poly.material_index = order.index(name)
    return suit


def build_helmet(j, m):
    """Umpinainen kelkkakypärä: kuori, leukasuoja, lippa, ajolasit ja hihna."""
    c = j['neck'].lerp(j['crown'], 0.62)
    parts = []
    shell = s.ball('shell', (0, 0, 0), (0.128, 0.156, 0.140), m['helmet'], 40, 26)
    for v in shell.data.vertices:
        x, y, z = v.co
        if y > 0.02 and z < 0.05:
            # Kasvoaukko: kuori painuu sisään silmien kohdalta
            deep = min((y - 0.02) / 0.08, 1) * min((0.05 - z) / 0.03, 1) * max(1 - (abs(x) / 0.112) ** 4, 0)
            v.co.y -= 0.052 * deep
        if z < -0.09:
            v.co.z = -0.09 + (z + 0.09) * 0.35
        v.co.y -= 0.014 * max(0, -y / 0.156) * max(0, 1 - abs(z) / 0.1)
    crest = [p for p in shell.data.polygons]
    shell.data.materials.append(m['shell'])
    shell.data.materials.append(m['dark'])
    for poly in crest:
        x, y, z = poly.center
        band = abs(x) - 0.012 - 0.035 * max(0, (0.12 - z))
        if z > -0.02 and 0.018 < band < 0.050 or (z < -0.035 and y < 0.02):
            poly.material_index = 1
        elif abs(x) < 0.010 and z > 0:
            poly.material_index = 2
    parts.append(shell)
    # Leukasuoja kiertää kasvojen edestä
    rings = []
    for i in range(17):
        a = math.radians(-100 + 200 * i / 16)
        x, y = 0.121 * math.sin(a), 0.045 + 0.150 * math.cos(a) * (1 if abs(a) < 1.5 else 0.6)
        out = Vector((math.sin(a), math.cos(a) * 1.1, 0)).normalized()
        front = max(math.cos(a), 0)
        rings.append([Vector((x, y, 0)) + out * d + Vector((0, 0, h)) for d, h in
                      ((0.004, -0.112), (0.014 + 0.012 * front, -0.098), (0.012 + 0.014 * front, -0.072 + 0.012 * front), (0.0, -0.056), (-0.014, -0.070), (-0.014, -0.104))])
    chin = s.loft('chin', rings, m['helmet'])
    parts.append(chin)
    for x in (-0.036, 0, 0.036):
        parts.append(s.box('vent', (x, 0.214, -0.080), (0.022, 0.012, 0.014), m['dark'], 0.003))
    # Lippa
    peak = []
    for i in range(9):
        t = i / 8 * 2 - 1
        x = 0.112 * t
        y0, y1 = 0.075 * (1 - 0.35 * t * t) + 0.01, 0.235 - 0.045 * t * t
        peak.append([(x, y0, 0.108 - 0.034 * t * t), (x * 0.94, (y0 + y1) / 2, 0.128 - 0.030 * t * t), (x * 0.86, y1, 0.118 - 0.022 * t * t),
                     (x * 0.86, y1, 0.111 - 0.022 * t * t), (x * 0.94, (y0 + y1) / 2, 0.119 - 0.030 * t * t), (x, y0, 0.098 - 0.034 * t * t)])
    parts.append(s.loft('peak', peak, m['shell']))
    # Ajolasit: kehys ja kaareva linssi
    for name, wide, tall, depth, mat in (('frame', 0.104, 0.050, 0.138, 'dark'), ('lens', 0.094, 0.040, 0.146, 'lens')):
        rings = []
        for i in range(15):
            t = i / 14 * 2 - 1
            edge = (1 - abs(t) ** 5) ** 0.5 if abs(t) < 1 else 0
            y = depth - 0.055 * t * t
            h = tall * (0.35 + 0.65 * edge) * (1 - 0.18 * math.exp(-(t / 0.22) ** 2))
            rings.append([(wide * t, y - 0.03, 0.006 - h), (wide * t, y, 0.006 - h * 0.92), (wide * t, y + 0.006, 0.006), (wide * t, y, 0.006 + tall * (0.35 + 0.65 * edge) * 0.92), (wide * t, y - 0.03, 0.006 + tall * (0.35 + 0.65 * edge))])
        parts.append(s.loft(name, rings, m[mat]))
    strap = [Vector((0.1325 * math.sin(a), 0.012 - 0.171 * math.cos(a) if math.cos(a) > 0 else 0.012 - 0.14 * math.cos(a), 0.012)) for a in [math.radians(-112 + 224 * i / 24) for i in range(25)]]
    parts.append(s.loft('strap', [[p + Vector((0, 0, -0.017)), p * 1.018 + Vector((0, 0, -0.015)), p * 1.018 + Vector((0, 0, 0.015)), p + Vector((0, 0, 0.017))] for p in strap], m['accent']))
    helmet = s.join(parts, 'helmet')
    look = Matrix.Translation(c) @ Matrix.Rotation(math.radians(-4), 4, 'X')
    helmet.data.transform(look)
    return s.smooth(helmet, 42)


def build_pack(j, m, suit):
    """Lumivyöryreppu: selässä näkyvin osa kuljettajaa takaa katsottuna."""
    up = (j['neck'] - j['waist']).normalized()
    behind = Vector((0, -up.z, up.y)).normalized()
    middle = j['waist'].lerp(j['neck'], 0.50) + behind * 0.150
    frame = Matrix((Vector((1, 0, 0)), behind, up)).transposed().to_4x4()
    frame.translation = middle
    parts = []
    outline = []
    for z, w, d in ((-0.205, 0.105, 0.030), (-0.185, 0.128, 0.052), (-0.05, 0.138, 0.070), (0.09, 0.128, 0.062), (0.175, 0.105, 0.046), (0.198, 0.075, 0.022)):
        outline.append([(w * math.copysign(abs(math.cos(a)) ** 0.5, math.cos(a)), d * math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a)), z) for a in [2 * math.pi * k / 24 for k in range(24)]])
    bag = s.loft('bag', outline, m['pack'])
    parts.append(s.modify(bag, 'SUBSURF', levels=1, render_levels=1))
    parts.append(s.box('pocket', (0, 0.066, -0.075), (0.190, 0.040, 0.150), m['pack'], 0.016))
    for z in (0.045, -0.125):
        parts.append(s.box('band', (0, 0.012, z), (0.292 - 0.0 * z, 0.142, 0.018), m['dark'], 0.004))
    parts.append(s.box('tab', (0, 0.078, 0.085), (0.080, 0.012, 0.030), m['accent'], 0.004))
    parts.append(s.box('zip', (0, 0.0885, -0.010), (0.170, 0.006, 0.007), m['pale']))
    pack = s.join(parts, 'pack')
    pack.data.transform(frame)
    # Olkahihnat kulkevat puvun pinnalla olan yli kainaloon.
    surface = BVHTree.FromObject(suit, bpy.context.evaluated_depsgraph_get())
    straps = []
    for side in (-1, 1):
        guide = s.bend([middle + up * 0.15 + Vector((side * 0.080, 0, 0)), j['neck'] + Vector((side * 0.105, -0.05, 0.02)), j['neck'] + Vector((side * 0.112, 0.06, -0.03)),
                        middle - behind * 0.30 + up * 0.03 + Vector((side * 0.115, 0, 0)), middle - behind * 0.27 - up * 0.10 + Vector((side * 0.150, 0, 0)),
                        middle - behind * 0.15 - up * 0.15 + Vector((side * 0.200, 0, 0)), middle - up * 0.15 + Vector((side * 0.150, 0, 0))], 6)
        rings = []
        for i, point in enumerate(guide):
            place, normal, _, _ = surface.find_nearest(point)
            along = (guide[min(i + 1, len(guide) - 1)] - guide[max(i - 1, 0)]).normalized()
            wide = along.cross(normal).normalized() * 0.021
            rings.append([place - wide - normal * 0.006, place - wide + normal * 0.010, place + wide + normal * 0.010, place + wide - normal * 0.006])
        straps.append(s.loft('strap', rings, m['dark']))
    return s.smooth(s.join([pack, *straps], 'pack'), 40)


def build_boot(j, side, m):
    ankle, toe = j['ankle' + side], j['toe' + side]
    ahead = Vector((toe.x - ankle.x, toe.y - ankle.y, 0)).normalized()
    out = Vector((ahead.y, -ahead.x, 0))
    sole = toe.z - 0.045
    rings = []
    for d, w, top in ((-0.115, 0.036, 0.150), (-0.095, 0.050, 0.190), (-0.02, 0.054, 0.200), (0.065, 0.053, 0.135), (0.14, 0.056, 0.098), (0.205, 0.048, 0.080), (0.232, 0.026, 0.055)):
        middle = Vector((ankle.x, ankle.y, sole)) + ahead * d
        rings.append([middle + out * (w * x) + Vector((0, 0, h)) for x, h in ((-1.05, 0), (1.05, 0), (1.10, 0.026), (0.98, 0.032), (0.92, top * 0.72), (0.5, top), (-0.5, top), (-0.92, top * 0.72), (-0.98, 0.032), (-1.10, 0.026))])
    boot = s.bevel(s.loft('boot', rings, m['boot']), 0.007, 2, 40)
    cuff = s.tube('cuff', s.bend([j['ankle' + side] + Vector((0, 0, -0.02)), j['ankle' + side].lerp(j['knee' + side], 0.32)], 4), lambda t: 0.076 + 0.012 * t, m['boot'], 16)
    strap = s.tube('buckle', s.bend([j['ankle' + side].lerp(j['knee' + side], 0.10), j['ankle' + side].lerp(j['knee' + side], 0.17)], 3), 0.084, m['accent'], 16)
    return s.smooth(s.join([boot, cuff, strap], 'boot'), 45)


def build_glove(j, side, m):
    """Paksu rukkanen tangon ympärillä."""
    wrist, grip = j['wrist' + side], j['grip' + side]
    way = 1 if side == 'R' else -1
    ahead = (grip - wrist).normalized()
    parts = limb([wrist.lerp(j['elbow' + side], 0.18), wrist, wrist + ahead * 0.03], [0.062, 0.058, 0.044], m['dark'])
    parts.append(oval(grip + Vector((0, -0.018, 0.026)), (0.052, 0.050, 0.030), 0, m['dark']))
    for k in range(4):
        x = grip.x + way * (0.036 - 0.024 * k)
        curl = [(x, grip.y - 0.030, grip.z + 0.034), (x, grip.y + 0.022, grip.z + 0.034), (x, grip.y + 0.040, grip.z + 0.002), (x, grip.y + 0.016, grip.z - 0.030)]
        parts.append(s.tube('finger', s.bend(curl, 4), 0.0145, m['dark'], 8))
    parts.append(s.tube('thumb', s.bend([(grip.x - way * 0.040, grip.y - 0.030, grip.z + 0.012), (grip.x - way * 0.056, grip.y + 0.004, grip.z - 0.012), (grip.x - way * 0.050, grip.y + 0.026, grip.z - 0.018)], 4), 0.0145, m['dark'], 8))
    knuckles = s.box('knuckles', (grip.x, grip.y + 0.006, grip.z + 0.050), (0.078, 0.034, 0.010), m['accent'], 0.004)
    return s.smooth(s.join([*parts, knuckles], 'glove'), 50)


def bind(parts, j):
    """Luut ja painot. Jäykät osat seuraavat yhtä luuta, puku taipuu nivelistä pehmeästi."""
    armature = bpy.data.armatures.new('RiderBones')
    rig = bpy.data.objects.new('Rider', armature)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, a, b in BONES:
        bone = armature.edit_bones.new(name)
        bone.head, bone.tail = j[a], j[b]
    bpy.ops.object.mode_set(mode='OBJECT')
    segments = [(name, j[a], j[b]) for name, a, b in BONES]
    for part, bone in parts:
        for name, _, _ in BONES:
            part.vertex_groups.new(name=name)
        for v in part.data.vertices:
            if bone:
                part.vertex_groups[bone].add([v.index], 1, 'REPLACE')
                continue
            weights = []
            for name, a, b in segments:
                if name == 'Head' or name.startswith(('Hand', 'Foot')):
                    continue
                size = 0.75 if name in ('Pelvis', 'Torso') else 1
                weights.append((math.exp(-(segment_distance(v.co, a, b)[0] * size / 0.045) ** 2) + 1e-9, name))
            weights = sorted(weights, reverse=True)[:4]
            total = sum(w for w, _ in weights)
            for w, name in weights:
                if w / total > 0.01:
                    part.vertex_groups[name].add([v.index], w / total, 'REPLACE')
    rider = s.join([part for part, _ in parts], 'RiderSkin')
    rider.parent = rig
    rider.modifiers.new('bones', 'ARMATURE').object = rig
    return rig, rider


def build_rider(pose, accent):
    j = {name: Vector(place) for name, place in pose.items()}
    m = materials(accent)
    suit = build_suit(j, m)
    s.modify(suit, 'DECIMATE', ratio=0.4)
    dress(suit, j, m)
    for poly in suit.data.polygons:
        poly.use_smooth = True
    parts = [(suit, None), (build_helmet(j, m), 'Head'), (build_pack(j, m, suit), 'Torso')]
    for side in 'LR':
        parts += [(build_boot(j, side, m), 'Foot' + side), (build_glove(j, side, m), 'Hand' + side)]
    return bind(parts, j)
