import './menu.css';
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

/** Aloitus- ja taukovalikko pelin päällä. */
export function createMenu({ levels, onSelect, onPlay, onResume, onRestart, onQuit }) {
  const root = document.createElement('div');
  root.className = 'menu';
  root.innerHTML = `
    <form class="menu-panel" data-view="main">
      <h1>Driftaus<span>Peli</span></h1>
      <fieldset>
        <legend>Valitse kenttä</legend>
        ${levels.map(({ id, name, description, points }) => `
          <label class="level">
            <input type="radio" name="level" value="${id}">
            ${trackOutline(points)}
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
      <button type="button" data-action="quit">Vaihda kenttää</button>
    </div>`;
  document.body.append(root);

  const form = root.querySelector('form');
  form.addEventListener('change', () => onSelect(form.level.value));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onPlay();
  });
  const actions = { resume: onResume, restart: onRestart, quit: onQuit };
  root.addEventListener('click', ({ target }) => actions[target.dataset.action]?.());

  return {
    /** view: 'main', 'pause' tai null, kun valikko on piilossa. */
    show(view, levelId) {
      root.hidden = !view;
      for (const panel of root.children) panel.hidden = panel.dataset.view !== view;
      if (levelId) form.querySelector(`[value="${levelId}"]`).checked = true;
      const focus = view === 'main' ? 'input:checked' : '[data-action="resume"]';
      if (view) root.querySelector(focus).focus();
      else document.activeElement?.blur();
    },
  };
}
