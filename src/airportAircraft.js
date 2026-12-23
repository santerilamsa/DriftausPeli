import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { sin, cos, PI, abs, min, max, sqrt } = Math;
const DARK = 0x16181b;
const METAL = 0x8d9298;
const GLASS = 0x0c1116;
const RUBBER = 0x141416;

/** Mitkä osat lukevat värin tekstuuriatlaksesta (SHEET) ja mitkä saavat lentoyhtiön värin (DYE: 1 = pääväri, 2 = korostus). */
export const SHEET = { plain: 0, hull: 1, fin: 2 };

/**
 * Pinta renkaiden välille. rings: [[x, y, z], …] yhtä monta pistettä joka renkaassa. Normaalit pyöristyvät myös sauman yli.
 * place(i, j) antaa tekstuurin kohdan renkaan i pisteelle j. close sulkee renkaat ja caps täyttää päät. facing kertoo,
 * mihin pinta näkyy: 'out' ulospäin, 'in' sisäänpäin (moottorin aukko) tai suunta [x, y, z] (kiekko).
 */
export function loft(rings, { color = 0xffffff, dye = 0, sheet = 0, glow = 0, power = 1, place = () => [0, 0], close = true, caps = false, facing = 'out' } = {}) {
  const [rows, across] = [rings.length, rings[0].length];
  const points = rings.flat();
  const middle = points.reduce((sum, point) => sum.map((value, k) => value + point[k] / points.length), [0, 0, 0]);
  const steps = close ? across : across - 1;
  const faces = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < steps; j++) faces.push([[i, j], [i, j + 1], [i + 1, j]], [[i, j + 1], [i + 1, j + 1], [i + 1, j]]);
  }
  const at = ([i, j]) => i * across + (j % across);
  const [a, b, c, way] = Array.from({ length: 4 }, () => new THREE.Vector3());
  let outward = 0;
  for (const [p, q, r] of faces) {
    a.set(...points[at(p)]);
    b.set(...points[at(q)]).sub(a);
    c.set(...points[at(r)]).sub(a);
    if (typeof facing === 'string') way.set(...middle).sub(a).negate();
    else way.set(...facing);
    outward += b.cross(c).dot(way);
  }
  if ((outward < 0) !== (facing === 'in')) for (const face of faces) face.reverse();
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  base.setIndex(faces.flat().map(at));
  base.computeVertexNormals();
  const parts = [finish(base.toNonIndexed(), { color, dye, sheet, glow, power, uv: faces.flat().flatMap(([i, j]) => place(i, j)) })];
  if (caps) {
    for (const ring of [rings[0], rings[rows - 1]]) {
      const center = ring.reduce((sum, point) => sum.map((value, k) => value + point[k] / across), [0, 0, 0]);
      const fan = ring.map((point, j) => [center, point, ring[(j + 1) % across]]);
      const [p, q, r] = [center, ring[0], ring[Math.floor(across / 3)]].map((point) => new THREE.Vector3(...point));
      if (q.sub(p).cross(r.sub(p)).dot(way.set(...center).sub(a.set(...middle))) < 0) for (const face of fan) face.reverse();
      const cap = new THREE.BufferGeometry();
      cap.setAttribute('position', new THREE.Float32BufferAttribute(fan.flat(2), 3));
      cap.computeVertexNormals();
      parts.push(finish(cap, { color, dye }));
    }
  }
  return parts.length > 1 ? mergeGeometries(parts) : parts[0];
}

/** Lisää osaan värin, oman valon ja tekstuurin paikan. */
export function finish(geometry, { color = 0xffffff, glow = 0, power = 1, dye = 0, sheet = 0, uv = null } = {}) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const { count } = flat.getAttribute('position');
  const fill = (name, values) => {
    const data = new Float32Array(count * values.length);
    for (let i = 0; i < data.length; i++) data[i] = values[i % values.length];
    flat.setAttribute(name, new THREE.BufferAttribute(data, values.length));
  };
  fill('color', new THREE.Color(color).toArray());
  fill('glow', new THREE.Color(glow).multiplyScalar(power).toArray());
  fill('paintwork', [sheet, dye]);
  if (uv) flat.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  else fill('uv', [0, 0]);
  return flat;
}

export const block = ([w, h, d], [x, y, z], color, { rx = 0, ry = 0, rz = 0, ...rest } = {}) => finish(
  new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)), { color, ...rest },
);

