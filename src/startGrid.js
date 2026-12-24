const SIDE = 2.2; // m keskilinjasta: autojen väliin jää yli kaksi metriä
const ROW = 9; // m; takarivin auto on etummaisen kameran takana

/** Lähtöpaikat 1–4 autolle kahdessa rivissä. Järjestys: edessä oikea ja vasen, takana oikea ja vasen. */
export function startGrid({ samples, length }, count) {
  const back = samples.length - Math.round(ROW / (length / samples.length));
  return Array.from({ length: count }, (_, i) => {
    const { position, right, tangent } = samples[i < 2 ? 0 : back];
    const side = i % 2 ? -SIDE : SIDE;
    return { x: position.x + right.x * side, y: position.y, z: position.z + right.z * side, heading: Math.atan2(-tangent.x, -tangent.z) };
  });
}
