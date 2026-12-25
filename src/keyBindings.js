/** Näppäimet, jotka pelaaja voi vaihtaa. Tauko on aina Esc. */
export const KEY_ACTIONS = [
  ['throttle', 'Kaasu'], ['brake', 'Jarru'], ['left', 'Vasemmalle'], ['right', 'Oikealle'],
  ['handbrake', 'Käsijarru'], ['flip', 'Voltti (surffi)'], ['reset', 'Alkuun'], ['mute', 'Äänet pois'],
];
export const SLOTS = 2; // näppäimiä toimintoa kohti
const ADDED = ['flip']; // tallennuksissa, jotka on tehty ennen näitä toimintoja, ei ole niille näppäintä
const SPARE = ['KeyQ', 'KeyF', 'KeyX', 'KeyC', 'KeyV', 'KeyT', 'KeyG', 'KeyB', 'KeyZ', 'KeyN', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'KeyU']; // enemmän kuin muilla toiminnoilla on näppäimiä
export const DEFAULT_KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space', null],
  flip: ['KeyE', null],
  reset: ['KeyR', null],
  mute: ['KeyM', null],
};

// Nimet suomalaisen näppäimistön mukaan
const NAMES = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Väli', Enter: 'Enter', Backspace: 'Askelpalautin',
  ShiftLeft: 'Vasen vaihto', ShiftRight: 'Oikea vaihto', Semicolon: 'Ö', Quote: 'Ä', BracketLeft: 'Å', BracketRight: '¨', Backslash: "'",
  IntlBackslash: '<', Comma: ',', Period: '.', Slash: '-', Minus: '+', Equal: '´', Backquote: '§',
  Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num ,', NumpadEnter: 'Num Enter',
};
const PLAIN = /^(?:Key([A-Z])|Digit(\d)|Numpad(\d))$/;

/** Näppäimen nimi, tai '' kun selain tarvitsee näppäintä itse (esim. Tab ja F5). */
export function keyName(code) {
  if (typeof code !== 'string') return '';
  const [, letter, digit, pad] = PLAIN.exec(code) ?? [];
  return letter ?? digit ?? (pad ? `Num ${pad}` : Object.hasOwn(NAMES, code) ? NAMES[code] : '');
}

const copy = (keys) => Object.fromEntries(KEY_ACTIONS.map(([action]) => [action, [...keys[action]]]));

/** Tallennetut näppäimet, tai oletukset, jos jokin toiminto jäisi ilman näppäintä tai sama näppäin tekisi kahta asiaa. */
export function cleanKeys(saved) {
  const keys = {};
  const used = new Set();
  const taken = new Set(Object.values(saved ?? {}).flat());
  for (const [action] of KEY_ACTIONS) {
    // Tallennuksen jälkeen peliin lisätty toiminto saa vapaan näppäimen, eivätkä pelaajan omat valinnat katoa.
    const fresh = () => [[...DEFAULT_KEYS[action], ...SPARE].find((code) => code && !taken.has(code))];
    const codes = Array.isArray(saved?.[action]) ? saved[action] : ADDED.includes(action) && saved && saved[action] === undefined ? fresh() : [];
    keys[action] = Array.from({ length: SLOTS }, (_, i) => (keyName(codes[i]) ? codes[i] : null));
    const chosen = keys[action].filter(Boolean);
    if (!chosen.length || chosen.some((code, i) => used.has(code) || chosen.indexOf(code) !== i)) return copy(DEFAULT_KEYS);
    chosen.forEach((code) => used.add(code));
  }
  return keys;
}

/**
 * Vaihtaa toiminnon näppäimen. Jos näppäin on jo toisella toiminnolla, näppäimet vaihtavat paikkaa, joten mikään toiminto
 * ei jää ilman näppäintä. Palauttaa näppäimet, tiedon onnistumisesta ja viestin pelaajalle.
 */
export function assignKey(keys, action, slot, code) {
  const name = keyName(code);
  if (!name) return { keys, done: false, message: 'Tätä näppäintä ei voi käyttää. Valitse toinen.' };
  const next = copy(keys);
  const old = next[action][slot];
  const [other, title] = KEY_ACTIONS.find(([candidate]) => next[candidate].includes(code)) ?? [];
  next[action][slot] = code;
  if (!other || old === code) return { keys: next, done: true, message: '' };
  const taken = keys[other].indexOf(code);
  if (!old && other !== action && next[other].filter(Boolean).length < 2) {
    return { keys, done: false, message: `${name} on toiminnon ${title} ainoa näppäin. Valitse toinen.` };
  }
  next[other][taken] = old;
  if (other === action) return { keys: next, done: true, message: '' };
  return { keys: next, done: true, message: old ? `${title} sai näppäimen ${keyName(old)}.` : `${name} poistui toiminnolta ${title}.` };
}
