const LIMIT = 30; // peräkkäistä kaatunutta kuvaa

/**
 * Suojaa kuvasilmukan. Yksittäinen virhe ohitetaan, ja seuraava kuva piirretään normaalisti. Jos jokainen kuva kaatuu,
 * onFail kutsutaan kerran eikä kuvia enää yritetä.
 */
export function guardFrames(frame, onFail, report = console.error) {
  let failures = 0;
  return (now) => {
    if (failures >= LIMIT) return;
    try {
      frame(now);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures === 1) report(error);
      if (failures === LIMIT) onFail(error);
    }
  };
}
