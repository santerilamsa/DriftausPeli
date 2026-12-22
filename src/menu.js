import './menu.css';
import { readRecord } from './records.js';
import { createTrack } from './road.js';

const KEYS = [
  ['W', 'kaasu'], ['S', 'jarru'], ['A D', 'ohjaus'], ['Väli', 'käsijarru'],
  ['R', 'alkuun'], ['M', 'äänet'], ['Esc', 'tauko'],
];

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
const time = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds % 60).toFixed(1).replace('.', ',');
  return minutes ? `${minutes} min ${rest} s` : `${rest} s`;
};

/** Aloitus- ja taukovalikko pelin päällä. */
export function createMenu({ levels, cars, onSelectLevel, onSelectCar, onPlay, onResume, onRestart, onQuit }) {
  const root = document.createElement('div');
  root.className = 'menu';
  root.innerHTML = `
    <form class="menu-panel" data-view="main">
      <h1>Driftaus<span>Peli</span></h1>
      <fieldset>
        <legend>Kenttä</legend>
        ${levels.map(({ id, name, description, points: line }) => `
          <label class="level">
            <input type="radio" name="level" value="${id}">
            ${trackOutline(line)}
            <span><strong>${name}</strong><small>${description}</small><small data-record="${id}"></small></span>
          </label>`).join('')}
      </fieldset>
      <fieldset class="cars">
        <legend>Auto</legend>
        ${cars.map(({ id, name, description, color }) => `
          <label class="car">
            <input type="radio" name="car" value="${id}">
            <i style="background: ${color}"></i>
            <span><strong>${name}</strong><small>${description}</small></span>
          </label>`).join('')}
      </fieldset>
      <button class="primary" type="submit">Aja</button>
      <dl class="keys">${KEYS.map(([key, action]) => `<div><dt>${key}</dt><dd>${action}</dd></div>`).join('')}</dl>
    </form>
    <div class="menu-panel" data-view="pause" role="dialog" aria-label="Tauko">
      <h2>Tauko</h2>
      <button class="primary" type="button" data-action="resume">Jatka</button>
      <button type="button" data-action="restart">Aloita alusta</button>
      <button type="button" data-action="quit">Vaihda kenttää tai autoa</button>
    </div>
    <div class="menu-panel" data-view="result" role="dialog" aria-label="Tulos">
      <h2>Maalissa</h2>
      <p class="result-score"></p>
      <p class="result-details"></p>
      <button class="primary" type="button" data-action="restart">Aja uudelleen</button>
      <button type="button" data-action="quit">Vaihda kenttää tai autoa</button>
    </div>`;
  document.body.append(root);

  const form = root.querySelector('form');
  form.addEventListener('change', ({ target }) => {
    if (target.name === 'car') onSelectCar(target.value);
    else onSelectLevel(target.value);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onPlay();
  });
  const actions = { resume: onResume, restart: onRestart, quit: onQuit };
  root.addEventListener('click', ({ target }) => actions[target.dataset.action]?.());

  function showRecords() {
    for (const element of root.querySelectorAll('[data-record]')) {
      const record = readRecord(element.dataset.record);
      element.textContent = record ? `Ennätys ${points(record)}` : '';
    }
  }

  return {
    setResult(race, isRecord) {
      root.querySelector('.result-score').textContent = points(race.score);
      root.querySelector('.result-details').textContent =
        `${isRecord ? 'Uusi ennätys! ' : ''}Paras drifti ${points(race.bestDrift)}. Aika ${time(race.time)}.`;
    },

    /** view: 'main', 'pause', 'result' tai null, kun valikko on piilossa. */
    show(view, selected) {
      root.hidden = !view;
      for (const panel of root.children) panel.hidden = panel.dataset.view !== view;
      form.level.value = selected.level;
      form.car.value = selected.car;
      if (view === 'main') showRecords();
      const focus = view === 'main' ? 'input:checked' : '.primary';
      if (view) root.querySelector(`[data-view="${view}"] ${focus}`).focus();
      else document.activeElement?.blur();
    },
  };
}
