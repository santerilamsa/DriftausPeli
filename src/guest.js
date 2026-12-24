import { NICKNAME_ERRORS, nicknameProblem, tidyNickname } from './nickname.js';

const NAME = 'driftauspeli.vieras';
const LEFT = 'driftauspeli.vierastunnus'; // kertoo, että Firebasessa on tämän selaimen vierastunnus
const TIMEOUT = 15_000; // ms
const ANIMALS = ['Kettu', 'Susi', 'Ilves', 'Karhu', 'Hirvi', 'Kotka', 'Korppi', 'Saukko'];
const CLOSED = 'Vieraana pelaaminen ei ole vielä käytössä. Kirjaudu, niin pääset moninpeliin.';
const ERRORS = {
  ...NICKNAME_ERRORS,
  // Firebase käyttää näitä kaikkia, kun anonyymiä kirjautumista ei ole otettu käyttöön.
  'auth/operation-not-allowed': CLOSED,
  'auth/admin-restricted-operation': CLOSED,
  'auth/configuration-not-found': CLOSED,
  'auth/network-request-failed': 'Ei verkkoyhteyttä. Yritä hetken päästä uudelleen.',
  'auth/too-many-requests': 'Vieraita on juuri nyt liikaa. Odota hetki tai kirjaudu.',
};

/**
 * Vieras moninpelissä: selaimessa muistettava nimi ja Firebasen anonyymi tunnus. Tunnus haetaan vasta, kun vieras
 * menee moninpeliin, ja poistetaan, kun hän lähtee sieltä tai kirjautuu tilille.
 *
 * load avaa vieraan oman yhteyden (guestCloud.js): signIn() antaa tunnisteen, openStore() huoneiden tietokannan ja
 * remove() poistaa tunnuksen. Tilin kirjautuminen (account.js) ei tiedä vieraasta mitään.
 */
export function createGuest({ load, getStorage = () => localStorage, random = Math.random, timeout = TIMEOUT }) {
  let cloud = null;
  let queue = Promise.resolve(); // haku ja poisto eivät saa mennä päällekkäin
  let suggestion = '';

  function read(key) {
    try {
      return getStorage().getItem(key) ?? '';
    } catch {
      return '';
    }
  }
  function write(key, value) {
    try {
      if (value) getStorage().setItem(key, value);
      else getStorage().removeItem(key);
    } catch {
      // Selain estää tallennuksen: nimi pitää kirjoittaa ensi kerralla uudelleen.
    }
  }
  function inOrder(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }
  const inTime = (promise) => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('Aikakatkaisu'), { code: 'auth/network-request-failed' })), timeout);
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  };
  async function open() {
    cloud ??= await load();
    return cloud;
  }
  function remove() {
    return inOrder(async () => {
      if (!read(LEFT)) return;
      await inTime(open().then((opened) => opened.remove()));
      write(LEFT, '');
    }).catch(() => {}); // merkki jää, joten poistoa yritetään uudelleen seuraavalla kerralla
  }

  return {
    /** Viimeksi käytetty nimi, tai ehdotus, jonka voi hyväksyä pelkällä peliohjaimella. */
    name() {
      const saved = read(NAME);
      if (saved && !nicknameProblem(saved)) return saved;
      suggestion ||= `${ANIMALS[Math.floor(random() * ANIMALS.length)]} ${10 + Math.floor(random() * 90)}`;
      return suggestion;
    },
    /** Tarkistaa nimen, muistaa sen ja palauttaa sen siistittynä. */
    choose(text) {
      const name = tidyNickname(text);
      const code = nicknameProblem(name);
      if (code) throw Object.assign(new Error('Nimi ei kelpaa'), { code });
      write(NAME, name);
      suggestion = name;
      return name;
    },
    /** Hakee tunnuksen. Entinen tunnus kelpaa, jos se on vielä voimassa. */
    signIn: () => inOrder(() => inTime(open().then((opened) => {
      write(LEFT, '1');
      return opened.signIn();
    }))),
    openStore: () => cloud.openStore(),
    /** Poistaa tunnuksen Firebasesta, jos sellainen on. */
    remove,
    /** Virheen selitys pelaajalle, tai undefined. */
    explain: ({ code }) => ERRORS[code],
  };
}
