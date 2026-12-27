export const AUTO = 'auto';

/**
 * Grafiikan tasot. Kuva-ajasta suurin osa kuluu kuvapisteisiin, joten tärkein säätö on piirtotarkkuus.
 * limits: tarkkuuden rajat näytön tarkkuudesta (null = src/resolution.js päättää). shadow: kuun tai auringon varjo auton alla,
 * blur: reunojen sumennus vauhdissa, detail: kuinka kauas lähiyksityiskohdat piirretään, 1 = kentän oma etäisyys.
 * handheld: poikkeamat puhelimella, jossa kuvan kopiointi sumennukseen on hidasta ja yksityiskohdat ovat pieniä.
 */
export const QUALITY = {
  [AUTO]: {
    name: 'Automaattinen', text: 'Kuvan tarkkuus sovitetaan koneen nopeuteen.',
    limits: () => null, shadow: true, blur: true, detail: 1,
    handheld: { blur: false, detail: 0.6 },
  },
  kevyt: {
    name: 'Kevyt', text: 'Epätarkempi kuva ja vähemmän yksityiskohtia. Hitaalle koneelle.',
    limits: (display) => ({ lowest: Math.min(display, 0.5), highest: Math.min(display, 0.65) }), shadow: false, blur: false, detail: 0.5,
  },
  normaali: {
    name: 'Normaali', text: 'Tarkkuus pysyy samana koko ajan.',
    limits: (display) => ({ lowest: Math.min(display, 1), highest: Math.min(display, 1) }), shadow: true, blur: true, detail: 1,
  },
  tarkka: {
    name: 'Tarkka', text: 'Terävin kuva, ja yksityiskohdat näkyvät kauemmas. Vaatii tehokkaan näytönohjaimen.',
    limits: (display) => ({ lowest: Math.min(Math.max(display, 1.5), 2), highest: Math.min(Math.max(display, 1.5), 2) }), shadow: true, blur: true, detail: 1.5,
  },
};

/** Grafiikan taso tällä laitteella. */
export const qualityOf = (id, handheld) => (handheld ? { ...QUALITY[id], ...QUALITY[id].handheld } : QUALITY[id]);
