import * as THREE from 'three';
import { distanceToRoad } from './proximity.js';
import { EDGE_OFFSET } from './road.js';

const CELL = 5;
const TILE = 36; // laatan leveys ruutuina
const MARGIN = 170;
const SLOPE_START = EDGE_OFFSET + 2.2;
const SLOPE_END = 36;

const smoothstep = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

const LAKE_DEPTH = 1.7;

/** Maaston korkeus: tien vieressä tasaista, kauempana metsäisiä rinteitä. lakes on lista järvistä { x, z, radius }. */
export function createHeightField(samples, lakes = []) {
  return (x, z) => {
    const slope = smoothstep(distanceToRoad(samples, x, z, SLOPE_END), SLOPE_START, SLOPE_END);
    if (slope === 0) return 0;
    const roll = Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.025 + 0.4) + 0.5 * Math.sin(x * 0.053 + z * 0.041);
    const height = slope * (5.5 + 3 * roll);
    // Ranta laskee loivasti veteen, eikä pohja nouse ajettavalle alueelle.
    const shore = Math.min(...lakes.map((lake) => Math.hypot(x - lake.x, z - lake.z) - lake.radius));
    return height * smoothstep(shore, 1, 26) - LAKE_DEPTH * (1 - smoothstep(shore, -7, 2)) * Math.min(slope * 30, 1);
  };
}

/** Maaston pinta korkeuskentästä laattoina, joista piirretään vain näkyvät. */
export function createTerrainTiles(samples, heightAt) {
  const box = new THREE.Box3().setFromPoints(samples.map(({ position }) => position)).expandByScalar(MARGIN);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const [columns, rows] = [Math.ceil(size.x / CELL), Math.ceil(size.z / CELL)];
  const geometry = new THREE.PlaneGeometry(size.x, size.z, columns, rows)
    .rotateX(-Math.PI / 2).translate(center.x, 0, center.z);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();

  // Laatat käyttävät samoja pisteitä, joten saumoja ei synny.
  const index = geometry.getIndex();
  const tiles = [];
  for (let top = 0; top < rows; top += TILE) {
    for (let left = 0; left < columns; left += TILE) {
      const corners = [];
      const area = new THREE.Box3();
      for (let row = top; row < Math.min(top + TILE, rows); row++) {
        for (let column = left; column < Math.min(left + TILE, columns); column++) {
          for (let i = 0; i < 6; i++) corners.push(index.getX((row * columns + column) * 6 + i));
        }
      }
      for (const corner of corners) area.expandByPoint(center.fromBufferAttribute(position, corner));
      const tile = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) tile.setAttribute(name, geometry.getAttribute(name));
      tile.setIndex(corners);
      tile.boundingSphere = area.getBoundingSphere(new THREE.Sphere());
      tiles.push(tile);
    }
  }
  return tiles;
}
