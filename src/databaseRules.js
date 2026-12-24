/**
 * Realtime Databasen sääntöjen tulkki testeille ja kehityspalvelimelle: samat säännöt (database.rules.json) ovat
 * voimassa ilman oikeaa tietokantaa. Tämä ei kuulu julkaistuun peliin.
 *
 * Tulkki on tarkoituksella ehdoton: tyyppivirhe tai tuntematon rakenne hylkää säännön, kuten oikeakin tietokanta.
 */
const pathOf = (path) => (Array.isArray(path) ? path : path.split('/').filter(Boolean));
const isBranch = (value) => value !== null && typeof value === 'object';

/** Arvo polussa tai null. */
export function valueAt(tree, path) {
  return pathOf(path).reduce((node, key) => (isBranch(node) && Object.hasOwn(node, key) ? node[key] : null), tree);
}

/** Uusi puu, jossa polun arvo on vaihdettu. null poistaa, ja tyhjät haarat katoavat. */
export function withValue(tree, path, value) {
  const [key, ...rest] = pathOf(path);
  if (key === undefined) return tidy(value);
  const next = { ...(isBranch(tree) ? tree : null) };
  const child = withValue(next[key] ?? null, rest, value);
  if (child === null) delete next[key];
  else next[key] = child;
  return Object.keys(next).length ? next : null;
}
function tidy(value) {
  if (!isBranch(value)) return value ?? null;
  const entries = Object.entries(value).map(([key, child]) => [key, tidy(child)]).filter(([, child]) => child !== null);
  return entries.length ? Object.fromEntries(entries) : null;
}

const PIECES = /\s*(?:(\d+(?:\.\d+)?)|'((?:[^'\\]|\\.)*)'|(\/(?:[^/\\]|\\.)+\/i?)|([$A-Za-z_][\w$]*)|(===|!==|==|!=|<=|>=|&&|\|\||[-+*%<>!?:().,[\]]))/y;

