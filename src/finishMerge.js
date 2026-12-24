import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Osan geometria, jossa materiaalin väri on kärkien väreissä ja karheus ja metallisuus attribuutissa finish. */
function bake({ geometry, material }) {
  const count = geometry.getAttribute('position').count;
  const [own, color, finish] = [geometry.getAttribute('color'), new Float32Array(count * 3), new Float32Array(count * 2)];
  const base = material.color.toArray();
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) color[i * 3 + c] = base[c] * (own?.getComponent(i, c) ?? 1);
    finish.set([material.roughness, material.metalness], i * 2);
  }
  const baked = new THREE.BufferGeometry().setIndex(geometry.index);
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) if (geometry.hasAttribute(name)) baked.setAttribute(name, geometry.getAttribute(name));
  baked.setAttribute('color', new THREE.BufferAttribute(color, 3));
  baked.setAttribute('finish', new THREE.BufferAttribute(finish, 2));
  return baked;
}

/** Materiaali, joka lukee karheuden ja metallisuuden kärjistä. Kutsutaan viimeisenä: se säilyttää aiemmat varjostimen muutokset. */
export function readFinish(material) {
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-finish`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 finish;\nvarying vec2 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vFinish.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vFinish.y;');
  };
  material.customProgramCacheKey = () => key;
}

/**
 * Yhdistää mallin jokaisen osan pinnat yhteen piirtokutsuun. kindOf(nimi) antaa yhteisen materiaalin nimen tai null, jos pinta
 * jää omakseen. Ulkonäkö ei muutu, koska väri, karheus ja metallisuus kulkevat kärkien mukana.
 */
export function mergeFinishes(model, kindOf) {
  const materials = new Map();
  const groups = new Map();
  model.traverse((object) => {
    const kind = object.isMesh ? kindOf(object.material.name) : null;
    if (!kind) return;
    const key = `${object.parent.uuid}-${kind}`;
    if (!groups.has(key)) groups.set(key, { kind, meshes: [] });
    groups.get(key).meshes.push(object);
  });
  for (const { kind, meshes } of groups.values()) {
    if (!materials.has(kind)) materials.set(kind, new THREE.MeshStandardMaterial({ name: kind, vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide }));
    const [first] = meshes;
    const geometry = mergeGeometries(meshes.map(bake));
    const merged = first.isSkinnedMesh ? new THREE.SkinnedMesh(geometry, materials.get(kind)) : new THREE.Mesh(geometry, materials.get(kind));
    merged.name = kind;
    first.parent.add(merged);
    if (first.isSkinnedMesh) merged.bind(first.skeleton, first.bindMatrix);
    meshes.forEach((mesh) => mesh.removeFromParent());
  }
  return materials;
}