/** Pyörähdyspinta z-akselin (tai axis) ympäri: profile [[z, r], …]. */
export function turned(profile, [x, y, z], color, { sides = 20, axis = 'z', ...rest } = {}) {
  const rings = profile.map(([along, radius]) => Array.from({ length: sides }, (_, n) => {
    const angle = (n / sides) * PI * 2;
    const [a, b] = [sin(angle) * radius, cos(angle) * radius];
    return axis === 'z' ? [x + a, y + b, z + along] : axis === 'x' ? [x + along, y + a, z + b] : [x + b, y + along, z + a];
  }));
  return loft(rings, { color, ...rest });
}

/** Tanko pisteestä a pisteeseen b. */
export function rod(a, b, radius, color, sides = 7, rest = {}) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const length = from.distanceTo(to);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, sides, 1).translate(0, length / 2, 0);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return finish(geometry.applyQuaternion(turn).translate(...a), { color, ...rest });
}

/** Pyörä, jonka akseli on x-suunnassa: pyöristetty rengas ja vanne. */
export const tyre = (x, y, z, radius, width, rim = METAL) => {
  const w = width / 2;
  return [
    turned([[-w, radius * 0.72], [-w, radius * 0.9], [-w * 0.6, radius], [w * 0.6, radius], [w, radius * 0.9], [w, radius * 0.72]], [x, y, z], RUBBER, { axis: 'x', sides: 18 }),
    turned([[-w * 0.9, 0.01], [-w * 0.55, radius * 0.4], [-w * 0.9, radius * 0.74]], [x, y, z], rim, { axis: 'x', sides: 14, facing: [-1, 0, 0] }),
    turned([[w * 0.9, radius * 0.74], [w * 0.55, radius * 0.4], [w * 0.9, 0.01]], [x, y, z], rim, { axis: 'x', sides: 14, facing: [1, 0, 0] }),
  ];
};

/** Siiven poikkileikkaus: [jänne taaksepäin 0…1, paksuus]. */
const FOIL = (() => {
  const thick = (c) => 5 * (0.2969 * sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4);
  const stops = [0, 0.012, 0.05, 0.14, 0.3, 0.5, 0.74, 1];
  return [...stops.map((c) => [c, thick(c) * 1.15]), ...stops.slice(1, -1).reverse().map((c) => [c, -thick(c) * 0.85])];
})();

/**
 * Siipi asemista { at: [x, y], lead, chord, thick }: lead on etureunan z ja thick paksuus jänteeseen nähden.
 * upright kääntää siiven pystyyn (sivuperäsin), jolloin at on [paikka sivulla, korkeus].
 */
function wing(stations, side, { color = 0xd9dcde, upright = false, ...rest } = {}) {
  const rings = stations.map(({ at: [x, y], lead, chord, thick }) => FOIL.map(([c, t]) => (upright
    ? [x + t * chord * thick, y, lead - c * chord]
    : [side * x, y + t * chord * thick, lead - c * chord])));
  return loft(rings, { color, caps: true, ...rest });
}

/** Rungon pinta: paikka nokasta mitattuna matkana d ja kulmana a ylhäältä oikealle (+x). */
function hullOf({ length, radius, height, nose, tail, droop = 0.2, rise = 0.86, end = 0.1, square = 2 }) {
  const shape = (d) => {
    const [n, t] = [min(d / nose, 1), min((length - d) / tail, 1)];
    const front = sqrt(max(1 - (1 - n) ** 2.1, 0)) ** 1.08;
    const back = end + (1 - end) * sin(min(t, 1) * PI / 2) ** 0.92;
    return { r: radius * min(front, back), y: height - droop * radius * (1 - n) ** 1.6 + (radius - radius * back) * rise };
  };
  const at = (d, a, out = 1) => {
    const { r, y } = shape(d);
    // square > 2 tekee poikkileikkauksesta kulmikkaamman.
    const [s, c] = [sin(a), cos(a)];
    const k = r * out / (abs(s) ** square + abs(c) ** square) ** (1 / square);
    return [s * k, y + c * k, length / 2 - d];
  };
  return { shape, at, length };
}

/** Rungon kuori tekstuurilla: u on matka nokasta ja v kulma ylhäältä oikean kyljen kautta. */
function shell(hull, stops, sides, options) {
  const rings = stops.map((d) => Array.from({ length: sides }, (_, n) => hull.at(d, (n / sides) * PI * 2)));
  return loft(rings, { sheet: SHEET.hull, place: (i, j) => [stops[i] / hull.length, j / sides], ...options });
}

