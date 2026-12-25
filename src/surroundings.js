import * as THREE from 'three';

const PROBE_SPACING = 46; // kuvauspaikkojen väli radan varrella (m)
const SIZE = 128;
const EYE = 1.1; // kuvauskorkeus (m)
const DAY_TONE = 0.66;
const RADIUS = 26; // etäisyys, jolla ympäristön ajatellaan olevan: valot liukuvat korin yli auton liikkuessa

/** Kahden lähimmän kuvauspaikan numerot ja painotus, kun auto on kohdassa progress (0…1) kierrosta. */
export function pickProbes(progress, count) {
  const place = (((progress % 1) + 1) % 1) * count;
  const first = Math.floor(place) % count;
  return { first, second: (first + 1) % count, mix: place - Math.floor(place) };
}

/** Ympäristökuvat varjostimessa. seenFrom katsoo kuvaa kohdasta at suuntaan ray ja korjaa kuvauspaikan eron. */
export const PROBES = /* glsl */ `
  uniform samplerCube probeA;
  uniform samplerCube probeB;
  uniform vec3 placeA;
  uniform vec3 placeB;
  uniform float probeMix;
  vec3 seenFrom(samplerCube probe, vec3 place, vec3 at, vec3 ray, float blur, float lowest) {
    vec3 from = at - place;
    float along = dot(from, ray);
    float t = -along + sqrt(max(along * along - dot(from, from) + ${(RADIUS ** 2).toFixed(1)}, 1.0));
    vec3 toward = from + ray * t;
    toward.y = max(toward.y, lowest);
    return textureCube(probe, toward, blur).rgb;
  }
  /** lowest rajaa katseen: maan pinta ei saa peilata maata (m kuvauspaikan yläpuolella). */
  vec3 surroundings(vec3 at, vec3 ray, float blur, float lowest) {
    // Suurimman osan matkasta riittää yksi kuva; ristihäivytys tehdään kuvauspaikkojen puolivälissä.
    float share = smoothstep(0.3, 0.7, probeMix);
    vec3 seen = vec3(0.0);
    if (share < 1.0) seen += (1.0 - share) * seenFrom(probeA, placeA, at, ray, blur, lowest);
    if (share > 0.0) seen += share * seenFrom(probeB, placeB, at, ray, blur, lowest);
    return seen;
  }
`;

/**
 * Ympäristön heijastukset auton maalissa ja laseissa. Kentän varrelta kuvataan etukäteen pieniä
 * ympäristökuvia, joten ajon aikana maisemaa ei piirretä uudelleen.
 */
