import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { elevate } from './elevation.js';

export const ROAD_WIDTH = 12;
export const EDGE_OFFSET = ROAD_WIDTH / 2 + 4.4; // ajettavan alueen reunan etäisyys keskilinjasta
const SPACING = 1.2; // näytepisteiden väli (m), sama kaikilla kentillä
// Tie ja maa piirretään muun maiseman jälkeen, jotta peittoon jääviä kohtia ei lasketa turhaan.
const ROAD_ORDER = 0.3;
const GROUND_ORDER = 0.6;

/** Tasavälein otetut pisteet: sijainti, kulkusuunta ja suunta oikealle. heights on mäkisen radan korkeusprofiili ja easing sen taitteiden pyöristys (elevation.js). */
export function createTrack(points, heights = null, easing = undefined) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  curve.arcLengthDivisions = 4000;
  const length = curve.getLength();
  const count = Math.round(length / SPACING);

  const samples = [];
  for (let i = 0; i < count; i++) {
    const position = curve.getPointAt(i / count);
    const tangent = curve.getTangentAt(i / count);
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x);
    samples.push({ position, tangent, right });
  }
  const track = { samples, length };
  if (heights) elevate(track, heights, easing);
  return track;
}

/** Tietä seuraava nauha kahden poikkileikkauspisteen [sivusiirtymä, korkeus] välissä. Sivusiirtymä voi olla myös funktio näytepisteen numerosta. */
export function ribbon(samples, from, to, material, open = false) {
  const vertices = [];
  const uvs = []; // sivusiirtymä ja matka metreinä
  const indices = [];
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);

  // Suljetun nauhan alku toistuu lopussa, jotta matka kasvaa myös viimeisellä välillä.
  const last = open ? count - 1 : count;
  for (let i = 0; i <= last; i++) {
    const { position, right } = samples[i % count];
    for (const [place, height] of [from, to]) {
      const offset = typeof place === 'function' ? place(i % count) : place;
      vertices.push(position.x + right.x * offset, position.y + height, position.z + right.z * offset);
      uvs.push(offset, i * spacing);
    }
    if (i === last) break;
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = ROAD_ORDER;
  return mesh;
}

/** Valkoinen katkoviiva tien keskellä. */
function createDashes(samples, material) {
  const [dash, gap] = [3, 10]; // viivan pituus ja jakso näytepisteinä
  const count = Math.round(samples.length / gap);
  const parts = Array.from({ length: count }, (_, n) => {
    const first = Math.min(Math.round((n * samples.length) / count), samples.length - dash - 1);
    const { geometry } = ribbon(samples.slice(first, first + dash + 1), [-0.075, 0.06], [0.075, 0.06], material, true);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) + first * 1.2);
    return geometry;
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = ROAD_ORDER;
  return mesh;
}

/** surfaces.apply lisää materiaaleihin rakeen ja märkyyden. */
export function createRoad({ samples, room }, surfaces, { asphalt: asphaltColor, verge, wetness, snow, pavement, crossings = [], coarse = false, racingLine, dashed = false, glare, drift = null }, { color: groundColor, look }) {
  const group = new THREE.Group();
  const { half } = room;
  const loop = samples.length * samples[0].position.distanceTo(samples[1].position); // sama matka kuin nauhan uv:ssä

  const ground = (color, look) => surfaces.apply(new THREE.MeshLambertMaterial({ color }), look);
  // Päällysteen reuna murenee pientareen soraan; kaupungissa reunakiven vieressä on likainen vesiuoma.
  const edge = racingLine ? null : pavement ? 'gutter' : verge;
  const asphalt = ground(asphaltColor, { wetness, snow, grain: 0.3, asphalt: true, loop, edge, racing: Boolean(racingLine), strewn: look === 'litter' && !dashed, coarse, glare, drift });
  const paint = { wetness, snow, grain: 0.3, asphalt: true, loop, paintedOn: asphaltColor, drift };
  const white = ground(0xc2c4c4, paint);
  const yellow = ground(0xb88a30, paint);

  // Suojatien raidat kulkevat ajosuuntaan.
  const stripes = [];
  for (const place of crossings) {
    const first = Math.round(place * samples.length);
    for (let across = -half + 1; across < half - 0.6; across += 1.12) {
      stripes.push(ribbon(samples.slice(first, first + 4), [across, 0.062], [across + 0.56, 0.062], white, true).geometry);
    }
  }
  if (stripes.length) {
    const zebra = new THREE.Mesh(mergeGeometries(stripes), white);
    zebra.renderOrder = ROAD_ORDER;
    group.add(zebra);
  }
  const beside = (from, to, height, material) => {
    for (const side of [-1, 1]) {
      group.add(ribbon(samples, ...(side < 0 ? [[-to, height], [-from, height]] : [[from, height], [to, height]]), material));
    }
  };
  if (racingLine) {
    // Kilparadan reunat tekee createCircuit.
  } else if (pavement) {
    // Reunakivi ja laatoitettu jalkakäytävä
    const slabs = ground(pavement, { wetness: 0.55, grain: 0.7, paving: true });
    const kerb = ground(0x8d8d92, { wetness: 0, grain: 0.7 });
    beside(half + 0.2, EDGE_OFFSET + 3.5, 0.05, slabs);
    beside(half, half + 0.26, 0.058, kerb);
  } else if (drift === null) { // aavikolla pientareen tekee createDesert
    beside(half - 0.1, half + 2.5, 0.02, snow
      ? ground(groundColor, { wetness: 0, grain: 0.4, look })
      : ground(verge, { wetness: 0, grain: 0.5, look: 'gravel', into: { color: groundColor, look } }));
  }

  const line = (center, width, material) =>
    ribbon(samples, [center - width / 2, 0.06], [center + width / 2, 0.06], material);

  const surface = ribbon(samples, [-half, 0.04], [half, 0.04], asphalt);
  if (racingLine) {
    const sides = surface.geometry.getAttribute('position').count;
    surface.geometry.setAttribute('racing', new THREE.Float32BufferAttribute(
      Array.from({ length: sides }, (_, i) => racingLine[(i >> 1) % racingLine.length]), 1,
    ));
  } else {
    if (!dashed) group.add(line(-0.17, 0.14, yellow), line(0.17, 0.14, yellow));
    else group.add(createDashes(samples, white));
  }
  group.add(
    surface,
    line(-half + 0.45, 0.16, white),
    line(half - 0.45, 0.16, white),
  );
  return group;
}

/** Maa tien ympärillä. Ilman maastoa se on tasainen, ja eastEdge ja northEdge katkaisevat sen itä- ja pohjoisreunasta, esimerkiksi laituriin. */
export function createGround(surfaces, { color, look, eastEdge = 480, northEdge = -800 }, terrain) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: look === 'snow' ? 0.4 : 0.7, look });
  const tiles = terrain ?? [new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2).translate(eastEdge - 750, 0, northEdge + 750)];
  const group = new THREE.Group();
  for (const tile of tiles) {
    const ground = new THREE.Mesh(tile, material);
    ground.receiveShadow = true;
    ground.renderOrder = GROUND_ORDER;
    group.add(ground);
  }
  return group;
}
