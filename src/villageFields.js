import { toGeometry } from './mountain.js';
import { noise } from './villageShape.js';

const STEP = 1.15; // pengermän korkeus (m)
const CELL = 2.2;
export const CROP = { hay: 0, soil: 1, green: 2, wall: 3 };

/** Leikkaa monikulmion pisteet [x, z, korkeus] sille puolelle, jossa korkeus on rajan ylä- (way 1) tai alapuolella (−1). */
function clip(points, limit, way) {
  const kept = [];
  points.forEach((point, n) => {
    const next = points[(n + 1) % points.length];
    const [here, there] = [(point[2] - limit) * way, (next[2] - limit) * way];
    if (here >= 0) kept.push(point);
    if (here * there < 0) {
      const t = here / (here - there);
      kept.push(point.map((value, k) => value + (next[k] - value) * t));
    }
  });
  return kept;
}

/**
 * Pengerretyt pellot rinteessä: maan korkeus pyöristetään ylöspäin askeliksi, ja askelten välissä on pystysuora kivimuuri.
 * corners on pellon neljä kulmaa ja heightAt maan korkeus.
 */
export function createTerraces(corners, heightAt, seed) {
  const [position, uv, crop, index] = [[], [], [], []];
  const [a, b, c, d] = corners;
  const long = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const columns = Math.ceil(Math.max(long(a, b), long(d, c)) / CELL);
  const rows = Math.ceil(Math.max(long(b, c), long(a, d)) / CELL);
  const point = (i, j) => {
    const [s, t] = [i / columns, j / rows];
    const [x, z] = [0, 1].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t);
    return [x, z, heightAt(x, z) + 0.12];
  };
  // Rivit kulkevat pellon sivun suuntaan.
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const across = (x, z) => x * Math.cos(angle) + z * Math.sin(angle);
  const along = (x, z) => z * Math.cos(angle) - x * Math.sin(angle);
  const push = (points, kind) => {
    const base = position.length / 3;
    for (const [x, y, z, u, v] of points) {
      position.push(x, y, z);
      uv.push(u, v);
      crop.push(kind);
    }
    for (let k = 1; k < points.length - 1; k++) index.push(base, base + k, base + k + 1);
  };
  const cropOf = (level) => {
    const dice = noise(level * 7.3, seed * 5.1, 98);
    return dice < 0.42 ? CROP.hay : dice < 0.6 ? CROP.soil : CROP.green;
  };
  const wall = ([x0, z0], [x1, z1], low, high) => {
    const width = Math.hypot(x1 - x0, z1 - z0);
    const start = across(x0, z0) + along(x0, z0);
    push([[x0, low, z0, start, 0], [x1, low, z1, start + width, 0], [x1, high, z1, start + width, high - low], [x0, high, z0, start, high - low]], CROP.wall);
  };
  const triangle = (points, edges) => {
    const heights = points.map(([, , height]) => height);
    const [low, high] = [Math.floor(Math.min(...heights) / STEP), Math.floor(Math.max(...heights) / STEP)];
    for (let level = low; level <= high; level++) {
      const piece = clip(clip(points, level * STEP, 1), (level + 1) * STEP, -1);
      if (piece.length < 3) continue;
      const top = (level + 1) * STEP;
      const kind = cropOf(level);
      push([...piece].reverse().map(([x, z]) => [x, top, z, across(x, z), along(x, z)]), kind);
      // Kivimuuri kulkee korkeuskäyrällä pengermän alareunassa.
      const line = piece.filter(([, , height]) => Math.abs(height - level * STEP) < 1e-6);
      if (line.length === 2 && level > low) wall(line[0], line[1], top - STEP - 0.05, top);
    }
    // Pellon ulkoreuna laskee maahan asti.
    for (const [m, n] of edges) {
      const [p, q] = [points[m], points[n]];
      const parts = Math.max(Math.ceil(Math.abs(p[2] - q[2]) / 0.25), 1);
      for (let k = 0; k < parts; k++) {
        const [from, to] = [k, k + 1].map((step) => p.map((value, i) => value + ((q[i] - value) * step) / parts));
        wall(from, to, Math.min(from[2], to[2]) - 0.8, (Math.floor((from[2] + to[2]) / 2 / STEP) + 1) * STEP);
      }
    }
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const [p, q, r, s] = [point(i, j), point(i + 1, j), point(i, j + 1), point(i + 1, j + 1)];
      triangle([p, q, r], [...(j === 0 ? [[0, 1]] : []), ...(i === 0 ? [[2, 0]] : [])]);
      triangle([q, s, r], [...(i === columns - 1 ? [[0, 1]] : []), ...(j === rows - 1 ? [[1, 2]] : [])]);
    }
  }
  return toGeometry(position, index, { uv: [uv, 2], crop: [crop, 1] });
}
