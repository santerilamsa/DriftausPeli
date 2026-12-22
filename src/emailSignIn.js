/** Salasanan vähimmäispituus. Sama raja asetetaan Firebasen salasanakäytäntöön. */
export const MIN_PASSWORD = 10;

const fail = (code) => Object.assign(new Error(code), { code });

/**
 * Sähköpostilla kirjautumisen säännöt. Samat rajat valvoo pilvessä firestore.rules.
 *
 * Kuka tahansa voi luoda tilin toisen osoitteella, joten vahvistamaton tili ei pääse peliin sisään. Kun tiliin on
 * liitetty Google, vain Google avaa sen: ennen omistajaa asetettu salasana ei kelpaa enää mihinkään.
 */
export function createEmailSignIn({ signIn, create, sendVerification, sendReset, signOut }) {
  return {
    async signIn(email, password) {
      const user = await signIn(email, password);
      if (user.google) {
        await signOut();
        throw fail('tili/google');
      }
      if (user.verified) return;
      // Uusi linkki, jos edellinen on hukkunut. Firebase rajoittaa itse, kuinka usein viestejä lähtee.
      await sendVerification().catch(() => {});
      await signOut();
      throw fail('tili/vahvistamatta');
    },

    /** Onnistuu samalla tavalla, oli osoitteella jo tili tai ei: vain osoitteen omistaja näkee eron viestistä. */
    async create(email, password) {
      try {
        await create(email, password);
      } catch (reason) {
        if (reason.code !== 'auth/email-already-in-use') throw reason;
        await sendReset(email);
        return;
      }
      try {
        await sendVerification();
      } finally {
        await signOut();
      }
    },

    async reset(email) {
      try {
        await sendReset(email);
      } catch (reason) {
        if (reason.code !== 'auth/user-not-found') throw reason;
      }
    },
  };
}

/**
 * Päästää peliin vain kelvollisen kirjautumisen. Pitää tarkistuksen kiinni sähköpostikirjautumisen ajan, jottei
 * hylättävä tili ehdi saada selaimen tuloksia. current antaa kirjautuneen pelaajan ja provider istunnon kirjautumistavan.
 */
export function createUserGate({ current, provider, signOut }) {
  let held = 0;
  let turn = 0;
  let notify = null;

  async function check(callback = notify) {
    notify = callback;
    if (held || !notify) return;
    turn += 1;
    const mine = turn;
    const user = current();
    let rejected;
    if (user?.google) {
      // Google on voitu liittää tiliin toisella laitteella tämän istunnon alun jälkeen.
      const method = await provider().catch(() => null); // ilman verkkoa istunto saa jatkua
      if (mine !== turn || held) return;
      if (method === 'password') rejected = 'tili/google';
    }
    const accepted = user && !rejected && (user.google || user.verified);
    notify(accepted ? user : null, rejected);
    if (rejected) await signOut();
  }

  return {
    check,
    async hold(action) {
      held += 1;
      try {
        return await action();
      } finally {
        held -= 1;
        await check();
      }
    },
  };
}
