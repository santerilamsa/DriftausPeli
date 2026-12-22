import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEchoZone } from './echo.js';
import { LEVELS } from './levels.js';
import { trackOf } from './track.js';

test('kaiku kuuluu tunnelissa ja vain siellä', () => {
  for (const level of LEVELS) {
    const track = trackOf(level);
    const { samples } = track;
    const range = level.echo ?? level.theme.tunnel;
    const zone = createEchoZone(track, level);
    samples.forEach(({ position }, i) => {
      const amount = zone.at(position);
      const place = i / samples.length;
      if (!range || place < range[0] - 0.01 || place > range[1] + 0.01) assert.equal(amount, 0);
      else if (place > range[0] + 0.01 && place < range[1] - 0.01) assert.equal(amount, 1);
    });
    assert.equal(zone.at(samples[0].position), 0); // uusi kierros
  }
});

test('Kaupungin ja Vuoriston tunnelit kaikuvat', () => {
  const echoing = LEVELS.filter(({ echo, theme }) => echo ?? theme.tunnel).map(({ id }) => id);
  assert.deepEqual(echoing, ['kaupunki', 'vuoristo']);
});

test('kenttä voi antaa kaikuvan osuuden erikseen', () => {
  const track = trackOf(LEVELS[0]);
  const zone = createEchoZone(track, { echo: [0.4, 0.5], theme: {} });
  assert.equal(zone.at(track.samples[Math.round(track.samples.length * 0.45)].position), 1);
});
