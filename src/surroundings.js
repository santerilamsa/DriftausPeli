import * as THREE from 'three';

const PROBE_SPACING = 46; // kuvauspaikkojen väli radan varrella (m)
const SIZE = 128;
const EYE = 1.1; // kuvauskorkeus (m)
const RADIUS = 26; // etäisyys, jolla ympäristön ajatellaan olevan: valot liukuvat korin yli auton liikkuessa

/** Kahden lähimmän kuvauspaikan numerot ja painotus, kun auto on kohdassa progress (0…1) kierrosta. */
export function pickProbes(progress, count) {
  const place = (((progress % 1) + 1) % 1) * count;
  const first = Math.floor(place) % count;
  return { first, second: (first + 1) % count, mix: place - Math.floor(place) };
}

/**
 * Ympäristön heijastukset auton maalissa ja laseissa. Kentän varrelta kuvataan etukäteen pieniä
 * ympäristökuvia, joten ajon aikana maisemaa ei piirretä uudelleen.
 */
export function createSurroundings(renderer, scene) {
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
  };
  let samples = null;
  let places = [];
  let captured = 0;

  function capture(setCarVisible) {
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    setCarVisible(false);
    eye.renderTarget = targets[captured];
    eye.position.copy(places[captured]);
    eye.update(renderer, scene);
    setCarVisible(true);
    renderer.shadowMap.autoUpdate = shadows;
    captured++;
  }

  return {
    /** Uusi kenttä: kuvat otetaan uudelleen work-kutsuilla. */
    begin(track) {
      samples = track.samples;
      const count = Math.round(track.length / PROBE_SPACING);
      while (targets.length < count) addTarget();
      places = Array.from({ length: count }, (_, i) => {
        const { x, y, z } = samples[Math.round((i / count) * samples.length)].position;
        return new THREE.Vector3(x, y + EYE, z);
      });
      captured = 0;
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
     * Läpinäkyvä (clear) pinta peittää sitä enemmän, mitä kirkkaampi heijastus siinä on.
     */
    apply(material, { facing, gloss, dirty, clear }) {
      const compile = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, ...rest) => {
        compile.call(material, shader, ...rest);
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', /* glsl */ `#include <common>
            uniform samplerCube probeA;
            uniform samplerCube probeB;
            uniform vec3 placeA;
            uniform vec3 placeB;
            uniform float probeMix;
            vec3 seenFrom(samplerCube probe, vec3 place, vec3 at, vec3 ray) {
              vec3 from = at - place;
              float along = dot(from, ray);
              float t = -along + sqrt(max(along * along - dot(from, from) + ${(RADIUS ** 2).toFixed(1)}, 1.0));
              return textureCube(probe, from + ray * t).rgb;
            }
          `)
          .replace('#include <opaque_fragment>', /* glsl */ `
            {
              vec3 eyeRay = normalize(vViewPosition);
              vec3 bounce = inverseTransformDirection(reflect(-eyeRay, normal), viewMatrix);
              vec3 at = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
              vec3 mirrored = mix(seenFrom(probeA, placeA, at, bounce), seenFrom(probeB, placeB, at, bounce), probeMix);
              mirrored = min(mirrored, vec3(6.0));
              mirrored *= 1.0 + 1.6 * dot(mirrored, vec3(0.333)); // lamput ja neonit kirkkaina pisteinä
              float grazing = pow(1.0 - clamp(dot(normal, eyeRay), 0.0, 1.0), 5.0);
              float amount = mix(${facing.toFixed(3)}, 1.0, grazing) * ${gloss.toFixed(2)};
              vec3 shine = mirrored * amount${dirty ? ' * (1.0 - dirt)' : ''};
              outgoingLight += shine;
              ${clear ? 'diffuseColor.a = max(diffuseColor.a, clamp(1.4 * max(shine.r, max(shine.g, shine.b)), 0.0, 1.0));' : ''}
            }
            #include <opaque_fragment>
          `);
      };
      material.customProgramCacheKey = () => `${key}|surroundings ${facing} ${gloss} ${dirty} ${clear}`;
    },
  };
}
