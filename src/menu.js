import { lapText, resultOf, resultPhrase } from './results.js';
import './menu.css';
import { createAccountView } from './accountView.js';
import { boardAdvice, createBoardView } from './boardView.js';
import { categoriesOf, categoryOf } from './categories.js';
import { DAY, NIGHT } from './daytime.js';
import { DIRECTIONS, hasDirections, inDirection } from './direction.js';
import { keyName } from './keyBindings.js';
import { goalText, medalCount, medalOf, medalText } from './medals.js';
import { nextIndex } from './menuCursor.js';
import { createTrack } from './road.js';
import { hintOf, rideOf } from './rides.js';
import { createRoomView } from './roomView.js';
import { createSettingsView } from './settingsView.js';
import { isTyping } from './typing.js';

/** Ajon näppäimet pelaajan valintojen mukaan. */
const keyboardKeys = (keys) => {
  const name = (action) => keyName(keys[action].find(Boolean));
  return [
    [name('throttle'), 'kaasu'], [name('brake'), 'jarru'], [`${name('left')} ${name('right')}`, 'ohjaus'], [name('handbrake'), 'käsijarru'],
    [name('reset'), 'alkuun'], [name('mute'), 'äänet'], ['Esc', 'tauko'],
  ];
};

const PAD_KEYS = [
  ['R2', 'kaasu'], ['L2', 'jarru'], ['Vasen tatti', 'ohjaus'], ['✕', 'käsijarru ja valinta'],
  ['○', 'takaisin'], ['△', 'alkuun'], ['Options', 'tauko'],
];
const keyItems = (keys) => keys.map(([key, action]) => `<div><dt>${key === '<' ? '&lt;' : key}</dt><dd>${action}</dd></div>`).join('');
const keyList = (keys, className) => `<dl class="keys ${className}">${keyItems(keys)}</dl>`;

/** Kentän pohjapiirros radan muodosta. */
function trackOutline(points) {
  const line = createTrack(points).samples.filter((_, i) => i % 8 === 0).map(({ position }) => position);
  const xs = line.map(({ x }) => x);
  const zs = line.map(({ z }) => z);
  const [left, top] = [Math.min(...xs), Math.min(...zs)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...zs) - top];
  const path = line.map(({ x, z }) => `${(x - left).toFixed(0)},${(z - top).toFixed(0)}`).join(' ');
  return `<svg viewBox="-12 -12 ${(width + 24).toFixed(0)} ${(height + 24).toFixed(0)}" aria-hidden="true"><polygon points="${path}"/></svg>`;
}

const points = (value) => `${value.toLocaleString('fi-FI')} pistettä`;

