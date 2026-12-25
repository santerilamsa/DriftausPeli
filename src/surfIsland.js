import * as THREE from 'three';
import { wind } from './forest.js';
import { shatter } from './quarry.js';
import { createStoneMaterial } from './quarryMaterials.js';
import { byArea, repeatModel } from './props.js';
import { createRandom } from './random.js';
import { shoreAt } from './surfShape.js';
import { smooth } from './surfWave.js';
import { createCanvas, toTexture } from './textures.js';

/**
 * Surffikentän saari: hiekkaranta, palmut, viidakon peittämä vuori, kallioniemi ja kaukaiset saaret. Paikat annetaan
 * rannan mukaan: along on kohta radalla (m) ja inland matka vesirajasta saaren keskelle päin (m).
 */
const COLUMNS = 200;
const RINGS = [-7, -3, 0, 2, 4.5, 7.5, 11, 15, 19, 24, 30, 37, 45, 54, 64, 75, 87, 100, 114, 128, 142];
const HEADLAND = { at: 612, half: 54 }; // kallioniemi, jonka edustalla ovat isoimmat hyppyreunat
const mix = (a, b, part) => a + (b - a) * part;

const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/** Pehmeä kohina 0…1. */
function noiseAt(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - i, 0, 1), smooth(y - j, 0, 1)];
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const ridges = (x, y) => [1, 2.1, 4.3].reduce((sum, scale, n) => sum + (1 - Math.abs(2 * noiseAt(x * scale + n * 7, y * scale) - 1)) * 0.56 ** (n + 1), 0);

/** Saaren muoto: kohdan paikka ja korkeus. */
export function createShore({ samples, length }) {
  const middle = samples.reduce((sum, { position }) => sum.add(position), new THREE.Vector3()).divideScalar(samples.length);
  const peak = { x: middle.x + 14, z: middle.z - 6 };
  const between = (value) => ((((value + length / 2) % length) + length) % length) - length / 2;
  const headland = (along) => 1 - smooth(Math.abs(between(along - HEADLAND.at)), 14, HEADLAND.half);

  function heightAt(along, inland, x, z) {
    const beach = inland < 0 ? inland * 0.14 : 2.3 * smooth(inland, -9, 22) - 2.3 * smooth(0, -9, 22) + 0.03 * Math.min(inland, 12);
    const rolling = smooth(inland, 14, 40) * (0.6 + 2.4 * noiseAt(x * 0.05, z * 0.05));
    const far = Math.hypot(x - peak.x, z - peak.z);
    const slope = Math.max(1 - far / 92, 0);
    const mountain = 66 * slope ** 1.55 * (0.55 + 0.62 * ridges(x * 0.021 + 3, z * 0.021));
    const rock = headland(along) * smooth(inland, -2.5, 7) * (5 + 9 * noiseAt(x * 0.07, z * 0.07) + 5 * ridges(x * 0.06, z * 0.06)) * (1 - 0.45 * smooth(inland, 12, 60));
    return beach + rolling + mountain + rock;
  }

  /** Paikka rannalla. turn kääntää esineen +x-suunnan merelle. */
  function at(along, inland) {
    const place = ((((along / length) % 1) + 1) % 1) * samples.length;
    const [from, to] = [samples[Math.floor(place) % samples.length], samples[(Math.floor(place) + 1) % samples.length]];
    const part = place % 1;
    const shore = shoreAt(along, length);
    const [wx, wz] = ['x', 'z'].map((axis) => mix(from.position[axis], to.position[axis], part) - mix(from.right[axis], to.right[axis], part) * shore);
    const reach = Math.hypot(middle.x - wx, middle.z - wz);
    const [ix, iz] = [(middle.x - wx) / reach, (middle.z - wz) / reach];
    const [x, z] = [wx + ix * inland, wz + iz * inland];
    return { x, z, y: heightAt(along, inland, x, z), turn: Math.atan2(iz, -ix), along, inland };
  }
  /** Paikka vedessä matkalla u radan keskilinjasta; turn kuten rannalla. */
  function water(along, u) {
    const place = Math.round(((((along / length) % 1) + 1) % 1) * samples.length) % samples.length;
    const { position, right } = samples[place];
    return { x: position.x + right.x * u, y: 0, z: position.z + right.z * u, turn: Math.atan2(-right.z, right.x) };
  }
  // Rannan matka suunnan mukaan, jotta maan korkeus löytyy myös pelkästä paikasta.
  const bins = Array.from({ length: 720 }, () => null);
  const binOf = (x, z) => Math.floor(((Math.atan2(z - middle.z, x - middle.x) / (Math.PI * 2) + 1) % 1) * bins.length);
  for (let along = 0; along < length; along += 0.4) {
    const { x, z } = at(along, 0);
    bins[binOf(x, z)] ??= { along, reach: Math.hypot(x - middle.x, z - middle.z) };
  }
  bins.forEach((bin, i) => { bins[i] ??= bins[(i + 1) % bins.length] ?? bins.at(i - 1); });
  const groundAt = (x, z) => {
    const { along, reach } = bins[binOf(x, z)];
    return heightAt(along, reach - Math.hypot(x - middle.x, z - middle.z), x, z);
  };
  return { at, water, headland, groundAt, middle, peak, length };
}

