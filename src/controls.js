const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
};
const USED = new Set(Object.values(KEYS).flat());

/** Näppäimistöohjaus. onKey kutsutaan jokaisesta painalluksesta, onReset R:stä ja onMute M:stä. */
export function createControls({ onKey, onReset, onMute }) {
  const pressed = new Set();
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    onKey();
    if (event.code === 'KeyR' && !event.repeat) onReset();
    if (event.code === 'KeyM' && !event.repeat) onMute();
    if (!USED.has(event.code)) return;
    event.preventDefault();
    pressed.add(event.code);
  });
  window.addEventListener('keyup', (event) => pressed.delete(event.code));
  // Näppäin ei saa jäädä pohjaan, kun ikkuna vaihtuu.
  window.addEventListener('blur', () => pressed.clear());

  const isDown = (action) => (KEYS[action].some((code) => pressed.has(code)) ? 1 : 0);
  return {
    read: () => ({
      throttle: isDown('throttle'),
      brake: isDown('brake'),
      steer: isDown('left') - isDown('right'),
      handbrake: isDown('handbrake'),
    }),
  };
}
