const STEEP = 0.65; // osuus suurimmasta kertymästä, jolla kulma on jyrkkä
const FULL = 0.97;
const FAST = 25; // m/s
const LABEL_HOLD = 0.6; // s; teksti ei saa vilkkua rajan molemmin puolin
const BANKED = 0.7; // s, näin kauan varmistunut drifti näkyy
const LOST = 1.4;
const LANDING = 0.3; // s, tässä ajassa driftin pisteet ehtivät kokonaispisteiden kohdalle

const approach = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Mitä ajossa tapahtuu juuri nyt. Teksti kuvaa tilannetta, se ei lupaa lisäpisteitä. */
function situation(rate, speed) {
  if (rate >= FULL) return 'Täysi kulma';
  if (rate >= STEEP) return 'Jyrkkä kulma';
  return speed >= FAST ? 'Kova vauhti' : 'Drifti';
}

/**
 * Laskurin näkyvät arvot kierroksen pisteistä (race.js). Vaihe on 'idle', 'drift', 'banked' (pisteet
 * siirtyvät kokonaispisteisiin) tai 'lost' (törmäys vei ne). calm jättää luvun juoksun pois.
 */
export function createScoreTally({ calm = () => false } = {}) {
  let current = null;
  let seen; // edellisen kuvan score ja lost
  let left; // vaihetta jäljellä (s)
  let hold; // aika, jonka teksti vielä pysyy (s)
  let delay; // aika, jonka jälkeen kokonaispisteet alkavat juosta (s)
  let total;
  let amount;

  const tally = {
    update(race, speed, dt) {
      if (race !== current) {
        current = race;
        seen = { score: race.score, lost: race.lost };
        left = hold = delay = amount = 0;
        total = race.score;
        Object.assign(tally, { phase: 'idle', label: '', amount: 0, level: 0 });
      }
      const banked = race.score - seen.score;
      const lost = Math.round(race.lost - seen.lost);
      seen.score = race.score;
      seen.lost = race.lost;
      left -= dt;
      hold -= dt;
      delay -= dt;

      const show = (phase, label, points, seconds) => {
        Object.assign(tally, { phase, label });
        amount = points;
        left = seconds;
        hold = 0;
      };
      // Sama törmäys vie pisteitä monessa kuvassa: ensimmäinen luku jää näkyviin.
      if (tally.phase !== 'lost' || left <= 0) {
        if (lost > 0) show('lost', 'Törmäys', lost, LOST);
        else if (banked > 0) {
          show('banked', 'Talteen', banked, BANKED);
          delay = LANDING;
        }
      }

      if (tally.phase === 'idle' || tally.phase === 'drift' || left <= 0) {
        if (race.drift >= 1) {
          if (tally.phase !== 'drift') show('drift', situation(race.rate, speed), 0, 0);
          amount = calm() ? race.drift : approach(amount, race.drift, 14, dt);
          // Suunnanvaihdossa kulma käy nollassa, mutta drifti jatkuu.
          const next = race.rate > 0 ? situation(race.rate, speed) : tally.label;
          if (next !== tally.label && hold <= 0) {
            tally.label = next;
            hold = LABEL_HOLD;
          }
        } else tally.phase = 'idle';
      }
      tally.amount = Math.round(amount);

      if (calm()) total = race.score;
      else if (delay <= 0) total = approach(total, race.score, 7, dt);
      tally.total = Math.round(total);

      tally.level = tally.phase === 'lost' ? 0 : approach(tally.level, race.rate, 12, dt);
      if (tally.level < 0.005) tally.level = 0;
    },
    phase: 'idle',
    label: '',
    amount: 0, // driftin pisteet
    total: 0, // kokonaispisteet
    level: 0, // palkin täyttö 0…1
  };
  return tally;
}
