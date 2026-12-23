import * as THREE from 'three';
import { createGlowTexture, createHaloMaterial } from './lamps.js';
import { createParkingCity } from './parkingCity.js';
import { FACADE, POST, createParkingLight, inHall, postHeads } from './parkingLight.js';
import { Builder, MARK, createChainLink, createConcrete, createFloorPaint } from './parkingMaterials.js';
import { BAYS, BEAMS, BUILDING, CEILING, DECK, GATES, SLOT, STREET, clamp, traceEdge } from './parkingPlan.js';
import { zoneOf } from './parkingRoom.js';
import { MODELS, buildModel, byArea, createPropMaterial, repeatModel, unlit } from './props.js';
import { onlyNear } from './detail.js';
import { ribbon } from './road.js';

const FLOOR = 0.04; // lattian pinta keskilinjan yläpuolella, sama kuin teissä (m)
const PARAPET = { height: 0.72, thick: 0.3, fence: 2.3 };
const RAMP_WALL = 0.95; // rampin kaiteen korkeus (m)
const REFLECTED = 26; // m; kauempana olevat putket eivät enää kiillä lattiassa
const COLD = 0xe2f0ea;
const WARM = 0xffcd98;
const METAL = 0x565b60;

/** Ryhmä, joka piirretään vain, kun kameran paikasta voi nähdä sen. Toimii samoin kaikille kameroille. */
class Zone extends THREE.Group {
  constructor(isSeen) {
    super();
    this.isLOD = true; // piirtäjä kutsuu silloin update-funktiota jokaiselle kameralle
    this.autoUpdate = true;
    this.isSeen = isSeen;
    this.eye = new THREE.Vector3();
  }

  update(camera) {
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    const seen = this.isSeen(this.eye);
    for (const child of this.children) child.visible = seen;
  }
}

/** Halli näkyy sen sisältä, kaartuvalta rampilta ja laskevan rampin suunnasta. Kattokannen esineet näkyvät muualta kuin hallista. */
const seesHall = (eye) => inHall(eye) || eye.z < BUILDING.top + 3 || (eye.x > 0 && eye.x < SLOT.right + 45 && eye.z > SLOT.top - 6 && eye.z < SLOT.bottom + 6);
const seesRoof = (eye) => !inHall(eye);

const mesh = (geometry, material, order = 0) => {
  const part = new THREE.Mesh(geometry, material);
  part.renderOrder = order;
  return part;
};

/** Vaakasuora suorakulmio korkeudella y. */
function plate(left, top, right, bottom, y) {
  return new THREE.PlaneGeometry(right - left, bottom - top).rotateX(-Math.PI / 2).translate((left + right) / 2, y, (top + bottom) / 2);
}

/** Lattiat: halli, kattokansi aukon ympärillä ja rampit. */
function createFloors({ samples }, surfaces, day) {
  const lay = (color, options) => surfaces.apply(new THREE.MeshLambertMaterial({ color }), { grain: 0.25, ...options });
  const hall = lay(0x8b8780, { wetness: 0.42, look: 'garage', pool: [0.618, 0.65] });
  const deck = lay(day ? 0x716e68 : 0x7a7670, { wetness: 0, look: 'deck' });
  const floor = (geometry, material) => {
    const part = mesh(geometry, material, 0.3);
    part.receiveShadow = true;
    return part;
  };
  const { left, right, top, bottom, hall: middle } = BUILDING;
  const y = DECK + FLOOR;
  const [first, last] = [samples.findIndex(({ position }) => position.z < top + 0.4 && position.x < 0), samples.findIndex(({ position }) => position.z > top - 0.4 && position.x > 0 && position.y > 4)];
  const down = samples.map(({ position }, i) => ({ position, i })).filter(({ position: { x, z } }) => x > SLOT.left - 1.4 && x < SLOT.right + 1.4 && z > 47 && z < 53).map(({ i }) => i);
  const strip = (from, to, half) => floor(ribbon(samples.slice(from, to + 1), [-half, FLOOR], [half, FLOOR], deck, true).geometry, deck);
  return {
    hall: [floor(plate(left, top, middle, bottom, FLOOR), hall)],
    roof: [
      floor(plate(left, top, middle, bottom, y), deck),
      floor(plate(middle, top, right, SLOT.top, y), deck),
      floor(plate(middle, SLOT.bottom, SLOT.right, bottom, y), deck),
      floor(plate(SLOT.right, SLOT.top, right, bottom, y), deck),
    ],
    ramps: [strip(first, last, 7.9), strip(down[0], down.at(-1), 8)],
    up: [first, last],
    down: [down[0], down.at(-1)],
  };
}

