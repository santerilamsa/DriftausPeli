import * as THREE from 'three';
import { BUILDING, DECK, GATES, SLOT, clamp } from './parkingPlan.js';
import { RAMPS } from './parkingRoom.js';

/** Hallin ja kannen valokartat: alue (m) ja ruudun leveys. Rampit kuuluvat kannen karttaan. */
export const LAYERS = {
  hall: { left: BUILDING.left - 2, top: BUILDING.top - 2, right: BUILDING.hall + 2, bottom: BUILDING.bottom + 2, texel: 0.36 },
  deck: { left: BUILDING.left - 4, top: -134, right: BUILDING.right + 4, bottom: BUILDING.bottom + 4, texel: 0.5 },
};
/** Alempana kuin tässä (m) ollaan hallissa, jos ollaan sen seinien sisällä. */
const LAYER_SPLIT = 4.75;
/** Julkisivun aukot: jako, pilarin leveys ja aukon ala- ja yläreuna (m). */
export const FACADE = { pitch: 5.2, pier: 0.8, sill: 1.05, lintel: 3.55 };
/** Katon lampun valopiste tolpan juuresta: korkeus ja etäisyys tolpasta kummallekin puolelle (m). */
export const POST = { height: 7.6, arm: 1.5 };

const TUBE = { power: 150, reach: 26, half: 1.1 };
const POLE = { power: 860, reach: 46 };
const BOUNCE = 0.5; // lattiasta ja seinistä takaisin heijastuva valo
const BLUR = 5; // heijastuneen valon tasoitus (m)

const smooth = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Ovatko x, z ja y hallin sisällä. */
export const inHall = ({ x, y, z }) => y < LAYER_SPLIT && x < BUILDING.hall && x > BUILDING.left && z > BUILDING.top && z < BUILDING.bottom;

/** Katon lamppujen valopisteet: kaksi varren päissä jokaista tolppaa kohti. */
export const postHeads = (posts) => posts.flatMap(({ x, y, z, turn }) => [-1, 1].map((side) => ({
  x: x + Math.cos(turn) * side * POST.arm, y: y + POST.height, z: z - Math.sin(turn) * side * POST.arm,
})));

function createLayer({ left, top, right, bottom, texel }) {
  const width = Math.ceil((right - left) / texel);
  const height = Math.ceil((bottom - top) / texel);
  // Kylmä valo, lämmin valo, aurinko ja taivaan osuus
  const parts = Array.from({ length: 4 }, () => new Float32Array(width * height));
  return {
    left, top, texel, width, height, parts,
    /** Käy läpi ruudut, jotka ovat enintään reach metrin päässä pisteestä. */
    around(x, z, reach, visit) {
      const [i0, i1] = [Math.max(Math.floor((x - reach - left) / texel), 0), Math.min(Math.ceil((x + reach - left) / texel), width - 1)];
      const [j0, j1] = [Math.max(Math.floor((z - reach - top) / texel), 0), Math.min(Math.ceil((z + reach - top) / texel), height - 1)];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * width + i, left + (i + 0.5) * texel, top + (j + 0.5) * texel);
    },
    each(visit) {
      for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) visit(j * width + i, left + (i + 0.5) * texel, top + (j + 0.5) * texel);
    },
  };
}

/** Kuinka paljon pylväät päästävät valoa pisteestä a pisteeseen b (0…1). */
function throughColumns(columns, ax, az, bx, bz) {
  const [dx, dz] = [bx - ax, bz - az];
  const length = dx * dx + dz * dz;
  let open = 1;
  for (const { x, z, size } of columns) {
    const t = clamp(((x - ax) * dx + (z - az) * dz) / length, 0, 1);
    if (t <= 0 || t >= 1) continue;
    const distance = Math.hypot(ax + dx * t - x, az + dz * t - z);
    open = Math.min(open, smooth(distance, size * 0.42, size * 0.42 + 0.3 + 0.35 * t));
  }
  return open;
}

