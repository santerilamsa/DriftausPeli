import * as THREE from 'three';
import { createRandom } from './random.js';

/** Uratekstuurin mitat: leveys tien poikki ja pituus tietä pitkin (m). */
export const RUTS = { wide: 21, long: 48 };

/** Renkaiden painamat urat: R = korkeus, G = kaltevuus poikkisuunnassa ja B = saven sävy (vaalea on kuivaa pölyä). Toistuu saumatta pitkittäin. */
export function createRutTexture(width = 512, height = 1024) {
  const random = createRandom(66);
  const [stepX, stepY] = [RUTS.wide / width, RUTS.long / height];
  const relief = new Float32Array(width * height);
  const tone = new Float32Array(width * height).fill(0.5);
  const wave = (most, size) => {
    const terms = Array.from({ length: most }, (_, k) => [k + 1, (size * (random() - 0.5) * 2) / (k + 1) ** 1.2, random() * Math.PI * 2]);
    return (t) => terms.reduce((sum, [k, a, phase]) => sum + a * Math.sin(k * t * Math.PI * 2 + phase), 0);
  };
  const dig = (middle, path, half, deep, present, pale) => {
    const lugs = random() < 0.6 ? 0.22 : 0;
    const period = Math.round(RUTS.long / (0.24 + random() * 0.12));
    for (let j = 0; j < height; j++) {
      const t = j / height;
      const strength = Math.min(Math.max(present(t) + 0.55, 0), 1);
      if (strength <= 0) continue;
      const center = middle + path(t);
      const reach = half * 2.6;
      for (let i = Math.floor((center - reach) / stepX); i <= (center + reach) / stepX; i++) {
        const off = Math.abs(i * stepX - center) / half;
        const at = j * width + (((i % width) + width) % width);
        const bed = off < 1 ? -1 + lugs * (0.5 + 0.5 * Math.sin((t * period + off * 0.6) * Math.PI * 2)) : off < 1.35 ? -1 + (off - 1) / 0.35 * 1.5 : 0.5 * Math.max(1 - (off - 1.35) / 1.2, 0);
        const blend = strength * (off < 1.35 ? 0.85 : 0.6);
        relief[at] = relief[at] * (1 - blend * (off < 1.35 ? 0.7 : 0)) + bed * deep * blend;
        if (off < 1.2) tone[at] += (pale - tone[at]) * strength * 0.6;
      }
    }
  };
  // Raskaan kaluston leveät urat kulkevat pareittain, ja niiden päällä risteilee kevyempiä jälkiä.
  for (let n = 0; n < 9; n++) {
    const [middle, path, half, deep, present, pale] = [3 + random() * (RUTS.wide - 6), wave(3, 1.3), 0.3 + random() * 0.14, 0.7 + random() * 0.3, wave(3, 0.7), 0.24 + random() * 0.3];
    for (const side of [-1, 1]) dig(middle + side * 1.45, path, half, deep, present, pale);
  }
  for (let n = 0; n < 17; n++) {
    const [middle, path, present, pale] = [2.5 + random() * (RUTS.wide - 5), wave(2, 2.6), wave(3, 1), 0.3 + random() * 0.5];
    for (const side of [-1, 1]) dig(middle + side * 0.76, path, 0.13 + random() * 0.05, 0.35 + random() * 0.3, present, pale);
  }
  const data = new Uint8Array(width * height * 4);
  const byte = (value) => Math.min(Math.max(value * 255, 0), 255);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      const slope = (relief[j * width + ((i + 1) % width)] - relief[j * width + ((i + width - 1) % width)]) / 2;
      data[at * 4] = byte(0.68 + 0.3 * relief[at]);
      data[at * 4 + 1] = byte(0.5 + 0.9 * slope);
      data[at * 4 + 2] = byte(tone[at]);
      data[at * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

const tone = (hex) => `vec3(${new THREE.Color(hex).toArray().map((c) => c.toFixed(4)).join()})`;

/**
 * Louhoksen maa. Geometrian attribuutti soil on [ruoho 0…1, kiviaineskasa 0…1, kasan sävy 0 (harmaa) … 1 (hiekka)].
 * road = true on ajopinta: silloin uv on [siirtymä keskeltä (m), matka uratekstuurin toistoina], soil [ruoho, etäisyys vallista, 0]
 * ja across tien oikea sivusuunta (x, z).
 */
export function createEarthMaterial(surfaces, { earth }, ruts, day, road = false) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xffffff }), { wetness: 0, grain: 0.3, open: true });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-quarry${road ? '-road' : ''}${day ? '-day' : ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.rutMap = { value: ruts };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 soil;\nvarying vec3 vSoil;${road ? '\nattribute vec2 across;\nvarying vec2 vAcross;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSoil = soil;${road ? '\nvAcross = across;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `varying vec3 vSoil;
        ${road ? 'varying vec2 vAcross;' : ''}
        uniform sampler2D rutMap;
        vec3 chisel;
        void main() {
      `)
      .replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
        {
          vec3 shift = diffuseColor.rgb; // valmis hienojakoinen vaihtelu
          float dist = length(vViewPosition);
          float close = smoothstep(75.0, 8.0, dist);
          vec4 vast = texture2D(wetNoise, vGround.zx * 0.0057 + 0.2);
          vec4 broad = texture2D(wetNoise, vGround.xz * 0.043);
          vec4 rough = texture2D(wetNoise, vGround.xz * 0.19);
          float pebble = texture2D(asphaltMap, vGround.xz * 0.17).r;
          float grit = texture2D(asphaltMap, vGround.zx * 0.47).r;
          float gravel = mix(0.42, 0.55 * pebble + 0.45 * grit, 0.35 + 0.65 * close);

          // Tallattu savi ja hiekka: vaaleaa pölyä koholla, tummempaa kosteaa savea painanteissa
          float dust = 0.25 + 0.75 * smoothstep(0.34, 0.66, 0.5 * broad.g + 0.35 * vast.g + 0.15 * rough.g);
          vec3 color = mix(${tone(earth.clay)}, ${tone(earth.sand)}, dust) * (0.66 + 0.9 * (gravel - 0.05)) * (0.8 + 0.4 * rough.r);
          vec3 loose = mix(${tone(earth.clay)}, ${tone(earth.stone)}, smoothstep(0.42, 0.62, 0.6 * pebble + 0.4 * rough.g)) * (0.32 + 1.5 * gravel);
          // Irtokiviä: yksittäiset vaaleat ja tummat kivet erottuvat läheltä
          float chips = texture2D(asphaltMap, vGround.zx * 0.083 + 0.3).r;
          float strewn = close * smoothstep(0.62, 0.74, chips + 0.35 * (rough.g - 0.5));
          ${road ? /* glsl */ `
          float edge = vSoil.y + 1.1 * (broad.r - 0.5) + 0.9 * (rough.g - 0.5);
          float worn = 1.0 - smoothstep(-1.7, 0.15, edge);
          vec3 rut = texture2D(rutMap, vec2(vRoad.x / ${RUTS.wide.toFixed(1)} + 0.5, vRoad.y)).rgb;
          vec3 other = texture2D(rutMap, vec2(-vRoad.x / ${(RUTS.wide * 1.31).toFixed(2)} + 0.13, vRoad.y * 2.0 + 0.31)).rgb;
          float swap = smoothstep(0.38, 0.62, patches + 0.2 * (broad.g - 0.5));
          rut = mix(rut, vec3(other.r, 1.0 - other.g, other.b), 0.75 * swap);
          float deep = (0.68 - rut.r) * worn;
          vec3 packed = mix(${tone(earth.clay)}, ${tone(earth.dust)}, smoothstep(0.2, 0.75, 0.62 * rut.b + 0.5 * dust)) * (0.76 + 0.62 * gravel) * (0.86 + 0.28 * rough.r);
          color = mix(loose, packed, worn);
          color *= 1.0 - 0.85 * max(deep, 0.0) + 0.9 * max(-deep, 0.0);
          color = mix(color, ${tone(earth.stone)} * (0.5 + 0.9 * grit), 0.6 * strewn * (1.15 - worn * (0.5 + 1.2 * max(deep, 0.0))));
          chisel = vec3(-vAcross.x, 0.0, -vAcross.y) * (rut.g - 0.5) * 3.4 * worn * smoothstep(120.0, 25.0, dist);
          chisel += (rough.gba - 0.5) * 0.35 + (texture2D(asphaltMap, vGround.xz * 0.31).gbr - 0.5) * vec3(0.8, 0.0, 0.8) * close * (1.1 - 0.5 * worn);
          ` : /* glsl */ `
          vec3 outward = inverseTransformDirection(normalize(vNormal), viewMatrix);
          float level = smoothstep(0.60, 0.86, outward.y + 0.16 * (rough.g - 0.5));
          vec2 wall = vec2(abs(outward.x) > abs(outward.z) ? vGround.z : vGround.x, vGround.y);
          // Pohjan yli kulkee koneiden jälkiä pitkinä kaarina.
          vec2 drive = vGround.xz + 9.0 * (vast.rg - 0.5);
          vec3 trace = texture2D(rutMap, vec2(drive.y / 23.0, drive.x / 61.0)).rgb;
          float driven = (1.0 - vSoil.y) * level * smoothstep(0.42, 0.56, vast.b + 0.3 * (broad.b - 0.5) + 0.06);
          color = mix(color, loose, 0.55 * smoothstep(0.5, 0.64, broad.a));
          color *= 1.0 + driven * (1.5 * (trace.r - 0.68) + 0.35 * (trace.b - 0.5));

          color = mix(color, ${tone(earth.stone)} * (0.45 + 0.9 * grit), 0.7 * strewn);

          // Leikattu seinämä: vaakasuoria hiekka- ja savikerroksia, sateen uurteita ja juurelle valunutta hiekkaa
          float bed = vGround.y + 2.6 * (vast.g - 0.5) + 1.1 * (texture2D(wetNoise, vec2(wall.x * 0.021, 0.3)).g - 0.5);
          float strata = texture2D(wetNoise, vec2(wall.x * 0.0021, bed * 0.071)).g;
          float seams = texture2D(wetNoise, vec2(wall.x * 0.011, bed * 0.33)).r;
          float runs = texture2D(wetNoise, wall * vec2(0.19, 0.017)).r;
          float crumbs = texture2D(wetNoise, wall * vec2(0.53, 0.41)).r;
          vec3 cliff = mix(${tone(earth.ochre)}, ${tone(earth.pale)}, smoothstep(0.36, 0.62, strata + 0.16 * (seams - 0.5)));
          cliff = mix(cliff, ${tone(earth.grey)}, 0.7 * smoothstep(0.57, 0.66, texture2D(wetNoise, vec2(0.5, bed * 0.047)).g));
          cliff *= (0.74 + 0.4 * seams) * (0.74 + 0.48 * runs) * (0.58 + 0.8 * crumbs);
          cliff *= 0.62 + 0.76 * texture2D(wetNoise, wall * vec2(0.031, 0.026) + 0.6).g;
          cliff *= 0.68 + 0.42 * smoothstep(0.36, 0.56, texture2D(wetNoise, vec2(wall.x * 0.058 + 0.02 * seams, wall.y * 0.009)).g);
          color = mix(cliff, color, level);

          // Kiviaineskasat: harmaata mursketta tai vaaleaa hiekkaa, joka on vierinyt rinnettä alas
          vec3 rock = mix(${tone(earth.crushed)}, ${tone(earth.sand)}, vSoil.z);
          rock *= mix(0.38 + 1.5 * gravel, 0.72 + 0.62 * gravel, vSoil.z) * (0.72 + 0.56 * runs) * (0.84 + 0.32 * rough.r);
          color = mix(color, rock, smoothstep(0.25, 0.75, vSoil.y + 0.5 * (rough.g - 0.5)));

          // Ruoho kasvaa siellä, missä maata ei ole kaivettu.
          float green = smoothstep(0.42, 0.62, vSoil.x + 0.75 * (rough.g - 0.5) + 0.5 * (broad.g - 0.5)) * smoothstep(0.55, 0.8, outward.y);
          vec3 leaf = texture2D(litterMap, vGround.xz * 0.23).rgb;
          vec3 turf = mix(${tone(earth.turf)}, ${tone(earth.dry)}, smoothstep(0.36, 0.64, 0.5 * broad.r + 0.5 * vast.b)) * (0.35 + 3.0 * leaf.g) * (0.75 + 0.5 * rough.r);
          color = mix(color, turf, green);
          chisel = ((rough.gba - 0.5) * (0.55 - 0.3 * green) + (texture2D(asphaltMap, vGround.xz * 0.31).gbr - 0.5) * vec3(0.9, 0.0, 0.9) * close * (1.0 - 0.7 * green)) * (0.2 + 0.8 * level);
          chisel.xz += (1.0 - level) * (vec2(0.35 * runs + 0.65 * rough.b, crumbs) - 0.5) * 1.3;
          chisel.z -= driven * (trace.g - 0.5) * 2.4;
          `}
          diffuseColor.rgb = color * shift;
        }
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(chisel, 0.0)).xyz);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Louhittu kivi ja maakivet: rosoinen, halkeillut pinta. moss kasvattaa päälle sammalta ja jäkälää. */
export function createStoneMaterial(noiseMap, color, moss = false) {
  const material = new THREE.MeshLambertMaterial({ color });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stoneNoise = { value: noiseMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone;\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = (instanceMatrix * vec4(position, 1.0)).xyz;\nvFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D stoneNoise;\nvarying vec3 vStone;\nvarying vec3 vFace;\nvec3 dents;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 side = abs(vFace);
        vec2 at = side.y > max(side.x, side.z) ? vStone.xz : side.x > side.z ? vStone.zy : vStone.xy;
        vec4 broad = texture2D(stoneNoise, at * 0.23);
        vec4 rough = texture2D(stoneNoise, at * 0.97);
        vec4 fine = texture2D(stoneNoise, at * 3.7);
        diffuseColor.rgb *= (0.42 + 0.5 * broad.g + 0.42 * rough.r + 0.38 * fine.r) * mix(vec3(1.06, 1.0, 0.9), vec3(0.94, 0.99, 1.06), broad.r);
        diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.035, abs(broad.g - 0.5 + 0.12 * (rough.g - 0.5))));
        dents = (rough.gba - 0.5) * 1.1 + (fine.gba - 0.5) * 0.8;
        ${moss ? /* glsl */ `
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.27) * (0.6 + 0.7 * fine.r), 0.7 * smoothstep(0.56, 0.68, rough.g + 0.3 * (fine.g - 0.5)));
        float grown = smoothstep(0.75, 1.1, vFace.y + 1.5 * (broad.g - 0.5) + 0.7 * (rough.r - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.105, 0.03) * (0.5 + 1.0 * fine.r), 0.85 * grown);` : ''}
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(dents, 0.0)).xyz * 0.75);');
  };
  material.customProgramCacheKey = () => `quarry-stone-${moss}`;
  return material;
}