/** Rungon pinnalla oleva ruutu, esimerkiksi ohjaamon ikkuna: neljä kulmaa [d, a] järjestyksessä. */
function pane(hull, corners, color, { out = 1.006, cells = 4, ...rest } = {}) {
  const at = (u, v) => {
    const mix = (k) => (corners[0][k] * (1 - u) + corners[1][k] * u) * (1 - v) + (corners[3][k] * (1 - u) + corners[2][k] * u) * v;
    return hull.at(mix(0), mix(1), out);
  };
  const rings = Array.from({ length: cells + 1 }, (_, i) => Array.from({ length: cells + 1 }, (__, j) => at(i / cells, j / cells)));
  // Ruutu näkyy rungosta ulospäin.
  const { y } = hull.shape(corners[0][0]);
  const [px, py] = rings[cells >> 1][cells >> 1];
  return loft(rings, { color, close: false, facing: [px, py - y, corners[0][0] < 4 ? 0.3 : 0], ...rest });
}
const both = (hull, corners, color, options) => [1, -1].map((side) => pane(hull, corners.map(([d, a]) => [d, a * side]), color, options));

/** Suihkumoottorin kotelo: huuli, puhaltimen lavat, kartio ja pakoputki. (x, y) on akseli ja front etureunan z. */
function nacelle(x, y, front, radius, length, dye = 1) {
  const r = radius;
  const blades = Array.from({ length: 18 }, (_, n) => {
    const angle = (n / 18) * PI * 2;
    return finish(new THREE.BoxGeometry(r * 0.13, r * 0.62, 0.03).rotateY(0.6).translate(0, r * 0.52, 0).rotateZ(angle).translate(x, y, front - length * 0.17), { color: 0x4c5157 });
  });
  return [
    turned([[-length * 0.16, r * 0.8], [-length * 0.05, r * 0.82], [0, r * 0.9]], [x, y, front], DARK, { sides: 26, facing: 'in' }),
    turned([[0, r * 0.9], [0.05, r * 0.94], [0, r * 0.985], [-0.16, r * 1.03]], [x, y, front], 0xb9bec2, { sides: 26, facing: [0, 0, 1] }),
    turned([[-0.16, r * 1.03], [-length * 0.22, r * 1.08], [-length * 0.5, r * 1.04], [-length * 0.78, r * 0.86]], [x, y, front], 0xffffff, { sides: 26, dye }),
    turned([[-length * 0.78, r * 0.86], [-length * 0.77, r * 0.6]], [x, y, front], DARK, { sides: 26, facing: [0, 0, -1] }),
    turned([[-length * 0.7, r * 0.62], [-length * 0.92, r * 0.52], [-length * 1.02, r * 0.4]], [x, y, front], 0x6b655c, { sides: 18 }),
    turned([[-length * 0.95, r * 0.34], [-length * 1.16, 0.02]], [x, y, front], 0x3a3835, { sides: 14 }),
    turned([[-length * 0.175, r * 0.82], [-length * 0.18, 0.01]], [x, y, front], 0x0b0c0e, { sides: 26, facing: [0, 0, 1] }),
    turned([[-length * 0.2, r * 0.27], [-length * 0.1, r * 0.17], [-length * 0.04, 0.01]], [x, y, front], 0x24272b, { sides: 14 }), ...blades,
  ];
}

/** Potkuri ja kartio. */
const propeller = (x, y, z, radius, blades, color = 0x2a2c30) => [
  turned([[-0.25, 0.09 * radius + 0.08], [0.05, 0.09 * radius + 0.06], [0.34, 0.01]], [x, y, z], 0xc9ccd0, { sides: 14 }),
  ...Array.from({ length: blades }, (_, n) => {
    const angle = (n / blades) * PI * 2 + 0.4;
    const shape = [[0.12, 0.09], [0.35, 0.16], [0.7, 0.15], [1, 0.07]].map(([out, wide]) => ({ at: [0, out * radius], lead: wide * radius * 0.55, chord: wide * radius, thick: 0.1 }));
    return wing(shape, 1, { color, upright: true }).rotateY(1.1 + 0.2).rotateZ(angle).translate(x, y, z);
  }),
];

