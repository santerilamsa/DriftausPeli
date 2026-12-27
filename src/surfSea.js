import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { FOOT, bedAt, shoreAt } from './surfShape.js';
import { smooth } from './surfWave.js';

const FAR = 3400; // m; meri jatkuu taivaanrantaan
const EDGE = 270; // m; tässä kohdassa liikkuva pinta vaihtuu paikallaan pysyvään ulappaan
const LAZY = 6; // kaukaiset sarakkeet päivitetään joka kuudennessa ja lähimpien naapurit joka toisessa kuvassa
const mix = (a, b, part) => a + (b - a) * part;

/** Sarakkeiden etäisyydet murtumiskohdasta: tiheästi putken ympärillä, harvaan saaren toisella puolella. */
function createSteps(length) {
  const steps = [];
  const step = (e) => {
    if (e > -7 && e < 21) return 0.6;
    const far = Math.abs(e);
    return far < 26 ? 1.1 : far < 62 ? 2.2 : far < 170 ? 6 : 15;
  };
  for (let e = -length / 2; e < length / 2 - 4; e += step(e)) steps.push(e);
  steps.push(length / 2);
  return steps;
}

// Poikkileikkauksen rivit rannalta merelle
const LAGOON = [0, 0.16, 0.32, 0.48, 0.64, 0.8, 0.91];
const FRONT = [-8, -6.4, -5, -3.8, -2.8, -1.9, -1.1, -0.5];
const FACE = Array.from({ length: 17 }, (_, i) => i / 17);
const LIP = Array.from({ length: 23 }, (_, i) => (i / 22) * 2);
const BACK = [0.7, 1.6, 2.8, 4.4, 6.5, 9.5, 14, 20, 29, 42, 62, 95, 150, EDGE];
const FADE = BACK.map((_, i) => Math.exp(-i * 0.3)); // seinämän valo sammuu takarinteessä
const ROWS = LAGOON.length + FRONT.length + FACE.length + LIP.length + BACK.length;
const TIP = LAGOON.length + FRONT.length + FACE.length + 11; // huulen kärjen rivi

/** Ulappa liikkuvan pinnan reunasta taivaanrantaan. */
function createOcean({ samples }) {
  const rings = [EDGE - 4, 420, 700, 1200, 2000, FAR];
  const picked = Array.from({ length: 48 }, (_, i) => samples[Math.round((i / 48) * samples.length) % samples.length]);
  const [position, index] = [[], []];
  rings.forEach((reach, ring) => picked.forEach(({ position: at, right }, i) => {
    position.push(at.x + right.x * reach, ring === 0 ? -0.05 : 0, at.z + right.z * reach);
    if (ring === 0) return;
    const [a, b] = [ring * 48 + i, ring * 48 + ((i + 1) % 48)];
    index.push(a - 48, a, b - 48, b - 48, a, b);
  }));
  const geometry = new THREE.BufferGeometry();
  const count = position.length / 3;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
  geometry.setAttribute('water', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 0, 60, 24]).flat(), 4));
  geometry.setAttribute('place', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, EDGE, 0]).flat(), 3));
  geometry.setIndex(index);
  return geometry;
}

