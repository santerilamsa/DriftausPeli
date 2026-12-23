import * as THREE from 'three';
import { PROBES } from './surroundings.js';

export const MAX_REFLECTIONS = 6;

const glslColor = (hex) => `vec3(${new THREE.Color(hex).toArray().map((c) => c.toFixed(4)).join()})`;

/** Maan pinnat: funktio saa perusvärin ja palauttaa pinnan värin kohdassa vGround. */
const LOOKS = {
  /** Metsänpohja: neulasia, lehtiä ja risuja, välissä sammalmättäitä. Kaksi mittakaavaa peittää kuvion toiston. */
  litter: /* glsl */ `
    vec3 litterLook(vec3 base) {
      vec3 near = texture2D(litterMap, vGround.xz * 0.21).rgb;
      vec3 wide = texture2D(litterMap, vGround.zx * 0.057 + 0.37).rgb;
      float moss = smoothstep(0.42, 0.62, patches + 0.5 * (wide.g - 0.4));
      return base * mix(vec3(1.25, 1.0, 0.8), vec3(0.62, 1.05, 0.5), moss) * near * (0.55 + 2.2 * wide.g) * 3.4;
    }`,
  /** Betonikenttä: valulaatat saumoineen, halkeamia, öljyläiskiä ja renkaiden jälkiä. */
  concrete: /* glsl */ `
    vec3 concreteLook(vec3 base) {
      vec2 slab = vGround.xz / vec2(6.0, 4.5);
      vec2 joint = abs(fract(slab) - 0.5) * vec2(6.0, 4.5);
      float soft = max(fwidth(vGround.x), fwidth(vGround.z)) + 0.02;
      float seam = max(smoothstep(3.0 - 0.03 - soft, 3.0, joint.x), smoothstep(2.25 - 0.03 - soft, 2.25, joint.y)) * min(0.06 / soft, 1.0);
      float tone = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 437.5);
      vec4 worn = texture2D(wearMap, vGround.zx / vec2(15.0, 45.0));
      vec3 color = base * (0.86 + 0.24 * tone) * (0.62 + 0.6 * smoothstep(0.66, 0.4, patches)) * (0.7 + 0.6 * worn.g) * mix(1.0, worn.r, 0.8);
      color *= 1.0 - 0.6 * seam;
      // Kenttään maalatut kaistat ja konttiruudut, joista trukit ovat kuluttaneet osan pois
      vec2 bay = vGround.xz / vec2(26.0, 13.5);
      vec2 off = abs(fract(bay) - 0.5) * vec2(26.0, 13.5);
      float line = max(smoothstep(12.93 - soft, 12.93, off.x), smoothstep(6.68 - soft, 6.68, off.y)) * min(0.14 / soft, 1.0);
      float left = smoothstep(0.46, 0.60, texture2D(wetNoise, vGround.zx * 0.043).g + 0.5 * (texture2D(asphaltMap, vGround.xz * 0.31).r - 0.42));
      return mix(color, vec3(0.50, 0.36, 0.09) * (0.5 + 0.8 * worn.g), 0.72 * line * left);
    }`,
  /** Tuulen kasaama lumi. Muodot tulevat pinnan kaltevuudesta. */
  snow: /* glsl */ `
    vec3 snowLook(vec3 base) {
      dunes = texture2D(wetNoise, vGround.xz * vec2(0.037, 0.062));
      // Tuuli on pinnannut hangen kovaksi harjanteiksi, joiden väliin on kertynyt pehmeää lunta.
      float ridge = texture2D(wetNoise, vec2(vGround.x + 0.4 * vGround.z, vGround.z * 3.1) * 0.11).g;
      float crust = smoothstep(0.42, 0.62, ridge);
      vec3 color = base * (0.80 + 0.30 * smoothstep(0.35, 0.65, dunes.g)) * (0.88 + 0.2 * crust);
      // Kiteet kimaltavat vain lähellä, jossa ne ovat kuvapistettä suurempia.
      vec2 cell = vGround.xz * 38.0;
      float grain = fract(sin(dot(floor(cell), vec2(12.99, 78.23))) * 437.5);
      float close = 1.0 - smoothstep(0.35, 1.1, max(fwidth(cell.x), fwidth(cell.y)));
      float spark = step(0.988, grain) * smoothstep(0.5, 0.1, length(fract(cell) - 0.5));
      return color * (1.0 + 1.5 * close * spark);
    }`,
  /** Avoin järven lumi: hanki, josta tuuli on paikoin puhaltanut sinertävän jään paljaaksi. */
  lake: /* glsl */ `
    vec3 lakeLook(vec3 base) {
      // Laaja hanki on tasaisempi kuin tien varren lumi: läikät erottuisivat aukealla.
      base /= 1.0 + 0.55 * (patches - 0.5);
      vec3 color = mix(snowLook(base), base * 0.97, 0.55);
      float swept = texture2D(wetNoise, vGround.zx * vec2(0.0052, 0.0083) + 0.61).g + 0.16 * (texture2D(wetNoise, vec2(vGround.x * 0.034, vGround.z * 0.10)).g - 0.5);
      bareIce = smoothstep(0.67, 0.72, swept) * step(vGround.y, 0.03);
      float crack = 1.0 - smoothstep(0.0, 0.010, abs(texture2D(wetNoise, vGround.zx * 0.026).g - 0.5));
      vec3 ice = base * vec3(0.27, 0.34, 0.40) * (0.75 + 0.5 * dunes.g) + base * 0.3 * crack;
      return mix(color, ice, 0.82 * bareIce);
    }`,
  /**
   * Aurattu rata: keskellä tummaa kiiltävää jäätä, reunoilla vaaleaa hiertynyttä lunta. iceMap: R = renkaiden kaapimat vaaleat
   * raidat, G = tummat renkaanjäljet, B = jään sameus.
   */
  ice: /* glsl */ `
    vec3 iceLook(vec3 base) {
      vec3 worn = texture2D(iceMap, vec2(vRoad.x / 19.0 + 0.5, vRoad.y * iceRepeat)).rgb;
      float line = vRoad.x - vLine;
      float driven = exp(-line * line * 0.055);
      float side = abs(vRoad.x) / 8.5;
      float cover = 0.34 + 0.62 * smoothstep(0.42, 0.98, side) - 0.52 * driven + 1.15 * (0.5 - patches) + 0.55 * (worn.b - 0.5) + 0.12 * (fineNoise.r - 0.5);
      cover += 0.85 * worn.r * (0.35 + 0.65 * side);
      cover -= 0.75 * worn.g;
      frost = clamp(smoothstep(0.08, 0.92, cover), 0.0, 1.0);
      float grain = 0.86 + 0.28 * fineNoise.r;
      vec3 snow = base * grain * (0.84 + 0.3 * worn.b) * (1.0 - 0.34 * worn.g);
      float depth = texture2D(wetNoise, vGround.xz * 0.045 + 0.3).g;
      float crack = 1.0 - smoothstep(0.0, 0.0045, abs(texture2D(wetNoise, vGround.xz * 0.031 + 0.17).g - 0.5));
      vec3 ice = base * mix(vec3(0.09, 0.125, 0.15), vec3(0.20, 0.26, 0.30), smoothstep(0.35, 0.65, depth)) * (0.9 + 0.2 * fineNoise.r) + base * 0.075 * crack * smoothstep(0.4, 0.6, fineNoise.g);
      return mix(ice, snow, frost);
    }`,
  /** Pientareen sora, jossa on kivien varjot. */
  gravel: /* glsl */ `
    vec3 gravelLook(vec3 base) {
      float stone = texture2D(asphaltMap, vGround.xz * 0.27).r;
      float sand = texture2D(asphaltMap, vGround.zx * 0.71).r;
      return base * (0.35 + 1.0 * stone + 0.75 * sand);
    }`,
  /** Reunakiven maali: renkaiden kumia vetoina, lohkeamia ja likaa. */
  kerb: /* glsl */ `
    vec3 kerbLook(vec3 base) {
      float rubber = texture2D(wetNoise, vec2(vRoad.x * 0.8, vRoad.y * 0.023)).r;
      float chips = texture2D(asphaltMap, vGround.xz * 0.43).r;
      vec3 color = base * (0.55 + 0.5 * smoothstep(0.62, 0.38, patches)) * (0.8 + 0.4 * fineLight);
      color = mix(color, vec3(0.13, 0.13, 0.125), 0.8 * smoothstep(0.62, 0.78, chips + 0.5 * (patches - 0.5)));
      return mix(color, vec3(0.022), 0.72 * smoothstep(0.46, 0.66, rubber));
    }`,
  /** Pysäköintihallin lattia: öljyläiskiä, rengasjälkien hiomaa betonia, saumoja ja halkeamia. */
  garage: /* glsl */ `
    vec3 garageLook(vec3 base) {
      float soft = max(fwidth(vGround.x), fwidth(vGround.z)) + 0.008;
      vec2 joint = abs(fract(vGround.xz / vec2(7.35, 8.2) + 0.21) - 0.5) * vec2(7.35, 8.2);
      float seam = max(smoothstep(3.675 - 0.012 - soft, 3.675, joint.x), smoothstep(4.1 - 0.012 - soft, 4.1, joint.y)) * min(0.026 / soft, 1.0);
      float broad = texture2D(wetNoise, vGround.zx * 0.0093 + 0.4).g;
      float blot = texture2D(wetNoise, vGround.zx * 0.083 + 0.2).g;
      float speck = texture2D(asphaltMap, vGround.xz * 0.37).r;
      vec4 worn = texture2D(wearMap, vGround.zx / vec2(13.0, 61.0));
      vec3 color = base * (0.78 + 0.22 * fineLight + 0.16 * speck) * (0.45 + 1.1 * broad) * (0.62 + 0.6 * smoothstep(0.7, 0.42, blot));
      // Öljy ja kumi ovat imeytyneet tummina läiskinä, joiden reunat ovat epätasaiset.
      float oil = smoothstep(0.60, 0.72, blot + 0.22 * (fineLight - 0.5) + 0.25 * (patches - 0.5));
      color *= 1.0 - 0.45 * oil;
      float drops = smoothstep(0.70, 0.76, texture2D(wetNoise, vGround.xz * 0.19 + 0.13).g + 0.1 * (fineLight - 0.5));
      color *= 1.0 - 0.5 * drops;
      return color * mix(1.0, worn.r, 0.7) * (0.75 + 0.5 * worn.g) * (1.0 - 0.55 * seam);
    }`,
  /** Kattokansi: harjattuja betonilaattoja, joiden urat kulkevat vuorotellen eri suuntiin, ja tiivistetyt saumat. */
  deck: /* glsl */ `
    vec3 deckLook(vec3 base) {
      vec2 size = vec2(6.4, 5.6);
      vec2 slab = vGround.xz / size;
      vec2 joint = abs(fract(slab) - 0.5) * size;
      float soft = max(fwidth(vGround.x), fwidth(vGround.z)) + 0.01;
      vec2 near = smoothstep(size * 0.5 - 0.022 - soft, size * 0.5, joint) * min(0.045 / soft, 1.0);
      vec2 number = floor(slab);
      float tone = fract(sin(dot(number, vec2(12.99, 78.23))) * 437.5);
      vec2 along = vGround.zx;
      float stroke = texture2D(wetNoise, along * vec2(1.9, 0.033) + tone).r;
      float comb = 0.5 + 0.5 * sin(along.x * 88.0 + 5.0 * texture2D(wetNoise, along * vec2(0.4, 0.05)).r);
      float close = 1.0 - smoothstep(0.012, 0.045, soft);
      float broad = texture2D(wetNoise, vGround.zx * 0.0117 + 0.3).g;
      float blot = texture2D(wetNoise, vGround.xz * 0.071).g;
      vec4 worn = texture2D(wearMap, vGround.xz / vec2(17.0, 66.0));
      vec3 color = base * (0.86 + 0.24 * tone) * (0.68 + 0.58 * stroke) * (1.0 - 0.26 * close * comb) * (0.5 + 1.0 * broad);
      color *= 0.72 + 0.46 * smoothstep(0.68, 0.40, blot + 0.2 * (fineLight - 0.5));
      color *= mix(1.0, worn.r, 0.6) * (0.8 + 0.4 * worn.g);
      // Sauman ympärille on kertynyt likaa.
      vec2 grime = smoothstep(size * 0.5 - 0.5, size * 0.5, joint);
      color *= 1.0 - 0.22 * max(grime.x, grime.y) * (0.5 + fineLight);
      return mix(color, vec3(0.018), 0.85 * max(near.x, near.y));
    }`,
  /** Lyhyeksi leikattu nurmi: leikkuuraidat, korsien vaihtelu ja kellastuneita läiskiä. */
  grass: /* glsl */ `
    vec3 grassLook(vec3 base) {
      vec3 blades = texture2D(litterMap, vGround.xz * 0.47).rgb;
      float clumps = texture2D(litterMap, vGround.zx * 0.093 + 0.21).g;
      float mown = smoothstep(-0.25, 0.25, sin((vGround.x + 0.6 * vGround.z) * 0.62));
      vec3 color = base * mix(vec3(1.0), vec3(1.5, 1.12, 0.8), smoothstep(0.5, 0.68, patches));
      return color * (0.35 + 3.4 * blades.g) * (0.55 + 2.0 * clumps) * (0.88 + 0.24 * mown);
    }`,
};

