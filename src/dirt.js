import * as THREE from 'three';
import { detailShare } from './detail.js';
import { CLOD_TILE, PRINT_TILE, createClodRelief, createPrintRelief } from './dirtTextures.js';

const tone = (hex) => `vec3(${new THREE.Color(hex).toArray().map((c) => c.toFixed(4)).join()})`;

/** Mullan yhteiset osat: rata ja pyörän jäljet saavat samat sävyt samasta kosteudesta. */
const dirtTones = (earth) => /* glsl */ `
  /** Saven väri: damp 0 on auringon kuivaama kuori ja 1 kasteltu maa. */
  vec3 clayTone(float damp) {
    vec3 color = mix(${tone(earth.dry)}, ${tone(earth.clay)}, smoothstep(0.08, 0.46, damp));
    return mix(color, ${tone(earth.wet)}, smoothstep(0.50, 0.92, damp));
  }
  float dampAt(float wet, float dig, float vast, vec4 broad) {
    return clamp(0.26 + 0.62 * wet + 0.42 * dig + 0.95 * (vast - 0.5) + 0.85 * (broad.g - 0.5), 0.0, 1.0);
  }
`;

/** Mastojen varjot: paikallaan pysyvät kartasta ja ajoneuvon oma sen varjokuvasta, joka on kuvattu lähimmän maston suunnasta. */
const LAMP_SHADOWS = /* glsl */ `
  {
    float dark = 0.86 * texture2D(lampShade, (vGround.xz - lampShadeArea.xy) * lampShadeArea.z).r;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if (lampCast > 0.01 && dot(vViewPosition, vViewPosition) < 170.0) {
        DirectionalLightShadow cast_ = directionalLightShadows[0];
        dark = max(dark, lampCast * (1.0 - getShadow(directionalShadowMap[0], cast_.shadowMapSize, cast_.shadowIntensity, cast_.shadowBias, cast_.shadowRadius, vDirectionalShadowCoord[0])));
      }
    #endif
    reflectedLight.directDiffuse *= 1.0 - dark;
  }
`;

/**
 * Motocrossradan maa. Geometrian attribuutit: trail = [matka keskilinjasta (m), matka lähdöstä (m, sovitettu jälkien
 * kuvaan)], way = radan oikea sivusuunta (x, z) ja soil = [hiekka, kosteus, uran syvyys (-1…1, plus on syvällä), nurmi],
 * kaikki 0…1. Maastossa radan ulkopuolella trail.x on suuri.
 *
 * lampShade on mastojen varjokartta yölle (motoAir.js).
 * Palauttaa radan materiaalin ja saman maan sävyisen materiaalin pyörän jäljille (trackRibbon.js).
 */
