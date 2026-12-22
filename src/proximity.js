const CELL = 16; // ruudun leveys (m)
const grids = new WeakMap();
const keyOf = (column, row) => column * 65536 + row;

function gridOf(samples) {
  let grid = grids.get(samples);
  if (grid) return grid;
  grid = new Map();
  for (const { position } of samples) {
    const key = keyOf(Math.floor(position.x / CELL), Math.floor(position.z / CELL));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(position);
  }
  grids.set(samples, grid);
  return grid;
}

/**
 * Pisteen etäisyys tien keskilinjasta, enintään limit. Näytepisteet on jaettu ruutuihin,
 * joten pitkälläkin radalla käydään läpi vain lähellä olevat.
 */
export function distanceToRoad(samples, x, z, limit) {
  const grid = gridOf(samples);
  let nearest = limit * limit;
  for (let column = Math.floor((x - limit) / CELL); column <= Math.floor((x + limit) / CELL); column++) {
    for (let row = Math.floor((z - limit) / CELL); row <= Math.floor((z + limit) / CELL); row++) {
      for (const point of grid.get(keyOf(column, row)) ?? []) {
        nearest = Math.min(nearest, (point.x - x) ** 2 + (point.z - z) ** 2);
      }
    }
  }
  return Math.sqrt(nearest);
}
