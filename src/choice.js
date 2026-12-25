/** Kahden vaihtoehdon valinta, joka muistetaan tässä selaimessa. Jos selain estää tallennuksen, valinta säilyy sivun sulkemiseen asti. */
export function createChoice(key, [usual, other], getStorage = () => localStorage) {
  let chosen = usual;
  try {
    if (getStorage().getItem(key) === other) chosen = other;
  } catch {
    // Tallennustilaa ei saa lukea: aloitetaan tavallisesta.
  }
  return {
    get: () => chosen,
    set(next) {
      chosen = next === other ? other : usual;
      try {
        getStorage().setItem(key, chosen);
      } catch {
        // Valinta jää tämän istunnon ajaksi.
      }
    },
  };
}