const lamp = (place, color, lit, power = 4) => block([0.14, 0.1, 0.14], place, lit ? color : 0xb9b4ac, { glow: color, power: lit ? power : 0 });
const range = (from, to, count) => Array.from({ length: count }, (_, n) => from + ((to - from) * n) / (count - 1));

/** Kapearunkoinen matkustajakone, 37 m. */
function airliner(lit) {
  const L = 37;
  const hull = hullOf({ length: L, radius: 1.98, height: 3.4, nose: 5.4, tail: 12.5, droop: 0.32 });
  const front = L / 2;
  const stops = [0.01, 0.06, 0.16, 0.34, 0.6, 0.95, 1.4, 1.95, 2.6, 3.4, 4.4, 5.6, ...range(7.5, 23, 9), ...range(24.5, L - 0.02, 13)];
  const main = [
    { at: [1.0, 2.15], lead: front - 11.6, chord: 7.8, thick: 0.13 }, { at: [2.1, 2.3], lead: front - 12.4, chord: 6.9, thick: 0.13 }, { at: [6.3, 2.68], lead: front - 14.7, chord: 4.3, thick: 0.115 },
    { at: [11.5, 3.2], lead: front - 17.5, chord: 2.9, thick: 0.105 }, { at: [16.4, 3.72], lead: front - 20.2, chord: 1.65, thick: 0.1 },
    { at: [16.95, 3.92], lead: front - 20.7, chord: 1.4, thick: 0.09 }, { at: [17.2, 4.5], lead: front - 21.2, chord: 1.1, thick: 0.08 }, { at: [17.42, 6.0], lead: front - 22.3, chord: 0.55, thick: 0.08 },
  ];
  const parts = [
    shell(hull, stops, 40),
    // Siiven juuren suoja vatsan alla
    loft(range(0, 1, 13).map((t) => {
      const s = sin(t * PI) ** 0.55;
      return Array.from({ length: 22 }, (_, n) => {
        const a = (n / 22) * PI * 2;
        return [sin(a) * 2.32 * s, 2.15 + cos(a) * 0.98 * s, front - 9.6 - t * 12.4];
      });
    }), { color: 0xc9cdd1 }),
    // Ohjaamon ikkunat ja niiden pielet
    ...both(hull, [[1.32, 0.03], [1.62, 0.72], [2.28, 0.62], [1.98, 0.03]], GLASS, { out: 1.012, cells: 6 }),
    ...both(hull, [[1.68, 0.76], [2.2, 1.12], [2.75, 1.06], [2.33, 0.66]], GLASS, { out: 1.012, cells: 5 }),
    ...both(hull, [[2.28, 1.13], [2.95, 1.16], [3.1, 0.98], [2.82, 1.02]], GLASS, { out: 1.012 }),
    // Sivuperäsin ja korkeusvakaaja
    wing([{ at: [0, 4.75], lead: front - 26.6, chord: 8.2, thick: 0.05 }, { at: [0, 5.5], lead: front - 28.9, chord: 6, thick: 0.1 }, { at: [0, 8.6], lead: front - 31.4, chord: 4.3, thick: 0.1 }, { at: [0, 11.7], lead: front - 34, chord: 2.5, thick: 0.09 }], 1,
      { color: 0xffffff, upright: true, sheet: SHEET.fin, place: (i, j) => finPlace([0, 0.12, 0.55, 0.98][i], [26.6, 28.9, 31.4, 34][i], [8.2, 6, 4.3, 2.5][i], FOIL[j % FOIL.length][0], [26.6, 37]) }),
    ...[-1, 1].flatMap((side) => [
      wing(main, side), wing(main.slice(5), side, { color: 0xffffff, dye: 1 }),
      wing([{ at: [0.4, 4.35], lead: front - 30.6, chord: 3.9, thick: 0.1 }, { at: [6.2, 4.95], lead: front - 33.8, chord: 1.5, thick: 0.09 }], side),
      ...nacelle(side * 5.75, 1.72, front - 11.7, 1.12, 4.1),
      // Moottorin kannatin
      wing([{ at: [side * 5.75, 2.55], lead: front - 12.4, chord: 5.2, thick: 0.07 }, { at: [side * 5.75, 3.0], lead: front - 13.6, chord: 3.6, thick: 0.08 }], 1, { upright: true, color: 0xe4e6e8 }),
      // Laipan johteiden suojukset siiven alla
      ...[[4.0, 17.6, 2.1], [8.4, 18.6, 2.52], [12, 20, 2.96]].map(([x, d, y]) => turned([[0, 0.02], [-0.5, 0.17], [-1.7, 0.19], [-2.9, 0.02]], [side * x, y, front - d + 1.3], 0xc5c9cd, { sides: 10 })),
      // Päätelineet
      rod([side * 3.75, 2.2, front - 19.2], [side * 3.75, 0.58, front - 19.2], 0.13, METAL, 10), rod([side * 3.7, 1.3, front - 19.2], [side * 2.2, 2.0, front - 18.6], 0.07, METAL),
      ...[-0.46, 0.46].flatMap((x) => tyre(side * 3.75 + x, 0.57, front - 19.2, 0.57, 0.4)), block([0.06, 1.2, 1.2], [side * 4.45, 1.35, front - 19.2], 0xd9dcde),
      lamp([side * 17.0, 4.02, front - 20.62], side > 0 ? 0xff2a16 : 0x22ff66, lit),
    ]),
    rod([0, 1.6, front - 4.7], [0, 0.36, front - 4.45], 0.09, METAL, 9), ...[-0.24, 0.24].flatMap((x) => tyre(x, 0.38, front - 4.45, 0.38, 0.2)),
    ...[-0.42, 0.42].map((x) => block([0.04, 0.55, 1.5], [x, 1.2, front - 4.3], 0xe3e5e7, { rz: x * 0.3 })),
    block([0.03, 0.42, 0.34], [0, 5.55, front - 9], 0xe8eaec), block([0.03, 0.42, 0.34], [0, 5.55, front - 15.5], 0xe8eaec), block([0.03, 0.36, 0.3], [0, 1.28, front - 8], 0xe8eaec),
    lamp([0, 5.42, front - 13.2], 0xff2414, lit, 2.5), turned([[0, 0.2], [-0.24, 0.14]], [0, 5.02, front - L + 0.05], DARK, { sides: 12 }),
  ];
  return parts;
}

