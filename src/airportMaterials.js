import * as THREE from 'three';
import { createRandom } from './random.js';

const { PI } = Math;
const SIZE = 2048;
const ROW = SIZE / 4;
/** Keksityt lentoyhtiöt: nimi, pääväri (moottorit, siivenkärjet) ja korostus. */
export const LIVERIES = [
  { name: 'POHJATUULI', main: '#123f78', accent: '#3aa0d8' },
  { name: 'SUVILENTO', main: '#c8401c', accent: '#e8a020' },
  { name: 'HALLA AIR', main: '#17635c', accent: '#9ccfc0' },
];
/** Rullausteiden opasteet: [teksti, tausta, väri]. */
const SIGNS = [['27', '#a81a12', '#ffffff'], ['09', '#a81a12', '#ffffff'], ['A  27', '#a81a12', '#ffffff'], ['B', '#16181a', '#f2c21c'], ['C  ←', '#f0bc18', '#14161a'], ['APRON →', '#f0bc18', '#14161a'], ['A', '#16181a', '#f2c21c'], ['D  →', '#f0bc18', '#14161a']];

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

/** Koneen kyljen kuviointi vasemmalta (nokka) oikealle. Korkeus v kulkee selästä (0) vatsaan (256). */
function drawSide(ctx, { main, accent }, n) {
  const x = (u) => u * SIZE;
  const wave = (points, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const [a, b, c, d, e, f] of points.slice(1)) ctx.bezierCurveTo(a, b, c, d, e, f);
    ctx.closePath();
    ctx.fill();
  };
  // Vatsa on vaaleanharmaa, ja jokaisella yhtiöllä on oma pyrstökuvionsa.
  ctx.fillStyle = '#b9bec4';
  ctx.fillRect(0, 186, SIZE, 72);
  if (n === 0) {
    wave([[x(0.6), 258], [x(0.68), 200, x(0.72), 70, x(0.83), -2], [x(0.9), -2, x(1), -2, x(1), -2], [x(1), 100, x(1), 258, x(1), 258]], main);
    wave([[x(0.56), 258], [x(0.655), 200, x(0.69), 70, x(0.80), -2], [x(0.81), -2, x(0.815), -2, x(0.82), -2], [x(0.71), 70, x(0.67), 200, x(0.585), 258]], accent);
  } else if (n === 1) {
    wave([[0, 190], [x(0.2), 160, x(0.6), 184, x(1), 60], [x(1), 90, x(1), 100, x(1), 104], [x(0.6), 206, x(0.2), 184, 0, 204]], main);
    wave([[x(0.3), 186], [x(0.6), 190, x(0.8), 150, x(1), 110], [x(1), 130, x(1), 140, x(1), 142], [x(0.8), 172, x(0.6), 206, x(0.3), 200]], accent);
  } else {
    ctx.fillStyle = main;
    ctx.fillRect(0, 176, SIZE, 82);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 167, SIZE, 5);
    wave([[x(0.72), 180], [x(0.8), 150, x(0.84), 60, x(0.88), -2], [x(0.92), -2, x(1), -2, x(1), -2], [x(1), 100, x(1), 180, x(1), 180]], main);
  }
  // Levysaumat
  ctx.strokeStyle = 'rgba(40,48,58,0.17)';
  ctx.lineWidth = 1.4;
  for (const u of [0.052, 0.1, 0.2, 0.3, 0.41, 0.52, 0.62, 0.7, 0.78, 0.85, 0.91, 0.96]) {
    ctx.beginPath();
    ctx.moveTo(x(u), 0);
    ctx.lineTo(x(u), 256);
    ctx.stroke();
  }
  for (const v of [46, 98, 164, 212]) {
    ctx.beginPath();
    ctx.moveTo(x(0.05), v);
    ctx.lineTo(x(0.95), v);
    ctx.stroke();
  }
  // Ovet, varauloskäynnit ja tavaratilan luukut
  ctx.strokeStyle = 'rgba(28,34,42,0.62)';
  ctx.lineWidth = 2.6;
  for (const [u, top, wide, tall] of [[0.112, 100, 0.024, 62], [0.822, 100, 0.021, 58], [0.44, 104, 0.014, 34], [0.47, 104, 0.014, 34], [0.24, 190, 0.034, 40], [0.66, 190, 0.034, 40]]) {
    ctx.beginPath();
    ctx.roundRect(x(u), top, x(wide), tall, 7);
    ctx.stroke();
  }
  // Lika valuu luukuista ja saumoista taaksepäin.
  const random = createRandom(410 + n);
  for (let k = 0; k < 130; k++) {
    const [u, v] = [0.06 + random() * 0.86, 120 + random() * 130];
    const streak = ctx.createLinearGradient(x(u), 0, x(u) + 90, 0);
    streak.addColorStop(0, `rgba(66,62,54,${0.04 + random() * 0.1})`);
    streak.addColorStop(1, 'rgba(66,62,54,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(x(u), v, 90, 1 + random() * 3);
  }
}

