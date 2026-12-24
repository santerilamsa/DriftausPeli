import * as THREE from 'three';
import { HEADLIGHT } from './headlights.js';

const TEXEL = 0.9; // kartan ruudun suurin leveys (m)
const MARGIN = 45; // kartan reuna radan ulkopuolella (m)
const REACH = 34; // valon kantama (m)
const NOWHERE = THREE.DataUtils.toHalfFloat(1e4); // paikka, jonne yhdenkään lampun valo ei yllä
const BRIGHTNESS = 560;
const SPILL = 0.2; // kuvun ohi joka suuntaan karkaava valo

const LAMP_AGE = [0.34, 0.42, 0.62]; // vanhan ja uuden lampun sävyn ero

/** Lampun ikä 0…1 paikan perusteella. Paikka pyöristetään kartan tarkkuuteen. */
export function lampAge({ x, z }) {
  const [a, b] = [x, z].map((value) => Math.floor(THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(value))));
  return (((a * 0.7549 + b * 0.5698) % 1) + 1) % 1;
}

/**
 * Lampun yksilöllinen sävy: vanhat lamput ovat himmeämpiä ja keltaisempia kuin uudet. Sama kaava on varjostimessa,
 * joten hehku ja valo ovat samanväriset.
 */
export function lampTone({ x, z }, tone = new THREE.Color()) {
  const age = lampAge({ x, z });
  return tone.setRGB(1.08 - LAMP_AGE[0] * age, 1.08 - LAMP_AGE[1] * age, 1.12 - LAMP_AGE[2] * age);
}

/** Katuvalojen ja ajovalojen yhteinen osa: lampLight laskee pisteeseen place osuvan valon lampulle number. */
const LAMPS = /* glsl */ `
  uniform sampler2D lampMap;
  uniform vec3 lampArea;
  uniform vec3 lampColor;
  uniform float lampHeight;
  uniform float lampAbove;
  uniform bool lampLevels;
  uniform bool lampPair;
  uniform vec3 lampAge;
  ${HEADLIGHT}
  vec3 lampTone(vec2 at) {
    float age = fract(dot(floor(at), vec2(0.7549, 0.5698)));
    return vec3(1.08, 1.08, 1.12) - lampAge * age;
  }
  /** Suora valo (rgb) ja kuvun ohi karkaavan valon määrä (a). direction on suunta lamppuun. */
  vec4 lampLight(vec4 stored, int number, vec3 place, out vec3 direction) {
    vec2 at = number == 0 ? stored.rg : stored.ba;
    float lampTop = lampLevels ? stored.b : lampAbove > 0.0 ? place.y + lampAbove : lampHeight;
    vec3 toLamp = vec3(at.x - place.x, lampTop - place.y, at.y - place.z);
    float d2 = dot(toLamp, toLamp);
    direction = toLamp * inversesqrt(d2);
    float fade = clamp(1.0 - d2 * d2 / ${(REACH ** 4).toFixed(1)}, 0.0, 1.0);
    if (fade <= 0.0) return vec4(0.0);
    fade *= fade;
    if (lampLevels) fade *= smoothstep(-0.8, 0.8, toLamp.y); // ylempää rinnettä alempi lamppu ei valaise
    // Kuvun optiikka levittää valon tien suuntaan, ja kuvun reuna katkaisee sen pehmeästi.
    float cone = smoothstep(0.34, 0.9, direction.y);
    return vec4(lampColor * lampTone(at) * (${BRIGHTNESS.toFixed(1)} * cone * fade / d2), ${(BRIGHTNESS * SPILL).toFixed(1)} * fade / (d2 + 8.0));
  }
`;

/**
 * Kaikkien katuvalojen valaistus yhdellä tekstuurihaulla. Karttaan on tallennettu ylhäältä katsottuna
 * kahden lähimmän lampun paikat, joten varjostin laskee valon tarkasti ilman erillisiä valonlähteitä
 * eikä lamppujen väliin jää valon rajaa. Samassa kohdassa lasketaan auton ajovalot (headlights.js).
 */
