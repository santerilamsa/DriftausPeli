const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // ei I, O, 0 eikä 1: ne sekoittuvat
const LENGTH = 12; // 60 bittiä: koodia ei voi löytää kokeilemalla
const PARAMETER = 'huone';
const CODE = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

/** Uusi huonekoodi. Merkkejä on 32, joten jokainen on yhtä todennäköinen. */
export function createCode(random = (bytes) => crypto.getRandomValues(bytes)) {
  return [...random(new Uint8Array(LENGTH))].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/** Koodi neljän merkin ryhmissä. */
export const showCode = (code) => code.match(/.{4}/g).join('-');

/** Pelaajan kirjoittama tai liittämä koodi tai kutsulinkki. Kelvoton on null. */
export function readCode(text) {
  const linked = new RegExp(`[?&]${PARAMETER}=([^&#\\s]*)`).exec(String(text ?? ''))?.[1];
  const code = (linked ?? String(text ?? '')).toUpperCase().replace(/[\s-]/g, '');
  return CODE.test(code) ? code : null;
}

/** Sivun osoite huoneen kanssa tai ilman (null). Muut osoitteen tiedot säilyvät. */
export function linkTo(code, address = location.href) {
  const url = new URL(address);
  if (code) url.searchParams.set(PARAMETER, showCode(code));
  else url.searchParams.delete(PARAMETER);
  url.hash = '';
  return url.href;
}
