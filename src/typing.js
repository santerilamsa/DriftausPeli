/** Kirjoittaako pelaaja tekstikenttään? Silloin näppäimet kuuluvat kentälle eivätkä pelille. */
export const isTyping = ({ target }) =>
  target?.tagName === 'INPUT' && ['text', 'email', 'password'].includes(target.type);
