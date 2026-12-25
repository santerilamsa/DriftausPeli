import { resultText } from './results.js';
import { MIN_PASSWORD } from './emailSignIn.js';
import { MAX_NICKNAME, MIN_NICKNAME } from './nickname.js';

const SAVE_TEXTS = {
  idle: '',
  saving: 'Tallennetaan pilveen…',
  saved: 'Tulokset ovat tallessa pilvessä.',
  failed: 'Pilveen tallennus ei onnistunut juuri nyt. Tulokset ovat tallessa tässä selaimessa, ja peli yrittää uudelleen.',
};

const emailField = `
  <label class="field">Sähköposti
    <input type="email" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" required>
  </label>`;
const passwordField = (autocomplete, extra = '', label = 'Salasana', name = 'password') => `
  <label class="field">${label}
    <input type="password" name="${name}" autocomplete="${autocomplete}" maxlength="4096" required ${extra}>
  </label>`;

const TITLES = {
  out: 'Kirjaudu', email: 'Kirjaudu', create: 'Luo tili', reset: 'Salasana unohtui',
  in: 'Profiili', nickname: 'Nimimerkki', password: 'Vaihda salasana', confirm: 'Poista pilvitiedot',
};

/**
 * Valikon näkymä kirjautumiselle ja kirjautuneen pelaajan profiilille.
 * onPartChange siirtää valinnan annettuun kohtaan tai näkyvän osan päätoimintoon. onDone sulkee näkymän.
 */
