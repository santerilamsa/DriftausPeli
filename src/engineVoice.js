/**
 * Moottorin ääni laskettuna sytytys kerrallaan. Tiedosto ladataan sellaisenaan selaimen äänisäikeeseen
 * (AudioWorklet), joten se ei kuormita peliä eikä saa tuoda muita tiedostoja.
 *
 * Jokainen sytytys on painepulssi, joka kulkee pakosarjan ja pakoputken läpi. Putket ovat viiveitä, joiden avoin
 * pää heijastaa pulssin takaisin: siitä syntyvät resonanssit, jotka pysyvät paikallaan kierrosten noustessa.
 *
 * Äänen luonne (voice tiedostossa engines.js):
 *   order, revs          sytytysjärjestys ja kuinka monta kierrosta se kestää
 *   banks, bankDelay     pakosarjan haara sylintereittäin ja haarojen matkaero (s): murina sytytysten alla
 *   uneven, jitter       sylinterien pysyvä ero ja sytytysten satunnainen vaihtelu
 *   lump                 tyhjäkäynnin katkonaisuus 0…1
 *   attack, decay, grit  pulssin nousu ja lasku (s) ja virtauksen kohina
 *   pipe, header         putken edestakainen viive (s), heijastus ja vaimennus (Hz)
 *   tone                 kirkkaus kaasu kiinni ja auki (Hz), bassoraja (Hz) ja särö
 *   formants             korin ja vaimentimen korostukset [Hz, Q, dB]
 *   intake, clatter      imuääni ja venttiilikoneiston naputus
 *   turbo, release       ahtimen heräämiskierrokset, viive, vihellys ja päästöääni
 *   pops                 pauke kaasun nostossa: alaraja kierroksina, kertoja sekunnissa ja voimakkuus
 */
const TAU = 2 * Math.PI;
const LEVEL = 0.3; // pakoäänen tehollisarvo ennen säröä
const clamp = (value) => Math.min(Math.max(value, 0), 1);
/** Sytytyksen voima kaasun mukaan. */
const strokeOf = (load) => 0.35 + 0.65 * load ** 0.8;

class Filter {
  constructor(rate) {
    this.rate = rate;
    this.b0 = this.b1 = this.b2 = this.a1 = this.a2 = 0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }

