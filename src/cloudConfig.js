/** Firebasen asetukset ympäristömuuttujista, tai null, jos jokin puuttuu: silloin peli tallentaa vain selaimeen. */
export function readCloudConfig(env = {}) {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY?.trim(),
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
    projectId: env.VITE_FIREBASE_PROJECT_ID?.trim(),
    appId: env.VITE_FIREBASE_APP_ID?.trim(),
  };
  if (!Object.values(config).every(Boolean)) return null;
  // Paikallinen emulaattori vain kehityspalvelimessa.
  return { ...config, emulator: Boolean(env.DEV && env.VITE_FIREBASE_EMULATOR) };
}
