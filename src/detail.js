import * as THREE from 'three';

const sphere = new THREE.Sphere();
let share = 1; // osuus etäisyydestä, jolla yksityiskohdat piirretään

/** Grafiikkatason säätö (quality.js). Vaikuttaa heti kaikkiin kenttiin. */
export function setDetail(value) {
  share = value;
}

/** Nykyinen osuus niille, jotka keventävät itseään muulla tavalla kuin etäisyydellä (snow.js). */
export const detailShare = () => share;

/**
 * Yksityiskohdat, jotka piirretään vain lähellä: reach on etäisyys (m) kappaleen reunasta.
 * Kauempana näytetään simple tai ei mitään. Pitkällä radalla näkyy kauas, eikä näytönohjaimen
 * kannata laskea kohteita, jotka ovat siellä muutaman kuvapisteen kokoisia.
 */
export function onlyNear(meshes, reach, simple = null) {
  const lod = new THREE.LOD();
  const bounds = new THREE.Sphere();
  meshes.forEach((mesh, i) => {
    mesh.computeBoundingSphere();
    if (i === 0) bounds.copy(mesh.boundingSphere);
    else bounds.union(sphere.copy(mesh.boundingSphere));
  });
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.add(...meshes);
  if (simple) far.add(simple);
  // Kappaleiden paikat ovat kentän koordinaatteja, joten LOD-ryhmän siirto kumotaan.
  for (const part of [near, far]) part.position.copy(bounds.center).negate();
  lod.position.copy(bounds.center);
  lod.addLevel(near, 0);
  lod.addLevel(far, reach + bounds.radius);
  lod.update = (camera) => {
    lod.levels[1].distance = reach * share + bounds.radius;
    THREE.LOD.prototype.update.call(lod, camera);
  };
  return lod;
}
