import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { APRON, PARALLEL, PAVED, RUNWAY } from './airportRoom.js';
import { createRandom } from './random.js';

const AREA = { left: -930, top: -60, width: 1120, depth: 420 }; // maakartan alue (m)
const TEXEL = 0.56; // maakartan ruudun leveys (m)
const LINE = 0.052; // maalausten korkeus
const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Maakartta ylhäältä katsottuna: RGB = kentän pienten valojen valo maassa (yöllä) ja A = kumi, öljy ja koneiden alle jäävä hämärä.
 * Kartan ansiosta satojen valojen valo maksaa vain yhden tekstuurihaun.
 */
export function paintGroundMap({ samples, room }, { lights, planes }, spans, lit) {
  const [wide, tall] = [Math.ceil(AREA.width / TEXEL), Math.ceil(AREA.depth / TEXEL)];
  const glow = new Float32Array(wide * tall * 3);
  const wear = new Float32Array(wide * tall);
  const around = (x, z, radius, each) => {
    const [i0, i1] = [x - radius, x + radius].map((at) => Math.floor((at - AREA.left) / TEXEL));
    const [j0, j1] = [z - radius, z + radius].map((at) => Math.floor((at - AREA.top) / TEXEL));
    for (let j = Math.max(j0, 0); j <= Math.min(j1, tall - 1); j++) {
      for (let i = Math.max(i0, 0); i <= Math.min(i1, wide - 1); i++) each(AREA.left + (i + 0.5) * TEXEL - x, AREA.top + (j + 0.5) * TEXEL - z, j * wide + i);
    }
  };
  if (lit) {
    const tone = new THREE.Color();
    for (const { x, z, pool, color, power, inward } of lights) {
      if (!pool) continue;
      tone.set(color);
      // Esteen päällä oleva valo osuu vain radan puolelle.
      around(x, z, pool, (dx, dz, at) => {
        const near = 1 - Math.hypot(dx, dz) / pool;
        if (near <= 0) return;
        const facing = inward ? smooth(dx * inward[0] + dz * inward[1], -0.2, 1) : 1;
        const light = near * near * power * facing * 0.42 * (tone.b > tone.r * 2 ? 0.18 : 0.7);
        glow[at * 3] += tone.r * light;
        glow[at * 3 + 1] += tone.g * light;
        glow[at * 3 + 2] += tone.b * light;
      });
    }
  }
  // Ajolinja: kumi tummentaa mutkien sisäreunaa kohti oikaisevaa linjaa.
  const count = samples.length;
  const lean = samples.map((_, i) => {
    const [a, b] = [samples[(i + count - 9) % count].tangent, samples[(i + 9) % count].tangent];
    return Math.min(Math.max((a.x * b.z - a.z * b.x) * 9, -4.5), 4.5);
  });
  samples.forEach(({ position, right }, i) => {
    if (i % 2) return;
    let shift = 0;
    for (let j = -16; j <= 16; j++) shift += lean[(i + j + count) % count] / 33;
    const strength = 0.24 + 0.09 * Math.abs(shift);
    around(position.x + right.x * shift, position.z + right.z * shift, 5.4, (dx, dz, at) => {
      wear[at] = Math.max(wear[at], strength * (1 - smooth(Math.hypot(dx, dz), 1.4, 5.4)));
    });
  });
  // Koneiden alla on hämärää ja pysäköintiruudussa öljyä.
  for (const { kind, x, z, turn } of planes) {
    const [length, span] = spans[kind];
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    around(x, z, length * 0.7, (dx, dz, at) => {
      const [u, v] = [Math.abs(dx * c - dz * s), dx * s + dz * c];
      const body = (1 - smooth(u, length * 0.02, length * 0.1)) * (1 - smooth(Math.abs(v), length * 0.34, length * 0.52));
      const wing = (1 - smooth(Math.abs(v), length * 0.04, length * 0.2)) * (1 - smooth(u, span * 0.3, span * 0.52));
      wear[at] = Math.max(wear[at], 0.6 * body, 0.32 * wing);
    });
  }
  const data = new Uint8Array(wide * tall * 4);
  for (let i = 0; i < wide * tall; i++) {
    // Neliöjuuri säästää tarkkuutta himmeille sävyille.
    for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.min(Math.sqrt(glow[i * 3 + k]) * 255, 255);
    data[i * 4 + 3] = Math.min(wear[i] * 255, 255);
  }
  return { data, wide, tall };
}

