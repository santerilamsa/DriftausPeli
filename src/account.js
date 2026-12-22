import { MIN_PASSWORD } from './emailSignIn.js';
import { VERSION, cleanProgress, mergeProgress, sameProgress } from './progressData.js';

const TIMEOUT = 15_000; // ms; hidas tallennus ei saa jäädä pyörimään
const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
const WRONG_LOGIN = 'Sähköposti tai salasana on väärin.';
const WEAK = `Salasanassa pitää olla vähintään ${MIN_PASSWORD} merkkiä.`;
const ERRORS = {
  // Nämä kolme ovat tarkoituksella sama viesti: se ei saa paljastaa, onko osoitteella tili.
  'auth/invalid-credential': WRONG_LOGIN,
  'auth/wrong-password': WRONG_LOGIN,
  'auth/user-not-found': WRONG_LOGIN,
  'auth/invalid-email': 'Tarkista sähköpostiosoite.',
  'auth/missing-email': 'Kirjoita sähköpostiosoite.',
  'auth/missing-password': 'Kirjoita salasana.',
  'auth/weak-password': WEAK,
  'auth/password-does-not-meet-requirements': WEAK,
  'auth/too-many-requests': 'Liian monta yritystä. Odota hetki ja yritä uudelleen.',
  'auth/quota-exceeded': 'Viestejä ei voi lähettää juuri nyt. Yritä myöhemmin uudelleen.',
  'auth/operation-not-allowed': 'Tämä kirjautumistapa ei ole vielä käytössä.',
  'tili/vahvistamatta': 'Vahvista ensin sähköpostisi: avaa linkki, jonka lähetimme. Katso myös roskaposti.',
  'tili/google': 'Tällä tilillä kirjaudutaan Googlella.',
  'auth/popup-blocked': 'Selain esti kirjautumisikkunan. Paina painiketta hiirellä tai salli ponnahdusikkunat.',
  'auth/network-request-failed': 'Ei verkkoyhteyttä. Yritä myöhemmin uudelleen.',
  'auth/unauthorized-domain': 'Kirjautuminen ei ole käytössä tässä osoitteessa.',
  'tili/jai': 'Tulokset poistettiin pilvestä, mutta tiliä ei. Kirjaudu ja poista pilvitiedot uudelleen.',
  'auth/user-mismatch': 'Valitse sama Google-tili, jolla olet kirjautunut.',
};
const messageOf = ({ code }) =>
  (QUIET.includes(code) ? '' : ERRORS[code] ?? 'Se ei onnistunut. Yritä hetken päästä uudelleen.');

/** Pilvessä on uudemman pelin tietoja, joita tämä versio ei saa kirjoittaa yli. */
class NewerVersion extends Error {}

/**
 * Kirjautuminen ja pilvitallennus. Peli kirjoittaa aina ensin selaimeen (progress), ja täältä tiedot
 * yhdistetään pilveen, kun yhteys toimii. Ilman asetuksia (config on null) kirjautumista ei ole.
 */
