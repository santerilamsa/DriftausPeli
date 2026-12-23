import { mix, noise, smooth } from './coastShape.js';
import { createRandom } from './random.js';

/**
 * Pöytävuorten muoto. Jyrkänne on pinottu kerroksista: kovat kerrokset ovat pystysuoria ja halkeilleet pylväiksi,
 * pehmeät ovat kuluneet sisään hyllyiksi. Kerrosten korkeudet ovat samat kaikissa vuorissa, kuten oikeassa maaperässä.
 * Juurella on vierinyttä kiveä (talus).
 */
const hash = (a, b = 0) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Kerrokset alhaalta ylös: [alareuna, yläreuna, hyllyn syvyys kerroksen päällä, pylväiden ryhmä, kova]. */
export const LAYERS = (() => {
  const random = createRandom(162);
  const layers = [];
  let group = 0;
  for (let y = -14; y < 280;) {
    const hard = layers.length % 3 !== 2;
    const tall = hard ? 5 + random() * 8 : 1.6 + random() * 1.8;
    if (!hard) group++;
    layers.push([y, y + tall, hard ? 0.35 + random() * 1.1 : 0.7 + random() * 1.3, group, hard]);
    y += tall;
  }
  return layers;
})();

/** Jyrkänteen siirtymä sisäänpäin (m) korkeudella y: hyllyt ja loiva kallistus. */
const INSET = (() => {
  const steps = [0];
  for (const [from, to, ledge, , hard] of LAYERS) steps.push(steps.at(-1) + ledge + (to - from) * (hard ? 0.05 : 0.45));
  return steps;
})();

const layerAt = (y) => {
  let k = 0;
  while (k < LAYERS.length - 1 && LAYERS[k][1] <= y) k++;
  return k;
};
/** Siirtymä sisäänpäin kerroksen k kohdalla, t 0…1 kerroksen sisällä. Kerroksen reunat ovat kuluneet pyöreiksi. */
const insetOf = (k, t) => {
  const [from, to, ledge, , hard] = LAYERS[k];
  const round = hard ? 0.55 * (2 * t - 1) ** 6 : -0.25 * Math.sin(Math.PI * t);
  return INSET[k] + (to - from) * t * (hard ? 0.05 : 0.45) + round + (t === 1 ? ledge * 0.12 : 0);
};

/** Pylväät matkalla u ryhmässä group: { set } on pylvään oma syvyys (m) ja { gap } raon syvyys 0…1. */
function column(u, group, size) {
  const at = u / size + 0.35 * Math.sin(u / size * 1.7 + group);
  const cell = Math.floor(at);
  const t = at - cell;
  const edge = Math.min(t, 1 - t) * size;
  return { set: hash(cell, group), gap: 1 - smooth(edge, 0, 1.5), id: cell };
}

/** Suljettu käyrä ohjauspisteiden läpi: piste matkan osuudella t (Catmull–Rom). */
function curveOf(line) {
  const count = line.length;
  return (t) => {
    const at = (((t % 1) + 1) % 1) * count;
    const i = Math.floor(at);
    const f = at - i;
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => line[(i + k + count) % count]);
    return [0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * f ** 3));
  };
}

/**
 * Laskee vuoren pisteet. spacing(x, z) on pylväiden pisteväli, keepOff(x, z) siirtää juuren irti tiestä ja palauttaa
 * [x, z, tilaa vyörylle], ja floorAt antaa maan korkeuden. fine = false tekee kaukaisen vuoren harvemmista
 * pisteistä, ja coarse suurentaa sen lohkareita.
 * Paluuarvo: columns × rows pistettä riveittäin (viimeinen rivi rajaa laen, joka täytetään tiedostossa desert.js) sekä juuren ääriviiva (foot) ja vyöryn paikat (talus).
 */
