import './startCount.css';

const FROM = 3;

/** Lähtölaskenta 3, 2, 1. */
export function createStartCount() {
  const element = document.createElement('div');
  element.className = 'start-count';
  element.hidden = true;
  element.setAttribute('role', 'timer');
  document.body.append(element);
  let shown = '';
  return {
    /** time on aika lähdöstä (s), ennen lähtöä negatiivinen. */
    update(time) {
      const left = Math.ceil(-time);
      const next = left > 0 && left <= FROM ? String(left) : '';
      if (next === shown) return;
      shown = next;
      element.textContent = shown;
      element.hidden = !shown;
    },
    hide() {
      this.update(0);
    },
  };
}
