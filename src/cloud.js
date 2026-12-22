import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, deleteUser,
  indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, reauthenticateWithPopup, signInWithPopup, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, runTransaction } from 'firebase/firestore/lite';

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

  const google = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };

  return {
    /** Kutsuu heti ja aina, kun kirjautunut pelaaja vaihtuu. Pelaajasta annetaan uid ja name, tai null. */
    onUser: (callback) => onAuthStateChanged(auth, (user) => callback(user && { uid: user.uid, name: user.displayName })),
    signIn: () => signInWithPopup(auth, google(), browserPopupRedirectResolver),
    signOut: () => signOut(auth),
    /** Firebase vaatii tuoreen kirjautumisen ennen tilin poistoa. */
    confirmUser: () => reauthenticateWithPopup(auth.currentUser, google(), browserPopupRedirectResolver),
    deleteUser: () => deleteUser(auth.currentUser),

    /**
     * Muuttaa pelaajan tiedot yhtenä tapahtumana. change saa pilven tiedot (tai null) ja palauttaa uudet,
     * null poistaa ja undefined jättää ennalleen. Jos toinen laite ehtii väliin, change ajetaan uudelleen.
     */
    update: (uid, change) => runTransaction(store, async (transaction) => {
      const player = doc(store, 'players', uid);
      const snapshot = await transaction.get(player);
      const next = change(snapshot.exists() ? snapshot.data() : null);
      if (next === null) transaction.delete(player);
      else if (next !== undefined) transaction.set(player, next);
    }),
  };
}
