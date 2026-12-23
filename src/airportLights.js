import * as THREE from 'three';
import { createGlowTexture } from './lamps.js';

export const MAST_HEIGHT = 16;
const AGE = [0.1, 0.16, 0.26];

/**
 * Kaikki kentän valopisteet yhtenä piirtokutsuna. Kaukainen valo ei kutistu olemattomiin, joten rivit näkyvät kiitoradan päähän asti,
 * ja ydin on lähes valkoinen kuten kirkkaassa lampussa. blink vilkuttaa valoa.
 */
export function createLightPoints(lights, time) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: createGlowTexture() }, time },
    vertexShader: /* glsl */ `
      attribute vec2 star;
      uniform float time;
      varying vec2 vAt;
      varying vec3 vTone;
      varying float vRays;
      void main() {
        vec4 view = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float dist = length(view.xyz);
        // Hehku tuodaan hieman kohti kameraa, jottei oma valaisin leikkaa sitä.
        view.xyz *= 1.0 - min(0.5 / dist, 0.4);
        float size = length(instanceMatrix[0].xyz);
        // Lähellä hehku kutistuu, jotta itse valaisin näkyy.
        view.xy += position.xy * max(size * mix(0.45, 1.0, smoothstep(4.0, 26.0, dist)), dist * 0.0105 * min(size, 1.9));
        vAt = position.xy * 2.0;
        vRays = star.x;
        float pulse = star.y > 0.0 ? 0.08 + 0.92 * pow(max(sin(time * 3.4 + star.y * 40.0), 0.0), 6.0) : 1.0;
        vTone = instanceColor * pulse * exp(-dist * 0.00085) * smoothstep(0.8, 3.0, dist);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vAt;
      varying vec3 vTone;
      varying float vRays;
      void main() {
        float glow = texture2D(map, vAt * 0.5 + 0.5).a;
        float r = length(vAt);
        float rim = max(1.0 - r, 0.0);
        float core = smoothstep(0.34, 0.06, r);
        float angle = atan(vAt.y, vAt.x);
        float rays = vRays > 0.0 ? vRays * (pow(abs(cos(angle * 3.0 + 0.3)), 90.0) + 0.5 * pow(abs(cos(angle * 3.0 + 1.1)), 140.0)) * exp(-r * 4.6) * rim * 1.3 : 0.0;
        float strength = max(vTone.r, max(vTone.g, vTone.b));
        gl_FragColor = vec4(vTone * (glow * 0.8 * smoothstep(0.0, 0.7, rim) + 0.16 * rim * rim * rim + 0.9 * core + rays) + strength * core * 0.42, 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const plane = new THREE.CircleGeometry(0.5, 8);
  plane.setAttribute('star', new THREE.InstancedBufferAttribute(Float32Array.from(lights.flatMap(({ rays = 0, blink = 0 }) => [rays, blink])), 2));
  const mesh = new THREE.InstancedMesh(plane, material, lights.length);
  const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
  lights.forEach(({ x, y, z, color, power, size }, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
    mesh.setColorAt(i, tint.set(color).convertLinearToSRGB().multiplyScalar(power));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.6;
  return mesh;
}

/** Asematason mastot valaisevat maan ja rakennukset (lampLight.js). Pisteet ovat yhtä korkealla ja hieman mastojen edessä. */
export function createFloodlights(masts, lit) {
  const positions = masts.map(({ x, z, turn }) => new THREE.Vector3(x + Math.sin(turn) * 5, MAST_HEIGHT, z + Math.cos(turn) * 5));
  return { object: new THREE.Group(), lit, age: AGE, positions, burning: lit ? positions : [], reflections: () => [] };
}