const RAYS = 2048;
/** Pylväiden varjot yhdestä valopisteestä: jokaisessa suunnassa on sen peittävien pylväiden etäisyys ja aukko. Nopeampi kuin throughColumns. */
function columnShadows(columns, ax, az) {
  const rays = Array.from({ length: RAYS }, () => []);
  for (const { x, z, size } of columns) {
    const distance = Math.hypot(x - ax, z - az);
    const [angle, wide] = [Math.atan2(z - az, x - ax), Math.min((size * 0.42 + 0.5) / distance, 1.5)];
    const middle = Math.round((angle / (Math.PI * 2)) * RAYS);
    const reach = Math.ceil((wide / (Math.PI * 2)) * RAYS);
    for (let n = -reach; n <= reach; n++) {
      const open = smooth(Math.abs(Math.sin((n / RAYS) * Math.PI * 2)) * distance, size * 0.42, size * 0.42 + 0.46);
      if (open < 1) rays[(middle + n + RAYS * 2) % RAYS].push(distance, open);
    }
  }
  return (px, pz, away) => {
    const ray = rays[(Math.round((Math.atan2(pz - az, px - ax) / (Math.PI * 2)) * RAYS) + RAYS * 2) % RAYS];
    let open = 1;
    for (let n = 0; n < ray.length; n += 2) if (ray[n] < away && ray[n + 1] < open) open = ray[n + 1];
    return open;
  };
}

/** Saumaton tasoitus liukuvalla keskiarvolla, ensin riveittäin ja sitten sarakkeittain. */
function blur(source, width, height, radius) {
  const pass = (from, count, lines, step, jump) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      let sum = 0;
      const at = (n) => from[line * jump + clamp(n, 0, count - 1) * step];
      for (let n = -radius; n <= radius; n++) sum += at(n);
      for (let n = 0; n < count; n++) {
        to[line * jump + n * step] = sum / (radius * 2 + 1);
        sum += at(n + radius + 1) - at(n - radius);
      }
    }
    return to;
  };
  let result = source;
  for (let i = 0; i < 2; i++) result = pass(pass(result, width, height, 1, width), height, width, width, 1);
  return result;
}

/** Ajopinnan korkeus kannen kartassa: kansi, laskeva ramppi ja kaartuva ramppi. */
export function createFloor({ samples }) {
  const [first, last] = RAMPS.up.map((share) => Math.round(share * samples.length));
  const curve = samples.slice(first, last + 1).map(({ position }) => position);
  const down = samples.slice(Math.round(RAMPS.down[0] * samples.length), Math.round(RAMPS.down[1] * samples.length) + 1).map(({ position }) => position);
  const nearest = (line, x, z) => {
    let [best, height] = [Infinity, DECK];
    for (const point of line) {
      const distance = (point.x - x) ** 2 + (point.z - z) ** 2;
      if (distance < best) [best, height] = [distance, point.y];
    }
    return height;
  };
  const slope = Array.from({ length: Math.ceil(SLOT.right - SLOT.left) + 2 }, (_, i) => nearest(down, SLOT.left + i, 50));
  // Kaartuvan rampin korkeus metrin välein: ruudut luetaan monta kertaa.
  const field = { left: -52, top: -134, wide: 104, tall: 62 };
  const heights = Float32Array.from({ length: field.wide * field.tall }, (_, i) => nearest(curve, field.left + (i % field.wide) + 0.5, field.top + Math.floor(i / field.wide) + 0.5));
  return (x, z) => {
    if (z < BUILDING.top) {
      const [i, j] = [clamp(Math.floor(x - field.left), 0, field.wide - 1), clamp(Math.floor(z - field.top), 0, field.tall - 1)];
      return heights[j * field.wide + i];
    }
    if (x < SLOT.left || x >= SLOT.right || z < SLOT.top || z > SLOT.bottom) return DECK;
    const [i, t] = [Math.floor(x - SLOT.left), (x - SLOT.left) % 1];
    return slope[i] * (1 - t) + slope[i + 1] * t;
  };
}

/** Hallin seinän aukosta sisään paistava aurinko: osuuko säde julkisivun aukkoon. */
function throughFacade(x, z, ux, uz, fall) {
  const toWall = (at, way, low, high) => (way < 0 ? (low - at) / way : way > 0 ? (high - at) / way : Infinity);
  const [across, along] = [toWall(x, ux, BUILDING.left, Infinity), toWall(z, uz, -Infinity, BUILDING.bottom)];
  const distance = Math.min(across, along);
  if (!(distance > 0) || distance > 12) return 0;
  const height = distance * fall;
  const place = across < along ? z + uz * distance : x + ux * distance;
  const part = Math.abs(((((place / FACADE.pitch) % 1) + 1) % 1) - 0.5) * FACADE.pitch; // etäisyys aukon keskeltä
  const soft = 0.05 + distance * 0.02;
  return smooth(height, FACADE.sill - soft, FACADE.sill + soft) * smooth(height, FACADE.lintel + soft, FACADE.lintel - soft)
    * smooth(part, (FACADE.pitch - FACADE.pier) / 2 + soft, (FACADE.pitch - FACADE.pier) / 2 - soft);
}

