import { resultText } from './results.js';
import { carName } from './boardView.js';
import { DAY, NIGHT } from './daytime.js';
import { MAX_NICKNAME, MIN_NICKNAME } from './nickname.js';
import { showCode } from './roomCode.js';
import { shownName } from './roomData.js';

const TITLES = { signin: 'Moninpeli', nickname: 'Moninpeli', entry: 'Moninpeli', room: 'Huone', results: 'Tulokset' };
const STATUS = { ready: 'Valmis', loading: 'Lataa kenttää', driving: 'Ajaa vielä', lost: 'Yhteys katkesi' };
const UNFINISHED = { driving: 'Ajaa vielä', late: 'Ei ehtinyt maaliin', lost: 'Yhteys katkesi', out: 'Keskeytti' };
const COPIED = 2500; // ms
const TIMES = [[NIGHT, 'Yö'], [DAY, 'Päivä']];

const chips = (kind, choices) => choices.map(([id, name]) => `<button type="button" data-${kind}="${id}">${name}</button>`).join('');

/** Kuka voitti, pelaajan omasta näkökulmasta. */
export function verdict({ race: { done, winners, standings }, seat }) {
  if (!done) return 'Odotetaan muita maaliin.';
  if (!winners.length) return 'Kukaan ei ehtinyt maaliin.';
  if (winners.length > 1) return winners.includes(seat) ? 'Tasapeli. Olet yksi voittajista.' : 'Tasapeli.';
  return winners[0] === seat ? 'Voitit!' : `${shownName(standings[0])} voitti.`;
}

/**
 * Valikon näkymä moninpelille: kirjautuminen, huoneen luominen ja liittyminen, huone ja ajon tulokset.
 * onSelectCar saa pelaajan valitseman auton.
 */
