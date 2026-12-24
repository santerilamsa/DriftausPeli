import * as THREE from 'three';

const ACROSS = [-1, -0.74, 0, 0.74, 1]; // poikkileikkauksen pisteet
const ROW = ACROSS.length;

/**
 * Maahan jäävä jälki: nauha, joka jatkuu ajoneuvon perässä ja säilyy koko ajon. Pinnan kuvion tekee annettu materiaali.
 * Kärkikohtaiset tiedot: mark = [kohta poikkisuunnassa -1…1, matka (m), puolikas leveys (m), peitto], press = kaksi lajin
 * omaa lukua ja way = jäljen oikea sivusuunta (x, z).
 *
 * most on pätkien määrä (vanhimmat peittyvät), step pätkän pituus (m), lift korkeus maasta (m) ja ridge(a, press) reunan
 * kohouma (m).
 */
export function createTrackRibbon(material, { most: MOST = 9000, step: STEP = 0.42, lift: LIFT = 0.014, ridge = () => 0 } = {}) {
  const vertices = MOST * 2 * ROW;
  const geometry = new THREE.BufferGeometry();
  const attribute = (name, size) => {
    const buffer = new THREE.BufferAttribute(new Float32Array(vertices * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const [position, normal, mark, press, way] = [['position', 3], ['normal', 3], ['mark', 4], ['press', 2], ['way', 2]].map(([name, size]) => attribute(name, size));
  const buffers = [position, normal, mark, press, way];
  const index = new Uint32Array(MOST * (ROW - 1) * 6);
  for (let i = 0; i < MOST; i++) {
    for (let j = 0; j < ROW - 1; j++) {
      const [a, b] = [i * 2 * ROW + j, i * 2 * ROW + ROW + j];
      index.set([a, a + 1, b, a + 1, b + 1, b], (i * (ROW - 1) + j) * 6);
    }
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 0.8;
  mesh.receiveShadow = true;

  let next = 0;
  let count = 0;
  let lines = [];

  function put(slot, row, { x, z, half, alpha, press: values, rightX, rightZ, heightAt, up, along }) {
    ACROSS.forEach((a, j) => {
      const v = (slot * 2 + row) * ROW + j;
      const [px, pz] = [x + rightX * a * half, z + rightZ * a * half];
      position.setXYZ(v, px, heightAt(px, pz) + LIFT + ridge(a, values), pz);
      normal.setXYZ(v, ...up);
      mark.setXYZW(v, a, along, half, alpha);
      press.setXY(v, ...values);
      way.setXY(v, rightX, rightZ);
    });
  }

  return {
    object: mesh,
    material,
    clear() {
      next = count = 0;
      lines = [];
      geometry.setDrawRange(0, 0);
    },
    /**
     * marks: [{ x, z, half, alpha, press }] eli ajoneuvon jättämät jäljet tässä kuvassa, aina samassa järjestyksessä.
     * alpha 0 katkaisee jäljen, esimerkiksi hypyssä.
     */
    add(marks, heightAt, up) {
      marks.forEach((spot, i) => {
        const last = lines[i];
        if (spot.alpha <= 0) {
          lines[i] = null;
          return;
        }
        if (!last) {
          lines[i] = { ...spot, along: 0, alpha: 0, rightX: null };
          return;
        }
        const [dx, dz] = [spot.x - last.x, spot.z - last.z];
        const distance = Math.hypot(dx, dz);
        if (distance < STEP) return;
        if (distance > 6) { // siirto uuteen paikkaan
          lines[i] = null;
          return;
        }
        const here = { ...spot, rightX: -dz / distance, rightZ: dx / distance, along: last.along + distance };
        last.rightX ??= here.rightX;
        last.rightZ ??= here.rightZ;
        put(next, 0, { ...last, heightAt, up });
        put(next, 1, { ...here, heightAt, up });
        for (const buffer of buffers) {
          buffer.addUpdateRange(next * 2 * ROW * buffer.itemSize, 2 * ROW * buffer.itemSize);
          buffer.needsUpdate = true;
        }
        next = (next + 1) % MOST;
        count = Math.min(count + 1, MOST);
        geometry.setDrawRange(0, count * (ROW - 1) * 6);
        lines[i] = here;
      });
    },
  };
}