/** Matala aurinko korostaa jo itse hangen muotoja, joten lumen oma kuvio on siinä heikompi. */
const SUNNY_LOOKS = {
  snow: LOOKS.snow
    .replace('0.80 + 0.30 * smoothstep(0.35, 0.65, dunes.g)', '0.93 + 0.10 * smoothstep(0.35, 0.65, dunes.g)')
    .replace('0.88 + 0.2 * crust', '0.96 + 0.06 * crust')
    .replace('1.0 + 1.5 * close * spark', '1.0 + 2.5 * close * spark'),
};

/**
 * Märät pinnat. Valojen heijastukset lasketaan suoraan varjostimessa mikropintamallilla,
 * joten koko maisemaa ei tarvitse piirtää toiseen kertaan peilikuvana.
 */
export function createWetSurfaces(noise, asphalt, wear, litter) {
  const uniforms = {
    iceMap: { value: null },
    iceRepeat: { value: 0 },
    wetNoise: { value: noise },
    asphaltMap: { value: asphalt },
    wearMap: { value: wear },
    litterMap: { value: litter },
    wetSky: { value: new THREE.Color() },
    windTime: { value: 0 },
    canopyMap: { value: null },
    canopyArea: { value: new THREE.Vector3() },
    reflectPosition: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Vector3(0, -100, 0)) },
    reflectColor: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Color(0, 0, 0)) },
  };

  let daylight = false;
  let sunny = false;
  let moonlit = false;

  return {
    noise,
    /** Asfaltin ja soran rae muille kivipinnoille. */
    grit: asphalt,

    /**
     * Päivän pinnat: tie kuivuu paikoin, ja vesi peilaa kirkasta taivasta. clear on suora auringonpaiste, jossa
     * varjot ovat terävät (sunShade.js). moon tuo samat varjot kuutamoon. Kutsuttava ennen kentän materiaalien luontia.
     */
    setDaylight(on, clear = false, moon = false) {
      daylight = on;
      sunny = on && clear;
      moonlit = !on && moon;
    },

    /** Varjot maassa: pilvisellä säällä puiden pehmeä varjo ja lehdet (canopy.js), auringossa sunShade.js. */
    setCanopy({ map, area }) {
      uniforms.canopyMap.value = map;
      uniforms.canopyArea.value.copy(area);
    },

    /** Jääradan jälkikuvio ja sen toistot metriä kohti. */
    setIce(map, repeat) {
      uniforms.iceMap.value = map;
      uniforms.iceRepeat.value = repeat;
    },

    /** Ympäristökuvat (surroundings.js), jotka peilautuvat märkään pintaan. */
    setMirror(mirror) {
      Object.assign(uniforms, mirror);
    },

    /** Tuulen kuljettama lumi tien pinnassa. */
    update(dt) {
      uniforms.windTime.value = (uniforms.windTime.value + dt) % 4096;
    },

    /** Taivaan väri, joka heijastuu loivassa kulmassa. */
    setSky(color) {
      uniforms.wetSky.value.set(color);
    },

    /** Asettaa heijastuvat valot: [{ position, color }]. */
    setLights(lights) {
      for (let i = 0; i < MAX_REFLECTIONS; i++) {
        const light = lights[i];
        if (light) {
          uniforms.reflectPosition.value[i].copy(light.position);
          uniforms.reflectColor.value[i].copy(light.color);
        } else {
          uniforms.reflectColor.value[i].setRGB(0, 0, 0);
        }
      }
    },

    /**
     * Lisää materiaaliin rakeisuuden ja märkyyden. wetness 0 = kuiva, 1 = märkä; snow 1 = lumiläiskiä.
     * asphalt tekee pinnasta karkean tien: uv on silloin (sivusiirtymä, matka) metreinä. paintedOn on väri,
     * joka paljastuu kuluneen maalin alta. edge on soran väri, johon tien reuna murenee, tai 'gutter' eli
     * kadun likainen vesiuoma. paving latoo pinnan kivilaatoista. look on maan pinta (LOOKS), ja into on
     * { color, look }, johon pientareen ulkoreuna sulautuu epätasaisesti. racing on kilparadan ehjä asfaltti,
     * jossa kumi on tummentanut ajolinjan; linjan sivusiirtymä on geometrian attribuutissa racing.
     * strewn tuo tien reunoille metsästä pudonneita neulasia ja lehtiä. Pinta on tunnelin sisällä, ellei se ole open.
     * pool on kohinan väli, jolla kuiva pinta vaihtuu lätäköksi: suuremmat luvut tekevät lätäköistä harvinaisempia.
     * coarse on karkea kaupungin asfaltti: vettä on vähän, ja kivien kärjet kimaltavat valojen pitkissä heijastuksissa.
     * glare = { from, color } on matalan auringon hohde kuivan tien pinnassa, kun katsotaan aurinkoon päin.
     * drift on tielle ajautuneen hiekan tumma ja vaalea väri: samalla asfaltti on vanhempaa ja halkeilleempaa.
     * loop on suljetun tien pituus: auringossa tien kuviot sulautetaan siinä kohdassa, jossa matka alkaa alusta.
     */
    apply(material, { wetness, grain, snow = 0, asphalt = false, paintedOn = null, edge = null, paving = false, look = null, into = null, racing = false, strewn = false, open = false, loop = 0, pools = true, coarse = false, pool = [0.515, 0.60], glare = null, drift = null }) {
      material.userData.ground = true;
      if (paintedOn !== null) material.userData.retro = 1.1; // maalissa on lasihelmiä
      const wet = wetness > 0;
      const day = daylight;
      const sun = sunny;
      const shaded = sunny || moonlit;
      const icy = look === 'ice';
      const lake = look === 'lake';
      const seamless = sun && loop > 0;
      const looks = [...new Set([lake ? 'snow' : null, look, into?.look])].filter(Boolean);
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vGround;\nvarying vec2 vRoad;${racing || icy ? '\nattribute float racing;\nvarying float vLine;' : ''}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;\nvRoad = uv;${racing || icy ? '\nvLine = racing;' : ''}`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', /* glsl */ `#include <common>
            varying vec3 vGround;
            varying vec2 vRoad;
            ${racing || icy ? 'varying float vLine;' : ''}${icy ? '\nuniform sampler2D iceMap;\nuniform float iceRepeat;\nfloat frost;\nvec4 fineNoise;' : ''}${lake ? '\nfloat bareIce;' : ''}
            uniform sampler2D wetNoise;
            uniform sampler2D asphaltMap;
            uniform sampler2D wearMap;
            uniform sampler2D litterMap;
            uniform vec3 wetSky;
            uniform float windTime;
            ${day || shaded ? 'uniform sampler2D canopyMap;\nuniform vec3 canopyArea;' : ''}
            ${wet || look === 'concrete' ? PROBES : ''}
            uniform vec3 reflectPosition[${MAX_REFLECTIONS}];
            uniform vec3 reflectColor[${MAX_REFLECTIONS}];
            float patches;
            float fineLight;
            vec4 dunes;
            ${looks.map((name) => (sun ? SUNNY_LOOKS[name] : null) ?? LOOKS[name]).join('\n')}
          `)
          .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
            ${icy ? '' : 'vec4 '}fineNoise = texture2D(wetNoise, vGround.xz * 0.42);
            fineLight = fineNoise.r;
            patches = texture2D(wetNoise, vGround.xz * 0.021).g;
            ${asphalt ? /* glsl */ `
              // Renkaiden kiillottamat ajourat kummallakin kaistalla. Vesi kerääntyy uriin ja tien reunoille.
              ${racing ? /* glsl */ `
                float track = vRoad.x - vLine;
                float polished = exp(-track * track * 0.2);
                // Kumi on tarttunut pitkinä vetoina ajosuuntaan.
                float rubber = polished * (0.45 + 1.1 * texture2D(wetNoise, vec2(vRoad.x * 0.31, vRoad.y * 0.0031)).r);
              ` : /* glsl */ `
                float track = abs(abs(abs(vRoad.x) - 3.0) - 0.8);
                float polished = exp(-track * track * 9.0);
              `}
              float rim = smoothstep(4.4, 6.0, abs(vRoad.x));
              float hollow = patches + 0.045 * polished + 0.05 * rim + 0.05 * (fineNoise.r - 0.5);
            ` : 'float hollow = patches;'}
            float puddle = ${wet ? (coarse ? 'smoothstep(0.55, 0.66, hollow)' : `smoothstep(${pool[0].toFixed(3)}, ${pool[1].toFixed(2)}, hollow)`) : '0.0'};
            diffuseColor.rgb *= 1.0 + ${grain.toFixed(2)} * (fineNoise.r - 0.5) + 0.7 * (patches - 0.5);
            ${look ? `diffuseColor.rgb = ${look}Look(diffuseColor.rgb);` : ''}
            ${into ? /* glsl */ `
              float outer = smoothstep(7.1, 8.3, abs(vRoad.x) + 1.3 * (fineNoise.r - 0.5) + 2.4 * (patches - 0.5));
              diffuseColor.rgb = mix(diffuseColor.rgb, ${into.look}Look(${glslColor(into.color)}), max(outer, smoothstep(8.2, 8.5, abs(vRoad.x))));
            ` : ''}
            ${asphalt ? /* glsl */ `
              vec4 stones = texture2D(asphaltMap, vGround.xz * 0.62);
              float grit = 0.72 * stones.r + 0.26 * texture2D(wetNoise, vGround.zx * 1.13).r;
              // Paikat, halkeamat ja saumat: r = tummuus, g = päällysteen sävy, b = sileys
              vec4 wear = texture2D(wearMap, vec2(vRoad.x / ${racing ? '15.0' : '12.0'} + 0.5, vRoad.y / 72.0));
              ${seamless ? `
              float joint = smoothstep(14.0, 0.0, vRoad.y);
              wear = mix(wear, texture2D(wearMap, vec2(vRoad.x / 12.0 + 0.5, (vRoad.y + ${loop.toFixed(2)}) / 72.0)), joint);` : ''}
              ${paintedOn !== null ? /* glsl */ `
                float worn = smoothstep(0.30, 0.44, grit + 0.9 * (texture2D(wetNoise, vGround.zx * 0.055).g - 0.5));
                diffuseColor.rgb = mix(${glslColor(paintedOn)}, diffuseColor.rgb, 0.15 + 0.85 * worn);
              ` : ''}
              diffuseColor.rgb *= 0.42 + 1.35 * mix(grit, 0.42, 0.55 * wear.b);
              ${racing
    ? 'diffuseColor.rgb *= (1.0 - 0.62 * rubber) * mix(1.0, wear.r, 0.3) * (0.8 + 0.4 * wear.g);'
    : 'diffuseColor.rgb *= (1.0 - 0.16 * polished) * mix(1.0, wear.r, 0.45 + 0.55 * smoothstep(0.38, 0.55, patches)) * (0.4 + 1.2 * wear.g);'}
              ${edge === 'gutter' ? 'diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(5.2, 6.0, abs(vRoad.x) + 0.7 * (fineNoise.r - 0.5));' : ''}
              ${edge !== null && edge !== 'gutter' ? /* glsl */ `
                float broken = smoothstep(5.72, 5.86, abs(vRoad.x) + 0.34 * (fineNoise.r - 0.5) + 0.7 * (patches - 0.5) + 0.25 * (stones.r - 0.4));
                diffuseColor.rgb = mix(diffuseColor.rgb, ${glslColor(edge)} * (0.35 + 1.0 * stones.r + 0.75 * grit), broken);
                puddle *= 1.0 - broken;
              ` : ''}
              ${strewn ? /* glsl */ `
                vec3 fallen = texture2D(litterMap, vGround.xz * 0.36).rgb;
                float near = smoothstep(4.3, 6.1, abs(vRoad.x) + 3.4 * (patches - 0.5)) + 0.22 * smoothstep(0.5, 0.1, abs(vRoad.x));
                float leaf = smoothstep(0.15, 0.30, fallen.r + 0.16 * (near - 1.0));
                diffuseColor.rgb = mix(diffuseColor.rgb, fallen * vec3(0.95, 0.82, 0.62), 0.85 * leaf * near);
              ` : ''}
              ${drift !== null ? /* glsl */ `
                // Kuivuuden halkeamia ja tuulen kuljettamaa hiekkaa: eniten reunoilla, vähiten ajourissa
                vec3 aged = texture2D(wearMap, vGround.xz / vec2(17.0, 53.0) + 0.21).rgb;
                diffuseColor.rgb *= mix(1.0, aged.r, 0.8) * (0.82 + 0.36 * aged.g);
                vec4 broad = texture2D(wetNoise, vGround.xz * 0.037);
                float tongue = texture2D(wetNoise, vec2(vGround.x * 0.045 + vGround.z * 0.02, vGround.z * 0.16)).g;
                float sandy = 0.60 * smoothstep(2.6, 6.0, abs(vRoad.x)) + 1.5 * (broad.r - 0.5) + 1.1 * (tongue - 0.5) + 0.45 * (0.42 - stones.r) - 0.14 * polished + 0.03;
                float buried = max(0.92 * smoothstep(0.36, 0.74, sandy) + 0.08 * smoothstep(0.0, 0.4, sandy), ${edge !== null ? 'broken' : '0.0'});
                // Sama sävyn vaihtelu kuin pientareen hiekassa (desertMaterials.js), joten raja ei näy.
                float loose = smoothstep(0.40, 0.60, 0.55 * broad.g + 0.3 * texture2D(wetNoise, vGround.zx * 0.0047 + 0.2).g + 0.075);
                diffuseColor.rgb = mix(diffuseColor.rgb, mix(${glslColor(drift[0])}, ${glslColor(drift[1])}, loose) * (0.72 + 0.4 * stones.r + 0.28 * grit) * (0.82 + 0.36 * fineNoise.r), buried);
              ` : ''}
            ` : ''}
            ${paving ? /* glsl */ `
              vec2 slab = vRoad / vec2(0.6, 0.9);
              slab.y += 0.5 * mod(floor(slab.x), 2.0);
              vec2 joint = abs(fract(slab) - 0.5);
              vec2 thin = fwidth(slab) + 0.015;
              float seam = max(smoothstep(0.5 - thin.x, 0.5, joint.x), smoothstep(0.5 - thin.y, 0.5, joint.y));
              float near = 1.0 - smoothstep(0.15, 0.6, max(thin.x, thin.y));
              float tone = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 437.5);
              diffuseColor.rgb *= 1.0 + near * (0.4 * (tone - 0.5) - 0.6 * seam);
            ` : ''}
            ${day && !sun ? /* glsl */ `
              vec2 canopy = texture2D(canopyMap, (vGround.xz - canopyArea.xy) * canopyArea.z).rg;
              // Koivuista pudonneet lehdet peittävät maan ryppäinä.
              vec3 shed = texture2D(litterMap, vGround.zx * 0.31 + 0.13).rgb;
              float yellow = smoothstep(0.16, 0.30, shed.r + 0.20 * (canopy.g * (0.6 + 0.8 * patches) - 0.95)) * smoothstep(0.02, 0.2, canopy.g);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.40, 0.07) * (0.35 + 1.6 * shed.r), 0.8 * yellow);
              diffuseColor.rgb *= 1.0 - 0.62 * canopy.r;
            ` : ''}
            ${day && wet && asphalt ? /* glsl */ `
              // Ajourat ja kohoumat kuivuvat ensin. Kuiva asfaltti on vaaleampaa eikä peilaa.
              float dry = (1.0 - puddle) * smoothstep(0.50, 0.40, patches + 0.10 * (fineNoise.r - 0.5) + 0.05 * rim - 0.035 * polished);
              diffuseColor.rgb *= 1.0 + 0.75 * dry;
            ` : ''}
            ${icy ? 'puddle = 1.0 - frost;' : 'diffuseColor.rgb *= 1.0 - 0.5 * puddle;'}
            float snowCover = ${icy ? 'frost' : '0.0'};
            ${snow && asphalt ? /* glsl */ `
              // Renkaat ovat kuluttaneet ajourat paljaiksi. Lunta on jäänyt urien väliin ja aurauksen reunoille.
              float between = 0.42 * smoothstep(0.15, 0.75, track) + 0.55 * smoothstep(4.9, 5.9, abs(vRoad.x)) + 0.12 * smoothstep(1.6, 0.6, abs(vRoad.x));
              // Renkaat vetävät lumen pitkiksi raidoiksi ajosuuntaan.
              float drawn = texture2D(wetNoise, vec2(vRoad.x * 0.21, vRoad.y * 0.0085)).g;
              ${seamless ? `drawn = mix(drawn, texture2D(wetNoise, vec2(vRoad.x * 0.21, (vRoad.y + ${loop.toFixed(2)}) * 0.0085)).g, joint);` : ''}
              float packed = between + 1.75 * (0.5 - patches) + 1.3 * (drawn - 0.5) + 0.16 * (fineNoise.r - 0.5) + 0.22 * (0.42 - stones.r);
              snowCover = smoothstep(0.30, 0.66, packed);
              float dirty = smoothstep(1.0, 0.35, packed);
              vec3 trodden = ${sun ? 'vec3(0.80, 0.83, 0.88)' : 'vec3(0.34, 0.37, 0.41)'} * (0.9 + 0.2 * fineNoise.r) * (0.8 + 0.5 * drawn) * (1.0 - 0.5 * dirty);
              diffuseColor.rgb = mix(diffuseColor.rgb, trodden, snowCover * (1.0 - 0.25 * dirty));
              // Tuuli kuljettaa irtolunta ohuina juovina tien yli.
              float gust = texture2D(wetNoise, vec2(vGround.x * 0.016 - windTime * 0.055, vGround.z * 0.075)).g
                * texture2D(wetNoise, vec2(vGround.x * 0.05 - windTime * 0.13, vGround.z * 0.21 + 0.4)).g;
              float blown = smoothstep(0.25, 0.42, gust) * 0.42;
              diffuseColor.rgb = mix(diffuseColor.rgb, ${sun ? 'vec3(0.72, 0.76, 0.82)' : 'vec3(0.30, 0.33, 0.37)'}, blown);
              snowCover = max(snowCover, blown);
            ` : ''}
          `)
          .replace('#include <normal_fragment_maps>', /* glsl */ `
            #include <normal_fragment_maps>
            ${asphalt ? /* glsl */ `
              vec2 relief = (stones.gb - 0.5) * 1.1 * (1.0 - 0.9 * puddle) * (1.0 - 0.7 * snowCover) * (1.0 - 0.5 * wear.b);
              normal = normalize((viewMatrix * vec4(-relief.x, 1.0, -relief.y, 0.0)).xyz);
            ` : ''}
            ${look === 'snow' || lake ? /* glsl */ `
              vec2 bumps = (dunes.ba - 0.5) * ${sun ? '0.8' : '1.5'} + (fineNoise.ba - 0.5) * ${sun ? '0.35' : '0.7'};
              normal = normalize(normal + (viewMatrix * vec4(-bumps.x, 0.0, -bumps.y, 0.0)).xyz);
            ` : ''}
          `)
          .replace('#include <lights_fragment_maps>', shaded ? /* glsl */ `#include <lights_fragment_maps>
            {
              // Varjoon ei yllä suora aurinko, vaan ainoastaan taivaan sini. Tunneliin ei yllä kumpikaan.
              vec2 shade = texture2D(canopyMap, (vGround.xz - canopyArea.xy) * canopyArea.z).rg;
              ${open ? '' : /* glsl */ `
              shade.r = max(shade.r, smoothstep(0.0, 0.1, shade.g));
              irradiance *= 1.0 - 0.94 * shade.g;`}
              ${glare ? /* glsl */ `
              vec3 sight = normalize(vGround - cameraPosition);
              vec3 sheen = reflect(sight, normalize(vec3(relief.x * 0.10, 1.0, relief.y * 0.10)));
              float shine = pow(max(dot(sheen, vec3(${new THREE.Vector3(...glare.from).normalize().toArray().map((v) => v.toFixed(4)).join()})), 0.0), 14.0);
              reflectedLight.directDiffuse += ${glslColor(glare.color)} * shine * (0.35 + 1.3 * grit) * (0.88 + 0.2 * wear.b)${drift !== null ? ' * (1.0 - buried)' : ''};` : ''}
              reflectedLight.directDiffuse *= 1.0 - shade.r;
            }
          ` : '#include <lights_fragment_maps>')
          .replace('#include <opaque_fragment>', /* glsl */ `
            ${wet ? /* glsl */ `
              vec3 toEye = normalize(cameraPosition - vGround);
              vec2 slope = (fineNoise.ba - 0.5) * mix(0.16, 0.075, puddle)${asphalt ? ` + (stones.gb - 0.5) * ${coarse ? '0.62' : '0.34'} * (1.0 - puddle)` : ''};
              vec3 wetNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
              float facing = max(dot(wetNormal, toEye), 0.02);
              float roughness = mix(${asphalt ? `${coarse ? '0.40' : '0.34'} - 0.06 * polished - 0.05 * wear.b` : '0.26'}, 0.14, puddle);
              float a2 = roughness * roughness * roughness * roughness;
              vec3 mirrored = vec3(0.0);
              for (int i = ${paving ? 2 : 0}; i < ${day ? 2 : MAX_REFLECTIONS}; i++) { // jalkakäytävällä vain katuvalot, päivällä vain takavalot
                vec3 toLight = reflectPosition[i] - vGround;
                float d2 = dot(toLight, toLight);
                vec3 l = toLight * inversesqrt(d2);
                vec3 h = toEye + l;
                float up = max(dot(wetNormal, h), 0.0);
                float nh2 = up * up / dot(h, h);
                if (nh2 < 0.72) continue; // kaukana peilisuunnasta valoa ei näy
                float lh = max(dot(l, normalize(h)), 0.05);
                float spread = nh2 * (a2 - 1.0) + 1.0;
                float graze = (1.0 - lh) * (1.0 - lh);
                float fresnel = 0.03 + 0.97 * graze * graze * (1.0 - lh);
                float lobe = min(a2 / (3.14159 * spread * spread), 60.0);
                mirrored += reflectColor[i] * lobe * fresnel * 0.25 / (lh * lh + 0.1) * max(l.y, 0.0) / d2;
              }
              ${coarse ? 'mirrored *= mix(clamp(4.2 * grit - 0.6, 0.08, 3.2), 1.0, 0.8 * puddle);' : ''}
              // Metsä, talot ja taivas peilautuvat vesikalvosta: lätäköstä tarkasti, karheasta asfaltista sumeina.
              float glance = 1.0 - max(toEye.y, 0.0);
              float skyFresnel = 0.03 + 0.97 * glance * glance * glance * glance * glance;
              vec3 bounce = reflect(-toEye, normalize(vec3(-slope.x * 0.3, 1.0, -slope.y * 0.3)));
              vec3 around = min(surroundings(vGround, bounce, mix(3.6, 3.0, puddle), 2.0), vec3(${day ? '1.5' : '0.22'})); // lamput heijastuvat jo edellä
              outgoingLight += (1.0 - snowCover) *${day && asphalt ? ' (1.0 - 0.85 * dry) *' : ''} ${wetness.toFixed(2)} * (0.4 + 0.6 * puddle) * (mirrored + around * skyFresnel * mix(0.8, 1.25, puddle));
            ` : ''}
            ${look === 'concrete' ? /* glsl */ `
              // Kentän lätäköistä heijastuu taivaan kajo.
              vec3 view = normalize(cameraPosition - vGround);
              float glance = 1.0 - max(view.y, 0.0);
              float pool = ${pools ? 'smoothstep(0.52, 0.60, patches + 0.06 * (fineNoise.r - 0.5))' : '0.0'};
              if (pool > 0.0) {
                vec2 ripple = (fineNoise.ba - 0.5) * 0.02;
                vec3 around = min(surroundings(vGround, reflect(-view, normalize(vec3(ripple.x, 1.0, ripple.y))), 3.0, 2.0), vec3(${day ? '1.5' : '0.25'}));
                outgoingLight = mix(outgoingLight, outgoingLight * 0.4 + around * (0.05 + 1.1 * glance * glance * glance * glance), pool);
              }
            ` : ''}
            #include <opaque_fragment>
          `);
      };
      material.customProgramCacheKey = () => `ground-${wetness}-${grain}-${snow}-${asphalt}-${paintedOn}-${edge}-${paving}-${look}-${into?.color}-${racing}-${strewn}${pools ? '' : '-dry'}${pool[0] === 0.515 ? '' : `-pool${pool}`}${coarse ? '-coarse' : ''}${glare ? '-glare' : ''}${drift !== null ? `-drift${drift}` : ''}${moonlit ? '-moon' : ''}${day ? '-day' : ''}${sun ? `-sun-${open}-${loop}` : ''}`;
      return material;
    },
  };
}
