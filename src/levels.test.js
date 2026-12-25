import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundCorners } from './corners.js';
import { LEVELS } from './levels.js';
import { cleanProgress } from './progressData.js';
import { EDGE_OFFSET, createTrack } from './road.js';
import { trackOf } from './track.js';
import { recordKey } from './records.js';
import { findTurns } from './turns.js';

for (const level of LEVELS) {
  const { name, theme } = level;
  const { samples, length } = trackOf(level);
  // Vuoristossa tien voi nähdä alempana rinteessä, joten osuudet kulkevat lähempänä toisiaan.
  // Parkkitalossa kaistat ovat vierekkäin samassa hallissa, ja crossirata polveilee pienellä alueella.
  const apart = level.parking ? 32.5 : level.heights || level.moto ? 34 : 50;
  const [shortest, longest] = level.parking ? [1150, 1300] : level.moto ? [1400, 1600] : level.surf ? [1100, 1300] : [1800, 2300];
  const count = samples.length;
  const spacing = length / count;

  test(`${name}: tie ei kulje itsensä päältä`, () => {
    for (let i = 0; i < count; i += 2) {
      for (let j = i + 1; j < count; j += 2) {
        const along = Math.min(j - i, count - (j - i)) * spacing;
        if (along < 80) continue;
        const gap = samples[i].position.distanceTo(samples[j].position);
        // Kauempana toisistaan olevien osuuksien väliin mahtuu maisemaa.
        assert.ok(gap > (along < 130 ? EDGE_OFFSET * 2 + 2 : apart), `kohdat ${i} ja ${j}: ${gap.toFixed(1)} m`);
      }
    }
  });

  test(`${name}: rata on ${shortest / 1000}–${longest / 1000} km ja näytepisteet ovat tasavälein`, () => {
    assert.ok(length > shortest && length < longest, `${length.toFixed(0)} m`);
    samples.forEach(({ position }, i) => {
      const step = position.distanceTo(samples[(i + 1) % count].position);
      const slack = level.fell || level.moto ? 0.12 : 0.03; // hyppyrin rinteessä väli on pidempi
      assert.ok(Math.abs(step - 1.2) < slack, `väli ${step.toFixed(3)} m kohdassa ${i}`);
    });
  });

  test(`${name}: mutkista mahtuu ajamaan`, () => {
    for (let i = 0; i < count; i++) {
      const turn = samples[i].tangent.angleTo(samples[(i + 4) % count].tangent);
      const radius = (4 * spacing) / Math.max(turn, 1e-6);
      assert.ok(radius > EDGE_OFFSET + 2, `säde ${radius.toFixed(1)} m kohdassa ${i}`);
    }
  });

  if (theme.ground.eastEdge) {
    test(`${name}: tie pysyy laiturilla`, () => {
      const furthest = Math.max(...samples.map(({ position }) => position.x));
      assert.ok(furthest + EDGE_OFFSET < theme.ground.eastEdge - 15, `x ${furthest}`);
      const north = Math.min(...samples.map(({ position }) => position.z));
      assert.ok(north - EDGE_OFFSET > theme.ground.northEdge + 8, `z ${north}`);
    });
  }
}

/** Mutkien määrä ja vähintään näin monta yli 80 asteen mutkaa. */
const TWISTY = { satama: { turns: [19, 22], tight: 12 }, kaupunki: { turns: [16, 18], tight: 12 } };
for (const [id, { turns: [fewest, most], tight }] of Object.entries(TWISTY)) {
  const { name, points } = LEVELS.find((level) => level.id === id);
  const { turns, longestStraight } = findTurns(createTrack(points));

  test(`${name}: mutkia on ${fewest}–${most} ja pisin suora on alle 180 m`, (context) => {
    context.diagnostic(`${turns.length} mutkaa, pisin suora ${longestStraight.toFixed(0)} m`);
    assert.ok(turns.length >= fewest && turns.length <= most, `${turns.length} mutkaa`);
    assert.ok(longestStraight < 180, `${longestStraight.toFixed(0)} m`);
  });

  test(`${name}: mukana on hiusneula, kierto ja jyrkkiä kulmia molempiin suuntiin`, () => {
    const degrees = turns.map(({ angle }) => (angle * 180) / Math.PI);
    assert.ok(degrees.some((angle) => angle > 165));
    assert.ok(degrees.filter((angle) => angle > 80).length >= tight);
    for (const way of [-1, 1]) assert.ok(turns.filter((turn) => turn.way === way).length >= 6);
  });
}

test('kenttien tunnukset pysyvät, sillä ennätykset tallennetaan niillä', () => {
  assert.deepEqual(LEVELS.map(({ id }) => id), ['metsatie', 'talvitie', 'satama', 'kaupunki', 'kilparata', 'vuoristo', 'jaarata', 'tunturi', 'motocross', 'surffi', 'parkkitalo', 'rantatie', 'soramonttu', 'aavikko', 'kyla', 'lentokentta']);
  for (const level of LEVELS) {
    const key = recordKey(level);
    assert.deepEqual(cleanProgress({ records: { [key]: 100 } }).records, { [key]: 100 });
  }
});

test('vain Vuoristossa, Tunturissa, Motocrossissa, Rantatiellä, Aavikkotiellä ja Japanilaisessa kylässä on mäkiä ja Parkkitalossa ja Soramontussa ramppeja', () => {
  for (const level of LEVELS) {
    if (level.surf) continue; // vesi liikkuu, joten korkeus tulee aallosta
    const flat = trackOf(level).samples.every(({ position, grade }) => position.y === 0 && grade === undefined);
    assert.equal(flat, !['vuoristo', 'tunturi', 'motocross', 'parkkitalo', 'rantatie', 'soramonttu', 'aavikko', 'kyla'].includes(level.id), level.name);
  }
});

test('mutkat lasketaan kaarevuudesta', () => {
  // Suorakulmio, jossa on neljä mutkaa oikealle
  const track = createTrack(roundCorners([[0, 0], [0, -200, 30], [150, -200, 30], [150, 100, 30], [0, 100, 30]]));
  const { turns, longestStraight } = findTurns(track);
  assert.equal(turns.length, 4);
  assert.ok(turns.every(({ way, angle }) => way === 1 && Math.abs(angle - Math.PI / 2) < 0.15));
  assert.ok(Math.abs(longestStraight - 240) < 8, `${longestStraight}`);
});

test('mahdoton pyöristys huomataan', () => {
  assert.throws(() => roundCorners([[0, 0, 60], [0, -80, 60], [80, -80, 60], [80, 0, 60]]));
});
