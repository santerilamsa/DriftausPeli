import * as THREE from 'three';
import { createRandom } from './random.js';

export const LANTERN_LIGHT = 0xff6a22; // lyhtyjen valo seinissä ja kiveyksessä
const WINDOW = 0xff7c22;
const SETTS = 512;
const SETT_TILE = 3.9; // kiveyskuvan toisto (m)

const tone = (hex, by = 1) => `vec3(${new THREE.Color(hex).multiplyScalar(by).toArray().map((c) => c.toFixed(4)).join()})`;
/** Korvaa kohdan varjostimesta ja varoittaa heti, jos kohtaa ei enää ole. */
export function swap(code, from, to) {
  if (!code.includes(from)) throw new Error(`Varjostimesta puuttuu kohta: ${from.slice(0, 60)}`);
  return code.replace(from, () => to);
}

/** Epäsäännöllinen kiveys: R ja G = pinnan kaltevuus, B = kiven korkeus saumasta, A = kiven sävy. Kuvio jatkuu reunojen yli. */
export function createSettTexture() {
  const random = createRandom(71);
  const [columns, rows] = [11, 15];
  const cells = Array.from({ length: columns * rows }, () => [0.12 + random() * 0.76, 0.16 + random() * 0.68, random(), random() - 0.5, random() - 0.5]);
  const height = new Float32Array(SETTS * SETTS);
  const data = new Uint8Array(SETTS * SETTS * 4);
  const stretch = [SETT_TILE / columns, SETT_TILE / rows];
  for (let j = 0; j < SETTS; j++) {
    for (let i = 0; i < SETTS; i++) {
      const u = ((i + 0.5) / SETTS) * columns;
      const v = ((j + 0.5) / SETTS) * rows;
      let first = 99;
      let second = 99;
      let chosen = 0;
      let dx = 0;
      let dy = 0;
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const cu = Math.floor(u) + a;
          const cv = Math.floor(v) + b;
          const at = ((cv + rows) % rows) * columns + ((cu + columns) % columns);
          const ox = (cu + cells[at][0] - u) * stretch[0];
          const oy = (cv + cells[at][1] - v) * stretch[1];
          const distance = Math.sqrt(ox * ox + oy * oy);
          if (distance < first) {
            second = first;
            first = distance;
            chosen = at;
            dx = ox;
            dy = oy;
          } else if (distance < second) second = distance;
        }
      }
      const rim = Math.min((second - first) / 0.075, 1);
      const dome = rim * rim * (3 - 2 * rim);
      const [, , shade, leanX, leanY] = cells[chosen];
      height[j * SETTS + i] = dome * (0.024 + 0.006 * shade) + dome * (dx * leanX + dy * leanY) * 0.11 - (dx * dx + dy * dy) * 0.1;
      data[(j * SETTS + i) * 4 + 2] = 255 * dome;
      data[(j * SETTS + i) * 4 + 3] = 255 * shade;
    }
  }
  const metre = SETTS / SETT_TILE;
  const wrap = (value) => (value + SETTS) % SETTS;
  for (let j = 0; j < SETTS; j++) {
    for (let i = 0; i < SETTS; i++) {
      const slopeX = ((height[j * SETTS + wrap(i + 1)] - height[j * SETTS + wrap(i - 1)]) / 2) * metre;
      const slopeY = ((height[wrap(j + 1) * SETTS + i] - height[wrap(j - 1) * SETTS + i]) / 2) * metre;
      data[(j * SETTS + i) * 4] = 127.5 + 127.5 * Math.max(-1, Math.min(1, slopeX * 1.6));
      data[(j * SETTS + i) * 4 + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, slopeY * 1.6));
    }
  }
  const texture = new THREE.DataTexture(data, SETTS, SETTS, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Heijastuskartan mitat: matka katua pitkin ja korkeus kadusta (m). */
export const MIRROR = { width: 1024, height: 32, top: 8 };
/**
 * Kadun valot sivulta katsottuna: R = vasen ja G = oikea puoli. Märkä kiveys lukee kuvasta juuri ne lyhdyt ja ikkunat,
 * jotka ovat sen kohdalla. spots: [{ side, from, to, low, high, power }], from ja to matkana kadun alusta (m).
 */
export function createStreetMirror(spots, length) {
  const { width, height, top } = MIRROR;
  const light = new Float32Array(width * height * 2);
  for (const { side, from, to, low, high, power } of spots) {
    const [x0, x1] = [from, to].map((value) => (value / length) * width);
    const [y0, y1] = [low, high].map((value) => (value / top) * height);
    for (let j = Math.max(Math.floor(y0), 0); j < Math.min(y1, height); j++) {
      const tall = Math.min(j + 1, y1) - Math.max(j, y0);
      for (let i = Math.max(Math.floor(x0), 0); i < Math.min(x1, width); i++) {
        const at = (j * width + i) * 2 + (side > 0 ? 1 : 0);
        light[at] = Math.max(light[at], power * Math.min(tall * (Math.min(i + 1, x1) - Math.max(i, x0)) * 1.4, 1));
      }
    }
  }
  // Aaltoileva vesi venyttää valot pystyjuoviksi, joten ne pehmennetään korkeussuunnassa.
  const reach = 5;
  const smear = (i, j, channel) => {
    let [sum, weight] = [0, 0];
    for (let n = -reach; n <= reach; n++) {
      const share = 1 - Math.abs(n) / (reach + 1);
      weight += share;
      if (j + n >= 0 && j + n < height) sum += share * light[((j + n) * width + i) * 2 + channel];
    }
    return Math.min((sum / weight) * 1.25, 1) * 255;
  };
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) data.set([smear(i, j, 0), smear(i, j, 1), 0, 255], (j * width + i) * 4);
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Kylän kiveys. uv on sivusiirtymä ja matka kadun alusta (m), across kadun poikkisuunta ja warm lyhtyjen valo. */
export function createStreetMaterial(surfaces, setts, mirror, length, day) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: day ? 0x827d74 : 0x4d4b49 }), { wetness: day ? 0 : 1, grain: 0.35, open: true, pool: [0.5, 0.6] });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-setts${day ? '-day' : ''}`;
  material.userData.lamps = false; // lyhtyjen valo on laskettu valmiiksi kulmapisteisiin
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, { settMap: { value: setts }, streetMirror: { value: mirror } });
    shader.vertexShader = swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec2 across;\nattribute float warm;\nvarying vec2 vAcross;\nvarying float vWarm;');
    shader.vertexShader = swap(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvAcross = across;\nvWarm = warm;');
    let code = swap(shader.fragmentShader, 'void main() {', /* glsl */ `
      varying vec2 vAcross;
      varying float vWarm;
      uniform sampler2D settMap;
      uniform sampler2D streetMirror;
      vec4 sett;
      vec2 settSlope;
      /** Kadun talot, lyhdyt ja taivas suunnassa ray. */
      vec3 streetSeen(vec3 ray, float blur) {
        vec2 way = normalize(vAcross);
        float out_ = dot(ray.xz, way);
        float along = dot(ray.xz, vec2(way.y, -way.x));
        float side = out_ < 0.0 ? -1.0 : 1.0;
        float reach = min((8.0 - side * vRoad.x) / max(abs(out_), 0.02), 90.0);
        float up = reach * ray.y;
        vec2 seen = textureLod(streetMirror, vec2((vRoad.y + reach * along) / ${length.toFixed(2)}, up / ${MIRROR.top.toFixed(1)}), blur + 0.02 * reach).rg;
        float lit = (side < 0.0 ? seen.r : seen.g) * step(up, ${MIRROR.top.toFixed(1)}) * smoothstep(90.0, 30.0, reach);
        vec3 sky = wetSky * mix(2.4, 4.6, smoothstep(0.0, 0.5, ray.y));
        return mix(vec3(0.008, 0.017, 0.030), sky, smoothstep(4.6, 7.2, up)) + ${tone(0xff7a2c, 5.2)} * lit;
      }
      void main() {
    `);
    code = swap(code, '#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
      {
        sett = texture2D(settMap, vRoad / ${SETT_TILE.toFixed(1)});
        settSlope = (sett.rg - 0.5) / 0.8;
        float close = smoothstep(70.0, 16.0, length(vViewPosition));
        vec3 stone = diffuseColor.rgb * mix(1.0, 0.62 + 0.72 * sett.a, 0.4 + 0.6 * close);
        stone *= mix(vec3(1.04, 1.0, 0.94), vec3(0.94, 1.0, 1.06), fract(sett.a * 7.3));
        // Ajourat ovat kuluneet sileiksi ja vaaleiksi, ja reunojen saumoissa kasvaa sammal.
        float worn = exp(-pow(abs(abs(vRoad.x) - 2.2) - 0.4, 2.0) * 0.5);
        float joint = 1.0 - smoothstep(0.05, 0.6, sett.b);
        stone *= 0.86 + 0.24 * worn;
        vec3 moss = vec3(0.045, 0.06, 0.022) * (0.6 + fineNoise.r);
        float rim = smoothstep(4.6, 7.8, abs(vRoad.x) + 5.0 * (patches - 0.5));
        stone = mix(stone, mix(diffuseColor.rgb * ${day ? '0.45' : '0.42'}, moss, rim), joint * (0.5 + 0.32 * close));
        diffuseColor.rgb = mix(stone, moss * 1.5, 0.35 * rim * smoothstep(0.55, 0.7, fineNoise.g + 0.2 * joint));
      }
    `);
    code = swap(code, '#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      vec3 settNormal;
      {
        vec2 way = normalize(vAcross);
        vec2 lean = settSlope.x * way + settSlope.y * vec2(way.y, -way.x);
        settNormal = vec3(-lean.x, 0.0, -lean.y);
        normal = normalize(normal + (viewMatrix * vec4(settNormal * 1.1, 0.0)).xyz);
      }
    `);
    if (!day) {
      code = swap(code, '#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += ${tone(LANTERN_LIGHT, 1)} * vWarm * BRDF_Lambert(material.diffuseColor);`);
      code = swap(code, 'float facing = max(dot(wetNormal, toEye), 0.02);', /* glsl */ `
        // Vesi täyttää saumat ja kuluneet kuopat, joten kivien muodot näkyvät vain lätäköiden ulkopuolella.
        slope = slope * 0.6 - settNormal.xz * mix(0.36, 0.14, puddle);
        wetNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
        float facing = max(dot(wetNormal, toEye), 0.02);`);
      code = code.replace(/vec3 bounce = reflect\(-toEye[^\n]*\n\s*vec3 around = [^\n]*\n/, /* glsl */ `
        vec3 bounce = reflect(-toEye, normalize(vec3(-slope.x * 0.55, 1.0, -slope.y * 0.55)));
        bounce.y = abs(bounce.y);
        vec3 around = streetSeen(bounce, mix(1.8, 0.9, puddle)) * mix(0.35, 1.0, smoothstep(0.1, 0.8, sett.b + 0.45 * puddle));
        skyFresnel = 0.05 + 0.95 * skyFresnel;
      `);
      if (!code.includes('streetSeen(bounce')) throw new Error('Kiveyksen heijastus puuttuu varjostimesta.');
    }
    shader.fragmentShader = code;
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Talojen pinnat: yksi materiaali, jossa attribuutti kind valitsee pinnan (SKIN tiedostossa villageHouses.js). */
export function createHouseMaterial(noise, day) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.userData.lamps = false;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.houseNoise = { value: noise };
    shader.vertexShader = swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute float kind;\nattribute vec3 tint;\nattribute float lit;\nattribute float warm;\nvarying vec2 vSkin;\nflat varying float vKind;\nvarying vec3 vTint;\nvarying float vLit;\nvarying float vWarm;\nvarying vec3 vSpot;');
    shader.vertexShader = swap(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvSkin = uv;\nvKind = kind;\nvTint = tint;\nvLit = lit;\nvWarm = warm;\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
    let code = swap(shader.fragmentShader, '#include <common>', /* glsl */ `#include <common>
      uniform sampler2D houseNoise;
      varying vec2 vSkin;
      flat varying float vKind;
      varying vec3 vTint;
      varying float vLit;
      varying float vWarm;
      varying vec3 vSpot;
      float relief;   // pinnan korkeus (m)
      float sheen;    // märän pinnan tai lasin kiilto
      vec3 shining;   // ikkunan oma valo
      /** Ohut viiva kohdassa 0 jaksolla 1: leveys ja kuvapisteen koko samoissa yksiköissä. */
      float bar(float at, float width) {
        float soft = fwidth(at);
        float off = abs(fract(at) - 0.5);
        return smoothstep(0.5 - width - soft, 0.5 - width + soft * 0.3, off) * min(width * 2.0 / max(soft, 0.0001), 1.0);
      }
    `);
    code = swap(code, '#include <color_fragment>', /* glsl */ `#include <color_fragment>
      {
        relief = 0.0;
        sheen = 0.0;
        shining = vec3(0.0);
        float away = length(vViewPosition);
        float close = smoothstep(55.0, 12.0, away);
        vec4 grit = texture2D(houseNoise, vSkin * vec2(0.71, 0.63) + vSpot.xz * 0.013);
        vec4 wide = texture2D(houseNoise, vec2(vSpot.x + vSpot.z, vSpot.y * 1.7) * 0.061);
        vec3 color = vTint;
        if (vKind < 0.5) { // puupalkki
          float along = max(fwidth(vSkin.x), 0.0001) < max(fwidth(vSkin.y), 0.0001) ? 1.0 : 0.0;
          float grain = texture2D(houseNoise, vec2(vSkin.x + vSkin.y, vSkin.x - vSkin.y) * vec2(0.9, 2.7) + vSpot.y).r;
          color *= 0.62 + 0.75 * grain;
        } else if (vKind < 1.5) { // pystylaudoitus ja peiterimat
          float board = vSkin.x / 0.19;
          float number = fract(sin(floor(board) * 12.9898) * 43758.5);
          float grain = texture2D(houseNoise, vec2(vSkin.x * 3.1, vSkin.y * 0.16) + number).r;
          color *= (0.66 + 0.5 * number) * (0.55 + 0.9 * grain);
          float batten = bar(board, 0.13);
          color *= mix(1.0, 0.45, batten * close);
          relief = -0.014 * batten + 0.003 * grain;
          color *= 0.62 + 0.38 * smoothstep(0.0, 1.0, vSkin.y + 0.7 * (wide.g - 0.4)); // roiskeet alhaalla
        } else if (vKind < 2.5) { // rappaus
          color *= (0.80 + 0.4 * wide.g) * (0.93 + 0.14 * grit.r);
          float runs = texture2D(houseNoise, vec2(vSkin.x * 0.7, vSkin.y * 0.05)).g;
          color *= 1.0 - 0.18 * smoothstep(0.50, 0.68, runs);
          relief = 0.001 * grit.r;
        } else if (vKind < 3.5) { // savitiilet: aaltoileva poikkileikkaus ja limittyvät rivit
          vec2 tile = vSkin / vec2(0.29, 0.25);
          vec2 number = floor(tile);
          vec2 at = fract(tile);
          float dice = fract(sin(dot(number, vec2(12.99, 78.23))) * 437.5);
          float wave = 0.5 + 0.5 * cos((at.x - 0.28) * 6.2832);
          float bowl = max(smoothstep(0.62, 1.0, wave), 0.35 * (1.0 - at.x));
          float lap = at.y;
          color *= (0.72 + 0.5 * dice) * (0.7 + 0.6 * grit.r) * mix(1.0, (0.55 + 0.6 * bowl) * (0.6 + 0.4 * smoothstep(0.0, 0.16, lap)), close);
          relief = (0.030 * bowl - 0.020 * lap) * close;
          color = mix(color, vec3(0.075, 0.082, 0.042) * (0.6 + 0.8 * grit.g), 0.55 * smoothstep(0.56, 0.72, wide.g + 0.3 * (grit.r - 0.5)));
          sheen = 0.55;
        } else if (vKind < 4.5) { // aaltopelti
          float wave = 0.5 + 0.5 * sin(vSkin.x * 78.0);
          float soft = smoothstep(0.045, 0.012, fwidth(vSkin.x));
          float sheet = fract(sin(dot(floor(vSkin / vec2(0.82, 1.9)), vec2(12.99, 78.23))) * 437.5);
          float rust = smoothstep(0.50, 0.68, wide.g + 0.35 * (grit.g - 0.5) + 0.12 * (sheet - 0.5));
          color = mix(color * (0.8 + 0.4 * sheet), vec3(0.155, 0.068, 0.030) * (0.5 + grit.r), 0.85 * rust);
          color *= mix(0.86, 0.62 + 0.5 * wave, soft) * (0.75 + 0.5 * grit.r);
          color *= 1.0 - 0.45 * bar(vSkin.y / 1.9 + 0.5, 0.008);
          relief = 0.010 * wave * soft;
          sheen = 0.5 * (1.0 - rust);
        } else if (vKind < 5.5) { // paperi-ikkuna: puinen ruudukko valaistun paperin edessä
          vec2 pane = vSkin / vec2(0.29, 0.37);
          float bars = max(bar(pane.x + 0.5, 0.045), bar(pane.y + 0.5, 0.035));
          bars = max(bars, bar(vSkin.x / 0.87 + 0.5, 0.038));
          vec2 room = vec2(fract(vSkin.x / 0.87) - 0.5, vSkin.y - 1.2);
          float uneven = 0.62 + 0.55 * texture2D(houseNoise, vSkin * 0.21 + vSpot.xz * 0.05).g + 0.25 * grit.r;
          vec3 paper = ${day ? 'vec3(0.40, 0.375, 0.33)' : 'vec3(0.10, 0.095, 0.09)'} * (0.75 + 0.4 * grit.r);
          // Osa ruuduista on lasia, josta näkyy huoneen hämärä.
          float glass = step(0.62, fract(sin(dot(floor(vec2(vSpot.x + vSpot.z, vSpot.y) / vec2(1.7, 2.4)), vec2(12.99, 78.23))) * 437.5));
          paper = mix(paper, vec3(0.022, 0.025, 0.028), glass * step(vLit, 0.01));
          shining = vLit * ${tone(WINDOW, 1.5)} * uneven * (1.0 - 0.30 * dot(room, room) * 0.6) * (1.0 - 0.93 * bars);
          color = mix(paper * (1.0 - 0.6 * step(0.01, vLit)), vTint * 0.6, bars);
          sheen = glass * 0.7 * (1.0 - bars);
        } else if (vKind < 6.5) { // tiheä puuristikko, jonka takaa näkyy valaistu huone
          vec3 toEye = normalize(cameraPosition - vSpot);
          vec3 sideways = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(cross(dFdx(vSpot), dFdy(vSpot)))));
          float slats = vSkin.x / 0.105;
          float front = bar(slats, 0.21);
          float slant = dot(toEye, sideways);
          float edge = bar(slats + 0.32 * slant, 0.19); // säleiden syvyys
          float rail = bar(vSkin.y / 0.92 + 0.5, 0.035);
          float open = (1.0 - front) * (1.0 - 0.75 * edge) * (1.0 - rail);
          float soft = smoothstep(0.55, 0.2, fwidth(slats));
          open = mix(0.40, open, soft);
          float uneven = 0.55 + 0.9 * texture2D(houseNoise, vSkin * vec2(0.27, 0.19) + vSpot.xz * 0.031).g;
          shining = vLit * ${tone(WINDOW, 1.25)} * uneven * open;
          color = mix(vec3(0.012), vTint * (0.7 + 0.6 * grit.r), 1.0 - open);
          relief = 0.012 * front * soft;
        } else if (vKind < 7.5) { // luonnonkivi
          vec2 block = vSkin / vec2(0.62, 0.34);
          block += 0.5 * (texture2D(houseNoise, vSkin * 0.09).rg - 0.5);
          block.x += 0.5 * mod(floor(block.y), 2.0) + 0.31 * floor(block.y);
          float dice = fract(sin(dot(floor(block), vec2(12.99, 78.23))) * 437.5);
          float joint = max(bar(block.x + 0.5, 0.035), bar(block.y + 0.5, 0.055));
          color *= (0.6 + 0.6 * dice) * (0.66 + 0.7 * grit.r) * (1.0 - 0.6 * joint * close);
          color = mix(color, vec3(0.055, 0.07, 0.028) * (0.6 + grit.r), 0.6 * smoothstep(0.5, 0.66, wide.g + 0.3 * (grit.g - 0.5)));
          relief = (0.003 * grit.r - 0.005 * joint) * smoothstep(16.0, 5.0, away);
        } else if (vKind < 8.5) { // räystään tiilenpäät: pyöreä kiekko jokaisen tiilen päässä
          vec2 at = vec2(fract(vSkin.x / 0.29) - 0.5, (vSkin.y - 0.085) / 0.29);
          float disc = length(at);
          float ring = smoothstep(0.30, 0.27, disc);
          color *= mix(0.42, (0.95 - 0.35 * smoothstep(0.17, 0.20, disc) * smoothstep(0.27, 0.24, disc)) * (0.7 + 0.5 * grit.r), mix(0.6, ring, close));
          relief = 0.02 * ring * close;
          sheen = 0.25;
        } else if (vKind < 9.5) { // räystään alus: kattotuolit
          float rafter = bar(vSkin.x / 0.42, 0.09);
          color *= mix(0.5, 1.05, rafter) * (0.7 + 0.6 * grit.r);
        } else if (vKind < 10.5) {
          color *= 0.78 + 0.44 * grit.r;
        } else { // oviverho
          color *= (0.8 + 0.4 * grit.r) * (0.85 + 0.15 * sin(vSkin.x * 26.0));
          shining = vLit * color * 1.5;
        }
        diffuseColor.rgb = color;
      }
    `);
    code = swap(code, '#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      {
        vec3 along = dFdx(vViewPosition);
        vec3 upward = dFdy(vViewPosition);
        vec3 r1 = cross(upward, normal);
        vec3 r2 = cross(normal, along);
        float det = dot(along, r1);
        vec2 rise = clamp(vec2(dFdx(relief), dFdy(relief)), -0.02, 0.02);
        normal = normalize(abs(det) * normal + sign(det) * (rise.x * r1 + rise.y * r2) + 1e-9 * normal);
      }
    `);
    code = swap(code, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shining;');
    if (!day) code = swap(code, '#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += (${tone(LANTERN_LIGHT, 1)} * vWarm + vec3(0.12, 0.22, 0.44)) * BRDF_Lambert(material.diffuseColor);`);
    code = swap(code, '#include <opaque_fragment>', /* glsl */ `
      if (sheen > 0.0) {
        // Märkä tiili, pelti ja lasi peilaavat taivasta loivassa kulmassa.
        vec3 toEye = normalize(vViewPosition);
        float graze = pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 4.0);
        float upward = smoothstep(-0.1, 0.5, inverseTransformDirection(reflect(-toEye, normal), viewMatrix).y);
        outgoingLight += sheen * (0.05 + 0.75 * graze) * upward * ${day ? 'vec3(0.34, 0.46, 0.62)' : 'vec3(0.030, 0.085, 0.145)'};
      }
      #include <opaque_fragment>`);
    shader.fragmentShader = code;
  };
  material.customProgramCacheKey = () => `village-house${day ? '-day' : ''}`;
  return material;
}