/** Hallin pylväät, palkit, katto, putket ja seinät aukkoineen. */
function buildHall(plan) {
  const { left, right, top, bottom, hall: middle } = BUILDING;
  const inside = new Builder();
  const above = new Builder();
  const shell = new Builder();
  const STRIPED = 1.3;
  for (const { x, z, round, size, striped } of plan.columns) {
    const cast = (height, y, mark, grow = 0) => (round
      ? inside.pillar(size / 2 + grow, height, [x, y, z], 0xffffff, { mark })
      : inside.box([size + grow * 2, height, size + grow * 2], [x, y, z], 0xffffff, { mark, skip: 'y-y+' }));
    cast(striped ? STRIPED : 0.02, 0, MARK.hazard, 0.004);
    cast(CEILING, 0, MARK.none);
    above.box([size + 0.7, 0.22, size + 0.7], [x, BEAMS.across - 0.2, z], 0xe6e6e6, { skip: 'y+' });
  }
  const across = BAYS.x;
  for (const x of across) above.box([0.62, CEILING - BEAMS.across, bottom - top], [x, BEAMS.across, (top + bottom) / 2], 0xd8d8d8, { skip: 'y+z-z+' });
  for (const z of BAYS.z) above.box([middle - left, CEILING - BEAMS.along, 0.5], [(left + middle) / 2, BEAMS.along, z], 0xcfcfcf, { skip: 'y+x-x+' });
  // Palkkien välissä kulkevat matalammat rivat
  for (let x = left + 2.4; x < middle - 1; x += 2.45) if (across.every((beam) => Math.abs(beam - x) > 0.7)) above.box([0.16, 0.2, bottom - top], [x, CEILING - 0.2, (top + bottom) / 2], 0xb9b9b9, { skip: 'y+z-z+' });
  above.quad([[left, CEILING, top], [middle, CEILING, top], [middle, CEILING, bottom], [left, CEILING, bottom]], [0, -1, 0], [[left, top], [middle, top], [middle, bottom], [left, bottom]], 0xc9c9c9);

  // Seinät: kaiteen korkuinen alaosa, pilarit ja ylöspäin kattokaiteeseen jatkuva palkki
  const wall = (x0, z0, x1, z1, out, open) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const [ux, uz] = [(x1 - x0) / length, (z1 - z0) / length];
    const turn = Math.atan2(-uz, ux);
    const piece = (from, to, y, height, tint = 0xffffff, options = {}) => {
      const middleOf = (from + to) / 2;
      shell.box([to - from, height, 0.32], [x0 + ux * middleOf + out[0] * 0.16, y, z0 + uz * middleOf + out[1] * 0.16], tint, { turn, ...options });
    };
    if (!open) {
      piece(0, length, -0.9, DECK + 0.9);
      return;
    }
    const gate = open.gate ? [open.gate.x - open.gate.half - x0, open.gate.x + open.gate.half - x0] : [Infinity, Infinity];
    const runs = open.gate ? [[0, gate[0]], [gate[1], length]] : [[0, length]];
    for (const [from, to] of runs) piece(from, to, -0.9, FACADE.sill + 0.9);
    piece(0, length, FACADE.lintel, DECK - FACADE.lintel);
    const start = Math.ceil((x0 * ux + z0 * uz) / FACADE.pitch - 0.5) + 0.5;
    for (let n = start; n * FACADE.pitch - (x0 * ux + z0 * uz) < length; n++) {
      const at = n * FACADE.pitch - (x0 * ux + z0 * uz);
      if (at > gate[0] - 0.5 && at < gate[1] + 0.5) continue;
      piece(at - FACADE.pier / 2, at + FACADE.pier / 2, FACADE.sill, FACADE.lintel - FACADE.sill, 0xf0f0f0, { skip: 'y-y+' });
    }
    if (open.gate) {
      for (const edge of gate) piece(edge - 0.35, edge + 0.35, 0, FACADE.lintel, 0xffffff, { mark: MARK.none, skip: 'y+' });
      piece(gate[0], gate[1], FACADE.lintel - 0.32, 0.32, 0xffffff, { mark: MARK.hazard });
    }
  };
  wall(left, top, middle, top, [0, -1], { gate: GATES.up });
  wall(left, bottom, middle, bottom, [0, 1], {});
  wall(left, top, left, bottom, [-1, 0], {});
  // Itäseinä, jossa on laskevan rampin aukko
  wall(middle, top, middle, SLOT.top, [1, 0], null);
  wall(middle, SLOT.bottom, middle, bottom, [1, 0], null);
  shell.box([0.32, DECK - FACADE.lintel, SLOT.bottom - SLOT.top], [middle + 0.16, FACADE.lintel, 50], 0xffffff);
  shell.box([0.36, 0.34, SLOT.bottom - SLOT.top], [middle + 0.16, FACADE.lintel - 0.34, 50], 0xffffff, { mark: MARK.hazard });
  // Itäpään julkisivu ja talon alakerrat kadulle asti
  wall(middle, top, right, top, [0, -1], null);
  wall(middle, bottom, right, bottom, [0, 1], null);
  wall(right, top, right, bottom, [1, 0], null);
  shell.box([right - left - 0.4, -STREET - 0.8, bottom - top - 0.4], [(left + right) / 2, STREET, (top + bottom) / 2], 0x9a9a9a, { skip: 'y-' });

  // Sprinkleriputket, ilmanvaihtokanava ja kaapelihylly
  const service = new Builder();
  for (const z of [-34, -13.4, 11.4, 33.6, 56]) service.pipe(0.045, [left, 3.42, z], [middle, 3.42, z], 0x7a2a20);
  for (const z of [36.6, -37.6]) service.pipe(0.2, [left + 4, 3.3, z], [middle - 6, 3.3, z], 0x8c9094, 10);
  for (const x of [-140, -20]) service.pipe(0.055, [x, 3.45, top], [x, 3.45, bottom], 0x74787c);
  for (const z of [-34, -13.4, 11.4, 33.6, 56]) for (let x = left + 4; x < middle; x += 6.2) service.box([0.03, 0.9, 0.03], [x, 3.42, z], 0x44484c, { skip: 'y-y+' });
  return { inside, above, shell, service };
}

