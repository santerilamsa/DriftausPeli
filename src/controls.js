const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
};
const USED = new Set(Object.values(KEYS).flat());

/** Näppäimistöohjaus. onReset kutsutaan R:stä, onMute M:stä ja onPause Escistä. */
export function createControls({ onReset, onMute, onPause }) {
  const pressed = new Set();
  let enabled = false;
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!event.repeat) {
      if (event.code === 'Escape') onPause();
      if (event.code === 'KeyM') onMute();
      if (event.code === 'KeyR' && enabled) onReset();
    }
    // Valikossa näppäimet kuuluvat valikolle.
    if (!enabled) return;
    if (!USED.has(event.code)) return;
    event.preventDefault();
    pressed.add(event.code);
  });
  window.addEventListener('keyup', (event) => pressed.delete(event.code));
  // Näppäin ei saa jäädä pohjaan, kun ikkuna vaihtuu.
  window.addEventListener('blur', () => pressed.clear());

  const isDown = (action) => (KEYS[action].some((code) => pressed.has(code)) ? 1 : 0);
  return {
    setEnabled(value) {
      enabled = value;
      pressed.clear();
    },
    read: () => ({
      throttle: isDown('throttle'),
      brake: isDown('brake'),
      steer: isDown('left') - isDown('right'),
      handbrake: isDown('handbrake'),
    }),
  };
}
