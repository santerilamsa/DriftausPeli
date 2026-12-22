import * as THREE from 'three';

const MAP_SIZE = 512;
const MARGIN = 45; // kartan reuna radan ulkopuolella (m)
const REACH = 34; // valon kantama (m)
const BRIGHTNESS = 560;
const SPILL = 0.2; // kuvun ohi joka suuntaan karkaava valo

/**
 * Kaikkien katuvalojen valaistus yhdellä tekstuurihaulla. Karttaan on tallennettu ylhäältä katsottuna
 * lähimmän lampun paikka, joten varjostin laskee valon tarkasti ilman erillisiä valonlähteitä.
 */
export function createLampLighting() {
  const uniforms = {
    lampMap: { value: null },
    lampArea: { value: new THREE.Vector3() }, // kartan kulma (x, z) ja 1 / leveys
    lampColor: { value: new THREE.Color() },
    lampHeight: { value: 0 },
  };

  function light(shader) {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D lampMap;
        uniform vec3 lampArea;
        uniform vec3 lampColor;
        uniform float lampHeight;
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        {
          vec3 place = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
          vec2 across = texture2D(lampMap, (place.xz - lampArea.xy) * lampArea.z).rg - place.xz;
          vec3 toLamp = vec3(across.x, lampHeight - place.y, across.y);
          float d2 = dot(toLamp, toLamp);
          float fade = clamp(1.0 - d2 * d2 / ${(REACH ** 4).toFixed(1)}, 0.0, 1.0);
          if (fade > 0.0) {
            fade *= fade;
            vec3 direction = toLamp * inversesqrt(d2);
            IncidentLight lamp;
            lamp.color = lampColor * (${BRIGHTNESS.toFixed(1)} * smoothstep(0.40, 0.95, direction.y) * fade / d2);
            lamp.direction = (viewMatrix * vec4(direction, 0.0)).xyz;
            lamp.visible = true;
            RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
            float wrap = 0.55 + 0.45 * dot(geometryNormal, lamp.direction);
            reflectedLight.indirectDiffuse += lampColor * (${(BRIGHTNESS * SPILL).toFixed(1)} * wrap * fade / (d2 + 8.0))
              * BRDF_Lambert(material.diffuseColor);
          }
        }
      `);
  }

  return {
    uniforms,

    /** lamps: lamppujen paikat (Vector3), kaikki samalla korkeudella. power säätää kirkkauden, esimerkiksi lumelle. */
    setLamps(lamps, color, power = 1) {
      const xs = lamps.map(({ x }) => x);
      const zs = lamps.map(({ z }) => z);
      const [left, top] = [Math.min(...xs) - MARGIN, Math.min(...zs) - MARGIN];
      const width = Math.max(Math.max(...xs) - left, Math.max(...zs) - top) + MARGIN;
      const data = new Uint16Array(MAP_SIZE * MAP_SIZE * 2);
      for (let row = 0; row < MAP_SIZE; row++) {
        const z = top + ((row + 0.5) / MAP_SIZE) * width;
        for (let column = 0; column < MAP_SIZE; column++) {
          const x = left + ((column + 0.5) / MAP_SIZE) * width;
          let best = Infinity;
          let nearest = null;
          for (const lamp of lamps) {
            const distance = (lamp.x - x) ** 2 + (lamp.z - z) ** 2;
            if (distance < best) {
              best = distance;
              nearest = lamp;
            }
          }
          const i = (row * MAP_SIZE + column) * 2;
          data[i] = THREE.DataUtils.toHalfFloat(nearest.x);
          data[i + 1] = THREE.DataUtils.toHalfFloat(nearest.z);
        }
      }
      uniforms.lampMap.value?.dispose();
      const map = new THREE.DataTexture(data, MAP_SIZE, MAP_SIZE, THREE.RGFormat, THREE.HalfFloatType);
      map.magFilter = map.minFilter = THREE.NearestFilter;
      map.needsUpdate = true;
      uniforms.lampMap.value = map;
      uniforms.lampArea.value.set(left, top, 1 / width);
      uniforms.lampColor.value.set(color).multiplyScalar(power);
      uniforms.lampHeight.value = lamps[0].y;
    },

    /** Lisää katuvalot kaikkiin kappaleen materiaaleihin, jotka reagoivat valoon. */
    apply(object) {
      object.traverse(({ material }) => {
        if (!material || material.userData.lampLit) return;
        if (!material.isMeshLambertMaterial && !material.isMeshStandardMaterial) return;
        material.userData.lampLit = true;
        const { onBeforeCompile } = material;
        const key = `${material.customProgramCacheKey()}-lamps`;
        material.onBeforeCompile = (shader, renderer) => {
          onBeforeCompile.call(material, shader, renderer);
          light(shader);
        };
        material.customProgramCacheKey = () => key;
      });
    },
  };
}