/** Rakenteiden varjot kannelle. boxes: { x, z, turn, width, length, top }, top on yläreunan korkeus ja low rampeille ulottuva varjo. */
function shadeDeck(layer, boxes, floorAt, ux, uz, fall) {
  const sun = layer.parts[2];
  const ground = new Float32Array(sun.length);
  layer.each((at, x, z) => {
    ground[at] = floorAt(x, z);
    sun[at] = 1;
  });
  for (const { x, z, turn = 0, width, length, top, low = false } of boxes) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const [du, dv] = [ux * cos - uz * sin, ux * sin + uz * cos];
    const deepest = (low ? top : top - DECK) / fall; // pisin varjo
    const size = Math.hypot(width, length) / 2 + 1;
    const [mx, mz] = [x - (ux * deepest) / 2, z - (uz * deepest) / 2];
    layer.around(mx, mz, size + deepest / 2, (at, px, pz) => {
      const qx = px - x;
      const qz = pz - z;
      const rise = top - ground[at];
      if (rise <= 0) return;
      const far = rise / fall;
      let enter = -Infinity;
      let leave = Infinity;
      for (let axis = 0; axis < 2; axis++) {
        const place = axis ? qx * sin + qz * cos : qx * cos - qz * sin;
        const way = axis ? dv : du;
        const half = (axis ? length : width) / 2 + 0.1;
        if (Math.abs(way) < 1e-5) {
          if (Math.abs(place) > half) return;
          continue;
        }
        const a = (-half - place) / way;
        const b = (half - place) / way;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
      if (leave <= 0 || enter > leave || enter > far) return;
      const soft = 0.25 + Math.max(enter, 0) * 0.03;
      const amount = smooth(Math.min(leave, far) - Math.max(enter, 0), 0, soft * 1.6);
      sun[at] = Math.min(sun[at], 1 - amount);
    });
  }
}

/**
 * Laskee parkkitalon valon kahteen karttaan ylhäältä katsottuna. Jokaisessa ruudussa on kylmien ja lämpimien lamppujen
 * valo, auringon osuus (0…1) ja taivaan osuus (0…1). lit = false jättää katon lamput pois, mutta hallin putket palavat aina.
 */