/** Kattokaiteet, rampin aukon reunat, porrashuone ja ilmanvaihtokoneet. */
function buildRoof(plan) {
  const { left, right, top, bottom } = BUILDING;
  const solid = new Builder();
  const metal = new Builder();
  const net = { position: [], normal: [], uv: [], index: [] };
  const casters = [];
  const lamps = [];
  const parapet = (x0, z0, x1, z1, fenced = true) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const turn = Math.atan2(-(z1 - z0), x1 - x0);
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    solid.box([length, PARAPET.height, PARAPET.thick], [mx, DECK, mz], 0xf2f2f2, { turn });
    solid.box([length, 0.1, PARAPET.thick + 0.12], [mx, DECK + PARAPET.height, mz], 0xd8d8d8, { turn });
    casters.push({ x: mx, z: mz, turn, width: length, length: PARAPET.thick, top: DECK + PARAPET.height + 0.1, low: !fenced });
    if (!fenced) return;
    const y = DECK + PARAPET.height + 0.1;
    const at = net.position.length / 3;
    net.position.push(x0, y, z0, x1, y, z1, x1, y + PARAPET.fence - 0.8, z1, x0, y + PARAPET.fence - 0.8, z0);
    for (let i = 0; i < 4; i++) net.normal.push(0, 1, 0);
    net.uv.push(0, 0, length, 0, length, PARAPET.fence - 0.8, 0, PARAPET.fence - 0.8);
    net.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    const count = Math.max(Math.round(length / 3.2), 1);
    for (let n = 0; n <= count; n++) metal.box([0.06, PARAPET.fence - 0.76, 0.06], [x0 + ((x1 - x0) * n) / count, y, z0 + ((z1 - z0) * n) / count], METAL, { turn, skip: 'y-' });
    for (const rise of [0.04, PARAPET.fence - 0.8]) metal.box([length, 0.045, 0.045], [mx, y + rise, mz], METAL, { turn });
  };
  const gate = GATES.deck;
  parapet(left, top, gate.x - gate.half - 0.3, top);
  parapet(gate.x + gate.half + 0.3, top, right, top);
  parapet(right, top, right, bottom);
  parapet(right, bottom, left, bottom);
  parapet(left, bottom, left, top);
  // Laskevan rampin aukko
  parapet(SLOT.left, SLOT.top - 0.16, SLOT.right - 8, SLOT.top - 0.16, false);
  parapet(SLOT.left, SLOT.bottom + 0.16, SLOT.right - 8, SLOT.bottom + 0.16, false);
  parapet(SLOT.left - 0.1, SLOT.top, SLOT.left - 0.1, SLOT.bottom, false);

  plan.houses.forEach(({ x, z, width, length, height }, n) => {
    const stairs = height > 3;
    casters.push({ x, z, width, length, top: DECK + height });
    if (stairs) {
      solid.box([width, height, length], [x, DECK, z], 0xffffff);
      solid.box([width + 0.7, 0.24, length + 0.7], [x, DECK + height, z], 0xcccccc);
      // Ovi, ikkunanauha ja lamppu oven päällä
      for (const side of [-1, 1]) {
        metal.box([1.25, 2.15, 0.08], [x - width * 0.22, DECK + 0.04, z + side * (length / 2 + 0.02)], 0x4b2f28);
        metal.box([1.45, 0.09, 0.14], [x - width * 0.22, DECK + 2.2, z + side * (length / 2 + 0.03)], 0x2b2d30);
        metal.box([2.6, 0.7, 0.06], [x + width * 0.2, DECK + 1.7, z + side * (length / 2 + 0.02)], 0x1c242b);
        lamps.push({ x: x - width * 0.22, y: DECK + 2.5, z: z + side * (length / 2 + 0.12) });
      }
      metal.box([0.7, 0.5, 0.9], [x + width * 0.3, DECK + height + 0.24, z], 0x7a7f83);
      metal.pillar(0.035, 3.4, [x - width * 0.35, DECK + height, z + 1], 0x60656a, { sides: 6 });
      return;
    }
    solid.box([width + 0.6, 0.18, length + 0.6], [x, DECK, z], 0xc8c8c8);
    metal.box([width, height - 0.3, length], [x, DECK + 0.18, z], 0x8d9296);
    for (let k = 0; k < 7; k++) metal.box([width + 0.04, 0.05, length + 0.04], [x, DECK + 0.45 + k * 0.2, z], 0x5c6165);
    for (const side of [-1, 1]) metal.pillar(length * 0.27, 0.22, [x + side * width * 0.25, DECK + height - 0.12, z], 0x3c4044, { sides: 14, cap: true });
    metal.pipe(0.16, [x + width / 2, DECK + 0.6, z], [x + width / 2 + 3 + n, DECK + 0.6, z], 0x8a8f93, 9);
  });
  return { solid, metal, net, casters, lamps };
}

