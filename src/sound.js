import { createEchoZone } from './echo.js';
import { engineOf } from './engines.js';
import { createSurfSound } from './surfSound.js';

const VOLUME = 0.8;
const ENGINE_LEVEL = 0.6;
const ECHO_LEVEL = 0.4;
const ENGINE_CODE = new URL('./engineVoice.js', import.meta.url);

/** Säätimen asento 0…1 voimakkuudeksi: korva kuulee neliöllisen säädön tasaisena. */
const loudness = (value) => value * value;
const clamp = (value) => Math.min(Math.max(value, 0), 1);
const ramp = (value, low, high) => clamp((value - low) / (high - low));

function createNoise(context, seconds = 2) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Tunnelin kaiku: tiheä heijastusten sarja, joka vaimenee ja tummuu. */
function createEchoResponse(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.round(rate * 0.9), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    let energy = 0;
    for (let n = Math.round(rate * 0.012); n < data.length; n++) {
      const t = n / rate;
      low += (Math.random() * 2 - 1 - low) * (0.12 + 0.5 * Math.exp(-t / 0.12));
      data[n] = low * Math.exp(-t / 0.2) * (1 - t / 0.9);
      energy += data[n] ** 2;
    }
    for (let n = 0; n < data.length; n++) data[n] /= Math.sqrt(energy);
  }
  return buffer;
}

/**
 * Rakentaa pelin äänet annettuun AudioContextiin. Kaikki äänet lasketaan itse, äänitteitä ei ole.
 * Moottori lasketaan äänisäikeessä (engineVoice.js), jonka selain lataa hetken; ready kertoo, milloin se soi.
 */
export function createSoundscape(context, spec = engineOf()) {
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

  // Moottori ja tunnelin kaiku
  const engineGain = gainTo(master, ENGINE_LEVEL);
  const effects = gainTo(master, 1); // renkaat, tuuli ja törmäykset
  const echo = context.createConvolver();
  echo.normalize = false;
  echo.buffer = createEchoResponse(context);
  echo.connect(master);
  const echoSend = gainTo(echo);
  engineGain.connect(echoSend);
  const effectsEcho = gainTo(echoSend, 1);
  let voice = spec.voice ?? engineOf().voice;
  let quiet = !spec.voice; // surffilaudassa ei ole moottoria
  let engineVolume = 1;
  const setEngineGain = () => set(engineGain.gain, quiet ? 0 : ENGINE_LEVEL * loudness(engineVolume), 0.03);
  setEngineGain();
  let motor = null;
  const ready = context.audioWorklet?.addModule(ENGINE_CODE).then(() => {
    motor = new AudioWorkletNode(context, 'engine', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { voice } });
    motor.parameters.get('rpm').value = spec.idle;
    motor.connect(engineGain);
  });

  // Renkaat, tuuli ja reunan raapiminen samasta kohinasta
  const noise = createNoise(context);
  const squeal = gainTo(effects);
  const squealTones = [[860, 24, 5], [1290, 28, 3.2], [2150, 20, 1.4]].map(([frequency, q, level], i) => {
    const tone = filter('bandpass', frequency, q);
    loop(noise, i * 0.6).connect(tone).connect(gainTo(squeal, level));
    return { tone, frequency };
  });
  const scrub = gainTo(effects);
  loop(noise, 0.3).connect(filter('bandpass', 420, 0.8)).connect(scrub);
  squeal.connect(effectsEcho);
  const wind = gainTo(effects);
  const windTone = filter('lowpass', 300);
  loop(noise, 1.1).connect(windTone).connect(wind);
  const scrape = gainTo(effects);
  loop(noise, 1.5).connect(filter('bandpass', 1100, 1.2)).connect(scrape);

  let surf = null;

  let time = 0;
  let lastImpact = 0;
  let nextCrash = 0;
  let muted = false;
  let volume = 1;
  const setMaster = () => set(master.gain, muted ? 0 : VOLUME * loudness(volume), 0.03);

  /** soft on alastulo tai osuma lumeen: pelkkä tömähdys ilman pellin rysähdystä. */
  function crash(strength, soft) {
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
    burst.connect(filter('lowpass', soft ? 420 : 900 + 2600 * level)).connect(envelope(effects, (soft ? 0.55 : 0.9) * level, 0.28));
    burst.start(now, Math.random(), 0.4);
    // Matala tömähdys
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.2);
    thump.connect(envelope(effects, 0.9 * level, 0.3));
    thump.start(now);
    thump.stop(now + 0.35);
  }

  return {
    ready,
    /** Vaihtaa moottorin äänen. Äänisäie häivyttää vanhan pois ja uuden sisään. */
    setEngine(next) {
      quiet = !next.voice;
      setEngineGain();
      if (quiet || next.voice === voice) return;
      voice = next.voice;
      motor?.port.postMessage(voice);
    },
    setMuted(value) {
      muted = value;
      setMaster();
    },
    /** Pelaajan säädöt 0…1: kaikki äänet, moottori sekä renkaat ja ympäristö. Ykkösellä ääni on sellainen kuin se on tehty. */
    setVolumes(next) {
      volume = next.volume;
      setMaster();
      engineVolume = next.engine;
      setEngineGain();
      for (const { gain } of [effects, effectsEcho]) set(gain, loudness(next.effects), 0.03);
    },
    /** enclosed kertoo, kuinka tunnelissa auto on (0…1). Jäällä (icy) renkaat eivät vingu vaan rahisevat lumessa, ja soralla (gravel) rahina on kovempaa ja kuuluu aina. Vedessä (water) soivat vain meri, lauta ja tuuli. */
    update(vehicle, engine, dt, enclosed = 0, icy = false, gravel = false, water = false) {
      time += dt;
      if (water) surf ??= createSurfSound(context, effects, noise);
      surf?.setActive(water);
      if (water) surf.update(vehicle, dt);
      const { rpm, load, cut } = engine;
      const speed = Math.hypot(vehicle.speed, vehicle.sideSpeed);

      if (motor) {
        set(motor.parameters.get('rpm'), rpm, 0.02);
        set(motor.parameters.get('load'), load, 0.012);
        set(motor.parameters.get('cut'), cut, 0.004);
      }
      set(echoSend.gain, ECHO_LEVEL * enclosed, 0.08);

      const slide = Math.max(vehicle.rearSlide, vehicle.frontSlide);
      const amount = water ? 0 : ramp(slide, 0.15, 0.9) * ramp(speed, 2, 10);
      set(squeal.gain, (gravel ? 0 : icy ? 0.025 : 0.46) * amount, 0.06);
      set(scrub.gain, gravel ? 0.55 * amount + 0.24 * ramp(speed, 2, 22) : icy ? 0.42 * amount + 0.1 * ramp(speed, 3, 25) : 0.3 * amount, 0.06);
      const wobble = 1 + 0.035 * Math.sin(time * 7.3) + 0.025 * Math.sin(time * 17.9);
      const pitch = (0.86 + 0.2 * ramp(speed, 5, 30)) * wobble;
      for (const { tone, frequency } of squealTones) set(tone.frequency, frequency * pitch, 0.03);

      const airflow = ramp(speed, 5, 50);
      set(wind.gain, 0.32 * airflow ** 1.5, 0.15);
      set(windTone.frequency, 250 + 900 * airflow, 0.15);

      const ploughing = ramp(vehicle.plough?.depth ?? 0, 0, 0.7);
      set(scrape.gain, Math.max(0.5 * ramp(vehicle.impact, 0.05, 1.2), 0.32 * ploughing, gravel ? 0.1 + 0.2 * amount : 0) * ramp(speed, 3, 20), 0.03);
      if (!water && vehicle.impact > lastImpact + 0.8 && time > nextCrash) {
        crash(vehicle.impact, vehicle.air !== undefined);
        nextCrash = time + 0.12;
      }
      lastImpact = vehicle.impact;
    },
  };
}

