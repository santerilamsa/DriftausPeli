import { OFF, ON } from './ghost.js';
import { DEFAULT_KEYS, KEY_ACTIONS, SLOTS, assignKey, keyName } from './keyBindings.js';
import { QUALITY } from './quality.js';
import { DEAD_ZONE } from './settings.js';

const CHOICES = [['on', 'Päällä'], ['off', 'Pois']];
const chips = (name, label, choices) => `
  <div class="setting-row">
    <span aria-hidden="true">${label}</span>
    <div class="chips" role="radiogroup" aria-label="${label}">${choices.map(([value, text]) =>
    `<label class="time"><input type="radio" name="${name}" value="${value}">${text}</label>`).join('')}</div>
  </div>`;
const slider = (name, label, most) => `
  <label class="setting-row slider"><span>${label}</span><input type="range" name="${name}" min="0" max="${most}" step="5"><output></output></label>`;

/** Selaimen koko näyttö. available on false esimerkiksi iPhonessa, joka ei salli sitä sivuille. */
const browserScreen = {
  available: Boolean(globalThis.document?.fullscreenEnabled),
  isFull: () => Boolean(document.fullscreenElement),
  set: (on) => (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()),
};

/** Valikon näkymä asetuksille. Muutokset tulevat voimaan heti: onChange saa muuttuneet kohdat. Haamun valinnalla on oma tallenne (ghost.js). */
export function createSettingsView(settings, ghostChoice, onChange, screen = browserScreen) {
  const element = document.createElement('div');
  element.className = 'menu-panel settings';
  element.dataset.view = 'settings';
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Asetukset');
  element.innerHTML = `
    <h2>Asetukset</h2>
    <section>
      <h3>Kuva</h3>
      ${chips('graphics', 'Grafiikka', Object.entries(QUALITY).map(([id, { name }]) => [id, name]))}
      <p class="quiet" data-text="graphics"></p>
      ${screen.available ? chips('fullscreen', 'Koko näyttö', CHOICES) : ''}
      <p class="quiet" role="status" data-text="screen"></p>
      ${chips('ghost', 'Haamuauto', [[ON, 'Päällä'], [OFF, 'Pois']])}
    </section>
    <section>
      <h3>Äänet</h3>
      ${slider('volume', 'Voimakkuus', 100)}
      ${slider('engine', 'Moottori', 100)}
      ${slider('effects', 'Renkaat ja ympäristö', 100)}
    </section>
    <section>
      <h3>Näppäimet</h3>
      <div class="key-list">${KEY_ACTIONS.map(([action, name]) => `
        <div class="key-row" role="group" aria-label="${name}"><span>${name}</span>${Array.from({ length: SLOTS }, (_, slot) =>
    `<button type="button" data-key="${action}" data-slot="${slot}"></button>`).join('')}</div>`).join('')}
        <button type="button" data-do="defaults">Palauta oletukset</button>
      </div>
      <p class="quiet" role="status" data-text="keys"></p>
    </section>
    <section>
      <h3>Ohjain</h3>
      ${chips('rumble', 'Tärinä', CHOICES)}
      ${slider('deadZone', 'Tatin kuollut alue', DEAD_ZONE.most * 100)}
    </section>
    <button class="primary" type="button" data-action="closeSettings">Takaisin</button>`;

  const find = (selector) => element.querySelector(selector);
  const say = (text) => { find('[data-text="keys"]').textContent = text; };
  let waiting = null; // painike, joka odottaa uutta näppäintä

  function choose(name, value) {
    const input = find(`[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  }
  function render() {
    const now = settings.get();
    choose('graphics', now.graphics);
    choose('ghost', ghostChoice.get());
    choose('rumble', now.rumble ? 'on' : 'off');
    if (screen.available) choose('fullscreen', screen.isFull() ? 'on' : 'off');
    find('[data-text="graphics"]').textContent = QUALITY[now.graphics].text;
    for (const input of element.querySelectorAll('[type="range"]')) {
      const value = Math.round(now[input.name] * 100);
      input.value = value;
      input.setAttribute('aria-valuetext', `${value} prosenttia`);
      input.nextElementSibling.textContent = `${value} %`;
    }
    for (const button of element.querySelectorAll('[data-key]')) {
      const { key, slot } = button.dataset;
      const name = keyName(now.keys[key][slot]);
      const isWaiting = button === waiting;
      button.classList.toggle('waiting', isWaiting);
      button.textContent = isWaiting ? 'Paina…' : name || '–';
      const title = KEY_ACTIONS.find(([action]) => action === key)[1];
      button.setAttribute('aria-label', isWaiting ? `${title}: paina uutta näppäintä` : `${title}, ${Number(slot) + 1}. näppäin: ${name || 'ei valittu'}`);
    }
  }
  function change(changes) {
    settings.set(changes);
    onChange(changes);
    render();
  }
  function stopWaiting(text = '') {
    if (!waiting) return;
    waiting = null;
    say(text);
    render();
  }

  // Näppäin luetaan ennen muita kuuntelijoita, jottei se samalla ohjaa valikkoa tai peliä.
  window.addEventListener('keydown', (event) => {
    if (!waiting) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === 'Escape') return stopWaiting();
    const { key, slot } = waiting.dataset;
    const { keys, done, message } = assignKey(settings.get().keys, key, Number(slot), event.code);
    say(message);
    if (!done) return;
    waiting = null;
    change({ keys });
  }, true);
  element.addEventListener('focusout', () => stopWaiting());

  element.addEventListener('input', ({ target }) => {
    const { type, name, value } = target;
    if (type === 'range') change({ [name]: Number(value) / 100 });
    else if (name === 'graphics') change({ graphics: value });
    else if (name === 'ghost') {
      ghostChoice.set(value);
      onChange({ ghost: value });
    } else if (name === 'rumble') change({ rumble: value === 'on' });
    else if (name === 'fullscreen') setScreen(value === 'on');
  });
  async function setScreen(on) {
    let text = '';
    try {
      await screen.set(on);
    } catch {
      text = 'Selain sallii tämän vain hiirellä tai näppäimistöllä valittuna.';
    }
    find('[data-text="screen"]').textContent = text;
    render();
  }
  document.addEventListener('fullscreenchange', render);

  element.addEventListener('click', ({ target }) => {
    if (target.dataset.do === 'defaults') {
      change({ keys: DEFAULT_KEYS });
      say('Oletusnäppäimet palautettiin.');
    } else if (target.dataset.key && target !== waiting) {
      stopWaiting();
      waiting = target;
      say('Paina uutta näppäintä. Esc peruu.');
      render();
    }
  });

  return {
    element,
    open() {
      say('');
      find('[data-text="screen"]').textContent = '';
      render();
    },
    /** Näkymä sulkeutui: kesken jäänyt näppäimen vaihto perutaan. */
    close: () => stopWaiting(),
    /** Ohjaimen painallus ensin peruu näppäimen vaihdon. Kertoo, oliko mitä perua. */
    cancel() {
      const was = Boolean(waiting);
      stopWaiting();
      return was;
    },
  };
}
