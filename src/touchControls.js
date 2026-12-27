import './touchControls.css';
import { createTouchInput } from './touchInput.js';

/** Auton painikkeet. Muilla ajoneuvoilla on omansa (rides.js, touch). */
const CAR_BUTTONS = [['throttle', 'Kaasu'], ['brake', 'Jarru'], ['handbrake', 'Käsijarru']];

/** Kosketusohjaus ajonäkymän päällä: ohjaus vasemmalla, painikkeet oikealla ja tauko yläkulmassa. */
export function createTouchControls(onPause) {
  const touch = createTouchInput();
  const root = document.createElement('div');
  root.className = 'touch-controls';
  root.hidden = true;
  root.innerHTML = `
    <div class="touch-steer"><svg viewBox="0 0 160 40" aria-hidden="true"><path d="M20 10 10 20l10 10M140 10l10 10-10 10"/></svg><i></i></div>
    <div class="touch-buttons"></div>
    <button class="touch-pause" type="button" aria-label="Tauko"><i></i><i></i></button>`;
  document.body.append(root);
  const [steer, group, pause] = root.children;
  const knob = steer.querySelector('i');
  let shownButtons = null;
  let buttons = []; // { input, element, on }
  let moved = false; // onko ohjaus piirretty sormen kohdalle

  function measure() {
    if (root.hidden) return;
    const { width, height } = root.getBoundingClientRect();
    touch.setLayout({
      width, height,
      buttons: buttons.map(({ input, element }) => {
        const box = element.getBoundingClientRect();
        return { input, x: box.left + box.width / 2, y: box.top + box.height / 2, radius: box.width / 2 };
      }),
    });
  }
  new ResizeObserver(measure).observe(root);

  root.addEventListener('pointerdown', (event) => {
    if (pause.contains(event.target)) return;
    event.preventDefault();
    try {
      root.setPointerCapture(event.pointerId);
    } catch {
      // Sormi ehti jo nousta.
    }
    touch.down(event.pointerId, event.clientX, event.clientY);
  });
  root.addEventListener('pointermove', (event) => touch.move(event.pointerId, event.clientX, event.clientY));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(type, ({ pointerId }) => touch.up(pointerId));
  root.addEventListener('contextmenu', (event) => event.preventDefault()); // pitkä painallus
  // Selain ei tee napautuksesta click-tapahtumaa, kun toinen sormi on jo ruudulla.
  pause.addEventListener('pointerdown', onPause);

  return {
    read: touch.read,
    clear: touch.clear,
    /** ride on ajettava laji (rides.js) tai null, kun ajetaan autolla. */
    setVisible(visible, ride, day = false) {
      if (root.hidden !== visible) return;
      const wanted = ride?.touch ?? CAR_BUTTONS;
      if (wanted !== shownButtons) {
        shownButtons = wanted;
        buttons = wanted.map(([input, label]) => {
          const element = Object.assign(document.createElement('span'), { textContent: label });
          element.dataset.input = input;
          return { input, element, on: false };
        });
        group.replaceChildren(...buttons.map(({ element }) => element));
      }
      root.classList.toggle('day', day);
      root.hidden = !visible;
      touch.clear();
      measure();
    },
    /** Piirtää sormien paikat. Kutsutaan kerran kuvassa. */
    draw() {
      if (root.hidden) return;
      const input = touch.read();
      for (const button of buttons) {
        const on = input[button.input] > 0;
        if (on !== button.on) button.element.classList.toggle('on', (button.on = on));
      }
      const thumb = touch.thumb();
      if (!thumb && !moved) return;
      moved = Boolean(thumb);
      steer.classList.toggle('on', moved);
      steer.style.transform = thumb ? `translate(${thumb.center - steer.offsetLeft - steer.offsetWidth / 2}px, ${thumb.y - steer.offsetTop - steer.offsetHeight / 2}px)` : '';
      knob.style.transform = thumb ? `translateX(${thumb.x - thumb.center}px)` : '';
    },
  };
}
