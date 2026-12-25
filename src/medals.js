import { categoryOf } from './categories.js';
import { everyWay } from './direction.js';
import { TIME_CAP, isTimed, lapText } from './results.js';

/** Mitalit huonoimmasta parhaaseen. */
export const MEDALS = [
  { id: 'pronssi', name: 'Pronssimitali', to: 'Pronssiin' },
  { id: 'hopea', name: 'Hopeamitali', to: 'Hopeaan' },
  { id: 'kulta', name: 'Kultamitali', to: 'Kultaan' },
];
/** Pronssin, hopean ja kullan rajat: pisteitä, tai aika-ajossa sekunteja. Liukkaalla ja leveällä luisu kestää pidempään. */
const GOALS = {
  metsatie: [3500, 8000, 15000],
  talvitie: [3500, 8000, 15000],
  satama: [3500, 8000, 15000],
  kaupunki: [3500, 8000, 15000],
  kilparata: [4000, 9000, 17000],
  vuoristo: [2500, 6000, 11000],
  jaarata: [15000, 35000, 60000],
  tunturi: [7000, 14000, 25000],
  motocross: [100, 88, 78],
  surffi: [10000, 35000, 65000],
  parkkitalo: [3000, 6500, 11000],
  rantatie: [2500, 6000, 11000],
  soramonttu: [8000, 17000, 30000],
  aavikko: [3000, 7000, 13000],
  kyla: [3000, 7000, 13000],
  lentokentta: [5000, 11000, 20000],
};

/** Kentän rajat samassa muodossa kuin tulokset (results.js): suurempi on parempi. */
export const goalsOf = (level) => GOALS[level.id].map((goal) => (isTimed(level) ? TIME_CAP - goal * 1000 : goal));

/** Tuloksella saatu mitali tai null. */
export const medalOf = (level, result) => MEDALS[goalsOf(level).filter((goal) => result >= goal).length - 1] ?? null;

/** Seuraava mitali: { medal, goal, short }, jossa short on puuttuva matka. Kullan jälkeen null. */
export function nextMedal(level, result) {
  const goals = goalsOf(level);
  const i = goals.findIndex((goal) => result < goal);
  return i < 0 ? null : { medal: MEDALS[i], goal: goals[i], short: goals[i] - result };
}

const inWords = (level, amount) => (isTimed(level)
  ? `${(Math.ceil(amount / 10) / 100).toLocaleString('fi-FI', { minimumFractionDigits: 2 })} sekuntia`
  : `${amount.toLocaleString('fi-FI')} pistettä`);

/** Valikon rivi: mitä seuraavaan mitaliin tarvitaan. */
export function goalText(level, record) {
  const next = nextMedal(level, record);
  if (!next) return 'Kaikki kentän mitalit on ajettu';
  return `${next.medal.to} ${isTimed(level) ? `aika ${lapText((TIME_CAP - next.goal) / 1000)}` : inWords(level, next.goal)}`;
}

/** Tuloksen alla: tällä ajolla saatu mitali ja matka seuraavaan. */
export function medalText(level, result) {
  const [medal, next] = [medalOf(level, result), nextMedal(level, result)];
  return [medal && `${medal.name}!`, next && `${next.medal.to} jäi ${inWords(level, next.short)}.`].filter(Boolean).join(' ');
}

/** Ansaitut mitalit kategoriassa molempiin ajosuuntiin: { earned, of }. */
export function medalCount(levels, category, readRecord) {
  const own = everyWay(levels.filter((level) => categoryOf(level) === category));
  return {
    earned: own.reduce((sum, level) => sum + goalsOf(level).filter((goal) => readRecord(level) >= goal).length, 0),
    of: own.length * MEDALS.length,
  };
}