/** Peräsimen kohta tekstuurissa: korkeus 0…1 ja matka etureunasta. */
const finPlace = (up, lead, chord, c, [from, to]) => [(lead + chord * c - from) / (to - from), up];

/** Kaksimoottorinen potkurikone, jossa siipi on rungon päällä. */
function commuter(lit) {
  const L = 25;
  const front = L / 2;
  const hull = hullOf({ length: L, radius: 1.42, height: 2.35, nose: 3.9, tail: 9, droop: 0.34, rise: 0.8 });
  const stops = [0.01, 0.05, 0.13, 0.28, 0.5, 0.8, 1.2, 1.7, 2.3, 3.1, 4.1, ...range(5.5, 15.5, 6), ...range(16.4, L - 0.02, 10)];
  return [
    shell(hull, stops, 34),
    ...both(hull, [[1.0, 0.04], [1.22, 0.78], [1.86, 0.68], [1.62, 0.04]], GLASS, { out: 1.014, cells: 6 }), ...both(hull, [[1.26, 0.83], [1.78, 1.18], [2.3, 1.08], [1.92, 0.72]], GLASS, { out: 1.014, cells: 5 }),
    // Siiven liitos rungon päällä
    loft(range(0, 1, 9).map((t) => Array.from({ length: 16 }, (_, n) => {
      const [a, s] = [(n / 16) * PI * 2, sin(t * PI) ** 0.5];
      return [sin(a) * 1.05 * s, 3.72 + cos(a) * 0.42 * s, front - 8.2 - t * 6];
    })), { color: 0xffffff }),
    wing([{ at: [0, 3.5], lead: front - 17.6, chord: 5.8, thick: 0.05 }, { at: [0, 4.3], lead: front - 19.4, chord: 4.2, thick: 0.11 }, { at: [0, 7.5], lead: front - 21.4, chord: 2.9, thick: 0.11 }], 1,
      { color: 0xffffff, upright: true, sheet: SHEET.fin, place: (i, j) => finPlace([0, 0.2, 0.98][i], [17.6, 19.4, 21.4][i], [5.8, 4.2, 2.9][i], FOIL[j % FOIL.length][0], [17.6, 24.6]) }),
    ...[-1, 1].flatMap((side) => [
      wing([{ at: [0, 3.95], lead: front - 9.6, chord: 2.75, thick: 0.15 }, { at: [4.6, 3.98], lead: front - 9.65, chord: 2.7, thick: 0.15 }, { at: [12.4, 4.1], lead: front - 10.1, chord: 1.45, thick: 0.12 }, { at: [12.65, 4.12], lead: front - 10.4, chord: 0.8, thick: 0.08 }], side),
      wing([{ at: [0, 7.42], lead: front - 21.2, chord: 2.1, thick: 0.1 }, { at: [3.7, 7.46], lead: front - 21.7, chord: 1.3, thick: 0.09 }], side),
      // Moottorigondoli
      loft([[0, 0.3], [-0.12, 0.42], [-0.7, 0.5], [-2, 0.55], [-3.6, 0.48], [-5.2, 0.26], [-5.9, 0.05]].map(([z, r]) => Array.from({ length: 18 }, (_, n) => {
        const a = (n / 18) * PI * 2;
        return [side * 4.05 + sin(a) * r * 0.86, 3.62 + cos(a) * r * 1.12, front - 7.5 + z];
      })), { color: 0xffffff, dye: 1 }),
      ...propeller(side * 4.05, 3.68, front - 7.35, 1.95, 6), block([0.34, 0.16, 0.1], [side * 4.05, 3.2, front - 7.56], DARK),
      // Päätelineen kotelo rungon kyljessä
      loft(range(0, 1, 9).map((t) => Array.from({ length: 14 }, (_, n) => {
        const [a, s] = [(n / 14) * PI * 2, sin(t * PI) ** 0.6];
        return [side * 1.35 + sin(a) * 0.62 * s, 1.35 + cos(a) * 0.55 * s, front - 10 - t * 5.4];
      })), { color: 0xffffff }),
      rod([side * 1.7, 1.1, front - 12.7], [side * 2.05, 0.42, front - 12.7], 0.09, METAL), ...[-0.2, 0.2].flatMap((x) => tyre(side * 2.05 + x, 0.41, front - 12.7, 0.41, 0.22)),
      lamp([side * 12.6, 4.2, front - 10.5], side > 0 ? 0xff2a16 : 0x22ff66, lit),
    ]),
    rod([0, 1.2, front - 2.9], [0, 0.3, front - 2.75], 0.07, METAL), ...[-0.15, 0.15].flatMap((x) => tyre(x, 0.3, front - 2.75, 0.3, 0.14)),
    lamp([0, 7.66, front - 22.2], 0xff2414, lit, 2.5),
  ];
}

