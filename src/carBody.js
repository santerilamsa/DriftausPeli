import * as THREE from 'three';

export const WHEEL_RADIUS = 0.33;
export const AXLE = 1.35; // akselien etäisyys keskeltä
export const FRONT = -2.25;
export const REAR = 2.25;

const ARCH_RADIUS = 0.375;
const SILL = 0.22;

/** Pehmeä käyrä pisteiden [z, arvo] läpi ilman ylilyöntejä (monotoninen kuutio). */
function smoothCurve(points) {
  const slopes = points.slice(1).map(([z, v], i) => (v - points[i][1]) / (z - points[i][0]));
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const [a, b] = [slopes[i - 1], slopes[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (z) => {
    let i = 0;
    while (i < points.length - 2 && z > points[i + 1][0]) i++;
    const [z0, v0] = points[i];
    const [z1, v1] = points[i + 1];
    const h = z1 - z0;
    const t = THREE.MathUtils.clamp((z - z0) / h, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * tangents[i]
      + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * tangents[i + 1];
  };
}

// Konepellin, vyötärön ja takaluukun korkeus sekä korin puolileveys auton pituussuunnassa
const topHeight = smoothCurve([
  [-2.25, 0.68], [-2.12, 0.75], [-1.35, 0.86], [-0.8, 0.92], [0, 0.94], [1.3, 0.96], [2.05, 0.98], [2.25, 0.93],
]);
const halfWidth = smoothCurve([
  [-2.25, 0.66], [-2.12, 0.78], [-1.8, 0.86], [-1.35, 0.89], [0, 0.86], [1.35, 0.9], [1.9, 0.88], [2.15, 0.84], [2.25, 0.79],
]);

function bottomHeight(z) {
  const distance = Math.min(Math.abs(z - AXLE), Math.abs(z + AXLE));
  if (distance >= ARCH_RADIUS) return SILL;
  return Math.max(SILL, WHEEL_RADIUS + Math.sqrt(ARCH_RADIUS ** 2 - distance ** 2));
}

/** Korin puolileveys kohdassa z korkeudella y (kyljen kaarevuus). */
export function sideX(z, y) {
  const shoulder = topHeight(z) - 0.1;
  const t = THREE.MathUtils.clamp((y - SILL) / (shoulder - SILL), 0, 1);
  return halfWidth(z) * (1 - 0.05 * (1 - t) ** 2 - 0.035 * t ** 3);
}

/** Konepellin tai takaluukun pinnan korkeus kohdassa (x, z). */
function deckY(x, z) {
  const top = topHeight(z);
  const f = x / (sideX(z, top - 0.1) - 0.09);
  return top + 0.025 * (1 - f * f);
}

/** Pintaa myötäilevä tarra: pointAt muuntaa ruudukon (u, v) välillä 0–1 pisteeksi. */
function createDecal(columns, rows, pointAt) {
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, ...pointAt(uv.getX(i), uv.getY(i)));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Vino raita korin kyljessä. */
export function createSideStripe(side, z, length, y, height, slant) {
  return createDecal(3, 4, (u, v) => {
    const pz = z + u * length + v * slant;
    const py = y + v * height;
    // Peilikuvapuolella u käännetään, jotta pinta osoittaa ulospäin.
    const mirroredZ = side > 0 ? z + (1 - u) * length + v * slant : pz;
    return [side * (sideX(mirroredZ, py) + 0.004), py, mirroredZ];
  });
}

/** Pitkittäinen raita konepellissä tai takaluukussa. */
export function createDeckStripe(x0, x1, z0, z1) {
  return createDecal(3, 20, (u, v) => {
    const x = x0 + u * (x1 - x0);
    const z = z1 + v * (z0 - z1);
    return [x, deckY(x, z) + 0.004, z];
  });
}

/** Korin oikean puolen poikkileikkaus helmasta keskilinjalle. */
function section(z) {
  const top = topHeight(z);
  const shoulder = top - 0.1;
  const bottom = Math.min(bottomHeight(z), shoulder - 0.01);
  const points = [];
  for (let i = 0; i <= 8; i++) {
    const y = THREE.MathUtils.lerp(bottom, shoulder, i / 8);
    points.push([sideX(z, y), y]);
  }
  // Pyöristys kyljestä konepelliin
  const edge = sideX(z, shoulder);
  for (let i = 1; i <= 5; i++) {
    const angle = (i / 5) * (Math.PI / 2);
    points.push([edge - 0.09 * (1 - Math.cos(angle)), shoulder + 0.1 * Math.sin(angle)]);
  }
  for (const f of [0.75, 0.5, 0.25, 0]) {
    points.push([(edge - 0.09) * f, top + 0.025 * (1 - f * f)]);
  }
  return points;
}

/** Yhtenäinen korin pinta, jossa on oikeat pyöränaukot. */
export function createBodyGeometry() {
  const stations = new Set();
  for (let i = 0; i <= 60; i++) stations.add(THREE.MathUtils.lerp(FRONT, REAR, i / 60));
  for (const axle of [-AXLE, AXLE]) {
    for (let i = 0; i <= 24; i++) {
      stations.add(axle + Math.cos((i / 24) * Math.PI) * ARCH_RADIUS * 0.9999);
    }
  }
  const zs = [...stations].sort((a, b) => a - b);

  const vertices = [];
  const indices = [];
  const rings = zs.map((z) => {
    const half = section(z);
    const left = half.slice(0, -1).reverse().map(([x, y]) => [-x, y]);
    return [...half, ...left].map(([x, y]) => [x, y, z]);
  });
  const size = rings[0].length;
  rings.forEach((ring) => ring.forEach((point) => vertices.push(...point)));
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < size - 1; i++) {
      const a = r * size + i;
      const b = a + size;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  // Keulan ja perän päätypinnat omilla kärkipisteillään, jotta reuna pysyy terävänä
  for (const [ring, isRear] of [[rings[0], false], [rings.at(-1), true]]) {
    const base = vertices.length / 3;
    vertices.push(0, 0.5, ring[0][2]);
    ring.forEach((point) => vertices.push(...point));
    for (let i = 0; i < size; i++) {
      const a = base + 1 + i;
      const b = base + 1 + ((i + 1) % size);
      indices.push(base, ...(isRear ? [a, b] : [b, a]));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Ohut sauma korin kyljessä pisteiden [z, y] kautta. */
export function createSeamGeometry(points, side, width = 0.009) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([z, y]) => new THREE.Vector3(side * sideX(z, y), y, z)), false, 'catmullrom', 0.1,
  );
  return new THREE.TubeGeometry(curve, 28, width / 2, 4);
}

/**
 * Ohjaamo: pyöristetty kehä, joka kapenee kattoa kohti.
 * Palauttaa lasit ja maalatut osat (pilarit ja katto) erikseen.
 */
export function createCabinGeometries() {
  const levels = [
    { y: 0.9, w: 0.78, front: -0.95, rear: 1.58, r: 0.12 },
    { y: 0.95, w: 0.765, front: -0.86, rear: 1.48, r: 0.12 },
    { y: 1.14, w: 0.69, front: -0.49, rear: 1.13, r: 0.12 },
    { y: 1.31, w: 0.615, front: -0.15, rear: 0.81, r: 0.12 },
    { y: 1.35, w: 0.58, front: -0.05, rear: 0.72, r: 0.12 },
    { y: 1.37, w: 0.5, front: 0.05, rear: 0.62, r: 0.1 },
    { y: 1.385, w: 0.25, front: 0.2, rear: 0.45, r: 0.05 },
    { y: 1.387, w: 0.02, front: 0.32, rear: 0.34, r: 0.005 },
  ];
  const GLASS_ROWS = [1, 2]; // tasovälit, joilla on lasia

  // Kehän osuudet: true = lasi, false = maalipinta
  const sideCuts = [0, 0.03, 0.47, 0.52, 0.8, 1];
  const sideGlass = [false, true, false, true, false];
  const ring = ({ y, w, front, rear, r }) => {
    const points = [];
    const corner = (x, z, from) => {
      for (let i = 1; i < 4; i++) {
        const angle = from + (i / 4) * (Math.PI / 2);
        points.push([x + Math.cos(angle) * r, y, z + Math.sin(angle) * r, false]);
      }
    };
    const lerp = THREE.MathUtils.lerp;
    // Oikea kylki edestä taakse, perä, vasen kylki takaa eteen, tuulilasi
    sideCuts.forEach((f, i) => points.push([w, y, lerp(front + r, rear - r, f), sideGlass[i] ?? false]));
    corner(w - r, rear - r, 0);
    for (let i = 0; i <= 4; i++) points.push([lerp(w - r, r - w, i / 4), y, rear, i < 4]);
    corner(r - w, rear - r, Math.PI / 2);
    sideCuts.toReversed().forEach((f, i) =>
      points.push([-w, y, lerp(front + r, rear - r, f), sideGlass[sideGlass.length - 1 - i] ?? false]));
    corner(r - w, front + r, Math.PI);
    for (let i = 0; i <= 4; i++) points.push([lerp(r - w, w - r, i / 4), y, front, i < 4]);
    corner(w - r, front + r, Math.PI * 1.5);
    return points;
  };

  const rings = levels.map(ring);
  const size = rings[0].length;
  const vertices = rings.flat().flatMap(([x, y, z]) => [x, y, z]);
  const glass = [];
  const paint = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < size; i++) {
      const next = (i + 1) % size;
      const a = r * size + i;
      const b = r * size + next;
      const target = GLASS_ROWS.includes(r) && rings[0][i][3] ? glass : paint;
      target.push(a, a + size, b, b, a + size, b + size);
    }
  }

  // Normaalit lasketaan koko pinnasta, jotta lasin ja pilarin raja on sileä.
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  whole.setIndex([...glass, ...paint]);
  whole.computeVertexNormals();
  const part = (indices) => whole.clone().setIndex(indices);
  return { glass: part(glass), paint: part(paint) };
}
