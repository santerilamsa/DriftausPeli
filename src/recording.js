import { WHEEL_RADIUS } from './vehicle.js';

/**
 * Ajon tallenne: auton tila tasavälein niin, että ajo voidaan piirtää ja kuulla uudelleen ilman ajomallia.
 * Tallenne ei muuta mitään pelissä. Sen voi toistaa createPlayback ja viedä talteen encodeRecording.
 */
export const RATE = 30; // näytettä sekunnissa; toisto laskee välit
const LONGEST = 600; // s; tätä pidemmästä ajosta ei tehdä tallennetta
const VERSION = 1; // kasvata, kun kanavat muuttuvat: vanhoja tallenteita ei silloin enää lueta
const MAGIC = 0x44505231; // "DPR1"

const PLACE = ['x', 'y', 'z', 'heading']; // täydellä tarkkuudella
/**
 * Muut kanavat mahtuvat kahteen tavuun: arvo kerrotaan luvulla scale. Näytteiden välissä arvo liukuu tasaisesti,
 * mutta 'step' pysyy edellisessä ja 'hit' hyppää heti uuteen huippuunsa, jotta törmäys kuuluu täydellä voimalla.
 */
const CHANNELS = [
  ['climb', 20000], ['bank', 20000],
  ['speed', 300], ['sideSpeed', 300], ['driftAngle', 10000],
  ['steer', 20000], ['throttle', 30000], ['rearRoll', 80],
  ['frontSlide', 30000], ['rearSlide', 30000],
  ['pitch', 200], ['roll', 200],
  ['impact', 500, 'hit'],
  ['ploughX', 5000, 'step'], ['ploughZ', 5000, 'step'], ['ploughDepth', 5000], ['ploughSpeed', 300],
  ['rpm', 2], ['load', 30000], ['cut', 1, 'step'], ['braking', 1, 'step'],
].map(([name, scale, kind = 'slide']) => ({ name, scale, kind }));
const WIDTH = CHANNELS.length;
/** Hyppäävien ajoneuvojen (flight.js) lisäkanavat. Tallenteen tieto flies kertoo, että ne ovat mukana, joten autojen tallenteet eivät muutu. */
const FLIGHT = [['air', 1000], ['squat', 50000], ['landing', 1000, 'hit'], ['powder', 30000], ['ice', 30000], ['wheelspin', 30000], ['rise', 500], ['flights', 1, 'step']];
/** Ajoneuvolajin omat kentät FLIGHT-kanavien jälkeen. Tallenteen tieto extras (rides.js) on tämän avain. */
const EXTRAS = Object.fromEntries(Object.entries({
  bike: [['wheelie', 20000], ['fork', 50000], ['shock', 50000], ['dip', 50000]],
  sled: [['whip', 20000], ['flipX', 30000], ['flipY', 30000]],
  surf: [['gap', 500], ['tube', 30000], ['fall', 15000], ['spinX', 30000], ['spinY', 30000], ['flipX', 30000], ['flipY', 30000], ['grab', 30000]],
}).map(([kind, fields]) => [kind, fields.map(([name, scale]) => ({ name, scale, kind: 'slide' }))]));
const MOST_EXTRAS = Math.max(...Object.values(EXTRAS).map((fields) => fields.length));
CHANNELS.push(...FLIGHT.map(([name, scale, kind = 'slide']) => ({ name, scale, kind })));
const EXTRA = CHANNELS.length;
// Omat kentät ovat kaikilla lajeilla samoilla paikoilla, joten nimet tulevat tallenteen lajista.
const channelsOf = ({ extras }) => [...CHANNELS.slice(0, EXTRA), ...(EXTRAS[extras] ?? [])];
const widthOf = ({ flies, extras }) => (flies ? EXTRA + (EXTRAS[extras]?.length ?? 0) : WIDTH);
const VALUES = PLACE.length + EXTRA + MOST_EXTRAS;
const OWN = PLACE.length + EXTRA; // ensimmäisen oman kentän paikka
const AT = Object.fromEntries([...PLACE, ...CHANNELS.map(({ name }) => name)].map((name, i) => [name, i]));
const KINDS = [...PLACE.map(() => 'slide'), ...CHANNELS.map(({ kind }) => kind), ...Array(MOST_EXTRAS).fill('slide')];

const blend = (kind, a, b, part) => (kind === 'step' ? a : kind === 'hit' && b > a ? b : a + (b - a) * part);
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

