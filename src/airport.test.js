import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPAN, HANGAR, FIRE_STATION, TERMINAL, TOWER, UNIT, planAirport } from './airportPlan.js';
import { buildAircraft } from './airportAircraft.js';
import { createMarkings, paintGroundMap } from './airportGround.js';
import { BARRIERS, FAR_BARRIERS } from './airportModels.js';
import { RUNWAY, zoneOf } from './airportRoom.js';
import { createBarriers, nearestSample } from './barriers.js';
import { CARS, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { DAY, atTime } from './daytime.js';
import { LEVELS } from './levels.js';
import { buildModel, isOffRoad } from './props.js';
import { CRASH } from './race.js';
import { trackOf } from './track.js';
import { createVehicle, updateVehicle } from './vehicle.js';

const level = LEVELS.find(({ id }) => id === 'lentokentta');
const track = trackOf(level);
const { samples, room, length } = track;
const count = samples.length;
const plan = planAirport(track);
const DT = 1 / 60;
const WIDEST = Math.max(...samples.map((_, i) => room.edgeAt(1, i)));

/** Rakennukset ja koneet suorakulmioina: { x, z, turn, width, length }. */
const buildings = [
  ...plan.hangars.map((hangar) => ({ ...hangar, width: HANGAR.width, length: HANGAR.depth })),
  { ...TERMINAL, length: TERMINAL.depth }, { ...FIRE_STATION, length: FIRE_STATION.depth }, { ...TOWER, width: 15, length: 15 },
];
const planes = plan.planes.map((plane) => ({ ...plane, length: SPAN[plane.kind][0], width: SPAN[plane.kind][1] }));
const inside = ({ x, z, turn, width, length: long }, place, margin = 0) => {
  const [dx, dz] = [place.x - x, place.z - z];
  return Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) < width / 2 + margin && Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)) < long / 2 + margin;
};

test('Lentokenttä on tasainen alle 2200 metrin lenkki, jonka osat eivät osu toisiinsa', () => {
  assert.ok(length > 1850 && length < 2200, `${length}`);
  assert.ok(samples[0].position.distanceTo(samples.at(-1).position) < 1.3);
  for (let i = 0; i < count; i += 4) {
    for (let j = i + 1; j < count; j += 4) {
      if (Math.min(j - i, count - j + i) * 1.2 > 90) assert.ok(samples[i].position.distanceTo(samples[j].position) > room.edgeAt(1, i) + room.edgeAt(1, j) + 6, `${i} ja ${j}`);
    }
  }
});

test('rata mutkittelee koko ajan: pisin suora jää alle 80 metriin', () => {
  assert.ok(room.turns.length >= 20);
  for (const way of [-1, 1]) assert.ok(room.turns.filter((turn) => turn.way === way).length >= 8);
  const bent = samples.map((_, i) => samples[(i + count - 3) % count].tangent.angleTo(samples[(i + 3) % count].tangent) > 0.02);
  let [longest, run] = [0, 0];
  for (let i = 0; i < count * 2; i++) {
    run = bent[i % count] ? 0 : run + 1;
    longest = Math.max(longest, run);
  }
  assert.ok((longest * length) / count < 80, `${(longest * length) / count}`);
});

test('kiitorata, kääntöpaikka, rullaustie ja asemataso ovat kaikki mukana, ja kiitoradalla on leveintä', () => {
  const zones = samples.map(({ position }) => zoneOf(position));
  for (const [zone, least] of [['runway', 0.2], ['pad', 0.05], ['taxi', 0.1], ['apron', 0.25]]) assert.ok(zones.filter((value) => value === zone).length / count > least, zone);
  assert.ok(room.edgeAt(1, zones.indexOf('runway') + 60) > room.edgeAt(1, zones.indexOf('apron') + 40));
  samples.forEach(({ position }, i) => {
    if (zones[i] === 'runway' && position.x < RUNWAY.threshold) assert.ok(Math.abs(position.z) + room.edgeAt(1, i) < RUNWAY.half + 9, `${i}`);
  });
});

test('esterivi kulkee radan molemmilla puolilla ilman aukkoja', () => {
  for (const side of [-1, 1]) {
    const row = plan.edges.filter((edge) => edge.side === side);
    row.forEach((unit, n) => {
      const next = row[(n + 1) % row.length];
      const gap = Math.hypot(next.x - unit.x, next.z - unit.z) - (UNIT[unit.kind] + UNIT[next.kind]) / 2;
      assert.ok(gap < (n === row.length - 1 ? 2.6 : 0.8), `${side}/${n}: ${gap}`);
      const { position } = samples[nearestSample(samples, unit.x, unit.z, unit.i, 20)];
      assert.ok(Math.hypot(position.x - unit.x, position.z - unit.z) > room.edgeAt(side, unit.i) - 0.1);
    });
  }
  assert.deepEqual([...new Set(plan.edges.map(({ kind }) => kind))].sort(), ['block', 'low', 'tyres', 'water']);
});

