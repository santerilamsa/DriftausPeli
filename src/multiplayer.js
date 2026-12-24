import { packCar } from './carState.js';
import { createOnlineRoom } from './onlineRoom.js';
import { linkTo, readCode } from './roomCode.js';
import { trackKey } from './roomData.js';

const SEND_EVERY = 0.1; // s
const IDLE_EVERY = 1; // s; paikallaan olevasta autosta riittää harva tieto
const TROUBLES = {
  'huone/puuttuu': 'Huonetta ei löytynyt. Tarkista koodi tai pyydä uusi linkki.',
  'huone/vanha': 'Huone on vanhentunut. Pyydä uusi linkki tai luo oma huone.',
  'huone/taynna': 'Huone on täynnä. Siinä on jo neljä pelaajaa.',
  'huone/koodi': 'Koodissa on 12 merkkiä. Tarkista koodi tai liitä koko linkki.',
  'tili/puuttuu': 'Kirjautuminen on vanhentunut. Kirjaudu uudelleen.',
};
const NO_CONNECTION = 'Moninpeliin ei saada yhteyttä. Yritä hetken päästä uudelleen.';
const CLOSED = {
  host: 'Huoneen luoja poistui, joten huone suljettiin.',
  elsewhere: 'Avasit huoneen toisessa ikkunassa.',
  lost: 'Et ole enää huoneessa: yhteys oli poikki liian kauan tai huone poistettiin.',
};

/**
 * Moninpelin kulku: kirjautuminen, huone, lähtö, ajo ja tulokset. Tämä ei piirrä mitään.
 *
 * identity() antaa tilin tilan: { signedIn, nickname }. connect() avaa tilin yhteyden: { uid, store }.
 * guest on kirjautumaton pelaaja (guest.js): nimi ja anonyymi tunnus.
 * game on peli: track() kertoo valitun kentän, showTrack(level, time) vaihtaa kentän, begin(race) aloittaa ajon, stop() vie takaisin huoneeseen,
 * timeUp() päättää kesken jääneen ajon, prepare(players) lataa muiden autot ja receive(seat, text, time) saa niiden tilat.
 * onChange saa valikon tilan (state).
 */
