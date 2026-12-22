import { isFaster, readLap, toLap } from './lapTimes.js';
import { cleanProgress, isScore, mergeProgress, totalPoints } from './progressData.js';
import { recordKey, trackKey } from './records.js';

const GUEST = 'driftauspeli.edistyminen';
const ACTIVE = 'driftauspeli.tili';
const OLD_RECORD = 'driftauspeli.ennatys.'; // ennen askelta 41 jokainen ennätys oli omassa avaimessaan
const slot = (uid) => (uid ? `${GUEST}.${uid}` : GUEST);

function newCounter() {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => (byte % 36).toString(36)).join('');
}

/** Selaimen tallennustila. Jos selain estää sen, tiedot säilyvät sivun sulkemiseen asti. */
function createSlots(getStorage) {
  const memory = new Map();
  return {
    read(key) {
      if (memory.has(key)) return memory.get(key);
      try {
        return getStorage().getItem(key);
      } catch {
        return null;
      }
    },
    /** Palauttaa, jäikö tieto selaimeen. null poistaa. */
    write(key, value) {
      try {
        if (value === null) getStorage().removeItem(key);
        else getStorage().setItem(key, value);
        memory.delete(key);
        return true;
      } catch {
        memory.set(key, value);
        return false;
      }
    },
    keys() {
      try {
        const storage = getStorage();
        return Array.from({ length: storage.length }, (_, i) => storage.key(i));
      } catch {
        return [];
      }
    },
  };
}

/**
 * Edistyminen tässä selaimessa. Kirjautumattomalla ja jokaisella tilillä on omansa, joten saman koneen
 * pelaajien pisteet eivät sekoitu. Tiedot luetaan aina tallennustilasta, koska peli voi olla auki monessa välilehdessä.
 */
export function createProgress(getStorage = () => localStorage) {
  const slots = createSlots(getStorage);

  function oldRecords() {
    const records = {};
    for (const key of slots.keys()) {
      if (key?.startsWith(OLD_RECORD)) records[key.slice(OLD_RECORD.length)] = Number(slots.read(key));
    }
    return { records };
  }

  /** counter on laskuri, jota tämä selain kasvattaa; synced kertoo, että tiedot ovat käyneet pilvessä. */
  function read(uid) {
    let saved = null;
    try {
      saved = JSON.parse(slots.read(slot(uid)));
    } catch {
      // Viallinen tallennus luetaan tyhjänä.
    }
    if (!saved && !uid) saved = oldRecords();
    const counter = /^[a-z0-9]{12}$/.test(saved?.counter) ? saved.counter : newCounter();
    return { ...cleanProgress(saved), counter, synced: saved?.synced === true };
  }
  const write = (uid, data) => slots.write(slot(uid), JSON.stringify(data));

  const activeUid = () => slots.read(ACTIVE) || null;

  return {
    /** Kirjautuneen pelaajan tunniste tai null. */
    uid: activeUid,
    data: (uid = activeUid()) => cleanProgress(read(uid)),
    wasSynced: (uid) => read(uid).synced,
    total: () => totalPoints(read(activeUid())),
    readRecord: (level) => read(activeUid()).records[recordKey(level)] ?? 0,
    /** Paras aika kentällä millisekunteina, tai 0. */
    readTime(level) {
      const lap = read(activeUid()).times[trackKey(level)];
      return lap ? readLap(lap).time : 0;
    },
    nickname: () => read(activeUid()).nick.name,

    /** Tyhjä nimi poistaa nimimerkin ja samalla ajat tulostaululta. */
    setNickname(name) {
      const uid = activeUid();
      if (!uid) return;
      const saved = read(uid);
      write(uid, { ...saved, nick: { name, changed: Math.max(Date.now(), saved.nick.changed + 1) } });
    },

    /** Tallentaa maaliin ajetun kierroksen ajan (s) ja kertoo, onko se kentän uusi paras aika. */
    finishTime(level, car, seconds) {
      const lap = toLap(seconds, car);
      const uid = activeUid();
      const saved = read(uid);
      const best = saved.times[trackKey(level)];
      if (!lap || (best && !isFaster(lap, best))) return false;
      saved.times[trackKey(level)] = lap;
      write(uid, saved);
      return !best || readLap(lap).time < readLap(best).time;
    },

    /** Tallentaa maaliin ajetun kierroksen pisteet ja kertoo, onko se uusi ennätys. */
    finishLap(level, score) {
      if (!isScore(score)) return false;
      const uid = activeUid();
      const saved = read(uid);
      const key = recordKey(level);
      const isRecord = score > (saved.records[key] ?? 0);
      if (isRecord) saved.records[key] = score;
      saved.counters[saved.counter] = (saved.counters[saved.counter] ?? 0) + score;
      write(uid, saved);
      return isRecord;
    },

    /** Kirjautumatta ajetut tulokset siirtyvät tilille, ja kirjautumaton aloittaa alusta uudella laskurilla. */
    signIn(uid) {
      const account = read(uid);
      const claimed = write(uid, { ...account, ...mergeProgress(account, read(null)) });
      slots.write(ACTIVE, uid);
      if (claimed) write(null, { ...cleanProgress(null), counter: newCounter() });
    },

    /** Tilin tiedot jäävät odottamaan seuraavaa kirjautumista. */
    signOut: () => slots.write(ACTIVE, null),

    /** Lisää pilvestä tulleet tiedot tilille. Sillä välin ajettu kierros säilyy. */
    receive(uid, cloud) {
      const account = read(uid);
      write(uid, { ...account, ...mergeProgress(account, cloud), synced: true });
    },

    /** Tili on poistettu pilvestä: sen tulokset jäävät tähän selaimeen kirjautumattomalle. */
    keepWithoutAccount(uid, cloud = null) {
      const guest = read(null);
      const kept = write(null, {
        ...guest, ...mergeProgress(guest, mergeProgress(read(uid), cloud)),
        nick: guest.nick, // nimimerkki kuuluu tilille eikä saa siirtyä saman koneen toiselle pelaajalle
      });
      if (activeUid() === uid) slots.write(ACTIVE, null);
      if (kept) slots.write(slot(uid), null);
    },
  };
}