function read(values, vehicle, engine, braking, own) {
  const { plough } = vehicle;
  if (vehicle.air !== undefined) for (const [name] of FLIGHT) values[AT[name]] = vehicle[name];
  for (let i = 0; i < own.length; i++) values[OWN + i] = vehicle[own[i].name] ?? 0;
  values[AT.x] = vehicle.x;
  values[AT.y] = vehicle.y;
  values[AT.z] = vehicle.z;
  values[AT.heading] = vehicle.heading;
  values[AT.climb] = vehicle.climb;
  values[AT.bank] = vehicle.bank;
  values[AT.speed] = vehicle.speed;
  values[AT.sideSpeed] = vehicle.sideSpeed;
  values[AT.driftAngle] = vehicle.driftAngle;
  values[AT.steer] = vehicle.steer;
  values[AT.throttle] = vehicle.throttle;
  values[AT.rearRoll] = vehicle.rearRoll;
  values[AT.frontSlide] = vehicle.frontSlide;
  values[AT.rearSlide] = vehicle.rearSlide;
  values[AT.pitch] = vehicle.pitch;
  values[AT.roll] = vehicle.roll;
  values[AT.impact] = vehicle.impact;
  values[AT.ploughX] = plough ? plough.x - vehicle.x : 0;
  values[AT.ploughZ] = plough ? plough.z - vehicle.z : 0;
  values[AT.ploughDepth] = plough ? plough.depth : 0;
  values[AT.ploughSpeed] = plough ? plough.speed : 0;
  values[AT.rpm] = engine.rpm;
  values[AT.load] = engine.load;
  values[AT.cut] = engine.cut;
  values[AT.braking] = braking ? 1 : 0;
}

/**
 * Tallentaa ajoa. Kaikki muisti varataan heti, joten ajon aikana ei varata mitään, ja sama tallennin käy ajosta toiseen.
 */
export function createRecorder(longest = LONGEST) {
  const most = longest * RATE + 1;
  const places = new Float32Array(most * PLACE.length);
  const states = new Int16Array(most * (EXTRA + MOST_EXTRAS));
  let before = new Float64Array(VALUES);
  let after = new Float64Array(VALUES);
  let info = null;
  let own = []; // ajoneuvolajin omat kentät
  let channels = CHANNELS;
  let count = 0;
  const clock = new Float64Array(1); // kulunut aika (s) taulukossa, koska muuttuja varaisi luvulle muistia joka kuvassa
  let finish = null;

  function write(part) {
    const width = widthOf(info);
    const [place, state] = [count * PLACE.length, count * width];
    for (let i = 0; i < PLACE.length; i++) places[place + i] = before[i] + (after[i] - before[i]) * part;
    for (let i = 0; i < width; i++) {
      const at = PLACE.length + i;
      states[state + i] = clamp(Math.round(blend(KINDS[at], before[at], after[at], part) * channels[i].scale), -32767, 32767);
    }
    count++;
  }

  return {
    /** Aloittaa uuden tallenteen auton lähtöpaikasta. about: { level, car } ovat kentän ja auton id:t, flies kertoo, että ajoneuvo hyppää, ja extras sen omat kentät. */
    begin(about, vehicle, engine) {
      info = about;
      own = EXTRAS[about.extras] ?? [];
      channels = channelsOf(about);
      count = clock[0] = 0;
      finish = null;
      read(after, vehicle, engine, false, own);
      write(1);
    },
    /** Kutsutaan joka kuvassa ajomallin jälkeen. Näytteet lasketaan tasavälein, vaikka kuvat tulisivat epätasaisesti. */
    add(vehicle, engine, braking, dt) {
      if (!info || dt <= 0) return;
      [before, after] = [after, before];
      read(after, vehicle, engine, braking, own);
      const start = clock[0];
      clock[0] += dt;
      while (count < most && count <= clock[0] * RATE) write(clamp((count / RATE - start) / dt, 0, 1));
    },
    /** Merkitsee maaliintulon. Tallennusta voi jatkaa vielä jarrutuksen ajan. */
    finish() {
      finish ??= clock[0];
    },
    /** Tallennus jatkuu vielä seconds sekuntia maaliintulon jälkeen. */
    isRunning: (seconds) => finish === null || clock[0] < finish + seconds,
    /** Mahtuiko ajo maaliin asti muistiin. */
    fits: () => (finish ?? clock[0]) * RATE <= most - 1,
    /** Valmis tallenne omana kopionaan, tai null, jos ajo oli liian lyhyt tai pitkä. */
    take() {
      if (!info || count < 2 || !this.fits()) return null;
      return {
        ...info,
        rate: RATE,
        count,
        duration: (count - 1) / RATE,
        finish: Math.min(finish ?? Infinity, (count - 1) / RATE),
        places: places.slice(0, count * PLACE.length),
        states: states.slice(0, count * widthOf(info)),
      };
    },
  };
}

/**
 * Toistaa tallenteen. vehicle ja engine kelpaavat piirrolle ja äänille oikean auton ja moottorin paikalle:
 * samat kentät, mutta ajomallia ei ajeta. Ne ovat samat oliot koko toiston ajan.
 */
