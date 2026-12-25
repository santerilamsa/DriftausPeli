import * as THREE from 'three';
import { EDGE_OFFSET } from './road.js';

const TEXEL = 0.5; // kartan ruudun leveys (m)
const CELL = 2; // maaston korkeus luetaan näin harvassa ruudukossa (m)
const MARGIN = 60; // kartan reuna radan ulkopuolella (m)
const LONGEST = 62; // pidempi varjo olisi jo hajonnut taivaan valoon (m)
const STEP = 0.4; // varjo piirretään näin tiheinä pisteinä (m)
const EDGE = 16; // varjot häivytetään näin leveältä kartan reunassa (m), sillä kartan ulkopuoli toistaa reunaa
const TOP = 64; // korkein varjo, joka seinille lasketaan (m)
const INDOORS = 24; // näin syvällä tunnelissa päivänvalo on hiipunut (m)

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Varjon puolikas leveys (m) korkeudella t (0…1) ja kuinka tiheä varjo siinä on. Oksien välistä pääsee valoa. */
const SHAPES = {
  spruce: (t, along) => [t < 0.09 ? 0.16 : (1.75 * (1 - t) ** 0.85 + 0.12) * (0.72 + 0.28 * Math.abs(Math.sin(along * 1.9))), t < 0.09 ? 0.6 : 0.9],
  pine: (t, along) => (t < 0.55 ? [0.14, 0.55] : [1.45 * Math.sin(Math.PI * (0.16 + 0.8 * ((t - 0.55) / 0.45))) * (0.75 + 0.25 * Math.sin(along * 2.3)), 0.85]),
  birch: (t, along) => (t < 0.3 ? [0.13, 0.5] : [1.5 * Math.sin(Math.PI * (0.15 + 0.8 * ((t - 0.3) / 0.7))) * (0.7 + 0.3 * Math.sin(along * 1.7)), 0.42]),
  wall: () => [0.36, 1],
  rail: (t) => [t < 0.55 ? 0.05 : 0.36, t < 0.55 ? 0.35 : 0.95],
  house: (t) => [t < 0.72 ? 4.4 : 4.4 * (1 - (t - 0.72) / 0.34), 1],
};

/**
 * Suoran auringon varjot ylhäältä katsottuna: R = varjo, G = katon alla. Puun varjo venyy auringosta poispäin ja
 * seuraa maaston muotoa, ja rinteet, seinämät ja talot varjostavat takanaan olevaa maata.
 * casters: [{ x, z, height, width, kind }] (SHAPES). roofed on tunnelin väli näytepisteinä.
 *
 * boxes ovat tasaisella maalla seisovia rakenteita: [{ x, z, turn, width, length, height, bottom, thin }], turn kuten
 * esineillä (props.js). bottom on alareunan korkeus, jos rakenteen ali paistaa. Niistä lasketaan myös tops eli korkeus,
 * jonka alapuolella ollaan varjossa: sen avulla varjo nousee oikein seinille. thin varjostaa vain maata.
 */