/** Ramppien kaiteet ja reunakivet sekä kaartuvan rampin kantavat osat. */
function buildRamps(track, { up, down }) {
  const { samples, room } = track;
  const solid = new Builder();
  const step = 2;
  const post = (x, y, z) => solid.pillar(0.75, y - STREET, [x, STREET, z], 0xdedede, { sides: 14 });
  const run = ([first, last], build) => {
    for (const side of [-1, 1]) {
      for (let i = first; i < last; i += step) {
        const [a, b] = [i, Math.min(i + step, last)].map((n) => {
          const { position, right } = samples[n];
          const edge = room.edgeAt(side, n);
          return {
            n, y: position.y, along: n * 1.2, inward: [-right.x * side, 0, -right.z * side],
            at: (beyond, rise) => [position.x + right.x * side * (edge + beyond), position.y + rise, position.z + right.z * side * (edge + beyond)],
          };
        });
        build(side, a, b);
      }
    }
  };
  /** Nelikulmio kahden poikkileikkauksen välissä. Kohdat p ja q ovat [siirtymä, korkeus], ja normaali annetaan kummallekin. */
  const face = (side, a, b, p, q, normal, color, mark = 0) => {
    const corners = side > 0 ? [a.at(...p), b.at(...p), b.at(...q), a.at(...q)] : [b.at(...p), a.at(...p), a.at(...q), b.at(...q)];
    const uvs = side > 0 ? [[a.along, p[1]], [b.along, p[1]], [b.along, q[1]], [a.along, q[1]]] : [[b.along, p[1]], [a.along, p[1]], [a.along, q[1]], [b.along, q[1]]];
    // Kiertosuunta tarkistetaan normaalista, joten kutsujan ei tarvitse tietää sitä.
    const [u, v] = [1, 3].map((n) => corners[n].map((value, axis) => value - corners[0][axis]));
    const facing = (u[1] * v[2] - u[2] * v[1]) * normal[0] + (u[2] * v[0] - u[0] * v[2]) * normal[1] + (u[0] * v[1] - u[1] * v[0]) * normal[2];
    if (facing < 0) {
      corners.reverse();
      uvs.reverse();
    }
    solid.quad(corners, normal, uvs, color, mark);
  };
  const KERB = 0xb98a1c;
  const kerb = (side, a, b) => {
    face(side, a, b, [-0.16, 0.03], [-0.16, 0.2], a.inward, KERB, MARK.painted);
    face(side, a, b, [-0.16, 0.2], [0.08, 0.2], [0, 1, 0], KERB, MARK.painted);
  };
  run(up, (side, a, b) => {
    const outward = a.inward.map((value) => -value);
    kerb(side, a, b);
    face(side, a, b, [0.06, 0], [0.06, RAMP_WALL], a.inward, 0xf4f4f4);
    face(side, a, b, [0.06, RAMP_WALL], [0.4, RAMP_WALL], [0, 1, 0], 0xe0e0e0);
    face(side, a, b, [0.4, -1.1], [0.4, RAMP_WALL], outward, 0xe8e8e8);
    face(side, a, b, [0.4, -1.1], [-3.5, -1.1], [0, -1, 0], 0xb0b0b0);
    if (side > 0 && a.n % 14 < step && samples[a.n].position.z < BUILDING.top - 6) post(samples[a.n].position.x, samples[a.n].position.y - 1, samples[a.n].position.z);
  });
  run(down, (side, a, b) => {
    kerb(side, a, b);
    if (a.y > DECK - 0.05 && b.y > DECK - 0.05) return;
    const rise = (part) => [0.5, DECK - part.y];
    const corners = [a, b].map((part) => ({ low: part.at(0.5, 0), high: part.at(...rise(part)) }));
    const quad = side > 0 ? [corners[0].low, corners[1].low, corners[1].high, corners[0].high] : [corners[1].low, corners[0].low, corners[0].high, corners[1].high];
    const [u, v] = [1, 3].map((n) => quad[n].map((value, axis) => value - quad[0][axis]));
    if ((u[1] * v[2] - u[2] * v[1]) * a.inward[0] + (u[0] * v[1] - u[1] * v[0]) * a.inward[2] < 0) quad.reverse();
    solid.quad(quad, a.inward, quad.map(([x, y]) => [x, y]), 0xf0f0f0);
  });
  return solid;
}