export function bakeParking(track, plan, { sun = null, lit = true, boxes = [] } = {}) {
  const hall = createLayer(LAYERS.hall);
  const deck = createLayer(LAYERS.deck);
  const floorAt = createFloor(track);

  for (const { x, y, z, turn, warm, power } of plan.tubes) {
    const near = plan.columns.filter((column) => Math.hypot(column.x - x, column.z - z) < TUBE.reach + 2);
    const ends = [-1, 0, 1].map((side) => [x + Math.cos(turn) * side * TUBE.half, z - Math.sin(turn) * side * TUBE.half])
      .map(([ax, az]) => ({ ax, az, open: columnShadows(near, ax, az) }));
    for (const layer of [hall, deck]) {
      if (layer === deck && x < BUILDING.hall - 12) continue; // vain oviaukon putki näkyy rampille
      const target = layer.parts[warm ? 1 : 0];
      layer.around(x, z, TUBE.reach, (at, px, pz) => {
        if (layer === deck && (pz < SLOT.top || pz > SLOT.bottom || px > SLOT.right || px < SLOT.left - 1)) return;
        const rise = y - (layer === deck ? floorAt(px, pz) : 0);
        if (rise < 0.3) return;
        let light = 0;
        for (let n = 0; n < ends.length; n++) {
          const { ax, az, open } = ends[n];
          const d2 = (px - ax) ** 2 + (pz - az) ** 2 + rise * rise;
          const fade = 1 - (d2 / TUBE.reach ** 2) ** 2;
          if (fade <= 0) continue;
          const strength = (rise * rise) / (d2 * d2) + 0.06 / (d2 + 7);
          light += strength * fade * (strength > 0.0002 ? open(px, pz, Math.sqrt(d2 - rise * rise)) : 1);
        }
        target[at] += (light * TUBE.power * power) / 3;
      });
    }
  }
  if (lit) {
    for (const { x, y, z } of postHeads(plan.posts)) {
      deck.around(x, z, POLE.reach, (at, px, pz) => {
        const rise = y - floorAt(px, pz);
        const d2 = (px - x) ** 2 + (pz - z) ** 2 + rise * rise;
        const fade = Math.max(1 - (d2 / POLE.reach ** 2) ** 2, 0);
        const slope = rise / Math.sqrt(d2);
        deck.parts[1][at] += POLE.power * fade * fade * (slope * smooth(slope, 0.3, 0.92) + 0.1) / d2;
      });
    }
  }

  // Heijastunut valo täyttää hallin varjot.
  for (const part of [0, 1]) {
    const around = blur(hall.parts[part], hall.width, hall.height, Math.round(BLUR / hall.texel));
    hall.parts[part].forEach((value, i) => { hall.parts[part][i] = value * 0.9 + around[i] * BOUNCE; });
  }

  // Taivas näkyy halliin vain seinien aukoista ja ramppien suulta.
  hall.each((at, x, z) => {
    const edge = Math.max(Math.min(x - BUILDING.left, z - BUILDING.top, BUILDING.bottom - z), 0);
    const gates = Math.min(Math.hypot(Math.max(Math.abs(x - GATES.up.x) - GATES.up.half + 2, 0), Math.max(z - BUILDING.top, 0)), Math.hypot(Math.max(BUILDING.hall - x, 0), Math.max(Math.abs(z - 50) - 6, 0)));
    hall.parts[3][at] = clamp(0.62 * Math.exp(-edge / 5.5) + 0.95 * Math.exp(-gates / 7), 0, 1);
  });
  for (const { x, z, size } of plan.columns) {
    hall.around(x, z, size + 1.2, (at, px, pz) => {
      const close = smooth(Math.hypot(px - x, pz - z), size * 0.4, size * 0.5 + 0.8);
      for (const part of [0, 1, 3]) hall.parts[part][at] *= 0.55 + 0.45 * close;
    });
  }
  deck.each((at, x, z) => {
    const depth = DECK - floorAt(x, z);
    deck.parts[3][at] = 1 - (z < BUILDING.top ? 0.05 : 0.11) * depth;
  });
  for (const { x, z, width, length } of plan.houses) {
    deck.around(x, z, Math.hypot(width, length), (at, px, pz) => {
      const gap = Math.hypot(Math.max(Math.abs(px - x) - width / 2, 0), Math.max(Math.abs(pz - z) - length / 2, 0));
      deck.parts[3][at] = Math.min(deck.parts[3][at], 0.62 + 0.38 * smooth(gap, 0, 1.8));
    });
  }

  if (sun) {
    const flat = Math.hypot(sun[0], sun[2]);
    const [ux, uz, fall] = [sun[0] / flat, sun[2] / flat, sun[1] / flat];
    hall.each((at, x, z) => {
      const amount = throughFacade(x, z, ux, uz, fall);
      hall.parts[2][at] = amount > 0.01 ? amount * throughColumns(plan.columns, x + ux * 6, z + uz * 6, x, z) : 0;
    });
    // Aurinkoiset laikut valaisevat ympäristöään.
    const glow = blur(hall.parts[2], hall.width, hall.height, Math.round(3 / hall.texel));
    glow.forEach((value, i) => { hall.parts[3][i] = Math.min(hall.parts[3][i] + value * 0.5, 1); });
    // Ramppi laskee ovelle auringosta, joten oven kohdalla kartat jatkavat toisiaan.
    shadeDeck(deck, boxes, floorAt, ux, uz, fall);
  } else {
    deck.parts[2].fill(1);
  }
  return { hall, deck, floorAt };
}

