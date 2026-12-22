import * as THREE from 'three';
import { FOG_AMOUNT, daySky, daySkyColor } from './atmosphere.js';

const HAZE = 1.5; // merellä on enemmän usvaa kuin maalla

/** Meri päivällä: aallot peilaavat taivasta, auringon alla kimaltaa, ja taivaanranta katoaa usvaan. */
export function createSea(geometry, theme, noise) {
  const uniforms = {
    ...daySky(theme, noise),
    time: { value: 0 },
    haze: { value: (theme.haze ?? 1) * HAZE },
    sunLight: { value: new THREE.Color(theme.sun.color).multiplyScalar(theme.sun.light) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float haze;
      uniform vec3 sunLight;
      varying vec3 vWorld;
      ${daySkyColor(theme.sky)}
      ${FOG_AMOUNT}
      void main() {
        vec3 ray = vWorld - cameraPosition;
        float dist = length(ray);
        ray /= dist;
        // Pitkä maininki ja sen päällä tuulen väreet. Kaukana väreet sulavat yhteen.
        vec2 swell = texture2D(clouds, vWorld.xz * vec2(0.011, 0.017) + time * vec2(0.004, 0.006)).ba - 0.5;
        vec2 chop = texture2D(clouds, vWorld.zx * 0.053 - time * vec2(0.011, 0.007)).ba - 0.5;
        vec2 ripple = texture2D(clouds, vWorld.xz * 0.19 + time * vec2(-0.02, 0.027)).ba - 0.5;
        float calm = exp(-dist * 0.006);
        vec2 slope = 0.16 * swell + (0.12 * chop + 0.10 * ripple) * mix(0.35, 1.0, calm);
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 bounce = reflect(ray, normal);
        bounce = normalize(vec3(bounce.x, abs(bounce.y) + 0.07, bounce.z));
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-ray, normal), 0.0), 5.0);
        vec3 body = mix(vec3(0.016, 0.050, 0.058), vec3(0.030, 0.082, 0.086), smoothstep(-0.12, 0.14, swell.x + chop.y));
        vec3 color = mix(body, min(skyColor(bounce), vec3(1.6)), fresnel * 0.92);
        // Auringon silta: aallot, joiden kylki kääntyy aurinkoon, välähtävät.
        float toward = max(dot(reflect(ray, normal), sunDirection), 0.0);
        color += sunLight * (0.55 * pow(toward, 420.0) + 0.05 * pow(toward, 40.0));
        float mist = max(fogAmount(dist * haze, 1.0), smoothstep(230.0, 460.0, dist));
        gl_FragColor = vec4(mix(color, horizon, mist), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return {
    object: new THREE.Mesh(geometry, material),
    update(dt) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600;
    },
  };
}