export function createGroundMap(...plan) {
  const { data, wide, tall } = paintGroundMap(...plan);
  const map = new THREE.DataTexture(data, wide, tall, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

/** Kentän pinnat: funktio saa perusvärin ja kumin määrän ja asettaa värin (color) ja kohoumat (chisel). */
const GROUNDS = {
  /** Kiitorata: vaalea karkea asfaltti, pitkittäiset saumat, juotetut halkeamat ja kosketuskohdan kumijuovat. */
  runway: /* glsl */ `
    float lane = vGround.z / 7.5;
    float seam = 1.0 - smoothstep(0.0, 0.05 + soft, abs(fract(lane) - 0.5) * 7.5);
    seam *= min(0.09 / soft, 1.0) * (0.45 + 0.75 * broad.r);
    float strip = fract(sin(floor(lane + 0.5) * 71.7) * 437.5);
    // Paikkaukset ja saumojen bitumi
    vec4 worn = texture2D(wearMap, vec2(vGround.z / 30.0 + 0.5, vGround.x / 118.0));
    color *= (0.90 + 0.14 * strip) * (0.74 + 0.5 * broad.g) * mix(1.0, worn.r, 0.42) * (0.82 + 0.36 * worn.g);
    color *= 1.0 - 0.5 * seam;
    // Laskeutuvien koneiden renkaat ovat jättäneet pitkiä vetoja kosketuskohtaan.
    float streak = texture2D(wetNoise, vec2(vGround.z * 0.83, vGround.x * 0.0036)).r * 0.65 + texture2D(wetNoise, vec2(vGround.z * 0.29, vGround.x * 0.0083 + 0.4)).r * 0.6;
    float touch = smoothstep(${(RUNWAY.threshold - 60).toFixed(1)}, ${(RUNWAY.threshold - 170).toFixed(1)}, vGround.x) * smoothstep(${(RUNWAY.threshold - 480).toFixed(1)}, ${(RUNWAY.threshold - 260).toFixed(1)}, vGround.x);
    float wheel = exp(-pow(abs(vGround.z) - 4.6, 2.0) * 0.075);
    rubber = max(rubber, 0.75 * touch * wheel * smoothstep(0.42, 0.78, streak));
    rubber *= 0.6 + 0.8 * smoothstep(0.35, 0.65, streak);`,
  /** Rullaustiet: tummempaa ja kuluneempaa asfalttia. */
  taxi: /* glsl */ `
    vec4 worn = texture2D(wearMap, vGround.zx / vec2(23.0, 74.0));
    color *= (0.66 + 0.6 * broad.g) * mix(1.0, worn.r, 0.6) * (0.72 + 0.5 * worn.g);`,
  /** Asemataso: betonilaattoja, tiivistetyt saumat, öljyä ja renkaiden kiillottamia kulku-uria. */
  apron: /* glsl */ `
    vec2 size = vec2(6.2, 6.2);
    vec2 slab = vGround.xz / size;
    vec2 joint = abs(fract(slab) - 0.5) * size;
    vec2 gap = smoothstep(size * 0.5 - 0.03 - soft, size * 0.5 - 0.01, joint) * min(0.05 / soft, 1.0);
    vec2 number = floor(slab);
    float tone = fract(sin(dot(number, vec2(12.99, 78.23))) * 437.5);
    float odd = fract(sin(dot(number, vec2(39.35, 11.13))) * 437.5);
    float stroke = texture2D(wetNoise, (odd > 0.5 ? vGround.xz : vGround.zx) * vec2(1.7, 0.05) + tone).r;
    float blot = texture2D(wetNoise, vGround.xz * 0.087 + 0.2).g;
    color *= (0.84 + 0.22 * tone) * (0.78 + 0.4 * stroke) * (0.66 + 0.64 * broad.g);
    color *= 1.0 - 0.10 * step(0.93, odd);
    color *= 1.0 - 0.2 * smoothstep(0.56, 0.86, blot + 0.16 * (fineLight - 0.5)) * step(0.35, odd);
    vec2 grime = smoothstep(size * 0.5 - 0.42, size * 0.5, joint);
    color *= (1.0 - 0.16 * max(grime.x, grime.y));
    color = mix(color, vec3(0.022), 0.8 * max(gap.x, gap.y));`,
  /** Kuiva kesän polttama nurmi: niittoraitoja, paljaita kohtia ja korsia. */
  grass: /* glsl */ `
    vec3 leaf = texture2D(litterMap, vGround.xz * 0.31).rgb;
    float clumps = texture2D(litterMap, vGround.zx * 0.071 + 0.21).g;
    vec4 vast = texture2D(wetNoise, vGround.xz * 0.0047 + 0.3);
    float mown = smoothstep(-0.3, 0.3, sin(vGround.z * 0.42 + 0.6 * sin(vGround.x * 0.01)));
    vec3 dry = mix(vec3(1.0), vec3(0.74, 0.86, 0.62), smoothstep(0.46, 0.66, 0.5 * vast.g + 0.5 * broad.g));
    color *= dry * mix(1.0, 0.36 + 3.2 * leaf.g, 0.35 + 0.65 * near) * (0.60 + 1.5 * clumps) * (0.92 + 0.15 * mown);
    color = mix(color, vec3(0.20, 0.155, 0.10) * (0.5 + stone), 0.55 * smoothstep(0.62, 0.74, broad.b + 0.25 * (fineLight - 0.5)));
    rubber = 0.0;`,
};

/** Kentän maanpinta: ground on GROUNDS-pinta. paint tekee pinnasta kuluneen maalin, joka paljastaa alla olevan asfaltin. */
export function createFieldMaterial(surfaces, { color, map, kind, day, paint = null }) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: 0.22, open: true, ...(paint !== null && { paintedOn: paint }) });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-field-${kind}-${day}`;
  const under = new THREE.Color(paint ?? 0);
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.fieldMap = { value: map };
    shader.uniforms.under = { value: under };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `
        uniform sampler2D fieldMap;
        uniform vec3 under;
        vec4 field;
        vec3 chisel;
        void main() {
      `)
      .replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
        {
          vec3 color = diffuseColor.rgb;
          float dist = length(vViewPosition);
          float near = smoothstep(60.0, 8.0, dist);
          float soft = max(fwidth(vGround.x), fwidth(vGround.z)) + 0.006;
          vec2 at = (vGround.xz - vec2(${AREA.left.toFixed(1)}, ${AREA.top.toFixed(1)})) / vec2(${AREA.width.toFixed(1)}, ${AREA.depth.toFixed(1)});
          vec2 rim = step(abs(at - 0.5), vec2(0.499));
          field = texture2D(fieldMap, at) * rim.x * rim.y;
          vec4 broad = texture2D(wetNoise, vGround.zx * 0.034 + 0.1);
          vec4 stones = texture2D(asphaltMap, vGround.xz * 0.55);
          float stone = stones.r;
          float rubber = field.a;
          ${kind === 'grass' ? '' : /* glsl */ `
          // Karkea kiviaines erottuu läheltä yksittäisinä vaaleina ja tummina kivinä.
          float grit = mix(0.42, 0.6 * stone + 0.4 * texture2D(asphaltMap, vGround.zx * 1.37).r, 0.3 + 0.7 * near);
          color *= ${kind === 'apron' ? '0.78 + 0.5 * grit' : '0.40 + 1.38 * grit'};`}
          ${paint === null ? GROUNDS[kind] : /* glsl */ `
          float chips = smoothstep(0.30, 0.46, grit + 0.8 * (broad.g - 0.5) + 0.35 * (fineLight - 0.5));
          color = mix(under * (0.5 + 1.1 * grit), color, 0.30 + 0.70 * chips);
          rubber *= 0.8;`}
          color = mix(color, vec3(0.016), clamp(rubber * (0.72 + 0.5 * fineLight), 0.0, 0.85));
          diffuseColor.rgb = color;
          chisel = vec3(stones.g - 0.5, 0.0, stones.b - 0.5) * ${{ runway: '1.15', taxi: '1.1', apron: '0.4', grass: '1.6' }[kind]} * (0.25 + 0.75 * near);
        }
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(chisel, 0.0)).xyz);')
      .replace('#include <lights_fragment_maps>', day ? '#include <lights_fragment_maps>' : /* glsl */ `#include <lights_fragment_maps>
        reflectedLight.indirectDiffuse += field.rgb * field.rgb * ${kind === 'grass' ? '1.7' : '2.6'} * (0.35 + 0.65 * diffuseColor.rgb);
      `);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Suorakulmio maassa: x0…x1, z0…z1. */
export function slab(x0, x1, z0, z1, y) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1], 3));
  return finishFlat(geometry, [0, 2, 1, 1, 2, 3]);
}

function finishFlat(geometry, index) {
  const { count } = geometry.getAttribute('position');
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setIndex(index);
  return geometry;
}

/** Nauha pisteiden [x, z] vasemmasta ja oikeasta reunasta. */
function strip(left, right, y) {
  const geometry = new THREE.BufferGeometry();
  const position = left.flatMap(([x, z], i) => [x, y, z, right[i][0], y, right[i][1]]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  const index = [];
  for (let i = 0; i < left.length - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  return finishFlat(geometry, index);
}

/** Viiva murtoviivaa path [[x, z], …] pitkin. */
function stroke(path, width, y = LINE) {
  const sides = path.map(([x, z], i) => {
    const [a, b] = [path[Math.max(i - 1, 0)], path[Math.min(i + 1, path.length - 1)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x, z, (-(b[1] - a[1]) / length) * (width / 2), ((b[0] - a[0]) / length) * (width / 2)];
  });
  return strip(sides.map(([x, z, nx, nz]) => [x - nx, z - nz]), sides.map(([x, z, nx, nz]) => [x + nx, z + nz]), y);
}


/** Kiitoratanumero: viivoja omassa ruudukossa, jossa u kasvaa oikealle ja v ylös. */
const DIGITS = {
  0: [[[-1, -2.2], [-1, 2.2], [-0.5, 2.8], [0.5, 2.8], [1, 2.2], [1, -2.2], [0.5, -2.8], [-0.5, -2.8], [-1, -2.2], [-1, 0]]],
  2: [[[-1, 1.7], [-0.9, 2.4], [-0.4, 2.8], [0.4, 2.8], [1, 2.2], [1, 1.2], [0.6, 0.3], [-1, -2], [-1, -2.75], [1.25, -2.75]]],
  7: [[[-1.2, 2.75], [1.05, 2.75], [1.05, 2.1], [0.2, 0], [-0.25, -3.05]]],
  9: [[[-0.9, -2], [-0.4, -2.8], [0.4, -2.8], [1, -2], [1, 2.1], [0.5, 2.8], [-0.5, 2.8], [-1, 2.1], [-1, 0.6], [-0.5, 0], [0.5, 0], [1, 0.6]]],
};
/** way = -1: lukija ajaa länteen, 1: itään. */
function digit(number, x, z, way) {
  return DIGITS[number].map((path) => stroke(path.map(([u, v]) => [x + way * v * 1.6, z + way * u * 1.6]), 0.95));
}

/** Kaikki maalaukset: kiitoradan valkoiset ja keltaiset, rullausteiden ja asematason viivat. */
export function createMarkings({ samples, room }) {
  const { east, west, half, threshold } = RUNWAY;
  const [white, yellow, taxi, stands] = [[], [], [], []];
  const box = (list, x0, x1, z0, z1) => list.push(slab(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), LINE));
  // Kynnysraidat ryhminä kuten oikealla kiitoradalla, numerot ja reunaviivat
  for (const [at, way, digits] of [[threshold, -1, [2, 7]], [west + 6, 1, [0, 9]]]) {
    for (const side of [-1, 1]) {
      for (let n = 0; n < 8; n++) {
        const z = side * (2.3 + n * 3.35);
        box(white, at + way * 6, at + way * 40, z - side * 0.1, z + side * 1.75);
      }
    }
    digits.forEach((number, n) => white.push(...digit(number, at + way * 52, way * (n ? 1 : -1) * 3.1, way)));
    box(white, at - way * 0.2, at + way * 1.6, -half + 0.6, half - 0.6);
    // Kosketuskohdan merkit
    for (const [far, bars, length] of [[150, 3, 22], [300, 1, 45], [430, 2, 22]]) {
      if (far > 160 && way > 0) continue;
      for (const side of [-1, 1]) for (let k = 0; k < bars; k++) box(white, at + way * far, at + way * (far + length), side * (9 + k * 3.2), side * (far === 300 ? 16.4 : 11 + k * 3.2));
    }
  }
  for (const side of [-1, 1]) box(white, threshold, west + 6, side * (half - 1.5), side * (half - 0.6));
  for (let x = threshold - 76; x > west + 80; x -= 50) box(white, x, x - 30, -0.45, 0.45);
  // Kynnyksen edessä on keltaisia nuolia merkkinä siitä, ettei siihen laskeuduta.
  for (let x = threshold + 34; x < east - 6; x += 30) for (const side of [-1, 1]) yellow.push(stroke([[x + 14, side * 15], [x, 0]], 0.95));

  // Rullaustien keskiviivat ja kaksoisreunaviivat
  const line = (list, path, width = 0.2) => list.push(stroke(path, width));
  line(taxi, [[PARALLEL.west, PARALLEL.z], [PARALLEL.east, PARALLEL.z]], 0.3);
  const runs = [];
  samples.forEach((_, i) => {
    const zone = room.zoneAt(i);
    if (zone === 'runway') return;
    if (runs.at(-1)?.zone !== zone) runs.push({ zone, from: i });
    runs.at(-1).to = i;
  });
  for (const { zone, from, to } of runs) {
    const along = (off) => samples.slice(from, to + 2).map(({ position, right }) => [position.x + right.x * off, position.z + right.z * off]);
    const list = zone === 'apron' ? stands : taxi;
    line(list, along(0), 0.34);
    if (zone !== 'apron') for (const side of [-1, 1]) for (const off of [-0.55, -0.15]) line(list, along(side * (PAVED[zone] + off)), 0.17);
  }
  // Odotusviivat ennen kiitorataa: kaksi yhtenäistä ja kaksi katkoviivaa
  for (let i = 0; i < samples.length; i++) {
    const [{ position, right, tangent }, next] = [samples[i], samples[(i + 1) % samples.length]];
    if (!((position.z - 52) * (next.position.z - 52) < 0) || room.zoneAt(i) === 'pad') continue;
    const at = (off, ahead) => [position.x + right.x * off + tangent.x * ahead, position.z + right.z * off + tangent.z * ahead];
    for (const ahead of [0, 0.6]) line(taxi, [at(-7.6, ahead), at(7.6, ahead)], 0.28);
    for (const ahead of [1.2, 1.8]) for (let off = -7.6; off < 7; off += 1.8) line(taxi, [at(off, ahead), at(off + 0.9, ahead)], 0.28);
  }
  return { white, yellow, taxi, stands };
}

/** Koneiden pysäköintiviivat asematasolla: { yellow, red, white }. */
export function createStandLines(planes, spans) {
  const [yellow, red, white] = [[], [], []];
  for (const { kind, x, z, turn } of planes) {
    if (z > 285 && kind !== 'airliner') continue; // hallissa ei ole maalauksia
    const [length, span] = spans[kind];
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const width = kind === 'light' ? 0.13 : 0.2;
    yellow.push(stroke([at(0, -length * 0.56), at(0, length * 0.36)], width), stroke([at(-length * 0.05, length * 0.36), at(length * 0.05, length * 0.36)], width * 1.4));
    if (kind === 'light') continue;
    const [w, l] = [span / 2 + 1.5, length / 2 + 1.2];
    red.push(stroke([at(-w, -l * 0.35), at(-w, l * 0.3), at(-w * 0.45, l), at(w * 0.45, l), at(w, l * 0.3), at(w, -l * 0.35)], 0.2));
    white.push(...[-1, 1].map((side) => stroke([at(side * w * 0.5, -l), at(side * w * 0.5, -l * 0.7)], 0.16)));
  }
  return { yellow, red, white };
}

/** Radan nauha: päällysteen ulkoreuna on hieman epätasainen, joten nurmi kasvaa sen päälle luonnollisesti. */
function pavedRibbons({ samples, room }) {
  const random = createRandom(631);
  const count = samples.length;
  const ragged = Array.from({ length: count }, () => random() * 0.24);
  const parts = [];
  let run = null;
  for (let i = 0; i <= count; i++) {
    const zone = i < count ? room.zoneAt(i) : null;
    const wanted = zone === 'taxi' || zone === 'pad';
    if (run && (!wanted || i === count)) {
      const [left, right] = [-1, 1].map((side) => run.map((n) => {
        const { position, right: across } = samples[((n % count) + count) % count];
        // Leveys vaihtuu pehmeästi kääntöpaikan ja rullaustien välissä.
        let half = 0;
        for (let k = -12; k <= 12; k++) half += Math.min(PAVED[room.zoneAt((((n + k) % count) + count) % count)] ?? 12, 16) / 25;
        const off = side * (half + ragged[((n * (side + 2)) % count + count) % count]);
        return [position.x + across.x * off, position.z + across.z * off];
      }));
      parts.push(strip(left, right, 0.018));
      run = null;
    }
    if (!wanted) continue;
    // Nauha alkaa ja loppuu hieman viereisen pinnan sisällä.
    run ??= Array.from({ length: 10 }, (_, n) => i - 10 + n);
    run.push(i);
    if (i + 1 === count || !['taxi', 'pad'].includes(room.zoneAt((i + 1) % count))) for (let n = 1; n <= 10; n++) run.push(i + n);
  }
  return parts;
}

/** Hallien edustan ja kääntöpaikan pinnat, nurmi ja maalaukset verkkoina. */
export function createField(track, surfaces, theme, plan, spans, map) {
  const day = Boolean(theme.sun);
  const { field } = theme;
  const group = new THREE.Group();
  const add = (parts, options, order) => {
    if (!parts.length) return;
    const mesh = new THREE.Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0], createFieldMaterial(surfaces, { map, day, ...options }));
    // Pinnat ovat senttien päässä toisistaan: alempi työnnetään syvemmälle, jottei se vilku kaukana ylemmän läpi.
    const depth = { runway: 1, apron: 2, taxi: 3, grass: 5 }[options.kind];
    Object.assign(mesh.material, { polygonOffset: true, polygonOffsetFactor: options.paint === undefined ? depth * 0.5 : 0, polygonOffsetUnits: options.paint === undefined ? depth * 24 : 0 });
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    group.add(mesh);
  };
  const marks = createMarkings(track);
  const stands = createStandLines(plan.planes, spans);
  const { runway, taxi, apron, grass, white, yellow, red } = field;
  // Maalaukset ensin ja nurmi viimeisenä, jotta peittoon jäävää pintaa ei lasketa.
  add(marks.white, { kind: 'runway', color: white, paint: runway }, 0.1);
  add([...marks.yellow, ...marks.taxi], { kind: 'taxi', color: yellow, paint: taxi }, 0.1);
  add([...marks.stands, ...stands.yellow], { kind: 'apron', color: yellow, paint: apron }, 0.1);
  add(stands.white, { kind: 'apron', color: white, paint: apron }, 0.1);
  add(stands.red, { kind: 'apron', color: red, paint: apron }, 0.1);
  const { east, west, half } = RUNWAY;
  add([slab(west, east, -half, half, 0.03)], { kind: 'runway', color: runway }, 0.3);
  add([...pavedRibbons(track), slab(PARALLEL.west, PARALLEL.east, PARALLEL.z - PARALLEL.half, PARALLEL.z + PARALLEL.half, 0.012)], { kind: 'taxi', color: taxi }, 0.32);
  add([slab(APRON.left, APRON.right, APRON.top, APRON.bottom, 0.024)], { kind: 'apron', color: apron }, 0.31);
  add([slab(-1500, 900, -560, 820, 0)], { kind: 'grass', color: grass }, 0.6);
  return group;
}