export function createDirt(surfaces, { earth, fog }, day, lampShade = null) {
  const [clods, prints] = [createClodRelief(), createPrintRelief()];
  [clods.anisotropy, prints.anisotropy] = [2, 4]; // muruissa kulman ero ei näy, ja haku kevenee
  const uniforms = {
    clodMap: { value: clods },
    printMap: { value: prints },
    dirtSky: { value: new THREE.Color(fog).multiplyScalar(day ? 0.85 : 2.2) },
    dirtDetail: { value: 1 },
    ...(lampShade && { lampShade: { value: lampShade.map }, lampShadeArea: { value: lampShade.area }, lampCast: lampShade.cast }),
  };
  const declare = /* glsl */ `
    uniform sampler2D clodMap;
    uniform sampler2D printMap;
    uniform vec3 dirtSky;
    uniform float dirtDetail;
    varying vec2 vWay;
    ${lampShade ? 'uniform sampler2D lampShade;\n    uniform vec3 lampShadeArea;\n    uniform float lampCast;' : ''}
    float dirtGloss;
    vec3 dirtSlope;
    ${dirtTones(earth)}
  `;
  const bend = '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(normalize(inverseTransformDirection(normal, viewMatrix) - dirtSlope), 0.0)).xyz);';
  /** Märkä savi peilaa taivaan loivassa kulmassa ja auringon kiiltona. */
  const shine = /* glsl */ `
    if (dirtGloss > 0.01) {
      vec3 toEye = normalize(vViewPosition);
      // Kaukana pinnan pienet muodot sulautuvat, joten kiilto lasketaan tasaisemmasta pinnasta eikä kimalla.
      float calm = smoothstep(4.0, 26.0, length(vViewPosition));
      vec3 sheen = normalize(mix(normal, normalize(vNormal), 0.35 + 0.6 * calm));
      float skim = pow(1.0 - clamp(dot(sheen, toEye), 0.0, 1.0), 4.0);
      outgoingLight += dirtSky * dirtGloss * (0.02 + 0.40 * skim);
${day ? `
      vec3 half_ = normalize(toEye + directionalLights[0].direction);
      outgoingLight += directionalLights[0].color * dirtGloss * 0.10 * pow(max(dot(sheen, half_), 0.0), 36.0);` : ''}
    }
    #include <opaque_fragment>
  `;
  const make = (options, key, vertex, fragmentHead, colorCode) => {
    const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xffffff, ...options }), { wetness: 0, grain: 0.24, open: true });
    material.userData.beams = false; // pyörässä ei ole ajovaloja
    const { onBeforeCompile } = material;
    const cacheKey = `${material.customProgramCacheKey()}-${key}${day ? '-day' : ''}`;
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec2 way;\nvarying vec2 vWay;\n${vertex[0]}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWay = way;\n${vertex[1]}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${declare}\n${fragmentHead}\nvoid main() {`)
        .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>\n${colorCode}`)
        .replace('#include <normal_fragment_maps>', bend)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>${lampShade ? LAMP_SHADOWS : ''}`)
        .replace('#include <opaque_fragment>', shine);
    };
    material.customProgramCacheKey = () => cacheKey;
    return material;
  };

  const ground = make({}, 'dirt', [
    'attribute vec2 trail;\nattribute vec4 soil;\nvarying vec2 vTrail;\nvarying vec4 vSoil;', 'vTrail = trail;\nvSoil = soil;',
  ], 'varying vec2 vTrail;\nvarying vec4 vSoil;', /* glsl */ `
    {
      vec3 shift = diffuseColor.rgb; // valmis hienojakoinen vaihtelu
      float away = length(vViewPosition);
      vec2 at = vGround.xz;
      vec4 broad = texture2D(wetNoise, at * 0.047);
      vec4 rough = fineNoise;
      float side = abs(vTrail.x);
      float close = smoothstep(52.0, 7.0, away) * dirtDetail;
      vec2 dx = dFdx(at);
      vec2 dy = dFdy(at);
      vec4 heaps = texture2D(clodMap, at.yx * ${(1 / (CLOD_TILE * 3.3)).toFixed(5)} + 0.37);
      float edge = side + 1.7 * (broad.r - 0.5) + 0.8 * (rough.g - 0.5);
      float worn = 1.0 - smoothstep(3.7, 5.3, edge);
      float sand = clamp(vSoil.x * 1.5 - 0.25 + 0.7 * (rough.g - 0.5), 0.0, 1.0);
      float dig = vSoil.z;
      // Nurmi ja kuloheinä kasvavat siellä, missä ei ajeta. Haarat käyttävät valmiita derivaattoja, joten turhat haut jäävät pois.
      float upward = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
      float green = smoothstep(0.40, 0.66, vSoil.w + 0.55 * (rough.g - 0.5) + 0.75 * (broad.g - 0.5) + 0.25 * (heaps.b - 0.4)) * smoothstep(0.50, 0.74, upward);
      vec4 lumps = vec4(0.5, 0.5, 0.45, 0.2);
      if (away < 32.0 && green < 0.995) lumps = mix(lumps, textureGrad(clodMap, at * ${(1 / CLOD_TILE).toFixed(5)}, dx * ${(1 / CLOD_TILE).toFixed(5)}, dy * ${(1 / CLOD_TILE).toFixed(5)}), smoothstep(32.0, 20.0, away));

      // Renkaiden jäljet kahdessa koossa vastakkain, joten kuvio ei toistu silmin nähden.
      float printed = worn * (1.0 - 0.55 * sand);
      vec4 print = vec4(0.5, 0.5, 0.62, 0.0);
      vec2 lane = vTrail / vec2(${PRINT_TILE.width.toFixed(1)}, ${PRINT_TILE.length.toFixed(1)});
      vec2 laneX = dFdx(lane);
      vec2 laneY = dFdy(lane);
      if (printed > 0.02 && away < 36.0) {
        const vec2 turned = vec2(-0.7874, 1.0);
        // Kumpaakin kuviota haetaan vain siellä, missä se näkyy.
        float other = smoothstep(0.44, 0.56, broad.b + 0.4 * (rough.r - 0.5));
        vec4 two = vec4(0.0);
        if (other < 1.0) print = textureGrad(printMap, lane + vec2(0.5, 0.0), laneX, laneY);
        if (other > 0.0) two = textureGrad(printMap, lane * turned + vec2(0.21, 0.43), laneX * turned, laneY * turned);
        two.r = 1.0 - two.r;
        print = mix(print, two, other);
        print = mix(vec4(0.5, 0.5, 0.62, 0.0), print, printed * smoothstep(36.0, 20.0, away));
      }

      float damp = dampAt(vSoil.y, dig, patches, broad);
      // Paakkujen latvat ja urien harjat kuivuvat ensin.
      float crust = damp - 0.55 * (lumps.b - 0.42) - 0.30 * (print.b - 0.60);
      vec3 clay = clayTone(crust);
      float cavity = 0.46 + 0.92 * lumps.b + 0.34 * (heaps.b - 0.4);
      clay *= mix(cavity, 0.72 + 0.62 * print.b, 0.55 * worn) * (0.86 + 0.28 * rough.r);
      clay *= 1.0 + 0.16 * print.a * (1.0 - damp);

      // Syvä hiekka: aaltoilevaa, myllättyä ja uran pohjalta kosteaa
      vec3 grains = mix(${tone(earth.sand)}, ${tone(earth.clay)}, 0.55 * smoothstep(0.1, 0.9, dig + 0.7 * (0.5 - rough.g)));
      grains *= (0.72 + 0.42 * lumps.b + 0.26 * heaps.b) * (0.90 + 0.2 * rough.r);
      vec3 color = mix(clay, grains, sand);
      color *= 1.0 - 0.34 * max(dig, 0.0) + 0.16 * max(-dig, 0.0);

      // Reunan irtomaa ja kivet
      float chips = close > 0.2 && green < 0.995 ? textureGrad(asphaltMap, at.yx * 0.23 + 0.3, dx.yx * 0.23, dy.yx * 0.23).r : 0.0;
      float strewn = smoothstep(0.66, 0.74, chips + 0.5 * (rough.g - 0.5) - 0.14 * worn) * (1.0 - 0.8 * sand);
      color = mix(color, mix(${tone(earth.stone)}, clay * 1.7, 0.45 + 0.45 * smoothstep(0.25, 0.6, damp)) * (0.3 + 0.75 * lumps.b), 0.5 * strewn * max(close - 0.2, 0.0) * 1.25); // savi tahraa kivet

      if (green > 0.0) {
        vec3 leaf = textureGrad(litterMap, at * 0.29, dx * 0.29, dy * 0.29).rgb;
        float tuft = textureGrad(litterMap, at.yx * 0.071 + 0.2, dx.yx * 0.071, dy.yx * 0.071).g;
        float dryness = smoothstep(0.34, 0.66, 0.45 * broad.b + 0.4 * patches + 0.15 * rough.b);
        vec3 turf = mix(${tone(earth.turf)}, ${tone(earth.straw)}, 0.75 * dryness) * (0.42 + 3.3 * leaf.g) * (0.65 + 2.0 * tuft) * (0.8 + 0.4 * rough.r);
        color = mix(color, turf, green);
      }
      diffuseColor.rgb = color * shift;

      dirtGloss = (1.0 - green) * (1.0 - sand) * smoothstep(0.66, 1.05, crust + 0.25 * (rough.r - 0.5)) * (0.4 + 0.6 * print.a);
      vec2 cloddy = (lumps.xy - 0.5) * (1.15 - 0.50 * worn - 0.35 * sand) * (0.25 + 0.75 * close) + (heaps.xy - 0.5) * (0.75 + 0.35 * sand);
      cloddy += (rough.ba - 0.5) * 0.45;
      vec2 stamped = (print.xy - 0.5) * 1.55 * (0.3 + 0.7 * close);
      vec2 ahead = vec2(vWay.y, -vWay.x);
      dirtSlope = vec3(cloddy.x, 0.0, cloddy.y) * (1.0 - 0.55 * green);
      dirtSlope.xz += vWay * stamped.x + ahead * stamped.y;
    }
  `);

  // Pyörän oma jälki: juuri painettu, joten se on tummempi ja kosteampi kuin kuivunut pinta ympärillä.
  const trackMaterial = make({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -14,
  }, 'dirt-track', [
    'attribute vec4 mark;\nattribute vec2 press;\nvarying vec4 vMark;\nvarying vec2 vPress;', 'vMark = mark;\nvPress = press;',
  ], /* glsl */ `
    varying vec4 vMark;
    varying vec2 vPress;
    /** Nappulajäljen korkeus: a on kohta poikkisuunnassa (-1…1) ja s matka (m). */
    float knobs(float a, float s, float smear) {
      float x = abs(a) / 0.72;
      float beat = fract(s / 0.094);
      float soft = 0.05;
      float first = smoothstep(0.0, soft, beat) * smoothstep(0.40, 0.40 - soft, beat) * max(smoothstep(0.30, 0.22, x), smoothstep(0.52, 0.58, x) * smoothstep(1.0, 0.92, x));
      float second = smoothstep(0.50, 0.50 + soft, beat) * smoothstep(0.90, 0.90 - soft, beat) * max(smoothstep(0.08, 0.16, x) * smoothstep(0.50, 0.42, x), smoothstep(0.70, 0.78, x) * smoothstep(1.06, 1.0, x));
      float bed = smoothstep(1.12, 0.94, x);
      float lip = smoothstep(0.96, 1.12, x) * smoothstep(1.39, 1.14, x);
      return -0.010 * bed - 0.016 * max(first, second) * (1.0 - smear) + 0.016 * lip;
    }
  `, /* glsl */ `
    {
      vec3 shift = diffuseColor.rgb;
      float away = length(vViewPosition);
      vec2 at = vGround.xz;
      vec4 broad = texture2D(wetNoise, at * 0.047);
      vec4 lumps = texture2D(clodMap, at * ${(1 / CLOD_TILE).toFixed(5)});
      float sand = max(vPress.x, 0.0);
      vec4 heaps = texture2D(clodMap, at.yx * ${(1 / (CLOD_TILE * 0.55)).toFixed(5)} + 0.37);
      float smear = vPress.y;
      float fineness = smoothstep(24.0, 6.0, away);
      float side = vMark.x + (lumps.b - 0.45) * 0.34 + (heaps.b - 0.45) * 0.16;
      float here = knobs(side, vMark.y, smear);
      float across = (knobs(side + 0.05, vMark.y, smear) - knobs(side - 0.05, vMark.y, smear)) / (0.1 * vMark.z);
      float along = (knobs(side, vMark.y + 0.006, smear) - knobs(side, vMark.y - 0.006, smear)) / 0.012 * fineness;
      float deep = smoothstep(0.004, -0.018, here);
      float damp = dampAt(0.12 + max(-vPress.x, 0.0), 0.08, patches, broad);
      vec3 color = mix(clayTone(damp + 0.14 * deep - 0.4 * (lumps.b - 0.42)), mix(${tone(earth.sand)}, ${tone(earth.clay)}, 0.12 + 0.40 * deep), sand);
      color *= (0.62 + 0.80 * lumps.b + 0.35 * heaps.b) * (1.0 - 0.40 * deep) * (1.0 + 0.40 * smoothstep(0.004, 0.014, here));
      diffuseColor.rgb = color * shift;
      float rim = abs(vMark.x) + 0.75 * (lumps.b - 0.45) + 0.35 * (heaps.b - 0.45);
      // Isoimmat paakut jäävät jäljen läpi näkyviin, ja paikoin rengas on vain hipaissut maata.
      diffuseColor.a *= vMark.w * smoothstep(1.0, 0.62, rim) * smoothstep(0.92, 0.62, lumps.b) * (0.55 + 0.45 * smoothstep(0.35, 0.55, texture2D(wetNoise, vec2(vMark.y * 0.09, 0.3)).r)) * smoothstep(130.0, 50.0, away);
      dirtGloss = (1.0 - sand) * smoothstep(0.6, 0.95, damp + 0.2 * deep) * 0.7;
      vec2 tilt = clamp(vec2(across, along * 0.6) * 1.5, -1.3, 1.3);
      dirtSlope = vec3(lumps.x - 0.5, 0.0, lumps.y - 0.5) * 0.7;
      dirtSlope.xz += vWay * tilt.x + vec2(vWay.y, -vWay.x) * tilt.y;
    }
  `);

  return {
    ground,
    track: trackMaterial,
    /** Kevyt-asetus jättää pois hienoimman pinnan. */
    update() {
      uniforms.dirtDetail.value = Math.min(detailShare(), 1);
    },
    dispose() {
      clods.dispose();
      prints.dispose();
      trackMaterial.dispose();
    },
  };
}