/** Yhtiön nimi ja koneen tunnus. from ja mark ovat tekstien vasemmat reunat kuvapisteinä. */
function drawNames(ctx, { name, main }, n, from, mark, align) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.fillStyle = main;
  ctx.font = `italic 700 ${n === 2 ? 64 : 60}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText(name, from, 76);
  ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = n === 1 ? '#3a3f46' : '#ffffff';
  ctx.fillText(['LN-PTA', 'LN-SVK', 'LN-HLA'][n], mark, 150);
}

/** Kylkien ja sivuperäsinten maalaukset samassa kuvassa: kolme riviä kylkiä (oikea ylhäällä, vasen alhaalla) ja alin rivi peräsimiä. */
export const createLiveryTexture = () => canvasTexture(SIZE, SIZE, (ctx) => {
  LIVERIES.forEach((livery, n) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, n * ROW, SIZE, ROW);
    ctx.clip();
    ctx.translate(0, n * ROW);
    ctx.fillStyle = '#f1f3f4';
    ctx.fillRect(0, 0, SIZE, ROW);
    drawSide(ctx, livery, n);
    drawNames(ctx, livery, n, SIZE * 0.185, SIZE * 0.8, 'left');
    // Vasen kylki luetaan alhaalta ylös ja nokka on oikealla: sama kuva puolen kierroksen verran käännettynä ja teksti peilattuna takaisin.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, ROW / 2, SIZE, ROW / 2);
    ctx.clip();
    ctx.translate(0, ROW);
    ctx.scale(1, -1);
    drawSide(ctx, livery, n);
    ctx.restore();
    ctx.save();
    ctx.translate(SIZE, ROW);
    ctx.rotate(PI);
    drawNames(ctx, livery, n, SIZE * 0.815, SIZE * 0.2, 'right');
    ctx.restore();
    ctx.restore();

    // Sivuperäsin: johtoreuna vasemmalla ja kärki ylhäällä
    ctx.save();
    ctx.translate(n * ROW, 3 * ROW);
    ctx.beginPath();
    ctx.rect(0, 0, ROW, ROW);
    ctx.clip();
    ctx.fillStyle = n === 1 ? '#f1f3f4' : livery.main;
    ctx.fillRect(0, 0, ROW, ROW);
    if (n === 0) {
      ctx.strokeStyle = livery.accent;
      ctx.lineCap = 'round';
      for (const [k, wide] of [[0, 26], [1, 18], [2, 11]]) {
        ctx.lineWidth = wide;
        ctx.beginPath();
        ctx.arc(210 + k * 40, 330 - k * 34, 150 - k * 20, PI * 1.12, PI * 1.72);
        ctx.stroke();
      }
    } else if (n === 1) {
      ctx.fillStyle = livery.main;
      ctx.beginPath();
      ctx.moveTo(0, 512);
      ctx.lineTo(512, 60);
      ctx.lineTo(512, 512);
      ctx.fill();
      ctx.fillStyle = livery.accent;
      ctx.beginPath();
      ctx.arc(318, 214, 58, 0, PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#eef6f3';
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) { // hallakide
        ctx.save();
        ctx.translate(290, 236);
        ctx.rotate((k * PI) / 3);
        for (const [a, b, c, d] of [[0, 0, 0, -96], [0, -58, 26, -84], [0, -58, -26, -84]]) {
          ctx.beginPath();
          ctx.moveTo(a, b);
          ctx.lineTo(c, d);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // Peräsimen saranalinja
    ctx.strokeStyle = 'rgba(20,24,30,0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(330, 480);
    ctx.lineTo(470, 20);
    ctx.stroke();
    ctx.restore();
  });
});

const glsl = (color) => `vec3(${new THREE.Color(color).toArray().map((value) => value.toFixed(4)).join()})`;

/** Taivaan heijastus ja auringon kiilto: tau on pinnan peilimäisyys ja base heijastus kohtisuoraan. */
const reflection = ({ fog, sky: { zenith }, sun }) => /* glsl */ `
  vec3 skyBounce(vec3 surface, float base, float gloss) {
    vec3 toEye = normalize(vViewPosition);
    vec3 bounce = inverseTransformDirection(reflect(-toEye, surface), viewMatrix);
    float fresnel = base + (1.0 - base) * pow(1.0 - clamp(dot(surface, toEye), 0.0, 1.0), 5.0);
    ${sun ? /* glsl */ `
    vec3 above = mix(${glsl(fog)}, ${glsl(zenith)}, 1.0 - exp(-max(bounce.y, 0.0) * 3.2));
    vec3 below = vec3(0.17, 0.165, 0.155);
    // Metsänreuna näkyy heijastuksessa tummana viivana taivaanrannassa.
    float tree = smoothstep(0.05, 0.02, abs(bounce.y - 0.012));
    vec3 seen = mix(below, above, smoothstep(-0.03, 0.03, bounce.y)) * (1.0 - 0.7 * tree);
    float spark = pow(max(dot(bounce, normalize(vec3(${sun.from.join()}))), 0.0), mix(60.0, 900.0, gloss)) * mix(1.4, 14.0, gloss);
    return fresnel * (seen + spark * step(0.0, dot(inverseTransformDirection(surface, viewMatrix), vec3(${sun.from.join()}))));` : /* glsl */ `
    // Yöllä pinnassa näkyvät asematason valonheittimet ja kentän valorivit.
    float row = smoothstep(0.03, 0.0, abs(bounce.y - 0.05)) * smoothstep(0.35, 0.95, sin(bounce.x * 31.0) * sin(bounce.z * 27.0));
    return fresnel * (vec3(0.022, 0.026, 0.036) * smoothstep(-0.2, 0.3, bounce.y) + row * vec3(1.6, 1.4, 1.1));`}
  }
