/** Onko laite puhelin tai tabletti, jota käytetään ensisijaisesti sormella? */
export const isHandheld = (match = globalThis.matchMedia) => Boolean(match?.('(pointer: coarse)').matches);

/**
 * Koko näyttö ja vaaka-asento ajon alkaessa. Selain sallii tämän vain painalluksesta. iPhone ei salli sitä sivuille
 * lainkaan, jolloin pelaaja kääntää puhelimen itse.
 */
export async function goLandscape(page = document, view = globalThis.screen) {
  try {
    if (!page.fullscreenElement) await page.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await view.orientation.lock('landscape');
  } catch {
    // Peli toimii ilmankin.
  }
}

/**
 * Pysäyttää ajon, kun puhelin on pystyssä, ja jatkaa sitä, kun puhelin käännetään takaisin. Palauttaa funktion, jota
 * kutsutaan kerran kuvassa pelin tilalla: vastaus on 'pause', 'resume' tai null.
 */
export function createTurnWatch(isUpright) {
  let stopped = false; // pysähtyikö ajo juuri tämän takia
  return (mode) => {
    if (mode === 'driving' && isUpright()) {
      stopped = true;
      return 'pause';
    }
    if (!stopped || (mode === 'paused' && isUpright())) return null;
    stopped = false;
    return mode === 'paused' ? 'resume' : null;
  };
}
