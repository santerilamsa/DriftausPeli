/**
 * Hakee pistettä (x, z) lähimmän radan näytepisteen: { index, distance } tai null, jos rata on kauempana kuin limit.
 * Ruudut käydään läpi pisteestä ulospäin, joten haku loppuu heti, kun lähempää ei voi enää löytyä.
 */
export function createFinder(samples) {
  const cell = 9;
  const xs = Float64Array.from(samples, ({ position }) => position.x);
  const zs = Float64Array.from(samples, ({ position }) => position.z);
  const [left, top] = [Math.min(...xs), Math.min(...zs)];
  const [columns, rows] = [Math.floor((Math.max(...xs) - left) / cell) + 1, Math.floor((Math.max(...zs) - top) / cell) + 1];
  const grid = Array.from({ length: columns * rows }, () => []);
  samples.forEach((_, i) => grid[Math.floor((zs[i] - top) / cell) * columns + Math.floor((xs[i] - left) / cell)].push(i));
  return (x, z, limit) => {
    let index = -1;
    let best = limit * limit;
    const middle = Math.floor((x - left) / cell);
    const line = Math.floor((z - top) / cell);
    for (let ring = 0; ring === 0 || (ring - 1) * cell < limit; ring++) {
      if (ring > 1 && ((ring - 1) * cell) ** 2 > best) break;
      for (let row = Math.max(line - ring, 0); row <= Math.min(line + ring, rows - 1); row++) {
        const step = Math.abs(row - line) === ring || ring === 0 ? 1 : 2 * ring; // renkaan keskeltä on jo haettu
        for (let column = middle - ring; column <= middle + ring; column += step) {
          if (column < 0 || column >= columns) continue;
          const near = grid[row * columns + column];
          for (let n = 0; n < near.length; n++) {
            const distance = (xs[near[n]] - x) ** 2 + (zs[near[n]] - z) ** 2;
            if (distance < best) {
              best = distance;
              index = near[n];
            }
          }
        }
      }
    }
    return index < 0 ? null : { index, distance: Math.sqrt(best) };
  };
}

const finders = new WeakMap();

/** Radan näytepisteiden haku. Se tehdään rataa kohti vain kerran. */
export function finderOf(samples) {
  if (!finders.has(samples)) finders.set(samples, createFinder(samples));
  return finders.get(samples);
}

/** Pisteen etäisyys tien keskilinjasta, enintään limit. */
export const distanceToRoad = (samples, x, z, limit) => finderOf(samples)(x, z, limit)?.distance ?? limit;
