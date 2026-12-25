import { nearestSample } from './barriers.js';
import { createEchoZone } from './echo.js';
import { heightAt } from './elevation.js';
import { createPlayback } from './recording.js';
import { groundOf } from './rides.js';

/**
 * Uusinnan ohjaaja: jakaa tallenteen kuviin ja etsii niille kamerapaikat. Koko ajo tiedetään etukäteen, joten jokainen
 * paikka tarkistetaan ennen kuin sitä käytetään. Kamera pysyy ajettavalla alueella, jossa ei ole puita, seiniä eikä
 * rakennuksia, ja auton pitää näkyä kameraan saman alueen yli.
 */
export const STEP = 0.1; // s; ajo ja kuvat tarkistetaan näin tiheästi
const SHORTEST = 2.6; // s
const LONGEST = 7;
const HIDDEN = 0.5; // s; auto saa olla enintään näin kauan peitossa yhden kuvan aikana

const CLEARANCE = 0.62; // mukana kulkevan kameran pienin korkeus maasta hyppyreiden kohdalla (m)
const MARGIN = 0.7; // kameran etäisyys reunasta (m)
const EYE = 0.7; // korkeus, josta autoa katsotaan (m)
const BODY = { ahead: 2.25, side: 0.9 };
const ROOM = { fixed: 1.3, moving: 0.8 }; // tilaa auton korin ja kameran välissä (m)
const FAR = 75; // kauempaa autoa ei enää kuvata (m)
const RAY = 1.5; // näköyhteyden tarkistusväli (m)
const CLEAR = { reach: 12, margin: 0.5 }; // lähellä kameraa kaide tai rengaspino peittäisi ison osan kuvasta (m)

/** Tien varren kameran korkeudet (m). Katon alla ja tunnelissa käytetään vain matalia. */
const HEIGHTS = { open: [0.5, 1.4, 3], covered: [0.45, 1.2] };
/** Mukana kulkevat kamerat: paikka auton kulkusuuntaan nähden (m). */
const RIGS = [
  { kind: 'side', ahead: 1.2, side: 4, height: 0.55, worth: 0.6, drift: 0.16 },
  { kind: 'side', ahead: -2.6, side: 3.8, height: 0.7, worth: 0.52, drift: 0.2 },
  { kind: 'lead', ahead: 6.6, side: 1.5, height: 0.75, worth: 0.54, drift: 0.2 },
  { kind: 'tail', ahead: -5.6, side: 0.9, height: 0.95, worth: 0.42, drift: 0.1 },
];

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const smoothstep = (value, low, high) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Auton reitti STEPin välein: paikka, tasoitettu kulkusuunta ja se, kuinka täydessä driftissä auto on (0…1). */
function readPath(recording, samples) {
  const playback = createPlayback(recording);
  const count = Math.floor(recording.duration / STEP) + 2;
  const [x, y, z, heading, drift, speed, vx, vz, gap, tube] = Array.from({ length: 10 }, () => new Float64Array(count));
  const index = new Int32Array(count);
  let near = 0;
  for (let i = 0; i < count; i++) {
    const { vehicle } = playback.seek(i * STEP);
    [x[i], y[i], z[i], heading[i]] = [vehicle.x, vehicle.y, vehicle.z, vehicle.heading];
    [gap[i], tube[i]] = [vehicle.gap ?? 0, vehicle.tube ?? 0];
    speed[i] = Math.hypot(vehicle.speed, vehicle.sideSpeed);
    drift[i] = smoothstep(Math.abs(vehicle.driftAngle), 0.15, 0.4) * smoothstep(speed[i], 4, 8);
    // Surffin ilmatemput näkyvät parhaiten sivusta, samoin kuin auton drifti.
    if (vehicle.spinX !== undefined) drift[i] = Math.max(drift[i], smoothstep(vehicle.air, 0.2, 1));
    // Paikallaan ja peruuttaessa suunta tulee keulasta.
    const [sin, cos] = [Math.sin(vehicle.heading), Math.cos(vehicle.heading)];
    const ahead = Math.max(vehicle.speed, 0) + 2;
    vx[i] = -sin * ahead - cos * vehicle.sideSpeed;
    vz[i] = -cos * ahead + sin * vehicle.sideSpeed;
    // Viimeinen askel on tallenteen lopun jälkeen: liike jatkuu, jotta mukana kulkeva kamera ei pysähdy ennen autoa.
    if (i * STEP > recording.duration && i > 1) for (const axis of [x, y, z]) axis[i] = 2 * axis[i - 1] - axis[i - 2];
    index[i] = near = nearestSample(samples, vehicle.x, vehicle.z, near, i ? 12 : Math.ceil(samples.length / 2));
  }
  const [dx, dz] = [smooth(vx, 7), smooth(vz, 7)];
  for (let i = 0; i < count; i++) {
    const length = Math.hypot(dx[i], dz[i]) || 1;
    dx[i] /= length;
    dz[i] /= length;
  }
  return { count, x, y, z, heading, drift, speed, gap, tube, dx, dz, index, sx: smooth(x, 2), sz: smooth(z, 2) };
}