/** Pelin äänet. */
export function createSound() {
  let context = null;
  let soundscape = null;
  let muted = false;
  let playing = false;
  let volumes = { volume: 1, engine: 1, effects: 1 };
  let spec = engineOf();
  let zone = null;
  let [icy, gravel, water] = [false, false, false];

  /** Selain sallii äänen vasta, kun pelaaja on painanut jotakin. */
  function refresh() {
    if (playing && !context) {
      context = new AudioContext();
      soundscape = createSoundscape(context, spec);
      // Peli toimii ilman moottorin ääntäkin, jos selain ei saa sitä ladattua.
      soundscape.ready?.catch((error) => console.warn('Moottorin ääni ei latautunut', error));
      soundscape.setMuted(muted);
      soundscape.setVolumes(volumes);
    }
    if (!context) return;
    if (playing && !document.hidden) context.resume();
    else context.suspend();
  }
  document.addEventListener('visibilitychange', refresh);
  // Ohjaimen nappi ei välttämättä riitä selaimelle, jolloin äänet alkavat ensimmäisestä näppäimestä tai napautuksesta. Kosketus kelpaa vasta sormen noustessa.
  for (const type of ['keydown', 'pointerdown', 'pointerup']) {
    window.addEventListener(type, () => {
      if (playing && context && context.state !== 'running') refresh(); // iPhonessa tila voi olla myös interrupted
    });
  }

  return {
    /** Äänet kuuluvat vain ajaessa, eivät valikoissa. */
    setPlaying(value) {
      playing = value;
      refresh();
    },
    /** Moottorin tiedot tiedostosta engines.js. */
    setEngine(next) {
      spec = next;
      soundscape?.setEngine(spec);
    },
    /** Kentän vaihtuessa: tunnelit, joissa ääni kaikuu. */
    setTrack(track, level) {
      zone = createEchoZone(track, level);
      [icy, gravel, water] = [level.ice || level.fell, level.quarry || level.moto, level.surf].map(Boolean);
    },
    /** Pelaajan säädöt (settings.js). */
    setVolumes(next) {
      volumes = next;
      soundscape?.setVolumes(volumes);
    },
    toggleMute() {
      muted = !muted;
      soundscape?.setMuted(muted);
    },
    update(vehicle, engine, dt) {
      if (context?.state === 'running') soundscape.update(vehicle, engine, dt, water ? 0.6 * vehicle.tube : zone?.at(vehicle), icy, gravel, water);
      else if (navigator.userActivation?.hasBeenActive) refresh();
    },
  };
}
