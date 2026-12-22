import './hud.css';

const format = (value) => Math.round(value).toLocaleString('fi-FI');

/** Pisteet, käynnissä oleva drifti ja matka maaliin ajon aikana. */
export function createHud() {
  const root = document.createElement('div');
  root.className = 'hud';
  root.innerHTML = '<div class="hud-score"><b></b><span></span></div><div class="hud-distance"></div>';
  document.body.append(root);
  const [score, drift, distance] = ['b', 'span', '.hud-distance'].map((part) => root.querySelector(part));
  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };

  return {
    setVisible(visible) {
      root.hidden = !visible;
    },
    update(race) {
      setText(score, format(race.score));
      setText(drift, race.drift >= 1 ? `+${format(race.drift)}` : '');
      setText(distance, `Maaliin ${format(Math.ceil(race.remaining / 10) * 10)} m`);
    },
  };
}
