/**
 * Kentän lataus vaiheittain. build rakentaa valitun kentän ja voi odottaa sen ajoneuvoa, ja compile odottaa sen varjostimia. Vain viimeisin pyyntö saa valmistua:
 * onReady kutsutaan, kun kenttä on valmis, ja onFail, kun rakentaminen tai kääntäminen kaatui. settle odottaa ennen rakentamista,
 * jotta listaa selatessa rakennetaan vain viimeisin kenttä.
 */
export function createLoader({ settle, build, compile, onReady, onFail }) {
  let turn = 0;
  let state = 'loading';
  let built = true; // ensimmäinen kenttä on rakennettu jo ennen lataajaa

  async function run(steps) {
    const own = ++turn;
    state = 'loading';
    try {
      for (const step of steps) {
        await step();
        if (own !== turn) return;
      }
      state = 'ready';
      onReady();
    } catch (error) {
      if (own !== turn) return;
      state = 'failed';
      onFail(error);
    }
  }
  function load() {
    built = false;
    return run([settle, async () => {
      await build();
      built = true;
    }, compile]);
  }

  return {
    get ready() {
      return state === 'ready';
    },
    get failed() {
      return state === 'failed';
    },
    /** Rakentaa valitun kentän. */
    load,
    /** Kääntää varjostimet uudelleen. Kesken jäänyt tai kaatunut kenttä rakennetaan alusta. */
    refresh: () => (built ? run([compile]) : load()),
  };
}