/** Liukuva keskiarvo reach askelta kumpaankin suuntaan. */
function smooth(values, reach) {
  return values.map((_, i) => {
    let sum = 0;
    for (let j = -reach; j <= reach; j++) sum += values[clamp(i + j, 0, values.length - 1)];
    return sum / (2 * reach + 1);
  });
}

/** Radan vapaa tila kameralle. Näköyhteyksiä tarkistetaan satojatuhansia, joten rata luetaan tavallisiin taulukoihin. */
export function createSpace({ samples, room, length }, ride = null) {
  const ground = ride ? groundOf({ samples, room, length }, ride) : null;
  const count = samples.length;
  const read = (pick) => Float64Array.from(samples, pick);
  const [px, py, pz] = [read(({ position }) => position.x), read(({ position }) => position.y), read(({ position }) => position.z)];
  const [rx, rz] = [read(({ right }) => right.x), read(({ right }) => right.z)];
  const [left, right] = [-1, 1].map((side) => read((_, i) => Math.max(room.edgeAt(side, i), room.filmAt?.(side, i) ?? 0)));
  /** Mihin asti kamera saa mennä: yleensä radan reunaan, surffikentällä vain aallon eteen (room.filmAt). */
  const [filmLeft, filmRight] = room.filmAt ? [-1, 1].map((side) => read((_, i) => room.filmAt(side, i))) : [left, right];
  const film = [filmLeft, filmRight];

  /** Lähin näytepiste kohdan from ympäriltä. */
  function nearest(x, z, from, reach) {
    let best = from;
    let least = Infinity;
    for (let n = from - reach; n <= from + reach; n++) {
      const i = n < 0 ? n + count : n >= count ? n - count : n;
      const distance = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (distance < least) [least, best] = [distance, i];
    }
    return best;
  }
  /** Matka reunaan; negatiivinen on reunan takana. */
  function edge(x, z, i, [low, high] = [left, right]) {
    const lateral = (x - px[i]) * rx[i] + (z - pz[i]) * rz[i];
    return lateral < 0 ? low[i] + lateral : high[i] - lateral;
  }

  return {
    uneven: Boolean(ground),
    /** Onko piste ajettavalla alueella vähintään etäisyydellä margin reunasta. */
    isFree: (x, z, from, margin = MARGIN) => edge(x, z, nearest(x, z, from, 14), film) >= margin,
    /** Liikkuva vesi siihen hetkeen, jossa ajoneuvo on kohdassa { x, z } ja murtumiskohta gap metriä sen takana (surfGround.js). */
    moment(vehicle) {
      if (ground?.wave) ground.follow(vehicle);
    },
    /** Onko kohta kuohun tai kaatuvan huulen sisällä. */
    isWet: (x, y, z) => ground?.isWet?.(x, y, z) ?? false,
    levelAt(x, z, from) {
      if (!ground) return heightAt(samples, x, z, nearest(x, z, from, 14));
      ground.follow({ x, z }); // kinokset uran vieressä ovat uraa korkeammalla
      return ground.heightAt(x, z);
    },
    /** Näkyykö piste b pisteestä a. Säde kulkee b:stä ulospäin, ja sen on pysyttävä ajettavalla alueella ja maan yläpuolella. */
    sees(ax, ay, az, bx, by, bz, from) {
      const length = Math.hypot(ax - bx, az - bz);
      const steps = Math.ceil(length / RAY);
      let index = from;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = bx + (ax - bx) * t;
        const z = bz + (az - bz) * t;
        index = nearest(x, z, index, 3);
        const margin = (1 - t) * length < CLEAR.reach ? CLEAR.margin : 0;
        if (edge(x, z, index) < margin || by + (ay - by) * t < py[index] + 0.12) return false;
      }
      return true;
    },
  };
}

