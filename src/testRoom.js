import { readFileSync } from 'node:fs';
import { LEVELS } from './levels.js';
import { createLocalStore } from './localStore.js';
import { createOnlineRoom } from './onlineRoom.js';
import { fakeStorage } from './testStorage.js';

export const roomRules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));

/** Yhteinen tietokanta ja kello monelle pelaajalle samassa testissä. */
export function createTestServer() {
  const storage = fakeStorage();
  const listeners = new Set();
  const server = {
    clock: 1_800_000_000_000,
    /** Tietokannan sisältö ilman sääntöjä. */
    tree: () => JSON.parse(storage.getItem('driftauspeli.kehityshuoneet') ?? 'null'),
    connect(uid, options) {
      const channel = {
        addEventListener: (type, listener) => listeners.add((channel.listener = listener)),
        removeEventListener: (type, listener) => listeners.delete(listener),
        postMessage: (data) => [...listeners].forEach((listener) => listener !== channel.listener && listener({ data: structuredClone(data) })),
      };
      return createLocalStore({ uid, rules: roomRules, storage, channel, now: () => server.clock, ...options });
    },
    players: [],
    /** Pelaaja, jolla on oma yhteys ja huone. tick on huoneen ajastin. */
    player(uid, name = `Kuski ${uid}`, car = 'viima', options) {
      const store = server.connect(uid, options);
      const ticks = new Set();
      const room = createOnlineRoom({
        store, uid, levels: LEVELS, onChange: (state) => player.states.push(state),
        every: (tick) => { ticks.add(tick); return tick; }, stop: (tick) => ticks.delete(tick),
      });
      const player = { uid, name, car, store, room, states: [], tick: () => ticks.forEach((tick) => tick()), state: () => room.state() };
      server.players.push(player);
      return player;
    },
    /** Aikaa kuluu ja jokainen huone huomaa sen. */
    async pass(ms = 0) {
      server.clock += ms;
      for (let i = 0; i < 4; i++) {
        for (const player of server.players) player.tick();
        await new Promise((resolve) => { setImmediate(resolve); });
      }
    },
  };
  return server;
}