/** Maa: kylän vieressä kevään ruohoa ja kuivaa heinää, rinteissä metsän kariketta ja laaksossa peltoja. */
export function createVillageLand(surfaces, color, day) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: 0.6, look: 'litter', open: true });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-village${day ? '-day' : ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.fragmentShader = swap(shader.fragmentShader, '#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
      {
        float level = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
        float away = distance(cameraPosition, vGround);
        vec4 broad = texture2D(wetNoise, vGround.xz * 0.0043);
        vec4 local = texture2D(wetNoise, vGround.zx * 0.0171 + 0.4);
        vec4 near = texture2D(wetNoise, vGround.xz * 0.113);
        float blades = dot(diffuseColor.rgb, vec3(0.3333)) * ${(3 / new THREE.Color(color).toArray().reduce((p, q) => p + q)).toFixed(3)};
        vec3 hay = vec3(0.36, 0.275, 0.135) * (0.34 + 0.80 * min(blades, 1.7)) * (0.8 + 0.4 * near.g);
        vec3 grass = mix(vec3(0.115, 0.150, 0.040), vec3(0.185, 0.190, 0.065), near.r) * (0.36 + 0.95 * min(blades, 1.7));
        vec3 meadow = mix(grass, hay, smoothstep(0.40, 0.58, 0.55 * local.g + 0.45 * near.g + 0.05));
        float low = smoothstep(34.0, 14.0, vGround.y + 26.0 * (local.g - 0.5) + 10.0 * (near.g - 0.5));
        // Kaukana käytetään laajempia kuvioita, jottei toisto näy.
        float far = smoothstep(90.0, 260.0, away);
        near = mix(near, vec4(0.38 * texture2D(wetNoise, vGround.xz * 0.0077 + 0.3).g + 0.24 * texture2D(wetNoise, vGround.zx * 0.047).g + 0.38 * texture2D(wetNoise, (vGround.x * vec2(0.83, 0.55) + vGround.z * vec2(-0.55, 0.83)) * 0.0137).g), far);
        blades = mix(blades, 1.0, far);
        vec3 grove = vec3(0.028, 0.047, 0.020) * (0.45 + 1.5 * smoothstep(0.25, 0.75, near.g));
        vec3 floor_ = mix(mix(diffuseColor.rgb * vec3(0.72, 0.9, 0.8), grass * 0.8, 0.45), grove * 1.15, smoothstep(50.0, 200.0, away));
        vec3 land = mix(floor_, meadow, low);
        ${day ? /* glsl */ `
        // Laakson pohjan pellot kauempana
        float flat_ = smoothstep(-62.0, -92.0, vGround.z) * smoothstep(-400.0, -330.0, vGround.z) * smoothstep(16.0, 9.0, vGround.y + 8.0 * (local.g - 0.5));
        if (flat_ > 0.0) {
          vec2 bent = vGround.xz + 20.0 * (texture2D(wetNoise, vGround.xz * 0.0043 + 0.2).rg - 0.5);
          vec2 plot = vec2(0.96 * bent.x + 0.28 * bent.y, 0.96 * bent.y - 0.28 * bent.x) / vec2(46.0, 24.0);
          plot.x += 0.37 * floor(plot.y);
          float dice = fract(sin(dot(floor(plot), vec2(12.99, 78.23))) * 437.5);
          vec3 crop = dice < 0.36 ? vec3(0.150, 0.205, 0.050) : dice < 0.60 ? vec3(0.335, 0.265, 0.130) : dice < 0.82 ? vec3(0.165, 0.115, 0.072) : vec3(0.225, 0.225, 0.085);
          crop *= (0.8 + 0.4 * fract(dice * 7.0)) * (0.7 + 0.6 * near.g);
          vec2 rim = (0.5 - abs(fract(plot) - 0.5)) * vec2(46.0, 24.0);
          crop = mix(crop, vec3(0.115, 0.135, 0.050), smoothstep(1.3, 0.7, min(rim.x, rim.y) + 0.8 * (near.r - 0.5)));
          land = mix(land, crop, flat_);
        }` : ''}
        float ledge = texture2D(wetNoise, vec2(vGround.x + vGround.z, vGround.y * 2.4) * 0.043).g;
        float bare = smoothstep(0.76, 0.60, level + 0.5 * (ledge - 0.5) + 0.16 * (fineNoise.r - 0.5)) * smoothstep(300.0, 120.0, away);
        land = mix(land, vec3(0.17, 0.165, 0.15) * (0.35 + 1.3 * ledge) * (0.6 + 0.8 * fineNoise.r), bare);
        diffuseColor.rgb = land;
      }
    `);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Pengerretyt pellot. crop: 0 kuiva sänki, 1 muokattu multa, 2 vihreä oras, 3 kivimuuri. uv on peltorivien suunnassa (m). */
export function createFieldMaterial(surfaces, day) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), { wetness: 0, grain: 0.3, open: true });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-field${day ? '-day' : ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute float crop;\nflat varying float vCrop;');
    shader.vertexShader = swap(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvCrop = crop;');
    shader.fragmentShader = swap(shader.fragmentShader, 'void main() {', 'flat varying float vCrop;\nvoid main() {');
    shader.fragmentShader = swap(shader.fragmentShader, '#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
      {
        float sand = texture2D(asphaltMap, vGround.zx * 0.71).r;
        vec3 straw = texture2D(litterMap, vGround.xz * 0.4).rgb;
        float soft = smoothstep(0.5, 0.15, fwidth(vRoad.x));
        float row = mix(0.5, 0.5 + 0.5 * sin(vRoad.x * 9.0 + 1.5 * fineNoise.g), soft);
        vec3 color;
        if (vCrop < 0.5) color = vec3(0.40, 0.315, 0.165) * (0.42 + 2.2 * straw.g + 0.35 * sand) * (0.78 + 0.35 * row);
        else if (vCrop < 1.5) color = vec3(0.155, 0.108, 0.070) * (0.45 + 0.8 * sand + 0.4 * fineNoise.r) * (0.45 + 0.8 * row);
        else if (vCrop < 2.5) color = mix(vec3(0.130, 0.098, 0.062), vec3(0.150, 0.225, 0.050), smoothstep(0.25, 0.7, row + 0.6 * (fineNoise.r - 0.5))) * (0.5 + 1.0 * fineNoise.g);
        else {
          vec2 block = vec2(vRoad.x / 0.46, vGround.y / 0.27) + 0.3 * (fineNoise.rg - 0.5);
          block.x += 0.5 * mod(floor(block.y), 2.0);
          float dice = fract(sin(dot(floor(block), vec2(12.99, 78.23))) * 437.5);
          vec2 joint = abs(fract(block) - 0.5);
          color = vec3(0.27, 0.255, 0.225) * (0.55 + 0.7 * dice) * (0.5 + 0.9 * sand) * (1.0 - 0.65 * max(smoothstep(0.38, 0.5, joint.x), smoothstep(0.34, 0.5, joint.y)));
          color = mix(color, vec3(0.11, 0.13, 0.045), 0.5 * smoothstep(0.52, 0.66, patches + 0.4 * (fineNoise.g - 0.5)));
        }
        diffuseColor.rgb = color * (0.85 + 0.5 * (patches - 0.35));
      }
    `);
  };
  material.customProgramCacheKey = () => key;
  return material;
}