/** Maan pinta: kuiva ja märkä hiekka, vesirajan ajopuu, aluskasvillisuus ja kallio jyrkissä kohdissa. */
function createLandMaterial(noise, theme, far = false, warm = null) {
  const day = Boolean(theme.sun);
  const material = new THREE.MeshLambertMaterial();
  material.userData.ground = !far;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      landNoise: { value: noise }, drySand: { value: new THREE.Color(theme.sand.dry) }, wetSand: { value: new THREE.Color(theme.sand.wet) }, hazeColor: { value: new THREE.Color(theme.fog) }, warmMap: { value: warm?.map ?? null }, warmPlace: { value: warm?.place ?? new THREE.Vector3() },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 land;\nvarying vec2 vLand;\nvarying vec3 vSpot;\nvarying float vSteep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = land;\nvSpot = position;\nvSteep = normal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D landNoise;\nuniform vec3 drySand;\nuniform vec3 wetSand;\nvarying vec2 vLand;\nvarying vec3 vSpot;\nvarying float vSteep;\nuniform vec3 hazeColor;\nuniform sampler2D warmMap;\nuniform vec3 warmPlace;\nvec3 dents;\nvec3 warmth = vec3(0.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += warmth * diffuseColor.rgb;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 wideGrain = texture2D(landNoise, vSpot.xz * 0.021);
        vec4 grain = texture2D(landNoise, vSpot.xz * 0.17);
        vec4 fine = texture2D(landNoise, vSpot.xz * 1.3);
        float tide = vSpot.y + 0.35 * (wideGrain.g - 0.5) + 0.12 * (grain.g - 0.5);
        vec3 sand = drySand * (0.80 + 0.22 * wideGrain.g + 0.16 * grain.r + 0.12 * fine.r);
        sand = mix(sand, wetSand * (0.86 + 0.2 * wideGrain.g), 1.0 - smoothstep(0.16, 0.42, tide));
        // Vuoroveden jättämä raja: levää ja oksia
        float wrack = smoothstep(0.09, 0.0, abs(tide - 0.62)) * smoothstep(0.50, 0.66, 0.6 * grain.r + 0.5 * fine.g);
        sand = mix(sand, vec3(0.10, 0.075, 0.04), 0.65 * wrack);
        float grown = smoothstep(17.0, 25.0, vLand.x + 22.0 * (wideGrain.g - 0.5) + 9.0 * (grain.g - 0.5));
        vec3 leaf = mix(vec3(0.075, 0.13, 0.03), vec3(0.17, 0.21, 0.055), grain.r) * (0.55 + 0.9 * fine.g);
        vec3 ground = mix(sand, leaf, grown);
        float steep = 1.0 - smoothstep(0.62, 0.84, vSteep + 0.35 * (grain.g - 0.5));
        float layer = texture2D(landNoise, vec2((vSpot.x + vSpot.z) * 0.03, vSpot.y * 0.31)).g;
        vec4 crag = texture2D(landNoise, vec2(vSpot.x - vSpot.z, vSpot.y * 1.6) * 0.11);
        vec3 stone = mix(vec3(0.085, 0.075, 0.068), vec3(0.25, 0.215, 0.18), 0.55 * layer + 0.45 * crag.r) * (0.6 + 0.8 * fine.r);
        stone = mix(stone, vec3(0.05, 0.055, 0.045), 1.0 - smoothstep(0.2, 1.5, vSpot.y)); // aallot kastelevat kallion juuren
        float bare = smoothstep(0.12, 0.45, vLand.y + 0.35 * (grain.g - 0.5)) * mix(1.0 - grown * smoothstep(0.35, 0.6, wideGrain.g + 0.25 * grain.r), 1.0, steep);
        ground = mix(ground, stone, max(bare, steep * smoothstep(12.0, 24.0, vSpot.y) * 0.75));
        ${far ? 'ground = mix(ground, hazeColor, 0.5);' : ''}
        ${warm ? 'warmth = texture2D(warmMap, (vSpot.xz - warmPlace.xy) * warmPlace.z).rgb;' : ''}
        diffuseColor.rgb = ground;
        dents = vec3(grain.b - 0.5, 0.0, grain.a - 0.5) * mix(0.55, 1.3, steep) + vec3(fine.b - 0.5, 0.0, fine.a - 0.5) * 0.5 * smoothstep(0.2, 0.5, tide);
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(dents, 0.0)).xyz);');
  };
  material.customProgramCacheKey = () => `surf-land-${day}-${far}`;
  return material;
}

