import { nearestSample } from './barriers.js';

const FADE = 9; // m; kaiku voimistuu ja vaimenee suuaukoilla

/**
 * Kentän kaikuvat osuudet. Kenttä kertoo ne osuuksina kierroksesta [alku, loppu]: ensisijaisesti kohdassa echo,
 * muuten käytetään tunnelin paikkaa theme.tunnel. Negatiivinen alku tarkoittaa, että osuus alkaa ennen lähtöpaikkaa.
 * Kenttä ilman kumpaakaan ei kaiu.
 */
export function createEchoZone(track, { echo, theme }) {
  const { samples, length } = track.forward ?? track; // osuudet on annettu tavalliseen ajosuuntaan
  const range = echo ?? theme?.tunnel;
  if (!range) return { at: () => 0 };
  const count = samples.length;
  const spacing = length / count;
  const [first, last] = range.map((part) => part * count);
  let index = null;

  return {
    /** Kuinka syvällä tunnelissa auto on: 0 ulkona, 1 sisällä. */
    at({ x, z }) {
      const near = index === null ? null : nearestSample(samples, x, z, index, 10);
      const { position } = samples[near ?? 0];
      // Uusi kierros alkaa muualta kuin mihin auto jäi, joten silloin kohta haetaan koko radalta.
      const lost = near === null || Math.hypot(position.x - x, position.z - z) > 30;
      index = lost ? nearestSample(samples, x, z, 0, Math.ceil(count / 2)) : near;
      const inside = (at) => Math.min(at - first, last - at) * spacing;
      const depth = Math.max(inside(index), inside(index - count));
      return Math.min(Math.max(0.5 + depth / FADE, 0), 1);
    },
  };
}
