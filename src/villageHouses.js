import * as THREE from 'three';
import { createRandom } from './random.js';

/** Pintojen lajit kylän materiaalissa (villageMaterials.js). uv on aina metreinä. */
export const SKIN = { beam: 0, planks: 1, plaster: 2, tiles: 3, metal: 4, shoji: 5, lattice: 6, stone: 7, tileEnds: 8, rafters: 9, plain: 10, cloth: 11 };

const WOOD = [0x57402f, 0x6a4f38, 0x463629, 0x77573a];
const PLANKS = [0x85654a, 0x6a5240, 0xa07850, 0x5c4c3f, 0xb58a5c, 0x7d7164];
const PLASTER = [0xb8ab92, 0xcfc8b8, 0xa08a68, 0xc2b496];
const TILES = [0x3c4147, 0x33383f, 0x484a4c];
const METAL = [0x4b4f52, 0x5d3d2e, 0x3d5566, 0x4a4a46];
const CLOTH = [0x27365e, 0x7c2320, 0x3a4a34, 0x4a2c4e];
const DARK = 0x15110e;

const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** Neljän kulman väliltä kohta (s, t). */
function between(p, q, r, s, u, v) {
  const at = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const low = p[i] + (q[i] - p[i]) * u;
    at[i] = low + (r[i] + (s[i] - r[i]) * u - low) * v;
  }
  return at;
}

const THIN = 0.19; // tätä kapeampi palkki on kaukaa katsottuna alle kuvapisteen levyinen (m)

/**
 * Kerää nelikulmioita. glowAt(paikka, normaali, korkeus talon juuresta) antaa lyhtyjen valon, joka tallennetaan kulmiin.
 * far tekee saman talon kaukaa katsottavaksi: harvempi jako eikä kapeita palkkeja.
 */
export class HouseBuilder {
  position = [];
  normal = [];
  uv = [];
  kind = [];
  tint = [];
  lit = [];
  warm = [];
  index = [];

  constructor(glowAt = () => 0, far = false) {
    this.glowAt = glowAt;
    this.far = far;
    this.color = new THREE.Color();
    this.base = 0;
  }

  /** Paikallinen +x osoittaa kadulle, y ylös ja z katua pitkin. */
  place({ x, y, z, turn = 0 }) {
    [this.sin, this.cos, this.x, this.y, this.z] = [Math.sin(turn), Math.cos(turn), x, y, z];
  }