`;

/** Lentokoneiden pinta. Kopion lentoyhtiö tulee attribuutista livery. */
export function createCraftMaterial(texture, theme) {
  const lit = !theme.sun;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.liveries = { value: texture };
    shader.uniforms.mains = { value: LIVERIES.map(({ main }) => new THREE.Color(main)) };
    shader.uniforms.accents = { value: LIVERIES.map(({ accent }) => new THREE.Color(accent)) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 glow;
        attribute vec2 paintwork;
        attribute float livery;
        uniform vec3 mains[3];
        uniform vec3 accents[3];
        varying vec3 vGlow;
        varying vec3 vSpot;
        varying vec2 vSheet;
        varying vec2 vSkin;
        varying float vLivery;`)
      .replace('#include <color_vertex>', /* glsl */ `#include <color_vertex>
        int airline = int(livery + 0.5);
        if (paintwork.y > 1.5) vColor.rgb *= accents[airline];
        else if (paintwork.y > 0.5) vColor.rgb *= mains[airline];
        vGlow = glow;
        vSpot = position;
        vSheet = paintwork;
        vSkin = uv;
        vLivery = livery;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D liveries;
        varying vec3 vGlow;
        varying vec3 vSpot;
        varying vec2 vSheet;
        varying vec2 vSkin;
        varying float vLivery;
        float pane;`)
      .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>\n${reflection(theme)}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        pane = 0.0;
        vec3 shine = vec3(0.0);
        if (vSheet.x > 0.5) {
          bool fin = vSheet.x > 1.5;
          vec2 skin = clamp(vSkin, 0.002, 0.998);
          vec2 at = fin ? vec2((skin.x + vLivery) / 4.0, (4.0 - skin.y) / 4.0) : vec2(skin.x, (skin.y + vLivery) / 4.0);
          diffuseColor.rgb *= textureGrad(liveries, at, dFdx(vSkin) * (fin ? vec2(0.25, -0.25) : vec2(1.0, 0.25)), dFdy(vSkin) * (fin ? vec2(0.25, -0.25) : vec2(1.0, 0.25))).rgb;
          if (!fin) {
            // Matkustamon ikkunat: pyöristetyt aukot, joiden väli on puoli metriä.
            float side = abs(skin.y - 0.5);
            vec2 cell = vec2(skin.x * 72.0, 0.0);
            float number = floor(cell.x);
            vec2 local = vec2((fract(cell.x) - 0.5) * 0.51, (side - 0.268) * 12.4);
            vec2 corner = abs(local) - vec2(0.115, 0.165) + 0.09;
            float d = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - 0.09;
            float soft = max(fwidth(vSkin.x) * 37.0, 0.004);
            float row = step(0.148, skin.x) * step(skin.x, 0.812) * step(0.004, abs(skin.x - 0.4575));
            float seen = clamp(0.5 - d / soft, 0.0, 1.0) * row;
            pane = mix(seen, 0.33 * row * smoothstep(0.24, 0.12, abs(local.y)), smoothstep(0.12, 0.5, soft));
            float rim = clamp(0.5 - (d - 0.035) / soft, 0.0, 1.0) * row;
            diffuseColor.rgb *= 1.0 - 0.28 * (rim - seen) * step(soft, 0.2);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.015, 0.019), pane);
            ${lit ? /* glsl */ `
            float on = step(0.34, fract(sin(number * 12.9 + vLivery * 41.0 + step(0.5, skin.y) * 7.0) * 437.5));
            shine = vec3(1.0, 0.74, 0.42) * pane * mix(on, 0.62, smoothstep(0.1, 0.4, soft)) * (0.75 + 0.5 * smoothstep(0.1, -0.16, local.y));` : ''}
          }
        } else {
          // Siiven paneelisaumat
          vec2 seam = abs(fract(vSpot.xz * vec2(0.42, 0.75)) - 0.5) / vec2(0.42, 0.75);
          float far = max(fwidth(vSpot.x), fwidth(vSpot.z));
          diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.02 + far, 0.0, min(0.5 / 0.42 - seam.x, 0.5 / 0.75 - seam.y)) * smoothstep(0.1, 0.02, far) * step(0.6, abs(vColor.r));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow + shine;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          float light = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float glassy = max(pane, step(light, 0.012));
          outgoingLight += skyBounce(normal, mix(0.035, 0.07, glassy), mix(0.45, 1.0, glassy)) * mix(0.75, 1.0, glassy) * step(0.008, light + glassy);
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `airport-craft-${lit}`;
  return material;
}

