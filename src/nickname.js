/**
 * Tulostaulun nimimerkki. Vain latinalaiset kirjaimet, numerot ja yksittäiset välit sanojen välissä: samannäköiset
 * vieraat kirjaimet, näkymättömät merkit ja kirjoitussuunnan vaihdot eivät kelpaa.
 * Samat säännöt ovat tiedostossa firestore.rules: muuta molempia yhdessä.
 */
export const MIN_NICKNAME = 3;
export const MAX_NICKNAME = 16;
export const NICKNAME = '[A-Za-z0-9ÅÄÖåäö]+([ _-][A-Za-z0-9ÅÄÖåäö]+)*';
// Karkea seula, ei täydellinen: loput voi poistaa Firebase-konsolista.
export const RUDE = 'vittu|vitun|huora|kyrpa|pillu|mulkku|runkkar|neekeri|nigger|nigga|fuck|cunt|whore|bitch|hitler|natsi|nazi|siegheil|pedofiil|raiskaa';
export const RESERVED = 'admin|yllapit|moderaat|moderator|driftauspeli'; // nimen alussa: ei voi esiintyä pelin tekijänä

/** Virheet pelaajalle: nimimerkki tilillä ja vieraan nimi moninpelissä. */
export const NICKNAME_ERRORS = {
  'nimi/pituus': `Nimimerkissä pitää olla ${MIN_NICKNAME}–${MAX_NICKNAME} merkkiä.`,
  'nimi/merkit': 'Käytä vain kirjaimia ja numeroita. Sanojen välissä voi olla välilyönti, viiva tai alaviiva.',
  'nimi/kielletty': 'Tämä nimimerkki ei käy. Valitse toinen.',
};

/** Numeroilla ja väleillä naamioitu sana samaan muotoon. */
const plain = (name) => ['[ _-]|', '0|o', '1|i', '3|e', '4|a', '5|s', '7|t', '[äå]|a', 'ö|o']
  .map((pair) => pair.split('|'))
  .reduce((text, [from, to]) => text.replace(new RegExp(from, 'g'), to), name.toLowerCase());

export const tidyNickname = (name) => name.normalize('NFC').trim().replace(/\s+/g, ' ');

/** Miksi nimimerkki ei kelpaa: 'nimi/pituus', 'nimi/merkit', 'nimi/kielletty' tai '' kun se kelpaa. */
export function nicknameProblem(name) {
  if (name.length < MIN_NICKNAME || name.length > MAX_NICKNAME) return 'nimi/pituus';
  if (!new RegExp(`^${NICKNAME}$`).test(name)) return 'nimi/merkit';
  return new RegExp(`${RUDE}|^(${RESERVED})`).test(plain(name)) ? 'nimi/kielletty' : '';
}