/** Pölyiset työkoneet: maali on kulunut, ja vaakapinnoilla ja alaosissa on louhoksen pölyä. Mallin oma valo on attribuutissa glow, ja dusty 0…1 on pölyn määrä. */
export function createMachineMaterial(noiseMap, { earth }, dusty = 1) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grime = { value: noiseMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 glow;\nvarying vec3 vGlow;\nvarying vec3 vSpot;\nvarying float vUpward;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvSpot = position;\nvUpward = normal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;\nvarying vec3 vSpot;\nvarying float vUpward;\nuniform sampler2D grime;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float along = vSpot.x + vSpot.z;
        vec4 spots = texture2D(grime, vec2(along * 0.23, vSpot.y * 0.31 + vSpot.x * 0.11));
        float runs = texture2D(grime, vec2(along * 0.7, vSpot.y * 0.06)).r;
        diffuseColor.rgb *= (0.6 + 0.55 * spots.r) * (0.72 + 0.5 * runs);
        float dirt = 0.62 * smoothstep(2.6, 0.2, vSpot.y + 1.8 * (spots.g - 0.5)) + 0.75 * smoothstep(0.4, 0.95, vUpward) + 0.4 * (spots.g - 0.42);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${tone(earth.dust)} * (0.55 + 0.6 * spots.r), clamp(dirt, 0.0, 0.8) * step(max(vGlow.r, vGlow.b), 0.9)${dusty === 1 ? '' : ` * ${dusty.toFixed(2)}`});
      `);
  };
  material.customProgramCacheKey = () => `quarry-machine${dusty === 1 ? '' : `-${dusty}`}`;
  return material;
}