/** Betoniporsas: leveä jalka ja kapea yläosa. +x osoittaa radalle, ja pituus on z-suunnassa. */
function jerseyGeometry(mark) {
  const builder = new Builder();
  const profile = [[0.31, 0], [0.31, 0.09], [0.19, 0.33], [0.1, 0.92], [0.08, 0.95]];
  const half = 1.5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < profile.length - 1; i++) {
      const [[x0, y0], [x1, y1]] = [profile[i], profile[i + 1]];
      const size = Math.hypot(x1 - x0, y1 - y0);
      const normal = [(side * (y1 - y0)) / size, (x0 - x1) / size, 0];
      const corners = [[side * x0, y0, side * half], [side * x0, y0, -side * half], [side * x1, y1, -side * half], [side * x1, y1, side * half]];
      builder.quad(corners, normal, corners.map(([, y, z]) => [z, y]), 0xffffff, mark);
    }
    const end = profile.map(([x, y]) => [x, y, side * half]);
    for (let i = 0; i < end.length - 1; i++) {
      const [a, b] = [end[i], end[i + 1]];
      const corners = [[-a[0], a[1], a[2]], a, b, [-b[0], b[1], b[2]]];
      if (side < 0) corners.reverse();
      builder.quad(corners, [0, 0, side], corners.map(([x, y]) => [x, y]), 0xb0b0b0, mark);
    }
  }
  builder.quad([[-0.08, 0.95, half], [0.08, 0.95, half], [0.08, 0.95, -half], [-0.08, 0.95, -half]], [0, 1, 0], [[0, half], [0.1, half], [0.1, -half], [0, -half]], 0xffffff, mark);
  return builder.build();
}

/** Mellakka-aita: putkikehys, pystytangot ja jalat. */
function barrierGeometry() {
  const builder = new Builder();
  const [half, low, high] = [1.12, 0.2, 1.08];
  for (const y of [low, high]) builder.pipe(0.021, [0, y, -half], [0, y, half], 0xffffff, 5);
  for (const z of [-half, half]) builder.pillar(0.021, high - low, [0, low, z], 0xffffff, { sides: 5 });
  for (let n = 1; n < 14; n++) builder.pillar(0.009, high - low, [0, low, -half + (n * half * 2) / 14], 0xe6e6e6, { sides: 3 });
  for (const z of [-0.8, 0.8]) builder.box([0.62, 0.025, 0.06], [0, 0.045, z], 0xc8c8c8);
  for (const z of [-0.8, 0.8]) builder.box([0.03, 0.16, 0.03], [0, 0.05, z], 0xc8c8c8);
  return builder.build();
}

/** Neljän renkaan pino. */
function tyreGeometry(sides, tyres = 4) {
  const profile = [new THREE.Vector2(0.25, 0)];
  for (let n = 0; n < tyres; n++) for (const [radius, height] of [[0.38, 0.005], [0.43, 0.05], [0.44, 0.13], [0.43, 0.2], [0.37, 0.245]]) profile.push(new THREE.Vector2(radius, n * 0.25 + height));
  profile.push(new THREE.Vector2(0.24, tyres * 0.25 - 0.03), new THREE.Vector2(0.22, tyres * 0.25 - 0.3));
  return new THREE.LatheGeometry(profile, sides);
}