export function createAccount({ progress, config, onChange = () => {}, load = () => import('./cloud.js'), timeout = TIMEOUT }) {
  let connecting = null;
  let cloud = null;
  let user = null;
  let busy = false; // kirjautuminen tai poisto kesken
  let save = 'idle'; // 'idle', 'saving', 'saved' tai 'failed'
  let error = '';
  let notice = ''; // onnistuneen toiminnon ohje
  let queue = Promise.resolve();
  let pending = null; // jonossa odottava tallennus

  const state = () => ({
    available: Boolean(config), ready: Boolean(cloud), signedIn: Boolean(config && progress.uid()), name: user?.name ?? '',
    google: user?.google ?? true, busy, save, error, notice, total: progress.total(),
  });
  const changed = () => onChange(state());

  function connect() {
    connecting ??= load()
      .then(({ connectCloud }) => connectCloud(config))
      .then((connected) => {
        cloud = connected;
        return new Promise((resolve) => {
          cloud.onUser((next, rejected) => {
            if (rejected) error = messageOf({ code: rejected });
            setUser(next);
            resolve();
          });
        });
      })
      .catch((reason) => {
        connecting = null; // seuraava yritys lataa uudelleen
        throw reason;
      });
    return connecting;
  }

  function setUser(next) {
    user = next;
    if (user) {
      if (progress.uid() !== user.uid) progress.signIn(user.uid);
      sync();
    } else {
      if (progress.uid()) progress.signOut();
      save = 'idle';
    }
    changed();
  }

  async function syncNow() {
    const uid = user?.uid;
    if (!uid || progress.uid() !== uid) return 'idle';
    let merged = null;
    let removed = false;
    await cloud.update(uid, (saved) => {
      merged = null;
      // Myöhässä valmistuva tallennus ei saa palauttaa juuri poistettuja tietoja.
      if (progress.uid() !== uid) return undefined;
      removed = !saved && progress.wasSynced(uid);
      if (removed) return undefined;
      if (saved?.version > VERSION) throw new NewerVersion();
      merged = mergeProgress(saved, progress.data(uid));
      return saved && sameProgress(saved, merged) ? undefined : merged;
    });
    if (progress.uid() !== uid) return 'idle';
    if (merged) progress.receive(uid, merged);
    if (removed) {
      // Pelaaja on poistanut tietonsa toisella laitteella, joten niitä ei viedä takaisin.
      progress.keepWithoutAccount(uid);
      await cloud.signOut();
      return 'idle';
    }
    return 'saved';
  }

  const inTime = (promise) => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Aikakatkaisu')), timeout);
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  };

  /** Pilven muutokset yksi kerrallaan. */
  function enqueue(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  /** Yhdistää selaimen ja pilven tiedot. Epäonnistuminen ei haittaa: tiedot ovat selaimessa seuraavaa kertaa varten. */
  function sync() {
    if (!config || !progress.uid()) return Promise.resolve();
    pending ??= startSync();
    return pending;
  }
  async function startSync() {
    save = 'saving';
    changed();
    let result = 'failed';
    try {
      await inTime(connect());
      result = await enqueue(() => {
        pending = null; // tämän jälkeen ajettu kierros tarvitsee uuden tallennuksen
        return inTime(syncNow());
      });
    } catch {
      // Näytetään tilassa failed.
    }
    if (result === 'failed' && !cloud) pending = null;
    if (!pending) save = result;
    changed();
  }

  /** Pelaajan pyytämä toiminto, jonka virhe tai ohje näytetään. Kertoo, onnistuiko se. */
  async function act(action, success = '') {
    if (busy) return false;
    busy = true;
    error = notice = '';
    changed();
    try {
      await action();
      notice = success;
    } catch (reason) {
      error = messageOf(reason);
    }
    busy = false;
    changed();
    return !error;
  }
  /** Sähköpostitoiminnot tarvitsevat ensin yhteyden. */
  const withEmail = (action, success) => act(async () => {
    if (!cloud) await inTime(connect());
    await action(cloud.email);
  }, success);

  return {
    state,
    sync,

    /** Lataa kirjautumisen valmiiksi, jotta ikkuna aukeaa heti painikkeesta eikä selain estä sitä. */
    async prepare() {
      error = notice = '';
      if (!config) return;
      try {
        if (progress.uid()) await sync();
        else await inTime(connect());
      } catch {
        error = 'Kirjautumiseen ei saada yhteyttä. Peli toimii silti.';
      }
      changed();
    },

    signIn: () => act(() => (cloud ? cloud.signIn() : inTime(connect()).then(() => cloud.signIn()))),

    signInWithEmail: (email, password) => withEmail((service) => service.signIn(email, password)),
    createWithEmail: (email, password) => withEmail(
      (service) => service.create(email, password),
      'Lähetimme sinulle viestin. Avaa sen linkki ja kirjaudu sitten tässä. Jos sinulla oli jo tili, linkistä voi vaihtaa salasanan. Katso myös roskaposti.',
    ),
    resetPassword: (email) => withEmail(
      (service) => service.reset(email),
      'Jos osoitteella on tili, lähetimme siihen linkin salasanan vaihtoon. Katso myös roskaposti.',
    ),
    /** Pyyhkii ohjeen ja virheen, kun näkymä vaihtuu. */
    clearMessage() {
      error = notice = '';
      changed();
    },

    signOut: () => act(async () => {
      await inTime(connect());
      await sync();
      await cloud.signOut();
    }),

    /** Poistaa pelaajan tiedot ja tilin pilvestä. Tämän selaimen tulokset säilyvät. Google-tilillä ei ole salasanaa. */
    remove: (password) => act(async () => {
      if (!cloud || !user) await inTime(connect());
      if (!user) return;
      const { uid } = user;
      await cloud.confirmUser(password);
      await enqueue(async () => {
        let last = null;
        await cloud.update(uid, (saved) => {
          last = saved;
          return saved ? null : undefined;
        });
        progress.keepWithoutAccount(uid, cleanProgress(last));
      });
      try {
        await cloud.deleteUser();
      } catch {
        await cloud.signOut();
        throw Object.assign(new Error('Tili jäi poistamatta'), { code: 'tili/jai' });
      }
    }),
  };
}
