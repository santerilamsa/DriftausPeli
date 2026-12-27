import { createGamepad } from './gamepad.js';
import { DEFAULT_KEYS } from './keyBindings.js';
import { isTyping } from './typing.js';

const STEER_RATE = [14, 9]; // ohjausliikkeen nopeus hiljaa ja kovaa ajettaessa (1/s)
const STEER_RETURN = 1.5; // palautus ja puolenvaihto ovat nopeampia kuin kääntäminen
const HELD = ['throttle', 'brake', 'left', 'right', 'handbrake', 'flip']; // muut näppäimet toimivat painalluksesta

/** Näppäin on joko ylhäällä tai pohjassa, joten ohjaus liukuu kohti sitä. Fysiikka saa valmiin arvon -1…1. */
export function smoothSteering(current, key, { speed, handling }, dt) {
  const [slow, fast] = STEER_RATE;
  const t = Math.min(Math.max((speed - 5) / 25, 0), 1);
  const returning = key * current <= 0 ? STEER_RETURN : 1;
  const rate = (slow + (fast - slow) * t * t * (3 - 2 * t)) * handling.steering * returning;
  return current + (key - current) * (1 - Math.exp(-rate * dt));
}

const DRIVING_ACTIONS = ['pause', 'reset'];
const NO_TOUCH = { read: () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, flip: 0, steering: false }), clear() {} };
const MENU_ACTIONS = ['accept', 'back', 'pause', 'up', 'down', 'left', 'right'];

/**
 * Näppäimistö ja peliohjain rinnakkain. onReset kutsutaan alkuun-näppäimestä ja kolmiosta, onMute äänet pois -näppäimestä,
 * onPause Escistä ja Optionsista, onMenu ohjaimen valikkotoiminnoista ja onPadLost ohjaimen irrotessa.
 * touch on kosketusohjaus (touchControls.js), ja handheld kertoo, aloitetaanko sillä.
 */
export function createControls({ onReset, onMute, onPause, onMenu, onPadLost }, pad = createGamepad(), touch = NO_TOUCH, handheld = false) {
  const pressed = new Set();
  let enabled = false;
  let keys = DEFAULT_KEYS;
  let steer = 0;
  let device = handheld ? 'touch' : 'keys'; // viimeksi käytetty: 'keys', 'pad' tai 'touch'
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTyping(event)) {
      if (device === 'pad') device = 'keys'; // puhelimen ruutunäppäimistö ei vaihda kosketusta näppäimiin
      return;
    }
    device = 'keys';
    if (!event.repeat) {
      if (event.code === 'Escape') onPause();
      if (keys.mute.includes(event.code)) onMute();
      if (keys.reset.includes(event.code) && enabled) onReset();
    }
    // Valikossa näppäimet kuuluvat valikolle.
    if (!enabled) return;
    if (!HELD.some((action) => keys[action].includes(event.code))) return;
    event.preventDefault();
    pressed.add(event.code);
  });
  window.addEventListener('pointerdown', ({ pointerType }) => {
    if (pointerType === 'touch') device = 'touch';
  }, true);
  window.addEventListener('keyup', (event) => pressed.delete(event.code));
  // Näppäin ei saa jäädä pohjaan, kun ikkuna vaihtuu.
  window.addEventListener('blur', () => pressed.clear());

  const isDown = (action) => (keys[action].some((code) => pressed.has(code)) ? 1 : 0);
  return {
    setEnabled(value) {
      enabled = value;
      pressed.clear();
      steer = 0;
      touch.clear();
      pad.blockHandbrake();
      if (!enabled) pad.stopRumble();
    },
    usingPad: () => device === 'pad',
    usingTouch: () => device === 'touch',
    /** Pelaajan näppäimet (keyBindings.js) ja ohjaimen asetukset. */
    configure({ keys: chosen, rumble, deadZone }) {
      keys = chosen;
      pressed.clear();
      pad.configure({ rumble, dead: deadZone });
    },
    /** Lukee peliohjaimen. Kutsutaan kerran kuvassa myös valikoissa. */
    poll() {
      const { lost, pressed: actions } = pad.poll();
      if (actions.size || Object.values(pad.read()).some(Boolean)) device = 'pad';
      if (lost) {
        device = handheld ? 'touch' : 'keys';
        onPadLost();
        return;
      }
      // Yksi toiminto kuvassa: se voi vaihtaa tilaa, eikä toinen saa osua väärään tilaan.
      const action = (enabled ? DRIVING_ACTIONS : MENU_ACTIONS).find((name) => actions.has(name));
      if (action === 'pause') onPause();
      else if (action === 'reset') onReset();
      else if (action) onMenu(action);
    },
    read(vehicle, dt) {
      steer = smoothSteering(steer, isDown('left') - isDown('right'), vehicle, dt);
      const analog = pad.read();
      const finger = touch.read();
      // Sormi ohjaa portaattomasti kuten tatti. Kun se nousee, pyörät suoristuvat pehmeästi.
      if (finger.steering) steer = finger.steer;
      return {
        throttle: Math.max(isDown('throttle'), analog.throttle, finger.throttle),
        brake: Math.max(isDown('brake'), analog.brake, finger.brake),
        // Tatti on jo portaaton, joten sitä ei pehmennetä.
        steer: analog.steer || steer,
        handbrake: Math.max(isDown('handbrake'), analog.handbrake, finger.handbrake),
        flip: Math.max(isDown('flip'), analog.flip ?? 0, finger.flip),
      };
    },
    /** Tärinä vain sille, joka ajaa ohjaimella. */
    rumble(vehicle, dt) {
      if (device === 'pad') pad.rumble(vehicle, dt);
      else pad.stopRumble();
    },
  };
}
