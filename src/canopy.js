import * as THREE from 'three';

const TEXEL = 1; // kartan ruudun leveys (m)
const MARGIN = 85; // kartan reuna radan ulkopuolella (m)
const LONGEST = 24; // matalan auringon varjo ei ulotu tätä kauemmas (m)
const STEP = 1.6; // varjo piirretään läiskinä näin välein (m)

/**
 * Puiden pehmeät varjot ja niistä pudonneet lehdet ylhäältä katsottuna: R = varjo, G = lehdet.
 * trees: [{ x, z, height, radius, density, leaves }]. sun on suunta aurinkoon: varjo venyy siitä poispäin.
 */
export function paintCanopy(samples, trees, sun) {
  const xs = samples.map(({ position }) => position.x);
  const zs = samples.map(({ position }) => position.z);
  const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN];
  const width = Math.max(Math.max(...xs) - left, Math.max(...zs) - top) + MARGIN;
  const size = Math.ceil(width / TEXEL);
  const texel = width / size;
  const data = new Uint8Array(size * size * 2);

  /** Lisää pyöreän läiskän, joka haalistuu reunoille. Päällekkäiset läiskät tummuvat mutta eivät täyty kokonaan. */
  function dab(x, z, radius, amount, channel) {
    const [column, row, reach] = [(x - left) / texel - 0.5, (z - top) / texel - 0.5, radius / texel];
    for (let j = Math.max(Math.ceil(row - reach), 0); j <= Math.min(row + reach, size - 1); j++) {
      for (let i = Math.max(Math.ceil(column - reach), 0); i <= Math.min(column + reach, size - 1); i++) {
        const away = ((i - column) ** 2 + (j - row) ** 2) / reach ** 2;
        if (away >= 1) continue;
        const at = (j * size + i) * 2 + channel;
        data[at] = 255 - (255 - data[at]) * (1 - amount * (1 - away) ** 2);
      }
    }
  }

  const flat = Math.hypot(sun[0], sun[2]);
  const [dx, dz] = flat > 0 ? [-sun[0] / flat, -sun[2] / flat] : [0, 0];
  for (const { x, z, height, radius, density, leaves } of trees) {
    const reach = Math.min(height * 0.6 * (flat / sun[1]), LONGEST);
    const count = Math.max(Math.ceil(reach / STEP), 1);
    // Rungon juuressa varjo on tummin, ja latvan varjo on jo hajonnut.
    for (let i = 0; i < count; i++) {
      const t = i / count;
      dab(x + dx * reach * t, z + dz * reach * t, radius * (1.25 + 0.5 * t), (density * (1 - 0.5 * t)) / Math.sqrt(count), 0);
    }
    if (leaves) dab(x, z, radius * 2.6, leaves, 1);
  }
  return { data, size, area: new THREE.Vector3(left, top, 1 / width) };
}

export function createCanopy(samples, trees, sun) {
  const { data, size, area } = paintCanopy(samples, trees, sun);
  const map = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return { map, area, dispose: () => map.dispose() };
}