/** Radan reunat: betoniporsaat, rengaspinot teippeineen ja mellakka-aidat. */
function createEdges(edges, concrete) {
  const parts = { hall: [], deck: [] };
  const rubber = new THREE.MeshLambertMaterial({ color: 0x2b2c2e });
  const steel = new THREE.MeshLambertMaterial({ color: 0x8b9196, vertexColors: true });
  const [bare, painted] = [jerseyGeometry(MARK.none), jerseyGeometry(MARK.painted)];
  const barrier = barrierGeometry();
  const [stack, simple] = [tyreGeometry(14), new THREE.CylinderGeometry(0.42, 0.42, 1, 7, 1).translate(0, 0.5, 0)];
  const tape = new Builder();
  tape.pillar(0.447, 0.17, [0, 0.4, 0], 0xffffff, { mark: MARK.hazard, sides: 14 });
  const band = tape.build();
  const zones = (items) => ['hall', 'deck'].map((zone) => [zone, items.filter((item) => item.zone === zone)]);
  for (const [zone, items] of zones(edges.jersey)) {
    for (const area of byArea(items, 60)) parts[zone].push(repeatModel(zone === 'deck' ? painted : bare, concrete, area.map((item) => ({ ...item, y: item.y + FLOOR }))));
  }
  for (const [zone, items] of zones(edges.tyres)) {
    for (const area of byArea(items, 50)) {
      const places = area.map((item) => ({ x: item.x, y: item.y + FLOOR, z: item.z, turn: item.seed * 6.28, scale: 0.97 + item.seed * 0.08, color: 0xffffff }));
      parts[zone].push(
        onlyNear([repeatModel(stack, rubber, places)], 55, repeatModel(simple, rubber, places)),
        repeatModel(band, concrete, places.filter((_, i) => i % 5 !== 3)),
      );
    }
  }
  for (const [zone, items] of zones(edges.fence)) {
    for (const area of byArea(items, 60)) parts[zone].push(repeatModel(barrier, steel, area.map((item) => ({ ...item, y: item.y + FLOOR, color: 0xffffff }))));
  }
  return parts;
}

/** Läpinäkyvät tummat jäljet: { points: [{ x, y, z, nx, nz, alpha }], width }. */
function createStrips(strips, order) {
  const [positions, colors, index] = [[], [], []];
  for (const { points, width } of strips) {
    points.forEach(({ x, y, z, nx, nz, alpha }, i) => {
      const at = positions.length / 3;
      for (const side of [-0.5, 0.5]) {
        positions.push(x + nx * width * side, y + FLOOR + 0.012, z + nz * width * side);
        colors.push(1, 1, 1, alpha);
      }
      if (i) index.push(at - 2, at - 1, at, at - 1, at + 1, at);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ color: 0x050505, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  return mesh(geometry, material, order);
}

/** Lattian maalaukset yhtenä kappaleena. */
function createPaint(rects, material) {
  const [positions, normals, colors, worn, index] = [[], [], [], [], []];
  const [yellow, white, color] = [new THREE.Color(0xb98a22), new THREE.Color(0xb9b8b0), new THREE.Color()];
  for (const { x, y, z, turn, width, length, yellow: isYellow, worn: used } of rects) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = positions.length / 3;
    color.copy(isYellow ? yellow : white);
    for (const [i, k] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const [u, v] = [(i * width) / 2, (k * length) / 2];
      positions.push(x + u * cos + v * sin, y + FLOOR + 0.008, z - u * sin + v * cos);
      normals.push(0, 1, 0);
      colors.push(color.r, color.g, color.b);
      worn.push(used);
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('worn', new THREE.Float32BufferAttribute(worn, 1));
  geometry.setIndex(index);
  const part = mesh(geometry, material, 0.35);
  part.receiveShadow = true;
  return part;
}

/** Pehmeä varjo auton alla. */
function createContact(cars) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [64, 128];
  const context = canvas.getContext('2d');
  context.filter = 'blur(7px)';
  context.fillStyle = '#fff';
  context.fillRect(13, 14, 38, 100);
  const material = new THREE.MeshBasicMaterial({ color: 0x030303, alphaMap: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const part = repeatModel(new THREE.PlaneGeometry(2.75, 5.4).rotateX(-Math.PI / 2), material, cars.map((car) => ({ ...car, y: car.y + FLOOR + 0.02, color: 0xffffff })));
  part.renderOrder = 0.4;
  return part;
}

/** Katon kaksihaaraiset lamput ja hallin loisteputket. */
function createLights(plan, lit, doorLamps) {
  const [hall, roof] = [[], []];
  const pole = new Builder();
  pole.box([0.5, 0.35, 0.5], [0, 0, 0], 0x8a8a86);
  pole.pillar(0.085, POST.height + 0.12, [0, 0.3, 0], METAL, { sides: 9 });
  pole.box([POST.arm * 2, 0.07, 0.07], [0, POST.height + 0.22, 0], METAL);
  for (const side of [-1, 1]) pole.box([0.86, 0.13, 0.34], [side * POST.arm, POST.height + 0.08, 0], 0x3a3e42);
  const poles = repeatModel(pole.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), plan.posts.map((post) => ({ ...post, y: post.y + FLOOR })));
  roof.push(poles);
  const heads = postHeads(plan.posts);
  const lens = new THREE.MeshBasicMaterial({ color: lit ? new THREE.Color(WARM).multiplyScalar(2.6) : 0x9ba1a3 });
  const lenses = new THREE.BoxGeometry(0.7, 0.03, 0.26);
  roof.push(repeatModel(lenses, lens, heads.map((head, i) => ({ ...head, y: head.y + 0.1, turn: plan.posts[i >> 1].turn }))));

  const fixture = new Builder();
  fixture.box([2.44, 0.09, 0.24], [0, 0.03, 0], 0x9a9c9c, { skip: 'y-' });
  for (const side of [-0.95, 0.95]) fixture.box([0.02, 0.85, 0.02], [side, 0.1, 0], 0x55585b, { skip: 'y-y+' });
  hall.push(repeatModel(fixture.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), plan.tubes));
  const glowing = (power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(power) });
  const tone = (warm, power) => new THREE.Color(warm ? WARM : COLD).multiplyScalar(0.5 + 0.5 * power).getHex();
  hall.push(repeatModel(new THREE.BoxGeometry(2.3, 0.06, 0.15), glowing(3.4), plan.tubes.map((tube) => ({ ...tube, color: tone(tube.warm, tube.power) }))));

  const glow = createGlowTexture();
  const halo = (places, size, colors, strength) => {
    const part = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), createHaloMaterial(glow, 0xffffff), places.length);
    part.material.opacity = strength;
    places.forEach(({ x, y, z }, i) => {
      part.setMatrixAt(i, new THREE.Matrix4().setPosition(x, y, z));
      part.setColorAt(i, new THREE.Color(colors[i]));
    });
    part.frustumCulled = false;
    part.renderOrder = 1;
    return part;
  };
  hall.push(halo(plan.tubes.map((tube) => ({ ...tube, y: tube.y - 0.05 })), 2.6, plan.tubes.map(({ warm, power }) => tone(warm, power)), 0.55));
  if (lit) {
    roof.push(halo(heads, 6.4, heads.map(() => WARM), 0.8));
    roof.push(repeatModel(new THREE.BoxGeometry(0.34, 0.12, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(WARM).multiplyScalar(2) }), doorLamps));
    roof.push(halo(doorLamps, 2.4, doorLamps.map(() => WARM), 0.8));
  }
  return { hall, roof };
}

