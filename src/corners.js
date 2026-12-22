const STEP = 9; // keskilinjan pisteiden väli (m)

/**
 * Radan keskilinja kulmista [x, z, säde]: suorien väliset kulmat pyöristetään ympyränkaariksi
 * ja linjalta otetaan pisteet tasavälein. Kulma ilman sädettä on tavallinen piste, esimerkiksi
 * lähtöpaikka suoralla.
 */
export function roundCorners(corners) {
  const count = corners.length;
  const bends = corners.map(([x, z, radius = 0], i) => {
    const [px, pz] = corners[(i + count - 1) % count];
    const [nx, nz] = corners[(i + 1) % count];
    const before = Math.hypot(x - px, z - pz);
    const after = Math.hypot(nx - x, nz - z);
    const from = [(x - px) / before, (z - pz) / before];
    const to = [(nx - x) / after, (nz - z) / after];
    const turn = Math.atan2(from[0] * to[1] - from[1] * to[0], from[0] * to[0] + from[1] * to[1]);
    return { x, z, radius, from, to, after, turn, cut: radius * Math.tan(Math.abs(turn) / 2) };
  });

  // Linja vuorotellen kaaria ja suoria: pituus ja paikka matkan along kohdalla
  const parts = bends.flatMap(({ x, z, radius, from, to, after, turn, cut }, i) => {
    const straight = after - cut - bends[(i + 1) % count].cut;
    if (straight < 0) throw new Error(`Kulman ${i} pyöristys ei mahdu radalle`);
    const side = Math.sign(turn);
    return [
      {
        length: radius * Math.abs(turn),
        at(along) {
          const angle = along / radius;
          const [ahead, across] = [radius * Math.sin(angle) - cut, side * radius * (1 - Math.cos(angle))];
          return [x + from[0] * ahead - from[1] * across, z + from[1] * ahead + from[0] * across];
        },
      },
      { length: straight, at: (along) => [x + to[0] * (cut + along), z + to[1] * (cut + along)] },
    ];
  }).filter(({ length }) => length > 0);

  const total = parts.reduce((sum, { length }) => sum + length, 0);
  const step = total / Math.round(total / STEP);
  const points = [];
  let done = 0;
  for (const { length, at } of parts) {
    while (points.length * step < done + length - 1e-6) points.push(at(points.length * step - done));
    done += length;
  }
  return points;
}
