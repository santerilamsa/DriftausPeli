const key = (levelId) => `driftauspeli.ennatys.${levelId}`;

/** Kentän paras tulos tällä selaimella. Selain voi estää tallennuksen, jolloin ennätystä ei vain muisteta. */
export function readRecord(levelId) {
  try {
    return Number(localStorage.getItem(key(levelId))) || 0;
  } catch {
    return 0;
  }
}

/** Tallentaa tuloksen, jos se on uusi ennätys, ja kertoo oliko se. */
export function saveRecord(levelId, score) {
  if (score <= readRecord(levelId)) return false;
  try {
    localStorage.setItem(key(levelId), String(score));
  } catch {
    // Tulos näytetään silti.
  }
  return true;
}
