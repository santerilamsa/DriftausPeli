import * as THREE from 'three';
import { HEADLIGHT } from './headlights.js';

const FLAKES = 2400;
const BOX = 34; // hiutaleet kiertävät kameran ympärillä tämän kokoisessa kuutiossa

const GLINTS = 420;
const FROST_BOX = 20;

/** Kirkkaan pakkaspäivän ilmassa leijuvat jääkiteet. Ne välähtävät hetken kerrallaan, kirkkaimmin aurinkoa päin. */
export function createFrost({ from }) {
  const seeds = Float32Array.from({ length: GLINTS * 3 }, () => Math.random() * FROST_BOX);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, toSun: { value: new THREE.Vector3(...from).normalize() } },
    vertexShader: /* glsl */ `
      uniform float time;
      uniform vec3 toSun;
      varying float vGlint;
      void main() {
        vec3 fall = vec3(time * 0.22, -time * (0.10 + 0.10 * fract(position.x)), 0.25 * sin(time * 0.3 + position.x));
        vec3 p = mod(position + fall - cameraPosition, ${FROST_BOX.toFixed(1)}) - ${(FROST_BOX / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(14.0 / -view.z, 1.5, 3.2);
        float toward = max(dot(normalize(p), toSun), 0.0);
        float turn = max(sin(time * (1.4 + fract(position.y) * 1.8) + position.z * 9.0), 0.0);
        vGlint = pow(turn, 14.0) * (0.25 + 0.75 * toward * toward) * smoothstep(${(FROST_BOX / 2).toFixed(1)}, 5.0, length(p)) * smoothstep(1.0, 2.5, -view.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vGlint;
      void main() {
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * vGlint * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return {
    object: points,
    update(dt) {
      material.uniforms.time.value += dt;
    },
  };
}

/** Lumisade, jonka liike lasketaan kokonaan näytönohjaimella. share on hiutaleiden osuus täydestä sateesta. */
export function createSnowfall(share = 1) {
  const seeds = Float32Array.from({ length: Math.round(FLAKES * share) * 3 }, () => Math.random() * BOX);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, scale: { value: 600 } },
    vertexShader: /* glsl */ `
      ${HEADLIGHT}
      uniform float time;
      uniform float scale;
      varying float vAlpha;
      varying float vLit;
      void main() {
        vec3 fall = vec3(sin(time * 0.7 + position.y) * 0.5 + time * 0.6, -time * (1.1 + fract(position.x) * 0.7), cos(time * 0.5 + position.x) * 0.5);
        vec3 p = mod(position + fall - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.06 * scale / -view.z, 1.4, 5.0);
        vAlpha = smoothstep(${(BOX / 2).toFixed(1)}, 6.0, length(p)) * smoothstep(0.8, 2.5, -view.z);
        vLit = 0.75 + min(0.05 * headBeam(p + cameraPosition - headPlace).x, 1.1); // ajovaloissa hiutaleet hohtavat
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vLit;
      void main() {
        float round = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.72, 0.8, 0.92) * vLit, round * vAlpha * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  material.userData.headlit = true;
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return {
    object: points,
    update(dt) {
      material.uniforms.time.value += dt;
    },
  };
}
