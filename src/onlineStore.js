import { getApp } from 'firebase/app';
import {
  endAt, get, getDatabase, goOffline, goOnline, limitToFirst, onDisconnect, onValue, orderByValue, query, ref, set, update,
} from 'firebase/database';

const UNCONFIRMED = 8; // auton tilaa matkalla: tukkoiselle yhteydelle ei lähetetä lisää
const MARGIN = 60_000; // ms; huone siivotaan vasta selvästi vanhentuneena

const known = (error) => (/permission.?denied/i.test(`${error?.code} ${error?.message}`)
  ? Object.assign(new Error('Säännöt estivät'), { code: 'PERMISSION_DENIED' }) : error);
const explained = (promise) => promise.catch((error) => {
  throw known(error);
});

/**
 * Huoneiden tietokanta Firebasen Realtime Databasessa. Tämä tiedosto ladataan vasta, kun moninpeli avataan.
 * Pelaajat ovat yhteydessä vain palvelimeen, joten IP-osoitteet eivät näy toisille.
 * Samat toiminnot ovat kehityspalvelimessa ilman pilveä (localStore.js).
 */
export function openOnlineStore(database = getDatabase(getApp())) {
  goOnline(database);
  const at = (path) => ref(database, path);
  const ends = new Set();
  let offset = 0;
  let unconfirmed = 0;

  function follow(place, callback, onDenied) {
    const end = onValue(place, (snapshot) => callback(snapshot.val()), onDenied);
    ends.add(end);
    return () => {
      ends.delete(end);
      end();
    };
  }
  follow(at('.info/serverTimeOffset'), (value) => {
    offset = value ?? 0;
  });
  const now = () => Date.now() + offset;

  return {
    /** Palvelimen kello (ms). */
    now,
    read: async (path) => (await explained(get(at(path)))).val(),
    /** Kaikki muutokset (polku → arvo) kerralla. null poistaa. Katkon aikana kirjoitus odottaa yhteyttä. */
    write: (changes) => explained(update(at('/'), changes)),
    /** Auton tila: ei odoteta vastausta. Kertoo, lähtikö se. */
    send(path, value) {
      if (unconfirmed >= UNCONFIRMED) return false;
      unconfirmed += 1;
      const answered = () => {
        unconfirmed -= 1;
      };
      set(at(path), value).then(answered, answered);
      return true;
    },
    watch: (path, callback, onDenied = () => {}) => follow(at(path), callback, (error) => onDenied(known(error))),
    /** Vanhentuneiden huoneiden koodit, enintään most. */
    expired: async (most) => Object.keys((await explained(get(query(at('expiry'), orderByValue(), endAt(now() - MARGIN), limitToFirst(most))))).val() ?? {}),
    /** Palvelin kirjoittaa arvon, kun yhteys katkeaa. */
    atDisconnect: (path, value) => explained(onDisconnect(at(path)).set(value)),
    cancelDisconnect: (path) => explained(onDisconnect(at(path)).cancel()),
    onConnection: (callback) => follow(at('.info/connected'), (on) => callback(on === true)),
    /** Vapauttaa yhteyden: niitä on ilmaisessa paketissa sata yhtä aikaa. */
    close() {
      for (const end of ends) end();
      ends.clear();
      goOffline(database);
    },
  };
}
