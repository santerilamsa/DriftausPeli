import { CARS } from './cars.js';
import { DAY, NIGHT } from './daytime.js';
import { nicknameProblem } from './nickname.js';

/**
 * Huoneen tiedot tietokannassa. Muodon ja oikeudet tarkistaa database.rules.json: muuta molempia yhdessä.
 *
 * seats/KOODI/PAIKKA    pelaajan tunniste. Vain pelaaja itse voi lukea sen, joten tunnisteet eivät näy muille.
 * expiry/KOODI          milloin huone vanhenee
 * rooms/KOODI/info      kenttä ja lähtö; vain huoneen luoja (paikka 0) muuttaa niitä
 * rooms/KOODI/players   nimimerkki, auto, tila ja tulos paikan mukaan; guest on vieraan merkki, jonka säännöt varmistavat
 * rooms/KOODI/cars      autojen tilat ajon aikana (carState.js)
 */
export const SEATS = [0, 1, 2, 3];
export const HOST = 0;
export const GRACE = 30_000; // ms; näin pitkä katko ei vielä vie paikkaa
export const LIFETIME = 3 * 3600_000; // ms; huone vanhenee, ellei siellä enää ajeta
export const LAST_CALL = 60_000; // ms; aikaa muille, kun ensimmäinen on maalissa
export const LONGEST_RACE = 10 * 60_000; // ms
const SLACK = 2000; // ms; juuri ajoissa maaliin tullut ehtii vielä mukaan
const MAX_SCORE = 250_000; // sama kuin tulostaululla
const NUMBER_LIMIT = 9_999_999_999_999;

/** Palvelin vaihtaa tämän kellonajakseen. */
export const SERVER_TIME = { '.sv': 'timestamp' };

const isWhole = (value, most = NUMBER_LIMIT) => Number.isSafeInteger(value) && value >= 0 && value <= most;

/** Kentän ja vuorokaudenajan tunniste. */
export const trackKey = (level, time) => `${level}.${time}`;

/** Huoneen luojan valinnat. Tuntematon kenttä tai viallinen tieto on null. levels ovat pelin kentät. */
export function readInfo(raw, levels) {
  if (!raw || typeof raw !== 'object') return null;
  const { level, time, race, start, racers } = raw;
  if (!levels.some(({ id }) => id === level) || ![DAY, NIGHT].includes(time)) return null;
  if (!isWhole(race, 9999) || !isWhole(start) || typeof racers !== 'string' || !/^[0-3]{0,4}$/.test(racers)) return null;
  return { level, time, race, start, racers: [...new Set(racers)].map(Number).sort() };
}

function readResult(raw) {
  return raw && isWhole(raw.race, 9999) && isWhole(raw.score, MAX_SCORE) && isWhole(raw.at) ? { race: raw.race, score: raw.score, at: raw.at } : null;
}

/** Huoneen pelaajat paikan mukaan. Muut ovat kirjoittaneet nämä: jokainen arvo tarkistetaan. */
export function readPlayers(raw) {
  const players = [];
  for (const seat of SEATS) {
    const player = raw?.[seat];
    if (!player || typeof player !== 'object') continue;
    const named = typeof player.name === 'string' && !nicknameProblem(player.name);
    players.push({
      seat,
      name: named ? player.name : `Pelaaja ${seat + 1}`,
      guest: player.guest === true,
      car: CARS.some(({ id }) => id === player.car) ? player.car : CARS[0].id,
      loaded: typeof player.loaded === 'string' ? player.loaded : '',
      left: isWhole(player.left) ? player.left : 0,
      visit: isWhole(player.visit) ? player.visit : 0,
      out: isWhole(player.out, 9999) ? player.out : 0,
      result: readResult(player.result),
    });
  }
  return players;
}

/** Nimi muille näytettäväksi. Nimimerkissä ei voi olla sulkeita, joten merkkiä ei voi kirjoittaa itse. */
export const shownName = ({ name, guest }) => (guest ? `${name} (vieras)` : name);

/** Onko pelaaja poistunut huoneesta tai ollut poissa liian kauan. */
export const isGone = (player, now) => !player || (player.left > 0 && now - player.left > GRACE);

/**
 * Ajon tilanne: jokaisen ajajan tila on 'driving', 'finished', 'late', 'lost' tai 'out'. roster on lähdössä
 * talteen otetut nimet ja nähdyt tulokset, jotta poistunutkin pelaaja näkyy. deadline on hetki, jona ajo viimeistään päättyy.
 */
export function readRace(info, players, roster, now) {
  if (!info?.start || !info.race) return null;
  const rows = info.racers.map((seat) => {
    const player = players.find((candidate) => candidate.seat === seat);
    const known = roster.get(seat);
    const result = player?.result?.race === info.race ? player.result : known?.result ?? null;
    const { name, guest, car } = known ?? player ?? { name: `Pelaaja ${seat + 1}`, guest: false, car: CARS[0].id };
    return { seat, name, guest, car, player, result };
  });
  const first = Math.min(...rows.map(({ result }) => result?.at ?? Infinity));
  const deadline = Math.min(first + LAST_CALL, info.start + LONGEST_RACE);
  const over = now > deadline + SLACK;
  const standings = rows.map(({ player, result, ...row }) => {
    if (result && result.at <= deadline + SLACK) return { ...row, state: 'finished', score: result.score };
    const state = !player || player.out === info.race ? 'out' : over ? 'late' : isGone(player, now) ? 'lost' : 'driving';
    return { ...row, state, score: null };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.seat - b.seat);
  const best = standings[0]?.score ?? null;
  return {
    number: info.race,
    start: info.start,
    deadline,
    standings,
    done: standings.every(({ state }) => state !== 'driving'),
    winners: best === null ? [] : standings.filter(({ score }) => score === best).map(({ seat }) => seat),
  };
}
