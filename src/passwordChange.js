import { MIN_PASSWORD } from './emailSignIn.js';

const fail = (code) => Object.assign(new Error(code), { code });
const WRONG_CURRENT = ['auth/invalid-credential', 'auth/wrong-password'];
const EXPIRED = ['auth/requires-recent-login', 'auth/user-token-expired'];

/** Salasanan vaihdon omat virheet. Muut Firebasen virheet selitetään tiedostossa account.js. */
export const PASSWORD_ERRORS = {
  'salasana/google': 'Kirjaudut Googlella, joten salasana vaihdetaan Google-tilin asetuksissa.',
  'salasana/nykyinen-puuttuu': 'Kirjoita nykyinen salasana.',
  'salasana/lyhyt': `Uudessa salasanassa pitää olla vähintään ${MIN_PASSWORD} merkkiä.`,
  'salasana/eri': 'Uudet salasanat eivät ole samat.',
  'salasana/sama': 'Uusi salasana on sama kuin nykyinen.',
  'salasana/vaara': 'Nykyinen salasana on väärin.',
  'salasana/epavarma': 'Yhteys katkesi kesken vaihdon. Kokeile ensin uutta salasanaa ja sitten vanhaa.',
  'salasana/kirjaudu': 'Kirjautuminen on vanhentunut. Kirjaudu uudelleen ja vaihda salasana sitten.',
};

/**
 * Salasanan vaihto. current antaa kirjautuneen pelaajan (uid ja google) tai null. reauthenticate tunnistaa pelaajan
 * nykyisellä salasanalla, minkä Firebase vaatii ennen vaihtoa, ja update asettaa uuden.
 *
 * Google-tilille ei koskaan aseteta pelin salasanaa: Google on voitu liittää tiliin toisella laitteella, joten
 * kirjautumistapa tarkistetaan myös tunnistautumisen jälkeen.
 */
export function createPasswordChange({ current, reauthenticate, update }) {
  const player = () => {
    const user = current();
    if (!user) throw fail('salasana/kirjaudu');
    if (user.google) throw fail('salasana/google');
    return user;
  };

  return async function changePassword({ password, next, repeat }) {
    const { uid } = player();
    if (!password) throw fail('salasana/nykyinen-puuttuu');
    if (next.length < MIN_PASSWORD) throw fail('salasana/lyhyt');
    if (next !== repeat) throw fail('salasana/eri');
    if (next === password) throw fail('salasana/sama');

    try {
      await reauthenticate(password);
    } catch (reason) {
      if (WRONG_CURRENT.includes(reason.code)) throw fail('salasana/vaara');
      if (EXPIRED.includes(reason.code)) throw fail('salasana/kirjaudu');
      throw reason;
    }
    // Toinen välilehti on voinut vaihtaa pelaajaa odotuksen aikana.
    if (player().uid !== uid) throw fail('salasana/kirjaudu');

    try {
      await update(next);
    } catch (reason) {
      // Vastaus voi kadota, vaikka vaihto ehti onnistua.
      if (reason.code === 'auth/network-request-failed') throw fail('salasana/epavarma');
      if (EXPIRED.includes(reason.code)) throw fail('salasana/kirjaudu');
      throw reason;
    }
  };
}
