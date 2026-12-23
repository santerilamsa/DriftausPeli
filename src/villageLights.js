import * as THREE from 'three';
import { createGlowTexture, createHaloMaterial } from './lamps.js';
import { STREET_LAMP } from './villageModels.js';

const VIEW_AHEAD = 22;
const REFLECTION = 300;

/**
 * Yön valot. Vuorella on harvassa katuvaloja, ja kylässä lyhtyrivit valaisevat auton ja kasvit näkymättöminä valopisteinä:
 * talojen ja kiveyksen valo on laskettu valmiiksi (village.js). Päivällä (lit = false) mikään ei pala.
 */
export function createVillageLights({ lamps, lanterns, vending, shape: { samples }, street }, lit) {
  const group = new THREE.Group();
  const heads = lamps.map(({ x, y, z, turn }) => new THREE.Vector3(x + Math.cos(turn) * STREET_LAMP.arm, y + STREET_LAMP.height - 0.15, z - Math.sin(turn) * STREET_LAMP.arm));
  const rows = [];
  for (let n = 5; n < street.length; n += 9) {
    const { position, right } = samples[street[n]];
    const side = Math.round(n / 9) % 2 ? 1 : -1;
    rows.push(new THREE.Vector3(position.x + right.x * side * 4.6, position.y + 4.4, position.z + right.z * side * 4.6));
  }
  const positions = [...heads, ...rows];
  if (lit) {
    const spots = [
      ...lanterns.map(({ x, y, z, size }) => ({ x, y, z, size: 1.5 * size, color: 0xff5a1c, power: 0.42 })),
      ...heads.map(({ x, y, z }) => ({ x, y, z, size: 6.5, color: 0xffa050, power: 0.9 })),
      ...vending.map(({ x, y, z, turn }) => ({ x: x + Math.cos(turn) * 0.5, y: y + 1.3, z: z - Math.sin(turn) * 0.5, size: 3.6, color: 0x9cc8ff, power: 0.4 })),
    ];
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), createHaloMaterial(createGlowTexture(), 0xffffff), spots.length);
    halos.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvPosition.xyz *= 1.0 - min(0.35 / length(mvPosition.xyz), 0.5);
        mvPosition.xy += position.xy * max(length(instanceMatrix[0].xyz), -mvPosition.z * 0.022);
        gl_Position = projectionMatrix * mvPosition;
      `);
    };
    halos.material.customProgramCacheKey = () => 'village-halo';
    const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
    spots.forEach(({ x, y, z, size, color, power }, i) => {
      halos.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
      halos.setColorAt(i, tint.set(color).multiplyScalar(power));
    });
    halos.frustumCulled = false;
    halos.renderOrder = 1.6;
    group.add(halos);
  }
  const color = new THREE.Color(0xff9440).multiplyScalar(REFLECTION);
  return {
    object: group,
    lit,
    age: [0.02, 0.03, 0.04],
    positions,
    burning: lit ? positions : [],
    reflections({ x, z, heading }, count) {
      if (!lit) return [];
      const [ax, az] = [x - Math.sin(heading) * VIEW_AHEAD, z - Math.cos(heading) * VIEW_AHEAD];
      return heads.map((position) => ({ position, distance: Math.hypot(position.x - ax, position.z - az) }))
        .sort((p, q) => p.distance - q.distance).slice(0, count)
        .map(({ position, distance }) => ({ position, color: color.clone().multiplyScalar(THREE.MathUtils.clamp((75 - distance) / 25, 0, 1)) }));
    },
    dispose() {},
  };
}
