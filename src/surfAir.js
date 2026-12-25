import * as THREE from 'three';
import { createRandom } from './random.js';

/** Liekit nuotioissa ja soihduissa: kamera näkee aina kuvan edestä, ja kohina nousee ylöspäin. Päivällä liekki on hento. */
export function createFires(places, noise, day) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, noiseMap: { value: noise } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.19;
        vec4 at = viewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float size = instanceMatrix[0].x;
        at.xyz += vec3(position.x * size * 0.8, 0.0, 0.0) + (viewMatrix * vec4(0.0, (position.y + 0.5) * size, 0.0, 0.0)).xyz;
        gl_Position = projectionMatrix * at;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform sampler2D noiseMap;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float up = vUv.y;
        float lick = texture2D(noiseMap, vec2(vUv.x * 0.33 + vSeed, up * 0.25 - time * 0.55)).g + 0.5 * texture2D(noiseMap, vec2(vUv.x * 0.8 - vSeed, up * 0.5 - time * 0.95)).g - 0.75;
        float x = (vUv.x - 0.5) * 2.0 + lick * up * 1.5;
        float body = 1.0 - smoothstep(0.0, 1.0, abs(x) / (0.62 * pow(1.0 - up, 0.75) * smoothstep(-0.08, 0.16, up) + 0.001));
        float heat = clamp(body * 1.7 - up * 0.75 + lick * 0.9, 0.0, 1.0);
        vec3 color = mix(vec3(0.9, 0.13, 0.01), vec3(1.0, 0.62, 0.16), smoothstep(0.15, 0.6, heat)) + vec3(0.4, 0.4, 0.22) * smoothstep(0.65, 1.0, heat);
        gl_FragColor = vec4(color * smoothstep(0.02, 0.3, heat) * ${day ? '0.75' : '2.2'}, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const object = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, places.length);
  places.forEach(({ x, y, z, size }, i) => object.setMatrixAt(i, new THREE.Matrix4().makeScale(size, size, size).setPosition(x, y, z)));
  object.frustumCulled = false;
  object.renderOrder = 1.2;
  return {
    object,
    update(dt) {
      material.uniforms.time.value = (material.uniforms.time.value + dt) % 3600;
    },
  };
}

/** Lokki: runko, kolmesta osasta taittuvat siivet mustin kärjin ja pyrstö. flap on siiven osuus kärkeen 0…1. */
function createGull() {
  const [position, normal, color, flap] = [[], [], [], []];
  const [white, grey, dark, beak] = [[0.86, 0.87, 0.87], [0.52, 0.56, 0.60], [0.05, 0.05, 0.06], [0.85, 0.55, 0.12]];
  const face = (points, tone, bends, up = [0, 1, 0]) => points.forEach((point, i) => {
    position.push(...point);
    normal.push(...up);
    color.push(...(Array.isArray(tone[0]) ? tone[i] : tone));
    flap.push(bends[i]);
  });
  const rings = [[-0.30, 0.015], [-0.23, 0.055], [-0.08, 0.085], [0.12, 0.07], [0.27, 0.02]];
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < 6; i++) {
    const [a, b] = [(i / 6) * 6.283, ((i + 1) / 6) * 6.283];
    const at = ([z, size], angle) => [Math.cos(angle) * size, Math.sin(angle) * size, z];
    const up = [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0];
    face([at(rings[r], a), at(rings[r], b), at(rings[r + 1], a), at(rings[r + 1], a), at(rings[r], b), at(rings[r + 1], b)], white, [0, 0, 0, 0, 0, 0], up);
  }
  face([[-0.012, 0, -0.29], [0.012, 0, -0.29], [0, -0.012, -0.38]], beak, [0, 0, 0]);
  face([[-0.03, 0, 0.24], [0.03, 0, 0.24], [-0.09, 0, 0.42]], white, [0, 0, 0]);
  face([[0.03, 0, 0.24], [0.09, 0, 0.42], [-0.09, 0, 0.42]], white, [0, 0, 0]);
  for (const side of [-1, 1]) {
    const spots = [[0.05, -0.11, 0.10], [0.30, -0.17, 0.06], [0.56, -0.07, 0.10], [0.74, 0.07, 0.11]];
    for (let n = 0; n < 3; n++) {
      const [[x0, f0, b0], [x1, f1, b1]] = [spots[n], spots[n + 1]];
      const [t0, t1] = [n === 2 ? grey : grey, n === 2 ? dark : grey];
      const quad = [[side * x0, 0.03, f0], [side * x0, 0.03, b0], [side * x1, 0.03, f1], [side * x1, 0.03, f1], [side * x0, 0.03, b0], [side * x1, 0.03, b1]];
      face(quad, [t0, t0, t1, t1, t0, t1], [x0, x0, x1, x1, x0, x1].map((x) => x / 0.74));
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['flap', flap, 1]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  return geometry;
}

/** Lokit kaartelevat rannan ja laguunin yllä: välillä ne räpyttävät, välillä liitävät. */
export function createGulls(count, shore, stage, theme) {
  const random = createRandom(26);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: theme.sun ? 0x2a3036 : 0x05070a });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float flap;\nattribute float beat;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        transformed.y += abs(position.x) * (0.22 + beat) * (1.0 - 0.55 * flap);
        transformed.x *= 1.0 - 0.12 * abs(beat) * flap;`);
  };
  const geometry = createGull();
  const beats = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('beat', beats);
  const object = new THREE.InstancedMesh(geometry, material, count);
  object.frustumCulled = false;
  const birds = Array.from({ length: count }, (_, n) => {
    const along = n % 2 ? stage + (random() - 0.5) * 120 : random() * shore.length;
    const { x, z } = shore.water(along, -22 - random() * 26);
    return { x, z, y: 7 + random() * 15, reach: 9 + random() * 20, speed: (6.5 + random() * 3) * (random() < 0.5 ? -1 : 1), phase: random() * 40 };
  });
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  let time = 0;
  function update(dt) {
    time = (time + dt) % 3600;
    birds.forEach(({ x, y, z, reach, speed, phase }, i) => {
      const angle = phase + (time * speed) / reach;
      const wide = reach * (1 + 0.25 * Math.sin(angle * 0.5 + phase));
      const way = Math.sign(speed);
      dummy.position.set(x + Math.cos(angle) * wide, y + 1.6 * Math.sin(time * 0.4 + phase), z + Math.sin(angle) * wide);
      dummy.rotation.set(0, Math.atan2(way * Math.sin(angle), -way * Math.cos(angle)), way * 0.42);
      dummy.scale.setScalar(1.15);
      dummy.updateMatrix();
      object.setMatrixAt(i, dummy.matrix);
      const busy = Math.min(Math.max(Math.sin(time * 0.55 + phase * 3) * 3, 0), 1);
      beats.setX(i, 0.62 * busy * Math.sin(time * 15 + phase * 9));
    });
    object.instanceMatrix.needsUpdate = true;
    beats.needsUpdate = true;
  }
  update(0);
  return { object, update };
}
