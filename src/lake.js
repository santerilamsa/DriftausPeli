import * as THREE from 'three';
import { DAY_SKY_COLOR, FOG_AMOUNT, SKY_COLOR } from './atmosphere.js';

export const WATER_LEVEL = -0.45;

/** Järven pinta, joka heijastaa taivaan, kuun ja revontulet. ice 1 = jäässä ja osin lumen peitossa. Päivällä (day) haze on sumun määrä ja snow auringon valaiseman lumen väri. */
export function createLake({ x, z, radius }, skyUniforms, noise, ice, { day = false, haze = 1, snow = null } = {}) {
  const uniforms = { ...skyUniforms, noise: { value: noise }, time: { value: 0 }, ice: { value: ice }, haze: { value: haze }, ...(snow && { snowLit: { value: snow } }) };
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
      uniform sampler2D noise;
      uniform float time;
      uniform float ice;
      uniform float haze;
      varying vec3 vWorld;
      ${snow ? 'uniform vec3 snowLit;' : ''}
      ${day ? DAY_SKY_COLOR : SKY_COLOR}
      ${FOG_AMOUNT}
      void main() {
        vec3 ray = vWorld - cameraPosition;
        float dist = length(ray);
        ray /= dist;
        vec2 a = texture2D(noise, vWorld.xz * 0.045 + time * vec2(0.006, 0.004)).ba - 0.5;
        vec2 b = texture2D(noise, vWorld.zx * 0.019 - time * vec2(0.003, 0.005)).ba - 0.5;
        vec2 wave = (a + b) * mix(0.16, 0.035, ice);
        vec3 normal = normalize(vec3(wave.x, 1.0, wave.y));
        vec3 bounce = reflect(ray, normal);
        bounce = normalize(vec3(bounce.x, abs(bounce.y) + mix(0.10, 0.07, ice), bounce.z)); // aallokko nostaa katsetta
        float fresnel = 0.08 + 0.92 * pow(1.0 - max(dot(-ray, normal), 0.0), 4.0);
        // Vastarannan metsä näkyy tummana peilikuvana.
        float angle = atan(bounce.x, bounce.z);
        float trees = 0.15 + 0.035 * sin(angle * 9.0) + 0.03 * abs(sin(angle * 57.0)) + 0.02 * abs(sin(angle * 131.0));
        ${day ? /* glsl */ `
        vec3 shore = hills * 0.55 + 0.7 * hillPatch * smoothstep(0.5, 0.66, texture2D(noise, vec2(angle * 0.9, 0.3)).g);
        vec3 mirrored = mix(shore, skyColor(bounce), smoothstep(trees + 0.01, trees + 0.09, bounce.y));
        float sparkle = smoothstep(0.42, 0.72, 0.5 + 1.4 * (a.x + b.y));
        mirrored = mix(mirrored, horizon, 0.04 + 0.16 * sparkle);
        ` : /* glsl */ `
        vec3 mirrored = skyColor(bounce) * mix(0.16, 1.0, smoothstep(trees - 0.03, trees + 0.03, bounce.y));
        // Kuunsilta: aaltojen kimallus kuun suunnassa
        float toward = max(dot(normalize(ray.xz), normalize(MOON.xz)), 0.0);
        float sparkle = smoothstep(0.42, 0.72, 0.5 + 1.4 * (a.x + b.y) + 0.5 * (texture2D(noise, vWorld.xz * vec2(0.21, 0.34) + time * 0.02).r - 0.5));
        mirrored += stars * vec3(0.62, 0.74, 0.95) * (0.07 * pow(toward, 14.0) + sparkle * (0.9 * pow(toward, 420.0) + 0.16 * pow(toward, 50.0))) * mix(1.0, 0.45, ice);
        mirrored += (1.0 - stars) * horizon * (0.5 + 1.1 * sparkle); // pilvipeitteen hajavalo väreissä
        `}
        vec3 color = mix(vec3(0.004, 0.009, 0.014), mirrored, fresnel);
        if (ice > 0.0) {
          float drift = smoothstep(0.47, 0.60, texture2D(noise, vWorld.xz * 0.017).g + 0.12 * (texture2D(noise, vWorld.xz * 0.31).r - 0.5));
          float crack = 1.0 - smoothstep(0.0, 0.012, abs(texture2D(noise, vWorld.zx * 0.026).g - 0.5));
          ${snow ? /* glsl */ `
          // Päivällä jää on vaalea ja sinertävä, ja sen päällä on tuulen kasaamaa lunta.
          float frost = texture2D(noise, vWorld.xz * 0.42).r;
          vec3 pale = snowLit * mix(vec3(0.42, 0.56, 0.66), vec3(0.66, 0.78, 0.86), smoothstep(0.35, 0.6, texture2D(noise, vWorld.zx * 0.041).g));
          color = mix(pale * (0.92 + 0.16 * frost), mirrored, 0.10 + 0.5 * fresnel);
          color = mix(color, snowLit * 0.95, 0.45 * crack);
          color = mix(color, snowLit * (0.90 + 0.18 * frost), drift);
          ` : /* glsl */ `
          color = mix(color * 1.15 + vec3(0.012, 0.024, 0.036), vec3(0.16, 0.2, 0.27), 0.25 * crack);
          color = mix(color, vec3(0.13, 0.18, 0.27) * (0.85 + 0.3 * texture2D(noise, vWorld.xz * 0.42).r), drift);
          `}
        }
        gl_FragColor = vec4(mix(color, horizon, fogAmount(dist * haze, vWorld.y) * 0.8), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const object = new THREE.Mesh(new THREE.CircleGeometry(radius, 40).rotateX(-Math.PI / 2).translate(x, WATER_LEVEL, z), material);
  object.renderOrder = 1; // puiden taakse jäävää vettä ei lasketa
  return {
    object,
    update(dt) {
      uniforms.time.value += dt;
    },
  };
}
