import './trickKeys.css';
import { trickButtons } from './trickButtons.js';

/** Temppunapit ajonäkymän alareunassa. Ilmassa ne kirkastuvat, ja painettu nappi täyttyy. */
export function createTrickKeys() {
  const root = document.createElement('div');
  root.className = 'trick-keys';
  root.hidden = true;
  document.body.append(root);
  let shown = '';
  let items = [];

  /** Rakentaa napit vain, kun ohjain tai näppäimet vaihtuvat. */
  function build(buttons) {
    const now = JSON.stringify(buttons);
    if (now === shown) return;
    shown = now;
    items = buttons.map(({ caps, label, when }) => {
      const item = document.createElement('span');
      const keys = caps.map((cap) => Object.assign(document.createElement('kbd'), { textContent: cap }));
      item.append(...keys, label);
      item.dataset.when = when;
      return { item, on: false };
    });
    root.replaceChildren(...items.map(({ item }) => item));
  }

  return {
    /** ride on ajettava laji (rides.js) tai null, kun napit eivät näy; day: tausta on vaalea. */
    setVisible(visible, ride, day = false) {
      root.hidden = !visible || !ride?.tricks;
      root.classList.toggle('day', day);
    },
    update(ride, keys, usingPad, input, flying) {
      if (root.hidden) return;
      const buttons = trickButtons(ride.tricks, keys, usingPad);
      build(buttons);
      const place = flying ? 'air' : 'ground';
      if (root.dataset.place !== place) root.dataset.place = place;
      buttons.forEach(({ pressed, when }, i) => {
        const on = when === place && pressed(input);
        if (items[i].on !== on) items[i].item.classList.toggle('on', (items[i].on = on));
      });
    },
  };
}
