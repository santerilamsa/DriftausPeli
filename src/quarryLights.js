import * as THREE from 'three';
import { lampAge } from './lampLight.js';
import { createGlowTexture } from './lamps.js';
import { MAST_HEIGHT } from './quarryPlan.js';
import { createRandom } from './random.js';

const COLD = 0xe9f0ff;
const WARM = 0xff9a3a;
/** Mastojen sävy vuorotellen: joka kolmas on oranssi. */
export const isWarm = (n) => n % 3 === 1;

/**
 * Hehkut: valonheittimien ympärillä pölyinen kehä ja tähtimäiset säteet, kaukana kylän ikkunat. Kaikki ovat yksi piirtokutsu.
 * lights: { x, y, z, color, power, size, rays }. rays 0…1 on säteiden voimakkuus, ja kaukainen valo ei kutistu olemattomiin.
 */
export function createHalos(lights) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: createGlowTexture() } },
    vertexShader: /* glsl */ `
      attribute vec2 star;
      varying vec2 vAt;
      varying vec3 vTone;
      varying float vRays;
      varying float vTurn;
      void main() {
        vec4 view = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float dist = length(view.xyz);
        // Hehku tuodaan hieman kohti kameraa, jottei oma valaisin leikkaa sitä.
        view.xyz *= 1.0 - min(2.5 / dist, 0.5);
        view.xy += position.xy * max(length(instanceMatrix[0].xyz), dist * 0.011);
        vAt = position.xy * 2.0;
        vRays = star.x;
        vTurn = star.y;
        vTone = instanceColor * exp(-dist * 0.0011) * smoothstep(3.0, 14.0, dist);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vAt;
      varying vec3 vTone;
      varying float vRays;
      varying float vTurn;
      void main() {
        float glow = texture2D(map, vAt * 0.5 + 0.5).a;
        float r = length(vAt);
        float angle = atan(vAt.y, vAt.x) + vTurn;
        float spokes = pow(abs(cos(angle * 4.0)), 90.0) + 0.55 * pow(abs(cos(angle * 4.0 + 0.72)), 140.0);
        float rays = vRays * spokes * exp(-r * 4.6) * (1.0 - r) * 1.3;
        // Hehku lasketaan suoraan näytön sävyinä, jottei sen himmeä reuna näy kiekkona.
        float rim = max(1.0 - r, 0.0);
        gl_FragColor = vec4(vTone * (glow * 0.95 * smoothstep(0.0, 0.7, rim) + 0.2 * rim * rim * rim + max(rays, 0.0)), 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const plane = new THREE.CircleGeometry(0.5, 10);
  const mesh = new THREE.InstancedMesh(plane, material, lights.length);
  plane.setAttribute('star', new THREE.InstancedBufferAttribute(Float32Array.from(lights.flatMap(({ rays = 0, x, z }) => [rays, (x * 0.37 + z * 0.11) % 0.8])), 2));
  const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
  lights.forEach(({ x, y, z, color, power, size }, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
    mesh.setColorAt(i, tint.set(color).convertLinearToSRGB().multiplyScalar(power));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.6;
  mesh.userData.glow = material.uniforms.map;
  return mesh;
}

const AGE = [0.08, 0.56, 0.95]; // valkoisen ja oranssin heittimen ero (lampTone tiedostossa lampLight.js)

/** Valopiste, jonka paikasta laskettu ikä antaa halutun sävyn. Piste siirtyy enintään pari metriä. */
function toned({ x, y, z, warm }) {
  const steps = [0, 1, -1, 2, -2, 3, -3];
  const options = steps.flatMap((dx) => steps.map((dz) => [Math.round(x) + dx + 0.5, Math.round(z) + dz + 0.5]))
    .sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z));
  const [px, pz] = options.find(([a, b]) => (warm ? lampAge({ x: a, z: b }) > 0.88 : lampAge({ x: a, z: b }) < 0.12)) ?? options[0];
  return new THREE.Vector3(px, y, pz);
}

/** Yön valot: mastot, koneiden heittimet, pölyinen hehku ja kaukaisen kylän ikkunat. giant on jättikaivukoneen valopisteet kentän koordinaateissa. */
export function createQuarryLights({ masts, machines, shape: { farGround } }, giant, lit) {
  const group = new THREE.Group();
  const heads = masts.map(({ x, y, z, turn }, n) => ({ x: x + Math.cos(turn) * 0.4 - Math.sin(turn) * 0.6, y: y + MAST_HEIGHT - 0.15, z: z - Math.sin(turn) * 0.4 - Math.cos(turn) * 0.6, warm: isWarm(n) }));
  // Koneiden työvalot valaisevat myös maata, jos lähellä ei ole mastoa.
  const spots = [
    ...machines.filter(({ kind }) => kind === 'crusher').map(({ x, y, z }) => ({ x, y: y + 8.6, z, warm: true })),
    ...giant.filter((_, n) => [5, 7, 9].includes(n)).map(({ x, y, z }) => ({ x, y: Math.min(y, 13), z, warm: false })),
  ].filter(({ x, z }) => heads.every((head) => Math.hypot(head.x - x, head.z - z) > 34));
  const positions = [...heads, ...spots].map(toned);
  if (lit) {
    const random = createRandom(67);
    const lights = [
      ...heads.map(({ x, y, z, warm }) => ({ x, y, z, color: warm ? WARM : COLD, power: 1.05, size: 11, rays: 1 })),
      ...giant.map(({ x, y, z, warm, power }) => ({ x, y, z, color: warm ? WARM : COLD, power: 1.1 * power, size: 15, rays: 1 })),
      ...machines.flatMap(({ kind, x, y, z, turn }) => {
        const height = { crusher: 8.6, excavator: 3.6, truck: 1.6, loader: 3.7 }[kind];
        const out = { crusher: -2, excavator: 1.7, truck: 5.3, loader: 0.8 }[kind];
        if (!height) return [];
        return [{ x: x + Math.sin(turn) * out, y: y + height, z: z + Math.cos(turn) * out, color: kind === 'truck' ? WARM : COLD, power: 0.7, size: 6, rays: 0.7 }];
      }),
      // Valaistun pölyn laaja, himmeä kajo koneiden ympärillä
      ...giant.filter((_, n) => n % 4 === 0).map(({ x, y, z, warm }) => ({ x, y: y - 3, z, color: warm ? 0xff8a34 : 0xb8b0a0, power: 0.26, size: 70 })),
      ...heads.filter((_, n) => n % 3 === 0).map(({ x, y, z, warm }) => ({ x, y: y - 3, z, color: warm ? 0xff8a34 : 0xb8a88c, power: 0.2, size: 38 })),
      ...machines.filter(({ kind }) => kind === 'crusher').map(({ x, y, z }) => ({ x, y: y + 6, z, color: 0xff9a48, power: 0.3, size: 46 })),
    ];
    // Kylä kaukana etelässä ja muutama yksinäinen valo sivuilla
    for (const [left, right, near, far, homes] of [[-620, -180, 620, 1050, 90], [-120, 260, 700, 1250, 70], [320, 760, 520, 900, 26], [-980, -700, 420, 900, 18]]) {
      for (let n = 0; n < homes; n++) {
        const [x, z] = [left + random() * (right - left), near + random() ** 1.6 * (far - near)];
        const cold = random() < 0.22;
        lights.push({ x, y: farGround.at(x, z) + 4 + random() * 5, z, color: cold ? 0xdfe8ff : 0xffa850, power: 1.3 + random() * 1.6, size: 5, rays: 0.15 });
      }
    }
    group.add(createHalos(lights));
  }
  return { object: group, lit, age: AGE, positions, burning: lit ? positions : [], reflections: () => [], dispose: () => group.children[0]?.userData.glow.value.dispose() };
}