const TUBE_LIGHT = 7.4; // hallin valon laskennallinen korkeus autolle (m)

/** Lamput autolle, savulle ja märän lattian heijastuksille. Halli palaa myös päivällä. */
function createLampSet(plan, lit) {
  // Putket nostetaan korkeammalle kuin ne ovat, jotta matalalta tuleva valo ei polta autoa ja savua puhki.
  // Kartan lamput ovat yhtä korkealla, ja korkeus seuraa autoa (heightAt): näin autolle lasketaan kaksi lamppua eikä valoon jää rajaa.
  const tubes = plan.tubes.map(({ x, z, warm, power, y }) => ({ light: new THREE.Vector3(x, TUBE_LIGHT, z), at: new THREE.Vector3(x, y, z), color: new THREE.Color(warm ? WARM : COLD).multiplyScalar(170 * power) }));
  const posts = postHeads(plan.posts).map(({ x, y, z }) => ({ light: new THREE.Vector3(x, TUBE_LIGHT, z), at: new THREE.Vector3(x, y, z), color: new THREE.Color(WARM).multiplyScalar(260) }));
  const all = [...tubes, ...posts];
  return {
    object: new THREE.Group(),
    lit,
    positions: all.map(({ light }) => light),
    heightAt: (y) => TUBE_LIGHT + clamp(y / DECK, 0, 1) * (DECK + POST.height - TUBE_LIGHT),
    burning: (lit ? all : tubes).map(({ light }) => light),
    reflections(vehicle, count) {
      const { x, z, heading } = vehicle;
      const [px, pz] = [x - Math.sin(heading) * 9, z - Math.cos(heading) * 9];
      const near = (inHall(vehicle) ? tubes : lit ? posts : [])
        .map((lamp) => ({ lamp, distance: Math.hypot(lamp.at.x - px, lamp.at.z - pz) }))
        .sort((a, b) => a.distance - b.distance);
      const next = Math.min(near[count]?.distance ?? REFLECTED, REFLECTED);
      return near.slice(0, count).map(({ lamp, distance }) => ({ position: lamp.at, color: lamp.color.clone().multiplyScalar(clamp((next - distance) / 6, 0, 1)) }));
    },
  };
}

/** Radan reunojen alle kertyvä varjo. */
function edgeShadows(track) {
  return [-1, 1].flatMap((side) => {
    const { line } = traceEdge(track, side, 0.12);
    return [{ width: 0.95, points: [...line, line[0]].map((point) => ({ ...point, alpha: 0.42 })) }];
  });
}

