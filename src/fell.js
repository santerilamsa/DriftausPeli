import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { createFellGround, shadeHeight } from './fellGround.js';
import { FELL_MODELS, createLadenSpruce, createSnowCap, createSnowyRockMaterial } from './fellModels.js';
import { planFell } from './fellPlan.js';
import { createCrossedCards, createDetailedSpruce, createFoliageMaterial, createRock } from './forest.js';
import { createBareTreeTexture } from './iceTextures.js';
import { createHaloMaterial, createGlowTexture, createLamps } from './lamps.js';
import { finderOf } from './proximity.js';
import { MODELS, buildModel, byArea, createPropMaterial, repeatModel } from './props.js';
import { createRandom } from './random.js';
import { createLoadMaterial, createSnowMaterial } from './snow.js';
import { TRAIL_TILE } from './snowTextures.js';
import { createSunShade } from './sunShade.js';
import { createPlantTextures } from './textures.js';

const TREE_AREA = 58; // m; yhdessä piirtokutsussa olevat puut
const TREE_DETAIL = 34; // m; tätä kauempana puu on kevyempi malli
const SHADOW_REACH = 70; // m uralta: näitä kauempien puiden varjoja ei lasketa
const KINDS = 3; // erilaisia kuusia

/** Kepit taipuvat, kun kelkka ajaa niiden yli, ja heilahtavat takaisin. rider on kelkan paikka ja nopeus. */
function bendStakes(material, rider) {
  const { onBeforeCompile } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.rider = { value: rider };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 rider;')
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        {
          vec2 off = instanceMatrix[3].xz - rider.xy;
          float hit = smoothstep(1.5, 0.35, length(off - rider.zw * 0.02)) * max(position.y, 0.0);
          mvPosition.xz += normalize(off + rider.zw * 0.06 + 0.001) * hit * 0.95;
          mvPosition.y -= hit * 0.62 * position.y;
        }
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      `);
  };
  const key = `${material.customProgramCacheKey()}-stake`;
  material.customProgramCacheKey = () => key;
  return material;
}

/** Tunturi: lumi, tykkymetsä, lähtöpaikan pihapiiri, laavu, järven jää ja reittimerkit. */
export function createFell(track, surfaces, theme) {
  const day = Boolean(theme.sun);
  const { samples } = track;
  const random = createRandom(72);
  const plan = planFell(track, random);
  const group = new THREE.Group();
  const light = theme.sun ?? theme.moon;

  // Varjot: matala aurinko ja kuu piirtävät puiden varjot hangelle.
  const casters = plan.trees.filter(({ distance }) => distance < SHADOW_REACH).map(({ x, z, height, width }) => ({ x, z, height, width: width * 0.8, kind: 'spruce' }));
  for (const { x, z, height } of plan.birches) casters.push({ x, z, height, width: 0.6, kind: 'birch' });
  for (const { x, z } of plan.cabins) casters.push({ x, z, height: 5.4, kind: 'house' });
  for (const { x, z } of plan.crosses) casters.push({ x, z, height: 2.5, width: 0.5, kind: 'rail' });
  for (const { x, z } of [plan.board]) casters.push({ x, z, height: 2.6, width: 3, kind: 'wall' });
  for (const { x, z } of plan.fences) casters.push({ x, z, height: 1.9, width: 2.4, kind: 'wall' });
  for (const { x, z } of plan.huts) casters.push({ x, z, height: 2.1, width: 2.6, kind: 'wall' });
  for (const { x, z } of plan.parked) casters.push({ x, z, height: 1.1, width: 1.6, kind: 'wall' });
  casters.push({ x: plan.laavu.x, z: plan.laavu.z, height: 2.8, width: 6, kind: 'wall' });
  const shade = createSunShade(samples, casters, light.from, shadeHeight(samples, finderOf(samples)));

  const snow = createSnowMaterial(shade, theme, day);
  group.add(createFellGround(track, snow.material, TRAIL_TILE.length));
  const loaded = createLoadMaterial(snow.uniforms, theme.ground.color);

  // Kuuset
  const variants = Array.from({ length: KINDS }, (_, i) => ({
    near: createLadenSpruce(createRandom(100 + i), { layers: 10, sides: 18, load: 0.8 + i * 0.15 }),
    far: createLadenSpruce(createRandom(100 + i), { layers: 5, sides: 6, load: 1 }),
  }));
  const plants = createPlantTextures(true);
  const bare = createBareTreeTexture();
  const boughs = createFoliageMaterial(plants.bough, day ? 1.35 : 1.2);
  const branches = createDetailedSpruce(createRandom(5)).scale(0.74, 0.97, 0.74);
  const dummy = new THREE.Object3D();
  const tone = new THREE.Color();
  for (const area of byArea(plan.trees, TREE_AREA)) {
    const near = [];
    const far = [];
    for (let kind = 0; kind < KINDS; kind++) {
      const items = area.filter(({ turn }) => Math.floor(turn * 7) % KINDS === kind);
      if (!items.length) continue;
      const build = (geometry, material = loaded) => {
        const mesh = new THREE.InstancedMesh(geometry, material, items.length);
        items.forEach(({ x, y, z, height, width, turn, distance }, i) => {
          dummy.position.set(x, y - 0.05, z);
          dummy.rotation.y = turn;
          dummy.scale.set(width, height, width);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          mesh.setColorAt(i, tone.setScalar(1 - 0.3 * Math.min(distance / 60, 1)));
        });
        return mesh;
      };
      near.push(build(variants[kind].near), build(branches, boughs));
      far.push(build(variants[kind].far));
    }
    const simple = new THREE.Group();
    simple.add(...far);
    if (area.some(({ distance }) => distance < 45)) group.add(onlyNear(near, TREE_DETAIL, simple));
    else group.add(simple);
  }

  // Tunturikoivut huurteessa
  const twigs = createFoliageMaterial(bare, day ? 1.9 : 1.5, [0, 2, 2]); // huurre vaalentaa oksat
  const crown = createCrossedCards(3, 0.5, 0.9);
  for (const area of byArea(plan.birches, 70)) {
    const mesh = new THREE.InstancedMesh(crown, twigs, area.length);
    area.forEach(({ x, y, z, height, turn }, i) => {
      dummy.position.set(x, y - 0.1, z);
      dummy.rotation.y = turn;
      dummy.scale.set(height, height, height);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(onlyNear([mesh], 90));
  }

  // Rakennukset ja esineet
  const props = createPropMaterial(false, null, day);
  const add = (parts, places, reach = 160) => {
    if (!places.length) return;
    const geometry = buildModel(parts);
    for (const area of byArea(places, 80)) group.add(onlyNear([repeatModel(geometry, props, area)], reach));
  };
  const caps = (size, places, lift, turned = {}) => {
    const geometry = createSnowCap(size, random);
    if (turned.rz) geometry.rotateZ(turned.rz);
    geometry.translate(turned.x ?? 0, lift, turned.z ?? 0);
    group.add(repeatModel(geometry, loaded, places));
  };
  add(MODELS.cabin(false, !day), plan.cabins, 300);
  for (const side of [-1, 1]) caps([4.25, 0.5, 9.7], plan.cabins, 4.14, { rz: -side * 0.62, x: side * 1.78 });
  /** Muutama samanlainen esine eri väreillä yhtenä kappaleena. */
  const addPainted = (model, places, reach) => {
    const geometry = buildModel(places.map(({ x, y, z, turn, color }) => buildModel(model(color)).rotateY(turn).translate(x, y, z)));
    group.add(onlyNear([repeatModel(geometry, props, [{ x: 0, z: 0 }])], reach));
  };
  for (const parked of [plan.parked, plan.guests]) addPainted(FELL_MODELS.parked, parked, 160);
  for (const people of [plan.people, plan.campers]) addPainted(FELL_MODELS.visitor, people, 110);
  add(FELL_MODELS.woodpile(), plan.woodpiles);
  add(FELL_MODELS.board(), [plan.board]);
  add(FELL_MODELS.laavu(!day), [plan.laavu], 220);
  add(FELL_MODELS.hearth(true), [plan.fire], 120);
  add(FELL_MODELS.seat(), plan.seats, 90);
  add(FELL_MODELS.hut(!day), plan.huts, 220);
  add(FELL_MODELS.cross(), plan.crosses, 140);
  add(FELL_MODELS.fence(), plan.fences, 120);
  caps([0.8, 0.2, 2.75], plan.woodpiles, 1.24);
  caps([1.05, 0.2, 2.8], [plan.board], 2.88);
  caps([4.05, 0.42, 5.6], [plan.laavu], 2.2, { rz: 0.32 });
  caps([2.05, 0.24, 2.3], plan.huts, 2.06, { rz: 0.06 });

  // Joustavat kepit uran reunassa ja heijastimet, jotka palauttavat ajovalon
  const rider = new THREE.Vector4(1e4, 1e4, 0, 0);
  const stakes = plan.stakes.map(({ index, side, ...spot }) => ({ ...spot, y: shadeHeight(samples, finderOf(samples))(spot.x, spot.z) + 0.1 }));
  const bending = bendStakes(createPropMaterial(false, null, day), rider);
  const mirror = (bend) => {
    const material = createPropMaterial(false, null, day);
    material.userData.retro = 5;
    if (bend) bendStakes(material, rider);
    return material;
  };
  const [shiny, shinyStake] = [mirror(false), mirror(true)];
  const repeat = (parts, material, places, reach) => {
    const geometry = buildModel(parts);
    for (const area of byArea(places, 90)) group.add(onlyNear([repeatModel(geometry, material, area)], reach));
  };
  repeat(FELL_MODELS.stake(), bending, stakes, 110);
  repeat(FELL_MODELS.stakeRetro(), shinyStake, stakes, 170);
  repeat(FELL_MODELS.crossRetro(), shiny, plan.crosses, 200);

  // Kivet
  const rock = createSnowyRockMaterial(surfaces.noise, snow.uniforms, theme.ground.color);
  const boulder = createRock(random);
  for (const area of byArea(plan.rocks, 80)) {
    const mesh = new THREE.InstancedMesh(boulder, rock, area.length);
    area.forEach(({ x, y, z, size, turn, flat }, i) => {
      dummy.position.set(x, y + size * flat * 0.25, z);
      dummy.rotation.y = turn;
      dummy.scale.set(size, size * flat, size * 0.85);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(onlyNear([mesh], 150));
  }

  // Pihan valot ja nuotio
  const lamps = createLamps(track, theme.lamps, null, 'work', plan.lamps, !day);
  lamps.reflections = () => []; // lumi ei peilaa valoja kuten märkä tie
  const flame = createFlame(plan.fire, day);
  group.add(flame.object);
  if (!day) {
    const glow = new THREE.Vector3(plan.fire.x, plan.fire.y + 1.7, plan.fire.z);
    lamps.positions.push(glow);
    lamps.burning.push(glow);
  }

  Object.assign(group.userData, {
    lamps,
    snow,
    sunShade: shade,
    rider,
    update(dt) {
      snow.update();
      flame.update(dt);
    },
    dispose() {
      snow.dispose();
      flame.dispose();
      bare.dispose();
      Object.values(plants).forEach((texture) => texture.dispose());
    },
  });
  return group;
}

/** Nuotion liekki ja sen hehku: muutama ristikkäinen kieleke, jotka varjostin saa lepattamaan. */
function createFlame({ x, y, z }, day) {
  const uniforms = { time: { value: 0 } };
  const geometry = new THREE.PlaneGeometry(1.0, 1.35, 1, 1).translate(0, 0.78, 0);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 view = viewMatrix * modelMatrix * vec4(0.0, position.y, 0.0, 1.0);
        view.x += position.x;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float turbulence = noise(vec2(p.x * 3.0, p.y * 3.2 - time * 2.6)) * 0.65 + noise(vec2(p.x * 7.0, p.y * 7.0 - time * 4.3)) * 0.35;
        p.x += (turbulence - 0.5) * 0.7 * p.y;
        float body = 1.0 - smoothstep(0.0, 0.72 * (1.0 - p.y) * (0.45 + turbulence), abs(p.x));
        float heat = body * smoothstep(1.0, 0.15, p.y + 0.45 * turbulence - 0.1) * smoothstep(0.0, 0.08, p.y);
        vec3 color = mix(vec3(1.6, 0.22, 0.02), vec3(3.2, 1.7, 0.45), smoothstep(0.25, 0.9, heat));
        gl_FragColor = vec4(color * heat * ${day ? '0.85' : '1.0'}, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const object = new THREE.Group();
  const flame = new THREE.Mesh(geometry, material);
  flame.position.set(x, y + 0.12, z);
  flame.renderOrder = 2;
  object.add(flame);
  if (!day) {
    const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 6), createHaloMaterial(createGlowTexture(), 0xff7a20), 1);
    halo.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, y + 0.9, z));
    halo.setColorAt(0, new THREE.Color(0.7, 0.7, 0.7));
    halo.renderOrder = 2;
    object.add(halo);
  }
  return {
    object,
    update(dt) {
      uniforms.time.value = (uniforms.time.value + dt) % 1000;
    },
    dispose() {},
  };
}
