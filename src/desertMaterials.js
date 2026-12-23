import * as THREE from 'three';

const tone = (hex) => `vec3(${new THREE.Color(hex).toArray().map((c) => c.toFixed(4)).join()})`;

/**
 * Punainen hiekka ja sora. Sama funktio värjää maan ja vyöryt, joten niiden raja ei näy. at on paikka (x, z), close kertoo
 * lähellä erottuvien kivien määrän ja mound (0…1) kivisyyden. chisel on pinnan kaltevuus.
 */
const SAND = ({ land }) => /* glsl */ `
  vec3 chisel;
  vec3 sandLook(sampler2D noiseMap, sampler2D gritMap, vec2 at, float close, float mound) {
    vec4 vast = texture2D(noiseMap, at.yx * 0.0047 + 0.2);
    vec4 broad = texture2D(noiseMap, at * 0.037);
    vec4 rough = texture2D(noiseMap, at * 0.21);
    // Pienimmät kivet ja aallot luetaan vain läheltä: kaukana niitä ei erota.
    vec4 pebble = vec4(0.5);
    vec4 grit = vec4(0.5);
    float wave = 0.5;
    if (close > 0.0) {
      pebble = texture2D(gritMap, at * 0.19);
      grit = texture2D(gritMap, at.yx * 0.53);
      wave = texture2D(noiseMap, vec2(at.x + 0.35 * at.y, at.y * 4.2) * 0.11).r;
    }
    float gravel = mix(0.44, 0.5 * pebble.r + 0.5 * grit.r, min(1.6 * close, 1.0));
    // Tuuli on koonnut vaaleaa hiekkaa kasoihin, joiden väleissä on tummempaa kuorta ja soraa.
    float loose = smoothstep(0.40, 0.60, 0.55 * broad.g + 0.3 * vast.g + 0.15 * rough.g - 0.12 * mound);
    vec3 color = mix(${tone(land.crust)}, ${tone(land.sand)}, loose) * (0.72 + 0.68 * gravel) * (0.84 + 0.32 * rough.r);
    color = mix(color, ${tone(land.pale)} * (0.6 + 0.9 * gravel), 0.55 * smoothstep(0.52, 0.66, vast.b + 0.35 * (broad.r - 0.5)));
    float chips = smoothstep(0.60, 0.73, texture2D(gritMap, at.yx * 0.077 + 0.3).r + 0.35 * (rough.g - 0.5) + 0.12 * mound);
    color = mix(color, mix(${tone(land.stone)}, ${tone(land.pale)}, broad.b) * (0.4 + mix(0.45, grit.r, min(1.6 * close, 1.0))), 0.62 * chips * (0.4 + 0.6 * close));
    // Tuulen aallottama hiekka
    color *= 0.93 + 0.14 * mix(0.5, wave, loose * close);
    chisel = vec3(rough.g - 0.5, 0.0, rough.b - 0.5) * (0.5 + 0.7 * mound) + vec3(pebble.g - 0.5, 0.0, pebble.b - 0.5) * 0.9 * close + vec3(grit.g - 0.5, 0.0, grit.b - 0.5) * 0.45 * close;
    return color;
  }
`;

/** Kallion kerrokset, pystyhalkeamat ja tummat valumat. wall on [matka seinää pitkin, korkeus]. */
const CLIFF = ({ land }) => /* glsl */ `
  vec3 cliffLook(sampler2D noiseMap, sampler2D gritMap, vec2 wall, float close, out vec2 dent) {
    float warp = 5.0 * (texture2D(noiseMap, wall * vec2(0.0031, 0.0021)).g - 0.5);
    float bed = wall.y + warp;
    float strata = texture2D(noiseMap, vec2(wall.x * 0.0011, bed * 0.0310)).g;
    float seams = texture2D(noiseMap, vec2(wall.x * 0.0048, bed * 0.171)).r;
    float lines = close > 0.0 ? texture2D(noiseMap, vec2(wall.x * 0.021, bed * 0.83)).r : 0.5;
    vec4 blocks = texture2D(noiseMap, wall * vec2(0.047, 0.023));
    vec4 runs = texture2D(noiseMap, wall * vec2(0.13, 0.0092) + 0.3);
    vec4 crumbs = texture2D(noiseMap, wall * vec2(0.41, 0.33));
    vec3 color = mix(${tone(land.rust)}, ${tone(land.red)}, smoothstep(0.36, 0.60, strata + 0.22 * (seams - 0.5)));
    color = mix(color, ${tone(land.cream)}, 0.72 * smoothstep(0.60, 0.70, strata + 0.30 * (seams - 0.5)));
    color *= (0.82 + 0.34 * seams) * mix(1.0, 0.84 + 0.32 * lines, min(1.5 * close, 1.0)) * (0.80 + 0.40 * crumbs.r);
    // Halkeamat rajaavat lohkareita, ja vesi on jättänyt tummia valumia.
    float crack = 1.0 - smoothstep(0.0, 0.030, abs(blocks.g - 0.5 + 0.10 * (crumbs.g - 0.5)));
    float cut = 1.0 - smoothstep(0.0, 0.022, abs(runs.g - 0.5 + 0.05 * (crumbs.g - 0.5)));
    color *= 1.0 - 0.5 * crack * smoothstep(0.4, 0.6, strata) - 0.10 * cut;
    color = mix(color, ${tone(land.varnish)} * (0.7 + 0.6 * crumbs.r), 0.55 * smoothstep(0.50, 0.68, runs.g + 0.35 * (blocks.r - 0.5)));
    dent = (crumbs.gb - 0.5) * 0.9 + vec2(runs.g - 0.5, seams - 0.5) * vec2(1.0, 1.3) + vec2(0.0, lines - 0.5) * 0.6 * close;
    return color;
  }
`;