function toTexture({ parts, width, height }) {
  const data = new Uint16Array(width * height * 4);
  parts.forEach((part, channel) => part.forEach((value, i) => { data[i * 4 + channel] = THREE.DataUtils.toHalfFloat(value); }));
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * Parkkitalon valaistus kaikille sen pinnoille yhdellä tekstuurihaulla. cold ja warm ovat valojen värit. Karttoja on
 * kaksi päällekkäin, joten hallin lamput eivät valaise kattoa eikä aurinko paista halliin betonin läpi.
 */
export function createParkingLight(track, plan, { cold, warm, ...options }) {
  const baked = bakeParking(track, plan, options);
  const maps = { hall: toTexture(baked.hall), deck: toTexture(baked.deck) };
  const area = ({ left, top, texel, width, height }) => new THREE.Vector4(left, top, 1 / (width * texel), 1 / (height * texel));
  const uniforms = {
    hallLight: { value: maps.hall },
    deckLight: { value: maps.deck },
    hallArea: { value: area(baked.hall) },
    deckArea: { value: area(baked.deck) },
    coldLight: { value: new THREE.Color(cold) },
    warmLight: { value: new THREE.Color(warm) },
  };

  /** Ohjelmaan lisättävä koodi: parkingLight palauttaa lamppujen valon, auringon ja taivaan osuuden. */
  const LOOKUP = /* glsl */ `
    uniform sampler2D hallLight;
    uniform sampler2D deckLight;
    uniform vec4 hallArea;
    uniform vec4 deckArea;
    uniform vec3 coldLight;
    uniform vec3 warmLight;
    vec4 parkingStored(vec3 place, vec3 outward, out bool under) {
      vec2 at = place.xz + outward.xz * 0.6;
      under = place.y < ${LAYER_SPLIT.toFixed(2)} && at.x < ${BUILDING.hall.toFixed(1)} && at.x > ${BUILDING.left.toFixed(1)} && at.y > ${BUILDING.top.toFixed(1)} && at.y < ${BUILDING.bottom.toFixed(1)};
      return under ? texture2D(hallLight, (at - hallArea.xy) * hallArea.zw) : texture2D(deckLight, (at - deckArea.xy) * deckArea.zw);
    }
  `;

  return {
    uniforms,
    /** Lisää valon kaikkiin kappaleen materiaaleihin, jotka reagoivat valoon. */
    apply(object) {
      object.traverse(({ material }) => {
        if (!material?.isMeshLambertMaterial || material.userData.parkingLit) return;
        material.userData.parkingLit = true;
        material.userData.lamps = false; // kentän yhteinen lamppukartta ei tunne kerroksia
        const { onBeforeCompile } = material;
        const key = `${material.customProgramCacheKey()}-parking`;
        material.onBeforeCompile = (shader, renderer) => {
          onBeforeCompile.call(material, shader, renderer);
          Object.assign(shader.uniforms, uniforms);
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${LOOKUP}`)
            .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
              {
                vec3 place = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
                vec3 outward = inverseTransformDirection(normal, viewMatrix);
                bool under;
                vec4 stored = parkingStored(place, outward, under);
                float steep = 1.0 - abs(outward.y);
                float level = place.y - (under ? 0.0 : ${DECK.toFixed(1)});
                // Putkien yläpuolella seinä jää hämärään, ja kattoon yltää vain lattiasta heijastunut valo.
                float shape = mix(1.0, (under ? 0.78 * smoothstep(4.6, 2.2, level) + 0.24 : 0.62 * smoothstep(8.0, 5.0, level)), smoothstep(0.1, 0.8, steep));
                if (outward.y < -0.4) shape = 0.42;
                irradiance *= under ? 0.12 + 0.88 * stored.a : stored.a;
                irradiance += (coldLight * stored.r + warmLight * stored.g) * shape;
                reflectedLight.directDiffuse *= stored.b;
              }
            `);
        };
        material.customProgramCacheKey = () => key;
      });
    },
    /** Varjo ja katto (0…1) auton kohdalla. */
    at(place) {
      const under = inHall(place);
      const { left, top, texel, width, height, parts } = under ? baked.hall : baked.deck;
      const [i, j] = [Math.floor((place.x - left) / texel), Math.floor((place.z - top) / texel)];
      if (i < 0 || j < 0 || i >= width || j >= height) return { shade: 0, roof: 0 };
      const at = j * width + i;
      return { shade: 1 - parts[2][at], roof: under ? clamp(1 - parts[3][at], 0, 1) : 0 };
    },
    dispose() {
      maps.hall.dispose();
      maps.deck.dispose();
    },
  };
}
