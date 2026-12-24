import rules from '../database.rules.json';
import { createLocalStore } from './localStore.js';

const GUEST_ID = 'driftauspeli.kehitysvieras';

/**
 * Moninpeli ilman pilveä kehityspalvelimessa: avaa peli kahteen välilehteen osoitteilla ?pelaaja=Kettu ja
 * ?pelaaja=Susi. Osoite ?vieras=1 on kirjautumaton pelaaja ja ?vieras=estetty sama ilman anonyymiä kirjautumista. viive=150 hidastaa viestejä (ms), ja window.verkko.cut() ja restore() katkaisevat yhteyden.
 */
export function openLocalRoom({ name, delay }) {
  return openStore({ uid: `paikallinen-${name}`, delay });
}
function openStore({ uid, provider, delay }) {
  const store = createLocalStore({
    uid, provider, rules, storage: localStorage, channel: new BroadcastChannel('driftauspeli.huoneet'),
    delay: () => delay * (0.7 + 0.6 * Math.random()),
  });
  window.verkko = store;
  window.addEventListener('pagehide', () => store.cut());
  return { uid, store };
}

/** Vieraan yhteys (guest.js) ilman pilveä. window.vierastunnus näyttää voimassa olevan tunnuksen. */
export function openLocalGuest({ guest, delay }) {
  window.vierastunnus = sessionStorage.getItem(GUEST_ID);
  const keep = (uid) => {
    window.vierastunnus = uid;
    if (uid) sessionStorage.setItem(GUEST_ID, uid);
    else sessionStorage.removeItem(GUEST_ID);
  };
  return {
    async signIn() {
      if (guest === 'estetty') throw Object.assign(new Error('Ei käytössä'), { code: 'auth/admin-restricted-operation' });
      if (!window.vierastunnus) keep(`vieras-${Math.random().toString(36).slice(2)}`);
      return window.vierastunnus;
    },
    openStore: () => openStore({ uid: window.vierastunnus, provider: 'anonymous', delay }).store,
    async remove() { keep(null); },
  };
}

export function readLocalPlayer(search) {
  const parameters = new URLSearchParams(search);
  const name = parameters.get('pelaaja');
  const guest = parameters.get('vieras');
  return name || guest ? { name, guest, delay: Number(parameters.get('viive')) || 0 } : null;
}