  set(type, frequency, q, gain = 0) {
    const w = (TAU * Math.min(frequency, this.rate * 0.45)) / this.rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    let b0;
    let b1;
    let b2;
    let a0 = 1 + alpha;
    let a2 = 1 - alpha;
    if (type === 'lowpass') {
      b1 = 1 - cos;
      b0 = b2 = b1 / 2;
    } else if (type === 'highpass') {
      b1 = -(1 + cos);
      b0 = b2 = -b1 / 2;
    } else if (type === 'bandpass') {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    } else {
      const a = 10 ** (gain / 40);
      b0 = 1 + alpha * a;
      b1 = -2 * cos;
      b2 = 1 - alpha * a;
      a0 = 1 + alpha / a;
      a2 = 1 - alpha / a;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = a2 / a0;
    return this;
  }

  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Putki, jonka avoin pää heijastaa paineaallon takaisin vastakkaismerkkisenä. */
class Pipe {
  constructor(rate, { delay, feedback, damping = 4500 }) {
    this.size = Math.max(Math.round(delay * rate), 1);
    this.data = new Float32Array(this.size);
    this.at = 0;
    this.feedback = feedback;
    this.smooth = 1 - Math.exp((-TAU * damping) / rate);
    this.low = 0;
  }

  run(x) {
    this.low += (this.data[this.at] - this.low) * this.smooth;
    const y = x - this.feedback * this.low;
    this.data[this.at] = y;
    if (++this.at === this.size) this.at = 0;
    return y;
  }
}

export class EngineVoice {
  constructor(rate, voice, seed = 1) {
    this.rate = rate;
    this.voice = voice;
    this.seed = seed | 1;
    this.angle = 0; // kierroksia edellisestä sytytyksestä
    this.firing = 0;
    const { order, revs, uneven, bankDelay, pipe, header, formants, tone, clatter } = voice;
    this.step = revs / order.length;
    this.strengths = order.map((cylinder) => 1 + uneven * Math.sin(cylinder * 2.4 + 0.6));
    // Kummankin haaran pulssi on kahden eksponentin erotus: jyrkkä nousu ja loiveneva lasku.
    this.slow = [0, 0];
    this.fast = [0, 0];
    this.late = new Float32Array(Math.max(Math.round(bankDelay * rate), 1));
    this.lateAt = 0;
    this.headers = [new Pipe(rate, header), new Pipe(rate, { ...header, delay: header.delay * 1.13 })];
    this.pipe = new Pipe(rate, pipe);
    this.muffler = [new Filter(rate), new Filter(rate)];
    this.formants = formants.map(([frequency, q, gain]) => new Filter(rate).set('peak', frequency, q, gain));
    this.bass = new Filter(rate).set('highpass', tone.bass, 0.55);
    this.intake = new Filter(rate).set('bandpass', voice.intake.frequency, voice.intake.q);
    this.intakeHigh = new Filter(rate).set('bandpass', voice.intake.frequency * 2.7, voice.intake.q);
    this.clatter = new Filter(rate).set('bandpass', clatter.frequency, 2.2);
    this.tick = 0;
    this.hiss = new Filter(rate);
    this.release = new Filter(rate);
    this.levels = null;
    this.heard = 0;
    this.energy = 0.01; // pakoäänen teho, jonka mukaan voimakkuus tasataan
    this.smooth = 0; // pehmennetty kohina
    this.boost = 0;
    this.shaft = 0;
    this.whistle = [0, 0];
    this.drift = 0;
    this.vented = 0; // päästöäänen voima
    this.flutter = 0;
    this.lastLoad = 0;
    this.lift = 0; // kuinka äskettäin kaasu nostettiin kierroksilla
    this.pop = 0;
    this.lull = 0;
    this.rpm = 900;
    this.load = 0;
    this.cut = 0;
  }

  random() {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s;
    return s / 2147483648;
  }

  /** Yhden sytytyksen voimakkuus. */
  strike(load, low) {
    const { voice } = this;
    const i = this.firing;
    this.firing = (i + 1) % voice.order.length;
    const noise = this.random();
    let strength = this.strengths[i] * (1 + voice.jitter * noise * (1 + 1.5 * low));
    // Tyhjäkäynnillä seos palaa epätasaisesti: heikkoja sytytyksiä tulee ryppäinä.
    const lump = voice.lump * low;
    if (this.lull > 0) {
      this.lull--;
      strength *= 1 - 0.85 * lump;
    } else if (lump > 0.02 && (noise + 1) / 2 < 0.34 * lump) {
      this.lull = 1 + ((this.random() + 1) | 0);
      strength *= 1 + 0.5 * lump;
    }
    return strength * strokeOf(load) * (1 - 0.94 * this.cut);
  }

  /** Laskee äänen taulukkoon out. Kierrokset ja kaasu liukuvat edellisistä arvoista uusiin. */
  render(out, rpm, load, cut = 0) {
    const { rate, voice, slow, fast, headers, late } = this;
    const { attack, decay, grit, tone, turbo, release, pops, order, banks } = voice;
    const count = out.length;
    const seconds = count / rate;
    const revs = rpm / 8000;
    const low = clamp(1 - (rpm - 700) / 1500) * (1 - load);
    this.cut = cut;

    // Ahdin: paine seuraa kaasua viiveellä, ja akseli jää pyörimään sen jälkeen.
    const wanted = load * clamp((rpm - turbo.from) / (turbo.full - turbo.from));
    this.boost += (wanted - this.boost) * (1 - Math.exp(-seconds / (wanted > this.boost ? turbo.up : 0.12)));
    const spin = 0.22 * clamp(revs) + 0.78 * this.boost;
    this.shaft += (spin - this.shaft) * (1 - Math.exp(-seconds / (spin > this.shaft ? 0.12 : 0.45)));
    if (load < this.lastLoad - 0.25) {
      if (this.boost > 0.3 && this.vented < 0.15) {
        this.vented = this.boost;
        this.flutter = 0;
        this.boost *= 0.35;
      }
      if (rpm > pops.from) this.lift = 1;
      this.lastLoad = load;
    }
    this.lastLoad += (load - this.lastLoad) * (1 - Math.exp(-seconds / (load > this.lastLoad ? 0.02 : 0.25)));
    this.lift *= load > 0.5 ? 0.9 : Math.exp(-seconds / 0.55);
    const popChance = pops.rate * this.lift * seconds;
    if (this.lift > 0.08 && (this.random() + 1) / 2 < popChance) this.pop = pops.level * (0.55 + 0.45 * this.random());

    const open = tone.closed + (tone.open - tone.closed) * load * clamp(0.35 + 0.65 * revs) + 900 * revs;
    this.muffler[0].set('lowpass', open, 0.54);
    this.muffler[1].set('lowpass', open * 1.15, 1.1);
    const vent = this.vented / Math.max(this.boost, 1);
    this.release.set('bandpass', release.to + (release.from - release.to) * clamp(vent), 0.9);
    const whine = turbo.whistle[0] + (turbo.whistle[1] - turbo.whistle[0]) * this.shaft;
    this.hiss.set('bandpass', Math.min(whine * 1.1, 9000), 0.8);

    const length = decay * (0.45 + 0.55 * Math.min(2600 / rpm, 1.6));
    const slowKeep = Math.exp(-1 / (length * rate));
    const fastKeep = Math.exp(-1 / (attack * rate));
    const smoothing = 1 - Math.exp((-TAU * 3200) / rate);
    const ventKeep = Math.exp(-1 / (release.decay * rate));
    const popKeep = Math.exp(-1 / (0.009 * rate));
    const tickKeep = Math.exp(-1 / (0.0011 * rate));
    const whistleLevel = turbo.level * this.shaft ** 2.2;
    const hissLevel = turbo.hiss * this.shaft ** 2 * (0.35 + 0.65 * load);
    const tickLevel = voice.clatter.level * (1.8 + 2.4 * revs);
    const volume = voice.level * 0.5;
    // Pulssit limittyvät kierrosten noustessa, joten yksittäinen pulssi pienenee hieman.
    const pulse = 1.5 / (0.72 + 0.9 * revs);
    const step = 1 / count;

    // Silmukan arvot pidetään paikallisina muuttujina: se on selaimelle selvästi nopeampaa.
    const { pipe, bass, formants, intake, intakeHigh, clatter, hiss, muffler: [soft, sharp] } = this;
    const strokes = this.step;
    // Tasaus: putkien resonanssit eivät saa muuttaa voimakkuutta kierrosten mukana, eivätkä autot olla erivahvuisia.
    // Tasot liukuvat edellisen palan arvoista uusiin, jottei ääni rapise.
    const push = strokeOf(load);
    const levels = [
      Math.min(LEVEL / Math.sqrt(this.energy), 40) * (tone.drive / push),
      0.4 + 0.12 * revs + 0.48 * load ** 0.8,
      voice.intake.level * (0.12 + 0.88 * load),
    ];
    let [drive, loudness, intakeLevel] = this.levels ?? levels;
    const [driveStep, loudnessStep, intakeStep] = levels.map((level, i) => (level - (this.levels ?? levels)[i]) * step);
    this.levels = levels;
    const hearing = 1 - Math.exp((-TAU * 300) / rate);
    let { heard } = this;
    let energy = 0;
    const hum = TAU * (whine / rate);
    const flutterStep = ((release.flutter * (0.55 + 0.45 * vent)) / rate) * TAU;
    const venting = this.vented > 0.002;
    let { rpm: speed, load: gas, angle, tick, smooth, drift, vented, flutter, pop, seed, lateAt } = this;
    let [slow0, slow1] = slow;
    let [fast0, fast1] = fast;
    let [whistle0, whistle1] = this.whistle;

    for (let n = 0; n < count; n++) {
      drive += driveStep;
      loudness += loudnessStep;
      intakeLevel += intakeStep;
      speed += (rpm - speed) * step * 2;
      gas += (load - gas) * step * 2;
      const turn = speed / (60 * rate);
      angle += turn;
      if (angle >= strokes) {
        angle -= strokes;
        const bank = banks[this.firing];
        const strength = pulse * this.strike(gas, low);
        const since = angle / turn; // näytteitä sytytyksestä
        const slowPart = strength * slowKeep ** since;
        const fastPart = strength * fastKeep ** since;
        if (bank === 0) {
          slow0 += slowPart;
          fast0 += fastPart;
        } else {
          slow1 += slowPart;
          fast1 += fastPart;
        }
        tick = 1 + 0.5 * this.random();
      }
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const noise = seed / 2147483648;
      smooth += (noise - smooth) * smoothing;
      const first = slow0 - fast0;
      const second = slow1 - fast1;
      slow0 *= slowKeep;
      slow1 *= slowKeep;
      fast0 *= fastKeep;
      fast1 *= fastKeep;

      // Pakoääni: haarat, yhteinen putki, vaimennin ja kori
      let burst = 0;
      if (pop > 0.001) {
        burst = pop * (0.9 + 2.2 * smooth);
        pop *= popKeep;
      }
      const flow = 1 + grit * 2.4 * smooth;
      const branch = headers[1].run(second * flow);
      const delayed = late[lateAt];
      late[lateAt] = branch;
      if (++lateAt === late.length) lateAt = 0;
      let sound = sharp.run(soft.run(pipe.run(headers[0].run(first * flow) + delayed + burst)));
      for (let i = 0; i < formants.length; i++) sound = formants[i].run(sound);
      // Pehmeä särö, joka lähestyy rajaa ±1
      sound = bass.run(sound);
      heard += (sound - heard) * hearing;
      const treble = sound - 0.6 * heard;
      energy += treble * treble;
      const x = Math.min(Math.max(sound * drive, -3), 3);
      sound = ((x * (27 + x * x)) / (27 + 9 * x * x)) * loudness;

      // Imuääni: sama rytmi, mutta pehmeämpi ja kohisevampi
      const suck = (first + second) * (0.7 + 1.5 * smooth) * intakeLevel;
      sound += intake.run(suck) + 0.35 * intakeHigh.run(suck);

      // Venttiilikoneisto
      sound += clatter.run(tick * noise) * tickLevel;
      tick *= tickKeep;

      // Ahtimen vihellys ja suhina
      drift += (noise - drift) * 0.0006;
      const bend = hum * (1 + 0.5 * drift);
      whistle0 += bend;
      whistle1 += bend * 1.013;
      if (whistle0 > TAU) whistle0 -= TAU;
      if (whistle1 > TAU) whistle1 -= TAU;
      if (whistleLevel > 0.0001) sound += whistleLevel * (Math.sin(whistle0) + 0.6 * Math.sin(whistle1));
      sound += hissLevel * hiss.run(noise);

      // Päästöääni
      if (venting) {
        flutter += flutterStep;
        const wave = 1 - release.depth * (0.5 - 0.5 * Math.cos(flutter));
        sound += this.release.run(noise) * vented * wave * release.level;
        vented *= ventKeep;
      }
      out[n] = sound * volume;
    }
    Object.assign(this, { rpm: speed, load: gas, angle, tick, smooth, drift, vented, flutter, pop, lateAt, heard });
    // Rajoittimen katkot ja pauke eivät muuta tasoa.
    if (cut < 0.1 && pop < 0.01) this.energy += (energy / (count * push * push) - this.energy) * (1 - Math.exp(-seconds / 0.3));
    this.energy = Math.max(this.energy, 1e-7);
    this.seed ^= seed; // sytytysten ja kohinan satunnaisuus samaan jonoon
    this.seed ||= 1;
    this.slow = [slow0, slow1];
    this.fast = [fast0, fast1];
    this.whistle = [whistle0, whistle1];
  }
}

// Äänisäikeessä tiedosto ilmoittaa itsensä selaimelle, testeissä käytetään pelkkää luokkaa.
if (typeof registerProcessor === 'function') {
  const FADE = 0.012; // s; auton vaihto häivyttää vanhan moottorin pois ja uuden sisään

  registerProcessor('engine', class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['rpm', 'load', 'cut'].map((name) => ({ name, defaultValue: 0, automationRate: 'k-rate' }));
    }

    constructor({ processorOptions: { voice } }) {
      super();
      this.engine = new EngineVoice(sampleRate, voice);
      this.next = null;
      this.gain = 0;
      this.port.onmessage = ({ data }) => { this.next = data; };
    }

    process(inputs, [[out]], { rpm, load, cut }) {
      this.engine.render(out, Math.max(rpm[0], 300), clamp(load[0]), clamp(cut[0]));
      const target = this.next ? 0 : 1;
      if (this.gain !== target) {
        const step = (target ? 1 : -1) / (FADE * sampleRate);
        for (let n = 0; n < out.length; n++) {
          this.gain = clamp(this.gain + step);
          out[n] *= this.gain;
        }
      }
      if (this.next && this.gain === 0) {
        this.engine = new EngineVoice(sampleRate, this.next);
        this.next = null;
      }
      return true;
    }
  });
}