/** Parkkitalo: halli, rampit, kattokansi ja kaupunki sen ympärillä. */
export function createParking(track, plan, surfaces, theme) {
  const day = Boolean(theme.sun);
  const object = new THREE.Group();
  const [hall, roof, always] = [new Zone(seesHall), new Zone(seesRoof), new THREE.Group()];
  const concrete = createConcrete(surfaces.noise);
  const metal = new THREE.MeshLambertMaterial({ vertexColors: true });
  const paint = createFloorPaint(surfaces.noise);

  // Oma valokartta hoitaa varjot, joten yhteinen varjokartta on tyhjä.
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  surfaces.setCanopy({ map: blank, area: new THREE.Vector3(0, 0, 1) });

  const floors = createFloors(track, surfaces, day);
  hall.add(...floors.hall);
  roof.add(...floors.roof);
  always.add(...floors.ramps);

  const rooms = buildHall(plan);
  hall.add(mesh(rooms.inside.build(), concrete), mesh(rooms.above.build(), concrete), mesh(rooms.service.build(), metal));
  always.add(mesh(rooms.shell.build(), concrete), mesh(buildRamps(track, floors).build(), concrete));
  const top = buildRoof(plan);
  roof.add(mesh(top.solid.build(), concrete), mesh(top.metal.build(), metal));
  const net = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) net.setAttribute(name, new THREE.Float32BufferAttribute(top.net[name], size));
  net.setIndex(top.net.index);
  roof.add(mesh(net, createChainLink(), 1.5));

  const edges = createEdges(plan.edges, concrete);
  hall.add(...edges.hall);
  roof.add(...edges.deck);
  const count = track.samples.length;
  const isUpstairs = ({ y }) => y > 4.7;
  hall.add(createPaint(plan.paint.filter((line) => !isUpstairs(line)), paint));
  roof.add(createPaint(plan.paint.filter(isUpstairs), paint));
  always.add(createStrips(plan.skids, 0.38), createStrips(edgeShadows(track), 0.36));

  const gloss = createPropMaterial(true, null, day);
  for (const [model, parts] of Object.entries(MODELS)) {
    if (!['sedan', 'hatch', 'van'].includes(model)) continue;
    const geometry = unlit(buildModel(parts()));
    for (const [zone, cars] of [[hall, plan.cars.filter((car) => !isUpstairs(car))], [roof, plan.cars.filter(isUpstairs)]]) {
      for (const area of byArea(cars.filter((car) => car.model === model), 50)) zone.add(repeatModel(geometry, gloss, area.map((car) => ({ ...car, y: car.y + FLOOR }))));
    }
  }
  for (const zone of [hall, roof]) zone.add(createContact(plan.cars.filter((car) => isUpstairs(car) === (zone === roof))));

  const lights = createLights(plan, !day, top.lamps);
  hall.add(...lights.hall);
  roof.add(...lights.roof);

  const boxes = [
    ...top.casters,
    // Talo itse varjostaa ramppeja: länsipää, pohjoispuoli ja aukon eteläpuoli
    ...[[BUILDING.left, BUILDING.top, BUILDING.hall, BUILDING.bottom], [BUILDING.left, BUILDING.top, BUILDING.right, SLOT.top], [BUILDING.left, SLOT.bottom, SLOT.right, BUILDING.bottom]]
      .map(([x0, z0, x1, z1]) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, length: z1 - z0, top: DECK - 0.01, low: true })),
    ...plan.posts.map(({ x, y, z }) => ({ x, z, width: 0.18, length: 0.18, top: y + POST.height })),
    ...plan.edges.jersey.filter(({ zone }) => zone === 'deck').map(({ x, z, turn }) => ({ x, z, turn, width: 0.36, length: 3, top: DECK + 0.95 })),
    ...plan.edges.tyres.filter(({ zone }) => zone === 'deck').map(({ x, z }) => ({ x, z, width: 0.75, length: 0.75, top: DECK + 1 })),
    ...plan.cars.filter(isUpstairs).map(({ x, z, turn }) => ({ x, z, turn, width: 1.7, length: 4.2, top: DECK + 1.3 })),
  ];
  const light = createParkingLight(track, plan, { cold: COLD, warm: WARM, sun: theme.sun?.from ?? null, lit: !day, boxes });
  object.add(hall, roof, always);
  light.apply(object);

  const city = createParkingCity(surfaces.noise, theme);
  object.add(city.object);
  object.userData = {
    sunShade: day ? light : null,
    light,
    lamps: createLampSet(plan, !day),
    update: city.update,
    isRamp: (i) => zoneOf(i / count) !== 'hall',
    dispose() {
      blank.dispose();
      light.dispose();
    },
  };
  return object;
}
