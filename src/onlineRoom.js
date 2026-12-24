import { createCode } from './roomCode.js';
import { HOST, LIFETIME, SEATS, SERVER_TIME, isGone, readInfo, readPlayers, readRace, trackKey } from './roomData.js';

const START_DELAY = 6000; // ms; lähtölaskenta ja aika, jossa tieto lähdöstä ehtii kaikille
const RENEW = LIFETIME / 2;
const TIMEOUT = 12_000; // ms
const TICK = 250; // ms; ajan kuluminen muuttaa huoneen tilaa, vaikka viestejä ei tulisi
const SWEEP = 10; // vanhentunutta huonetta kerralla

const failure = (code) => Object.assign(new Error(code), { code });

/**
 * Yksi pelaaja yhdessä huoneessa. store on yhteys tietokantaan (onlineStore.js tai kehityksessä localStore.js).
 *
 * Huoneessa on neljä paikkaa. Luoja on paikalla 0, ja vain hän valitsee kentän ja käynnistää ajon. Kun hän poistuu,
 * käynnissä oleva ajo ajetaan loppuun ja huone suljetaan.
 *
 * onChange saa tilan (state) aina, kun se muuttuu. Kun closed ei ole '', huone on tämän pelaajan osalta ohi:
 * 'host' (luoja poistui), 'elsewhere' (sama pelaaja avasi huoneen toisessa ikkunassa) tai 'lost' (paikka meni).
 */
