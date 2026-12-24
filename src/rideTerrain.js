import * as THREE from 'three';
import { distanceToRoad } from './proximity.js';

/** Hyppäävien ajoneuvojen kenttien maasto: harva ruudukko tarkan radan ympärillä. */
const CELL = 5.5;
const TILE = 26;
const FAR = 620; // maaston reuna radan ulkopuolella (m)

/** Osat käyttävät samoja pisteitä, joten saumoja ei synny, ja jokainen piirretään vain, kun se näkyy. points riittää rajojen laskuun. */
export function piece(whole, corners, points = corners) {
  const part = new THREE.BufferGeometry();
  for (const name of Object.keys(whole.attributes)) part.setAttribute(name, whole.getAttribute(name));
  part.setIndex(corners);
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const corner of points) box.expandByPoint(point.fromBufferAttribute(whole.getAttribute('position'), corner));
  part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  part.boundingBox = box;
  return part;
}

/** Ruudukon viivat yhdellä akselilla: tiheä radan ympärillä ja kauempana harveneva. */
function lines(low, high) {
  const middle = [];
  for (let at = low - 70; at <= high + 70; at += CELL) middle.push(at);
  const out = [];
  for (let [at, step] = [0, CELL]; at < FAR; step *= 1.17) out.push(at += step);
  return [...out.map((far) => middle[0] - far).reverse(), ...middle, ...out.map((far) => middle.at(-1) + far)];
}

/**
 * Maasto radan ympärillä. attributes: { nimi: [koko, (x, z) → arvot] } materiaalia varten, ja heightAt(x, z, away) on
 * pinnan korkeus, kun away on matka radasta (enintään 30 m). Tarkan radan (hidden metriä) alle jäävät ruudut jätetään pois.
 */
export function createTerrainGrid(samples, hidden, attributes, heightAt) {
  const range = (axis) => [Math.min(...samples.map(({ position }) => position[axis])), Math.max(...samples.map(({ position }) => position[axis]))];
  const [xs, zs] = [lines(...range('x')), lines(...range('z'))];
  const wide = xs.length;
  const count = wide * zs.length;
  const position = new Float32Array(count * 3);
  const extra = Object.entries(attributes).map(([name, [size, valueAt]]) => ({ name, size, valueAt, data: new Float32Array(count * size) }));
  const covered = new Uint8Array(count);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const v = j * wide + i;
    const away = distanceToRoad(samples, x, z, 30);
    covered[v] = away < hidden - 7 ? 1 : 0;
    position.set([x, heightAt(x, z, away), z], v * 3);
    for (const { size, valueAt, data } of extra) data.set(valueAt(x, z), v * size);
  }));
  const cells = (i, j) => {
    const [a, b] = [j * wide + i, (j + 1) * wide + i];
    return covered[a] && covered[a + 1] && covered[b] && covered[b + 1] ? [] : [a, b, a + 1, a + 1, b, b + 1];
  };
  const collect = (left, right, top, bottom) => {
    const corners = [];
    for (let j = top; j < bottom; j++) for (let i = left; i < right; i++) corners.push(...cells(i, j));
    return corners;
  };
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.BufferAttribute(position, 3));
  for (const { name, size, data } of extra) whole.setAttribute(name, new THREE.BufferAttribute(data, size));
  whole.setIndex(collect(0, wide - 1, 0, zs.length - 1));
  whole.computeVertexNormals();
  const tiles = [];
  for (let j = 0; j < zs.length - 1; j += TILE) {
    for (let i = 0; i < wide - 1; i += TILE) {
      const corners = collect(i, Math.min(i + TILE, wide - 1), j, Math.min(j + TILE, zs.length - 1));
      if (corners.length) tiles.push(piece(whole, corners));
    }
  }
  return tiles;
}