export function paintSunShade(samples, casters, sun, heightAt, roofed = null, boxes = []) {
  const xs = samples.map(({ position }) => position.x);
  const zs = samples.map(({ position }) => position.z);
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN];
  const [wide, tall] = [Math.max(...xs) + MARGIN - left, Math.max(...zs) + MARGIN - top];
  const cells = Math.ceil(Math.max(wide, tall) / CELL) + 1;
  const width = (cells - 1) * CELL;
  const rows = Math.min(Math.ceil(tall / CELL) + 1, cells); // rata on leveämpi kuin syvä: tyhjää osaa ei lasketa
  const flat = Math.hypot(sun[0], sun[2]);
  const [ux, uz] = [sun[0] / flat, sun[2] / flat]; // suunta aurinkoon
  const fall = sun[1] / flat; // valonsäde laskee näin paljon metriä kohti

  const ground = new Float32Array(cells * cells);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < cells; column++) ground[row * cells + column] = heightAt(left + column * CELL, top + row * CELL);
  }
  const read = (field, x, z) => {
    const u = Math.min(Math.max((x - left) / CELL, 0), cells - 1.001);
    const v = Math.min(Math.max((z - top) / CELL, 0), rows - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fx = u - i;
    const fz = v - j;
    const at = j * cells + i;
    return (field[at] * (1 - fx) + field[at + 1] * fx) * (1 - fz) + (field[at + cells] * (1 - fx) + field[at + cells + 1] * fx) * fz;
  };

  // Maaston oma varjo: ruudut käydään läpi auringon puolelta, ja varjon yläraja laskee ruutu kerrallaan.
  const ceiling = Float32Array.from(ground);
  const across = Math.abs(ux) >= Math.abs(uz);
  const [major, minor, count, lines] = across ? [ux, uz, cells, rows] : [uz, ux, rows, cells];
  const drift = minor / Math.abs(major);
  const drop = CELL * Math.hypot(1, drift) * fall;
  const index = (n, m) => (across ? m * cells + n : n * cells + m);
  for (let k = 1; k < count; k++) {
    const n = major > 0 ? count - 1 - k : k;
    const before = n + Math.sign(major);
    for (let m = 0; m < lines; m++) {
      const from = Math.min(Math.max(m + drift, 0), lines - 1);
      const low = Math.min(Math.floor(from), lines - 2);
      const above = ceiling[index(before, low)] * (1 - from + low) + ceiling[index(before, low + 1)] * (from - low) - drop;
      if (above > ceiling[index(n, m)]) ceiling[index(n, m)] = above;
    }
  }
  const depth = ceiling.map((height, i) => smooth(height - ground[i], 0.25, 1.6));

  const size = Math.round(width / TEXEL);
  const data = new Uint8Array(size * size * 2);
  const filled = Math.min(Math.floor(((rows - 1) * CELL) / TEXEL), size);
  const rolling = depth.some((value) => value > 0); // tasaisella maalla ei ole omia varjoja
  const share = CELL / TEXEL;
  for (let j = 0; rolling && j < filled; j++) {
    const row = Math.min(Math.floor((j + 0.5) / share), rows - 2) * cells;
    for (let i = 0; i < size; i++) {
      const cell = row + Math.min(Math.floor((i + 0.5) / share), cells - 2);
      // Aurinkoisia ruutuja on eniten, ja ne ovat jo valmiiksi nollia.
      if (depth[cell] === 0 && depth[cell + 1] === 0 && depth[cell + cells] === 0 && depth[cell + cells + 1] === 0) continue;
      data[(j * size + i) * 2] = 255 * read(depth, left + (i + 0.5) * TEXEL, top + (j + 0.5) * TEXEL);
    }
  }
  const mark = (x, z, amount, channel) => {
    const i = Math.floor((x - left) / TEXEL);
    const j = Math.floor((z - top) / TEXEL);
    if (i < 0 || j < 0 || i >= size || j >= filled) return;
    const at = (j * size + i) * 2 + channel;
    if (amount * 255 > data[at]) data[at] = amount * 255;
  };

  for (const { x, z, height, width: spread = 1, kind } of casters) {
    const foot = read(ground, x, z);
    const shape = SHAPES[kind];
    for (let along = 0; along < LONGEST; along += STEP) {
      const [px, pz] = [x - ux * along, z - uz * along];
      const t = (read(ground, px, pz) - foot + along * fall) / height;
      if (t >= 1) break;
      if (t < 0) continue;
      const [half, solid] = shape(t, along);
      const blur = 0.3 + along * 0.022; // kauempana varjon reuna pehmenee
      const reach = half * spread + blur;
      const strength = Math.min(solid, (half * spread) / 0.3) * (1 - 0.35 * (along / LONGEST));
      for (let side = -reach; side <= reach; side += STEP) {
        const i = Math.floor((px - uz * side - left) / TEXEL);
        const j = Math.floor((pz + ux * side - top) / TEXEL);
        if (i < 0 || j < 0 || i >= size || j >= filled) continue;
        const at = (j * size + i) * 2;
        if (strength * 255 <= data[at]) continue; // kohta on jo vähintään näin tummassa varjossa
        const amount = strength * smooth(reach - Math.abs(side), 0, 2 * blur) * 255;
        if (amount > data[at]) data[at] = amount;
      }
    }
  }

  const tops = boxes.length ? new Uint8Array(size * size) : null;
  for (const { x, z, turn = 0, width: wide, length, height, bottom = 0, thin = false } of boxes) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    // Suunta aurinkoon ja siihen nähden poikittain rakenteen omissa koordinaateissa
    const [du, dv] = [ux * cos - uz * sin, ux * sin + uz * cos];
    const across = (wide * Math.abs(dv) + length * Math.abs(du)) / 2;
    const deep = (wide * Math.abs(du) + length * Math.abs(dv)) / 2;
    const far = height / fall;
    const ends = [deep + 1, -deep - far - 2].flatMap((along) => [-across - 2, across + 2].map((side) => [x + ux * along - uz * side, z + uz * along + ux * side]));
    const [low, high] = [Math.min, Math.max].map((most) => [0, 1].map((axis) => Math.floor((most(...ends.map((end) => end[axis])) - [left, top][axis]) / TEXEL)));
    // Vino varjo täyttää vain osan suorakulmiostaan, joten joka riviltä lasketaan pelkkä varjon kohta.
    const widest = across + 0.22 + Math.max(far + 4, 0) * 0.018 + TEXEL;
    const [near, last] = [deep + 1 + TEXEL, -deep - far - 4];
    const [halfWide, halfLong] = [wide / 2, length / 2];
    const [slantedU, slantedV] = [Math.abs(du) >= 1e-6, Math.abs(dv) >= 1e-6];
    const solid = !bottom && !thin;
    for (let j = Math.max(low[1], 0); j <= Math.min(high[1], filled - 1); j++) {
      const pz = top + (j + 0.5) * TEXEL - z;
      let [from, to] = [-Infinity, Infinity];
      if (Math.abs(uz) > 1e-6) {
        const [a, b] = [(pz * ux - widest) / uz, (pz * ux + widest) / uz];
        [from, to] = [Math.min(a, b), Math.max(a, b)];
      }
      if (Math.abs(ux) > 1e-6) {
        const [a, b] = [(last - pz * uz) / ux, (near - pz * uz) / ux];
        [from, to] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
      }
      const first = Math.max(low[0], 0, Math.floor((from + x - left) / TEXEL) - 1);
      const end = Math.min(high[0], size - 1, Math.ceil((to + x - left) / TEXEL) + 1);
      for (let i = first; i <= end; i++) {
        const px = left + (i + 0.5) * TEXEL - x;
        const side = pz * ux - px * uz;
        const blur = 0.22 + Math.max(-(px * ux + pz * uz) - deep, 0) * 0.018; // kauempana varjon reuna pehmenee
        const rim = across - Math.abs(side);
        if (rim <= -blur) continue;
        // Säde aurinkoon: matkat, joilla se tulee rakenteen kohdalle ja poistuu siitä. Reunan ohi menevä siirretään reunaan.
        const shift = side - Math.sign(side) * Math.min(Math.abs(side), Math.max(across - 0.02, 0));
        const qx = px + uz * shift;
        const qz = pz - ux * shift;
        let enter = -Infinity;
        let leave = Infinity;
        if (slantedU) {
          const u = qx * cos - qz * sin;
          const a = (-halfWide - u) / du;
          const b = (halfWide - u) / du;
          enter = Math.min(a, b);
          leave = Math.max(a, b);
        }
        if (slantedV) {
          const v = qx * sin + qz * cos;
          const a = (-halfLong - v) / dv;
          const b = (halfLong - v) / dv;
          enter = Math.max(enter, Math.min(a, b));
          leave = Math.min(leave, Math.max(a, b));
        }
        if (leave <= 0) continue;
        const at = j * size + i;
        const blocked = Math.min(leave, far) - Math.max(enter, bottom / fall, 0);
        const amount = 255 * smooth(blocked, -blur, blur) * smooth(rim, -blur, blur);
        if (amount > data[at * 2]) data[at * 2] = amount;
        if (!solid || rim < 0) continue;
        const reach = (255 * (height - Math.max(enter, 0) * fall)) / TOP;
        if (reach > tops[at]) tops[at] = Math.min(reach, 255);
      }
    }
  }

  const border = EDGE / TEXEL;
  for (let j = 0; j < filled; j++) {
    for (let i = 0; i < size; i++) {
      const rim = Math.min(i, size - 1 - i, j, filled - 1 - j);
      if (rim < border) data[(j * size + i) * 2] *= smooth(rim, 2, border);
      else if (j >= border && j < filled - border) i = size - 1 - border; // kartan keskiosa jää ennalleen
    }
  }

  if (roofed) {
    const [first, last] = roofed;
    const spacing = samples[0].position.distanceTo(samples[1].position);
    for (let i = first; i <= last; i++) {
      const { position, right, tangent } = samples[i];
      const inside = smooth(Math.min(i - first, last - i) * spacing, -2, INDOORS);
      for (let step = 0; step < spacing; step += STEP) {
        for (let side = -EDGE_OFFSET - 1; side <= EDGE_OFFSET + 1; side += STEP) {
          mark(position.x + right.x * side + tangent.x * step, position.z + right.z * side + tangent.z * step, inside, 1);
        }
      }
    }
  }
  return { data, tops, size, area: new THREE.Vector3(left, top, 1 / width) };
}