export function createMultiplayer({ available, levels, identity, connect, guest, game, onChange, createRoom = createOnlineRoom, address = browserAddress }) {
  let isOpen = false;
  let link = null; // yhteys: { uid, store }
  let guestName = ''; // vieraana pelaavan nimi
  let way = ''; // kirjautumistapa, jolla yhteys on avattu: 'account', 'guest' tai ''
  let room = null; // huone, jossa pelaaja on
  let snapshot = null;
  let busy = '';
  let message = '';
  let invited = available ? readCode(address.get()) : null; // linkin huone odottaa kirjautumista
  let attempt = 0;
  let race = null; // käynnissä oleva oma ajo: { number, start, over }
  let launched = 0; // viimeisin ajo, johon tämä pelaaja on lähtenyt
  let results = false; // näytetäänkö ajon tulokset
  let record = false;
  let sinceSent = 0;
  let unwatch = [];

  const now = () => link.store.now();
  const currentWay = () => (identity().signedIn ? 'account' : guestName ? 'guest' : '');
  function disconnect() {
    link?.store.close();
    link = null;
    guest.remove();
  }
  function state() {
    const { signedIn, nickname } = identity();
    const isGuest = !signedIn && Boolean(guestName);
    const step = room ? (results ? 'results' : 'room') : isGuest ? 'entry' : !signedIn ? 'signin' : !nickname ? 'nickname' : 'entry';
    return { step, busy, message, invited: Boolean(invited), guest: isGuest ? guestName : '', record, room: snapshot };
  }
  const changed = () => onChange(state());

  function endRace() {
    for (const end of unwatch) end();
    unwatch = [];
    race = null;
  }
  function forget() {
    endRace();
    room = snapshot = null;
    results = record = false;
    launched = 0;
    address.set(linkTo(null, address.get()));
  }

  function follow(next) {
    snapshot = next;
    const { closed, race: current } = next;
    // Luojan lähdettyä tulokset saa vielä katsoa rauhassa.
    if (closed && !(closed === 'host' && results)) {
      const driving = Boolean(race);
      const old = room;
      message = CLOSED[closed];
      forget();
      old.leave();
      if (driving) game.stop();
      return changed();
    }
    const here = next.players.filter(({ me }) => !me);
    game.prepare(here);
    if (race && current?.number === race.number && current.done && !race.over) {
      race.over = true;
      results = true;
      game.timeUp();
    }
    const own = current?.standings.find(({ seat }) => seat === next.seat);
    if (current && !current.done && own?.state === 'driving' && launched !== current.number) launch(next);
    else if ((!race || (race.over && current?.done)) && next.level && !closed) game.showTrack(next.level, next.time);
    changed();
  }

  function launch({ race: { number, start, standings }, seat }) {
    endRace();
    launched = number;
    results = record = false;
    message = '';
    sinceSent = Infinity;
    race = { number, start, over: false };
    const grid = standings.map((row) => ({ seat: row.seat, car: row.car })).sort((a, b) => a.seat - b.seat);
    game.begin({ seat, grid });
    unwatch = grid.filter((driver) => driver.seat !== seat).map((driver) =>
      room.watchCar(driver.seat, (text) => race?.number === number && game.receive(driver.seat, text, (now() - start) / 1000)));
  }

  /** Yhteys ja huone. Peruttu tai uudempi yritys ei saa enää vaikuttaa. */
  async function enter(text, action) {
    if (busy || room) return;
    const turn = ++attempt;
    busy = text;
    message = '';
    changed();
    let next = null;
    try {
      const from = way;
      const opened = link ?? await (from === 'guest' ? connectGuest() : connect());
      if (from !== way) return opened.store.close();
      link = opened;
      if (turn !== attempt) return isOpen ? undefined : disconnect();
      const { uid, store } = link;
      next = createRoom({ store, uid, levels, onChange: (state_) => room === next && follow(state_) });
      const code = await action(next);
      if (turn !== attempt) {
        next.leave();
        return;
      }
      room = next;
      busy = '';
      invited = null;
      address.set(linkTo(code, address.get()));
      follow(room.state());
    } catch (error) {
      if (turn !== attempt) return;
      if (way === 'guest' && !link) return refuseGuest(error);
      busy = '';
      invited = null;
      message = TROUBLES[error.code] ?? NO_CONNECTION;
      address.set(linkTo(null, address.get()));
      changed();
    }
  }
  const connectGuest = async () => ({ uid: await guest.signIn(), store: guest.openStore() });
  /** Vieraana ei päästy sisään: pelaaja voi kirjautua, ja kutsu odottaa yhä. */
  function refuseGuest(error) {
    busy = guestName = way = '';
    message = guest.explain(error) ?? NO_CONNECTION;
    changed();
  }
  /** Kirjautumistapa vaihtui: vanhalla tunnuksella avattu huone ja yhteys suljetaan. */
  async function switchWay() {
    way = currentWay();
    const old = link;
    link = null;
    message = '';
    if (old || busy) await online.leave();
    old?.store.close();
    if (way !== 'guest') guest.remove();
  }
  function join(code) {
    return enter('Liitytään huoneeseen…', (next) => next.join(code, me()));
  }
  let car = null;
  const me = () => (way === 'guest' ? { name: guestName, car, guest: true } : { name: identity().nickname, car });

  const online = {
    available,
    /** Avattiinko sivu kutsulinkistä. */
    invited: () => Boolean(invited),
    state,
    /** Onko moninpelin näkymä käytössä: silloin valikko palaa siihen. */
    isOpen: () => isOpen,
    /** Onko pelaaja huoneessa. */
    inRoom: () => Boolean(room),
    /** Onko oma ajo käynnissä, myös lähtölaskennan ja tauon aikana. */
    racing: () => Boolean(race),
    /** Aika lähdöstä (s), ennen lähtöä negatiivinen. */
    time: () => (race ? (now() - race.start) / 1000 : 0),
    isHere: (seat) => {
      const row = snapshot?.race?.standings.find((candidate) => candidate.seat === seat);
      return Boolean(row) && !['out', 'lost'].includes(row.state);
    },

    /** Moninpelin näkymä avattiin. chosen: pelaajan auto. */
    open(chosen) {
      isOpen = true;
      car = chosen;
      message = '';
      changed();
      this.refresh();
    },
    /** Kirjautuminen tai nimimerkki on voinut muuttua. */
    refresh() {
      if (identity().signedIn) guestName = '';
      if (way !== currentWay()) switchWay();
      if (!isOpen) return;
      if (invited && !busy && state().step === 'entry') join(invited);
      else changed();
    },
    /** Vieraan nimi ehdotukseksi. */
    guestName: () => guest.name(),
    /** Jatkaa ilman tiliä. Kutsulinkistä pääsee suoraan huoneeseen. */
    async playAsGuest(text) {
      if (busy || room || currentWay()) return;
      let name;
      try {
        name = guest.choose(text);
      } catch (error) {
        message = guest.explain(error);
        return changed();
      }
      const turn = ++attempt;
      busy = 'Avataan moninpeliä…';
      message = '';
      changed();
      try {
        await guest.signIn();
      } catch (error) {
        if (turn === attempt) refuseGuest(error);
        return;
      }
      if (turn !== attempt || currentWay()) {
        if (!guestName) guest.remove();
        return;
      }
      busy = '';
      guestName = name;
      this.refresh();
    },
    /** Vieras haluaa vaihtaa nimen tai kirjautua. */
    leaveGuest() {
      if (busy || room) return;
      guestName = '';
      this.refresh();
    },
    async create() {
      await enter('Luodaan huonetta…', async (next) => {
        const code = await next.create({ ...me(), ...game.track() });
        next.sweep();
        return code;
      });
    },
    async join(text) {
      const code = readCode(text);
      if (code) return join(code);
      message = TROUBLES['huone/koodi'];
      changed();
    },
    /** Poistuu huoneesta tai peruu kesken olevan liittymisen. */
    leave() {
      attempt += 1;
      busy = message = '';
      invited = null;
      const [old, driving] = [room, Boolean(race) || results];
      forget();
      const gone = old?.leave();
      if (driving) game.stop();
      changed();
      return gone;
    },
    /** Näkymä suljettiin: yhteys vapautuu muille. */
    async close() {
      isOpen = false;
      const turn = attempt + 1;
      await this.leave();
      if (attempt === turn && !isOpen) disconnect();
    },

    choose: (level, time) => room?.choose(level, time),
    setCar(id) {
      car = id;
      room?.setCar(id);
    },
    setLoaded: (level, time) => room?.setLoaded(trackKey(level, time)),
    start: () => room?.start(),
    link: () => linkTo(snapshot.code, address.get()),

    /** Lähettää oman auton tilan harvakseltaan. Kutsutaan joka kuvassa. */
    send(vehicle, braking, dt) {
      if (!race || now() < race.start) return;
      sinceSent += dt;
      const still = Math.hypot(vehicle.speed, vehicle.sideSpeed) < 0.3;
      if (sinceSent < (still ? IDLE_EVERY : SEND_EVERY)) return;
      if (race.over && still) return;
      sinceSent = sinceSent < 2 * SEND_EVERY ? sinceSent - SEND_EVERY : 0;
      room.sendCar(packCar(vehicle, braking, (now() - race.start) / 1000));
    },
    /** Oma auto on maalissa. isRecord: ajo oli pelaajan ennätys. */
    finish(score, isRecord) {
      room.finish(race.number, score);
      race.over = results = true;
      record = isRecord;
      changed();
    },
    /** Kesken jätetty ajo: pelaaja palaa huoneeseen, ja muut jatkavat. */
    giveUp() {
      room.giveUp(race.number);
      this.again();
    },
    /** Tuloksista takaisin huoneeseen. Luojan sulkemasta huoneesta palataan alkuun. */
    again() {
      endRace();
      results = record = false;
      game.stop();
      follow(room.state());
    },
  };
  return online;
}

/** Sivun osoiterivi. Huone pysyy siinä, joten sivun voi ladata uudelleen. */
const browserAddress = {
  get: () => location.href,
  set: (href) => {
    if (href !== location.href) history.replaceState(null, '', href);
  },
};
