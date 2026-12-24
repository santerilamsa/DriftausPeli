import { CARS } from './cars.js';
import { decodeRecording, encodeRecording } from './recording.js';

const NAME = 'driftauspeli';
const STORE = 'haamut';
const MOST = 4; // tallennetta kentässä: samalla koneella voi olla monta pelaajaa

/** Radan tunniste (FNV-1a) näytepisteistä sentin tarkkuudella. Kun rata muuttuu, sen vanha haamu ajaisi seiniin. */
export function trackId({ samples }) {
  let hash = 0x811c9dc5;
  for (const { position } of samples) {
    for (const value of [position.x, position.y, position.z]) hash = Math.imul(hash ^ Math.round(value * 100), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Tallenteet selaimen IndexedDB:ssä. */
export function createGhostBox() {
  let opening = null;
  function open() {
    if (!opening) {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('level', 'level');
      opening = done(request);
    }
    return opening;
  }
  /** Tapahtuma onnistuu kokonaan tai ei lainkaan. */
  async function change(action) {
    const transaction = (await open()).transaction(STORE, 'readwrite');
    action(transaction.objectStore(STORE));
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  }
  return {
    all: async (level) => done((await open()).transaction(STORE).objectStore(STORE).index('level').getAll(level)),
    /** Lisää tallenteen ja poistaa vanhat. */
    replace: (entry, oldKeys) => change((store) => {
      for (const key of oldKeys) store.delete(key);
      store.put(entry);
    }),
  };
}

/**
 * Parhaiden ajojen tallenteet. Tallenne löytyy ennätyksen pisteillä, joten jokainen pelaaja saa oman haamunsa,
 * myös kun tulokset siirtyvät tilille. Jos selain estää tallennuksen, haamuja ei ole, mutta peli toimii.
 */
export function createGhostStore(box = createGhostBox()) {
  return {
    /** Ennätysajon tallenne tai null. track on radan tunniste (trackId). */
    async load(level, track, score) {
      if (!(score > 0)) return null;
      try {
        const entry = (await box.all(level)).find((candidate) => candidate.score === score);
        const recording = entry ? decodeRecording(entry.bytes) : null;
        const fits = recording?.level === level && recording.track === track && recording.finish > 0 && CARS.some(({ id }) => id === recording.car);
        return fits ? recording : null;
      } catch {
        return null;
      }
    },

    /** Säilyttää ajon, jos se voitti vanhan ennätyksen (previous), ja kertoo, säilyikö se. */
    async save(recording, score, previous) {
      if (!recording || !(score > previous)) return false;
      const { level } = recording;
      try {
        const entries = (await box.all(level)).sort((a, b) => b.saved - a.saved);
        const kept = entries.filter((entry) => entry.score !== score && entry.score !== previous).slice(0, MOST - 1);
        const old = entries.filter((entry) => !kept.includes(entry)).map(({ key }) => key);
        await box.replace({ key: `${level}:${score}`, level, score, saved: Date.now(), bytes: encodeRecording(recording) }, old);
        return true;
      } catch {
        return false;
      }
    },
  };
}
