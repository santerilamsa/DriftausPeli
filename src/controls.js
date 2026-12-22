const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
};
const STEER_RATE = [14, 9]; // ohjausliikkeen nopeus hiljaa ja kovaa ajettaessa (1/s)
const STEER_RETURN = 1.5; // palautus ja puolenvaihto ovat nopeampia kuin kääntäminen
const USED = new Set(Object.values(KEYS).flat());

/** Näppäin on joko ylhäällä tai pohjassa, joten ohjaus liukuu kohti sitä. Fysiikka saa valmiin arvon -1…1. */
export function smoothSteering(current, key, { speed, handling }, dt) {
  const [slow, fast] = STEER_RATE;
  const t = Math.min(Math.max((speed - 5) / 25, 0), 1);
  const returning = key * current <= 0 ? STEER_RETURN : 1;
  const rate = (slow + (fast - slow) * t * t * (3 - 2 * t)) * handling.steering * returning;
  return current + (key - current) * (1 - Math.exp(-rate * dt));
}

/** Näppäimistöohjaus. onReset kutsutaan R:stä, onMute M:stä ja onPause Escistä. */
export function createControls({ onReset, onMute, onPause }) {
  const pressed = new Set();
  let enabled = false;
  let steer = 0;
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
      steer = 0;
    },
    read(vehicle, dt) {
      steer = smoothSteering(steer, isDown('left') - isDown('right'), vehicle, dt);
      return { throttle: isDown('throttle'), brake: isDown('brake'), steer, handbrake: isDown('handbrake') };
    },
  };
}