export function createLampLighting(headlights) {
  const uniforms = {
    ...headlights,
    lampMap: { value: null },
    lampArea: { value: new THREE.Vector3() }, // kartan kulma (x, z) ja 1 / leveys
    lampColor: { value: new THREE.Color() },
    lampHeight: { value: 0 },
    lampAbove: { value: 0 }, // jos suurempi kuin 0, lamput ovat aina näin korkealla valaistavan kohdan yllä (rinteiden mastot)
    lampLevels: { value: false }, // lamput ovat eri korkeuksilla: kartassa on yhden lampun x, z ja korkeus
    lampAge: { value: new THREE.Vector3() }, // kuinka paljon vanhin lamppu eroaa uudesta (lampTone)
    lampPair: { value: false }, // lasketaanko kaksi lamppua myös muille kuin maapinnoille
  };

  /**
   * ground: maan pinta, jolle lasketaan aina kaksi lähintä lamppua. retro: kuinka voimakkaasti pinta
   * heijastaa ajovalot takaisin kuljettajalle, kuten merkit ja tiemaalaukset. beams: osuvatko ajovalot
   * pintaan; auton omaan koriin ne eivät osu. dim himmentää ajovaloa vaalealla lumella. lamps = false: pinta saa lamppujen valon muualta (parkingLight.js).
   */
  function light(shader, { ground, retro = 0, beams = true, lamps = true, dim = 1 }) {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LAMPS}`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        {
          vec3 place = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
          ${lamps ? /* glsl */ `vec4 stored = texture2D(lampMap, (place.xz - lampArea.xy) * lampArea.z);
          for (int i = 0; i < 2; i++) {
            if (i == 1 && ${ground ? 'lampLevels' : '!lampPair'}) break;
            vec3 direction;
            vec4 shone = lampLight(stored, i, place, direction);
            if (shone.a > 0.0) {
              IncidentLight lamp;
              lamp.color = shone.rgb;
              lamp.direction = (viewMatrix * vec4(direction, 0.0)).xyz;
              lamp.visible = true;
              RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
              float wrap = 0.55 + 0.45 * dot(geometryNormal, lamp.direction);
              reflectedLight.indirectDiffuse += lampColor * (shone.a * wrap) * BRDF_Lambert(material.diffuseColor);
            }
          }` : ''}
          ${beams ? /* glsl */ `
          vec3 ray = place - headPlace;
          vec2 beam = headBeam(ray);
          ${ground ? /* glsl */ `
            // Kohoumat, kuten kivet ja urat, näkyvät loivassa valossa.
            float tilt = clamp(1.0 + 1.6 * dot(geometryNormal - (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, (viewMatrix * vec4(normalize(-ray), 0.0)).xyz), 0.35, 1.9);
            float steep = clamp(1.6 - 1.6 * inverseTransformDirection(geometryNormal, viewMatrix).y, 0.0, 1.0);
            float lit = mix(beam.y * tilt * ${(1 + retro).toFixed(2)}, beam.x * max(dot(geometryNormal, (viewMatrix * vec4(normalize(-ray), 0.0)).xyz), 0.0), steep);
          ` : /* glsl */ `
            float lit = beam.x * max(dot(geometryNormal, (viewMatrix * vec4(normalize(-ray), 0.0)).xyz), 0.0);
            ${retro ? `lit += beam.x * ${retro.toFixed(1)} * (1.0 + 0.0012 * dot(ray, ray));` : ''}
          `}
          reflectedLight.directDiffuse += headColor * lit * BRDF_Lambert(material.diffuseColor)${dim === 1 ? '' : ` * ${dim.toFixed(2)}`};
          ` : ''}
        }
      `);
  }

  /** Lehvästön valaistus kärkipisteissä: päällekkäisiä lehtiä on paljon, joten kuvapisteissä ei lasketa mitään ylimääräistä. */
  function lightFoliage(shader) {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${LAMPS}\nvarying vec3 vNight;`)
      .replace('#include <fog_vertex>', /* glsl */ `#include <fog_vertex>
        {
          vec3 place = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          vec3 facing = inverseTransformDirection(normalize(transformedNormal), viewMatrix);
          vec3 direction;
          vec4 shone = lampLight(texture2D(lampMap, (place.xz - lampArea.xy) * lampArea.z), 0, place, direction);
          float toward = dot(facing, direction);
          vNight = shone.rgb * max(toward, 0.0) + lampColor * shone.a * (0.55 + 0.45 * toward);
          vec3 ray = place - headPlace;
          // Neulaset ja lehdet päästävät osan valosta lävitseen.
          vNight += headColor * headBeam(ray).x * (0.4 + 0.6 * max(dot(facing, normalize(-ray)), 0.0));
        }
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNight;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += vNight * BRDF_Lambert(material.diffuseColor);');
  }

  return {
    uniforms,

    /** lamps: lamppujen paikat (Vector3), kaikki samalla korkeudella. power säätää kirkkauden, esimerkiksi lumelle, pair valaisee kaikki pinnat kahdella lampulla, ja age on vanhan ja uuden lampun sävyn ero. */
    setLamps(lamps, color, power = 1, pair = false, age = LAMP_AGE) {
      const levels = lamps.some(({ y }) => Math.abs(y - lamps[0].y) > 0.01);
      const xs = lamps.map(({ x }) => x);
      const zs = lamps.map(({ z }) => z);
      const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN];
      const width = Math.max(Math.max(...xs) - left, Math.max(...zs) - top) + MARGIN;
      const size = Math.ceil(width / TEXEL);
      const texel = width / size;
      const data = new Uint16Array(size * size * 4).fill(NOWHERE);
      const best = new Float32Array(size * size * 2).fill(Infinity); // lähimmän ja toiseksi lähimmän etäisyys
      const around = Math.ceil(REACH / texel) + 1;
      // Jokainen lamppu merkitään vain niihin ruutuihin, joihin sen valo yltää.
      for (const lamp of lamps) {
        const [x, z] = [lamp.x, lamp.z].map(THREE.DataUtils.toHalfFloat);
        const [middle, line] = [Math.floor((lamp.x - left) / texel), Math.floor((lamp.z - top) / texel)];
        for (let row = Math.max(line - around, 0); row <= Math.min(line + around, size - 1); row++) {
          for (let column = Math.max(middle - around, 0); column <= Math.min(middle + around, size - 1); column++) {
            const i = row * size + column;
            const distance = (left + (column + 0.5) * texel - lamp.x) ** 2 + (top + (row + 0.5) * texel - lamp.z) ** 2;
            if (distance >= best[i * 2 + 1]) continue;
            const nearest = distance < best[i * 2];
            if (nearest) {
              best[i * 2 + 1] = best[i * 2];
              data[i * 4 + 2] = data[i * 4];
              data[i * 4 + 3] = data[i * 4 + 1];
            }
            const slot = nearest ? 0 : 1;
            best[i * 2 + slot] = distance;
            if (levels) {
              if (slot === 0) data.set([x, z, THREE.DataUtils.toHalfFloat(lamp.y)], i * 4);
              continue;
            }
            data[i * 4 + slot * 2] = x;
            data[i * 4 + slot * 2 + 1] = z;
          }
        }
      }
      uniforms.lampMap.value?.dispose();
      const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
      map.magFilter = map.minFilter = THREE.NearestFilter;
      map.needsUpdate = true;
      uniforms.lampMap.value = map;
      uniforms.lampArea.value.set(left, top, 1 / width);
      uniforms.lampColor.value.set(color).multiplyScalar(power);
      uniforms.lampAge.value.set(...age);
      uniforms.lampHeight.value = lamps[0].y;
      uniforms.lampLevels.value = levels;
      uniforms.lampPair.value = pair && !levels;
    },

    /** Lisää katuvalot ja ajovalot kaikkiin kappaleen materiaaleihin, jotka reagoivat valoon. */
    apply(object) {
      object.traverse(({ material }) => {
        if (material?.userData.headlit) Object.assign(material.uniforms, headlights);
        if (!material || material.userData.lampLit) return;
        if (!material.isMeshLambertMaterial && !material.isMeshStandardMaterial) return;
        material.userData.lampLit = true;
        const { onBeforeCompile } = material;
        // Katuvalojen välissä valon raja näkyy vain maassa, joten muualla riittää lähin lamppu.
        // Kirkkaiden valonheittimien raja näkyisi myös autossa, joten niille lasketaan kaksi.
        const { ground = false, retro = 0, foliage = false, lamps = true, beams = true, dim = 1 } = material.userData;
        const key = `${material.customProgramCacheKey()}-lamps-${ground}-${retro}-${foliage}${lamps ? '' : '-dark'}${beams ? '' : '-beamless'}${dim === 1 ? '' : `-${dim}`}`;
        material.onBeforeCompile = (shader, renderer) => {
          onBeforeCompile.call(material, shader, renderer);
          if (foliage) lightFoliage(shader);
          else light(shader, { ground, retro, lamps, dim, beams: beams && material.isMeshLambertMaterial === true });
        };
        material.customProgramCacheKey = () => key;
      });
    },
  };
}
