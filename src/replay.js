import './replay.css';
import { createPlayback } from './recording.js';
import { createReplayCamera } from './replayCamera.js';
import { planShots } from './replayDirector.js';

/** Ajon uusinta tien varren ja auton mukana kulkevista kameroista. handling ja spec ovat ajetun auton tiedot. */
export function createReplay(recording, { track, level, camera, handling, spec }) {
  const playback = createPlayback(recording, handling, spec);
  const view = createReplayCamera(camera, planShots(recording, track, level));
  return {
    vehicle: playback.vehicle,
    engine: playback.engine,
    get braking() {
      return playback.braking;
    },
    get finished() {
      return playback.time >= playback.duration;
    },
    get time() {
      return playback.time;
    },
    advance: (dt) => playback.seek(playback.time + dt),
    aim: () => view.update(playback.vehicle, playback.time),
  };
}

/** Pieni ohje uusinnan alussa: millä sen saa loppumaan. */
export function createReplayHint() {
  const hint = document.createElement('p');
  hint.className = 'replay-hint';
  hint.hidden = true;
  document.body.append(hint);
  return {
    show(usingPad, usingTouch) {
      hint.textContent = usingTouch ? 'Lopeta uusinta napauttamalla' : usingPad ? '○ lopettaa uusinnan' : 'Esc lopettaa uusinnan';
      hint.hidden = false;
    },
    hide() {
      hint.hidden = true;
    },
  };
}
