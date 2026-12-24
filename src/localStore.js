import { createRules, valueAt } from './databaseRules.js';

/**
 * Huoneiden tietokanta ilman pilveä: saman selaimen välilehdet pelaavat keskenään. Vain kehitykseen ja testeihin,
 * tämä ei kuulu julkaistuun peliin. Samat säännöt ovat voimassa kuin pilvessä. Toiminnot ovat samat kuin
 * tiedostossa onlineStore.js.
 */
const KEY = 'driftauspeli.kehityshuoneet';

/**
 * storage säilyttää tiedot ja channel (BroadcastChannel) kertoo muutoksista muille välilehdille.
 * provider on kirjautumistapa ja delay yhden viestin kesto (ms). wholePath: databaseRules.js.
 */
export function createLocalStore({ uid: id, provider = 'google.com', rules, storage, channel, delay = () => 0, now = () => Date.now(), wholePath = true }) {
  const engine = createRules(rules, { wholePath });
  const uid = { uid: id, provider };
  const watchers = new Set();
  const connections = new Set();
  const farewells = new Map(); // mitä palvelin kirjoittaa, kun yhteys katkeaa
  let online = true;
  let waiting = []; // katkon aikana tehdyt muutokset
  const lanes = { up: { queue: [], at: 0 }, down: { queue: [], at: 0 } };
  const sent = { messages: 0, characters: 0 };

  const load = () => JSON.parse(storage.getItem(KEY) ?? 'null');
  /** Viestit kulkevat perille viiveellä mutta järjestyksessä. */
  function travel(name, action) {
    const lane = lanes[name];
    const wait = delay();
    if (!(wait > 0) && !lane.queue.length) return action();
    lane.at = Math.max(lane.at, Date.now() + wait);
    lane.queue.push(action);
    setTimeout(() => lane.queue.shift()(), lane.at - Date.now());
  }

  const touches = (watched, changed) => `${watched}/`.startsWith(`${changed}/`) || `${changed}/`.startsWith(`${watched}/`);
  function announce(paths, live = null) {
    const message = { paths, live };
    channel.postMessage(message);
    receive(message);
  }
  function receive({ paths, live }) {
    const tree = live ? null : load();
    for (const watcher of watchers) {
      if (!online || !paths.some((path) => touches(watcher.path, path))) continue;
      const value = live ? live[watcher.path] : valueAt(tree, watcher.path);
      travel('down', () => online && deliver(watcher, value));
    }
  }
  function deliver(watcher, value) {
    const text = JSON.stringify(value ?? null);
    if (!watchers.has(watcher) || text === watcher.last) return;
    watcher.last = text;
    watcher.callback(value ?? null);
  }
  const onMessage = ({ data }) => receive(data);
  channel.addEventListener('message', onMessage);

  function commit(changes) {
    storage.setItem(KEY, JSON.stringify(engine.write(load(), changes, uid, now())));
    announce(Object.keys(changes));
  }
  /** Muutos perille ja vastaus takaisin. Katkon aikana muutos jää odottamaan yhteyttä. */
  const request = (action) => new Promise((resolve, reject) => {
    const attempt = () => travel('up', () => {
      if (!online) return waiting.push(attempt);
      let answer;
      try {
        const value = action();
        answer = () => resolve(value);
      } catch (error) {
        answer = () => reject(error);
      }
      travel('down', answer);
    });
    if (online) attempt();
    else waiting.push(attempt);
  });

  function sayFarewell() {
    for (const [path, value] of farewells) {
      try {
        commit({ [path]: value });
      } catch {
        // Säännöt estivät: pelaaja oli jo poistunut huoneesta.
      }
    }
    farewells.clear();
  }

  return {
    now,
    sent,
    read: (path) => request(() => engine.read(load(), path, uid, now())),
    write: (changes) => request(() => commit(changes)),
    /** Auton tila: matkalla kadonnutta ei lähetetä uudelleen. */
    send(path, value) {
      if (!online) return false;
      travel('up', () => {
        engine.write(load(), { [path]: value }, uid, now());
        sent.messages += 1;
        sent.characters += value.length;
        announce([path], { [path]: value });
      });
      return true;
    },
    watch(path, callback, onDenied = () => {}) {
      const watcher = { path, callback, last: undefined };
      watchers.add(watcher);
      request(() => engine.read(load(), path, uid, now())).then((value) => deliver(watcher, value), onDenied);
      return () => watchers.delete(watcher);
    },
    expired: (most) => request(() => {
      const before = now() - 60_000;
      const list = engine.read(load(), 'expiry', uid, now(), { orderByValue: true, endAt: before, limitToFirst: most }) ?? {};
      return Object.entries(list).filter(([, at]) => at <= before).slice(0, most).map(([code]) => code);
    }),
    atDisconnect: (path, value) => request(() => {
      farewells.set(path, value);
    }),
    cancelDisconnect: (path) => request(() => {
      farewells.delete(path);
    }),
    onConnection(callback) {
      connections.add(callback);
      callback(online);
      return () => connections.delete(callback);
    },
    close() {
      online = false;
      sayFarewell();
      watchers.clear();
      connections.clear();
      channel.removeEventListener('message', onMessage);
      channel.close?.();
    },

    /** Kokeita varten: yhteys katkeaa ja palaa. Selaimen sulkeminen on sama kuin cut ilman paluuta. */
    cut() {
      if (!online) return;
      online = false;
      sayFarewell();
      for (const callback of connections) callback(false);
    },
    restore() {
      if (online) return;
      online = true;
      for (const attempt of waiting.splice(0)) attempt();
      for (const watcher of watchers) {
        request(() => engine.read(load(), watcher.path, uid, now())).then((value) => deliver(watcher, value), () => deliver(watcher, null));
      }
      for (const callback of connections) callback(true);
    },
  };
}
