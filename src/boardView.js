import { CARS } from './cars.js';
import { categoriesOf, categoryOf } from './categories.js';
import { DIRECTIONS, FORWARD, hasDirections, inDirection } from './direction.js';
import { RANK_LIMIT } from './leaderboard.js';
import { isTimed, resultText } from './results.js';

/** Auton nimi ilman merkkiä mahtuu kapeaan sarakkeeseen. */
export const carName = (id) => CARS.find((car) => car.id === id)?.name.split(' ').slice(1).join(' ') ?? '';

/** Miten pelaajan oma tulos pääsee listalle, tai '' kun se on jo siellä. */
export function boardAdvice({ signedIn, nickname }) {
  if (!signedIn) return 'Kirjaudu ja valitse nimimerkki, niin tuloksesi pääsevät tulostaululle.';
  return nickname ? '' : 'Valitse nimimerkki, niin tuloksesi pääsevät tulostaululle.';
}

/** Valikon näkymä kenttien parhaille driftipisteille. Lista haetaan vain, kun se avataan tai kenttä vaihtuu. */
export function createBoardView(account, levels, readRecord) {
  const categories = categoriesOf(levels);
  const element = document.createElement('div');
  element.className = 'menu-panel board';
  element.dataset.view = 'board';
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Parhaat pisteet');
  element.innerHTML = `
    <h2>Parhaat pisteet</h2>
    <div class="board-levels" role="group" aria-label="Kategoria">
      ${categories.map(({ id, name }) => `<button type="button" data-board-category="${id}">${name}</button>`).join('')}
    </div>
    <div class="board-levels" role="group" aria-label="Kenttä">
      ${levels.map(({ id, name }) => `<button type="button" data-board-level="${id}">${name}</button>`).join('')}
    </div>
    <div class="board-levels" role="group" aria-label="Ajosuunta" data-part="directions">
      ${DIRECTIONS.map(([id, name]) => `<button type="button" data-board-direction="${id}">${name}</button>`).join('')}
    </div>
    <div class="board-list">
      <table>
        <thead><tr><th>Sija</th><th>Nimimerkki</th><th>Auto</th><th>Pisteet</th></tr></thead>
        <tbody></tbody>
      </table>
      <p class="board-status" role="status"></p>
      <button type="button" data-do="retry">Yritä uudelleen</button>
    </div>
    <p class="board-own"></p>
    <div class="pair">
      <button class="primary" type="button" data-action="closeBoard">Takaisin</button>
      <button type="button" data-action="joinBoard"></button>
    </div>`;
  const find = (selector) => element.querySelector(selector);

  let direction = FORWARD;
  let level = levels[0]; // valittuun ajosuuntaan
  const choose = (next) => {
    level = inDirection(next, direction);
  };
  let state = account.state();
  let result = null;
  let status = '';
  let failed = false;
  let latest = 0; // vain viimeisin haku saa näkyä

  function rowOf({ name, car, score, mine }, i) {
    const row = document.createElement('tr');
    if (mine) row.className = 'mine';
    // Nimi on toisen pelaajan kirjoittama: aina tekstinä, ei koskaan HTML:nä.
    row.append(...[`${i + 1}.`, name, carName(car), resultText(level, score)].map((text) => {
      const cell = document.createElement('td');
      cell.textContent = text;
      return cell;
    }));
    return row;
  }

  function ownText() {
    const record = readRecord(level);
    const own = record ? `Oma ennätyksesi ${resultText(level, record)}.` : `Sinulla ei ole vielä ${isTimed(level) ? 'aikaa' : 'pisteitä'} tältä kentältä.`;
    const rank = !result?.rank ? '' : result.rank > RANK_LIMIT ? `Sijasi on yli ${RANK_LIMIT}.` : `Sijasi on ${result.rank}.`;
    return [own, rank, state.available ? boardAdvice(state) : ''].filter(Boolean).join(' ');
  }

  function render() {
    const category = categoryOf(level);
    for (const button of element.querySelectorAll('[data-board-category]')) {
      button.setAttribute('aria-pressed', button.dataset.boardCategory === category);
    }
    find('table').classList.toggle('riding', Boolean(level.ride)); // omalla ajoneuvolla autoa ei tarvitse kertoa
    for (const button of element.querySelectorAll('[data-board-level]')) {
      button.setAttribute('aria-pressed', button.dataset.boardLevel === level.id);
      button.hidden = !categories.find(({ id }) => id === category).levels.some(({ id }) => id === button.dataset.boardLevel);
    }
    find('[data-part="directions"]').hidden = !hasDirections(level);
    for (const button of element.querySelectorAll('[data-board-direction]')) button.setAttribute('aria-pressed', button.dataset.boardDirection === direction);
    const title = isTimed(level) ? 'Parhaat ajat' : 'Parhaat pisteet';
    find('h2').textContent = title;
    element.setAttribute('aria-label', title);
    find('th:last-child').textContent = isTimed(level) ? 'Aika' : 'Pisteet';
    const rows = result?.rows ?? [];
    find('tbody').replaceChildren(...rows.map(rowOf));
    find('table').hidden = !rows.length;
    find('.board-status').textContent = status;
    find('[data-do="retry"]').hidden = !failed;
    find('.board-own').textContent = ownText();
    const join = find('[data-action="joinBoard"]');
    join.hidden = !state.available;
    join.textContent = !state.signedIn ? 'Kirjaudu' : state.nickname ? 'Vaihda nimimerkki' : 'Valitse nimimerkki';
  }

  async function load() {
    latest += 1;
    const current = latest;
    result = null;
    failed = false;
    if (!state.available) {
      status = 'Muiden pelaajien tulokset eivät ole käytössä tässä osoitteessa. Näet omat ennätyksesi tästä selaimesta.';
      render();
      return;
    }
    status = 'Haetaan tuloksia…';
    render();
    try {
      const loaded = await account.board(level);
      if (current !== latest) return;
      result = loaded;
      status = result.rows.length ? '' : 'Tällä kentällä ei ole vielä tuloksia.';
    } catch {
      if (current !== latest) return;
      failed = true;
      status = 'Tuloksia ei saatu haettua. Tarkista verkkoyhteys.';
    }
    render();
  }

  element.addEventListener('click', ({ target }) => {
    if (target.dataset.boardLevel) {
      choose(levels.find(({ id }) => id === target.dataset.boardLevel));
      load();
    } else if (target.dataset.boardCategory) {
      choose(categories.find(({ id }) => id === target.dataset.boardCategory).levels[0]);
      load();
    } else if (target.dataset.boardDirection) {
      direction = target.dataset.boardDirection;
      choose(levels.find(({ id }) => id === level.id));
      load();
    } else if (target.dataset.do === 'retry') {
      find('.primary').focus(); // painettu painike katoaa
      load();
    }
  });

  return {
    element,
    open(id = level.id, way = direction) {
      direction = way;
      choose(levels.find((candidate) => candidate.id === id));
      load();
    },
    update(next) {
      state = next;
      render();
    },
  };
}
