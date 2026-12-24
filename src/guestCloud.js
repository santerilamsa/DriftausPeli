import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, connectAuthEmulator, deleteUser, indexedDBLocalPersistence, initializeAuth, signInAnonymously,
} from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import { openOnlineStore } from './onlineStore.js';

const GONE = ['auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled', 'auth/invalid-user-token', 'auth/invalid-refresh-token'];

/**
 * Vieraan yhteys Firebaseen. Se on oma sovelluksensa (vieras), joten se ei koskaan vaihda tilin kirjautumista
 * eikä avaa Firestorea. Tämä tiedosto ladataan vasta, kun vieras menee moninpeliin tai vanha tunnus poistetaan.
 */
export async function connectGuest({ emulator, ...config }) {
  const app = initializeApp(config, 'vieras');
  // Tunnus säilyy sivun latauksen yli, jotta vieras pääsee takaisin omalle paikalleen huoneessa.
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  if (emulator) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  await auth.authStateReady();

  /** Käyttää tallessa olevaa tunnusta. Jos se on jo poistettu Firebasesta, se unohdetaan. */
  async function use(action) {
    if (!auth.currentUser) return;
    try {
      await action(auth.currentUser);
    } catch (error) {
      if (!GONE.includes(error.code)) throw error;
      await auth.signOut();
    }
  }

  return {
    async signIn() {
      await use((user) => user.getIdToken(true));
      return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid;
    },
    openStore: () => openOnlineStore(getDatabase(app)),
    remove: () => use(deleteUser),
  };
}
