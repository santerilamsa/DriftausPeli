import { MAX_RPM } from './drivetrain.js';

const VOLUME = 0.8;
const ENGINE_LOOPS = [1500, 3400, 6400]; // kierrosluvut, joille moottorin ääni lasketaan valmiiksi
const CYCLES = 24; // moottorin työkiertoja yhdessä silmukassa

const clamp = (value) => Math.min(Math.max(value, 0), 1);
const ramp = (value, low, high) => clamp((value - low) / (high - low));

/** Rivikuutosen pakoääni: sarja sytytyksiä, joista jokainen soittaa pakoputken resonansseja. */
function createEngineLoop(context, rpm) {
  const rate = context.sampleRate;
  const length = Math.round((CYCLES * 120 * rate) / rpm);
  const buffer = context.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const firings = CYCLES * 6;
  const tones = [[82, 1, 0.022], [168, 0.7, 0.016], [345, 0.42, 0.01], [720, 0.2, 0.006], [1450, 0.09, 0.004]];

  for (let i = 0; i < firings; i++) {
    const start = Math.round((i / firings) * length);
    // Sylinterit eivät ole aivan samanlaisia: siitä tulee moottorin murina.
    const strength = (1 + 0.16 * Math.sin((i % 6) * 2.3)) * (0.92 + Math.random() * 0.16);
    const tail = Math.min(Math.round(rate * 0.09), length);
    for (let n = 0; n < tail; n++) {
      const t = n / rate;
      let sample = (Math.random() * 2 - 1) * 0.35 * Math.exp(-t / 0.003);
      for (const [frequency, gain, decay] of tones) {
        sample += gain * Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t / decay);
      }
      data[(start + n) % length] += sample * strength;
    }
  }

  let sum = 0;
  let energy = 0;
  for (const sample of data) sum += sample;
  for (let n = 0; n < length; n++) {
    data[n] -= sum / length;
    energy += data[n] ** 2;
  }
  const scale = 0.22 / Math.sqrt(energy / length);
  for (let n = 0; n < length; n++) data[n] *= scale;
  return buffer;
}

function createNoise(context, seconds = 2) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Pehmeä särö, joka tekee moottorista karheamman kuormalla. */
function createDrive(context) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / 511.5) - 1) * 2.2);
  const shaper = context.createWaveShaper();
  shaper.curve = curve;
  return shaper;
}

