import * as THREE from 'three';

export const MAX_REFLECTIONS = 8;

/**
 * Märät pinnat. Valojen heijastukset lasketaan suoraan varjostimessa mikropintamallilla,
 * joten koko maisemaa ei tarvitse piirtää toiseen kertaan peilikuvana.
 */
export function createWetSurfaces(noise) {
  const uniforms = {
    wetNoise: { value: noise },
    wetSky: { value: new THREE.Color() },
    reflectPosition: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Vector3(0, -100, 0)) },
    reflectColor: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Color(0, 0, 0)) },
  };

  return {
    /** Taivaan väri, joka heijastuu loivassa kulmassa. */
    setSky(color) {
      uniforms.wetSky.value.set(color);
    },

    /** Asettaa heijastuvat valot: [{ position, color }]. */
    setLights(lights) {
      for (let i = 0; i < MAX_REFLECTIONS; i++) {
        const light = lights[i];
        if (light) {
          uniforms.reflectPosition.value[i].copy(light.position);
          uniforms.reflectColor.value[i].copy(light.color);
        } else {
          uniforms.reflectColor.value[i].setRGB(0, 0, 0);
        }
      }
    },

    /** Lisää materiaaliin rakeisuuden ja märkyyden. wetness 0 = kuiva, 1 = märkä; snow 1 = lumiläiskiä. */
    apply(material, { wetness, grain, snow = 0 }) {
      const wet = wetness > 0;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', /* glsl */ `#include <common>
            varying vec3 vGround;
            uniform sampler2D wetNoise;
            uniform vec3 wetSky;
            uniform vec3 reflectPosition[${MAX_REFLECTIONS}];
            uniform vec3 reflectColor[${MAX_REFLECTIONS}];
          `)
          .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
            vec4 fineNoise = texture2D(wetNoise, vGround.xz * 0.42);
            float patches = texture2D(wetNoise, vGround.xz * 0.021).g;
            float puddle = ${wet ? 'smoothstep(0.47, 0.60, patches)' : '0.0'};
            diffuseColor.rgb *= 1.0 + ${grain.toFixed(2)} * (fineNoise.r - 0.5) + 0.7 * (patches - 0.5);
            diffuseColor.rgb *= 1.0 - 0.5 * puddle;
            float snowCover = ${snow.toFixed(1)} * smoothstep(0.44, 0.34, patches + 0.16 * (fineNoise.r - 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.38, 0.43) * (0.8 + 0.4 * fineNoise.r), snowCover);
          `)
          .replace('#include <opaque_fragment>', /* glsl */ `
            ${wet ? /* glsl */ `
              vec3 toEye = normalize(cameraPosition - vGround);
              vec2 slope = (fineNoise.ba - 0.5) * mix(0.16, 0.012, puddle);
              vec3 wetNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
              float facing = max(dot(wetNormal, toEye), 0.02);
              float roughness = mix(0.26, 0.09, puddle);
              float a2 = roughness * roughness * roughness * roughness;
              vec3 mirrored = vec3(0.0);
              for (int i = 0; i < ${MAX_REFLECTIONS}; i++) {
                vec3 toLight = reflectPosition[i] - vGround;
                float d2 = dot(toLight, toLight);
                vec3 l = toLight * inversesqrt(d2);
                vec3 h = normalize(toEye + l);
                float nh = max(dot(wetNormal, h), 0.0);
                float lh = max(dot(l, h), 0.05);
                float spread = nh * nh * (a2 - 1.0) + 1.0;
                float fresnel = 0.03 + 0.97 * pow(1.0 - lh, 5.0);
                float lobe = min(a2 / (3.14159 * spread * spread), 60.0);
                mirrored += reflectColor[i] * lobe * fresnel * 0.25 / (lh * lh + 0.1) * max(l.y, 0.0) / d2;
              }
              float skyFresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
              outgoingLight += (1.0 - snowCover) * ${wetness.toFixed(2)} * (0.4 + 0.6 * puddle) * (mirrored + wetSky * skyFresnel);
            ` : ''}
            #include <opaque_fragment>
          `);
      };
      material.customProgramCacheKey = () => `ground-${wetness}-${grain}-${snow}`;
      return material;
    },
  };
}
