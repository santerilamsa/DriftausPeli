/** Tilanteet, joissa peliä ei voi pelata. Näkymän painike (index.html) lataa sivun uudelleen. */
export const FAULTS = {
  webgl: {
    title: '3D-grafiikka ei käynnisty',
    text: 'Peli tarvitsee WebGL 2 -grafiikan. Päivitä selain tai ota laitteistokiihdytys käyttöön selaimen asetuksista. Yritä sitten uudelleen.',
  },
  start: { title: 'Peli ei latautunut', text: 'Tarkista verkkoyhteys ja yritä uudelleen.' },
  lost: {
    title: 'Yhteys näytönohjaimeen katkesi',
    text: 'Peli on pysäytetty ja palaa itsestään, kun yhteys toimii taas. Jos mitään ei tapahdu, lataa peli uudelleen.',
  },
  crash: { title: 'Peli pysähtyi virheeseen', text: 'Lataa peli uudelleen. Ennätyksesi ovat tallessa.' },
};

/** Miksi peli ei käynnistynyt. hasWebGL kokeilee selaimen grafiikkaa. */
export function startFault(hasWebGL) {
  try {
    return hasWebGL() ? 'start' : 'webgl';
  } catch {
    return 'webgl';
  }
}

/** Pelin päällä oleva näkymä: ensin lataus (index.html), myöhemmin virhe, joka estää pelaamisen. */
export function createStartScreen(element) {
  const button = element.querySelector('button');
  element.dataset.running = 'true'; // virheet kerrotaan tästä lähtien täällä
  let fault = null;
  let before = null; // mihin kohdistus palaa virheen jälkeen
  /** Virheen alla olevaan valikkoon ei pääse näppäimistölläkään. */
  const block = (on) => {
    for (const other of element.parentElement.children) if (other !== element) other.inert = on;
  };
  return {
    /** Näytettävä virhe tai null. */
    get fault() {
      return fault;
    },
    show(name) {
      if (fault === 'crash') return; // kaatunut peli ei palaudu itsestään
      if (!fault) before = document.activeElement;
      fault = name;
      element.querySelector('h1').textContent = FAULTS[name].title;
      element.querySelector('p').textContent = FAULTS[name].text;
      element.classList.add('fault');
      element.classList.remove('done');
      block(true);
      button.focus();
    },
    /** Peli on näkyvissä: latausnäkymä tai annettu, ohi mennyt virhe poistuu. */
    hide(name = null) {
      if (fault !== name) return;
      if (fault) {
        block(false);
        before?.focus();
      }
      fault = null;
      element.classList.add('done');
    },
    /** Peliohjaimen risti. */
    press: () => button.click(),
  };
}
