import * as THREE from 'three';

const MOST = 1600;
const GRAVITY = 9.8;

/**
 * Vesipisarat ja -riekaleet: jokainen lentää painovoiman mukaan ja venyy lentosuuntaansa, joten tiheä parvi näyttää
 * laudan reunasta aukeavalta viuhkalta. Kaikki piirtyvät yhdellä kutsulla.
 */
export function createSurfSpray() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const [spot, way] = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('spot', spot); // paikka ja koko
  geometry.setAttribute('way', way); // nopeus ja peittävyys
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { tone: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec4 spot;
      attribute vec4 way;
      varying vec2 vUv;
      varying float vStrength;
      varying float vTorn;
      void main() {
        vUv = position.xy;
        vStrength = way.w;
        vTorn = fract(spot.w * 137.0 + float(gl_InstanceID) * 0.37);
        vec4 at = viewMatrix * vec4(spot.xyz, 1.0);
        vec3 toward = (viewMatrix * vec4(way.xyz, 0.0)).xyz;
        float speed = length(toward.xy);
        vec2 ahead = speed > 0.01 ? toward.xy / speed : vec2(0.0, 1.0);
        vec2 wide = vec2(ahead.y, -ahead.x);
        at.xy += (ahead * position.y * (1.0 + min(speed * 0.16, 1.7)) + wide * position.x) * spot.w;
        gl_Position = projectionMatrix * at;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 tone;
      varying vec2 vUv;
      varying float vStrength;
      varying float vTorn;
      void main() {
        float r = length(vUv);
        float round = atan(vUv.y, vUv.x);
        float edge = 0.82 + 0.09 * sin(round * 2.0 + vTorn * 20.0) + 0.07 * sin(round * 5.0 + vTorn * 47.0);
        float alpha = (1.0 - smoothstep(edge * 0.45, edge, r)) * vStrength;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(tone * (0.88 + 0.18 * vUv.y), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false,
  });
  const object = new THREE.Mesh(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = 1.3;
  let drops = [];
  return {
    object,
    setTone: (color) => material.uniforms.tone.value.copy(color),
    clear() {
      drops = [];
      geometry.instanceCount = 0;
    },
    /** size on pisaran säde (m) ja sheet kertoo, onko se ohutta vesikalvoa, joka hajoaa lennossa. */
    spawn(x, y, z, vx, vy, vz, size, strength, sheet = false) {
      if (drops.length >= MOST) return;
      drops.push({ x, y, z, vx, vy, vz, size, strength, sheet, age: 0, life: (sheet ? 0.42 : 0.75) * (0.7 + 0.6 * Math.random()), floor: y - 1.2 });
    },
    update(dt) {
      drops = drops.filter((drop) => (drop.age += dt) < drop.life && drop.y > drop.floor);
      drops.forEach((drop, i) => {
        const drag = Math.exp(-(drop.sheet ? 1.9 : 0.7) * dt);
        drop.vx *= drag;
        drop.vz *= drag;
        drop.vy = drop.vy * drag - GRAVITY * dt;
        drop.x += drop.vx * dt;
        drop.y += drop.vy * dt;
        drop.z += drop.vz * dt;
        const t = drop.age / drop.life;
        spot.array.set([drop.x, drop.y, drop.z, drop.size * (drop.sheet ? 1 + 1.6 * t : 1 - 0.4 * t)], i * 4);
        way.array.set([drop.vx, drop.vy, drop.vz, drop.strength * (1 - t) ** (drop.sheet ? 1.1 : 0.5)], i * 4);
      });
      geometry.instanceCount = drops.length;
      spot.needsUpdate = way.needsUpdate = true;
    },
  };
}
