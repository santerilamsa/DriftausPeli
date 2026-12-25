import './hud.css';
import { lapText } from './results.js';
import { createScoreTally } from './scoreTally.js';

const SEGMENTS = 14;
const COUNT_INTERVAL = 0.05; // s; luvun asettelu on laskurin kallein osa, eikä silmä erota tiheämpää juoksua
const number = new Intl.NumberFormat('fi-FI');

/** Pistelaskuri ajonäkymän yläreunassa. Aika-ajossa samalla paikalla on kierrosaika. */
export function createHud() {
  const root = document.createElement('div');
  root.className = 'hud';
  root.hidden = true;
  root.setAttribute('aria-hidden', 'true'); // joka hetki vaihtuva luku ei kuulu ruudunlukijalle
  const segments = Array.from({ length: SEGMENTS }, (_, i) => `<i style="--i: ${i / (SEGMENTS - 1)}"></i>`).join('');
  root.innerHTML = `
    <div class="hud-bar">
      <div class="hud-segments">${segments}</div>
      <div class="hud-clip"><div class="hud-segments lit">${segments}</div></div>
    </div>
    <div class="hud-drift"><b class="hud-multiplier"></b><span class="hud-label"></span><span class="hud-amount"></span></div>
    <div class="hud-total"><span class="hud-name"></span><strong></strong></div>`;
  document.body.append(root);

  const find = (selector) => root.querySelector(selector);
  const [clip, lit] = [find('.hud-clip'), find('.lit')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tally = createScoreTally({ calm: () => reducedMotion.matches });

  /** Kirjoittaa sivulle vain, kun arvo vaihtuu. */
  function writer(write) {
    let last;
    return (value) => {
      if (value !== last) write((last = value));
    };
  }
  const text = (element) => {
    const node = element.appendChild(document.createTextNode(''));
    return writer((value) => (node.data = value));
  };
  const setPhase = writer((phase) => (root.dataset.phase = phase));
  const multiplier = text(find('.hud-multiplier'));
  let shownMultiplier = 1;
  const setMultiplier = writer((value) => {
    multiplier(`x${number.format(value)}`);
    if (value > shownMultiplier && !reducedMotion.matches) {
      find('.hud-multiplier').animate([{ transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    }
    shownMultiplier = value;
  });
  const setLabel = text(find('.hud-label'));
  const amount = text(find('.hud-amount'));
  const total = text(find('strong'));
  const setName = text(find('.hud-name'));
  const setAmount = writer((value) => amount(`+${number.format(value)}`));
  const setTotal = writer((value) => total(number.format(value)));
  // Leikkaava reuna liikkuu ja sisältö yhtä paljon vastaan, joten palkki täyttyy ilman asettelua.
  const setLevel = writer((level) => {
    clip.style.transform = `translateX(${(level - 1) * 100}%)`;
    lit.style.transform = `translateX(${(1 - level) * 100}%)`;
    clip.style.opacity = Math.min(level * 10, 1);
  });

  let sinceCount = 0;
  let shownRace;
  return {
    /** day: tausta on vaalea. */
    setVisible(visible, day = false) {
      root.hidden = !visible;
      root.classList.toggle('day', day);
    },
    update(race, dt) {
      sinceCount += dt;
      if (race.timed) {
        if (race !== shownRace) {
          shownRace = race;
          setPhase('idle');
          setLevel(0);
          setName('Aika');
          root.classList.add('timed');
        }
        if (sinceCount < COUNT_INTERVAL && !race.finished) return;
        sinceCount = 0;
        total(lapText(race.time));
        return;
      }
      tally.update(race, dt);
      if (sinceCount >= COUNT_INTERVAL || tally.phase !== root.dataset.phase || race !== shownRace) {
        sinceCount = 0;
        if (race !== shownRace) {
          root.classList.remove('timed');
          setName('Pisteet');
          if (shownRace?.timed) total(number.format(tally.total)); // sama luku kuin ennen aika-ajoa pitää kirjoittaa uudelleen
        }
        shownRace = race;
        setPhase(tally.phase);
        setMultiplier(tally.multiplier);
        setLabel(tally.label);
        setAmount(tally.amount);
        setTotal(tally.total);
      }
      setLevel(Math.round(tally.level * 500) / 500);
    },
  };
}