export function createRoomView(online, levels, cars, linkOf, onSelectCar) {
  const element = document.createElement('div');
  element.className = 'menu-panel room';
  element.dataset.view = 'room';
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.innerHTML = `
    <h2></h2>
    <p data-text="intro">Aja kavereiden kanssa samaa kenttää yhtä aikaa. Eniten driftipisteitä kerännyt voittaa, crossissa nopein.</p>
    <section data-step="signin">
      <p data-text="invite"></p>
      <form data-guest>
        <label class="field">Nimimerkki vieraana
          <input type="text" name="guest" autocomplete="off" spellcheck="false" maxlength="${MAX_NICKNAME}" required aria-describedby="guest-hint">
        </label>
        <p class="quiet" id="guest-hint">${MIN_NICKNAME}–${MAX_NICKNAME} merkkiä. Älä käytä oikeaa nimeäsi. Muut näkevät, että olet vieras.</p>
        <button class="primary" type="submit">Pelaa vieraana</button>
      </form>
      <button type="button" data-action="account">Kirjaudu</button>
      <button type="button" data-action="closeRoom">Takaisin</button>
    </section>
    <section data-step="nickname">
      <p>Muut pelaajat näkevät sinusta nimimerkin ja auton. Valitse nimimerkki ensin.</p>
      <button class="primary" type="button" data-action="joinBoard">Valitse nimimerkki</button>
      <button type="button" data-action="closeRoom">Takaisin</button>
    </section>
    <section data-step="entry">
      <p data-text="guest"></p>
      <button class="primary" type="button" data-do="create">Luo huone</button>
      <form data-join>
        <label class="field">Huoneen koodi tai kutsulinkki
          <input type="text" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="300" required>
        </label>
        <button type="submit">Liity huoneeseen</button>
      </form>
      <button type="button" data-do="leaveGuest">Vaihda nimi tai kirjaudu</button>
      <button type="button" data-action="closeRoom">Takaisin</button>
    </section>
    <section data-step="busy">
      <button type="button" data-do="leave">Peru</button>
    </section>
    <section data-step="room">
      <p class="room-code"></p>
      <button type="button" data-do="copy"></button>
      <ol class="room-list" data-list="players" aria-label="Pelaajat"></ol>
      <div data-part="track">
        <h3>Kenttä</h3>
        <div class="board-levels" role="group" aria-label="Kenttä">${chips('level', levels.map(({ id, name }) => [id, name]))}</div>
        <h3>Aika</h3>
        <div class="board-levels" role="group" aria-label="Vuorokaudenaika">${chips('time', TIMES)}</div>
      </div>
      <p data-text="track"></p>
      <h3>Auto</h3>
      <div class="board-levels" role="group" aria-label="Auto">${chips('car', cars.map(({ id }) => [id, carName(id)]))}</div>
      <button class="primary" type="button" data-do="start">Aloita ajo</button>
      <p data-text="wait"></p>
      <p class="quiet">Kun ensimmäinen on maalissa, muilla on minuutti aikaa.</p>
      <button type="button" data-do="leave">Poistu huoneesta</button>
    </section>
    <section data-step="results">
      <p class="room-code" data-text="verdict"></p>
      <ol class="room-list" data-list="results" aria-label="Tulokset"></ol>
      <p class="quiet" data-text="record"></p>
      <button class="primary" type="button" data-do="again"></button>
      <button type="button" data-do="leave">Poistu huoneesta</button>
    </section>
    <p class="account-message" role="status"></p>`;

  const find = (selector) => element.querySelector(selector);
  const text = (name, value) => {
    const target = find(`[data-text="${name}"]`);
    target.textContent = value;
    target.hidden = !value;
  };
  const [guestForm, joinForm] = ['[data-guest]', '[data-join]'].map(find);
  let state = online.state();
  let step = '';
  let copied = '';

  /** Nimet ovat toisten pelaajien kirjoittamia: aina tekstinä, ei koskaan HTML:nä. */
  const row = (className, ...texts) => {
    const item = document.createElement('li');
    item.className = className;
    item.append(...texts.map((value) => {
      const cell = document.createElement('span');
      cell.textContent = value;
      return cell;
    }));
    return item;
  };
  function press(kind, chosen, disabled = false) {
    for (const button of element.querySelectorAll(`[data-${kind}]`)) {
      button.setAttribute('aria-pressed', button.dataset[kind] === chosen);
      button.disabled = disabled;
    }
  }

  function renderRoom({ code, seat, host, level, time, players, race, canStart, connected }) {
    const running = Boolean(race && !race.done);
    find('[data-step="room"] .room-code').textContent = showCode(code);
    find('[data-do="copy"]').textContent = copied || 'Kopioi kutsulinkki';
    find('[data-list="players"]').replaceChildren(...players.map((player) =>
      row(player.me ? 'me' : '', shownName(player) + (player.host ? ' (luoja)' : ''), carName(player.car), STATUS[player.status])));
    find('[data-part="track"]').hidden = !host;
    press('level', level, running);
    press('time', time, running);
    press('car', players.find((player) => player.seat === seat)?.car);
    const track = levels.find(({ id }) => id === level)?.name ?? '';
    text('track', host || !track ? '' : `${track}, ${time === DAY ? 'päivä' : 'yö'}. Huoneen luoja valitsee kentän.`);
    find('[data-do="start"]').hidden = !host;
    find('[data-do="start"]').disabled = !canStart;
    text('wait', waitText({ host, players, running, canStart, connected }));
  }
  function waitText({ host, players, running, canStart, connected }) {
    if (!connected) return 'Yhteys katkesi. Yhdistetään uudelleen…';
    if (running) return 'Ajo on kesken. Seuraava alkaa, kun se on ohi.';
    if (players.length < 2) return 'Lähetä linkki kaverille. Ajoon tarvitaan 2–4 pelaajaa.';
    if (!host) return 'Odotetaan, että huoneen luoja aloittaa ajon.';
    return canStart ? '' : 'Odotetaan, että kaikki ovat valmiina.';
  }

  function renderResults(room) {
    const { race, seat, connected, closed } = room;
    text('verdict', verdict(room));
    find('[data-list="results"]').replaceChildren(...race.standings.map((driver) => row(
      race.done && race.winners.includes(driver.seat) ? 'winner' : driver.seat === seat ? 'me' : '',
      shownName(driver), carName(driver.car), driver.score === null ? UNFINISHED[driver.state] : resultText(levels.find(({ id }) => id === room.level), driver.score),
    )));
    const own = race.standings.find((driver) => driver.seat === seat);
    text('record', !connected ? 'Yhteys katkesi. Tulos lähetetään, kun yhteys palaa.'
      : closed ? 'Huoneen luoja poistui.'
        : own?.state === 'late' ? 'Aika loppui ennen maalia.'
          : state.record ? 'Uusi ennätyksesi tällä kentällä!' : '');
    find('[data-do="again"]').textContent = closed ? 'Takaisin' : 'Uusi ajo';
  }

  function render() {
    const next = state.busy ? 'busy' : state.step;
    const stepped = next !== step;
    step = next;
    for (const section of element.querySelectorAll('[data-step]')) section.hidden = section.dataset.step !== step;
    find('h2').textContent = TITLES[state.step];
    element.setAttribute('aria-label', TITLES[state.step]);
    find('[data-text="intro"]').hidden = ['room', 'results'].includes(state.step);
    text('invite', state.invited ? 'Sinut on kutsuttu huoneeseen. Jatka vieraana tai kirjaudu.' : 'Pelaa vieraana tai kirjaudu tilille.');
    text('guest', state.guest && `Pelaat vieraana: ${state.guest}`);
    find('[data-do="leaveGuest"]').hidden = !state.guest;
    if (stepped && step === 'signin') guestForm.guest.value = online.guestName();
    if (step === 'room') renderRoom(state.room);
    if (step === 'results') renderResults(state.room);
    find('.account-message').textContent = state.busy || state.message;
    return stepped;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(linkOf());
      copied = 'Linkki on kopioitu';
    } catch {
      copied = 'Kopiointi ei onnistunut. Anna kaverille koodi.';
    }
    if (state.room) render();
    setTimeout(() => {
      copied = '';
      if (state.room) render();
    }, COPIED);
  }

  const chosen = () => state.room ?? {};
  const actions = {
    leaveGuest: () => online.leaveGuest(),
    create: () => online.create(),
    leave: () => online.leave(),
    start: () => online.start(),
    again: () => online.again(),
    copy,
  };
  element.addEventListener('click', ({ target }) => {
    const { level, time, car } = target.dataset;
    if (level) online.choose(level, chosen().time);
    else if (time) online.choose(chosen().level, time);
    else if (car) onSelectCar(car);
    else actions[target.dataset.do]?.();
  });
  guestForm.addEventListener('submit', (event) => {
    event.preventDefault();
    online.playAsGuest(guestForm.guest.value);
  });
  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    online.join(joinForm.code.value);
  });

  return {
    element,
    /** Kertoo, vaihtuiko näkymän osa. */
    update(next) {
      state = next;
      if (state.step !== 'entry') joinForm.code.value = '';
      return render();
    },
    /** Askel takaisin. Kertoo, oliko mihin palata. */
    back() {
      if (step === 'results') online.again();
      else if (['room', 'busy'].includes(step)) online.leave();
      else return false;
      return true;
    },
  };
}
