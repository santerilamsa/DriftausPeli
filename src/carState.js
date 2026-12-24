import { velocityOf } from './vehicle.js';

/**
 * Auton tila verkkoa varten: 27 tavua eli 36 merkkiä. Mukana on vain se, mitä toisen auton piirtäminen vaatii.
 * Kanava: [nimi, tavuja, kerroin]. Arvo kerrotaan kertoimella ja pyöristetään.
 */
const CHANNELS = [
  ['x', 3, 100], ['z', 3, 100], ['y', 2, 100], ['heading', 2, 32767 / Math.PI],
  ['speed', 2, 100], ['sideSpeed', 2, 100],
  ['yawRate', 1, 25], ['steer', 1, 200], ['climb', 1, 300], ['bank', 1, 300],
  ['pitch', 1, 8], ['roll', 1, 8], ['rearSlide', 1, 127], ['frontSlide', 1, 127], ['rearRoll', 1, 0.5],
];
const TIME_BYTES = 3; // ms lähdöstä
const BYTES = 27; // loput tavut ovat varalla
export const STATE_LENGTH = 36;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DIGITS = Object.fromEntries([...ALPHABET].map((letter, i) => [letter, i]));
const FASTEST = 90; // m/s; tätä nopeampi auto on viallista tietoa
const FARTHEST = 5000; // m

const clamp = (value, limit) => Math.min(Math.max(value, -limit), limit);
/** Kulma välille -π…π. */
export const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** time on aika lähdöstä (s). */
export function packCar(vehicle, braking, time) {
  const bytes = new Uint8Array(BYTES);
  let at = 0;
  const put = (value, size) => {
    for (let i = size - 1; i >= 0; i--) bytes[at++] = (value >> (8 * i)) & 255;
  };
  put(Math.min(Math.max(Math.round(time * 1000), 0), 0xffffff), TIME_BYTES);
  for (const [name, size, scale] of CHANNELS) {
    const value = name === 'heading' ? wrapAngle(vehicle.heading) : vehicle[name];
    put(clamp(Math.round(value * scale) || 0, 2 ** (8 * size - 1) - 1), size);
  }
  put(braking ? 1 : 0, 1);

  let text = '';
  for (let i = 0; i < BYTES; i += 3) {
    const three = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    text += ALPHABET[three >> 18] + ALPHABET[(three >> 12) & 63] + ALPHABET[(three >> 6) & 63] + ALPHABET[three & 63];
  }
  return text;
}

/** Lukee toisen pelaajan lähettämän tilan. Viallinen tai mahdoton tila on null. */
export function unpackCar(text) {
  if (typeof text !== 'string' || text.length !== STATE_LENGTH || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const bytes = new Uint8Array(BYTES);
  for (let i = 0; i < BYTES / 3; i++) {
    const four = [0, 1, 2, 3].reduce((bits, k) => (bits << 6) | DIGITS[text[i * 4 + k]], 0);
    bytes.set([four >> 16, (four >> 8) & 255, four & 255], i * 3);
  }
  let at = 0;
  const take = (size) => {
    let value = 0;
    for (let i = 0; i < size; i++) value = value * 256 + bytes[at++];
    return value;
  };
  const state = { time: take(TIME_BYTES) / 1000 };
  for (const [name, size, scale] of CHANNELS) {
    const value = take(size);
    state[name] = (value >= 2 ** (8 * size - 1) ? value - 2 ** (8 * size) : value) / scale;
  }
  state.braking = take(1) === 1;
  const possible = Math.hypot(state.speed, state.sideSpeed) <= FASTEST && Math.abs(state.x) <= FARTHEST && Math.abs(state.z) <= FARTHEST;
  if (!possible) return null;
  state.velocity = velocityOf(state);
  return state;
}