function createLand(shore) {
  const [position, land, index] = [[], [], []];
  for (let c = 0; c <= COLUMNS; c++) {
    const along = (c / COLUMNS) * shore.length;
    RINGS.forEach((inland, r) => {
      const { x, y, z } = shore.at(along, inland);
      position.push(x, y, z);
      land.push(inland, shore.headland(along) * (1 - smooth(inland, 50, 80)));
      if (c === 0 || r === 0) return;
      const [a, b] = [(c - 1) * RINGS.length + r, c * RINGS.length + r];
      index.push(a - 1, a, b - 1, b - 1, a, b);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('land', new THREE.Float32BufferAttribute(land, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Kolmioiden kiertosuunta riippuu radan suunnasta, joten pinta käännetään ylöspäin.
  const normal = geometry.getAttribute('normal');
  if (normal.getY(RINGS.length * 5 + 4) < 0) {
    geometry.setIndex(index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]]));
    geometry.computeVertexNormals();
  }
  return geometry;
}

/** Kaukaiset saaret taivaanrannassa. */
function createIsles(random) {
  const [position, land, index] = [[], [], []];
  const isles = [[0.35, 1500, 330, 120], [0.62, 1900, 520, 190], [1.9, 1700, 420, 90], [3.35, 1350, 260, 135], [3.62, 2050, 620, 210], [4.9, 1800, 480, 120], [5.75, 2100, 380, 170]];
  for (const [angle, far, wide, high] of isles) {
    const [cx, cz, seed] = [Math.cos(angle) * far, Math.sin(angle) * far, random() * 40];
    const [across, deep] = [26, 12];
    const first = position.length / 3;
    for (let j = 0; j <= deep; j++) for (let i = 0; i <= across; i++) {
      const [u, v] = [(i / across) * 2 - 1, (j / deep) * 2 - 1];
      const slope = Math.max(1 - Math.hypot(u, v), 0);
      const [side, ahead] = [u * wide, v * wide * 0.5];
      const y = high * slope ** 1.15 * (0.35 + 0.85 * ridges(u * 2.3 + seed, v * 1.4 + seed)) - 3;
      position.push(cx - Math.sin(angle) * side + Math.cos(angle) * ahead, y, cz + Math.cos(angle) * side + Math.sin(angle) * ahead);
      land.push(60, 0.4);
      if (!i || !j) continue;
      const b = first + j * (across + 1) + i;
      index.push(b - across - 2, b - across - 1, b - 1, b - 1, b - across - 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('land', new THREE.Float32BufferAttribute(land, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  if (normal.getY(across0(normal)) < 0) {
    geometry.setIndex(index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]]));
    geometry.computeVertexNormals();
  }
  return geometry;
}
const across0 = (normal) => {
  let best = 0;
  for (let i = 0; i < normal.count; i++) if (Math.abs(normal.getY(i)) > Math.abs(normal.getY(best))) best = i;
  return best;
};

// ---- Kasvit ----

/** Palmun lehti ylhäältä: ruoto ja siitä viistoon lähtevät kapeat lehdykät. */
function createFrondTexture(random) {
  const [width, height] = [128, 512];
  const { canvas, context } = createCanvas(width, height);
  for (let i = 0; i < 74; i++) {
    const t = i / 74;
    const y = height * (0.985 - t * 0.95);
    const reach = 60 * Math.sin(Math.PI * Math.min(0.16 + t * 0.86, 1)) ** 0.7;
    for (const side of [-1, 1]) {
      if (random() < 0.05) continue;
      const long = reach * (0.86 + 0.2 * random());
      const lift = 26 + 34 * t + 8 * random();
      const tone = 34 + random() * 24;
      context.fillStyle = `hsl(${74 + random() * 22}, ${46 + random() * 16}%, ${tone * 0.72}%)`;
      context.beginPath();
      context.moveTo(64, y);
      context.quadraticCurveTo(64 + side * long * 0.55, y - lift * 0.35 - 3.6, 64 + side * long, y - lift);
      context.quadraticCurveTo(64 + side * long * 0.5, y - lift * 0.35 + 3.4, 64, y + 4);
      context.fill();
    }
  }
  context.strokeStyle = '#8d8f4a';
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(64, height);
  context.lineTo(64, height * 0.05);
  context.stroke();
  return toTexture(canvas);
}

/** Viidakon lehvästö: päällekkäisiä lehtiä ja valon aukkoja. */
function createJungleTexture(random) {
  const size = 256;
  const { canvas, context } = createCanvas(size, size);
  for (let i = 0; i < 620; i++) {
    const depth = i / 620;
    const [angle, far] = [random() * 6.283, Math.sqrt(random()) * (108 - 12 * depth)];
    const lump = 0.82 + 0.18 * Math.sin(angle * 5 + 1);
    context.save();
    context.translate(128 + Math.cos(angle) * far * lump, 128 + Math.sin(angle) * far * lump);
    context.rotate(random() * 6.283);
    context.fillStyle = `hsl(${76 + random() * 38}, ${36 + random() * 22}%, ${9 + depth * 20 + random() * 9}%)`;
    context.beginPath();
    context.ellipse(0, 0, 6 + random() * 11, 2.6 + random() * 4, 0, 0, 7);
    context.fill();
    context.restore();
  }
  return toTexture(canvas);
}

function createLeafMaterial(map, sway, warm) {
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, alphaToCoverage: true });
  material.userData.foliage = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wind, warmMap: { value: warm?.map ?? null }, warmPlace: { value: warm?.place ?? null } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float wind;${warm ? '\nuniform sampler2D warmMap;\nuniform vec3 warmPlace;\nvarying vec3 vWarm;' : ''}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        {
          float phase = wind * 1.35 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
          float loose = ${sway} * uv.y;
          transformed.y += loose * 0.32 * sin(phase * 1.7 + position.x * 2.1);
          transformed.xz += loose * 0.22 * vec2(sin(phase + position.z), cos(phase * 0.83 + position.x));
          ${warm ? 'vWarm = 0.55 * texture2D(warmMap, (instanceMatrix[3].xz - warmPlace.xy) * warmPlace.z).rgb;' : ''}
        }`);
    // Lehti saa valon molemmilta puolilta, joten taustapuolen normaalia ei käännetä.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    if (warm) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWarm;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vWarm * diffuseColor.rgb;');
  };
  material.customProgramCacheKey = () => `surf-leaf-${sway}-${Boolean(warm)}`;
  return material;
}

/** Palmun latvus origossa: lehdet kaartuvat ulos ja alas, ja lehden puoliskot ovat taitteella. */
function createCrown(random, count) {
  const [position, normal, uv, index] = [[], [], [], []];
  const steps = 7;
  for (let n = 0; n < count; n++) {
    const turn = n * 2.39996 + random() * 0.3;
    const age = n / count; // vanhat lehdet roikkuvat
    const [long, up, droop] = [2.7 + random() * 0.7, 1.05 - age * 1.25, 1.1 + age * 0.6];
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const first = position.length / 3;
    let [out, y] = [0.08, 0];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const pitch = up - droop * t * t - 0.5 * t;
      if (s) {
        out += Math.cos(pitch) * (long / steps);
        y += Math.sin(pitch) * (long / steps);
      }
      const wide = 0.62 * Math.sin(Math.PI * (0.12 + 0.8 * t)) ** 0.6;
      for (const side of [-1, 0, 1]) {
        position.push(cos * out - sin * side * wide, y - Math.abs(side) * wide * (0.35 + 0.35 * t), sin * out + cos * side * wide);
        normal.push(cos * 0.35 - sin * side * 0.35, 0.85, sin * 0.35 + cos * side * 0.35);
        uv.push(0.5 + side * 0.5, t);
      }
      if (!s) continue;
      for (const i of [0, 1]) {
        const a = first + (s - 1) * 3 + i;
        index.push(a, a + 1, a + 3, a + 3, a + 1, a + 4);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  return geometry.setIndex(index);
}

/** Runko kaartuu merelle (+x); kärki on kohdassa [lean, 1, 0], ja kopio venyttää sen korkeuteensa. */
function createTrunk(lean) {
  const [rings, sides] = [9, 7];
  const geometry = new THREE.CylinderGeometry(1, 1, 1, sides, rings, true);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i) + 0.5;
    const thick = 0.022 * (1 + 0.9 * Math.exp(-t * 14)) * (1 - 0.42 * t) * (1 + 0.06 * Math.cos(t * rings * Math.PI * 2));
    position.setXYZ(i, position.getX(i) * thick + lean * (1.7 * t * t - 0.7 * t ** 3), t * 1.02 - 0.02, position.getZ(i) * thick);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Puun latvus viidakossa: lehväkortteja kuvun pinnalla. Normaali osoittaa ulospäin, joten kumpu näyttää pyöreältä. */
function createCanopy(random, cards) {
  const [position, normal, uv, index] = [[], [], [], []];
  const [out, a, b, corner] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let n = 0; n < cards; n++) {
    const height = 0.12 + 0.86 * ((n + 0.5) / cards);
    const angle = n * 2.39996;
    out.set(Math.cos(angle) * Math.sqrt(1 - height * height), height, Math.sin(angle) * Math.sqrt(1 - height * height));
    a.set(-out.z, 0.25 * (random() - 0.5), out.x).normalize();
    b.crossVectors(a, out).normalize();
    if (b.y < 0) b.negate();
    const size = 0.62 + random() * 0.18;
    const first = position.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.copy(out).multiplyScalar(0.62).addScaledVector(a, u * size).addScaledVector(b, v * size * 0.86).addScaledVector(out, -0.12 * (v + 1));
      position.push(corner.x, corner.y * 0.82, corner.z);
      const lit = corner.clone().normalize();
      normal.push(lit.x, lit.y + 0.25, lit.z);
      uv.push(u * 0.5 + 0.5, v * 0.5 + 0.5);
    }
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  return geometry.setIndex(index);
}

/** Palmujen ja esineiden varjot hiekalla auringosta poispäin: { x, y, z, height, wide, kind }. */
export function createShadows(casters, from, shore) {
  const { canvas, context } = createCanvas(256, 128);
  const random = createRandom(9);
  context.fillStyle = '#000';
  // Vasen puolisko: palmu. Oikea: pyöreä esine.
  context.fillRect(0, 60.5, 88, 7);
  for (let n = 0; n < 15; n++) {
    context.save();
    context.translate(88, 64);
    context.rotate(n * 0.42 + random() * 0.2);
    for (let i = 0; i < 15; i++) {
      context.fillRect(i * 2.6, -(8 - i * 0.42), 1.3, 16 - i * 0.84);
    }
    context.restore();
  }
  context.beginPath();
  context.ellipse(192, 64, 56, 40, 0, 0, 7);
  context.fill();
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({ map, color: 0x0e1a2c, transparent: true, opacity: 0.44, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const [position, uv, index] = [[], [], []];
  const flat = Math.hypot(from[0], from[2]);
  const [dx, dz, longer] = [-from[0] / flat, -from[2] / flat, flat / from[1]];
  for (const { x, y, z, height, wide, kind = 'round', lean = 0 } of casters) {
    const palm = kind === 'palm';
    const long = Math.min(height * longer, 26) + lean;
    const first = position.length / 3;
    const steps = palm ? 8 : 4;
    for (let s = 0; s <= steps; s++) for (const side of [-1, 1]) {
      const [u, reach] = [s / steps, palm ? (s / steps) * long * 1.36 : (s / steps) * (long + wide) - wide * 0.5];
      const [px, pz] = [x + dx * reach - dz * side * wide * 0.5, z + dz * reach + dx * side * wide * 0.5];
      position.push(px, Math.max(shore.groundAt(px, pz), -0.4) + 0.05, pz);
      uv.push((palm ? 0 : 0.5) + u * 0.5, side * 0.5 + 0.5);
      if (s && side === 1) {
        const b = first + s * 2;
        index.push(b - 2, b, b - 1, b - 1, b, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 0.4;
  return mesh;
}

/** Aaltojen syömä kalliopilari: pyöreä laki, kerroksia ja kovertunut juuri. */
function createCrag() {
  const geometry = new THREE.IcosahedronGeometry(1, 9);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    // Kyljet pullistuvat epätasaisesti, kerrokset törröttävät eri verran ja aallot ovat kovertaneet vesirajan.
    const bulge = noiseAt(x * 1.3 + y * 0.9 + 4, z * 1.3 - y * 0.7 + 9);
    const chip = noiseAt(x * 4.1 + y * 2.3 + 11, z * 4.1 + y * 3.1 + 2);
    const layer = noiseAt(y * 7 + 20, x * 0.8 + z * 0.8 + 6);
    const size = 0.66 + 0.52 * bulge + 0.16 * chip + 0.16 * layer - 0.20 * Math.exp(-(((y + 0.02) / 0.10) ** 2));
    const top = 0.62 + 0.5 * noiseAt(x * 1.6 + 3, z * 1.6 + 8) + 0.1 * chip;
    position.setXYZ(i, x * size, Math.sign(y) * Math.abs(y) ** 0.75 * top, z * size);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Nuotioiden, soihtujen ja majojen lämmin valo maassa ylhäältä piirrettynä: [x, z, säde (m), väri, voimakkuus 0…1]. */
export function createWarmth(lights, { x, z }) {
  const [size, wide] = [1024, 330];
  const { canvas, context } = createCanvas(size, size);
  context.fillStyle = '#000';
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = 'lighter';
  const place = new THREE.Vector3(x - wide / 2, z - wide / 2, 1 / wide);
  for (const [lx, lz, reach, color, power] of lights) {
    const [px, py, r] = [((lx - place.x) / wide) * size, ((lz - place.y) / wide) * size, (reach / wide) * size];
    const glow = context.createRadialGradient(px, py, 0, px, py, r);
    for (const t of [0, 0.15, 0.35, 0.6, 0.8, 1]) glow.addColorStop(t, `rgba(${color}, ${(power * (1 - t) ** 2).toFixed(3)})`);
    context.fillStyle = glow;
    context.fillRect(px - r, py - r, r * 2, r * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, place };
}

/** Saari kasveineen. clear(along, inland) kertoo, onko kohta varattu rakennuksille. */
export function createIsland(shore, surfaces, theme, clear, warm) {
  const random = createRandom(74);
  const group = new THREE.Group();
  const day = Boolean(theme.sun);
  const material = createLandMaterial(surfaces.noise, theme, false, warm);
  group.add(new THREE.Mesh(createLand(shore), material), new THREE.Mesh(createIsles(random), createLandMaterial(surfaces.noise, theme, true)));

  // Palmut rannan yläreunassa ryhminä, muutama kumartuu vesirajan ylle
  const palms = [];
  for (let along = 0; along < shore.length; along += 3.1) {
    const share = noiseAt(along * 0.05, 4);
    if (shore.headland(along) > 0.35 || random() > 0.35 + 0.75 * share) continue;
    const inland = random() < 0.12 ? 7 + random() * 4 : 13 + random() ** 1.4 * 26;
    if (!clear(along, inland)) continue;
    const spot = shore.at(along + random() * 2, inland);
    const height = 6.5 + random() * 5.5;
    palms.push({ ...spot, y: spot.y - 0.1, turn: spot.turn + (random() - 0.5) * (inland < 12 ? 0.8 : 2.6), height, sort: Math.floor(random() * 3) });
  }
  const leans = [0.10, 0.24, 0.42];
  const bark = createStoneMaterial(surfaces.noise, day ? 0x8f7c62 : 0x75675a);
  const fronds = createLeafMaterial(createFrondTexture(random), '1.0', warm);
  const crown = createCrown(random, 17);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  leans.forEach((lean, sort) => {
    const trunk = createTrunk(lean);
    for (const area of byArea(palms.filter((palm) => palm.sort === sort), 170)) {
      const trunks = new THREE.InstancedMesh(trunk, bark, area.length);
      const crowns = new THREE.InstancedMesh(crown, fronds, area.length);
      area.forEach(({ x, y, z, turn, height }, i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, turn, 0);
        dummy.scale.set(height, height, height);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(lean * height, height, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn).add({ x, y, z });
        dummy.rotation.set(0, turn + i * 1.7, 0);
        dummy.scale.setScalar(0.98 + 0.05 * (height - 6.5));
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
        crowns.setColorAt(i, tint.setHSL(0.2 + random() * 0.05, 0.25, 0.78 + random() * 0.2));
      });
      group.add(trunks, crowns);
    }
  });

  // Viidakko: tiheä lehvästö vuoren rinteillä ja pensaita palmujen juurella
  const trees = [];
  for (let n = 0; n < 2700; n++) {
    const [along, inland] = [random() * shore.length, 21 + 118 * random() ** 0.62];
    const spot = shore.at(along, inland);
    if (!clear(along, inland)) continue;
    if (shore.headland(along) > 0.3 && inland < 26 + 20 * random()) continue;
    const inner = smooth(inland, 24, 50);
    if (random() > (0.55 + 0.45 * inner) * Math.min((shore.length / 6.283 - inland * 0.7) / 130, 1)) continue;
    trees.push({ ...spot, y: spot.y - 0.5, size: mix(1.4, 4.9, inner) * (0.75 + 0.6 * random()) });
  }
  const leaves = createLeafMaterial(createJungleTexture(random), '0.25', warm);
  const canopy = createCanopy(random, 9);
  for (const area of byArea(trees, 120)) {
    const mesh = new THREE.InstancedMesh(canopy, leaves, area.length);
    area.forEach(({ x, y, z, size }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, random() * 6.283, 0);
      dummy.scale.set(size * (0.9 + 0.3 * random()), size * (0.8 + 0.5 * random()), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.setHSL(0.19 + random() * 0.09, 0.30, 0.72 + random() * 0.28));
    });
    group.add(mesh);
  }

  // Kallioniemi: lohkareita juurella ja kaksi kalliopilaria matalassa vedessä
  const rocks = [];
  for (let n = 0; n < 90; n++) {
    const along = HEADLAND.at + (random() + random() - 1) * HEADLAND.half * 1.15;
    const inland = -7 + 11 * random();
    const spot = shore.at(along, inland);
    rocks.push({ ...spot, y: Math.min(spot.y, 1.5) - 0.2, turn: random() * 6.283, scale: 0.6 + 2.3 * random() ** 2.2 });
  }
  for (let n = 0; n < 60; n++) {
    const along = random() * shore.length;
    const spot = shore.at(along, -4 + 24 * random());
    if (clear(along, spot.inland)) rocks.push({ ...spot, y: spot.y - 0.1, turn: random() * 6.283, scale: 0.25 + 0.7 * random() ** 3 });
  }
  const stone = createStoneMaterial(surfaces.noise, day ? 0x776a5d : 0x5c564f);
  group.add(repeatModel(shatter(new THREE.IcosahedronGeometry(1, 1), 5), stone, rocks));
  const pillar = createCrag();
  const stacks = [[HEADLAND.at - 38, -11, 6.2, 8.5], [HEADLAND.at - 22, -9, 3.9, 4.8], [HEADLAND.at + 40, -9, 5, 6.5]].map(([along, inland, wide, high]) => ({ ...shore.at(along, inland), wide, high }));
  const towers = new THREE.InstancedMesh(pillar, stone, stacks.length);
  stacks.forEach(({ x, z, wide, high, turn }, i) => {
    dummy.position.set(x, high * 0.12, z);
    dummy.rotation.set(0.05, turn + i * 2, 0.06);
    dummy.scale.set(wide, high, wide * 0.8);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  });
  group.add(towers);
  return { group, palms: palms.map((palm) => ({ ...palm, wide: 6.2, kind: 'palm', lean: 0 })) };
}
