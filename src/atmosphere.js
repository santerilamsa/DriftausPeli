import * as THREE from 'three';
import { AURORA_COLOR, createAuroraTexture } from './aurora.js';
import { COAST_SKY_COLOR, coastSky } from './coastSky.js';
import { DESERT_DAY_SKY_COLOR, DESERT_NIGHT_SKY_COLOR, desertSky } from './desertSky.js';

const FOG_DENSITY = 0.0035; // tasainen utu
const GROUND_FOG = 0.011; // maan pinnassa makaava sumu
const FOG_HEIGHT = 2.6; // metriä, jossa maasumu ohenee kolmasosaan

/**
 * Sumun määrä kameran ja pisteen välillä. Maasumu ohenee ylöspäin,
 * ja sen summa näkösäteen matkalta lasketaan tarkasti integraalina.
 */
export const FOG_AMOUNT = /* glsl */ `
  float fogAmount(float dist, float height) {
    const float k = ${(1 / FOG_HEIGHT).toFixed(4)};
    float a = max(cameraPosition.y, 0.0) * k;
    float b = max(height, 0.0) * k;
    float d = b - a;
    float layer = abs(d) < 0.001 ? exp(-a) : (exp(-a) - exp(-b)) / d;
    return 1.0 - exp(-dist * (${FOG_DENSITY} + ${GROUND_FOG} * layer));
  }
`;

/** Korvaa Three.js:n sumun korkeuden mukaan ohenevalla. Kutsuttava ennen materiaalien luontia. */
export function installHeightFog(scene) {
  scene.fog = new THREE.FogExp2(0x000000, 1); // väri ja sumun määrä (1 = yö) tulevat kentästä
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
    #ifdef USE_FOG
      varying vec3 vFogView;
      varying float vFogHeight;
    #endif
  `;
  // Etäisyys lasketaan vasta kuvapisteessä: suuren maatason kulmista laskettuna se menisi väärin.
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
    #ifdef USE_FOG
      vFogView = mvPosition.xyz;
      vFogHeight = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz);
    #endif
  `;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      uniform float fogDensity;
      varying vec3 vFogView;
      varying float vFogHeight;
      ${FOG_AMOUNT}
    #endif
  `;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
    #ifdef USE_FOG
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogAmount(length(vFogView) * fogDensity, vFogHeight));
    #endif
  `;
}

const MOON = 'const vec3 MOON = vec3(0.50283, 0.42238, -0.75425);';

