import rules from '../database.rules.json';
import { createLocalStore } from './localStore.js';

/**
 * Moninpeli ilman pilveä kehityspalvelimessa: avaa peli kahteen välilehteen osoitteilla ?pelaaja=Kettu ja
 * ?pelaaja=Susi. viive=150 hidastaa viestejä (ms), ja window.verkko.cut() ja restore() katkaisevat yhteyden.
 */
export function openLocalRoom({ name, delay }) {
  const store = createLocalStore({
    uid: `paikallinen-${name}`, rules, storage: localStorage, channel: new BroadcastChannel('driftauspeli.huoneet'),
    delay: () => delay * (0.7 + 0.6 * Math.random()),
  });
  window.verkko = store;
  window.addEventListener('pagehide', () => store.cut());
  return { uid: `paikallinen-${name}`, store };
}

export function readLocalPlayer(search) {
  const parameters = new URLSearchParams(search);
  const name = parameters.get('pelaaja');
  return name ? { name, delay: Number(parameters.get('viive')) || 0 } : null;
}
