import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider, GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator,
  createUserWithEmailAndPassword, deleteUser, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, runTransaction } from 'firebase/firestore/lite';
import { createEmailSignIn, createUserGate } from './emailSignIn.js';

const describe = (user) => ({
  uid: user.uid,
  name: user.displayName || user.email,
  google: user.providerData.some(({ providerId }) => providerId === GoogleAuthProvider.PROVIDER_ID),
  verified: user.emailVerified,
});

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

  const backToGame = () => ({ url: `${location.origin}/` }); // viestin linkin jälkeen voi palata peliin
  const email = createEmailSignIn({
    signIn: async (address, password) => describe((await signInWithEmailAndPassword(auth, address, password)).user),
    create: (address, password) => createUserWithEmailAndPassword(auth, address, password),
    sendVerification: () => sendEmailVerification(auth.currentUser, backToGame()),
    sendReset: (address) => sendPasswordResetEmail(auth, address, backToGame()),
    signOut: () => signOut(auth),
  });

  const gate = createUserGate({
    current: () => auth.currentUser && describe(auth.currentUser),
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
      : reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password))),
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