test('koneet, rakennukset ja kalusto ovat radan ulkopuolella eivätkä sisäkkäin', () => {
  for (const spot of [...buildings, ...planes]) assert.ok(isOffRoad(samples, spot, spot.width, spot.length, WIDEST + 0.5), `${spot.kind ?? 'rakennus'} ${spot.x}, ${spot.z}`);
  for (const spot of plan.vehicles) {
    assert.ok(isOffRoad(samples, spot, ...spot.size, WIDEST + 0.5), `${spot.kind} ${spot.x}, ${spot.z}`);
    for (const building of buildings) assert.ok(!inside(building, spot, 0.8), `${spot.kind} seinässä`);
  }
  for (const mast of plan.masts) for (const building of buildings) assert.ok(!inside(building, mast), `masto ${mast.x}, ${mast.z}`);
  for (const plane of planes) {
    const home = plan.hangars.find((hangar) => inside({ ...hangar, width: HANGAR.width, length: HANGAR.depth }, plane));
    if (home) assert.ok(home.open[1] > home.open[0], 'hallissa oleva kone näkyy avoimesta ovesta');
  }
});

test('lentokoneilla on oikeat mitat, ja pyörät ovat maassa', () => {
  for (const [kind, [long, wide]] of Object.entries(SPAN)) {
    const geometry = buildAircraft(kind, 1);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    assert.ok(Math.abs(max.z - min.z - long) < 1.2, `${kind}: pituus ${max.z - min.z}`);
    assert.ok(Math.abs(max.x - min.x - wide) < 1.2, `${kind}: kärkiväli ${max.x - min.x}`);
    assert.ok(Math.abs(min.y) < 0.12, `${kind}: ${min.y}`);
    for (const name of ['position', 'normal', 'uv']) assert.ok(geometry.getAttribute(name).array.every(Number.isFinite), `${kind} ${name}`);
  }
});

test('kaukaa piirrettävä este on yhtä suuri kuin läheltä piirrettävä mutta kevyempi', () => {
  for (const kind of Object.keys(BARRIERS)) {
    const [near, far] = [BARRIERS, FAR_BARRIERS].map((models) => buildModel(models[kind]().flat()));
    for (const geometry of [near, far]) geometry.computeBoundingBox();
    for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(near.boundingBox.max[axis] - far.boundingBox.max[axis]) < 0.1, `${kind} ${axis}`);
    assert.ok(far.getAttribute('position').count * 2 < near.getAttribute('position').count, kind);
  }
});

test('kevyt hipaisu ei katkaise ketjua, kova osuma katkaisee, eikä auto tai kamera karkaa', () => {
  const barriers = createBarriers(samples, room);
  const solid = [...buildings, ...planes];
  for (const { id } of CARS) {
    for (let i = 20; i < count; i += Math.round(count / 9)) {
      for (const side of [-1, 1]) {
        const { position, right, tangent } = samples[i];
        for (const [out, speed, crash, gap] of [[0.1, 14, false, 1.4], [1.1, 22, true, 3.2]]) {
          const offset = side * (room.edgeAt(side, i) - gap);
          const heading = Math.atan2(-tangent.x, -tangent.z) - side * out;
          const car = Object.assign(createVehicle({ x: position.x + right.x * offset, y: 0, z: position.z + right.z * offset, heading }, handlingOf(id, level.grip)), { speed });
          const chase = createChaseCamera();
          chase.snap(car);
          barriers.reset();
          let hit = 0;
          for (let n = 0; n < (crash ? 90 : 40); n++) {
            updateVehicle(car, { throttle: crash ? 1 : 0, brake: 0, handbrake: 0, steer: 0 }, DT, barriers);
            hit = Math.max(hit, car.impact);
            chase.update(car, DT, barriers);
            const at = nearestSample(samples, car.x, car.z, 0, count);
            assert.ok(Math.hypot(samples[at].position.x - car.x, samples[at].position.z - car.z) < room.edgeAt(side, at), `${id} ${i}: auto radan ulkona`);
            assert.ok(!solid.some((spot) => inside(spot, chase.camera.position)), `${id} ${i}: kamera rakenteen sisällä`);
          }
          if (crash) assert.ok(hit > CRASH, `${id} ${i}: ${hit}`);
          else assert.ok(hit < CRASH, `${id} ${i}: ${hit}`);
        }
      }
    }
  }
});