/** Liikesuihkukone: moottorit perässä ja korkeusvakaaja sivuperäsimen päällä. */
function jet(lit) {
  const L = 17;
  const front = L / 2;
  const hull = hullOf({ length: L, radius: 1.02, height: 1.75, nose: 3.9, tail: 6.4, droop: 0.36, rise: 0.74 });
  const stops = [0.01, 0.05, 0.14, 0.3, 0.55, 0.9, 1.35, 1.9, 2.6, 3.4, 4.4, ...range(5.4, 10.4, 5), ...range(11.2, L - 0.02, 8)];
  return [
    shell(hull, stops, 30, { sheet: 0, color: 0xeef0f1 }),
    ...both(hull, [[1.72, 0.04], [2.05, 0.92], [2.78, 0.8], [2.5, 0.04]], GLASS, { out: 1.014, cells: 6 }), ...both(hull, [[2.12, 0.98], [2.78, 1.28], [3.2, 1.12], [2.85, 0.84]], GLASS, { out: 1.014, cells: 5 }),
    // Soikeat matkustamon ikkunat ja koristeraidat
    ...range(5.2, 9.8, 6).flatMap((d) => both(hull, [[d, 1.42], [d + 0.44, 1.42], [d + 0.44, 1.08], [d, 1.08]], GLASS, { out: 1.01, cells: 3, ...(lit && { glow: 0xffc27a, power: 0.5 }) })),
    ...both(hull, [[1.3, 1.86], [15.4, 1.6], [15.4, 1.42], [3.6, 1.74]], 0xffffff, { out: 1.007, cells: 14, dye: 1 }), ...both(hull, [[3.2, 1.72], [15.6, 1.38], [15.6, 1.33], [3.6, 1.68]], 0xffffff, { out: 1.008, cells: 14, dye: 2 }),
    ...both(hull, [[3.75, 1.75], [4.5, 1.75], [4.5, 0.72], [3.75, 0.72]].map(([d, a]) => [d, a]), 0xe3e6e8, { out: 1.005, cells: 5 }),
    wing([{ at: [0, 2.5], lead: front - 12.2, chord: 4.2, thick: 0.05 }, { at: [0, 3.0], lead: front - 13.3, chord: 3.0, thick: 0.11 }, { at: [0, 5.1], lead: front - 15.1, chord: 2.0, thick: 0.1 }], 1, { color: 0xffffff, dye: 1, upright: true }),
    ...[-1, 1].flatMap((side) => [
      wing([{ at: [0.3, 1.0], lead: front - 6.8, chord: 3.7, thick: 0.12 }, { at: [2.4, 1.16], lead: front - 8.2, chord: 2.3, thick: 0.11 }, { at: [7.7, 1.56], lead: front - 10.4, chord: 1.05, thick: 0.1 }, { at: [8.1, 1.8], lead: front - 10.8, chord: 0.8, thick: 0.08 }, { at: [8.35, 2.6], lead: front - 11.4, chord: 0.4, thick: 0.08 }], side),
      wing([{ at: [0, 5.06], lead: front - 15.0, chord: 1.6, thick: 0.1 }, { at: [2.9, 5.1], lead: front - 16.1, chord: 0.8, thick: 0.09 }], side, { color: 0xf0f2f3 }),
      ...nacelle(side * 1.72, 2.2, front - 10.6, 0.5, 2.7, 0), wing([{ at: [0.7, 2.2], lead: front - 11.2, chord: 1.7, thick: 0.1 }, { at: [1.5, 2.2], lead: front - 11.3, chord: 1.6, thick: 0.1 }], side, { color: 0xe6e8ea }),
      rod([side * 1.75, 1.0, front - 9.3], [side * 1.75, 0.3, front - 9.3], 0.07, METAL), ...[-0.13, 0.13].flatMap((x) => tyre(side * 1.75 + x, 0.3, front - 9.3, 0.3, 0.17)),
      lamp([side * 8.15, 1.92, front - 11], side > 0 ? 0xff2a16 : 0x22ff66, lit),
    ]),
    rod([0, 0.9, front - 2.6], [0, 0.22, front - 2.5], 0.05, METAL), ...tyre(0, 0.23, front - 2.5, 0.23, 0.14),
  ];
}