export function createSurroundings(renderer, scene) {
  let daylight = false;
  const targets = []; // kentät käyttävät samoja kuvia, ja pisin rata määrää niiden määrän
  const addTarget = () => targets.push(new THREE.WebGLCubeRenderTarget(SIZE, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  }));
  addTarget();
  const eye = new THREE.CubeCamera(0.3, 500, targets[0]);
  const uniforms = {
    probeA: { value: null },
    probeB: { value: null },
    placeA: { value: new THREE.Vector3() },
    placeB: { value: new THREE.Vector3() },
    probeMix: { value: 0 },
    lampGlare: { value: 1.6 },
    baseTone: { value: 1 },
  };
  let samples = null;
  let places = [];
  let captured = 0;

  function capture(setCarVisible) {
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    setCarVisible(false);
    // Märkä tie lukee samoja kuvia, eikä kuvaa voi lukea sitä piirrettäessä.
    uniforms.probeA.value = uniforms.probeB.value = null;
    eye.renderTarget = targets[captured];
    eye.position.copy(places[captured]);
    eye.update(renderer, scene);
    setCarVisible(true);
    renderer.shadowMap.autoUpdate = shadows;
    captured++;
  }

  return {
    uniforms,

    /** Pimeässä kirkkaat valot korostuvat autossa. Päivällä kirkas taivas ei saa polttaa maalia puhki. */
    setDaylight(on) {
      daylight = on;
      uniforms.lampGlare.value = on ? -0.4 : 1.6;
      uniforms.baseTone.value = on ? DAY_TONE : 1; // maalin oma väri pysyy syvänä taivaan heijastuksen alla
    },

    /** Maalin kirkkaus päivän varjoissa, 1 = valossa. */
    setPaint(level) {
      if (daylight) uniforms.baseTone.value = DAY_TONE * level;
    },

    /** Uusi kenttä: kuvat otetaan uudelleen work-kutsuilla. */
    begin(track) {
      samples = track.samples;
      const count = Math.round(track.length / PROBE_SPACING);
      while (targets.length < count) addTarget();
      places = Array.from({ length: count }, (_, i) => {
        const { x, y, z } = samples[Math.round((i / count) * samples.length)].position;
        return new THREE.Vector3(x, y + (track.room?.eye ?? EYE), z);
      });
      captured = 0;
    },

    /** Aloittaa maiseman varjostinten käännöksen ympäristökuvia varten. */
    compile(object) {
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(targets[0]);
      renderer.compile(object, eye.children[0], scene);
      renderer.setRenderTarget(target);
    },

    /** Ottaa enintään count puuttuvaa kuvaa. */
    work(setCarVisible, count = 1) {
      for (let i = 0; i < count && captured < places.length; i++) capture(setCarVisible);
    },

    update({ x, z }) {
      let best = 0;
      let bestDistance = Infinity;
      samples.forEach(({ position }, i) => {
        const distance = (position.x - x) ** 2 + (position.z - z) ** 2;
        if (distance < bestDistance) [best, bestDistance] = [i, distance];
      });
      const { first, second, mix } = pickProbes(best / samples.length, places.length);
      if (!captured) return;
      const [a, b] = [first, second].map((i) => Math.min(i, captured - 1));
      uniforms.probeA.value = targets[a].texture;
      uniforms.probeB.value = targets[b].texture;
      uniforms.placeA.value.copy(places[a]);
      uniforms.placeB.value.copy(places[b]);
      uniforms.probeMix.value = mix;
    },

    /**
     * Lisää materiaaliin heijastuksen. facing on heijastus suoraan edestä katsottuna, gloss kirkkaus.
     * tone kirkastaa omaa väriä. Läpinäkyvä (clear) pinta peittää sitä enemmän, mitä kirkkaampi heijastus siinä on.
     */
    apply(material, { facing, gloss, tone = 1, dirty, clear }) {
      const compile = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, ...rest) => {
        compile.call(material, shader, ...rest);
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${PROBES}\nuniform float lampGlare;\nuniform float baseTone;`)
          .replace('#include <opaque_fragment>', /* glsl */ `
            {
              vec3 eyeRay = normalize(vViewPosition);
              vec3 bounce = inverseTransformDirection(reflect(-eyeRay, normal), viewMatrix);
              vec3 at = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
              vec3 mirrored = surroundings(at, bounce, 0.0, -1000.0);
              mirrored = min(mirrored, vec3(6.0));
              mirrored *= 1.0 + lampGlare * dot(mirrored, vec3(0.333)); // lamput ja neonit kirkkaina pisteinä
              float grazing = pow(1.0 - clamp(dot(normal, eyeRay), 0.0, 1.0), 5.0);
              float amount = mix(${facing.toFixed(3)}, 1.0, grazing) * ${gloss.toFixed(2)};
              vec3 shine = mirrored * amount${dirty ? ' * (1.0 - dirt)' : ''};
              outgoingLight = outgoingLight * baseTone${tone === 1 ? '' : ` * ${tone.toFixed(2)}`} + shine;
              ${clear ? 'diffuseColor.a = max(diffuseColor.a, clamp(1.4 * max(shine.r, max(shine.g, shine.b)), 0.0, 1.0));' : ''}
            }
            #include <opaque_fragment>
          `);
      };
      material.customProgramCacheKey = () => `${key}|surroundings ${facing} ${gloss} ${tone} ${dirty} ${clear}`;
    },
  };
}