  /** corners järjestyksessä vasen ala, oikea ala, vasen ylä, oikea ylä edestä katsottuna. size on suurin ruutu, jolle valo lasketaan. */
  quad(corners, kind, tint, { lit = 0, uv = null, size = 0, normals = null } = {}) {
    const [p, q, r, s] = corners;
    const wide = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const tall = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    if (this.far) size *= 2;
    const [columns, rows] = size ? [Math.max(Math.ceil(wide / size), 1), Math.max(Math.ceil(tall / size), 1)] : [1, 1];
    a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    if (b.lengthSq() < 1e-8) b.set(s[0] - q[0], s[1] - q[1], s[2] - q[2]);
    n.crossVectors(a, b).normalize();
    const flat = [n.x, n.y, n.z];
    const [u0, v0, u1, v1] = uv ?? [0, 0, wide, tall];
    this.color.set(tint);
    const start = this.position.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const s0 = i / columns;
        const t0 = j / rows;
        const at = between(p, q, r, s, s0, t0);
        const out = normals ? between(normals[0], normals[1], normals[2], normals[3], s0, t0) : flat;
        const place = [this.x + at[0] * this.cos + at[2] * this.sin, this.y + at[1], this.z - at[0] * this.sin + at[2] * this.cos];
        const facing = [out[0] * this.cos + out[2] * this.sin, out[1], -out[0] * this.sin + out[2] * this.cos];
        this.position.push(place[0], place[1], place[2]);
        this.normal.push(facing[0], facing[1], facing[2]);
        this.uv.push(u0 + (u1 - u0) * s0, v0 + (v1 - v0) * t0);
        this.kind.push(kind);
        this.tint.push(this.color.r, this.color.g, this.color.b);
        this.lit.push(lit);
        this.warm.push(kind === SKIN.tiles || kind === SKIN.metal ? 0 : this.glowAt(place, facing));
        if (i === columns || j === rows) continue;
        const v = start + j * (columns + 1) + i;
        this.index.push(v, v + 1, v + columns + 1, v + 1, v + columns + 2, v + columns + 1);
      }
    }
  }

  /** Suorakulmainen särmiö kulmasta kulmaan. skip jättää pois näkymättömiä sivuja: kirjaimet x X y Y z Z. */
  block([x0, y0, z0], [x1, y1, z1], kind, tint, { skip = '', size = 0, lit = 0 } = {}) {
    if (this.far && [x1 - x0, y1 - y0, z1 - z0].sort((p, q) => p - q)[1] < THIN) return;
    const faces = {
      X: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z1], [x1, y1, z0]], x: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z0], [x0, y1, z1]],
      Z: [[x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]], z: [[x1, y0, z0], [x0, y0, z0], [x1, y1, z0], [x0, y1, z0]],
      Y: [[x0, y1, z1], [x1, y1, z1], [x0, y1, z0], [x1, y1, z0]], y: [[x0, y0, z0], [x1, y0, z0], [x0, y0, z1], [x1, y0, z1]],
    };
    for (const [name, corners] of Object.entries(faces)) if (!skip.includes(name)) this.quad(corners, kind, tint, { size, lit });
  }

  /** Lieriö pystyssä: [x, z], korkeudet ja säteet alhaalta ylös. */
  tube([x, z], rings, kind, tint, sides = 10, lit = 0) {
    if (this.far) {
      if (Math.max(...rings.map(([, radius]) => radius)) < THIN / 2) return;
      sides = Math.min(sides, 5);
    }
    for (let j = 0; j < rings.length - 1; j++) {
      const [[y0, r0], [y1, r1]] = [rings[j], rings[j + 1]];
      for (let i = 0; i < sides; i++) {
        const [[c0, s0], [c1, s1]] = [i + 1, i].map((k) => [Math.cos((k / sides) * Math.PI * 2), Math.sin((k / sides) * Math.PI * 2)]);
        const lean = (r0 - r1) / Math.max(Math.hypot(y1 - y0, r1 - r0), 0.001);
        const [n0, n1] = [[c0, lean, s0], [c1, lean, s1]];
        this.quad([[x + c0 * r0, y0, z + s0 * r0], [x + c1 * r0, y0, z + s1 * r0], [x + c0 * r1, y1, z + s0 * r1], [x + c1 * r1, y1, z + s1 * r1]], kind, tint, { lit, normals: [n0, n1, n0, n1], uv: [(i / sides) * 6.28 * r0, y0, ((i + 1) / sides) * 6.28 * r0, y1] });
      }
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['kind', 1], ['tint', 3], ['lit', 1], ['warm', 1]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/**
 * Loivasti kaareva lape räystäältä harjalle. along kertoo pisteen paikan harjan suunnassa (t, −1…1) ja lappeen suunnassa
 * (k, 0 = räystäs, 1 = harja). Räystään päät nousevat hieman.
 */
function slope(house, at, { width, run, rise, eave, kind, tint, wood, flip }) {
  const [across, down] = house.far ? [Math.max(Math.round(width / 3.2), 2), 2] : [Math.max(Math.round(width / 1.6), 4), 5];
  const point = (t, k, lower = 0) => {
    const height = eave + rise * (0.72 * k + 0.28 * k * k) + 0.16 * Math.abs(t) ** 5 * (1 - k) ** 2 - lower;
    return at((t * width) / 2, k, height);
  };
  const length = Math.hypot(run, rise);
  for (let i = 0; i < across; i++) {
    let [t0, t1] = [(i / across) * 2 - 1, ((i + 1) / across) * 2 - 1];
    if (flip) [t0, t1] = [-t0, -t1];
    const [u0, u1] = [(t0 * width) / 2, (t1 * width) / 2];
    for (let j = 0; j < down; j++) {
      const [k0, k1] = [j / down, (j + 1) / down];
      house.quad([point(t0, k0), point(t1, k0), point(t0, k1), point(t1, k1)], kind, tint, { uv: [u0, k0 * length, u1, k1 * length] });
    }
    // Räystään otsa tiilenpäineen ja alapuoli kattotuoleineen
    house.quad([point(t0, 0, 0.17), point(t1, 0, 0.17), point(t0, 0), point(t1, 0)], kind === SKIN.metal ? SKIN.beam : SKIN.tileEnds, tint, { uv: [u0, 0, u1, 0.17] });
    house.quad([point(t1, 0, 0.17), point(t0, 0, 0.17), point(t1, 0.45, 0.17), point(t0, 0.45, 0.17)], SKIN.rafters, wood, { uv: [u1, 0, u0, length * 0.45] });
    // Päätyräystään alta näkyy katon alapuoli harjalle asti.
    if (!i || i === across - 1) house.quad([point(t1, 0.45, 0.17), point(t0, 0.45, 0.17), point(t1, 1, 0.17), point(t0, 1, 0.17)], SKIN.rafters, wood, { uv: [u1, length * 0.45, u0, length] });
  }
  // Päätylaudat
  for (const t of [-1, 1]) {
    for (let j = 0; j < down; j++) {
      const [k0, k1] = (t > 0) === !flip ? [j / down, (j + 1) / down] : [(j + 1) / down, j / down];
      house.quad([point(t, k0, 0.24), point(t, k1, 0.24), point(t, k0, -0.03), point(t, k1, -0.03)], SKIN.beam, wood);
      house.quad([point(t, k1, 0.24), point(t, k0, 0.24), point(t, k1, -0.03), point(t, k0, -0.03)], SKIN.beam, wood);
    }
  }
}

/** Harjakatto. axis 'z': harja kadun suuntaan, 'x': pääty kadulle. box = [x0, x1, z0, z1] on seinien ala. */
function gableRoof(house, [x0, x1, z0, z1], { axis, eave, pitch, over = 0.85, ends = 0.5, kind, tint, wood }) {
  const side = axis === 'z';
  const [low, high, from, to] = side ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  const [middle, run, center] = [(low + high) / 2, (high - low) / 2 + over, (from + to) / 2];
  const width = to - from + ends * 2;
  const rise = run * pitch;
  const start = eave - over * pitch * 0.72;
  for (const way of [-1, 1]) {
    const at = (along, k, height) => {
      const across = middle + way * run * (1 - k);
      return side ? [across, height, center + along] : [center + along, height, across];
    };
    slope(house, at, { width, run, rise, eave: start, kind, tint, wood, flip: side ? way > 0 : way < 0 });
  }
  const top = start + rise;
  const ridge = (half, y0, y1, long, skin) => (side
    ? house.block([middle - half, y0, center - long / 2], [middle + half, y1, center + long / 2], skin, tint)
    : house.block([center - long / 2, y0, middle - half], [center + long / 2, y1, middle + half], skin, tint));
  if (kind === SKIN.tiles) {
    ridge(0.2, top - 0.12, top + 0.1, width + 0.05, SKIN.tileEnds);
    ridge(0.13, top + 0.1, top + 0.27, width + 0.12, SKIN.tileEnds);
    // Harjan päätykoristeet
    for (const end of [-1, 1]) {
      const at = center + end * (width / 2 + 0.06);
      const half = 0.07;
      if (side) house.block([middle - 0.24, top - 0.16, at - half], [middle + 0.24, top + 0.42, at + half], SKIN.plain, tint);
      else house.block([at - half, top - 0.16, middle - 0.24], [at + half, top + 0.42, middle + 0.24], SKIN.plain, tint);
    }
  } else ridge(0.16, top - 0.07, top + 0.05, width, SKIN.plain);
  return { top, rise, start, run, middle };
}

/** Päätykolmio seinän yläpuolella. */
function gableWall(house, { x0, x1, z0, z1, axis, eave, pitch, kind, tint, wood }) {
  const side = axis === 'z';
  const [low, high] = side ? [x0, x1] : [z0, z1];
  const middle = (low + high) / 2;
  const height = ((high - low) / 2) * pitch * 0.86;
  for (const end of side ? [z0, z1] : [x0, x1]) {
    const outward = end === (side ? z1 : x1) ? 1 : -1;
    const at = (across, y) => (side ? [across, y, end] : [end, y, across]);
    const corners = [[low, 0], [middle, 0], [low, 0.02], [middle, height]];
    const other = [[middle, 0], [high, 0], [middle, height], [high, 0.02]];
    for (const set of [corners, other]) {
      const list = set.map(([across, up]) => at(across, eave + up));
      const seen = (side ? outward > 0 : outward < 0) ? list : [list[1], list[0], list[3], list[2]];
      house.quad(seen, kind, tint, { uv: [set[0][0], 0, set[1][0], height], size: 1.6 });
    }
    const beam = end + outward * 0.05;
    if (side) house.block([low, eave - 0.1, Math.min(end, beam)], [high, eave + 0.1, Math.max(end, beam)], SKIN.beam, wood);
    else house.block([Math.min(end, beam), eave - 0.1, low], [Math.max(end, beam), eave + 0.1, high], SKIN.beam, wood);
  }
}

/** Julkisivun kerros: pylväät, palkit ja niiden välissä ovia, ikkunoita ja ristikoita syvennyksessä. */
function storey(house, { x, z0, z1, y0, y1, bays, wood, panel }) {
  const width = (z1 - z0) / bays.length;
  const size = 1.1;
  house.block([x - 0.16, y1 - 0.2, z0], [x + 0.04, y1, z1], SKIN.beam, wood, { skip: 'x', size });
  house.block([x - 0.16, y0, z0], [x + 0.05, y0 + 0.14, z1], SKIN.beam, wood, { skip: 'x', size });
  bays.forEach(({ type, lit = 0, sill = 0 }, n) => {
    const [left, right] = [z0 + n * width, z0 + (n + 1) * width];
    const post = 0.075;
    if (n) house.block([x - 0.16, y0, left - post], [x + 0.06, y1, left + post], SKIN.beam, wood, { skip: 'xyY', size });
    const [low, high] = [y0 + 0.14, y1 - 0.2];
    const face = (depth, from, to, kind, tint, options) => house.quad([[x - depth, from, right - post], [x - depth, from, left + post], [x - depth, to, right - post], [x - depth, to, left + post]], kind, tint, { size, ...options });
    if (type === 'wall') return face(0.06, low, high, panel.kind, panel.tint, {});
    const bottom = low + sill;
    if (sill) {
      face(0.05, low, bottom, panel.kind, panel.tint, {});
      house.block([x - 0.12, bottom - 0.04, left + post], [x + 0.07, bottom + 0.05, right - post], SKIN.beam, wood, { skip: 'x' });
    }
    const wide = right - left - post * 2;
    if (type === 'lattice') return face(0.02, bottom, high, SKIN.lattice, wood, { lit, uv: [0, 0, wide, high - bottom] });
    // Paperiovet tai ikkunat, joiden puut ruuduttaa varjostin
    face(0.12, bottom, high, SKIN.shoji, wood, { lit, uv: [0, 0, wide, high - bottom] });
    for (const edge of [left + post, right - post - 0.05]) house.block([x - 0.12, bottom, edge], [x, high, edge + 0.05], SKIN.beam, wood, { skip: 'xyY' });
    return null;
  });
  for (const [from, to] of [[z0, z0 + 0.16], [z1 - 0.16, z1]]) house.block([x - 0.16, y0, from], [x + 0.08, y1, to], SKIN.beam, wood, { skip: 'x', size });
}

/** Lippakatto alakerran ikkunoiden yllä. */
function pentRoof(house, { x, z0, z1, y, out, kind, tint, wood }) {
  const at = (along, k, height) => [x + out * (1 - k), height, (z0 + z1) / 2 + along];
  slope(house, at, { width: z1 - z0 + 0.3, run: out, rise: 0.42, eave: y - 0.42, kind, tint, wood, flip: true });
  for (let z = z0 + 0.5; z < z1; z += 1.9) {
    house.block([x, y - 0.52, z - 0.045], [x + out * 0.72, y - 0.43, z + 0.045], SKIN.beam, wood, { size: 1 });
  }
}

/** Pieni ikkuna talon sivuseinässä. way on seinän suunta (z). */
function sideWindow(house, { x, z, way, y, wood, lit }) {
  const [half, low, high] = [0.65, y - 0.5, y + 0.5];
  const face = z + way * 0.03;
  house.quad([[x - half * way, low, face], [x + half * way, low, face], [x - half * way, high, face], [x + half * way, high, face]], SKIN.shoji, wood, { lit });
  const frame = (x0, x1, y0, y1, out) => house.block([x0, y0, Math.min(z, z + way * out)], [x1, y1, Math.max(z, z + way * out)], SKIN.beam, wood, { skip: way > 0 ? 'z' : 'Z' });
  frame(x - half - 0.12, x + half + 0.12, high, high + 0.1, 0.16);
  frame(x - half - 0.08, x + half + 0.08, low - 0.09, low, 0.12);
  for (const edge of [-1, 1]) frame(x + edge * half - 0.05, x + edge * half + 0.05, low, high, 0.09);
}

/** Matala parvekkeen kaide pinnoineen. */
function balcony(house, { x, z0, z1, y, wood }) {
  house.block([x, y - 0.12, z0], [x + 0.62, y, z1], SKIN.beam, wood, { skip: 'x', size: 1.2 });
  for (const height of [0.36, 0.74]) house.block([x + 0.54, y + height, z0], [x + 0.6, y + height + 0.06, z1], SKIN.beam, wood);
  for (let z = z0 + 0.03; z < z1; z += 0.62) house.block([x + 0.53, y, z - 0.03], [x + 0.61, y + 0.82, z + 0.03], SKIN.beam, wood, { skip: 'yY' });
  for (const z of [z0, z1 - 0.06]) house.block([x, y + 0.74, z], [x + 0.58, y + 0.8, z + 0.06], SKIN.beam, wood);
}

/** Rakentaa talon. Julkisivu on kohdassa x = 0 ja takaseinä kohdassa x = −d. night 0…1 kertoo, palavatko ikkunat. */
export function addHouse(house, plan, night) {
  const { d, w, kind, seed, back = false } = plan;
  const random = createRandom(700 + seed * 13);
  const pick = (list) => list[Math.floor(random() * list.length)];
  // Julkisivu tuodaan origoon: suunnitelman paikka on talon keskellä.
  house.place({ ...plan, x: plan.x + (d / 2) * Math.cos(plan.turn), z: plan.z - (d / 2) * Math.sin(plan.turn) });
  const wood = pick(WOOD);
  const [z0, z1] = [-w / 2 + 0.1, w / 2 - 0.1];
  const panel = random() < 0.55 ? { kind: SKIN.planks, tint: pick(PLANKS) } : { kind: SKIN.plaster, tint: pick(PLASTER) };
  const metal = kind === 'shed' || (kind === 'farm' && random() < 0.4);
  const roof = { kind: metal ? SKIN.metal : SKIN.tiles, tint: pick(metal ? METAL : TILES), wood };
  const glow = (chance, strength = 1) => (random() < chance ? night * strength * (0.65 + random() * 0.5) : 0);
  const base = 0.3;
  const deep = back ? 4.4 : 0.5;
  const size = back ? 0 : 1.3;
  const shell = (x0, x1, y0, y1, faces = 'zZx') => {
    const all = 'xXyYzZ';
    house.block([x0, y0, z0], [x1, y1, z1], panel.kind, panel.tint, { skip: [...all].filter((name) => !faces.includes(name)).join(''), size });
    for (const way of back ? [] : [-1, 1]) sideWindow(house, { x: x0 + (x1 - x0) * (0.55 + 0.25 * random()), z: way > 0 ? z1 : z0, way, y: (y0 + y1) / 2 + 0.15, wood, lit: glow(0.55, 0.8) });
    for (const z of [z0 - 0.04, z1 - 0.1]) for (const x of [x0, (x0 + x1) / 2]) house.block([x - 0.07, y0, z], [x + 0.07, y1, z + 0.14], SKIN.beam, wood, { skip: 'yY', size });
  };
  house.block([-d - 0.05, -deep, z0 - 0.05], [0.12, base, z1 + 0.05], SKIN.stone, 0x77736a, { skip: 'y', size });

  if (kind === 'kura') {
    // Valkoinen aitta: paksut rapatut seinät, tumma laudoitettu alaosa ja pieni luukku
    const [white, eave] = [0xd8d2c4, 5.1];
    house.block([-d, base, z0], [0, eave, z1], SKIN.plaster, white, { skip: 'yY', size: 1.3 });
    house.block([-d - 0.05, base, z0 - 0.05], [0.05, 1.5, z1 + 0.05], SKIN.planks, 0x2a2320, { skip: 'y', size: 1.3 });
    house.block([0.02, 1.5, -0.85], [0.1, 1.62, 0.85], SKIN.beam, wood);
    storey(house, { x: 0.14, z0: -0.8, z1: 0.8, y0: base, y1: 2.5, bays: [{ type: 'lattice', lit: glow(0.6, 0.8) }], wood, panel });
    storey(house, { x: 0.1, z0: -0.5, z1: 0.5, y0: 3.5, y1: 4.5, bays: [{ type: 'shoji', lit: glow(0.7) }], wood, panel });
    pentRoof(house, { x: 0.1, z0: -1.1, z1: 1.1, y: 3.0, out: 0.8, ...roof });
    const shape = { axis: 'x', eave, pitch: 0.58 };
    gableWall(house, { x0: -d, x1: 0, z0, z1, ...shape, kind: SKIN.plaster, tint: white, wood });
    gableRoof(house, [-d, 0, z0, z1], { ...shape, over: 0.6, ends: 0.55, ...roof });
    return;
  }
  if (kind === 'shed') {
    const eave = 2.75;
    shell(-d, 0, base, eave);
    storey(house, { x: 0, z0, z1, y0: base, y1: eave, bays: Array.from({ length: 3 }, (_, i) => (i === seed % 3 ? { type: 'shoji', lit: glow(0.6, 0.8), sill: 0.9 } : { type: i === (seed + 1) % 3 ? 'lattice' : 'wall', lit: 0 })), wood, panel });
    const shape = { axis: seed % 2 ? 'x' : 'z', eave, pitch: 0.4 };
    gableWall(house, { x0: -d, x1: 0, z0, z1, ...shape, ...panel, wood });
    gableRoof(house, [-d, 0, z0, z1], { ...shape, over: 0.65, ends: 0.4, ...roof });
    return;
  }

  const ground = 3.0;
  const count = Math.max(Math.round((z1 - z0) / 1.75), 3);
  const door = seed % count;
  const style = random();
  const lower = Array.from({ length: count }, (_, i) => {
    if (i === door) return { type: 'shoji', lit: glow(0.95), sill: 0 };
    if (random() < 0.12) return { type: 'wall' };
    return style < 0.55 || kind === 'inn' ? { type: 'lattice', lit: glow(0.86), sill: random() < 0.5 ? 0.45 : 0 } : { type: 'shoji', lit: glow(0.82), sill: 0.6 };
  });
  const low = kind === 'farm';
  shell(-d, 0, base, ground);
  storey(house, { x: 0, z0, z1, y0: base, y1: ground, bays: lower, wood, panel });
  // Portaat ovelle ja oviverho
  const doorAt = z0 + ((door + 0.5) * (z1 - z0)) / count;
  house.block([0.12, -0.4, doorAt - 0.95], [0.5, 0.14, doorAt + 0.95], SKIN.stone, 0x8a857a, { skip: 'xy', size: 1 });
  if (!back && random() < 0.7) {
    const cloth = pick(CLOTH);
    for (const i of [-1, 0, 1]) house.quad([[0.09, 1.95, doorAt + i * 0.5 + 0.24], [0.09, 1.95, doorAt + i * 0.5 - 0.24], [0.07, 2.72, doorAt + i * 0.5 + 0.24], [0.07, 2.72, doorAt + i * 0.5 - 0.24]], SKIN.cloth, cloth, { lit: glow(1, 0.2), size: 0.5 });
  }
  if (low) {
    const shape = { axis: 'z', eave: ground, pitch: metal ? 0.42 : 0.6 };
    gableWall(house, { x0: -d, x1: 0, z0, z1, ...shape, ...panel, wood });
    gableRoof(house, [-d, 0, z0, z1], { ...shape, over: 1.05, ends: 0.6, ...roof });
    return;
  }
  const inn = kind === 'inn';
  const set = inn ? 0 : -0.35; // yläkerran sisäänveto
  const eave = (inn ? 5.75 : 5.25) + (random() - 0.5) * 0.4;
  shell(-d, set, ground, eave);
  pentRoof(house, { x: 0, z0, z1, y: ground + 0.22, out: 1.12, ...roof, ...(random() < 0.25 && { kind: SKIN.metal, tint: pick(METAL) }) });
  const upper = Array.from({ length: count }, () => (random() < 0.24 ? { type: 'wall' } : { type: random() < 0.25 ? 'lattice' : 'shoji', lit: glow(inn ? 0.8 : 0.5, 0.9), sill: inn ? 0.1 : 0.55 }));
  storey(house, { x: set, z0, z1, y0: ground + 0.2, y1: eave, bays: upper, wood, panel });
  if (inn || random() < 0.3) balcony(house, { x: set, z0: z0 + 0.1, z1: z1 - 0.1, y: ground + 0.48, wood });
  const shape = { axis: kind === 'gable' ? 'x' : 'z', eave, pitch: kind === 'gable' ? 0.55 : 0.46 };
  gableWall(house, { x0: -d, x1: set, z0, z1, ...shape, ...(random() < 0.5 ? panel : { kind: SKIN.plaster, tint: pick(PLASTER) }), wood });
  gableRoof(house, [-d, set, z0, z1], { ...shape, over: 0.95, ends: kind === 'gable' ? 0.9 : 0.3, ...roof });
}

/** Tavarat kivijalan vieressä. Paikallinen +x osoittaa kadulle. */
export function addItem(house, item, night) {
  house.place(item);
  const { kind } = item;
  if (kind === 'pots') {
    for (const [z, r, h] of [[-0.42, 0.2, 0.36], [0.05, 0.15, 0.27], [0.4, 0.22, 0.42]]) house.tube([0, z], [[0, r * 0.7], [h, r], [h + 0.03, r * 1.06], [h - 0.03, r * 0.85]], SKIN.plain, 0x5b3a2a, 9);
  } else if (kind === 'barrels') {
    for (const [z, y] of [[-0.36, 0], [0.36, 0], [0, 0.66]]) {
      house.tube([0, z], [[y, 0.29], [y + 0.32, 0.345], [y + 0.64, 0.3], [y + 0.64, 0]], SKIN.planks, 0x8a6338, 11);
      for (const band of [0.12, 0.5]) house.tube([0, z], [[y + band, 0.335], [y + band + 0.045, 0.342]], SKIN.plain, 0x2a2623, 11);
    }
  } else if (kind === 'crates') {
    house.block([-0.25, 0, -0.45], [0.25, 0.42, 0.25], SKIN.planks, 0x7a5a36, { skip: 'y' });
    house.block([-0.2, 0.42, -0.35], [0.22, 0.78, 0.2], SKIN.planks, 0x6a4a2c, { skip: 'y' });
    house.block([-0.22, 0, 0.34], [0.2, 0.36, 0.86], SKIN.planks, 0x5f4630, { skip: 'y' });
  } else if (kind === 'bench') {
    house.block([-0.2, 0.38, -0.8], [0.2, 0.45, 0.8], SKIN.beam, 0x6a4a30);
    for (const z of [-0.62, 0.62]) house.block([-0.16, 0, z - 0.05], [0.16, 0.38, z + 0.05], SKIN.beam, 0x4a3422, { skip: 'yY' });
  } else if (kind === 'stairs') {
    // Kiviportaat talojen välistä ylös takapihalle
    for (let n = 0; n < 7; n++) house.block([-0.6 - n * 0.42, -0.5, -0.95], [-0.18 - n * 0.42, 0.17 * (n + 1), 0.95], SKIN.stone, 0x84807a, { skip: 'xy', size: 1 });
    for (const z of [-1.15, 0.95]) house.block([-3.6, -0.5, z], [-0.1, 0.62, z + 0.2], SKIN.stone, 0x6c6a62, { skip: 'y', size: 1 });
  } else if (kind === 'lantern') {
    // Kivilyhty: jalusta, varsi, valokammio ja kaareva lakki
    house.tube([0, 0], [[-0.3, 0.36], [0.16, 0.34], [0.2, 0.16], [0.95, 0.13], [1.0, 0.3], [1.12, 0.32]], SKIN.stone, 0x8a877e, 8);
    house.tube([0, 0], [[1.12, 0.19], [1.45, 0.2]], SKIN.shoji, 0x6a675e, 6, night);
    house.tube([0, 0], [[1.43, 0.5], [1.52, 0.44], [1.66, 0.2], [1.72, 0.08], [1.84, 0.09], [1.92, 0]], SKIN.stone, 0x7c7a72, 8);
  }
}

/** Puinen sähköpylväs: poikkipuut, eristimet, katuvalon varsi ja joka toisessa muuntaja ja tukipylväs. */
export function addPole(house, pole, n) {
  house.place(pole);
  const wood = 0x2d241d;
  house.tube([0, 0], [[-0.6, 0.16], [4.5, 0.135], [9.2, 0.105], [9.2, 0]], SKIN.beam, wood, 9);
  for (const [y, half] of [[8.75, 0.95], [8.1, 0.8]]) {
    house.block([-0.06, y, -0.05 - half], [0.06, y + 0.1, half + 0.05], SKIN.beam, wood);
    for (const t of [-0.92, -0.45, 0.45, 0.92]) house.tube([0, t * half], [[y + 0.1, 0.03], [y + 0.16, 0.05], [y + 0.24, 0.045], [y + 0.27, 0]], SKIN.plain, 0xb9b6ac, 6);
  }
  house.block([0.13, 1.5, -0.1], [0.16, 2.1, 0.1], SKIN.plain, n % 3 ? 0x8a8a80 : 0xa88a28);
  if (n % 2 === 0) {
    house.tube([-0.36, 0], [[6.5, 0.2], [6.55, 0.24], [7.3, 0.24], [7.36, 0.2], [7.4, 0]], SKIN.plain, 0x8b8f90, 12);
    for (const z of [-0.12, 0.12]) house.tube([-0.36, z], [[7.38, 0.035], [7.56, 0.03], [7.6, 0]], SKIN.plain, 0xb9b6ac, 6);
    house.block([-0.36, 6.45, -0.05], [0, 6.53, 0.05], SKIN.plain, 0x55585a);
  }
}

/** Johdon paikka pylvään poikkipuussa: rivi 0…6. */
export function wireAt({ x, y, z, turn }, row) {
  const [height, across] = [[9.0, -0.87], [9.0, -0.43], [9.0, 0.43], [9.0, 0.87], [8.35, -0.74], [8.35, 0.74], [6.1, 0.1]][row];
  return [x + across * Math.sin(turn), y + height, z + across * Math.cos(turn)];
}
