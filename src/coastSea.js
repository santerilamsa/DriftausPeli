import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { COAST_SKY_COLOR, coastSky } from './coastSky.js';

const FAR = 3600; // meren reuna keskipisteestä (m): taivaanranta on tasainen myös ylätieltä
const MIDDLE = [-250, -140];

/** Meren pinta: tiheämpi rannan lähellä, jotta korkeuserot ja leikkaukset osuvat kohdalleen. */
function createSurface() {
  const rings = [0, 120, 260, 420, 650, 1000, 1700, FAR];
  const around = 40;
  const position = [MIDDLE[0], 0, MIDDLE[1]];
  const index = [];
  rings.slice(1).forEach((radius, ring) => {
    for (let k = 0; k < around; k++) {
      const angle = (k / around) * Math.PI * 2;
      position.push(MIDDLE[0] + Math.cos(angle) * radius, 0, MIDDLE[1] + Math.sin(angle) * radius);
      const [a, b] = [1 + ring * around + k, 1 + ring * around + ((k + 1) % around)];
      if (ring === 0) index.push(0, b, a);
      else index.push(a - around, b - around, a, a, b - around, b);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Pohjan korkeus kuvana: siitä vesi tietää, missä on matalaa ja missä aalto murtuu rantaan. */
function createSeaBed({ left, top, cell, columns, rows, heights }) {
  const data = Uint8Array.from(heights, (height) => Math.min(Math.max((height + 9) * 25.5, 0), 255));
  const map = new THREE.DataTexture(data, columns, rows, THREE.RedFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return { map, area: new THREE.Vector4(left - cell / 2, top - cell / 2, 1 / (columns * cell), 1 / (rows * cell)) };
}

/**
 * Meri: pitkä maininki ja tuulen väreet peilaavat kentän omaa iltataivasta, matala aurinko tekee veteen valon sillan,
 * ja rannassa on vaahtoa. ground on maaston korkeusruudukko.
 */
export function createCoastSea(ground, theme, noise) {
  const bed = createSeaBed(ground);
  const day = Boolean(theme.sun);
  const uniforms = {
    ...coastSky(theme, noise),
    time: { value: 0 },
    haze: { value: theme.haze ?? 1 },
    bedMap: { value: bed.map },
    bedArea: { value: bed.area },
    deep: { value: new THREE.Color(theme.sea.deep) },
    shallow: { value: new THREE.Color(theme.sea.shallow) },
    foamColor: { value: new THREE.Color(theme.sea.foam) },
    sparkle: { value: theme.sea.sparkle },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float haze;
      uniform sampler2D bedMap;
      uniform vec4 bedArea;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform vec3 foamColor;
      uniform float sparkle;
      varying vec3 vWorld;
      ${COAST_SKY_COLOR}
      ${FOG_AMOUNT}
      void main() {
        vec3 ray = vWorld - cameraPosition;
        float dist = length(ray);
        ray /= dist;
        vec4 swell = texture2D(clouds, vWorld.xz * vec2(0.0085, 0.013) + time * vec2(0.0035, 0.0052));
        vec4 chop = texture2D(clouds, vWorld.zx * 0.047 - time * vec2(0.0105, 0.007));
        vec4 ripple = texture2D(clouds, vWorld.xz * 0.21 + time * vec2(-0.021, 0.028));
        float calm = exp(-dist * 0.0045);
        vec2 slope = 0.15 * (swell.ba - 0.5) + (0.15 * (chop.ba - 0.5) + 0.12 * (ripple.ba - 0.5)) * mix(0.25, 1.0, calm);
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 bounce = reflect(ray, normal);
        bounce = normalize(vec3(bounce.x, abs(bounce.y) + 0.16, bounce.z)); // aallokko kallistuu katsojaan päin
        float facing = max(dot(-ray, normal), 0.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
        // Kaukana aaltojen kyljet näkyvät enemmän kuin tasainen pinta.
        fresnel *= mix(0.85, 0.42, smoothstep(30.0, 300.0, dist));
        vec2 place = (vWorld.xz - bedArea.xy) * bedArea.zw;
        float known = step(0.0, min(min(place.x, 1.0 - place.x), min(place.y, 1.0 - place.y)));
        float depth = mix(9.0, 9.0 - texture2D(bedMap, place).r * 10.0, known);
        float crest = smoothstep(-0.10, 0.16, swell.b - 0.5 + 0.6 * (chop.a - 0.5));
        vec3 body = mix(deep * (0.7 + 0.6 * crest), shallow, exp(-max(depth, 0.0) * 0.55));
        vec3 color = mix(body, mirrorSky(bounce), fresnel);

        // Valon silta: aurinkoon kääntyvät aallon kyljet välähtävät, kaukana ne sulavat yhdeksi nauhaksi.
        vec3 halfway = normalize(sunDirection - ray);
        vec2 tilt = halfway.xz / halfway.y - 0.8 * slope; // kaltevuus, jolla aalto peilaa auringon
        float grain = smoothstep(0.40, 0.70, 0.6 * ripple.r + 0.4 * chop.g);
        float lane = exp(-dot(tilt, tilt) * 85.0);
        vec3 bridge = sunColor * sparkle * lane * mix(0.25 + 2.4 * grain, 1.0, smoothstep(80.0, 900.0, dist)) * (0.35 + 0.65 * smoothstep(0.35, 0.65, swell.r + 0.4 * (chop.b - 0.5)));

        // Rantaan lyövät aallot ja kivien ympärille jäävä vaahto
        if (depth < 3.2) {
          float lace = 0.6 * texture2D(clouds, vWorld.xz * 0.16 + time * vec2(0.006, -0.009)).r + 0.4 * ripple.g;
          float beat = fract(depth * 0.42 + time * 0.085 + 0.9 * swell.r);
          float roller = smoothstep(0.80, 0.97, beat) * smoothstep(1.0, 0.985, beat) * smoothstep(3.0, 1.2, depth);
          float wash = smoothstep(0.95, 0.0, depth + 0.45 * sin(time * 0.53 + 6.0 * swell.r));
          float foam = clamp(max(roller * 1.1, wash * 1.25) * smoothstep(0.30, 0.56, lace + 0.22 * wash), 0.0, 1.0);
          color = mix(color, foamColor, 0.85 * foam);
        }
        ${day ? /* glsl */ `
        // Tuulen puhkomia vaahtopäitä ulompana
        float cap = smoothstep(0.655, 0.72, 0.5 * chop.r + 0.5 * ripple.r) * smoothstep(0.50, 0.62, swell.g) * step(3.0, depth);
        color = mix(color, foamColor, 0.45 * cap * exp(-dist * 0.003));` : ''}

        vec3 rim = evening(normalize(vec3(ray.x, 0.004, ray.z)));
        float mist = max(fogAmount(dist * haze, 1.0), smoothstep(900.0, 3300.0, dist) * 0.94);
        gl_FragColor = vec4(mix(color, rim, mist) + bridge * (1.0 - 0.45 * mist), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const object = new THREE.Mesh(createSurface(), material);
  object.renderOrder = 0.8; // maan jälkeen, jotta rannan alle jäävää vettä ei lasketa
  return {
    object,
    update(dt) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600;
    },
    dispose: () => bed.map.dispose(),
  };
}