/** Taivaan väri suunnassa d. Järvi laskee heijastuksensa samalla funktiolla. */
export const SKY_COLOR = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform float hills;
  uniform float aurora;
  uniform float city;
  uniform float stars;
  uniform float overcast;
  uniform sampler2D clouds;
  ${MOON}
  float hash(vec3 p) {
    p = fract(p * 0.3183 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 color = mix(horizon * 1.25, zenith, 1.0 - exp(-up * 5.0));

    float gaps = 1.0; // revontulet näkyvät pilvien raoista
    if (stars > 0.0) {
      float glow = max(dot(d, MOON), 0.0);
      color += vec3(0.20, 0.27, 0.40) * (0.22 * pow(glow, 40.0) + 0.05 * pow(glow, 6.0));
      float disc = smoothstep(0.99955, 0.9997, glow);
      color += vec3(1.1, 1.15, 1.2) * disc * (0.72 + 0.5 * texture2D(clouds, d.xy * 3.0).g);

      // Linnunrata: himmeä vyö taivaan poikki
      float belt = dot(d, normalize(vec3(0.62, 0.45, 0.64)));
      float dust = texture2D(clouds, d.xz * 0.9 + d.y).g;
      color += (1.0 - city) * vec3(0.045, 0.055, 0.085) * exp(-belt * belt * 34.0) * smoothstep(0.35, 0.7, dust) * smoothstep(0.1, 0.5, up);

      // Ohut pilviverho, jonka kuu tai kaupungin kajo valaisee
      vec2 veil = d.xz / (up + 0.16);
      float cloud = smoothstep(0.46, 0.78, 0.65 * texture2D(clouds, veil * 0.055).g + 0.35 * texture2D(clouds, veil * 0.17 + 0.3).g + 0.04);
      cloud *= smoothstep(0.015, 0.16, up);
      vec3 lit = horizon * 1.1 + vec3(0.16, 0.21, 0.30) * (0.10 + 0.9 * pow(glow, 5.0)) + city * vec3(0.075, 0.045, 0.035) * exp(-up * 2.2);
      color = mix(color, lit, cloud * (0.62 - 0.35 * aurora) * (1.0 - 0.6 * disc));

      vec3 cell = floor(d * 330.0);
      float star = step(0.9955, hash(cell)) * smoothstep(0.5, 0.05, length(fract(d * 330.0) - 0.5));
      color += (1.0 - 0.8 * city) * vec3(0.55, 0.62, 0.75) * star * smoothstep(0.12, 0.4, up) * (0.3 + 0.7 * hash(cell + 7.0));
    } else {
      // Matala sadepilvi peittää tähdet ja kuun. Vajaa peite rakoilee.
      vec2 deck = d.xz / (up + 0.22);
      float lumps = 0.62 * texture2D(clouds, deck * 0.06).g + 0.38 * texture2D(clouds, deck * 0.19 + 0.3).g;
      float cover = clamp((lumps - 0.5) * 5.0 + overcast * 5.0 - 2.5, 0.0, 1.0);
      float pale = smoothstep(0.3, 0.7, lumps); // ohuet kohdat ovat vaaleampia, joten puut piirtyvät pilveä vasten
      vec3 under = horizon * mix(1.5, 3.5, pale) * (1.0 - 0.3 * city) * mix(0.72, 1.0, exp(-up * 2.5));
      under += city * vec3(0.05, 0.032, 0.03) * lumps * exp(-up * 1.6);
      color = mix(color, under, cover);
      gaps = 1.0 - 0.8 * cover;
    }

    float a = atan(d.x, d.z);
    if (aurora > 0.0) {
      vec2 ring = normalize(d.xz);
      // Kaksi aaltoilevaa verhoa, joiden alareuna on terävä ja yläreuna häipyy.
      for (int i = 0; i < 2; i++) {
        float n = float(i);
        float fold = texture2D(clouds, ring * 0.35 + n * 0.4).g - 0.5;
        float base = 0.24 + n * 0.13 + 0.07 * sin(a * 2.0 + n * 2.4) + 0.16 * fold;
        float h = d.y - base;
        // Säteet ovat epätasaisia: osa yltää korkealle, osa sammuu heti alareunan jälkeen.
        float thin = texture2D(clouds, ring * (1.9 + 0.02 * d.y) + 0.3 * fold + n * 0.17).g;
        float tall = mix(11.0, 3.4, smoothstep(0.3, 0.7, thin));
        float curtain = smoothstep(-0.02, 0.035, h) * exp(-max(h, 0.0) * tall);
        float rays = (0.35 + 1.1 * smoothstep(0.25, 0.75, thin)) * smoothstep(-0.26, 0.14, fold);
        float sweep = 0.5 + 0.5 * sin(a * 1.0 + 2.6 + n * 1.3);
        color += aurora * gaps * curtain * rays * sweep * mix(vec3(0.05, 0.27, 0.14), vec3(0.11, 0.06, 0.17), clamp(h * 3.2, 0.0, 1.0));
      }
    }
    if (city > 0.0) {
      color += city * vec3(0.10, 0.055, 0.025) * exp(-up * 9.0);
      float block = floor(a * 40.0);
      float roof = 0.012 + 0.05 * hash(vec3(block, 1.0, 2.0)) * step(0.35, hash(vec3(block, 5.0, 3.0)));
      vec2 grid = vec2(a * 480.0, d.y * 420.0);
      float window = step(0.8, hash(vec3(floor(grid), 4.0))) * step(0.3, fract(grid.x)) * step(0.4, fract(grid.y));
      color = mix(color, horizon * 0.5 + window * vec3(0.5, 0.33, 0.15), step(d.y, roof));
    }
    if (hills > 0.0) {
      float ridge = 0.075 + 0.028 * sin(a * 3.0 + 1.0) + 0.018 * sin(a * 7.0 + 4.0)
        + 0.006 * sin(a * 23.0) + 0.003 * abs(sin(a * 190.0)) + 0.002 * abs(sin(a * 411.0));
      // Kaukainen, usvan läpi näkyvä harjanne lähemmän takana
      float far = 0.135 + 0.035 * sin(a * 2.0 + 2.2) + 0.022 * sin(a * 5.0 + 0.6) + 0.003 * sin(a * 31.0) + 0.0015 * abs(sin(a * 263.0)) + 0.001 * abs(sin(a * 617.0));
      color = mix(horizon * mix(1.75, 1.15, smoothstep(0.04, far, d.y)), color, max(smoothstep(far - 0.003, far + 0.003, d.y), 1.0 - hills));
      color = mix(horizon * 0.8, color, max(smoothstep(ridge - 0.002, ridge + 0.002, d.y), 1.0 - hills));
    }
    color = mix(horizon, color, smoothstep(-0.01, mix(0.07, 0.015, city), d.y));
    return color;
  }
`;

/**
 * Päivätaivaan väri suunnassa d. Aurinko voi olla pilvien takana tai näkyvissä, korkealla tai matalalla.
 * Pilvet ovat vaaleimpia auringon puolelta, ja niiden alla on metsäisiä harjanteita.
 */
export const DAY_SKY_COLOR = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 cloudLit;
  uniform vec3 cloudShade;
  uniform float cover;
  uniform vec3 hills;
  uniform vec3 hillPatch;
  uniform vec2 cloudGrain;
  uniform vec3 sunDirection;
  uniform vec3 sunColor;
  uniform sampler2D clouds;
  float treetops(float place, float seed) {
    vec2 at = vec2(place, place * 0.71 + 0.37);
    vec2 tall = fract(sin((floor(at) + seed) * 12.9898) * 43758.5453);
    vec2 spike = tall * (1.0 - 2.0 * abs(fract(at) - 0.5));
    return max(spike.x, spike.y);
  }
  float cloudLayer(vec2 at) {
    at *= cloudGrain;
    return 0.54 * texture2D(clouds, at * 0.047).g + 0.30 * texture2D(clouds, at * 0.128 + 0.3).g + 0.16 * texture2D(clouds, at * 0.37 + 0.7).g;
  }
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    float glow = max(dot(d, sunDirection), 0.0);
    vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 3.2));
    color += sunColor * (0.55 * pow(glow, 24.0) + 14.0 * smoothstep(0.99985, 0.99995, glow));

    // Pilvikerros loittonee taivaanrantaan. Paksut kohdat ovat tummempia, ja reuna on kirkas auringon puolella.
    vec2 deck = d.xz / (up + 0.16);
    float thick = cloudLayer(deck);
    float behind = cloudLayer(deck + normalize(sunDirection.xz + 0.0001) * 0.9);
    float veil = smoothstep(0.0, 0.16, thick - mix(0.72, 0.24, cover));
    float lit = clamp(0.62 - 3.4 * (thick - 0.5) + 3.0 * (thick - behind), 0.0, 1.0);
    vec3 cloud = mix(cloudShade, cloudLit, lit) + sunColor * (0.5 * pow(glow, 5.0) + 0.9 * pow(glow, 40.0) * (1.0 - veil * 0.6));
    color = mix(color, mix(cloud, horizon, exp(-up * 9.0)), veil);

    // Metsäiset harjanteet usvan takana, kaukaisin vaaleimpana
    if (d.y < 0.24) {
      float a = atan(d.x, d.z);
      float far = 0.115 + 0.035 * sin(a * 2.0 + 2.2) + 0.022 * sin(a * 5.0 + 0.6) + 0.004 * sin(a * 31.0) + 0.003 * treetops(a * 210.0, 3.0);
      float middle = 0.078 + 0.024 * sin(a * 3.0 + 1.0) + 0.016 * sin(a * 7.0 + 4.0) + 0.004 * sin(a * 23.0) + 0.006 * treetops(a * 130.0, 17.0);
      float near = 0.036 + 0.012 * sin(a * 4.0 + 5.0) + 0.008 * sin(a * 11.0) + 0.011 * treetops(a * 74.0, 41.0);
      float stand = texture2D(clouds, vec2(a * 1.3, d.y * 5.0)).g;
      vec3 wood = hills * (0.75 + 0.5 * stand) + hillPatch * smoothstep(0.52, 0.66, stand);
      color = mix(mix(horizon, wood, 0.24), color, smoothstep(far - 0.0016, far + 0.0016, d.y));
      color = mix(mix(horizon, wood, 0.42 * smoothstep(-0.03, 0.09, d.y)), color, smoothstep(middle - 0.0016, middle + 0.0016, d.y));
      color = mix(mix(horizon, wood, 0.62 * smoothstep(-0.03, 0.05, d.y)), color, smoothstep(near - 0.0016, near + 0.0016, d.y));
    }
    return color;
  }
`;

/** Avoimella paikalla maisema tekee taivaanrannan itse, joten harjanteita ei lasketa. */
const OPEN_DAY_SKY_COLOR = DAY_SKY_COLOR.replace(/ {4}\/\/ Metsäiset harjanteet[^]*?\n {4}}\n/, '');

