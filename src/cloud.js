import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider, GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator,
  createUserWithEmailAndPassword, deleteUser, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, updatePassword,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, doc, getCount, getDocs, getFirestore, limit, orderBy, query, runTransaction, where,
} from 'firebase/firestore/lite';
import { createEmailSignIn, createUserGate } from './emailSignIn.js';
import { BOARD_SIZE, RANK_LIMIT, boardChanges } from './leaderboard.js';
import { createPasswordChange } from './passwordChange.js';

const describe = (user) => ({
  uid: user.uid,
  name: user.displayName || user.email,
  google: user.providerData.some(({ providerId }) => providerId === GoogleAuthProvider.PROVIDER_ID),
});

/** Tulostaulun rivin tunniste on tiiviste, jottei pelaajan uid näy muille. Sama lasku on säännöissä. */
async function rowId(uid) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Firebase-yhteys. Tämä tiedosto ladataan vasta, kun pelaaja avaa kirjautumisen tai on jo kirjautunut. */
export async function connectCloud({ emulator, ...config }) {
  const app = initializeApp(config);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  auth.languageCode = 'fi';
  const store = getFirestore(app);
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(store, '127.0.0.1', 8085);
  }
  await auth.authStateReady();

  const listOf = (kind, key) => collection(store, 'boards', key, kind);

  const google = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };

  const backToGame = () => ({ url: `${location.origin}/` }); // viestin linkin jälkeen voi palata peliin
  const email = createEmailSignIn({
    signIn: async (address, password) => describe((await signInWithEmailAndPassword(auth, address, password)).user),
    create: (address, password) => createUserWithEmailAndPassword(auth, address, password),
    sendReset: (address) => sendPasswordResetEmail(auth, address, backToGame()),
    signOut: () => signOut(auth),
  });

  const current = () => auth.currentUser && describe(auth.currentUser);
  const reauthenticate = (password) =>
    reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));

  const gate = createUserGate({
    current,
    provider: async () => (await auth.currentUser.getIdTokenResult()).signInProvider,
    signOut: () => signOut(auth),
  });

  return {
    /**
     * Kutsuu heti ja aina, kun kirjautunut pelaaja vaihtuu. Pelaajasta annetaan uid, name ja google, tai null.
     * Hylätystä istunnosta annetaan null ja syyn koodi.
     */
    onUser: (callback) => onAuthStateChanged(auth, () => gate.check(callback)),
    signIn: () => signInWithPopup(auth, google(), browserPopupRedirectResolver),
    email: {
      signIn: (address, password) => gate.hold(() => email.signIn(address, password)),
      create: (address, password) => gate.hold(() => email.create(address, password)),
      reset: email.reset,
    },
    signOut: () => signOut(auth),
    /** Firebase vaatii tuoreen kirjautumisen ennen tilin poistoa. Ilman salasanaa kysyy Googlelta. */
    confirmUser: (password) => (password === undefined
      ? reauthenticateWithPopup(auth.currentUser, google(), browserPopupRedirectResolver)
      : reauthenticate(password)),
    changePassword: createPasswordChange({
      current, reauthenticate, update: (password) => updatePassword(auth.currentUser, password),
    }),
    deleteUser: () => deleteUser(auth.currentUser),

    /**
     * Muuttaa pelaajan tiedot yhtenä tapahtumana. change saa pilven tiedot (tai null) ja palauttaa uudet,
     * null poistaa ja undefined jättää ennalleen. Tulostaulun rivit muuttuvat samassa tapahtumassa. Jos toinen laite ehtii väliin, change ajetaan uudelleen.
     */
    async update(uid, change) {
      const row = await rowId(uid);
      return runTransaction(store, async (transaction) => {
        const player = doc(store, 'players', uid);
        const snapshot = await transaction.get(player);
        const saved = snapshot.exists() ? snapshot.data() : null;
        const next = change(saved);
        if (next === undefined) return;
        if (next === null) transaction.delete(player);
        else transaction.set(player, next);
        for (const [kind, key, result] of boardChanges(saved, next)) {
          const place = doc(listOf(kind, key), row);
          if (result) transaction.set(place, result);
          else transaction.delete(place);
        }
      });
    },

    /** Kentän parhaat pisteet ennätyksen tunnisteella (key). mine kertoo kirjautuneen pelaajan (uid) oman rivin. */
    async board(key, uid) {
      const [own, { docs }] = await Promise.all([
        uid && rowId(uid), getDocs(query(listOf('scores', key), orderBy('score', 'desc'), limit(BOARD_SIZE))),
      ]);
      return docs.map((row) => ({ ...row.data(), mine: row.id === own }));
    },
    /** Montako tulosta on parempia, enintään RANK_LIMIT. Koko lasku maksaa yhden luvun. */
    countBetter: async (key, score) =>
      (await getCount(query(listOf('scores', key), where('score', '>', score), limit(RANK_LIMIT)))).data().count,
  };
}