const VERTEX = /* glsl */ `
  attribute vec4 water; // vaahto, ohuus, veden kulkuaika (s) ja syvyys (m)
  attribute vec3 place; // matka radalla, matka aallon juuresta ja kuohun rajuus, miinus on putken hämäryys
  uniform float time;
  uniform sampler2D noiseMap;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vWater;
  varying vec3 vPlace;
  varying float vCave;
  void main() {
    vCave = max(-place.z, 0.0);
    vWorld = position;
    vNormal = normal;
    vWater = water;
    vPlace = place;
    if (place.z > 0.01) {
      // Kuohu pullistelee ja kaatuu itsensä yli.
      vec2 at = vec2(place.x * 0.13, place.y * 0.16);
      float lump = texture2D(noiseMap, at + vec2(0.0, time * 0.17)).g + 0.55 * texture2D(noiseMap, at * 2.7 - vec2(0.05, time * 0.31)).g - 0.72;
      vWorld += normal * lump * place.z * 1.5;
      vWorld.y += abs(lump) * place.z * 0.35;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const fragment = (day) => /* glsl */ `
  uniform float time;
  uniform float haze;
  uniform sampler2D noiseMap;
  uniform sampler2D trail;
  uniform float around;
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 deep;
  uniform vec3 body;
  uniform vec3 thinColor;
  uniform vec3 foamColor;
  uniform vec3 sandColor;
  uniform vec3 reefColor;
  uniform vec3 lightFrom;
  uniform vec3 lightColor;
  uniform vec3 skyLight;
  uniform vec4 floods[4];
  uniform vec3 floodColor;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec4 vWater;
  varying vec3 vPlace;
  varying float vCave;
  ${FOG_AMOUNT}
  vec3 mirrorSky(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 color = mix(horizon${day ? '' : ' * 1.25'}, zenith, 1.0 - exp(-up * ${day ? '3.2' : '5.0'}));
    float cloud = texture2D(noiseMap, d.xz / (up + 0.2) * 0.05).g;
    color = mix(color, ${day ? 'vec3(0.92, 0.95, 1.0)' : 'horizon * 1.5'}, smoothstep(0.52, 0.72, cloud) * 0.45 * smoothstep(0.02, 0.2, up));
    float glow = max(dot(d, lightFrom), 0.0);
    return color + lightColor * (${day ? '0.10 * pow(glow, 20.0)' : '0.05 * pow(glow, 8.0) + 0.16 * pow(glow, 60.0)'});
  }
  vec4 foamGrain(vec2 at) {
    return vec4(texture2D(noiseMap, at).g, texture2D(noiseMap, at * 2.3 + 0.31).g, texture2D(noiseMap, at * 5.9 - 0.17).r, texture2D(noiseMap, at * 0.37 + 0.6).g);
  }
  void main() {
    vec3 ray = vWorld - cameraPosition;
    float dist = length(ray);
    ray /= dist;
    vec3 base = normalize(vNormal);
    if (dot(base, ray) > 0.0) base = -base; // huulen toinen puoli
    float near = exp(-dist * 0.012);
    float along = vPlace.x;
    float w = vPlace.y;
    float tau = vWater.z;
    float face = smoothstep(-5.0, 1.0, w) * (1.0 - smoothstep(20.0, 45.0, w));

    // Väreet: seinämällä ne venyvät veden noustessa, tasaisella ne kulkevat tuulen mukana.
    vec2 stream = vec2(along * 0.115, (tau - time) * 0.21);
    vec4 broadGrain = texture2D(noiseMap, stream);
    vec4 fineGrain = texture2D(noiseMap, stream * vec2(3.7, 2.3) + 0.37);
    vec4 swell = texture2D(noiseMap, vWorld.xz * vec2(0.0085, 0.0125) + time * vec2(0.0035, 0.0052));
    vec4 chop = texture2D(noiseMap, vWorld.zx * 0.055 - time * vec2(0.0105, 0.007));
    vec4 ripple = texture2D(noiseMap, vWorld.xz * 0.23 + time * vec2(-0.021, 0.028));
    vec2 open = 0.13 * (swell.ba - 0.5) + (0.13 * (chop.ba - 0.5) + 0.11 * (ripple.ba - 0.5)) * mix(0.25, 1.0, near);
    vec2 drawn = 0.20 * (broadGrain.ba - 0.5) + 0.12 * (fineGrain.ba - 0.5) * near;
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), base) + vec3(1e-4, 0.0, 0.0));
    vec3 rise = cross(base, side);
    vec3 normal = normalize(base + mix(vec3(open.x, 0.0, open.y), side * drawn.x + rise * drawn.y, face));

    float facing = clamp(dot(-ray, normal), 0.0, 1.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
    fresnel *= mix(0.9, 0.5, smoothstep(30.0, 400.0, dist));
    vec3 bounce = reflect(ray, normal);
    bounce = normalize(vec3(bounce.x, abs(bounce.y) + 0.06, bounce.z));

    // Pohja: hiekkaa ja riuttaa veden läpi taittuneena
    float depth = max(vWater.w, 0.0);
    vec2 under = vWorld.xz + ray.xz / max(-ray.y, 0.32) * min(depth, 6.0) * 0.55 + normal.xz * depth * 0.7;
    float patchy = texture2D(noiseMap, under * 0.013).g + 0.45 * (texture2D(noiseMap, under * 0.061 + 0.4).g - 0.5);
    vec4 coral = texture2D(noiseMap, under * 0.19);
    float reef = smoothstep(0.47, 0.56, patchy) * smoothstep(0.7, 1.7, depth);
    vec3 bottom = mix(sandColor * (0.86 + 0.28 * coral.g), reefColor * (0.45 + 1.1 * coral.r), reef);
    ${day ? `// Auringon verkko pohjassa
    float net = abs(texture2D(noiseMap, under * 0.17 + time * vec2(0.021, 0.013)).g - texture2D(noiseMap, under * 0.155 - time * vec2(0.017, 0.019) + 0.5).g);
    bottom *= 0.86 + 0.75 * smoothstep(0.075, 0.0, net) * exp(-depth * 0.35);` : ''}
    float travel = depth * (1.0 + 0.55 / max(-ray.y, 0.35));
    vec3 clear = exp(-travel * vec3(0.46, 0.105, 0.075));
    vec3 volume = mix(body, deep, 1.0 - exp(-depth * 0.085));
    vec3 color = bottom * clear * skyLight + volume * (1.0 - clear);

    // Aallon seinämä: valo tulee ohuen veden läpi
    float thin = vWater.y;
    float through = pow(max(dot(ray, lightFrom) * 0.5 + 0.5, 0.0), 3.0);
    float streak = 0.72 + 0.56 * broadGrain.g * (0.6 + 0.8 * fineGrain.g);
    vec3 wall = mix(body * 0.50 + deep * 0.25, body * 0.92, smoothstep(0.0, 0.6, thin)) * streak;
    wall += thinColor * (0.05 + 0.85 * through) * thin * thin * (0.6 + 0.8 * broadGrain.g);
    wall += body * 0.30 * max(dot(normal, lightFrom), 0.0);
    wall *= 1.0 - 0.42 * vCave; // putken perällä on hämärää
    color = mix(color, wall, face * smoothstep(0.0, 0.30, thin));
    color = mix(color, mirrorSky(bounce) * (1.0 - 0.6 * vCave), fresnel);

    // Aallokon välke
    vec3 halfway = normalize(lightFrom - ray);
    float spark = 0.6 * ripple.r + 0.4 * chop.r;
    float shine = pow(max(dot(normal, halfway), 0.0), ${day ? '420.0' : '170.0'});
    float broad = pow(max(dot(normalize(mix(normal, vec3(0.0, 1.0, 0.0), 0.35 * (1.0 - face))), halfway), 0.0), 70.0);
    vec3 glint = lightColor * (${day ? '5.0' : '1.6'} * (1.0 - 0.7 * face) * shine + ${day ? '1.3' : '0.30'} * (1.0 - 0.8 * face) * broad * smoothstep(0.46, 0.72, spark)) * (1.0 - vCave);

    // Vaahto: pitsi, joka tihenee kuohussa ja hajoaa verkoksi laantuessaan
    float foam = vWater.x;
    vec4 mark = texture2D(trail, vec2(along / around, 0.5));
    float age = mark.g;
    float path = tau - (mark.r + age);
    float wide = mark.a * (0.55 + 0.35 * age);
    float line = mark.b * exp(-path * path / (wide * wide * 0.06 + 0.0015)) * exp(-age * 0.8) * smoothstep(-6.0, -1.0, w);
    float mesh = 0.0;
    float edge = 0.0;
    float amount = max(foam, line);
    ${day ? '' : 'float glowing = 0.0;'}
    if (amount > 0.01) {
      float boil = clamp(vPlace.z, 0.0, 1.0);
      // Kuohu kulkee paikallaan, seinämän vaahto nousee veden mukana. Kohinat sekoitetaan vasta haun jälkeen, muuten kuvio venyy raidoiksi.
      vec2 still = vWorld.xz * 0.19 + vec2(0.0, vWorld.y * 0.13);
      vec2 flow = vec2(along * 0.34, (tau - time) * 0.40);
      float carried = face * (1.0 - smoothstep(0.05, 0.4, boil));
      vec4 grain = mix(foamGrain(still), foamGrain(flow), carried);
      float a = grain.x;
      float b = grain.y;
      float c = grain.z;
      float d = grain.w; // vaahto kulkee lautoissa, ei tasaisena mattona
      // Solujen seinät: missä kaksi kohinaa kohtaavat, vaahto jää pisimpään.
      float cells = 1.0 - smoothstep(0.0, 0.16, abs(a - 0.5) * (0.7 + 0.6 * b)) ;
      cells = max(cells, 0.9 * (1.0 - smoothstep(0.0, 0.11, abs(b - 0.5))));
      float cover = amount * 1.6 - 0.60 + 0.46 * cells + 0.42 * (c - 0.5) + 1.5 * (d - 0.5) * (1.0 - amount);
      mesh = smoothstep(0.14, 0.72, cover) * smoothstep(0.0, 0.12, amount);
      edge = c;
      vec2 bump = (texture2D(noiseMap, still * 1.4 + 0.1).ba - 0.5) * 2.4 * boil;
      vec3 lumps = normalize(base + side * bump.x + rise * bump.y);
      float sun = clamp(0.42 + 0.58 * dot(lumps, lightFrom), 0.0, 1.0);
      float hollow = mix(1.0, 0.44 + 0.72 * smoothstep(0.36, 0.62, a * 0.55 + b * 0.35 + d * 0.1), boil);
      vec3 white = foamColor * (skyLight * (0.52 + 0.30 * lumps.y) + lightColor * ${day ? '0.62' : '0.42'} * sun) * hollow * (0.86 + 0.24 * c);
      white += thinColor * ${day ? '0.10' : '0.03'} * (1.0 - hollow);
      color = mix(color, white, mesh * mix(0.72, 0.97, smoothstep(0.25, 0.8, amount)));
      glint *= 1.0 - mesh;
      ${day ? '' : `glowing = max(foam * boil, line * 0.9) * (0.35 + 0.65 * smoothstep(0.45, 0.62, b));`}
    }
    // Rantaan huuhtova vesi
    if (depth < 0.9 && w < -8.0) {
      float beat = 0.5 + 0.5 * sin(time * 0.62 + 7.0 * swell.r + along * 0.03);
      float lace = 0.55 * chop.r + 0.45 * ripple.g;
      float wash = smoothstep(0.34 + 0.4 * beat, 0.0, depth) * smoothstep(0.28, 0.52, lace + 0.12);
      float ring = smoothstep(0.10, 0.0, abs(depth - 0.42 - 0.34 * beat)) * smoothstep(0.42, 0.56, lace);
      color = mix(color, foamColor * (skyLight * 0.7 + lightColor * ${day ? '0.35' : '0.2'}), clamp(wash + 0.7 * ring, 0.0, 0.85));
    }
    ${day ? `// Tuulen vaahtopäitä ulapalla
    float cap = smoothstep(0.66, 0.73, 0.5 * chop.r + 0.5 * ripple.r) * smoothstep(0.50, 0.62, swell.g) * smoothstep(30.0, 60.0, w);
    color = mix(color, foamColor * 0.9, 0.5 * cap * exp(-dist * 0.003));` : ''}

    // Kilpailualueen valonheittimet
    for (int i = 0; i < 4; i++) {
      if (floods[i].w <= 0.0) continue;
      vec3 toLamp = floods[i].xyz - vWorld;
      float d2 = dot(toLamp, toLamp);
      vec3 toward = toLamp * inversesqrt(d2);
      float lit = floods[i].w / (d2 + 260.0);
      float shaded = 0.35 + 0.65 * max(dot(normal, toward), 0.0);
      color += floodColor * lit * shaded * mix(body * 1.7 + thinColor * thin * 0.5, foamColor * 1.25, mesh);
      glint += floodColor * lit * 1.2 * pow(max(dot(normal, normalize(toward - ray)), 0.0), 120.0);
    }
    ${day ? '' : `// Plankton hohtaa siellä, missä vesi kuohuu.
    color += vec3(0.015, 0.16, 0.19) * glowing;`}

    vec3 rim = horizon;
    float mist = max(fogAmount(dist * haze, max(vWorld.y, 1.0)), smoothstep(900.0, 3400.0, dist) * 0.72);
    gl_FragColor = vec4(mix(color, rim, mist) + glint * (1.0 - 0.6 * mist), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Meri ja aalto. Pinta lasketaan samasta muodosta kuin ajomallin vesi (surfWave.js): sarakkeet kulkevat murtumiskohdan
 * mukana ja rivit rannalta seinämää ylös, huulen ympäri ja aallon taakse ulapalle.
 */
export function createSurfSea(track, wave, theme, noise) {
  const { samples, length } = track;
  const day = Boolean(theme.sun);
  const steps = createSteps(length);
  const count = steps.length;
  const total = count * ROWS;
  const [position, normal, water, place] = [3, 3, 4, 3].map((size) => new THREE.BufferAttribute(new Float32Array(total * size), size).setUsage(THREE.DynamicDrawUsage));
  const [points, normals, waters, places] = [position, normal, water, place].map(({ array }) => array);
  const geometry = new THREE.BufferGeometry();
  Object.entries({ position, normal, water, place }).forEach(([name, attribute]) => geometry.setAttribute(name, attribute));
  const index = [];
  for (let c = 0; c < count - 1; c++) {
    for (let r = 0; r < ROWS - 1; r++) {
      const a = c * ROWS + r;
      index.push(a, a + 1, a + ROWS, a + ROWS, a + 1, a + ROWS + 1);
    }
  }
  geometry.setIndex(index);

  // Laudan vana: jokaiselle radan metrille kulkuaika, ikä, voimakkuus ja leveys
  const trailSize = 1024;
  const marks = new Float32Array(trailSize * 4);
  // Puolikkaina liukulukuina, koska kaikki puhelimet eivät osaa pehmentää kokonaisia.
  const packed = new Uint16Array(marks.length);
  const trail = new THREE.DataTexture(packed, trailSize, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  trail.wrapS = THREE.RepeatWrapping;
  trail.magFilter = trail.minFilter = THREE.LinearFilter;
  trail.needsUpdate = true;

  const color = (value) => new THREE.Color(value);
  const light = theme.sun ?? { ...theme.moon, light: theme.moonlight };
  const uniforms = {
    time: { value: 0 },
    haze: { value: theme.haze },
    noiseMap: { value: noise },
    trail: { value: trail },
    around: { value: length },
    horizon: { value: color(theme.fog) },
    zenith: { value: color(theme.sky.zenith) },
    deep: { value: color(theme.sea.deep) },
    body: { value: color(theme.sea.body) },
    thinColor: { value: color(theme.sea.thin) },
    foamColor: { value: color(theme.sea.foam) },
    sandColor: { value: color(theme.sand.dry) },
    reefColor: { value: color(day ? 0x5d6a45 : 0x26332f) },
    lightFrom: { value: new THREE.Vector3(...light.from).normalize() },
    lightColor: { value: color(light.color).multiplyScalar(day ? 1 : 0.5) },
    skyLight: { value: color(theme.ambient.sky).multiplyScalar(day ? 0.9 : 0.34) },
    floods: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
    floodColor: { value: color(theme.lamps ?? 0) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: fragment(day), side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.8;
  const ocean = new THREE.Mesh(createOcean(track), material);
  ocean.frustumCulled = false;
  ocean.renderOrder = 0.85;
  const object = new THREE.Group();
  object.add(mesh, ocean);

  let reached = 0; // murtumiskohta ilman hyppyä lähtöviivalla, jotta kuviot jatkuvat sen yli
  const column = {};
  const point = [0, 0];
  const ws = new Float32Array(ROWS);
  const ys = new Float32Array(ROWS);

  /** Yhden sarakkeen pisteet. */
  function shape(c, front) {
    const e = steps[c];
    const along = wave.wrap(front - e);
    wave.columnAt(along, front, column);
    const at = (along / length) * samples.length;
    const i = Math.floor(at) % samples.length;
    const [from, to] = [samples[i], samples[(i + 1) % samples.length]];
    const part = at - Math.floor(at);
    const [px, pz] = [mix(from.position.x, to.position.x, part), mix(from.position.z, to.position.z, part)];
    const [rx, rz] = [mix(from.right.x, to.right.x, part), mix(from.right.z, to.right.z, part)];
    const beach = shoreAt(along, length);
    const shore = FOOT - beach - 7;
    const wall = wave.wallOf(column);
    let r = 0;
    for (const t of LAGOON) {
      ws[r] = mix(shore, FRONT[0], t);
      ys[r++] = 0;
    }
    for (const w of FRONT) {
      ws[r] = w;
      ys[r++] = wave.surface(column, w);
    }
    for (const t of FACE) {
      ws[r] = wall * t;
      ys[r++] = wave.surface(column, ws[r - 1]);
    }
    for (const t of LIP) {
      wave.lip(column, t, point);
      ws[r] = point[0];
      ys[r++] = point[1];
    }
    for (const x of BACK) {
      wave.back(column, x, point);
      ws[r] = point[0];
      ys[r++] = point[1];
    }

    const { foam, curl, tube, crest, tip, middle, deep, patch, kick, wide } = column;
    const behind = Math.max(e - tube, 0);
    const wash = smooth(e, tube, tube + 5) * Math.exp(-behind / 55) * (e > 0 ? 1 : 0);
    const spread = -4 - Math.min(behind * 0.42, 26);
    const landed = curl * smooth(e, 2.5, 5) * smooth(tube, 1, 3);
    const landing = middle + deep * 1.24 * Math.cos(tip);
    const fresh = 1 - smooth(Math.abs(e), 60, 140);
    const zero = LAGOON.length + FRONT.length;
    const lipFrom = zero + FACE.length;
    const backFrom = ROWS - BACK.length;
    // Vaahto: vyöryvä kuohu, sen jättämä matto, huulen reuna, iskukohta ja riutan rikkoma vesi
    const mat = wash * 0.86;
    const edge = curl * 0.86 * smooth(e, -3.5, 1);
    const upper = (0.10 + 0.20 * smooth(e, -34, 2)) * fresh * smooth(crest, 1.5, 3);
    const ridge = 0.10 * fresh * smooth(crest, 1.5, 3);
    const sheer = smooth(crest, 0.6, 2.4);
    const calming = Math.exp(-behind / 70);
    const rough = 0.4 + 0.12 * crest;
    const dark = curl * smooth(e, 1, Math.max(tube, 3) + 2) * smooth(tube, 4, 10);
    let tau = 0;
    for (r = 0; r < ROWS; r++) {
      const k = c * ROWS + r;
      const w = ws[r];
      const y = ys[r];
      const u = w - FOOT;
      const lipped = r >= lipFrom && r < backFrom;
      points[k * 3] = px + rx * u;
      points[k * 3 + 1] = y;
      points[k * 3 + 2] = pz + rz * u;
      if (r > zero) {
        const [dw, dy] = [w - ws[r - 1], y - ys[r - 1]];
        tau += Math.sqrt(dw * dw + dy * dy) / (1.5 + 2.1 * smooth(y, 0, 1.6));
      }
      const roll = foam > 0 ? foam * smooth(w, -4.5, -1.5) * (1 - smooth(w, 9, 20)) : 0;
      let white = roll;
      if (mat > 0) white = Math.max(white, mat * smooth(w, spread - 5, spread + 4) * (1 - 0.75 * smooth(w, 12, 40)));
      const rim = Math.abs(r - TIP);
      if (rim < 7 && edge > 0) white = Math.max(white, edge * (1 - rim / 7) ** 1.9);
      const hit = landed > 0 && r <= lipFrom ? (w - landing) * (w - landing) : -1;
      if (hit >= 0) white = Math.max(white, landed * Math.exp(-hit / 2.25));
      if (y > 0.6 && r > zero) white = Math.max(white, upper + ridge * smooth(y / crest, 0.75, 1));
      if (patch > 0) white = Math.max(white, 0.8 * patch * smooth(w, -9, -5) * (1 - smooth(w, 1.2, 4)));
      if (kick > 0) white = Math.max(white, 0.55 * kick * smooth(w, -7, -3) * (1 - smooth(w, 0.6 * wide, wide)));
      let thin = 0;
      if (y >= 0.05) {
        thin = Math.max(Math.min(y / (crest + 0.01), 1) ** 1.6 * sheer, lipped ? curl * 0.9 : 0);
        if (r >= backFrom) thin *= FADE[r - backFrom];
      }
      waters[k * 4] = Math.min(white, 1);
      waters[k * 4 + 1] = thin;
      waters[k * 4 + 2] = r > zero ? tau : w / 1.5;
      waters[k * 4 + 3] = y - bedAt(along, u, length, beach);
      places[k * 3] = reached - e;
      places[k * 3 + 1] = w;
      const boil = Math.max(roll * calming, hit >= 0 ? landed * 0.7 * Math.exp(-hit / 1.69) : 0) * rough;
      places[k * 3 + 2] = boil > 0.02 ? boil : r > zero && r <= TIP ? -dark : 0;
    }
  }

  /** Normaalit naapuripisteistä. */
  function face(c) {
    const [a, b] = [c > 0 ? c - 1 : count - 2, c < count - 1 ? c + 1 : 1].map((n) => n * ROWS);
    const p = points;
    for (let r = 0; r < ROWS; r++) {
      const k = c * ROWS + r;
      const up = (r < ROWS - 1 ? k + 1 : k) * 3;
      const down = (r > 0 ? k - 1 : k) * 3;
      const ahead = (a + r) * 3;
      const behind = (b + r) * 3;
      const ux = p[up] - p[down];
      const uy = p[up + 1] - p[down + 1];
      const uz = p[up + 2] - p[down + 2];
      const vx = p[ahead] - p[behind];
      const vy = p[ahead + 1] - p[behind + 1];
      const vz = p[ahead + 2] - p[behind + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[k * 3] = nx / size;
      normals[k * 3 + 1] = ny / size;
      normals[k * 3 + 2] = nz / size;
    }
  }

  const every = steps.map((e) => (Math.abs(e) < 26 ? 1 : Math.abs(e) < 62 ? 2 : LAZY));
  let turn = 0;
  let drawn = null;

  return {
    object,
    uniforms,
    /** Kärki ja muut kohdat pärskeille: sarakkeen luvut ja kohta maailmassa. */
    pointAt(along, w, y, out) {
      const at = (wave.wrap(along) / length) * samples.length;
      const { position: from, right } = samples[Math.floor(at) % samples.length];
      const rest = (at % 1) * (length / samples.length);
      return out.set(from.x + right.x * (w - FOOT) + right.z * rest, y, from.z + right.z * (w - FOOT) - right.x * rest);
    },
    /** Laudan jälki: matka radalla, kohta poikkileikkauksessa ja voimakkuus 0…1. */
    mark(along, w, strength, width) {
      wave.columnAt(along, drawn ?? along - 8, column);
      let tau = 0;
      if (w < 0) tau = w / 1.5;
      else {
        let before = wave.surface(column, 0);
        for (let n = 1; n <= 10; n++) {
          const y = wave.surface(column, (w * n) / 10);
          tau += Math.hypot(w / 10, y - before) / mix(1.5, 3.6, smooth(y, 0, 1.6));
          before = y;
        }
      }
      const i = Math.floor((wave.wrap(along) / length) * trailSize) * 4;
      marks[i] = tau;
      marks[i + 1] = 0;
      marks[i + 2] = strength;
      marks[i + 3] = width;
      // Seuraavat kohdat valmiiksi samalle korkeudelle, jottei jäljen kärki viuhahda poikki seinämän.
      for (let n = 1; n <= 3; n++) {
        const next = (i + n * 4) % marks.length;
        marks[next] = tau;
        marks[next + 1] = marks[next + 2] = 0;
        marks[next + 3] = width;
      }
    },
    clear() {
      marks.fill(0);
      drawn = null;
    },
    update(dt, front) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600;
      for (let i = 0; i < marks.length; i += 4) marks[i + 1] = Math.min(marks[i + 1] + dt, 30);
      for (let i = 0; i < marks.length; i++) packed[i] = THREE.DataUtils.toHalfFloat(marks[i]);
      trail.needsUpdate = true;
      const all = drawn === null || Math.abs(wave.between(front - drawn)) > 6;
      reached = drawn === null ? front : reached + wave.between(front - drawn);
      drawn = front;
      turn = (turn + 1) % LAZY;
      const due = (c) => all || c % every[c] === turn % every[c] || c === 0 || c === count - 1;
      for (let c = 0; c < count; c++) if (due(c)) shape(c, front);
      for (let c = 0; c < count; c++) if (due(c)) face(c);
      for (const attribute of [position, normal, water, place]) attribute.needsUpdate = true;
    },
    dispose: () => trail.dispose(),
  };
}

