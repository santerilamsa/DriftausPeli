import { handlingOf } from './cars.js';
import { createOtherCar } from './otherCar.js';
import { createPlayback } from './recording.js';
import { HANDLING } from './vehicle.js';

const KEY = 'driftauspeli.haamu';
export const ON = 'paalla';
export const OFF = 'pois';

const STRENGTH = 0.42; // haamun peitto, 1 = läpinäkymätön
const CLEAR = [3, 9]; // m; lähempänä pelaajan autoa tai näkölinjaa haamua ei näy, ja kauempana se näkyy kokonaan
const FAR = [150, 190]; // m; kaukaista haamua ei erota, joten sitä ei piirretä
const END = 0.8; // s; haamu häipyy ennen maaliviivaa

const smooth = (value, from, to) => {
  const part = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** Etäisyys (m) kameran ja auton välisestä janasta. */
function sightGap(place, vehicle, eye) {
  const [ax, ay, az] = [vehicle.x - eye.x, vehicle.y - eye.y, vehicle.z - eye.z];
  const [bx, by, bz] = [place.x - eye.x, place.y - eye.y, place.z - eye.z];
  const along = Math.min(Math.max((ax * bx + ay * by + az * bz) / Math.max(ax * ax + ay * ay + az * az, 1e-6), 0), 1);
  return Math.hypot(bx - ax * along, by - ay * along, bz - az * along);
}

/** Haamun peitto: se ei saa peittää pelaajan autoa eikä näkymää. left on aika haamun maaliintuloon (s). */
export function ghostOpacity(place, vehicle, eye, left) {
  const far = Math.hypot(place.x - eye.x, place.y - eye.y, place.z - eye.z);
  return STRENGTH * smooth(sightGap(place, vehicle, eye), ...CLEAR) * (1 - smooth(far, ...FAR)) * smooth(left, 0, END);
}

/** Haamun valinta muistetaan tässä selaimessa. Jos selain estää tallennuksen, valinta säilyy sivun sulkemiseen asti. */
export function createGhostChoice(getStorage = () => localStorage) {
  let choice = ON;
  try {
    if (getStorage().getItem(KEY) === OFF) choice = OFF;
  } catch {
    // Tallennustilaa ei saa lukea: haamu on päällä.
  }
  return {
    get: () => choice,
    set(next) {
      choice = next === OFF ? OFF : ON;
      try {
        getStorage().setItem(KEY, choice);
      } catch {
        // Valinta jää tämän istunnon ajaksi.
      }
    },
  };
}

/** Pelaajan paras ajo läpikuultavana autona. Se lähtee pelaajan kanssa samaan aikaan ja vain näkyy. */
export function createGhost(models, store) {
  const car = createOtherCar(models, { ghost: true });
  let key = null; // mikä ajo on haettu
  let playback = null;
  let clock = 0; // aika lähdöstä (s)
  let running = false;
  let on = true; // pelaajan valinta
  let warm = false; // onko malli jo näytönohjaimen muistissa

  /** Ottaa ajon käyttöön, ellei toista ole jo pyydetty. */
  async function use(next, find) {
    if (next === key) return;
    key = next;
    playback = null;
    car.hide();
    try {
      const recording = await find();
      if (!recording || next !== key) return;
      await car.show(recording.car);
      if (next !== key) return;
      warm = false;
      playback = createPlayback(recording, { ...HANDLING, ...handlingOf(recording.car) });
      playback.finish = recording.finish;
    } catch {
      if (next === key) key = null; // malli ei latautunut: seuraava haku yrittää uudelleen
    }
  }
  const keyOf = (level, track, score) => `${level}:${track}:${score}`;

  return {
    object: car.object,
    setVisible: car.setVisible,
    /** Haamun varjostimet käännetään kentän mukana, joten sillä pitää olla malli jo ennen ensimmäistä haamua. */
    prepare: car.show,
    /** Pelaajan valinta. Pois kytketyn haamun ajo etenee piilossa, joten kesken ajon palautettu haamu on oikeassa kohdassa. */
    setOn(value) {
      on = value;
      if (!on) car.hide();
    },
    /** Hakee ennätysajon (score) tallenteen. Nollalla haamua ei ole. */
    load: (level, track, score) => use(keyOf(level, track, score), () => store.load(level, track, score)),
    /** Uusi ennätysajo: se on haamuna heti seuraavassa ajossa, vaikka tallennus olisi kesken. */
    async record(recording, score, previous) {
      if (!recording || !(score > previous)) return;
      await Promise.all([
        use(keyOf(recording.level, recording.track, score), async () => recording),
        store.save(recording, score, previous),
      ]);
    },
    /** Ajo alkaa. */
    begin() {
      clock = 0;
      running = true;
      car.hide();
    },
    stop() {
      running = false;
      car.hide();
    },
    /** Kutsutaan joka kuvassa kameran jälkeen. */
    update(vehicle, eye, dt) {
      if (!running) return;
      clock += dt;
      if (!playback || !on) return;
      const left = playback.finish - clock;
      if (left <= 0) return car.hide();
      const { vehicle: place } = playback.seek(clock);
      car.update(place, { opacity: ghostOpacity(place, vehicle, eye, left) });
    },
    /** Valikossa: malli piirretään kerran näkymättömänä, jotta sen lataus näytönohjaimelle ei nykäise ajoa. */
    warmUp(vehicle) {
      if (warm || !playback || !on) return car.hide();
      warm = true;
      car.update(vehicle, { opacity: Number.MIN_VALUE });
    },
  };
}