export function shapeMesa({ line, top }, seed, { spacing, keepOff = (x, z) => [x, z, 30], floorAt, fine = true, slope = 1, coarse = 1 }) {
  const curve = curveOf(line);
  // Ääriviiva tasavälein, lahdekkeita ja niemekkeitä
  const raw = [];
  let previous = curve(0);
  let walked = 0;
  let next = 0;
  const steps = fine ? 6000 : 1500;
  for (let n = 1; n <= steps; n++) {
    const spot = curve(n / steps);
    walked += Math.hypot(spot[0] - previous[0], spot[1] - previous[1]);
    previous = spot;
    if (walked < next) continue;
    raw.push([...spot, walked]);
    next = walked + spacing(...spot);
  }
  const count = raw.length;
  const area = raw.reduce((sum, [x, z], i) => sum + x * raw[(i + 1) % count][1] - raw[(i + 1) % count][0] * z, 0);
  const way = Math.sign(area); // ulospäin osoittava puoli
  const normalsOf = (points, span) => points.map((_, i) => {
    const [a, b] = [points[(i - span + count) % count], points[(i + span) % count]];
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [((b[1] - a[1]) / size) * way, (-(b[0] - a[0]) / size) * way];
  });
  const swell = Math.min(coarse, 2.6);
  const flat = normalsOf(raw, 3);
  const foot = raw.map(([x, z, u], i) => {
    const out = swell * (13 * (noise(x * 0.028 / swell, z * 0.028 / swell, 120) - 0.5) + 6 * (noise(x * 0.085 / swell, z * 0.085 / swell, 121) - 0.5));
    return [...keepOff(x + flat[i][0] * out, z + flat[i][1] * out), u];
  });
  // Pehmeä suunta sisäänpäin, jotta hyllyt eivät mene ristiin lahdekkeissa.
  const rough = normalsOf(foot, fine ? 4 : 2);
  const normal = rough.map((_, i) => {
    let [x, z] = [0, 0];
    for (let k = -3; k <= 3; k++) {
      x += rough[(i + k + count) % count][0];
      z += rough[(i + k + count) % count][1];
    }
    const size = Math.hypot(x, z) || 1;
    return [x / size, z / size];
  });

  const floors = foot.map(([x, z]) => floorAt(x, z));
  const lowest = Math.min(...floors);
  const talusRows = fine ? [0, 0.18, 0.4, 0.62, 0.82, 1] : [0, 0.5, 1];
  // Kapea vuori ei saa kaventua kärjekseen.
  const across = 2 * Math.min(...[0, 1].map((n) => { const all = foot.map((spot) => spot[n]); return (Math.max(...all) - Math.min(...all)) / 2; }));
  const levels = []; // [korkeus, kerros, kohta kerroksessa]
  const [first, last] = [layerAt(lowest), layerAt(top)];
  for (let k = first; k <= last; k++) {
    const [from, to, , , hard] = LAYERS[k];
    for (const t of fine ? (hard ? [0, 0.1, 0.36, 0.66, 0.9, 1] : [0, 0.5, 1]) : hard ? [0, 1] : [0, 1]) levels.push([mix(from, to, t), k, t]);
  }
  const rings = [5, Math.min(16, 0.1 * across)]; // laki viettää hiukan reunalta sisäänpäin, joten se ei näy tieltä
  const rows = talusRows.length + levels.length + rings.length;
  const [position, uv, rock] = [[], [], []];
  const talus = [];
  const size = coarse;
  const narrowing = Math.min(fine ? 0.86 : 1.5, (0.15 * across) / insetOf(last, 1));
  foot.forEach(([x, z, space, u], i) => {
    const [nx, nz] = normal[i];
    const heap = 0.55 + 0.75 * noise(u * 0.021 + seed * 9, 3, 122);
    const wide = Math.min((fine ? 15 : 0.3 * top) * heap * slope, space);
    const pile = Math.min(wide * 0.72, 0.42 * (top - floors[i]));
    const start = floors[i] + pile; // jyrkänne alkaa vyöryn päältä
    talus.push({ x, z, nx, nz, wide, pile, u });
    const put = (px, y, pz, hollow, scree) => {
      position.push(px, y, pz);
      uv.push(u, y);
      rock.push(hollow, scree);
    };
    for (const t of talusRows) {
      const out = wide * (1 - t);
      const gully = fine ? 1.5 * (noise(u * 0.16, t * 2.1, 123) - 0.5) * Math.sin(Math.PI * t) : 0;
      const [px, pz] = [x + nx * (out + gully), z + nz * (out + gully)];
      put(px, t === 0 ? floorAt(px, pz) - (fine ? 0.6 : 6) : mix(floorAt(px, pz), start, t ** 1.18) + gully * 0.5, pz, 0, 1 - 0.6 * smooth(t, 0.7, 1));
    }
    // Reunasta on lohjennut kappaleita, joten yläviiva on rikkonainen.
    const rim = top - size * (3 * smooth(noise(u * 0.035 / size, seed + 5, 128), 0.44, 0.52) + 3.5 * smooth(noise(u * 0.05 / size, seed + 8, 129), 0.58, 0.66)) - size * 2.2 * noise(u * 0.09 / size, seed, 124);
    const base = insetOf(layerAt(start), (start - LAYERS[layerAt(start)][0]) / (LAYERS[layerAt(start)][1] - LAYERS[layerAt(start)][0]));
    let inward = 0;
    for (const [level, k, t] of levels) {
      const y = Math.min(Math.max(level, start), rim);
      const layer = level < start ? layerAt(start) : level > rim ? layerAt(rim) : k;
      const [from, to, , group, hard] = LAYERS[layer];
      const wideColumn = column(u, group, 15 * size);
      const thin = column(u, group * 7 + 31, 6.2 * size);
      const joints = hard ? size * (1.9 * wideColumn.set + 0.9 * thin.set + 1.9 * wideColumn.gap + 0.85 * thin.gap) : size * 0.8 * noise(u * 0.13, layer, 125);
      const grit = fine ? 0.7 * (noise(u * 0.31, y * 0.36, 126) - 0.5) + 0.35 * (noise(u * 0.9, y * 0.8, 127) - 0.5) : 0;
      inward = narrowing * (insetOf(layer, y === level ? t : (y - from) / (to - from)) - base) + joints * smooth(y, start, start + 2.5) + grit;
      const hollow = hard ? Math.max(0.9 * wideColumn.gap, 0.6 * thin.gap) : 0.25;
      put(x - nx * inward, y, z - nz * inward, hollow * smooth(y, start, start + 2), 0);
    }
    const [ex, ez] = [x - nx * inward, z - nz * inward];
    for (const ring of rings) {
      put(ex - nx * ring, rim - 0.2 * ring, ez - nz * ring, 0, 0);
    }
  });
  return { position, uv, rock, columns: count, rows, way, foot, talus, top };
}

/** Onko piste jyrkänteen juuren ääriviivan sisällä? */
export function isInside(foot, x, z) {
  let inside = false;
  for (let i = 0, j = foot.length - 1; i < foot.length; j = i++) {
    const a = foot[i];
    const b = foot[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
