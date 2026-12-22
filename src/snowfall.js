import * as THREE from 'three';

const FLAKES = 1600;
const BOX = 34; // hiutaleet kiertävät kameran ympärillä tämän kokoisessa kuutiossa

/** Lumisade, jonka liike lasketaan kokonaan näytönohjaimella. */
export function createSnowfall() {
  const seeds = Float32Array.from({ length: FLAKES * 3 }, () => Math.random() * BOX);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, scale: { value: 600 } },
    vertexShader: /* glsl */ `
      uniform float time;
      uniform float scale;
      varying float vAlpha;
      void main() {
        vec3 fall = vec3(sin(time * 0.7 + position.y) * 0.5 + time * 0.6, -time * (1.1 + fract(position.x) * 0.7), cos(time * 0.5 + position.x) * 0.5);
        vec3 p = mod(position + fall - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.045 * scale / -view.z, 1.0, 7.0);
        vAlpha = smoothstep(${(BOX / 2).toFixed(1)}, 6.0, length(p)) * smoothstep(0.8, 2.5, -view.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float round = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(0.72, 0.8, 0.92, round * vAlpha * 0.75);
      }
    `,
    transparent: true,
    depthWrite: false,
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
