import * as THREE from 'three';
import { NEON } from './neon.js';
import { EDGE_OFFSET } from './road.js';

const WALL = EDGE_OFFSET + 0.5;
const CEILING = 6.3;
// Poikkileikkaus [sivusiirtymä, korkeus] vasemmalta oikealle
const INSIDE = [[-WALL, 0], [-WALL, 1.1], [-WALL, 4.4], [-WALL + 2.2, CEILING], [WALL - 2.2, CEILING], [WALL, 4.4], [WALL, 1.1], [WALL, 0]];
const OUTSIDE = [[-WALL - 1.4, 0], [-WALL - 1.4, 8.4], [WALL + 1.4, 8.4], [WALL + 1.4, 0]];
const LIGHT_STEP = 6; // valojen väli näytepisteinä

/** theme.tunnel on [alku, loppu] osuutena kierroksesta. */
export const tunnelRange = (tunnel, count) => (tunnel ?? [0, 0]).map((part) => Math.round(part * count));

/** Poikkileikkaus vedettynä tietä pitkin. Jokainen tahko saa omat pisteensä, joten kulmat pysyvät terävinä. */
function sweep(samples, profile, material) {
  const vertices = [];
  const uvs = [];
  const indices = [];
  for (let side = 0; side < profile.length - 1; side++) {
    const base = vertices.length / 3;
    samples.forEach(({ position, right }, i) => {
      for (const [offset, height] of [profile[side], profile[side + 1]]) {
        vertices.push(position.x + right.x * offset, height, position.z + right.z * offset);
        uvs.push(i, height);
      }
      if (i === samples.length - 1) return;
      const a = base + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

/** Vaaleat laatat, tumma alareuna ja punainen raita. */
function createTiles() {
  const material = new THREE.MeshLambertMaterial({ color: 0x9a9c96, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTile;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 grid = vTile * vec2(1.0, 1.6);
        vec2 line = abs(fract(grid) - 0.5);
        vec2 thin = fwidth(grid) + 0.02;
        float joint = max(smoothstep(0.5 - thin.x, 0.5, line.x), smoothstep(0.5 - thin.y, 0.5, line.y));
        diffuseColor.rgb *= 1.0 - 0.45 * joint * (1.0 - smoothstep(0.1, 0.5, thin.y));
        diffuseColor.rgb *= mix(0.25, 1.0, smoothstep(0.1, 1.2, vTile.y)) * mix(1.0, 0.35, smoothstep(4.2, 4.6, vTile.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.02, 0.05), step(1.45, vTile.y) * step(vTile.y, 1.8));
      `);
  };
  material.customProgramCacheKey = () => 'tunnel-tiles';
  return material;
}

/**
 * Päivänvalo ei yllä tunneliin kuin suuaukoista: valo hiipuu pinnassa, jonka uv.x on matka tunnelin alusta. length on
 * tunnelin pituus samassa mitassa ja unit sen mitan pituus metreinä.
 */
export function dimInside(material, length, unit = 1) {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvInside = min(uv.x, ${length.toFixed(1)} - uv.x) * ${unit.toFixed(2)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
        irradiance *= 0.05 + 0.75 * exp(-max(vInside, 0.0) * 0.1);
        reflectedLight.directDiffuse *= 0.35 * exp(-max(vInside, 0.0) * 0.5);
      `);
  };
  material.customProgramCacheKey = () => `${key}-inside-${length.toFixed(1)}`;
  return material;
}

/** Tunneli tien osuudella [first, last]. Palauttaa rakenteen, sen sisäpinnan (interior) ja valot neonkyltteinä. */
export function createTunnel(samples, [first, last], day = false) {
  const part = samples.slice(first, last + 1);
  const object = new THREE.Group();
  const concrete = new THREE.MeshLambertMaterial({ color: day ? 0x85857f : 0x4b4d52, side: THREE.DoubleSide });
  const spacing = part[0].position.distanceTo(part[1].position);
  const tiles = createTiles();
  const interior = sweep(part, INSIDE, day ? dimInside(tiles, part.length - 1, spacing) : tiles);
  object.add(interior, sweep(part, OUTSIDE, concrete));

  // Suuaukkojen otsat
  const shape = new THREE.Shape(OUTSIDE.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path(INSIDE.map(([x, y]) => new THREE.Vector2(x, y))));
  const face = new THREE.ShapeGeometry(shape);
  const signs = [];
  const dummy = new THREE.Object3D();
  const add = (sample, turn, [across, height, ahead], [width, tall], image, color, brightness, tilt = 0) => {
    dummy.rotation.set(tilt, Math.atan2(-sample.tangent.x, -sample.tangent.z) + turn, 0, 'YXZ');
    dummy.position.copy(sample.position).addScaledVector(sample.right, across).addScaledVector(sample.tangent, ahead);
    dummy.position.y = height;
    dummy.scale.set(width, tall, 1);
    dummy.updateMatrix();
    signs.push({ matrix: dummy.matrix.clone(), image, color, brightness, indoors: tilt !== 0 });
  };

  for (const [sample, out] of [[part[0], -1], [part.at(-1), 1]]) {
    const portal = new THREE.Mesh(face, concrete);
    portal.position.copy(sample.position);
    portal.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    object.add(portal);
    const turn = out < 0 ? 0 : Math.PI;
    add(sample, turn, [0, 7.35, out * 0.15], [17, 1.3], NEON.tube, 0xff2a6d, 1.3);
    for (const across of [-7, 7]) add(sample, turn, [across, 7.35, out * 0.2], [5, 1.3], NEON.arrow, 0x25d5ff, 1.1);
  }
  for (let i = 3; i < part.length - 2; i += LIGHT_STEP) {
    for (const across of [-4, 4]) add(part[i], Math.PI / 2, [across, CEILING - 0.06, 0], [5, 1.5], NEON.tube, 0xffb45e, 2.2, Math.PI / 2);
  }
  return { object, interior, signs };
}
