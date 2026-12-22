import * as THREE from 'three';
import { EDGE_OFFSET } from './road.js';

const CELL = 5;
const MARGIN = 170;
const SLOPE_START = EDGE_OFFSET + 2.2;
const SLOPE_END = 36;

const smoothstep = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

const LAKE_DEPTH = 1.7;

/** Maaston korkeus: tien vieressä tasaista, kauempana metsäisiä rinteitä. lake on järvi { x, z, radius }. */
export function createHeightField(samples, lake) {
  const points = samples.filter((_, i) => i % 2 === 0).map(({ position }) => position);
  return (x, z) => {
    let nearest = Infinity;
    for (const point of points) nearest = Math.min(nearest, (point.x - x) ** 2 + (point.z - z) ** 2);
    const slope = smoothstep(Math.sqrt(nearest), SLOPE_START, SLOPE_END);
    if (slope === 0) return 0;
    const roll = Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.025 + 0.4) + 0.5 * Math.sin(x * 0.053 + z * 0.041);
    const height = slope * (5.5 + 3 * roll);
    if (!lake) return height;
    // Ranta laskee loivasti veteen, eikä pohja nouse ajettavalle alueelle.
    const shore = Math.hypot(x - lake.x, z - lake.z) - lake.radius;
    return height * smoothstep(shore, 1, 26) - LAKE_DEPTH * (1 - smoothstep(shore, -7, 2)) * Math.min(slope * 30, 1);
  };
}

/** Maaston pinta korkeuskentästä. */
export function createTerrainGeometry(samples, heightAt) {
  const box = new THREE.Box3().setFromPoints(samples.map(({ position }) => position)).expandByScalar(MARGIN);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const geometry = new THREE.PlaneGeometry(size.x, size.z, Math.ceil(size.x / CELL), Math.ceil(size.z / CELL))
    .rotateX(-Math.PI / 2).translate(center.x, 0, center.z);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  return geometry;
}