/** Aloitus- ja taukovalikko pelin päällä. */
export function createMenu({
  levels, cars, account, online, settings, readRecord, onSelectLevel, onSelectTime, onSelectDirection, onSelectCar, onSettings, onRoom, onPlay, onResume, onRestart, onReplay, onQuit,
}) {
  const categories = categoriesOf(levels);
  const root = document.createElement('div');
  root.className = 'menu';
  root.innerHTML = `
    <form class="lobby" data-view="main">
      <header class="lobby-top">
        <h1>DriftausPeli</h1>
        <div class="categories" role="radiogroup" aria-label="Kategoria">
          ${categories.map(({ id, name }) => `<label class="tab"><input type="radio" name="category" value="${id}">${name}</label>`).join('')}
        </div>
        <div class="header-buttons">
          <span class="medal-count"></span>
          <button type="button" data-action="room" hidden>Moninpeli</button>
          <button type="button" data-action="board">Parhaat pisteet</button>
          <button type="button" data-action="settings">Asetukset</button>
          <button class="account-button" type="button" data-action="account" hidden></button>
        </div>
      </header>
      <section class="lobby-level">
        <h2 class="level-name" aria-live="polite"></h2>
        <p class="level-text"></p>
        <p class="level-record"></p>
        <p class="level-goal"><i class="medal" aria-hidden="true"></i><span></span></p>
        <div class="times" role="radiogroup" aria-label="Vuorokaudenaika">
          ${[[NIGHT, 'Yö'], [DAY, 'Päivä']].map(([time, name]) => `<label class="time"><input type="radio" name="time" value="${time}">${name}</label>`).join('')}
        </div>
        <div class="times directions" role="radiogroup" aria-label="Ajosuunta">
          ${DIRECTIONS.map(([direction, name]) => `<label class="time"><input type="radio" name="direction" value="${direction}">${name}</label>`).join('')}
        </div>
      </section>
      <div class="lobby-bottom">
        <fieldset class="levels">
          <legend class="unseen">Kenttä</legend>
          <div class="level-list">${levels.map(({ id, name, points: line }) => `
            <label class="level"><input type="radio" name="level" value="${id}">${trackOutline(line)}<span>${name}</span><i class="medal"></i></label>`).join('')}</div>
        </fieldset>
        <div class="lobby-start">
          <fieldset class="cars">
            <legend class="unseen">Auto</legend>
            <div class="ride" hidden><strong></strong> <small></small><p class="ride-hint" hidden></p></div>
            ${cars.map(({ id, name, description, color }) => `
              <label class="car choice">
                <input type="radio" name="car" value="${id}">
                <i style="background: ${color}"></i>
                <span><strong>${name}</strong><small>${description}</small></span>
              </label>`).join('')}
          </fieldset>
          <button class="primary" type="submit">Aja</button>
        </div>
        ${keyList(keyboardKeys(settings.get().keys), 'keyboard-keys')}
        ${keyList(PAD_KEYS, 'pad-keys')}
      </div>
    </form>
    <div class="menu-panel" data-view="pause" role="dialog" aria-label="Tauko">
      <h2>Tauko</h2>
      <p class="turn" hidden>Käännä puhelin vaakaan, niin ajo jatkuu. Jos kuva ei käänny, poista puhelimen pystylukitus.</p>
      <p data-pause="room">Muut ajavat koko ajan. Autosi jarruttaa, kunnes jatkat.</p>
      <button class="primary" type="button" data-action="resume">Jatka</button>
      <button type="button" data-action="restart" data-pause="alone">Aloita alusta</button>
      <button type="button" data-action="settings">Asetukset</button>
      <button type="button" data-action="quit" data-pause="alone">Vaihda kenttää tai autoa</button>
      <button type="button" data-action="giveUp" data-pause="room">Keskeytä ajo ja palaa huoneeseen</button>
      <button type="button" data-action="leaveRoom" data-pause="room">Poistu huoneesta</button>
    </div>
    <div class="menu-panel" data-view="result" role="dialog" aria-label="Tulos">
      <h2>Maalissa</h2>
      <p class="result-score"></p>
      <p class="result-medal"><i class="medal" aria-hidden="true"></i><span></span></p>
      <p class="result-details"></p>
      <p class="result-bonuses"></p>
      <p class="result-advice"></p>
      <button class="primary" type="button" data-action="restart">Aja uudelleen</button>
      <button type="button" data-action="replay">Katso uusinta</button>
      <button type="button" data-action="board">Parhaat pisteet</button>
      <button type="button" data-action="quit">Vaihda kenttää tai autoa</button>
    </div>
    <div class="menu-panel" data-view="problem" role="alertdialog" aria-labelledby="problem-title" aria-describedby="problem-text">
      <h2 id="problem-title"></h2>
      <p id="problem-text"></p>
      <button class="primary" type="button" data-action="retry">Yritä uudelleen</button>
      <button type="button" data-action="leaveProblem"></button>
    </div>`;
  document.body.append(root);
  const accountView = createAccountView(account, levels, readRecord, (element) => moveCursor(element ?? initial()), closeAccount);
  const boardView = createBoardView(account, levels, readRecord);
  const roomView = createRoomView(online, levels.filter(({ ride }) => !ride), cars, () => online.link(), (id) => {
    form.car.value = id;
    onSelectCar(id);
  });
  const settingsView = createSettingsView(settings, (changes) => {
    if (changes.keys) {
      root.querySelector('.keyboard-keys').innerHTML = keyItems(keyboardKeys(settings.get().keys));
      showRide();
    }
    onSettings(changes);
  });
  root.append(accountView.element, boardView.element, roomView.element, settingsView.element);
  root.querySelector('[data-action="room"]').hidden = !online.available;

  const form = root.querySelector('form');
  form.addEventListener('change', ({ target }) => {
    if (target.name === 'car') onSelectCar(target.value);
    else if (target.name === 'time') onSelectTime(target.value);
    else if (target.name === 'direction') {
      showLevel();
      onSelectDirection(target.value);
    }
    else {
      if (target.name === 'category') form.level.value = lastLevel.get(target.value);
      showCategory();
      showLevel();
      showRide();
      onSelectLevel(form.level.value);
    }
  });
  const lastLevel = new Map(categories.map(({ id, levels: [first] }) => [id, first.id])); // kategoriassa viimeksi valittu kenttä
  /** Listassa näkyvät vain valitun kentän kategorian kentät. */
  function showCategory() {
    const chosen = categoryOf(levels.find(({ id }) => id === form.level.value));
    lastLevel.set(chosen, form.level.value);
    root.querySelector(`[name="category"][value="${chosen}"]`).checked = true;
    for (const level of levels) boxOf(root.querySelector(`[name="level"][value="${level.id}"]`)).hidden = categoryOf(level) !== chosen;
    boxOf(root.querySelector('[name="level"]:checked')).scrollIntoView({ block: 'nearest' });
  }
  const driven = (level) => inDirection(level, form.direction.value);
  /** Valitun kentän nimi, kuvaus ja ennätys valittuun ajosuuntaan. Yön ja päivän ja ajosuunnan valinta näkyy vain kentällä, jolla on molemmat. */
  function showLevel() {
    const chosen = levels.find(({ id }) => id === form.level.value);
    if (!chosen) return;
    const level = driven(chosen);
    const record = readRecord(level);
    root.querySelector('.level-name').textContent = level.name;
    root.querySelector('.level-text').textContent = level.description;
    root.querySelector('.level-record').textContent = record ? `Ennätyksesi ${resultPhrase(level, record)}` : 'Ei vielä ennätystä';
    root.querySelector('.times').hidden = !level.day;
    root.querySelector('.directions').hidden = !hasDirections(level);
    showMedals(level, record);
  }
  /** Mitali piirretään värillisenä kiekkona. Ruudunlukija saa sen nimen tekstinä. */
  function paintMedal(element, medal) {
    element.hidden = !medal;
    element.dataset.medal = medal?.id ?? '';
  }
  /** Kentän seuraava tavoite, kenttälistan mitalit ja kategorian mitalien määrä. */
  function showMedals(level, record) {
    paintMedal(root.querySelector('.level-goal .medal'), medalOf(level, record));
    root.querySelector('.level-goal span').textContent = goalText(level, record);
    for (const each of levels) {
      const mark = boxOf(root.querySelector(`[name="level"][value="${each.id}"]`)).querySelector('.medal');
      const medal = medalOf(each, readRecord(driven(each)));
      paintMedal(mark, medal);
      mark.innerHTML = medal ? `<span class="unseen">${medal.name}</span>` : '';
    }
    const { earned, of } = medalCount(levels, categoryOf(level), readRecord);
    root.querySelector('.medal-count').textContent = `Mitalit ${earned}/${of}`;
  }
  /** Kentällä, jolla on oma ajoneuvo, näkyy se autojen tilalla. */
  function showRide() {
    const ride = rideOf(levels.find(({ id }) => id === form.level.value)?.ride);
    root.querySelector('.cars legend').textContent = ride ? 'Ajoneuvo' : 'Auto';
    for (const choice of root.querySelectorAll('.cars .choice')) choice.hidden = Boolean(ride);
    const hint = root.querySelector('.ride-hint');
    hint.hidden = !ride?.hint;
    hint.textContent = ride ? hintOf(ride, keyName(settings.get().keys.flip.find(Boolean)), touch) : '';
    const card = root.querySelector('.cars .ride');
    card.hidden = !ride;
    if (!ride) return;
    card.querySelector('strong').textContent = ride.name;
    card.querySelector('small').textContent = ride.description;
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onPlay();
  });
  const actions = {
    resume: onResume, restart: onRestart, replay: onReplay, quit: onQuit, account: () => openAccount(), closeAccount, leaveAccount, playAsGuest,
    board: openBoard, closeBoard, joinBoard: () => openAccount('nickname'),
    room: openRoom, closeRoom, leaveRoom: () => online.leave(), giveUp: () => online.giveUp(),
    settings: openSettings, closeSettings, retry: () => problem.retry(), leaveProblem: () => problem.leave(),
  };
  root.addEventListener('click', ({ target }) => actions[target.dataset.action]?.());

  // Ohjaimen valinta piirretään omalla luokalla: selaimen :focus-visible ei näy hiiren jälkeen.
  let view = null;
  let signedIn = false;
  let touch = false; // ohjataanko peliä sormella
  function setGamepad(value) {
    root.classList.toggle('gamepad', value);
  }
  function moveCursor(element) {
    if (!element) return;
    root.querySelector('.cursor')?.classList.remove('cursor');
    element.classList.add('cursor');
    element.focus();
    boxOf(element).scrollIntoView({ block: 'nearest' });
  }
  const boxOf = (element) => element.closest('label') ?? element;
  const find = (selector) => root.querySelector(`[data-view="${view}"] ${selector}`);
  const list = root.querySelector('.level-list');
  const isInList = (item) => {
    const [box, frame] = [boxOf(item), list].map((element) => element.getBoundingClientRect());
    return box.left > frame.left - box.width / 2 && box.right < frame.right + box.width / 2;
  };
  const isShown = (element) => element.getClientRects().length > 0;
  const initial = () => {
    if (view === 'main' || view === 'settings') return find('input:checked');
    const choices = [...root.querySelectorAll(`[data-view="${view}"] button:enabled`)].filter(isShown);
    return choices.find((button) => button.classList.contains('primary')) ?? choices[0];
  };
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, () => setGamepad(false), true);

  /** Valittu auto, jos autoa voi tällä kentällä valita. */
  const chosenCar = () => [find('[name="car"]:checked')].find(isShown);

  /** Risti valitsee kentän, sitten auton ja lopuksi ajaa; ympyrä palaa samaa reittiä. Vuorokaudenajasta jatketaan autoon. */
  function accept(element) {
    element.click();
    if (element.name === 'category') moveCursor(find('[name="level"]:checked'));
    if (['level', 'time', 'direction'].includes(element.name)) moveCursor(chosenCar() ?? find('[type="submit"]'));
    if (element.name === 'car') moveCursor(find('[type="submit"]'));
  }
  function back(element) {
    if (view === 'pause') onResume();
    else if (view === 'settings') closeSettings();
    else if (view === 'problem') problem.leave();
    else if (view === 'account') leaveAccount();
    else if (view === 'board') closeBoard();
    else if (view === 'result') onQuit();
    else if (view === 'room') leaveRoomView();
    else if (['car', 'time', 'direction', 'category'].includes(element.name)) moveCursor(find('[name="level"]:checked'));
    else if (element.type === 'submit' || element.dataset.action === 'settings') moveCursor(chosenCar() ?? find('[name="level"]:checked'));
  }

  function display(nextView) {
    if (view === 'settings') settingsView.close();
    view = nextView;
    root.dataset.show = view ?? '';
    root.hidden = !view;
    for (const panel of root.children) panel.hidden = panel.dataset.view !== view;
    if (view === 'main') showLevel();
  }

  // Näkymät palaavat sinne, mistä ne avattiin: tulostaululle pääsee valikosta ja maalista, tilille myös tulostaululta.
  let beforeAccount = 'main';
  let beforeBoard = 'main';
  let beforeSettings = 'main';
  let problem = null; // näkyvä virhe: { retry, leave }
  function openSettings() {
    beforeSettings = view;
    settingsView.open();
    display('settings');
    moveCursor(initial());
  }
  function closeSettings() {
    display(beforeSettings);
    moveCursor(find('[data-action="settings"]'));
  }
  function openRoom() {
    onRoom();
    display('room');
    moveCursor(initial());
  }
  function closeRoom() {
    online.close();
    display('main');
    moveCursor(initial());
  }
  /** Tuloksista palataan huoneeseen, huoneesta moninpelin alkuun ja sieltä valikkoon. */
  function leaveRoomView() {
    if (!roomView.back()) closeRoom();
  }
  function openBoard() {
    beforeBoard = view;
    boardView.open(form.level.value, form.direction.value);
    display('board');
    moveCursor(find('[aria-pressed="true"]'));
  }
  function closeBoard() {
    display(beforeBoard);
    moveCursor(find('[data-action="board"]'));
  }

  function openAccount(part) {
    beforeAccount = view;
    accountView.open(part);
    display('account');
    moveCursor(initial());
  }
  function closeAccount() {
    accountView.close();
    display(beforeAccount);
    if (view === 'board') boardView.open();
    moveCursor(view === 'main' ? find('.account-button') : initial());
  }
  /** Ilman tiliä pääsee valitsemaan kentän, tai moninpelistä tulleena takaisin sinne. */
  function playAsGuest() {
    closeAccount();
    moveCursor(initial());
  }
  /** Lomakkeesta ja poiston vahvistuksesta palataan ensin profiiliin tai kirjautumisen alkuun. */
  function leaveAccount() {
    if (!accountView.cancel()) closeAccount();
  }
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || isTyping(event)) return;
    if (view === 'account') leaveAccount();
    else if (view === 'board') closeBoard();
    else if (view === 'room') leaveRoomView();
    else if (view === 'problem') problem.leave();
  });

  return {
    /** Aja-painike kertoo, kun valittua kenttää vielä odotetaan. */
    setLoading(on) {
      form.querySelector('[type="submit"]').textContent = on ? 'Ladataan…' : 'Aja';
    },

    /** Ohjaustavan vaihtuessa ohjeet kertovat oikeista napeista. Kosketuksessa näppäinluettelot jäävät pois. */
    setTouch(on) {
      touch = on;
      root.classList.toggle('touch', on);
      showRide();
    },

    /** Tauko, joka johtuu pystyssä olevasta puhelimesta. */
    setTurn(on) {
      root.querySelector('.turn').hidden = !on;
      root.querySelector('[data-action="resume"]').hidden = on;
    },

    /** Sulkee asetukset, jos ne ovat auki. Kertoo, olivatko ne. */
    closeSettings() {
      if (view !== 'settings') return false;
      closeSettings();
      return true;
    },

    /** Huoneen luoja valitsi kentän: huoneesta palatessa valikko näyttää saman kentän, joka on ladattu. */
    selectLevel(id) {
      form.level.value = id;
      showCategory();
      showLevel();
      showRide();
    },

    hasProblem: () => view === 'problem',

    /** Kertoo virheestä, jonka jälkeen peliä voi yhä pelata. back on toisen painikkeen teksti. */
    showProblem({ title, text, back, retry, leave }) {
      problem = { retry, leave };
      root.querySelector('#problem-title').textContent = title;
      root.querySelector('#problem-text').textContent = text;
      root.querySelector('[data-action="leaveProblem"]').textContent = back;
      display('problem');
      moveCursor(initial());
    },

    /** Avaa moninpelin näkymän, kun pelaaja tuli kutsulinkistä. */
    openRoom,

    /** Moninpelin tila muuttui (src/multiplayer.js). */
    setRoom(state) {
      const hadFocus = roomView.element.contains(document.activeElement);
      const stepped = roomView.update(state);
      if (view === 'room' && (stepped || (hadFocus && (!isShown(document.activeElement) || document.activeElement.disabled)))) moveCursor(initial());
    },

    /** Kirjautumisen tila muuttui (src/account.js). */
    setAccount(state) {
      const button = root.querySelector('.account-button');
      button.hidden = !state.available;
      button.textContent = state.signedIn ? 'Profiili' : 'Kirjaudu';
      root.querySelector('.result-advice').textContent = state.available ? boardAdvice(state) : '';
      boardView.update(state);
      const hadFocus = accountView.element.contains(document.activeElement);
      accountView.update(state);
      const justSignedIn = state.signedIn && !signedIn;
      signedIn = state.signedIn;
      if (view === 'main') showLevel();
      if (view === 'account' && justSignedIn) {
        // Kirjautumisen jälkeen pääsee suoraan valitsemaan kentän, tai tulostaululta tulleena takaisin sinne.
        closeAccount();
        moveCursor(initial());
        return;
      }
      // Painettu painike voi kadota, jolloin valinta siirtyy näkyvään.
      if (view === 'account' && hadFocus && !isShown(document.activeElement)) moveCursor(initial());
    },

    /** hasReplay: ajosta on tallenne. standing: { place, of } on sija vastustajien joukossa. */
    setResult(level, race, isRecord, hasReplay, standing = null) {
      root.querySelector('[data-action="replay"]').hidden = !hasReplay;
      const result = resultOf(level, race);
      paintMedal(root.querySelector('.result-medal .medal'), medalOf(level, result));
      root.querySelector('.result-medal span').textContent = medalText(level, result);
      if (race.timed) {
        const record = readRecord(level);
        root.querySelector('.result-score').textContent = lapText(race.time);
        root.querySelector('.result-details').textContent = `${standing ? `Sija ${standing.place}/${standing.of}. ` : ''}${isRecord ? 'Uusi ennätys!' : record ? `Ennätyksesi on ${resultPhrase(level, record)}.` : ''}`;
        root.querySelector('.result-bonuses').textContent = '';
        return;
      }
      root.querySelector('.result-score').textContent = points(race.score);
      root.querySelector('.result-details').textContent =
        `${isRecord ? 'Uusi ennätys! ' : ''}Paras ketju ${points(race.bestDrift)}. ${race.jump ? `Hyppyjä ${race.jump.count}. ` : ''}Aika ${lapText(race.time)}.`;
      const { chain, speed, wall } = race.earned;
      const bonuses = [['ketjut', chain], ['kova vauhti', speed], ['seinän vieressä', wall]]
        .filter(([, value]) => value >= 1)
        .map(([name, value]) => `${name} ${Math.round(value).toLocaleString('fi-FI')}`);
      root.querySelector('.result-bonuses').textContent = bonuses.length ? `Bonuksista: ${bonuses.join(', ')}.` : '';
    },

    /** Peliohjaimen toiminto valikossa: up, down, left, right, accept tai back. */
    navigate(action) {
      if (!view) return;
      setGamepad(true);
      if (view === 'settings' && settingsView.cancel()) return;
      const shown = [...root.querySelectorAll(`[data-view="${view}"] :is(input, button):enabled`)].filter(isShown);
      const current = shown.includes(document.activeElement) ? document.activeElement : initial();
      // Listan ulkopuolelta pääsee vain niihin kenttiin, jotka vieritetyssä listassa näkyvät.
      const items = shown.filter((item) => item.name !== 'level' || current.name === 'level' || isInList(item));
      const step = { left: 'stepDown', right: 'stepUp' }[action];
      if (current.type === 'range' && step) {
        current[step]();
        current.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (action === 'accept') accept(current);
      else if (action === 'back') back(current);
      else {
        const boxes = items.map((item) => boxOf(item).getBoundingClientRect());
        moveCursor(items[nextIndex(boxes, items.indexOf(current), action)]);
      }
    },

    /** view: 'main', 'pause', 'result', 'room' tai null, kun valikko on piilossa. */
    show(nextView, selected) {
      setGamepad(selected.gamepad);
      form.level.value = selected.level;
      form.car.value = selected.car;
      form.time.value = selected.time;
      form.direction.value = selected.direction;
      showCategory();
      showLevel();
      showRide();
      for (const part of root.querySelectorAll('[data-pause]')) part.hidden = (part.dataset.pause === 'room') !== Boolean(selected.online);
      display(nextView);
      if (view) moveCursor(initial());
      else document.activeElement?.blur();
    },
  };
}