/** Rakennusten, ajoneuvojen ja esteiden pinta. CLAD (airportModels.js) valitsee pellin, betonin tai lasin. retro heijastaa ajovaloja. */
export function createBuildMaterial(noise, theme, retro = 0) {
  const lit = !theme.sun;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  if (retro) material.userData.retro = retro;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grime = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 glow;\nattribute vec2 paintwork;\nvarying vec3 vGlow;\nvarying vec3 vSpot;\nvarying vec3 vFace;\nvarying float vClad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvSpot = position;\nvFace = normal;\nvClad = paintwork.x;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grime;\nvarying vec3 vGlow;\nvarying vec3 vSpot;\nvarying vec3 vFace;\nvarying float vClad;')
      .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>\n${reflection(theme)}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float clad = floor(vClad + 0.5);
        vec3 face = abs(vFace);
        float along = face.z > face.x ? vSpot.x : vSpot.z;
        float wideness = max(fwidth(along), 0.0005);
        vec4 spots = texture2D(grime, vec2(along * 0.071 + vSpot.y * 0.013, vSpot.y * 0.093 + 0.3 * face.y * vSpot.x));
        float runs = texture2D(grime, vec2(along * 0.47, vSpot.y * 0.035)).r;
        vec3 inner = vec3(0.0);
        float gloss = 0.0;
        float relief = 0.0;
        diffuseColor.rgb *= clad == 0.0 ? 0.92 + 0.12 * spots.r : (0.80 + 0.28 * spots.r) * (0.84 + 0.3 * runs);
        if (clad == 1.0) {
          // Pystyurat: pellin poimu näkyy läheltä muotona ja kaukaa tasaisena sävynä.
          float fold = along * 3.4;
          float clear = smoothstep(0.32, 0.06, wideness * 3.4);
          relief = cos(fold * 6.2832) * 0.42 * clear;
          diffuseColor.rgb *= 1.0 - 0.30 * smoothstep(0.55, 1.0, cos(fold * 6.2832)) * clear;
          float sheets = smoothstep(0.03 + wideness, 0.0, abs(fract(vSpot.y / 3.6 + 0.02) - 0.02) * 3.6);
          diffuseColor.rgb *= (1.0 - 0.22 * sheets) * (0.93 + 0.12 * fract(sin(floor(along / 1.05) * 71.7) * 437.5));
          diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.0, 1.8, vSpot.y + 1.2 * (runs - 0.5));
          gloss = 0.03;
        } else if (clad == 2.0) {
          // Terminaalin lasin takana on kaksi kerrosta: valot katossa, tolpat, penkit ja matkustajien hahmot.
          vec3 toward = normalize(vSpot - eyeSpot);
          float upper = step(4.85, vSpot.y);
          vec2 pane = vec2(vSpot.x / 2.0, vSpot.y);
          float depth = 7.0;
          vec3 hit = vSpot + toward * (depth / max(abs(toward.z), 0.12));
          float base = upper > 0.5 ? 5.1 : 0.1;
          float top = upper > 0.5 ? 11.2 : 4.5;
          float wall = clamp((hit.y - base) / (top - base), 0.0, 1.0);
          float bay = floor(hit.x / 9.0);
          float dice = fract(sin(bay * 12.99 + upper * 7.7) * 437.5);
          float open = mix(step(0.45, dice), 1.0, upper);
          vec3 room = mix(vec3(0.50, 0.35, 0.2), vec3(0.80, 0.68, 0.5), wall) * (0.55 + 0.5 * dice);
          room *= 1.0 - 0.55 * smoothstep(0.35, 0.0, abs(fract(hit.x / 9.0) - 0.5) * 9.0 - 0.1);
          // Kattovalot perspektiivissä
          vec3 lid = vSpot + toward * ((top - vSpot.y) / max(toward.y, 0.02));
          float ceiling = step(top, hit.y);
          float tubes = smoothstep(0.32, 0.2, abs(fract(lid.x / 3.0) - 0.5)) * smoothstep(0.42, 0.3, abs(fract(lid.z / 2.4) - 0.5));
          room = mix(room, vec3(0.42, 0.38, 0.32) + tubes * vec3(1.7, 1.55, 1.25), ceiling);
          vec3 floorHit = vSpot + toward * ((base - vSpot.y) / min(toward.y, -0.02));
          room = mix(room, vec3(0.26, 0.21, 0.15) * (0.8 + 0.4 * texture2D(grime, floorHit.xz * 0.1).r), step(hit.y, base));
          // Hahmot lasin lähellä
          float person = floor(vSpot.x / 1.3);
          float luck = fract(sin(person * 78.23 + upper * 3.1) * 437.5);
          vec2 body = vec2((fract(vSpot.x / 1.3) - 0.5) * 1.3 + (luck - 0.5) * 0.5, vSpot.y - base - (upper > 0.5 ? 0.0 : 0.9));
          float figure = max(smoothstep(0.25, 0.2, length((body - vec2(0.0, 0.85)) * vec2(1.0, 0.31))), smoothstep(0.15, 0.11, length(body - vec2(0.0, 1.66))));
          room *= 1.0 - 0.85 * figure * step(0.66, luck) * upper;
          inner = room * open * ${lit ? '0.95' : '0.04'};
          float frame = min(abs(fract(pane.x) - 0.5) * 2.0, 1.0);
          float bars = smoothstep(1.0 - 0.05 - wideness, 1.0, frame);
          diffuseColor.rgb = mix(vec3(0.012, 0.016, 0.02), vec3(0.45, 0.47, 0.48), bars);
          inner *= 1.0 - bars;
          gloss = 0.09 * (1.0 - bars);
        } else if (clad == 3.0) {
          vec2 joint = abs(fract(vec2(along / 3.2, vSpot.y / 2.6)) - 0.5) * vec2(3.2, 2.6);
          float line = max(smoothstep(1.6 - 0.02 - wideness, 1.6, joint.x), smoothstep(1.3 - 0.02 - wideness, 1.3, joint.y)) * step(face.y, 0.5) * step(3.0, vSpot.y + 2.0);
          diffuseColor.rgb *= (1.0 - 0.3 * line) * (0.72 + 0.5 * spots.g);
          diffuseColor.rgb *= mix(1.0, 0.74 + 0.4 * texture2D(grime, vSpot.xz * 0.11).r, face.y);
        } else if (clad == 4.0) {
          float seam = abs(fract(vSpot.z / 0.62) - 0.5) * 0.62;
          float thin = max(fwidth(vSpot.z), 0.0005);
          diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.31 - 0.03 - thin, 0.31, seam) * smoothstep(0.3, 0.08, thin);
          diffuseColor.rgb *= 0.74 + 0.5 * texture2D(grime, vec2(vSpot.z * 0.5, vSpot.x * 0.02)).r;
          gloss = 0.03;
        } else if (clad == 5.0) {
          gloss = 0.085;
        } else {
          gloss = 0.03;
          float dirt = 0.4 * smoothstep(0.9, 0.1, vSpot.y + 0.8 * (spots.g - 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.095), dirt * step(max(vGlow.r, vGlow.b), 0.05));
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if (relief != 0.0) normal = normalize(normal + relief * (viewMatrix * vec4(face.z > face.x ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += inner;
        // Valaistun hallin sisäpinta saa oman värinsä, lamppu hohtaa sellaisenaan.
        totalEmissiveRadiance += vGlow * (max(vGlow.r, vGlow.b) < 0.4 && clad != 5.0 && clad != 0.0 ? 0.4 + 2.0 * diffuseColor.rgb : vec3(1.0));`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (gloss > 0.0) outgoingLight += skyBounce(normal, gloss, gloss > 0.05 ? 1.0 : 0.25) * (gloss > 0.05 ? 1.0 : 0.4);
        #include <opaque_fragment>`);
    // Terminaalin sisätila tarvitsee katsojan paikan mallin omissa koordinaateissa.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nflat varying vec3 eyeSpot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        eyeSpot = vec3(0.0);
        if (abs(paintwork.x - 2.0) < 0.5) eyeSpot = (inverse(modelMatrix * instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec3 eyeSpot;');
  };
  material.customProgramCacheKey = () => `airport-build-${lit}-${retro}`;
  return material;
}

/** Opastekilpien kuvat päällekkäin: kuva n on rivillä n. */
export const createSignTexture = () => canvasTexture(512, 128 * SIGNS.length, (ctx) => {
  SIGNS.forEach(([text, ground, ink], n) => {
    ctx.fillStyle = ground;
    ctx.fillRect(0, n * 128, 512, 128);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    if (ground !== '#a81a12') ctx.strokeRect(12, n * 128 + 12, 488, 104);
    ctx.fillStyle = ink;
    ctx.font = '700 88px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, n * 128 + 68);
  });
});
/** Kilven pinta (3 × 0,8 m, etupuoli +z). Yöllä kilpi hohtaa sisältä. */
export function createSignFaces(signs, lit) {
  const map = createSignTexture();
  const parts = signs.map(({ x, z, turn, image }) => {
    const plane = new THREE.PlaneGeometry(3.0, 0.8);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (image + 0.01 + (1 - uv.getY(i)) * 0.98) / SIGNS.length);
    return plane.translate(0, 0.78, 0.135).rotateY(turn).translate(x, 0, z);
  });
  return { parts, material: new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: lit ? 0xe8e0d0 : 0x000000 }) };
}