/** Rakentaa pelin äänet annettuun AudioContextiin. Kaikki äänet lasketaan itse, tiedostoja ei ole. */
export function createSoundscape(context) {
  const master = context.createGain();
  master.gain.value = VOLUME;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 8;
  master.connect(limiter).connect(context.destination);

  const gainTo = (target, value = 0) => {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(target);
    return node;
  };
  const filter = (type, frequency, q = 0.7) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const loop = (buffer, offset = 0) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(0, offset);
    return source;
  };
  const set = (param, value, time = 0.04) => param.setTargetAtTime(value, context.currentTime, time);

  // Moottori
  const engineGain = gainTo(master);
  const engineTone = filter('lowpass', 600, 0.9);
  const engineDrive = createDrive(context);
  engineTone.connect(engineDrive).connect(engineGain);
  const loops = ENGINE_LOOPS.map((rpm) => {
    const source = loop(createEngineLoop(context, rpm));
    const gain = gainTo(engineTone);
    source.connect(gain);
    return { rpm, source, gain };
  });

  // Renkaat, tuuli ja kaiteen raapiminen samasta kohinasta
  const noise = createNoise(context);
  const squeal = gainTo(master);
  const squealTones = [[860, 24, 5], [1290, 28, 3.2], [2150, 20, 1.4]].map(([frequency, q, level], i) => {
    const tone = filter('bandpass', frequency, q);
    loop(noise, i * 0.6).connect(tone).connect(gainTo(squeal, level));
    return { tone, frequency };
  });
  const scrub = gainTo(master);
  loop(noise, 0.3).connect(filter('bandpass', 420, 0.8)).connect(scrub);
  const wind = gainTo(master);
  const windTone = filter('lowpass', 300);
  loop(noise, 1.1).connect(windTone).connect(wind);
  const scrape = gainTo(master);
  loop(noise, 1.5).connect(filter('bandpass', 2600, 3)).connect(scrape);

  let time = 0;
  let lastImpact = 0;
  let nextCrash = 0;

  function crash(strength) {
    const now = context.currentTime;
    const level = 0.25 + 0.75 * ramp(strength, 1, 14);
    const envelope = (target, peak, decay) => {
      const node = gainTo(target, 0);
      node.gain.setValueAtTime(peak, now);
      node.gain.exponentialRampToValueAtTime(0.0005, now + decay);
      return node;
    };

    // Pellin rysähdys
    const burst = context.createBufferSource();
    burst.buffer = noise;
    burst.connect(filter('lowpass', 900 + 2600 * level)).connect(envelope(master, 0.9 * level, 0.28));
    burst.start(now, Math.random(), 0.4);
    // Matala tömähdys
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.2);
    thump.connect(envelope(master, 0.9 * level, 0.3));
    thump.start(now);
    thump.stop(now + 0.35);
    // Kaiteen helinä
    for (const [frequency, decay] of [[510, 0.5], [1130, 0.38], [1870, 0.25]]) {
      const ring = context.createOscillator();
      ring.frequency.value = frequency * (0.97 + Math.random() * 0.06);
      ring.connect(envelope(master, 0.09 * level, decay));
      ring.start(now);
      ring.stop(now + decay + 0.05);
    }
  }

  return {
    setMuted(muted) {
      set(master.gain, muted ? 0 : VOLUME, 0.03);
    },
    update(vehicle, engine, dt) {
      time += dt;
      const { rpm, load } = engine;
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);

      // Ristihäivytys lähimpien moottorisilmukoiden välillä
      loops.forEach(({ rpm: base, source, gain }, i) => {
        const below = ENGINE_LOOPS[i - 1];
        const above = ENGINE_LOOPS[i + 1];
        let weight = 1;
        if (rpm < base && below) weight = ramp(rpm, below, base);
        if (rpm > base && above) weight = 1 - ramp(rpm, base, above);
        set(gain.gain, Math.sin((weight * Math.PI) / 2), 0.03);
        set(source.playbackRate, rpm / base, 0.02);
      });
      const revs = rpm / MAX_RPM;
      set(engineTone.frequency, 350 + 900 * revs + load * (700 + 3200 * revs));
      set(engineGain.gain, 0.27 + 0.12 * revs + 0.24 * load);

      const slide = Math.max(vehicle.rearSlide, vehicle.frontSlide);
      const amount = ramp(slide, 0.15, 0.9) * ramp(speed, 2, 10);
      set(squeal.gain, 0.46 * amount, 0.06);
      set(scrub.gain, 0.3 * amount, 0.06);
      const wobble = 1 + 0.035 * Math.sin(time * 7.3) + 0.025 * Math.sin(time * 17.9);
      const pitch = (0.86 + 0.2 * ramp(speed, 5, 30)) * wobble;
      for (const { tone, frequency } of squealTones) set(tone.frequency, frequency * pitch, 0.03);

      const airflow = ramp(speed, 5, 50);
      set(wind.gain, 0.32 * airflow ** 1.5, 0.15);
      set(windTone.frequency, 250 + 900 * airflow, 0.15);

      set(scrape.gain, 0.5 * ramp(vehicle.impact, 0.05, 1.2) * ramp(speed, 3, 20), 0.03);
      if (vehicle.impact > lastImpact + 0.8 && time > nextCrash) {
        crash(vehicle.impact);
        nextCrash = time + 0.12;
      }
      lastImpact = vehicle.impact;
    },
  };
}

/** Pelin äänet. Selain sallii äänen vasta pelaajan ensimmäisestä painalluksesta, joten start kutsutaan siitä. */
export function createSound() {
  let context = null;
  let soundscape = null;
  let muted = false;
  let playing = false;

  /** Selain sallii äänen vasta, kun pelaaja on painanut jotakin. */
  function refresh() {
    if (playing && !context) {
      context = new AudioContext();
      soundscape = createSoundscape(context);
      soundscape.setMuted(muted);
    }
    if (!context) return;
    if (playing && !document.hidden) context.resume();
    else context.suspend();
  }
  document.addEventListener('visibilitychange', refresh);

  return {
    /** Äänet kuuluvat vain ajaessa, eivät valikoissa. */
    setPlaying(value) {
      playing = value;
      refresh();
    },
    toggleMute() {
      muted = !muted;
      soundscape?.setMuted(muted);
    },
    update(vehicle, engine, dt) {
      if (context?.state === 'running') soundscape.update(vehicle, engine, dt);
    },
  };
}