export function createPlayback(recording, handling = { lean: 1 }, spec = null) {
  const { places, states, count, rate, duration, flies, extras } = recording;
  const width = widthOf(recording);
  const own = EXTRAS[extras] ?? [];
  const channels = channelsOf(recording);
  const values = new Float64Array(VALUES);
  const plough = { x: 0, z: 0, depth: 0, speed: 0 };
  const vehicle = { handling, frontSpin: 0, rearSpin: 0, plough: null };
  const engine = { spec, rpm: 0, load: 0, cut: 0 };
  const playback = {
    vehicle,
    engine,
    duration,
    time: 0,
    braking: false,
    /** Siirtää auton tallenteen hetkeen (s). Paluuarvo on sama playback. */
    seek(next) {
      const time = clamp(next, 0, duration);
      const from = Math.min(Math.floor(time * rate), count - 2);
      const part = time * rate - from;
      for (let i = 0; i < PLACE.length; i++) {
        const a = places[from * PLACE.length + i];
        values[i] = a + (places[(from + 1) * PLACE.length + i] - a) * part;
      }
      for (let i = 0; i < width; i++) {
        const at = PLACE.length + i;
        values[at] = blend(KINDS[at], states[from * width + i], states[(from + 1) * width + i], part) / channels[i].scale;
      }
      show(time - playback.time);
      playback.time = time;
      return playback;
    },
  };

  function show(dt) {
    vehicle.x = values[AT.x];
    vehicle.y = values[AT.y];
    vehicle.z = values[AT.z];
    vehicle.heading = values[AT.heading];
    vehicle.climb = values[AT.climb];
    vehicle.bank = values[AT.bank];
    vehicle.speed = values[AT.speed];
    vehicle.sideSpeed = values[AT.sideSpeed];
    vehicle.driftAngle = values[AT.driftAngle];
    vehicle.steer = values[AT.steer];
    vehicle.throttle = values[AT.throttle];
    vehicle.rearRoll = values[AT.rearRoll];
    vehicle.frontSlide = values[AT.frontSlide];
    vehicle.rearSlide = values[AT.rearSlide];
    vehicle.pitch = values[AT.pitch];
    vehicle.roll = values[AT.roll];
    vehicle.impact = values[AT.impact];
    if (flies) for (const [name] of FLIGHT) vehicle[name] = values[AT[name]];
    for (let i = 0; i < own.length; i++) vehicle[own[i].name] = values[OWN + i];
    // Pyörien asento ei näy tallenteessa, vain pyörimisnopeus.
    vehicle.frontSpin = (vehicle.frontSpin - (vehicle.speed / WHEEL_RADIUS) * dt) % (Math.PI * 2);
    vehicle.rearSpin = (vehicle.rearSpin - vehicle.rearRoll * dt) % (Math.PI * 2);
    plough.x = vehicle.x + values[AT.ploughX];
    plough.z = vehicle.z + values[AT.ploughZ];
    plough.depth = values[AT.ploughDepth];
    plough.speed = values[AT.ploughSpeed];
    vehicle.plough = plough.depth > 0.001 && (values[AT.ploughX] || values[AT.ploughZ]) ? plough : null;
    engine.rpm = values[AT.rpm];
    engine.load = values[AT.load];
    engine.cut = values[AT.cut];
    playback.braking = values[AT.braking] > 0;
  }
  return playback.seek(0);
}

/** Tallenne tavuina (Uint8Array) säilytystä varten: otsake, tiedot JSONina ja kanavat. */
export function encodeRecording({ places, states, ...info }) {
  const text = new TextEncoder().encode(JSON.stringify(info));
  const start = Math.ceil((12 + text.length) / 4) * 4;
  const bytes = new Uint8Array(start + places.byteLength + states.byteLength);
  new Uint32Array(bytes.buffer, 0, 3).set([MAGIC, VERSION, text.length]);
  bytes.set(text, 12);
  bytes.set(new Uint8Array(places.buffer, places.byteOffset, places.byteLength), start);
  bytes.set(new Uint8Array(states.buffer, states.byteOffset, states.byteLength), start + places.byteLength);
  return bytes;
}

/** Lukee encodeRecordingin tavut. Vieras, vanha tai rikkinäinen tallenne on null. */
export function decodeRecording(bytes) {
  try {
    const { buffer } = Uint8Array.from(bytes); // omalta alultaan, jotta kanavat osuvat tasalle
    const [magic, version, length] = new Uint32Array(buffer, 0, 3);
    if (magic !== MAGIC || version !== VERSION) return null;
    const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, length)));
    const { count, rate } = info;
    if (!Number.isInteger(count) || count < 2 || !(rate > 0)) return null;
    const start = Math.ceil((12 + length) / 4) * 4;
    const places = new Float32Array(buffer, start, count * PLACE.length);
    const states = new Int16Array(buffer, start + places.byteLength, count * widthOf(info));
    if (start + places.byteLength + states.byteLength !== buffer.byteLength || !places.every(Number.isFinite)) return null;
    return { ...info, duration: (count - 1) / rate, places, states };
  } catch {
    return null;
  }
}
