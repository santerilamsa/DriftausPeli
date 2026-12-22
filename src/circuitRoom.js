const CORNER = 105; // tätä pienemmän kaarresäteen kohta on mutka (m)
const KERB = 1.2; // reunakivi ei hidasta (m)
const RAMP = 0.42; // näin jyrkästi muuri voi erkaantua radasta (m / m)
const BEFORE = 14; // turva-alue alkaa ennen mutkaa ja jatkuu sen jälkeen (näytepisteitä)
const AFTER = 34;
const SOFTEN = 5; // muurin taitteiden pyöristys (näytepisteitä)

/** Pinnat ajoradan ulkopuolella: hidastus (m/s² ja 1/s) ja tärinä. Sorasta pääsee aina omin voimin pois. */
export const GROUNDS = {
  grass: { drag: 1.8, speedDrag: 0.2, rough: 0.7 },
  gravel: { drag: 3, speedDrag: 0.32, rough: 1 },
  tarmac: { drag: 0.2, speedDrag: 0.02, rough: 0.12 },
};

/** Mutkat: { first, last, way, radius }, way on 1 oikealle ja -1 vasemmalle. */
export function findCorners(samples) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const corners = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = [samples[(i + count - 5) % count].tangent, samples[(i + 5) % count].tangent];
    const turn = a.x * b.z - a.z * b.x;
    const radius = (10 * spacing) / Math.max(Math.abs(turn), 1e-6);
    if (radius > CORNER) continue;
    const way = Math.sign(turn);
    const last = corners.at(-1);
    if (last && last.way === way && i - last.last < 24) {
      last.last = i;
      last.radius = Math.min(last.radius, radius);
    } else corners.push({ first: i, last: i, way, radius });
  }
  return corners.filter(({ first, last }) => last - first > 8);
}

/**
 * Kilparadan ajettava tila. width on ajoradan leveys ja verge nurmikaistan leveys suorilla.
 * runoffs luettelee mutkat ajojärjestyksessä: { ground, room } on ulkokaarteen turva-alueen pinta
 * ja leveys (m) ajoradan reunasta muuriin.
 */
export function createCircuitRoom({ samples }, { width, verge, runoffs }) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const wrap = (i) => ((i % count) + count) % count;
  const half = width / 2;
  const corners = findCorners(samples);
  if (corners.length !== runoffs.length) throw new Error(`Radalla on ${corners.length} mutkaa mutta ${runoffs.length} turva-aluetta`);

  const edges = {};
  const grounds = {};
  const normals = {};
  for (const side of [-1, 1]) {
    const wanted = new Array(count).fill(half + verge);
    const ground = (grounds[side] = new Array(count).fill('grass'));
    corners.forEach(({ first, last, way }, n) => {
      if (way === side) return;
      for (let i = first - BEFORE; i <= last + AFTER; i++) {
        wanted[wrap(i)] = half + runoffs[n].room;
        ground[wrap(i)] = runoffs[n].ground;
      }
    });
    // Mutkan sisäpuolella muuri on lähellä, vaikka edellisen mutkan turva-alue ulottuisi sinne asti.
    for (const { first, last, way } of corners) {
      if (way !== side) continue;
      for (let i = first - 2; i <= last + 2; i++) [wanted[wrap(i)], ground[wrap(i)]] = [half + verge, 'grass'];
    }
    for (const step of [1, -1]) {
      for (let n = 0; n < count * 2; n++) {
        const i = wrap(n * step);
        wanted[i] = Math.min(wanted[i], wanted[wrap(i - step)] + RAMP * spacing);
      }
    }
    edges[side] = wanted.map((_, i) => {
      let sum = 0;
      for (let j = -SOFTEN; j <= SOFTEN; j++) sum += wanted[wrap(i + j)];
      return sum / (SOFTEN * 2 + 1);
    });
    const place = (i) => {
      const { position, right } = samples[wrap(i)];
      return [position.x + right.x * side * edges[side][wrap(i)], position.z + right.z * side * edges[side][wrap(i)]];
    };
    normals[side] = samples.map((_, i) => {
      const [[ax, az], [bx, bz]] = [place(i - 1), place(i + 1)];
      const length = Math.hypot(bx - ax, bz - az);
      return { x: (side * (bz - az)) / length, z: (side * (ax - bx)) / length };
    });
  }

  return {
    half,
    corners,
    runoffs,
    edgeAt: (side, i) => edges[side][i],
    kindAt: (side, i) => grounds[side][i],
    groundAt: (side, i, distance) => ({ ...GROUNDS[grounds[side][i]], depth: Math.min(Math.max((distance - half - KERB) / 1.2, 0), 1) }),
    /** Reunakivi tärisyttää vähän, sen takana tärinä riippuu pinnasta. */
    roughAt: (side, i, distance) => (distance < half ? 0 : distance < half + KERB ? 0.45 : GROUNDS[grounds[side][i]].rough),
    /** Yksikkövektori muurista radalle päin. */
    wallNormal: (side, i) => normals[side][i],
  };
}