export function createAccountView(account, levels, readRecord, onPartChange, onDone) {
  const element = document.createElement('div');
  element.className = 'menu-panel account';
  element.dataset.view = 'account';
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.innerHTML = `
    <h2></h2>
    <section data-part="out">
      <p>Kirjaudu, niin ennätykset ja pisteet säilyvät pilvessä ja näkyvät muillakin laitteillasi. Vieraana ennätykset jäävät vain tähän selaimeen.</p>
      <button class="primary" type="button" data-do="signIn">Kirjaudu Google-tilillä</button>
      <button type="button" data-part-button="email">Kirjaudu sähköpostilla</button>
      <button type="button" data-action="playAsGuest">Pelaa vieraana</button>
      <button type="button" data-action="closeAccount">Takaisin</button>
    </section>
    <form data-part="email" method="post">
      ${emailField}
      ${passwordField('current-password')}
      <button class="primary" type="submit">Kirjaudu</button>
      <div class="pair">
        <button type="button" data-part-button="create">Luo uusi tili</button>
        <button type="button" data-part-button="reset">Salasana unohtui</button>
      </div>
      <button type="button" data-part-button="out">Takaisin</button>
    </form>
    <form data-part="create" method="post">
      <p>Tarkista, että osoite on oikein: salasanan voi vaihtaa vain sen kautta.</p>
      ${emailField}
      ${passwordField('new-password', `minlength="${MIN_PASSWORD}" aria-describedby="password-hint"`)}
      <p class="quiet" id="password-hint">Vähintään ${MIN_PASSWORD} merkkiä. Käytä salasanaa, jota sinulla ei ole muualla.</p>
      <button class="primary" type="submit">Luo tili</button>
      <button type="button" data-part-button="email">Takaisin</button>
    </form>
    <form data-part="reset" method="post">
      <p>Saat sähköpostiisi linkin, josta voit vaihtaa salasanan.</p>
      ${emailField}
      <button class="primary" type="submit">Lähetä linkki</button>
      <button type="button" data-part-button="email">Takaisin</button>
    </form>
    <section data-part="in">
      <p class="profile-name" data-text="nickname"></p>
      <p data-text="total"></p>
      <h3>Omat ennätykset</h3>
      <dl class="profile-records">
        ${levels.map(({ id, name }) => `<div><dt>${name}</dt><dd data-best="${id}"></dd></div>`).join('')}
      </dl>
      <p class="quiet account-name" data-text="who"></p>
      <p class="quiet" data-text="save"></p>
      <button class="primary" type="button" data-action="closeAccount">Takaisin</button>
      <div class="pair">
        <button type="button" data-part-button="nickname"></button>
        <button type="button" data-part-button="password">Vaihda salasana</button>
      </div>
      <div class="pair">
        <button type="button" data-do="signOut">Kirjaudu ulos</button>
        <button type="button" data-part-button="confirm">Poista pilvitiedot</button>
      </div>
    </section>
    <form data-part="password" method="post" novalidate>
      <input type="email" name="email" autocomplete="username" readonly hidden>
      ${passwordField('current-password', '', 'Nykyinen salasana')}
      ${passwordField('new-password', 'aria-describedby="next-hint"', 'Uusi salasana', 'next')}
      ${passwordField('new-password', '', 'Uusi salasana uudelleen', 'repeat')}
      <p class="quiet" id="next-hint">Vähintään ${MIN_PASSWORD} merkkiä. Käytä salasanaa, jota sinulla ei ole muualla.</p>
      <button class="primary" type="submit">Vaihda salasana</button>
      <button type="button" data-part-button="in">Takaisin</button>
    </form>
    <form data-part="nickname">
      <p>Ennätyksesi näkyvät tulostaululla kaikille tällä nimimerkillä. Mukana näkyy vain auto.</p>
      <label class="field">Nimimerkki
        <input type="text" name="nickname" autocomplete="off" spellcheck="false" maxlength="${MAX_NICKNAME}" required aria-describedby="nickname-hint">
      </label>
      <p class="quiet" id="nickname-hint">${MIN_NICKNAME}–${MAX_NICKNAME} merkkiä. Älä käytä oikeaa nimeäsi.</p>
      <button class="primary" type="submit">Tallenna</button>
      <button type="button" data-do="leaveBoard">Poista tulokseni listalta</button>
      <button type="button" data-action="leaveAccount">Takaisin</button>
    </form>
    <form data-part="confirm" method="post">
      <p>Tulokset, tulostaulun rivit ja tili poistetaan pilvestä pysyvästi. Tähän selaimeen tulokset jäävät. <span data-text="confirm"></span></p>
      ${passwordField('current-password')}
      <button class="primary" type="button" data-part-button="in">Peru</button>
      <button type="submit">Poista pysyvästi</button>
    </form>
    <p class="account-message" role="status"></p>`;

  const PARENT = { email: 'out', create: 'email', reset: 'email', confirm: 'in', nickname: 'in', password: 'in' };
  let state = account.state();
  let part = 'out';
  let entry = null; // osa, josta näkymä avattiin: siitä palataan suoraan pois
  const find = (selector) => element.querySelector(selector);
  const partOf = (name) => find(`[data-part="${name}"]`);
  const text = (name, value) => {
    find(`[data-text="${name}"]`).textContent = value;
  };
  function clearPasswords() {
    for (const input of element.querySelectorAll('[type="password"]')) input.value = '';
  }

  function render() {
    // Kirjautuminen tai sen päättyminen vaihtaa näkymän puolta.
    const inside = ['in', 'confirm', 'nickname', 'password'].includes(part);
    if (state.signedIn !== inside) {
      part = state.signedIn ? 'in' : 'out';
      clearPasswords();
    }
    for (const section of element.querySelectorAll('[data-part]')) section.hidden = section.dataset.part !== part;
    find('h2').textContent = TITLES[part];
    element.setAttribute('aria-label', TITLES[part]);
    // Ilman yhteyttä nimi ja kirjautumistapa eivät ole tiedossa.
    const way = state.google ? `Kirjaudut Googlella: ${state.name}. Salasana vaihdetaan Google-tilin asetuksissa.` : `Kirjaudut sähköpostilla: ${state.name}`;
    text('who', state.name ? way : 'Kirjautunut');
    find('[data-part-button="password"]').hidden = !state.name || state.google;
    find('[data-part-button="nickname"]').textContent = state.nickname ? 'Vaihda nimimerkki' : 'Valitse nimimerkki';
    for (const level of levels) {
      const best = readRecord(level);
      find(`[data-best="${level.id}"]`).textContent = best ? resultText(level, best) : '–';
    }
    text('total', `Pisteitä yhteensä ${state.total.toLocaleString('fi-FI')}`);
    text('nickname', state.nickname || 'Ei nimimerkkiä');
    find('[data-do="leaveBoard"]').hidden = !state.nickname;
    text('save', SAVE_TEXTS[state.save]);
    text('confirm', state.google ? 'Google pyytää vielä vahvistamaan tilisi.' : 'Vahvista poisto salasanallasi.');
    const password = partOf('confirm').password;
    password.closest('label').hidden = password.disabled = state.google;
    find('.account-message').textContent = state.busy ? 'Odota hetki…' : state.error || state.notice;
  }

  function show(next) {
    // Osoitetta ei tarvitse kirjoittaa uudelleen lomakkeesta toiseen, salasana ei siirry.
    const email = partOf(part).email?.value;
    const { email: field, password } = partOf(next);
    if (field && email) field.value = email;
    clearPasswords();
    if (next === 'nickname') partOf(next).nickname.value = state.nickname;
    if (next === 'password') field.value = state.name; // salasanojen hallinta löytää oikean tilin
    part = next;
    render();
    onPartChange([field, password].find((input) => input && !input.disabled && !input.value));
  }
  function open(next) {
    account.clearMessage();
    show(next);
  }

  const submits = {
    email: ({ email, password }) => account.signInWithEmail(email.value.trim(), password.value),
    async create({ email, password }) {
      if (await account.createWithEmail(email.value.trim(), password.value) && !state.signedIn) show('email');
    },
    async reset({ email }) {
      if (await account.resetPassword(email.value.trim())) show('email');
    },
    async nickname({ nickname }) {
      if (await account.setNickname(nickname.value)) leaveNickname();
    },
    async password(form) {
      const { password, next, repeat } = form;
      if (await account.changePassword({ password: password.value, next: next.value, repeat: repeat.value })) show('in');
      else if (state.signedIn) onPartChange(password); // kentät tyhjennetään, joten aloitetaan ensimmäisestä
    },
    async confirm({ password }) {
      const removed = await account.remove(state.google ? undefined : password.value);
      if (!removed || !state.signedIn) return;
      show('in'); // vahvistus peruttiin Googlen ikkunassa
    },
  };
  element.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.busy) return;
    try {
      await submits[event.target.dataset.part](event.target);
    } finally {
      clearPasswords();
    }
  });
  function leaveNickname() {
    if (entry === 'nickname') onDone();
    else show('in');
  }
  const actions = {
    signIn: account.signIn,
    signOut: account.signOut,
    async leaveBoard() {
      if (await account.setNickname('')) leaveNickname();
    },
  };
  element.addEventListener('click', ({ target }) => {
    if (state.busy) return;
    if (target.dataset.partButton) open(target.dataset.partButton);
    else actions[target.dataset.do]?.();
  });

  return {
    element,
    /** first on kirjautuneelle ensin näytettävä osa. */
    open(first = 'in') {
      part = state.signedIn ? first : 'out';
      entry = part;
      partOf('nickname').nickname.value = state.nickname;
      render();
      account.prepare();
    },
    close: clearPasswords,
    /** Palaa lomakkeesta edelliseen näkymään ja kertoo, palasiko. */
    cancel() {
      if (!PARENT[part] || part === entry) return false;
      if (!state.busy) open(PARENT[part]);
      return true;
    },
    update(next) {
      state = next;
      render();
    },
  };
}
