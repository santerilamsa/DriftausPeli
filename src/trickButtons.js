import { keyName } from './keyBindings.js';

/** Temppujen ohjaimet: näppäintoiminnot (keyBindings.js), ohjaimen nappi ja milloin syöte tarkoittaa temppua. */
const INPUTS = {
  rise: { actions: ['right'], pad: 'Tatti oikealle', when: 'ground', pressed: ({ steer }) => steer < -0.3 },
  flip: { actions: ['flip'], pad: '□', when: 'air', pressed: ({ flip }) => flip > 0.5 },
  spin: { actions: ['left', 'right'], pad: 'Tatti', when: 'air', pressed: ({ steer }) => Math.abs(steer) > 0.2 },
  toe: { actions: ['handbrake'], pad: '✕', when: 'air', pressed: ({ handbrake }) => handbrake > 0.4 },
  heel: { actions: ['brake'], pad: 'L2', when: 'air', pressed: ({ brake }) => brake > 0.4 },
};

/** Napit näytettäväksi: { caps, label, when, pressed }. tricks on lajin lista [syöte, nimi] (rides.js). */
export const trickButtons = (tricks, keys, usingPad) => tricks.map(([input, label]) => {
  const { actions, pad, when, pressed } = INPUTS[input];
  return { caps: usingPad ? [pad] : actions.map((action) => keyName(keys[action].find(Boolean))), label, when, pressed };
});
