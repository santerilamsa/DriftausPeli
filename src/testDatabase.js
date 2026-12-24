import { createServer } from 'node:http';
import WebSocket from 'faye-websocket';
import { createRules, valueAt } from './databaseRules.js';

/**
 * Pieni Realtime Database -palvelin testeihin: Firebasen oikea kirjasto keskustelee tämän kanssa samoilla viesteillä
 * kuin pilven kanssa, ja säännöt ovat voimassa. Pelaajan tunniste on osoitteen ns-kohdassa.
 */
export async function createTestDatabase(rules) {
  const engine = createRules(rules);
  const clients = new Set();
  const down = []; // lähetettyjen viestien pituudet
  let tree = null;

  const touches = (a, b) => `${a}/`.startsWith(`${b}/`) || `${b}/`.startsWith(`${a}/`);
  const clean = (path) => path.split('/').filter(Boolean).join('/');

  function commit(uid, changes) {
    tree = engine.write(tree, changes, uid, Date.now());
    for (const client of clients) {
      for (const [key, { path, tag }] of client.listens) {
        if (!Object.keys(changes).some((changed) => touches(path, changed))) continue;
        const value = valueAt(tree, path);
        const text = JSON.stringify(value);
        if (text === client.known.get(key)) continue;
        client.known.set(key, text);
        client.push('d', { p: path, d: value, ...(tag ? { t: tag } : {}) });
      }
    }
  }

  function serve(socket, uid, host) {
    const send = (message) => {
      const text = JSON.stringify(message);
      down.push(text.length);
      socket.send(text);
    };
    const client = {
      listens: new Map(),
      known: new Map(),
      farewells: new Map(),
      push: (a, b) => send({ t: 'd', d: { a, b } }),
      drop: () => socket.close(),
    };
    clients.add(client);
    send({ t: 'c', d: { t: 'h', d: { ts: Date.now(), v: '5', h: host, s: 'testi' } } });

    const read = ({ p, q }) => engine.read(tree, clean(p), uid, Date.now(), q && {
      orderByValue: q.i === '.value', endAt: q.ep ?? null, limitToFirst: q.vf === 'l' ? q.l : null,
    });
    const actions = {
      q(body) {
        const value = read(body);
        const [path, key] = [clean(body.p), `${clean(body.p)}|${body.t ?? ''}`];
        client.listens.set(key, { path, tag: body.t });
        client.known.set(key, JSON.stringify(value));
        client.push('d', { p: path, d: value, ...(body.t ? { t: body.t } : {}) });
      },
      n: (body) => { client.listens.delete(`${clean(body.p)}|${body.t ?? ''}`); },
      g: read,
      p: ({ p, d }) => commit(uid, { [clean(p)]: d }),
      m: ({ p, d }) => commit(uid, Object.fromEntries(Object.entries(d).map(([key, value]) => [clean(`${p}/${key}`), value]))),
      o: ({ p, d }) => { client.farewells.set(clean(p), d); },
      oc: ({ p }) => { client.farewells.delete(clean(p)); },
      s: () => {},
    };
    let parts = null; // pitkä viesti tulee osina
    socket.on('message', ({ data }) => {
      if (/^\d+$/.test(data)) {
        if (Number(data)) parts = { left: Number(data), text: '' };
        return;
      }
      if (parts) {
        parts.text += data;
        if (--parts.left) return;
        [data, parts] = [parts.text, null];
      }
      const { t, d } = JSON.parse(data);
      if (t !== 'd') return;
      let answer;
      try {
        if (!actions[d.a]) throw new Error(`Tuntematon toiminto ${d.a}`);
        answer = { s: 'ok', d: actions[d.a](d.b) ?? '' };
      } catch (error) {
        answer = error.code === 'PERMISSION_DENIED' ? { s: 'permission_denied', d: 'Permission denied' } : { s: 'error', d: error.message };
      }
      send({ t: 'd', d: { r: d.r, b: answer } });
    });
    socket.on('close', () => {
      clients.delete(client);
      for (const [path, value] of client.farewells) {
        try {
          commit(uid, { [path]: value });
        } catch {
          // Säännöt estivät.
        }
      }
    });
    return client;
  }

  const server = createServer();
  const byPlayer = new Map();
  server.on('upgrade', (request, socket, body) => {
    const uid = new URL(request.url, 'http://x').searchParams.get('ns');
    byPlayer.set(uid, serve(new WebSocket(request, socket, body), uid, request.headers.host));
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    down,
    tree: () => tree,
    urlOf: (uid) => `http://127.0.0.1:${server.address().port}?ns=${uid}`,
    /** Katkaisee pelaajan yhteyden. Kirjasto yhdistää itse uudelleen. */
    drop: (uid) => byPlayer.get(uid).drop(),
    close() {
      for (const client of clients) client.drop();
      server.close();
      server.closeAllConnections();
    },
  };
}
