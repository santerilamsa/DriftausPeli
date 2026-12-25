// Napit ja akselit W3C:n Gamepad-määrittelyn vakiojärjestyksessä (mapping "standard")
const BUTTONS = { cross: 0, circle: 1, square: 2, triangle: 3, l2: 6, r2: 7, options: 9, up: 12, down: 13, left: 14, right: 15 };

const STICK = { dead: 0.1, full: 0.95, softness: 0.5 };
const TRIGGER = { dead: 0.05, full: 0.95, softness: 0.25 };
// Tatti siirtää valikon valintaa vasta selvästi käännettynä ja uudelleen vasta keskellä käytyään.
const STICK_PRESS = 0.6;
const STICK_RELEASE = 0.35;

const RUMBLE_INTERVAL = 0.1; // s
const RUMBLE_DURATION = 160; // ms; tärinä lakkaa itsestään, jos sitä ei uusita
const SLIDE_RUMBLE = 0.22;
const CRASH_RUMBLE = 0.6;

const ramp = (value, low, high) => Math.min(Math.max((value - low) / (high - low), 0), 1);

/** Kuollut alue, jonka reunalta arvo alkaa nollasta. Vaste on loiva alussa ja täysi hieman ennen ääriasentoa. */
export function shapeInput(value, { dead, full, softness }) {
  const t = ramp(Math.abs(value), dead, full);
  return Math.sign(value) * t * (1 - softness + softness * t * t) || 0;
}

/** Tärinän voimakkuus 0…1: hento luisussa, tuntuvampi törmäyksessä. */
export function rumbleOf({ speed, sideSpeed, rearSlide, impact }) {
  const slide = ramp(rearSlide, 0.5, 1) * ramp(Math.hypot(speed, sideSpeed), 3, 12);
  const crash = ramp(impact, 0.8, 12);
  return { weak: Math.max(SLIDE_RUMBLE * slide, 0.5 * CRASH_RUMBLE * crash), strong: CRASH_RUMBLE * crash };
}

function browserPads() {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return []; // sivun käyttöoikeudet estävät ohjaimet
  }
}

/** Mitkä toiminnot ovat pohjassa. Tatti toimii valikossa ristiohjaimen tavoin. */
function heldActions(pad, before) {
  const [x = 0, y = 0] = pad.axes;
  const isDown = (name) => Boolean(pad.buttons[BUTTONS[name]]?.pressed);
  const tilted = (action, value, other) =>
    value > (before.has(action) ? STICK_RELEASE : STICK_PRESS) && (before.has(action) || value > Math.abs(other));
  const held = {
    accept: isDown('cross'),
    back: isDown('circle'),
    reset: isDown('triangle'),
    pause: isDown('options'),
    up: isDown('up') || tilted('up', -y, x),
    down: isDown('down') || tilted('down', y, x),
    left: isDown('left') || tilted('left', -x, y),
    right: isDown('right') || tilted('right', x, y),
  };
  return new Set(Object.keys(held).filter((action) => held[action]));
}

const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, flip: 0 };

/** PS5-ohjain tai muu vakiojärjestystä käyttävä peliohjain. */
export function createGamepad(getPads = browserPads) {
  let active = null; // käytössä oleva ohjain tai null
  let heldBy = new Map(); // ohjaimen numero → pohjassa olevat toiminnot
  let handbrakeBlocked = false;
  let input = IDLE;
  let rumbling = false;
  let sinceRumble = 0;
  let lastStrong = 0;
  let options = { rumble: true, dead: STICK.dead };

  function vibrate(play) {
    const actuator = active?.vibrationActuator;
    if (!actuator) return;
    try {
      play(actuator)?.catch?.(() => {});
    } catch {
      // Selain ei tue tärinää.
    }
  }

  return {
    /**
     * Lukee ohjaimen tilan. Kutsutaan kerran kuvassa.
     * pressed: tässä kuvassa painetut toiminnot, lost: käytössä ollut ohjain irtosi.
     */
    poll() {
      const pads = [...getPads()].filter((pad) => pad?.connected && pad.mapping === 'standard');
      const nextHeld = new Map(pads.map((pad) => [pad.index, heldActions(pad, heldBy.get(pad.index) ?? new Set())]));
      const pressedOn = ({ index }) =>
        new Set([...nextHeld.get(index)].filter((action) => !heldBy.get(index)?.has(action)));

      const previous = active;
      active = pads.find(({ index }) => index === previous?.index) ?? null;
      const lost = Boolean(previous && !active);
      // Toinen ohjain otetaan käyttöön, kun siitä painetaan jotakin eikä nykyinen ole käytössä.
      if (!active || !nextHeld.get(active.index).size) {
        active = pads.find((pad) => pressedOn(pad).size) ?? active ?? pads[0] ?? null;
      }
      const pressed = active ? pressedOn(active) : new Set();
      heldBy = nextHeld;

      if (!active) {
        input = IDLE;
        return { lost, pressed };
      }
      const cross = nextHeld.get(active.index).has('accept');
      if (!cross) handbrakeBlocked = false;
      const trigger = (name) => shapeInput(active.buttons[BUTTONS[name]]?.value ?? 0, TRIGGER);
      input = {
        throttle: trigger('r2'),
        brake: trigger('l2'),
        steer: shapeInput(-(active.axes[0] ?? 0), { ...STICK, dead: options.dead }), // akseli kasvaa oikealle, fysiikka vasemmalle
        handbrake: cross && !handbrakeBlocked ? 1 : 0,
        flip: active.buttons[BUTTONS.square]?.pressed ? 1 : 0,
      };
      return { lost, pressed };
    },

    /** Viimeksi luetut ajosyötteet. */
    read: () => input,

    /** Pohjassa oleva risti ei ole käsijarru ennen kuin se on nostettu. */
    blockHandbrake() {
      handbrakeBlocked = true;
      input = { ...input, handbrake: 0 };
    },

    /** Pelaajan asetukset: tärinä ja tatin kuollut alue ohjauksessa. */
    configure(next) {
      options = next;
      if (!options.rumble) this.stopRumble();
    },

    rumble(vehicle, dt) {
      if (!options.rumble) return;
      const { weak, strong } = rumbleOf(vehicle);
      sinceRumble += dt;
      if (weak < 0.02) return;
      // Törmäys tuntuu heti, muuten tärinä uusitaan harvakseltaan.
      if (rumbling && sinceRumble < RUMBLE_INTERVAL && strong < lastStrong + 0.1) return;
      rumbling = true;
      sinceRumble = 0;
      lastStrong = strong;
      vibrate((actuator) => actuator.playEffect?.('dual-rumble', {
        startDelay: 0, duration: RUMBLE_DURATION, weakMagnitude: weak, strongMagnitude: strong,
      }));
    },

    stopRumble() {
      if (rumbling) vibrate((actuator) => actuator.reset?.());
      rumbling = false;
    },
  };
}