test('jumiin jäänyt auto pääsee peruuttamalla takaisin radalle', () => {
  const barriers = createBarriers(samples, room);
  for (let i = 0; i < count; i += Math.round(count / 12)) {
    const { position, right, tangent } = samples[i];
    const offset = room.edgeAt(1, i) - 1.5;
    barriers.reset();
    const car = createVehicle({ x: position.x + right.x * offset, y: 0, z: position.z + right.z * offset, heading: Math.atan2(-tangent.x, -tangent.z) - Math.PI / 2 }, handlingOf(CARS[0].id, level.grip));
    for (let n = 0; n < 180; n++) updateVehicle(car, { throttle: n < 60 ? 1 : 0, brake: n < 60 ? 0 : 1, handbrake: 0, steer: 0 }, DT, barriers);
    const at = samples[nearestSample(samples, car.x, car.z, i, 80)].position;
    assert.ok(Math.hypot(at.x - car.x, at.z - car.z) < offset - 3, `${i}`);
  }
});

test('kiitoradan valorivit ovat oikean värisiä ja jatkuvat kynnykseltä päähän', () => {
  const rows = plan.lights.filter(({ body, z }) => body === 'edge' && Math.abs(Math.abs(z) - RUNWAY.half - 1.2) < 0.01);
  for (const side of [-1, 1]) {
    const xs = rows.filter(({ z }) => Math.sign(z) === side).map(({ x }) => x).sort((a, b) => a - b);
    assert.ok(xs.at(-1) >= RUNWAY.threshold - 1 && xs[0] < RUNWAY.west + 16);
    // Vain radan kohdalta puuttuu valo: sen läpi ajettaisiin.
    const onRoad = (x) => {
      const near = nearestSample(samples, x, side * (RUNWAY.half + 1.2), 0, count);
      return Math.hypot(samples[near].position.x - x, samples[near].position.z - side * (RUNWAY.half + 1.2)) < room.edgeAt(1, near) + 1;
    };
    xs.slice(1).forEach((x, n) => assert.ok(x - xs[n] < 16 || onRoad(xs[n] + 15), `aukko kohdassa ${xs[n]}`));
  }
  const colors = new Set(plan.lights.map(({ color }) => color));
  assert.ok(colors.size >= 6, 'keltainen, valkoinen, sininen, vihreä ja punainen');
  // Radan molemmin puolin on valo vähintään joka 9. metrillä, joten pimeässäkin näkee, minne tie jatkuu.
  const markers = plan.lights.filter(({ body }) => body === 'marker');
  samples.forEach(({ position, right }, i) => {
    if (i % 5) return;
    for (const side of [-1, 1]) {
      const [x, z] = [position.x + right.x * side * room.edgeAt(side, i), position.z + right.z * side * room.edgeAt(side, i)];
      assert.ok(markers.some((light) => Math.hypot(light.x - x, light.z - z) < 4.5), `${i}/${side}`);
    }
  });
});

test('radalla ei ole valaisimia, joiden läpi auto ajaisi', () => {
  for (const { x, z, body } of plan.lights.filter((light) => ['edge', 'taxi', 'papi', 'raised'].includes(light.body))) {
    const i = nearestSample(samples, x, z, 0, count);
    const { position } = samples[i];
    assert.ok(Math.hypot(position.x - x, position.z - z) > room.edgeAt(1, i), `${body} kohdassa ${x}, ${z}`);
  }
});

test('valojen valo piirretään karttaan vain yöllä', () => {
  const [night, day] = [true, false].map((lit) => paintGroundMap(track, plan, SPAN, lit).data);
  const lit = (data) => {
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  };
  assert.ok(lit(night) > 1e6);
  assert.equal(lit(day), 0);
});

test('maalaukset ovat maassa ja näkyvät ylhäältä', () => {
  for (const [name, parts] of Object.entries(createMarkings(track))) {
    assert.ok(parts.length > 0, name);
    for (const part of parts) {
      const [position, index] = [part.getAttribute('position'), part.index.array];
      const [a, b, c] = [0, 1, 2].map((k) => [position.getX(index[k]), position.getZ(index[k])]);
      assert.ok((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0, name);
      assert.ok(position.getY(0) > 0.03 && position.getY(0) < 0.1);
    }
  }
});

test('päivällä taivas on pilvetön ja aurinko kirkas, yöllä aurinkoa ei ole', () => {
  const day = atTime(level, DAY).theme;
  assert.ok(day.sky.cover < 0, 'ei hattaraakaan');
  assert.ok(day.sun.clear);
  assert.equal(level.theme.sun, undefined);
  assert.equal(day.scenery, level.theme.scenery);
  assert.equal(level.grip, undefined, 'pito on sama kuin muilla asfalttikentillä');
});
