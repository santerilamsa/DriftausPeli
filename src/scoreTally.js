// Harvinaisin ensin. Bonukset lisäävät pisteitä ketjun kertoimen päälle.
const LABELS = [['wall', 'Seinän vieressä'], ['speed', 'Kova vauhti']];
const LABEL_HOLD = 0.6; // s; kahden voimassa olevan bonuksen tekstit eivät saa vilkkua vuorotellen
const JUMP_HOLD = 1.1; // s; hypyn teksti näkyy hetken alastulon jälkeen
const BANKED = 0.7; // s, näin kauan varmistunut drifti näkyy
const LOST = 1.4;
const LANDING = 0.3; // s, tässä ajassa driftin pisteet ehtivät kokonaispisteiden kohdalle

const approach = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Bonukset, jotka kasvattavat pisteitä juuri nyt. Suunnanvaihdossa kulma käy nollassa eikä pisteitä kerry. */
const activeLabels = ({ rate, bonus }) =>
  rate > 0 ? LABELS.filter(([kind]) => bonus[kind] > 0).map(([, label]) => label) : [];

/**
 * Laskurin näkyvät arvot kierroksen pisteistä (race.js). Vaihe on 'idle', 'drift', 'banked' (pisteet
 * siirtyvät kokonaispisteisiin) tai 'lost' (törmäys vei
 * kertoimen tuomat pisteet, muut siirtyivät kokonaispisteisiin). calm jättää luvun juoksun pois.
 */
export function createScoreTally({ calm = () => false } = {}) {
  let current = null;
  let seen; // edellisen kuvan score ja lost
  let left; // vaihetta jäljellä (s)
  let jumped; // hypyn tekstiä jäljellä (s)
  let jumpCount;
  let hold; // aika, jonka teksti vielä pysyy (s)
  let delay; // aika, jonka jälkeen kokonaispisteet alkavat juosta (s)
  let total;
  let amount;

  const tally = {
    update(race, dt) {
      if (race !== current) {
        current = race;
        seen = { score: race.score, lost: race.lost };
        left = hold = delay = amount = jumped = 0;
        jumpCount = race.jump?.count ?? 0;
        total = race.score;
        Object.assign(tally, { phase: 'idle', label: '', multiplier: 1, amount: 0, level: 0 });
      }
      const banked = race.score - seen.score;
      const lost = Math.round(race.lost - seen.lost);
      seen.score = race.score;
      seen.lost = race.lost;
      left -= dt;
      hold -= dt;
      delay -= dt;
      jumped -= dt;
      if (race.jump && race.jump.count !== jumpCount) {
        jumpCount = race.jump.count;
        jumped = JUMP_HOLD;
      }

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
          if (tally.phase !== 'drift') show('drift', '', 0, 0);
          amount = calm() ? race.drift : approach(amount, race.drift, 14, dt);
          tally.multiplier = race.multiplier;
          const labels = jumped > 0 ? [race.jump.name ?? (race.jump.clean ? 'Puhdas hyppy' : 'Hyppy')] : activeLabels(race);
          // Päättyneen bonuksen teksti ei jää näkyviin.
          const [next = ''] = labels;
          if (next !== tally.label && (hold <= 0 || !labels.includes(tally.label))) {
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
    multiplier: 1, // käynnissä olevan ketjun kerroin
    amount: 0, // ketjun pisteet
    total: 0, // kokonaispisteet
    level: 0, // palkin täyttö 0…1
  };
  return tally;
}