/** Yksimoottorinen ylätasoinen pienkone. */
function light(lit) {
  const L = 8.2;
  const front = L / 2;
  // Poikkileikkaukset nokasta: [matka, puolikas leveys, ala, ylä, kulmikkuus]
  const shape = [[0.02, 0.2, 0.98, 1.28, 2], [0.1, 0.42, 0.78, 1.42, 2.6], [0.4, 0.49, 0.7, 1.5, 3], [1.3, 0.54, 0.62, 1.58, 3.4], [1.62, 0.55, 0.6, 1.62, 3.4], [2.35, 0.56, 0.58, 2.1, 3.6], [2.75, 0.56, 0.58, 2.2, 3.8], [3.9, 0.54, 0.6, 2.18, 3.8], [4.5, 0.48, 0.68, 2.02, 3.4], [5.3, 0.34, 0.86, 1.74, 2.8], [6.6, 0.2, 1.06, 1.6, 2.4], [7.9, 0.08, 1.26, 1.56, 2]];
  const between = (d) => {
    const k = min(max(shape.findIndex(([at]) => at >= d), 1), shape.length - 1);
    const [a, b] = [shape[k - 1], shape[k]];
    const t = min(max((d - a[0]) / (b[0] - a[0]), 0), 1);
    return a.map((value, n) => value + (b[n] - value) * t);
  };
  const at = (d, a, out = 1) => {
    const [, wide, low, high, power] = between(d);
    const [s, c] = [sin(a), cos(a)];
    const k = out / (abs(s) ** power + abs(c) ** power) ** (1 / power);
    return [s * k * wide, (low + high) / 2 + (c * k * (high - low)) / 2, front - d];
  };
  const hull = { at, length: L, shape: (d) => ({ y: (between(d)[2] + between(d)[3]) / 2 }) };
  const stops = [...shape.map(([d]) => d), 0.75, 2.0, 3.3, 5.9, 7.2].sort((a, b) => a - b);
  const pane_ = (corners, color, options = {}) => both(hull, corners, color, { cells: 4, out: 1.012, ...options });
  return [
    shell(hull, stops, 28, { sheet: 0, color: 0xeceeec }),
    ...pane_([[1.68, 0.02], [1.68, 0.72], [2.32, 0.66], [2.32, 0.02]], GLASS, { cells: 6 }),
    ...pane_([[2.02, 1.42], [2.98, 1.46], [2.92, 0.95], [2.42, 0.95]], GLASS), ...pane_([[3.1, 1.46], [4.0, 1.4], [3.84, 0.98], [3.1, 0.95]], GLASS), ...pane_([[4.12, 1.32], [4.72, 1.18], [4.5, 0.75], [4.05, 0.92]], GLASS),
    ...pane_([[0.35, 1.72], [7.6, 1.5], [7.6, 1.25], [0.35, 1.52]], 0xffffff, { dye: 1, cells: 16, out: 1.014 }), ...pane_([[0.4, 1.84], [6.8, 1.72], [6.8, 1.64], [0.4, 1.77]], 0xffffff, { dye: 2, cells: 16, out: 1.015 }),
    ...[-1, 1].flatMap((side) => [
      wing([{ at: [0, 2.24], lead: front - 2.15, chord: 1.62, thick: 0.13 }, { at: [3.1, 2.32], lead: front - 2.15, chord: 1.6, thick: 0.13 }, { at: [5.3, 2.42], lead: front - 2.35, chord: 1.12, thick: 0.12 }, { at: [5.5, 2.46], lead: front - 2.6, chord: 0.7, thick: 0.08 }], side, { color: 0xeceeec }),
      wing([{ at: [4.55, 2.4], lead: front - 2.27, chord: 1.3, thick: 0.133 }, { at: [5.3, 2.425], lead: front - 2.34, chord: 1.13, thick: 0.13 }, { at: [5.51, 2.46], lead: front - 2.59, chord: 0.72, thick: 0.09 }], side, { dye: 1 }),
      rod([side * 0.52, 0.72, front - 2.7], [side * 2.7, 2.24, front - 2.75], 0.036, 0xe4e6e4), // siipituki
      wing([{ at: [0, 1.46], lead: front - 6.75, chord: 1.15, thick: 0.09 }, { at: [1.75, 1.5], lead: front - 7.0, chord: 0.8, thick: 0.08 }], side, { color: 0xeceeec }),
      rod([side * 0.3, 0.68, front - 3.4], [side * 1.2, 0.26, front - 3.45], 0.045, 0xdcdedc), ...tyre(side * 1.22, 0.24, front - 3.45, 0.24, 0.16),
      loft(range(0, 1, 8).map((t) => Array.from({ length: 12 }, (_, n) => { // pyöränsuojus
        const [a, s] = [(n / 12) * PI * 2, sin(t * PI * 0.94 + 0.12) ** 0.6];
        return [side * 1.22 + sin(a) * 0.125 * s, 0.32 + cos(a) * 0.19 * s, front - 3.08 - t * 0.92];
      })), { color: 0xffffff, dye: 1 }),
      lamp([side * 5.5, 2.5, front - 2.7], side > 0 ? 0xff2a16 : 0x22ff66, false),
    ]),
    wing([{ at: [0, 1.5], lead: front - 6.0, chord: 2.0, thick: 0.05 }, { at: [0, 1.85], lead: front - 6.75, chord: 1.32, thick: 0.1 }, { at: [0, 2.75], lead: front - 7.35, chord: 0.85, thick: 0.1 }], 1, { color: 0xffffff, dye: 1, upright: true }),
    rod([0, 0.75, front - 0.75], [0, 0.22, front - 0.6], 0.035, METAL), ...tyre(0, 0.21, front - 0.6, 0.21, 0.13), ...propeller(0, 1.14, front + 0.1, 0.95, 2),
    ...[-1, 1].map((side) => block([0.2, 0.13, 0.05], [side * 0.25, 1.24, front - 0.07], DARK)), rod([0, 2.2, front - 3.9], [0, 2.62, front - 4.2], 0.012, DARK, 4),
    turned([[0, 0.05], [0.07, 0.04], [0.09, 0.01]], [0, 2.75, front - 7.75], 0x7a1a12, { axis: 'y', sides: 8 }),
  ];
}

const KINDS = { airliner, commuter, jet, light };

/** Lentokoneen malli: nokka osoittaa suuntaan +z ja pyörät ovat maassa. */
export const buildAircraft = (kind, lit) => mergeGeometries(KINDS[kind](lit));
