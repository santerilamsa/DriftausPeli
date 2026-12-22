const SAVE_TEXTS = {
  idle: '',
  saving: 'Tallennetaan pilveen…',
  saved: 'Tulokset ovat tallessa pilvessä.',
  failed: 'Pilveen tallennus ei onnistunut juuri nyt. Tulokset ovat tallessa tässä selaimessa, ja peli yrittää uudelleen.',
};

/** Valikon näkymä kirjautumiselle, uloskirjautumiselle ja pilvitietojen poistolle. onPartChange siirtää valinnan näkyvään osaan. */
export function createAccountView(account, onPartChange) {
  const element = document.createElement('div');
  element.className = 'menu-panel account';
  element.dataset.view = 'account';
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Tili');
  element.innerHTML = `
    <h2>Tili</h2>
    <section data-part="out">
      <p>Kirjaudu, niin ennätykset ja pisteet säilyvät pilvessä ja näkyvät muillakin laitteillasi. Pelata voi myös kirjautumatta.</p>
      <p class="quiet">Pelin tietokantaan tallentuvat vain tulokset ja tunniste. Kirjautumispalvelu (Google Firebase) säilyttää nimesi ja sähköpostiosoitteesi.</p>
      <button class="primary" type="button" data-do="signIn">Kirjaudu Google-tilillä</button>
      <button type="button" data-action="closeAccount">Takaisin</button>
    </section>
    <section data-part="in">
      <p data-text="who"></p>
      <p data-text="total"></p>
      <p class="quiet" data-text="save"></p>
      <button class="primary" type="button" data-action="closeAccount">Takaisin</button>
      <button type="button" data-do="signOut">Kirjaudu ulos</button>
      <button type="button" data-do="ask">Poista pilvitiedot</button>
    </section>
    <section data-part="confirm">
      <p>Tulokset ja tili poistetaan pilvestä pysyvästi. Tähän selaimeen tulokset jäävät. Google pyytää vielä vahvistamaan tilisi.</p>
      <button class="primary" type="button" data-do="cancel">Peru</button>
      <button type="button" data-do="remove">Poista pysyvästi</button>
    </section>
    <p class="account-message" role="status"></p>`;

  let state = account.state();
  let confirming = false;
  const text = (name, value) => {
    element.querySelector(`[data-text="${name}"]`).textContent = value;
  };

  function render() {
    if (!state.signedIn) confirming = false;
    const part = !state.signedIn ? 'out' : confirming ? 'confirm' : 'in';
    for (const section of element.querySelectorAll('[data-part]')) section.hidden = section.dataset.part !== part;
    text('who', state.name ? `Kirjautunut: ${state.name}` : 'Kirjautunut');
    text('total', `Pisteitä yhteensä ${state.total.toLocaleString('fi-FI')}`);
    text('save', SAVE_TEXTS[state.save]);
    element.querySelector('.account-message').textContent = state.busy ? 'Odota hetki…' : state.error;
  }

  function setConfirming(value) {
    confirming = value;
    render();
    onPartChange();
  }
  const actions = {
    signIn: account.signIn,
    signOut: account.signOut,
    ask: () => setConfirming(true),
    cancel: () => setConfirming(false),
    async remove() {
      await account.remove();
      if (confirming) setConfirming(false);
    },
  };
  element.addEventListener('click', ({ target }) => {
    if (!state.busy) actions[target.dataset.do]?.();
  });

  return {
    element,
    open() {
      confirming = false;
      render();
      account.prepare();
    },
    /** Peruu poiston, jos sitä vasta kysytään, ja kertoo peruiko. */
    cancel() {
      if (!confirming) return false;
      setConfirming(false);
      return true;
    },
    update(next) {
      state = next;
      render();
    },
  };
}