/** Säännön teksti jäsennetyksi puuksi. */
function parse(text) {
  const pieces = [];
  PIECES.lastIndex = 0;
  while (PIECES.lastIndex < text.trimEnd().length) {
    const at = PIECES.lastIndex;
    const match = PIECES.exec(text);
    if (!match) throw new SyntaxError(`Tuntematon merkki kohdassa ${at}: ${text.slice(at, at + 20)}`);
    const [, number, string, regex, name, sign] = match;
    if (number !== undefined) pieces.push({ type: 'value', value: Number(number) });
    else if (string !== undefined) pieces.push({ type: 'value', value: string.replace(/\\(.)/g, '$1') });
    else if (regex) pieces.push({ type: 'value', value: new RegExp(regex.slice(1, regex.lastIndexOf('/')), regex.endsWith('i') ? 'i' : '') });
    else pieces.push(name ? { type: 'name', name } : { type: 'sign', sign });
  }
  let i = 0;
  const next = (sign) => pieces[i]?.sign === sign && Boolean(++i);
  const need = (sign) => {
    if (!next(sign)) throw new SyntaxError(`Puuttuu ${sign}: ${text}`);
  };
  const LEVELS = [['||'], ['&&'], ['===', '!==', '==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '%']];

  function choice() {
    const test = binary(0);
    if (!next('?')) return test;
    const yes = choice();
    need(':');
    return { type: 'choice', test, yes, no: choice() };
  }
  function binary(level) {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    for (;;) {
      const sign = LEVELS[level].find((candidate) => next(candidate));
      if (!sign) return left;
      left = { type: 'binary', sign, left, right: binary(level + 1) };
    }
  }
  function unary() {
    return next('!') ? { type: 'not', value: unary() } : member();
  }
  function member() {
    let node = primary();
    while (next('.')) {
      const { name } = pieces[i++];
      node = next('(') ? { type: 'call', on: node, name, args: list(')') } : { type: 'get', on: node, name };
    }
    return node;
  }
  function list(end) {
    const items = [];
    while (!next(end)) {
      if (items.length) need(',');
      items.push(choice());
    }
    return items;
  }
  function primary() {
    if (next('(')) {
      const inner = choice();
      need(')');
      return inner;
    }
    if (next('[')) return { type: 'list', items: list(']') };
    const piece = pieces[i++];
    if (!piece || piece.type === 'sign') throw new SyntaxError(`Odottamaton kohta: ${text}`);
    return piece;
  }
  const tree = choice();
  if (i < pieces.length) throw new SyntaxError(`Ylimääräistä tekstiä: ${text}`);
  return tree;
}

/** Tietokannan kohta sellaisena kuin säännöt sen näkevät. */
class Snapshot {
  constructor(tree, path) {
    this.tree = tree;
    this.path = path;
  }
  val() { return valueAt(this.tree, this.path); }
  exists() { return this.val() !== null; }
  child(path) { return new Snapshot(this.tree, [...this.path, ...pathOf(path)]); }
  parent() {
    if (!this.path.length) throw new TypeError('Juurella ei ole ylempää kohtaa');
    return new Snapshot(this.tree, this.path.slice(0, -1));
  }
  hasChild(path) { return this.child(path).exists(); }
  hasChildren(names) { return names ? names.every((name) => this.hasChild(name)) : isBranch(this.val()); }
  isNumber() { return typeof this.val() === 'number'; }
  isString() { return typeof this.val() === 'string'; }
  isBoolean() { return typeof this.val() === 'boolean'; }
}
const SNAPSHOT_CALLS = new Set(['val', 'exists', 'child', 'parent', 'hasChild', 'hasChildren', 'isNumber', 'isString', 'isBoolean']);
const TEXT_CALLS = {
  matches: (text, pattern) => pattern.test(text),
  contains: (text, part) => text.includes(part),
  beginsWith: (text, part) => text.startsWith(part),
  endsWith: (text, part) => text.endsWith(part),
};

function run(node, scope) {
  const bool = (part) => {
    const value = run(part, scope);
    if (typeof value !== 'boolean') throw new TypeError('Ehto ei ole tosi tai epätosi');
    return value;
  };
  switch (node.type) {
    case 'value': return node.value;
    case 'list': return node.items.map((item) => run(item, scope));
    case 'not': return !bool(node.value);
    case 'choice': return run(bool(node.test) ? node.yes : node.no, scope);
    case 'name': {
      if (node.name === 'null') return null;
      if (node.name === 'true' || node.name === 'false') return node.name === 'true';
      if (!Object.hasOwn(scope, node.name)) throw new ReferenceError(node.name);
      return scope[node.name];
    }
    case 'get': {
      const on = run(node.on, scope);
      if (typeof on === 'string' && node.name === 'length') return on.length;
      if (!isBranch(on) || on instanceof Snapshot) throw new TypeError(`Ei kenttää ${node.name}`);
      return on[node.name] ?? null;
    }
    case 'call': {
      const on = run(node.on, scope);
      const args = node.args.map((arg) => run(arg, scope));
      if (on instanceof Snapshot && SNAPSHOT_CALLS.has(node.name)) return on[node.name](...args);
      if (typeof on === 'string' && Object.hasOwn(TEXT_CALLS, node.name)) return TEXT_CALLS[node.name](on, ...args);
      throw new TypeError(`Ei toimintoa ${node.name}`);
    }
    default: return binary(node, scope, bool);
  }
}
function binary({ sign, left, right }, scope, bool) {
  if (sign === '&&') return bool(left) && bool(right);
  if (sign === '||') return bool(left) || bool(right);
  const [a, b] = [run(left, scope), run(right, scope)];
  if (['===', '=='].includes(sign)) return a === b;
  if (['!==', '!='].includes(sign)) return a !== b;
  const [numbers, texts] = ['number', 'string'].map((type) => typeof a === type && typeof b === type);
  if (!numbers && !(texts && sign !== '-' && sign !== '*' && sign !== '%')) throw new TypeError(`Väärät tyypit: ${sign}`);
  return { '<': () => a < b, '<=': () => a <= b, '>': () => a > b, '>=': () => a >= b, '+': () => a + b, '-': () => a - b, '*': () => a * b, '%': () => a % b }[sign]();
}

const NO_QUERY = { orderByValue: false, orderByKey: false, startAt: null, endAt: null, limitToFirst: null, limitToLast: null };
export const denied = (path) => Object.assign(new Error(`Säännöt estivät: ${path}`), { code: 'PERMISSION_DENIED' });

/**
 * rules on database.rules.json olioina. wholePath kertoo, tarkistetaanko .validate myös muutetun kohdan yläpuolelta.
 * read ja write saavat pelaajan (uid: tunniste, { uid, provider } tai null) ja palvelimen ajan (now).
 */
export function createRules({ rules }, { wholePath = true } = {}) {
  const parsed = new Map();
  const evaluate = (rule, scope) => {
    if (typeof rule === 'boolean') return rule;
    if (!parsed.has(rule)) parsed.set(rule, parse(rule));
    try {
      return run(parsed.get(rule), scope) === true;
    } catch (error) {
      if (error instanceof TypeError) return false;
      throw error; // kirjoitusvirhe säännössä ei saa näyttää kiellolta
    }
  };

  /** Sääntöpuun kohdat juuresta polun päähän: [säännöt, $-muuttujat, polku]. */
  function* along(path) {
    let node = rules;
    let names = {};
    yield [node, names, []];
    for (let i = 0; i < path.length; i++) {
      const wild = Object.keys(node ?? {}).find((key) => key.startsWith('$'));
      const known = Object.hasOwn(node ?? {}, path[i]) && !path[i].startsWith('.');
      if (!known && wild) names = { ...names, [wild]: path[i] };
      node = known ? node[path[i]] : wild ? node[wild] : null;
      yield [node, names, path.slice(0, i + 1)];
    }
  }
  /** Pelkkä tunniste on Google-tili, vieras on { uid, provider: 'anonymous' }. */
  const authOf = (user) => {
    if (user === null) return null;
    const { uid, provider } = typeof user === 'string' ? { uid: user, provider: 'google.com' } : user;
    return { uid, provider, token: { firebase: { sign_in_provider: provider } } };
  };

  function validate(before, after, path, base, touched) {
    const value = valueAt(after, path);
    if (value === null) return;
    const [node, names] = [...along(path)].at(-1);
    const rule = node?.['.validate'];
    const scope = { ...base, ...names, data: new Snapshot(before, path), newData: new Snapshot(after, path) };
    if (rule !== undefined && !evaluate(rule, scope)) throw denied(path.join('/'));
    if (touched && isBranch(value)) for (const key of Object.keys(value)) validate(before, after, [...path, key], base, true);
  }

  return {
    read(tree, path, uid, now, query = {}) {
      const parts = pathOf(path);
      const base = { auth: authOf(uid), now, root: new Snapshot(tree, []), query: { ...NO_QUERY, ...query } };
      const allowed = [...along(parts)].some(([node, names, at]) =>
        node?.['.read'] !== undefined && evaluate(node['.read'], { ...base, ...names, data: new Snapshot(tree, at) }));
      if (!allowed) throw denied(parts.join('/'));
      return valueAt(tree, parts);
    },

    /** Tekee kaikki muutokset (polku → arvo) kerralla tai ei yhtäkään. Palauttaa uuden puun. */
    write(tree, changes, uid, now) {
      const stamped = (value) => (value?.['.sv'] === 'timestamp' ? now
        : isBranch(value) ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, stamped(child)])) : value);
      const paths = Object.entries(changes).map(([path, value]) => [pathOf(path), stamped(value)]);
      const after = paths.reduce((next, [path, value]) => withValue(next, path, value), tree);
      const base = { auth: authOf(uid), now, root: new Snapshot(tree, []) };
      for (const [path] of paths) {
        const steps = [...along(path)];
        const allowed = steps.some(([node, names, at]) => node?.['.write'] !== undefined
          && evaluate(node['.write'], { ...base, ...names, data: new Snapshot(tree, at), newData: new Snapshot(after, at) }));
        if (!allowed) throw denied(path.join('/'));
        if (wholePath) for (let i = 0; i < path.length; i++) validate(tree, after, path.slice(0, i), base, false);
        validate(tree, after, path, base, true);
      }
      return after;
    },
  };
}
