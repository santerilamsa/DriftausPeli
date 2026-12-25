import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { nearestSample } from './barriers.js';
import { everyWay } from './direction.js';
import { createEchoZone } from './echo.js';
import { LEVELS } from './levels.js';
import { createPlayback } from './recording.js';
import { createReplayCamera } from './replayCamera.js';
import { createSpace, planShots } from './replayDirector.js';
import { recordLap } from './testDriver.js';
import { trackOf } from './track.js';

const ON_ROADSIDE = new Set(['fixed', 'outside']);
const levelOf = (wanted) => LEVELS.find(({ id }) => id === wanted);

for (const level of everyWay(LEVELS)) {
  test(`${level.name}${level.reverse ? ' vastasuuntaan' : ''}: uusinnan kamerat ovat vapaissa paikoissa ja auto näkyy`, () => {
    const { recording, track, race } = recordLap(level);
    assert.ok(race.finished);
    const shots = planShots(recording, track, level);
    const { samples, room } = track;
    const space = createSpace(track, level.ride);
    const echo = createEchoZone(track, level);
    const playback = createPlayback(recording);
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 600);
    const view = createReplayCamera(camera, shots);

    // Kuvat jatkuvat toisistaan alusta loppuun, eikä mikään niistä jää välähdykseksi tai jumiin.
    assert.equal(shots[0].from, 0);
    assert.equal(shots.at(-1).to, recording.duration);
    shots.slice(1).forEach(({ from }, i) => assert.equal(from, shots[i].to));
    for (const { from, to } of shots) assert.ok(to - from > 2 && to - from < 7.5, `kuva ${from}–${to}`);

    let hidden = 0;
    let roadside = 0;
    let index = 0;
    const dt = 1 / 20;
    for (let time = 0; time <= recording.duration; time += dt) {
      const { vehicle } = playback.seek(time);
      const shot = view.update(vehicle, time);
      const { x, y, z } = camera.position;
      const at = `${shot.kind} ${time.toFixed(1)} s`;
      index = nearestSample(samples, vehicle.x, vehicle.z, index, 20);
      const near = nearestSample(samples, x, z, index, 70);
      const { position, right } = samples[near];
      const lateral = (x - position.x) * right.x + (z - position.z) * right.z;
      const reach = (side) => room.filmAt?.(side) ?? room.edgeAt(side, near) - 0.2;
      assert.ok(lateral > -reach(-1) - 0.01 && lateral < reach(1) + 0.01, `${at}: kamera reunan takana`);
      space.moment?.(vehicle); // liikkuva vesi
      const height = y - space.levelAt(x, z, near);
      assert.ok(height > 0.3 && height < 3.3, `${at}: korkeus ${height}`);
      if (echo.at({ x, z }) > 0.9) assert.ok(height < 1.5, `${at}: liian korkealla katon alla`);

      const [rx, rz] = [x - vehicle.x, z - vehicle.z];
      const [sin, cos] = [Math.sin(vehicle.heading), Math.cos(vehicle.heading)];
      const gap = Math.hypot(Math.max(Math.abs(sin * rx + cos * rz) - 2.25, 0), Math.max(Math.abs(cos * rx - sin * rz) - 0.9, 0));
      assert.ok(gap > 0.6, `${at}: auto osuu kameraan`);
      const seen = space.sees(x, y, z, vehicle.x, vehicle.y + 0.7, vehicle.z, index);
      hidden = seen ? 0 : hidden + dt;
      assert.ok(hidden < 0.8, `${at}: auto on peitossa`);
      if (ON_ROADSIDE.has(shot.kind)) roadside += dt;
      assert.ok(camera.fov > 10 && camera.fov < 65);
    }
    assert.ok(roadside > recording.duration * 0.3, `tien varresta ${((roadside / recording.duration) * 100).toFixed(0)} %`);
    assert.ok(new Set(shots.map(({ kind }) => kind)).size >= 3);
  });
}

test('seinän ja mutkan sisäpuolen läpi ei näe', () => {
  const track = trackOf(levelOf('metsatie'));
  const { samples, room } = track;
  const space = createSpace(track);
  const at = (i, lateral) => {
    const { position, right } = samples[i];
    return [position.x + right.x * lateral, 1, position.z + right.z * lateral];
  };
  const edge = room.edgeAt(1, 100);
  assert.ok(space.isFree(...[0, 2].map((axis) => at(100, 0)[axis]), 100));
  assert.ok(!space.isFree(...[0, 2].map((axis) => at(100, edge + 1)[axis]), 100));
  assert.ok(space.sees(...at(110, 3), ...at(100, 0), 100));
  assert.ok(!space.sees(...at(100, edge + 6), ...at(100, 0), 100));
  // Neulansilmän eri puolilta tie on lähellä, mutta välissä on metsää.
  const count = samples.length;
  let blocked = 0;
  for (let i = 0; i < count; i += 5) if (!space.sees(...at((i + 90) % count, 0), ...at(i, 0), i)) blocked++;
  assert.ok(blocked > 20, `${blocked}`);
});

test('mäen takaa ei näe', () => {
  const samples = Array.from({ length: 80 }, (_, i) => ({
    position: { x: 0, y: 6 * Math.exp(-(((i - 20) / 6) ** 2)), z: -i }, tangent: { x: 0, z: -1 }, right: { x: 1, z: 0 },
  }));
  const space = createSpace({ samples, room: { edgeAt: () => 8 } });
  assert.ok(!space.sees(0, 1, -40, 0, 1, -2, 2));
  assert.ok(space.sees(0, 9, -40, 0, 8, -2, 2));
});

test('paikallaan seisova auto ei sotke kuvia', () => {
  const level = levelOf('metsatie');
  const { recording, track } = recordLap(level, { seconds: 0.5 });
  const still = { ...recording, count: 300, duration: 299 / recording.rate, finish: 5, places: new Float32Array(1200), states: new Int16Array(300 * (recording.states.length / recording.count)) };
  for (let i = 0; i < 300; i++) still.places.set(recording.places.subarray(0, 4), i * 4);
  const shots = planShots(still, track, level);
  assert.equal(shots.at(-1).to, still.duration);
  for (const { points } of shots) assert.ok(points.every(Number.isFinite));
  // Hyvin lyhyt ajo on yksi kuva.
  const short = planShots(recording, track, level);
  assert.equal(short.length, 1);
  assert.equal(short[0].to, recording.duration);
});
