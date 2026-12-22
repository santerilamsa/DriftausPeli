/**
 * Kierrosajat ja tulostaulun rivit. Aika tallennetaan muodossa '93450.viima': millisekunnit ja auto.
 * Samat rajat ovat tiedostossa firestore.rules: muuta molempia yhdessä.
 */
export const MIN_LAP = 40_000; // ms; lyhintä rataa ei ehdi ajaa nopeammin edes huippunopeudella
export const MAX_LAP = 600_000;
export const BOARD_SIZE = 10; // näytettävät rivit
export const RANK_LIMIT = 50; // oma sija lasketaan enintään tähän asti
const LAP = /^([1-9][0-9]{4,5})\.([a-z]{1,20})$/;

export const readLap = (lap) => {
  const [, time, car] = LAP.exec(lap);
  return { time: Number(time), car };
};
const isTime = (time) => Number.isInteger(time) && time >= MIN_LAP && time <= MAX_LAP;
export const isLap = (lap) => typeof lap === 'string' && LAP.test(lap) && isTime(readLap(lap).time);

/** Maaliin ajettu aika tallennettavaksi, tai null, jos se ei ole uskottava. */
export function toLap(seconds, car) {
  const time = Math.round(seconds * 1000);
  return isTime(time) ? `${time}.${car}` : null;
}

/** Nopeampi voittaa. Tasatilanteessa järjestys on aina sama, joten laitteet päätyvät samaan aikaan. */
export function isFaster(a, b) {
  const difference = readLap(a).time - readLap(b).time;
  return difference < 0 || (difference === 0 && a < b);
}

/** 93450 → '1:33,45' */
export function lapText(milliseconds) {
  const hundredths = Math.floor(milliseconds / 10);
  const seconds = String(Math.floor(hundredths / 100) % 60).padStart(2, '0');
  return `${Math.floor(hundredths / 6000)}:${seconds},${String(hundredths % 100).padStart(2, '0')}`;
}

/** Auto voi olla uudemmasta peliversiosta, joten sitä ei verrata tämän version autoihin. */
function rowOf(data, track) {
  const lap = data?.nick?.name && data.times?.[track];
  if (!lap) return null;
  const { time, car } = readLap(lap);
  return { name: data.nick.name, car, time };
}

/**
 * Mitä tulostaululla pitää muuttaa, kun pelaajan tiedot muuttuvat pilvessä: [radan tunniste, rivi tai null = poista].
 * Listalla ovat pelaajan parhaat ajat täsmälleen silloin, kun hänellä on nimimerkki.
 */
export function boardChanges(saved, next) {
  const changes = [];
  const listed = saved?.nick?.name ? saved.times : {};
  for (const track of new Set([...Object.keys(listed), ...Object.keys(next?.times ?? {})])) {
    const row = rowOf(next, track);
    if (row ? JSON.stringify(row) !== JSON.stringify(rowOf(saved, track)) : track in listed) changes.push([track, row]);
  }
  return changes;
}