/** Kameran etäisyys auton korin pinnasta (m). */
function bodyGap(path, i, x, z) {
  const [rx, rz] = [x - path.x[i], z - path.z[i]];
  const [sin, cos] = [Math.sin(path.heading[i]), Math.cos(path.heading[i])];
  const ahead = Math.max(Math.abs(-sin * rx - cos * rz) - BODY.ahead, 0);
  const side = Math.max(Math.abs(cos * rx - sin * rz) - BODY.side, 0);
  return Math.hypot(ahead, side);
}

/**
 * Suunnittelee uusinnan kuvat. Paluuarvo on lista { kind, from, to, points }: points on kameran paikka STEPin välein
 * peräkkäisinä koordinaatteina, ja paikallaan pysyvällä kameralla niitä on yksi. kind on 'fixed', 'outside', 'side',
 * 'lead' tai 'tail'. Kuvat jatkuvat toisistaan tallenteen alusta loppuun.
 */
export function planShots(recording, track, level) {
  const { samples } = track;
  const count = samples.length;
  const spacing = track.length / count;
  const path = readPath(recording, samples);
  const space = createSpace(track, level.ride);
  const echo = createEchoZone(track, level);
  const covered = new Map();
  const isCovered = (index) => {
    if (!covered.has(index)) covered.set(index, echo.at(samples[index].position) > 0);
    return covered.get(index);
  };
  const last = path.count - 2;
  const least = Math.round(SHORTEST / STEP);
  const most = Math.round(LONGEST / STEP);

  const momentOf = (i) => space.moment({ x: path.x[i], z: path.z[i], gap: path.gap[i] });
  /** Putkessa surffaajan näkee vain edestä tai takaa: sivulta huuli on välissä. */
  const veiled = (i, x, z) => path.tube[i] > 0.4 && Math.abs((x - path.x[i]) * path.dx[i] + (z - path.z[i]) * path.dz[i]) < 0.8 * Math.hypot(x - path.x[i], z - path.z[i]);

  /** Kiinteän kameran kuvan arvo jokaisella askeleella; 0 = autoa ei näy. Loppuu, jos auto ajaisi kameraa päin. */
  function rateFixed(first, x, y, z, bonus) {
    const values = [];
    let before = null;
    let hidden = 0;
    for (let i = first; i <= Math.min(first + most, last); i++) {
      if (bodyGap(path, i, x, z) < ROOM.fixed) break;
      const [ax, az] = [path.x[i] - x, path.z[i] - z];
      const distance = Math.hypot(ax, az);
      momentOf(i);
      const shown = distance < FAR && !veiled(i, x, z) && !space.isWet(x, y, z) && space.sees(x, y, z, path.x[i], path.y[i] + EYE, path.z[i], path.index[i]);
      hidden = shown ? 0 : hidden + 1;
      if (hidden * STEP > HIDDEN || (!shown && i === first)) break;
      const angle = Math.atan2(ax, az);
      const turn = before === null ? 0 : Math.abs(Math.atan2(Math.sin(angle - before), Math.cos(angle - before))) / STEP;
      before = angle;
      const size = 1 - 0.65 * smoothstep(distance, 26, FAR);
      values.push(shown ? size * (0.66 + (0.34 + bonus) * path.drift[i]) - 0.5 * smoothstep(turn, 1.6, 5) : 0);
    }
    while (values.at(-1) === 0) values.pop();
    return values;
  }

  function fixedShots(first) {
    const shots = [];
    for (const ahead of [12, 20, 28, 38, 50]) {
      // Paikka on siellä, missä auto on hetken päästä; hitaassa vauhdissa lähempänä.
      const at = Math.min(first + ahead, last);
      const index = path.index[at];
      const next = samples[(index + Math.round(8 / spacing)) % count].tangent;
      const { position, right, tangent } = samples[index];
      const bend = tangent.x * next.z - tangent.z * next.x; // + oikealle
      for (const side of [-1, 1]) {
        const lateral = side * ((track.room.filmAt ?? track.room.edgeAt)(side, index) - MARGIN - 0.1);
        const [x, z] = [position.x + right.x * lateral, position.z + right.z * lateral];
        if (!space.isFree(x, z, index)) continue;
        const outside = Math.abs(bend) > 0.1 && Math.sign(bend) !== side;
        for (const height of isCovered(index) ? HEIGHTS.covered : HEIGHTS.open) {
          const y = space.levelAt(x, z, index) + height;
          const values = rateFixed(first, x, y, z, outside ? 0.22 : 0);
          if (values.length > least) shots.push({ kind: outside ? 'outside' : 'fixed', side, height, values, points: [x, y, z] });
        }
      }
    }
    return shots;
  }

  /** Kameran paikka auton mukana askeleella i. */
  function rigPlace(i, { ahead, side, height }, way) {
    momentOf(i);
    const x = path.sx[i] + path.dx[i] * ahead - path.dz[i] * side * way;
    const z = path.sz[i] + path.dz[i] * ahead + path.dx[i] * side * way;
    return [x, space.levelAt(x, z, path.index[i]) + height, z];
  }

  /** Hyppyreiden kohdalla kamera nousee niin, ettei pisteiden välinen matka kulje maan läpi. */
  function overHumps(points, first) {
    if (!space.uneven) return points;
    const raised = Array.from({ length: points.length / 3 }, () => 0);
    for (let n = 0; n < raised.length - 1; n++) {
      momentOf(Math.min(first + n, last));
      const at = (axis, part) => points[n * 3 + axis] + (points[n * 3 + 3 + axis] - points[n * 3 + axis]) * part;
      for (const part of [0.25, 0.5, 0.75]) {
        const lack = space.levelAt(at(0, part), at(2, part), path.index[Math.min(first + n, last)]) + CLEARANCE - at(1, part);
        for (const end of [n, n + 1]) raised[end] = Math.max(raised[end], lack);
      }
    }
    return points.map((value, i) => (i % 3 === 1 ? value + raised[(i - 1) / 3] : value));
  }

  function movingShots(first) {
    const shots = [];
    for (const rig of RIGS) {
      for (const way of [-1, 1]) {
        const values = [];
        const points = [];
        for (let i = first; i <= Math.min(first + most, last); i++) {
          const [x, y, z] = rigPlace(i, rig, way);
          if (!space.isFree(x, z, path.index[i], 0.4) || bodyGap(path, i, x, z) < ROOM.moving) break;
          if (veiled(i, x, z) || space.isWet(x, y, z)) break;
          if (!space.sees(x, y, z, path.x[i], path.y[i] + EYE, path.z[i], path.index[i])) break;
          points.push(x, y, z);
          values.push(rig.worth + rig.drift * path.drift[i] - 0.25 * (1 - smoothstep(path.speed[i], 2, 9)));
        }
        if (first + values.length > last) points.push(...rigPlace(last + 1, rig, way));
        if (values.length > least) shots.push({ kind: rig.kind, side: way, height: rig.height, values, points: overHumps(points, first) });
      }
    }
    return shots;
  }

  /** Kamera auton takana. Se siirretään reunan sisään, joten sen voi näyttää aina. */
  function chaseShot(first) {
    const values = [];
    const points = [];
    for (let i = first; i <= Math.min(first + most, last); i++) {
      let place = null;
      for (let reach = 5.6; reach > 3.2 && !place; reach -= 0.4) {
        const [x, y, z] = rigPlace(i, { ahead: -reach, side: 0, height: 1.1 }, 1);
        if (space.isFree(x, z, path.index[i], 0.4)) place = [x, y, z];
      }
      place ??= inside(rigPlace(i, { ahead: -5, side: 0, height: 1.1 }, 1), path.index[i]);
      points.push(...place);
      values.push(0.3);
    }
    return { kind: 'tail', side: 0, height: 1.1, values, points: overHumps(points, first) };
  }

  function inside([x, , z], from) {
    const index = nearestSample(samples, x, z, from, 14);
    const { position, right } = samples[index];
    const lateral = (x - position.x) * right.x + (z - position.z) * right.z;
    const edgeAt = track.room.filmAt ?? track.room.edgeAt;
    const kept = clamp(lateral, 0.4 - edgeAt(-1, index), edgeAt(1, index) - 0.4) - lateral;
    const [nx, nz] = [x + right.x * kept, z + right.z * kept];
    return [nx, space.levelAt(nx, nz, index) + 1.1, nz];
  }

  const shots = [];
  /** Paras loppuhetki: hyvä kuva jatkuu, ja leikkaus osuu mieluiten driftien väliin. */
  function judge(shot, first) {
    const { values } = shot;
    const rest = last - first;
    let penalty = 0;
    const [previous, older] = [shots.at(-1), shots.at(-2)];
    if (previous?.kind === shot.kind) penalty += shot.kind === 'fixed' || shot.kind === 'outside' ? 0.12 : 0.5;
    if (older?.kind === shot.kind) penalty += 0.12;
    for (const near of [previous, older]) if (near?.height === shot.height) penalty += 0.05;
    if (previous && previous.side && shot.side && previous.side !== shot.side) penalty += 0.06; // liikkeen suunta kuvassa säilyy
    let sum = 0;
    let best = { score: -Infinity };
    for (let n = 0; n < values.length; n++) {
      sum += values[n];
      const left = rest - n;
      if (n < Math.min(least, rest) || (left > 0 && left < least)) continue;
      const score = sum / (n + 1) + 0.14 * smoothstep(n, least, 45) - 0.22 * path.drift[first + n] * (left > 0) - penalty;
      if (score > best.score) best = { score, end: first + n };
    }
    return best;
  }

  for (let first = 0; first < last;) {
    let chosen = null;
    let best = { score: -Infinity };
    for (const shot of [...fixedShots(first), ...movingShots(first), chaseShot(first)]) {
      const result = judge(shot, first);
      if (result.score > best.score) [best, chosen] = [result, shot];
    }
    chosen ??= chaseShot(first);
    const end = best.end ?? Math.min(first + chosen.values.length - 1, last);
    const { kind, side, height, points } = chosen;
    shots.push({
      kind, side, height,
      from: first * STEP,
      to: end >= last ? recording.duration : end * STEP,
      points: Float64Array.from(points.length === 3 ? points : points.slice(0, (end - first + 2) * 3)),
    });
    if (end <= first) break;
    first = end;
  }
  return shots;
}