/** Varjokartta näytönohjaimelle. at kertoo varjon (0…1) ja katon (0…1) auton kohdalla. */
export function createSunShade(...plan) {
  const { data, tops, size, area } = paintSunShade(...plan);
  const walls = tops && new THREE.DataTexture(tops, size, size, THREE.RedFormat);
  if (walls) {
    walls.magFilter = walls.minFilter = THREE.LinearFilter;
    walls.unpackAlignment = 1;
    walls.needsUpdate = true;
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter; // loivassa kulmassa varjot eivät saa väristä
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return {
    map,
    area,
    at({ x, z }) {
      const [i, j] = [x - area.x, z - area.y].map((value) => Math.floor(value * area.z * size));
      if (i < 0 || j < 0 || i >= size || j >= size) return { shade: 0, roof: 0 };
      const at = (j * size + i) * 2;
      return { shade: data[at] / 255, roof: data[at + 1] / 255 };
    },
    /** Naapurien varjot kappaleen seinille. Maan pinnat ja lehvästö lukevat varjonsa muualta. */
    applyTo(object) {
      const uniforms = { shadeTops: { value: walls }, shadeArea: { value: area } };
      object.traverse(({ material }) => {
        if (!material?.isMeshLambertMaterial || material.userData.shaded || material.userData.ground || material.userData.foliage) return;
        material.userData.shaded = true;
        const { onBeforeCompile } = material;
        const key = `${material.customProgramCacheKey()}-shaded`;
        material.onBeforeCompile = (shader, renderer) => {
          onBeforeCompile.call(material, shader, renderer);
          Object.assign(shader.uniforms, uniforms);
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform sampler2D shadeTops;\nuniform vec3 shadeArea;')
            .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
              {
                // Varjo luetaan seinän edestä, jottei rakennus varjosta itseään.
                vec3 place = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
                vec3 outward = inverseTransformDirection(normal, viewMatrix);
                float shadow = texture2D(shadeTops, (place.xz + outward.xz * 1.2 - shadeArea.xy) * shadeArea.z).r * ${TOP.toFixed(1)};
                reflectedLight.directDiffuse *= smoothstep(-0.4, 0.4, place.y + 0.9 * max(outward.y, 0.0) - shadow);
              }
            `);
        };
        material.customProgramCacheKey = () => key;
      });
    },
    dispose() {
      map.dispose();
      walls?.dispose();
    },
  };
}
