import * as THREE from 'three';
import { HEADLIGHT } from './headlights.js';

const FLAKES = 2400;
const BOX = 34; // hiutaleet kiertävät kameran ympärillä tämän kokoisessa kuutiossa

/** Lumisade, jonka liike lasketaan kokonaan näytönohjaimella. */
export function createSnowfall() {
  const seeds = Float32Array.from({ length: FLAKES * 3 }, () => Math.random() * BOX);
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