/**
 * Kaupungin siluetti usvassa kahtena rivinä. seaward on merelle osoittava suunta (x, z): sillä puolella talojen
 * tilalla ovat matalat saaret.
 */
const SKYLINE_DAY_SKY_COLOR = DAY_SKY_COLOR
  .replace('uniform vec3 hills;', 'uniform vec3 hills;\n  uniform vec2 seaward;')
  .replace(/ {4}\/\/ Metsäiset harjanteet[^]*?\n {4}}\n/, /* glsl */ `
    if (d.y < 0.2) {
      float a = atan(d.x, d.z) / 6.2831853;
      float sea = smoothstep(0.02, 0.32, dot(normalize(d.xz), seaward));
      for (int i = 0; i < 2; i++) {
        float near = float(i);
        float place = a * mix(150.0, 94.0, near);
        vec2 dice = fract(sin(vec2(floor(place) + near * 57.0) * vec2(12.9898, 78.233)) * 43758.5453);
        float roof = mix(0.030, 0.018, near) + mix(0.085, 0.040, near) * dice.x * dice.x * dice.x;
        roof += 0.008 * step(0.35, fract(place)) * step(fract(place), 0.7) * step(0.5, dice.y); // konehuone katolla
        float isles = 0.007 + 0.006 * sin(a * 25.1 + 1.0 + near) + 0.004 * sin(a * 69.1 + 4.0 * near) + 0.0012 * sin(a * 1809.0);
        roof = mix(roof, isles, sea);
        vec3 tone = hills * (0.75 + 0.6 * dice.y * (1.0 - sea));
        float mist = mix(0.24, 0.42, near) * smoothstep(-0.02, 0.05, d.y);
        color = mix(mix(horizon, tone, mist), color, smoothstep(roof - 0.0012, roof + 0.0012, d.y));
      }
    }
`);