export function createOnlineRoom({ store, uid, levels, onChange = () => {}, timeout = TIMEOUT, every = setInterval, stop = clearInterval }) {
  let code = null;
  let seat = null;
  let me = null; // omat tiedot sellaisina kuin niiden pitäisi tietokannassa olla
  let visit = 0;
  let info = null;
  let rawPlayers = null;
  let players = [];
  let connected = false;
  let armed = false; // onko palvelimella ohje katkon varalta
  let expires = 0;
  let closed = '';
  let roster = new Map(); // ajon lähteneet pelaajat ja heidän tuloksensa
  let rosterRace = 0;
  let finished = 0; // ajo, joka on jo kerran todettu päättyneeksi
  let last = '';
  let unwatch = [];
  let timer = null;

  const at = (path) => `rooms/${code}/${path}`;
  const mine = (path = '') => at(`players/${seat}${path}`);
  const inTime = (promise) => {
    let waiting;
    const late = new Promise((_, reject) => {
      waiting = setTimeout(() => reject(failure('verkko')), timeout);
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(waiting));
  };
  const allowed = (promise) => promise.then(() => true, (error) => {
    if (error.code === 'PERMISSION_DENIED') return false;
    throw error;
  });

  function state() {
    const now = store.now();
    const race = readRace(info, players, roster, now);
    if (race && finished === race.number) race.done = true; // palannut yhteys ei avaa päättynyttä ajoa
    const key = info && trackKey(info.level, info.time);
    const racing = Boolean(race && !race.done);
    const present = players.filter((player) => player.seat === seat || !isGone(player, now)).map((player) => {
      const row = racing ? race.standings.find((candidate) => candidate.seat === player.seat) : null;
      const offline = player.seat === seat ? !connected : player.left > 0;
      return {
        seat: player.seat, name: player.name, guest: player.guest, car: player.car, me: player.seat === seat, host: player.seat === HOST,
        status: offline ? 'lost' : row?.state === 'driving' ? 'driving' : player.loaded === key ? 'ready' : 'loading',
      };
    });
    return {
      code, seat, connected, closed, race,
      host: seat === HOST,
      hostHere: present.some(({ host }) => host),
      level: info?.level ?? null,
      time: info?.time ?? null,
      players: present,
      canStart: seat === HOST && !racing && present.length > 1 && present.every(({ status }) => status === 'ready'),
    };
  }

  function update() {
    if (!code) return;
    const now = store.now();
    if (info?.race && info.race !== rosterRace) {
      rosterRace = info.race;
      roster = new Map();
    }
    for (const racer of info?.start ? info.racers : []) {
      const player = players.find((candidate) => candidate.seat === racer);
      if (player && !roster.has(racer)) roster.set(racer, { name: player.name, guest: player.guest, car: player.car, result: null });
      if (player?.result?.race === info.race) roster.get(racer).result ??= player.result;
    }
    const race = readRace(info, players, roster, now);
    if (race?.done) finished = race.number;
    const own = players.find((player) => player.seat === seat);
    if (own && own.visit !== visit) close(own.name === me.name ? 'elsewhere' : 'lost');
    // Vanhan ikkunan katko ei saa jättää palannutta pelaajaa poissaolevaksi.
    else if (own?.left && connected && armed) write({ [mine('/left')]: 0 });
    if (!closed && info && rawPlayers && seat !== HOST && isGone(players[0]?.seat === HOST ? players[0] : null, now) && (!race || race.done)) close('host');
    if (!closed && seat === HOST && connected && expires && expires - now < RENEW) renew();
    const next = state();
    const text = JSON.stringify(next);
    if (text === last) return;
    last = text;
    onChange(next);
  }

  function close(reason) {
    closed = reason;
  }
  /** Kirjoittaa omat tiedot. Kielto tarkoittaa, että paikka tai koko huone on mennyt. */
  function write(changes) {
    const place = code;
    return allowed(store.write(changes)).then((ok) => {
      if (!ok && place === code && !closed) {
        close('lost');
        update();
      }
      return ok;
    }, () => false);
  }
  function renew() {
    expires = store.now() + LIFETIME;
    write({ [`expiry/${code}`]: Math.floor(expires) });
  }

  /** Yhteyden alussa ja jokaisen katkon jälkeen: palvelin saa uuden ohjeen, ja pelaaja on taas paikalla. */
  async function arrive() {
    const place = code;
    armed = false;
    try {
      await store.atDisconnect(mine('/left'), SERVER_TIME);
    } catch {
      // Ohje annetaan uudelleen seuraavan katkon jälkeen, ja huone vanhenee joka tapauksessa.
    }
    if (place !== code || !connected || closed) return;
    armed = true;
    write({ [mine('/left')]: 0 });
  }

  function attach(nextCode, nextSeat) {
    code = nextCode;
    seat = nextSeat;
    closed = last = '';
    info = rawPlayers = null;
    players = [];
    roster = new Map();
    rosterRace = finished = 0;
    const gone = () => {
      if (closed) return;
      close('lost');
      update();
    };
    unwatch = [
      store.watch(at('info'), (raw) => {
        const next = readInfo(raw, levels);
        if (!raw && info) return gone();
        info = next;
        update();
      }, gone),
      store.watch(at('players'), (raw) => {
        if (!raw && rawPlayers) return gone();
        rawPlayers = raw;
        players = readPlayers(raw);
        update();
      }, gone),
      store.onConnection((on) => {
        connected = on;
        if (on) arrive();
        update();
      }),
    ];
    timer = every(update, TICK);
  }

  function detach() {
    for (const end of unwatch) end();
    unwatch = [];
    stop(timer);
    code = seat = me = null;
  }

  const entry = ({ name, car, guest }) => {
    [visit] = crypto.getRandomValues(new Uint32Array(1));
    me = { name, car, loaded: '', left: 0, visit, out: 0, ...(guest && { guest: true }) };
    return me;
  };

  /** Poistaa vanhentuneet huoneet, joiden pelaajat eivät ehtineet tehdä sitä itse. */
  async function sweep() {
    try {
      for (const old of await store.expired(SWEEP)) {
        await allowed(store.write({ [`rooms/${old}`]: null, [`seats/${old}`]: null, [`expiry/${old}`]: null }));
      }
    } catch {
      // Seuraava pelaaja siivoaa.
    }
  }

  return {
    state,
    sweep,

    /** Luo huoneen ja palauttaa sen koodin. guest: pelaaja on vieras, ja säännöt vaativat siitä merkin. */
    async create({ name, car, guest, level, time }) {
      const next = createCode();
      expires = store.now() + LIFETIME;
      const ok = await inTime(allowed(store.write({
        [`expiry/${next}`]: Math.floor(expires),
        [`seats/${next}/${HOST}`]: uid,
        [`rooms/${next}/info`]: { level, time, race: 0, start: 0, racers: '' },
        [`rooms/${next}/players/${HOST}`]: entry({ name, car, guest }),
      })));
      if (!ok) throw failure('huone/estetty');
      attach(next, HOST);
      return next;
    },

    /** Liittyy huoneeseen. Virheen code on 'huone/puuttuu', 'huone/vanha', 'huone/taynna' tai 'verkko'. */
    async join(next, { name, car, guest }) {
      const until = await inTime(store.read(`expiry/${next}`));
      if (!until) throw failure('huone/puuttuu');
      if (until < store.now()) throw failure('huone/vanha');
      // Varattua paikkaa ei saa lukea, vapaa on tyhjä ja oma löytyy tunnisteella.
      const owners = await inTime(Promise.all(SEATS.map((place) => store.read(`seats/${next}/${place}`).catch((error) => {
        if (error.code === 'PERMISSION_DENIED') return 'varattu';
        throw error;
      }))));
      const own = owners.indexOf(uid);
      if (own < 0 && owners[HOST] === null) throw failure('huone/puuttuu');
      const player = entry({ name, car, guest });
      const places = own >= 0 ? [own] : SEATS.slice(1).sort((a, b) => Number(owners[a] !== null) - Number(owners[b] !== null));
      for (const place of places) {
        const claim = own >= 0 ? {} : { [`seats/${next}/${place}`]: uid };
        if (!await inTime(allowed(store.write({ ...claim, [`rooms/${next}/players/${place}`]: player })))) continue;
        expires = until;
        // Kesken jäänyttä tai toisten ajamaa ajoa ei voi jatkaa, joten muut eivät jää odottamaan.
        const race = await inTime(store.read(`rooms/${next}/info/race`)).catch(() => 0);
        attach(next, place);
        if (race) {
          me.out = race;
          write({ [mine('/out')]: race });
        }
        return next;
      }
      throw failure('huone/taynna');
    },

    /** Kertoo, mikä kenttä on ladattu. */
    setLoaded(key) {
      if (!me || me.loaded === key || closed) return;
      me.loaded = key;
      write({ [mine('/loaded')]: key });
    },
    setCar(car) {
      if (!me || me.car === car || closed) return;
      me.car = car;
      write({ [mine('/car')]: car });
    },

    /** Luojan valinta. Ajon aikana kenttä ei vaihdu. */
    choose(level, time) {
      const race = state().race;
      if (seat !== HOST || !info || (race && !race.done) || (info.level === level && info.time === time)) return;
      write({ [at('info/level')]: level, [at('info/time')]: time });
    },
    /** Luoja käynnistää ajon. Kertoo, käynnistyikö se. */
    async start() {
      const { canStart, players: present } = state();
      if (!canStart || closed) return false;
      const start = Math.floor(store.now() + START_DELAY);
      expires = store.now() + LIFETIME;
      return write({
        [at('info/race')]: info.race + 1,
        [at('info/start')]: start,
        [at('info/racers')]: present.map((player) => player.seat).join(''),
        [`expiry/${code}`]: Math.floor(expires),
      });
    },

    /** Oma tulos. Kirjoitus odottaa yhteyttä, jos se on poikki. */
    finish(race, score) {
      if (closed) return;
      allowed(store.write({ [mine('/result')]: { race, score, at: SERVER_TIME } })).catch(() => {});
    },
    /** Pelaaja keskeytti ajon mutta jäi huoneeseen. */
    giveUp(race) {
      if (closed || !race) return;
      me.out = race;
      write({ [mine('/out')]: race });
    },

    sendCar: (text) => (closed || !connected ? false : store.send(at(`cars/${seat}`), text)),
    /** Toisen pelaajan auton tilat (carState.js). Paluuarvo lopettaa seuraamisen. */
    watchCar: (place, callback) => store.watch(at(`cars/${place}`), callback),

    /** Poistuu huoneesta. Viimeinen pelaaja poistaa sen kokonaan. */
    async leave() {
      if (!code) return;
      const [room, place, reason] = [code, seat, closed];
      detach();
      if (reason === 'elsewhere' || reason === 'lost') return;
      const own = {
        [`rooms/${room}/players/${place}`]: null, [`rooms/${room}/cars/${place}`]: null, [`seats/${room}/${place}`]: null,
      };
      const all = { [`rooms/${room}`]: null, [`seats/${room}`]: null, [`expiry/${room}`]: null };
      try {
        await inTime((async () => {
          await store.cancelDisconnect(`rooms/${room}/players/${place}/left`);
          // Säännöt sallivat koko huoneen poiston vain viimeiselle. Oma tieto muista voi olla jo vanha.
          if (!await allowed(store.write(all))) await allowed(store.write(own));
        })());
      } catch {
        // Ilman yhteyttä palvelin merkitsee pelaajan poissaolevaksi, ja huone vanhenee.
      }
    },
  };
}
