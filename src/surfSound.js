/**
 * Surffikentän äänet kohinasta ja värähtelijöistä: aallon jylinä, kuohun kohina, laudan sihinä, roiskeet ja lokit.
 * target on kaikkien ympäristön äänten yhteinen säädin (sound.js).
 */
const LEVEL = 0.5; // jylinä ja kuohu yhdessä pysyvät säröttä myös putkessa
const clamp = (value) => Math.min(Math.max(value, 0), 1);
const ramp = (value, low, high) => clamp((value - low) / (high - low));

/** Matalapainotteinen kohina, jonka silmukan sauma ei kuulu. */
function createSurge(context, seconds = 7) {
  const { sampleRate } = context;
  const [count, seam] = [Math.round(sampleRate * seconds), Math.round(sampleRate * 0.5)];
  const buffer = context.createBuffer(1, count, sampleRate);
  const raw = new Float32Array(count + seam);
  let low = 0;
  for (let i = 0; i < raw.length; i++) {
    low += (Math.random() * 2 - 1 - low) * 0.045;
    raw[i] = low * 4.2 + (Math.random() * 2 - 1) * 0.12;
  }
  const data = buffer.getChannelData(0);
  for (let i = 0; i < count; i++) {
    const t = Math.min(i / seam, 1);
    data[i] = i < seam ? raw[i] * Math.sqrt(t) + raw[count + i] * Math.sqrt(1 - t) : raw[i];
  }
  return buffer;
}

export function createSurfSound(context, target, noise) {
  const out = context.createGain();
  out.gain.value = 0;
  out.connect(target);
  const set = (param, value, time = 0.08) => param.setTargetAtTime(value, context.currentTime, time);
  const surge = createSurge(context);
  /** Kohina suodattimen läpi omalla voimakkuudellaan. */
  const layer = (buffer, type, frequency, q, offset) => {
    const [source, filter, gain] = [context.createBufferSource(), context.createBiquadFilter(), context.createGain()];
    source.buffer = buffer;
    source.loop = true;
    Object.assign(filter, { type });
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start(0, offset);
    return { filter, gain };
  };
  const rumble = layer(surge, 'lowpass', 210, 0.6, 0);
  const roar = layer(surge, 'bandpass', 520, 0.45, 2.3);
  const foam = layer(noise, 'bandpass', 2600, 0.4, 0.4);
  const hiss = layer(noise, 'highpass', 3000, 0.5, 1.2);
  const rail = layer(noise, 'bandpass', 1150, 0.7, 0.8);
  let [time, nextCall, flights, fallen, active] = [0, 3, null, false, false];

  function splash(level) {
    const now = context.currentTime;
    for (const [type, from, to, peak, length] of [['bandpass', 1700, 520, 0.8, 0.75], ['lowpass', 260, 90, 1.3, 0.4]]) {
      const [source, filter, gain] = [context.createBufferSource(), context.createBiquadFilter(), context.createGain()];
      source.buffer = noise;
      filter.type = type;
      filter.Q.value = 0.5;
      filter.frequency.setValueAtTime(from, now);
      filter.frequency.exponentialRampToValueAtTime(to, now + length);
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.exponentialRampToValueAtTime(peak * level, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + length);
      source.connect(filter).connect(gain).connect(out);
      source.start(now, Math.random(), length + 0.05);
    }
  }

  /** Lokin huuto: muutama nouseva ja laskeva kirkaisu, viimeiset lyhyempiä. */
  function call() {
    const pan = context.createStereoPanner();
    pan.pan.value = -0.9 + 1.1 * Math.random(); // ranta on vasemmalla
    const [distance, pitch, count] = [0.02 + 0.045 * Math.random(), 0.88 + 0.26 * Math.random(), 2 + Math.floor(Math.random() * 4)];
    const tone = context.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 2100 * pitch;
    tone.Q.value = 1.1;
    tone.connect(pan).connect(out);
    let at = context.currentTime + 0.02;
    for (let n = 0; n < count; n++) {
      const length = (n === 0 ? 0.46 : 0.27) * (0.9 + 0.25 * Math.random());
      const [voice, gain] = [context.createOscillator(), context.createGain()];
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(760 * pitch, at);
      voice.frequency.exponentialRampToValueAtTime(1230 * pitch, at + length * 0.28);
      voice.frequency.exponentialRampToValueAtTime(880 * pitch, at + length);
      gain.gain.setValueAtTime(0.0002, at);
      gain.gain.exponentialRampToValueAtTime(distance, at + 0.05);
      gain.gain.setValueAtTime(distance, at + length * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0002, at + length);
      voice.connect(gain).connect(tone);
      voice.start(at);
      voice.stop(at + length + 0.02);
      at += length + 0.05 + 0.07 * Math.random();
    }
  }

  return {
    setActive(value) {
      if (value === active) return;
      active = value;
      flights = null;
      set(out.gain, active ? LEVEL : 0, 0.1);
    },
    update(surf, dt) {
      time += dt;
      const speed = Math.hypot(surf.speed, surf.sideSpeed);
      const wet = surf.air > 0.02 ? 0 : 1;
      const { tube = 0, fall = 0, gap = 20 } = surf;
      const near = 1 - ramp(Math.abs(gap), 4, 34); // murtumiskohta on lähellä
      const breath = 0.86 + 0.14 * Math.sin(time * 0.71) * Math.sin(time * 0.43 + 1);
      const drowned = fall > 0 ? 1 : 0;
      set(rumble.gain.gain, (0.50 + 0.55 * near + 0.45 * tube) * breath, 0.2);
      set(rumble.filter.frequency, 170 + 90 * near + 110 * tube, 0.2);
      set(roar.gain.gain, (0.13 + 0.34 * near + 0.30 * tube) * breath, 0.2);
      set(foam.gain.gain, (0.012 + 0.055 * near + 0.05 * tube) * (1 - 0.7 * drowned), 0.15);
      const carve = clamp(Math.abs(surf.roll) / 12 + Math.abs(surf.driftAngle) * 0.9) * ramp(speed, 4, 12);
      set(hiss.gain.gain, wet * (1 - drowned) * (0.012 + 0.075 * ramp(speed, 4, 20) ** 1.4 + 0.07 * carve), 0.05);
      set(hiss.filter.frequency, 3400 - 1300 * ramp(speed, 4, 20), 0.1);
      set(rail.gain.gain, wet * (1 - drowned) * (0.02 * ramp(speed, 4, 16) + 0.30 * carve ** 1.3), 0.05);
      set(rail.filter.frequency, 850 + 750 * ramp(speed, 5, 18), 0.1);
      if (flights !== null && surf.flights > flights) splash(0.25 + 0.6 * ramp(surf.landing ?? 0, 1, 9));
      flights = surf.flights;
      if (drowned && !fallen) splash(0.9);
      fallen = drowned > 0;
      if (time > nextCall) {
        if (tube < 0.2) call();
        nextCall = time + 4 + 9 * Math.random();
      }
    },
  };
}