/** Päivätaivaan varjostinkoodi kentän taivaalle. */
export const daySkyColor = ({ hills, seaward }) => (seaward ? SKYLINE_DAY_SKY_COLOR : hills === null ? OPEN_DAY_SKY_COLOR : DAY_SKY_COLOR);

/** patch on harjanteiden vaaleampien läiskien lisäväri, oletuksena ruska, ja grain venyttää pilviä [x, z]. */
export function daySky({ fog, sky: { zenith, cloud, shade, cover, hills, seaward, patch = [0.1, 0.065, 0], grain = [1, 1] }, sun }, noise) {
  return {
    clouds: { value: noise },
    horizon: { value: new THREE.Color(fog) },
    zenith: { value: new THREE.Color(zenith) },
    cloudLit: { value: new THREE.Color(cloud) },
    cloudShade: { value: new THREE.Color(shade) },
    cover: { value: cover },
    hills: { value: new THREE.Color(hills ?? 0) },
    hillPatch: { value: new THREE.Vector3(...patch) },
    ...(seaward && { seaward: { value: new THREE.Vector2(...seaward) } }),
    cloudGrain: { value: new THREE.Vector2(...grain) },
    sunDirection: { value: new THREE.Vector3(...sun.from).normalize() },
    sunColor: { value: new THREE.Color(sun.color).multiplyScalar(sun.glow) },
  };
}

/** Yötaivas, jossa revontulet ovat poimuttuvia nauhoja. */
const RIBBON_SKY_COLOR = SKY_COLOR
  .replace('uniform float overcast;', 'uniform float overcast;\n  uniform sampler2D auroraMap;\n  uniform float auroraTime;')
  .replace('    if (city > 0.0) {', `${AURORA_COLOR}    if (city > 0.0) {`);

/**
 * Iltahämärä: auringonlaskun suunnassa (duskFrom) taivaanranta hehkuu oranssina ja vaihtuu violetin kautta tummansiniseen.
 * Ohuet pilvet ovat tummia, mutta niiden alareuna on hehkun puolella valaistu. Kuuta ei näy.
 */