/** Aavikon maa tien vieressä ja kaukana. Jyrkissä kohdissa näkyy kallio. */
export function createSandMaterial(surfaces, theme) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color: 0xffffff }), { wetness: 0, grain: 0.25, open: true });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-desert${Boolean(theme.sun)}`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${SAND(theme)}\n${CLIFF(theme)}\nvoid main() {`)
      .replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
        {
          vec3 shift = diffuseColor.rgb;
          float dist = length(vViewPosition);
          float close = smoothstep(70.0, 8.0, dist);
          vec3 outward = inverseTransformDirection(normalize(vNormal), viewMatrix);
          vec3 color = sandLook(wetNoise, asphaltMap, vGround.xz, close, 0.0);
          float level = max(smoothstep(0.70, 0.90, outward.y + 0.16 * (fineNoise.g - 0.5)), smoothstep(700.0, 1000.0, dist));
          // Kaukainen vuori on tumma ja kerrokseton.
          color = mix(color, ${tone(theme.land.varnish)} * (0.9 + 0.8 * patches), smoothstep(24.0, 60.0, vGround.y) * smoothstep(700.0, 1100.0, dist));
          if (level < 0.99) {
            vec2 dent;
            vec3 rock = cliffLook(wetNoise, asphaltMap, vec2(abs(outward.x) > abs(outward.z) ? vGround.z : vGround.x, vGround.y), close, dent);
            color = mix(rock, color, level);
          }
          diffuseColor.rgb = color * shift;
        }
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(chisel, 0.0)).xyz);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Pöytävuoret. Attribuutti rock on [raon syvyys 0…1, vyöryn osuus 0…1, suoran valon osuus 0…1], ja uv on metrejä. */
export function createCliffMaterial(noiseMap, gritMap, theme, far = false) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: noiseMap };
    shader.uniforms.gritMap = { value: gritMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rock;\nvarying vec3 vRock;\nvarying vec2 vWall;\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = rock;\nvWall = uv;\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D noiseMap;\nuniform sampler2D gritMap;\nvarying vec3 vRock;\nvarying vec2 vWall;\nvarying vec3 vSpot;\n${SAND(theme)}\n${CLIFF(theme)}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float close = smoothstep(${far ? '70.0, 8.0' : '130.0, 14.0'}, length(vViewPosition));
        vec3 outward = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec2 dent;
        vec4 lump = texture2D(noiseMap, vWall * 0.083);
        vec3 stone = cliffLook(noiseMap, gritMap, vWall, close, dent);
        // Hyllyille ja juurelle on kertynyt hiekkaa ja lohkeillutta kiveä.
        float scree = smoothstep(0.35, 0.75, vRock.y + 0.45 * (lump.g - 0.5));
        float shelf = smoothstep(0.62, 0.86, outward.y + 0.3 * (lump.r - 0.5));
        float cover = max(scree, 0.85 * shelf);
        vec3 bumps = vec3(0.0);
        if (cover > 0.01) {
          vec3 sand = sandLook(noiseMap, gritMap, vSpot.xz * 1.3, smoothstep(70.0, 8.0, length(vViewPosition)), 1.0);
          // Vyöryssä kulkee vaaleampia ja tummempia valumia rinnettä alas.
          float fall = texture2D(noiseMap, vWall * vec2(0.075, 0.012) + 0.4).g;
          sand *= mix(1.0, 0.66 + 0.68 * fall, scree) * mix(vec3(1.0), ${tone(theme.land.scree)} / ${tone(theme.land.sand)}, 0.7 * scree * smoothstep(0.40, 0.62, lump.b));
          stone = mix(stone, sand, cover);
          bumps = chisel * cover;
        }
        diffuseColor.rgb = stone * (1.0 - 0.60 * vRock.x);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 along = normalize(vec3(-outward.z, 0.0001, outward.x));
          normal = normalize(normal + (viewMatrix * vec4(bumps + (along * dent.x + vec3(0.0, dent.y, 0.0)) * 0.95 * (1.0 - cover), 0.0)).xyz);
        }
      `)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nreflectedLight.directDiffuse *= vRock.z;\nirradiance *= 1.0 - 0.45 * vRock.x;');
  };
  material.customProgramCacheKey = () => `desert-cliff-${Boolean(theme.sun)}-${far}`;
  return material;
}

/** Hiekkakiven lohkareet: kerroksia, halkeamia ja päälle satanutta hiekkaa. */
export function createBoulderMaterial(noiseMap, theme) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const { land } = theme;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: noiseMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone;\nvarying vec3 vFace;\nvarying float vLow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = (instanceMatrix * vec4(position, 1.0)).xyz;\nvFace = normal;\nvLow = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D noiseMap;\nvarying vec3 vStone;\nvarying vec3 vFace;\nvarying float vLow;\nvec3 dents;')
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 weight = vFace * vFace;
        vec4 broad = texture2D(noiseMap, vec2(vStone.x + vStone.z, vStone.y) * vec2(0.19, 0.42));
        vec4 rough = texture2D(noiseMap, mix(vec2(vStone.x + vStone.z, vStone.y * 1.6), vStone.xz, step(0.5, weight.y)) * 0.83);
        vec4 fine = texture2D(noiseMap, mix(vec2(vStone.x - vStone.z, vStone.y), vStone.xz, step(0.5, weight.y)) * 3.1);
        float layers = texture2D(noiseMap, vec2(0.11 * (vStone.x + vStone.z), vStone.y * 1.9)).r;
        vec3 color = mix(${tone(land.rust)}, ${tone(land.red)}, smoothstep(0.34, 0.62, broad.g)) * (0.78 + 0.42 * layers + 0.30 * rough.r + 0.26 * fine.r);
        color = mix(color, ${tone(land.pale)}, 0.35 * smoothstep(0.50, 0.70, rough.g));
        color *= 1.0 - 0.38 * (1.0 - smoothstep(0.0, 0.03, abs(broad.b - 0.5 + 0.1 * (rough.g - 0.5))));
        color = mix(color, ${tone(land.sand)} * (0.75 + 0.5 * fine.r), 0.65 * smoothstep(0.72, 1.0, vFace.y + 0.5 * (rough.r - 0.5)));
        // Maan rajassa on varjo ja punaista pölyä.
        color *= 0.62 + 0.38 * smoothstep(-0.55, 0.15, vLow);
        diffuseColor.rgb = color;
        #include <color_fragment>
        dents = (rough.gba - 0.5) * 0.8 + (fine.gba - 0.5) * 0.6 + vec3(0.0, layers - 0.5, 0.0) * 0.7;
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(dents, 0.0)).xyz * 0.7);');
  };
  material.customProgramCacheKey = () => `desert-boulder-${Boolean(theme.sun)}`;
  return material;
}

/** Tukimuuri: vaaleita, ladottuja kivenlohkareita. uv on [matka, korkeus] metreinä. */
export function createWallMaterial(noiseMap, { land }) {
  const material = new THREE.MeshLambertMaterial({ color: land.wall });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: noiseMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWall;\nuniform sampler2D noiseMap;\nvec3 dents;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 broad = texture2D(noiseMap, vWall * vec2(0.09, 0.13));
        vec4 rough = texture2D(noiseMap, vWall * 0.71);
        vec4 fine = texture2D(noiseMap, vWall * 2.9);
        float row = floor(vWall.y / 0.27 + 0.12 * (rough.g - 0.5));
        vec2 block = vec2(vWall.x / 0.52 + 0.5 * mod(row, 2.0) + 0.37 * sin(row * 2.7), vWall.y / 0.27 + 0.12 * (rough.g - 0.5));
        block.x += 0.16 * sin(floor(block.x) * 2.3);
        vec2 gap = (0.5 - abs(fract(block) - 0.5)) * vec2(0.52, 0.27);
        float soft = max(fwidth(vWall.x), fwidth(vWall.y));
        float joint = (1.0 - smoothstep(0.0, 0.035 + soft, min(gap.x, gap.y) - 0.012 * rough.r)) * clamp(0.09 / soft, 0.0, 1.0);
        float dice = fract(sin(dot(floor(block), vec2(12.99, 78.23))) * 437.5);
        diffuseColor.rgb *= (0.70 + 0.34 * dice) * (0.70 + 0.32 * rough.r + 0.30 * fine.r) * (1.0 - 0.6 * joint);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${tone(land.sand)} * (0.6 + 0.5 * fine.r), 0.6 * smoothstep(0.38, 0.05, vWall.y + 0.5 * (broad.g - 0.5)) + 0.25 * smoothstep(0.5, 0.7, broad.r));
        dents = (rough.gba - 0.5) * 0.7 + (fine.gba - 0.5) * 0.6;
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(dents, 0.0)).xyz * 0.6);');
  };
  material.customProgramCacheKey = () => `desert-wall`;
  return material;
}