const DUSK_SKY_COLOR = SKY_COLOR
  .replace('uniform float overcast;', 'uniform float overcast;\n  uniform vec2 duskFrom;\n  uniform vec3 duskLow;\n  uniform vec3 duskMiddle;')
  .replace('vec3 color = mix(horizon * 1.25, zenith, 1.0 - exp(-up * 5.0));', /* glsl */ `float toward = 0.5 + 0.5 * dot(normalize(d.xz + 0.0001), duskFrom);
    float sunset = 0.22 + 0.78 * toward * toward;
    vec3 middle = mix(horizon * 0.9, duskMiddle, 0.35 + 0.65 * sunset);
    vec3 low = mix(duskMiddle * 0.85, duskLow, sunset * sunset);
    vec3 color = mix(middle, zenith, smoothstep(0.10, 0.62, up));
    color = mix(low, color, smoothstep(-0.01, 0.10 + 0.14 * sunset, up));
    color += duskLow * 0.55 * pow(toward, 14.0) * exp(-up * 13.0);`)
  .replace(/ {6}float glow = max\(dot\(d, MOON\), 0\.0\);[^]*? {6}\/\/ Linnunrata[^]*?smoothstep\(0\.1, 0\.5, up\);\n/, '')
  .replace(/ {6}vec3 lit = horizon \* 1\.1[^]*? {6}color = mix\(color, lit, cloud[^\n]*\n/, /* glsl */ `      // Pilvet venyvät taivaanrannan suuntaan.
      vec2 streak = vec2(dot(d.xz, vec2(-duskFrom.y, duskFrom.x)), dot(d.xz, duskFrom)) / (up + 0.12);
      float bank = 0.6 * texture2D(clouds, streak * vec2(0.021, 0.085)).g + 0.4 * texture2D(clouds, streak * vec2(0.06, 0.21) + 0.3).g;
      float edge = 0.6 * texture2D(clouds, (streak + vec2(0.0, 0.35)) * vec2(0.021, 0.085)).g + 0.4 * texture2D(clouds, (streak + vec2(0.0, 0.35)) * vec2(0.06, 0.21) + 0.3).g;
      cloud = smoothstep(0.48, 0.64, bank) * smoothstep(0.01, 0.12, up) * (1.0 - 0.5 * smoothstep(0.45, 0.9, up));
      vec3 dark = mix(zenith * 0.9, duskMiddle * 0.42, exp(-up * 2.6));
      vec3 lit = dark + duskLow * (0.04 + 0.5 * sunset) * exp(-up * 4.2) * smoothstep(0.0, 0.10, bank - edge + 0.035);
      color = mix(color, lit, cloud * 0.72);
`);

function nightSky({ fog, sky: { zenith, hills, aurora, city, overcast = 0, ribbons, dusk } }, noise) {
  return {
    ...(dusk && {
      duskFrom: { value: new THREE.Vector2(...dusk.from).normalize() },
      duskLow: { value: new THREE.Color(dusk.low) },
      duskMiddle: { value: new THREE.Color(dusk.middle) },
    }),
    ...(ribbons && { auroraMap: { value: createAuroraTexture() }, auroraTime: { value: 0 } }),
    clouds: { value: noise },
    horizon: { value: new THREE.Color(fog) },
    zenith: { value: new THREE.Color(zenith) },
    hills: { value: hills },
    aurora: { value: aurora },
    city: { value: city },
    overcast: { value: overcast },
    stars: { value: overcast > 0 ? 0 : 1 }, // sadepilvi peittää tähdet ja kuun
  };
}

/**
 * Yötaivas: tähdet ja kuu tai niiden edessä sadepilvi (overcast 0…1) sekä kentän mukaan mäet, revontulet tai
 * kaupungin valot. Päivällä (theme.sun) taivaalla ovat aurinko ja pilvet.
 */
export function createSky(theme, noise) {
  const material = new THREE.ShaderMaterial({
    uniforms: theme.sky.desert ? desertSky(theme, noise) : theme.sky.coast ? coastSky(theme, noise) : theme.sun ? daySky(theme, noise) : nightSky(theme, noise),
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${theme.sky.desert ? (theme.sun ? DESERT_DAY_SKY_COLOR : DESERT_NIGHT_SKY_COLOR) : theme.sky.coast ? COAST_SKY_COLOR : theme.sun ? daySkyColor(theme.sky) : theme.sky.ribbons ? RIBBON_SKY_COLOR : theme.sky.dusk ? DUSK_SKY_COLOR : SKY_COLOR}
      varying vec3 vDirection;
      void main() {
        gl_FragColor = vec4(skyColor(normalize(vDirection)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1; // muiden jälkeen, jotta puiden taakse jäävää taivasta ei lasketa
  return sky;
}
