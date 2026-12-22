import * as THREE from 'three';

export const MAX_REFLECTIONS = 6;

/**
 * Märät pinnat. Valojen heijastukset lasketaan suoraan varjostimessa mikropintamallilla,
 * joten koko maisemaa ei tarvitse piirtää toiseen kertaan peilikuvana.
 */
export function createWetSurfaces(noise, asphalt) {
  const uniforms = {
    wetNoise: { value: noise },
    asphaltMap: { value: asphalt },
    wetSky: { value: new THREE.Color() },
    reflectPosition: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Vector3(0, -100, 0)) },
    reflectColor: { value: Array.from({ length: MAX_REFLECTIONS }, () => new THREE.Color(0, 0, 0)) },
  };

  return {
    noise,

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

    /**
     * Lisää materiaaliin rakeisuuden ja märkyyden. wetness 0 = kuiva, 1 = märkä; snow 1 = lumiläiskiä.
     * asphalt tekee pinnasta karkean tien: uv on silloin (sivusiirtymä, matka) metreinä. paintedOn on väri,
     * joka paljastuu kuluneen maalin alta. paving latoo pinnan kivilaatoista. */
    apply(material, { wetness, grain, snow = 0, asphalt = false, paintedOn = null, paving = false }) {
      const wet = wetness > 0;
      const under = paintedOn === null ? null : new THREE.Color(paintedOn);
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vGround;\nvarying vec2 vRoad;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;\nvRoad = uv;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', /* glsl */ `#include <common>
            varying vec3 vGround;
            varying vec2 vRoad;
            uniform sampler2D wetNoise;
            uniform sampler2D asphaltMap;
            uniform vec3 wetSky;
            uniform vec3 reflectPosition[${MAX_REFLECTIONS}];
            uniform vec3 reflectColor[${MAX_REFLECTIONS}];
          `)
          .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
            vec4 fineNoise = texture2D(wetNoise, vGround.xz * 0.42);
            float patches = texture2D(wetNoise, vGround.xz * 0.021).g;
            float puddle = ${wet ? 'smoothstep(0.53, 0.64, patches)' : '0.0'};
            diffuseColor.rgb *= 1.0 + ${grain.toFixed(2)} * (fineNoise.r - 0.5) + 0.7 * (patches - 0.5);
            ${asphalt ? /* glsl */ `
              vec4 stones = texture2D(asphaltMap, vGround.xz * 0.62);
              float grit = 0.62 * stones.r + 0.38 * texture2D(asphaltMap, vGround.zx * 0.117).r;
              float blotch = texture2D(wetNoise, vGround.zx * 0.055).g;
              ${under ? /* glsl */ `
                float worn = smoothstep(0.30, 0.44, grit + 0.9 * (blotch - 0.5));
                diffuseColor.rgb = mix(vec3(${under.toArray().map((c) => c.toFixed(4)).join()}), diffuseColor.rgb, 0.15 + 0.85 * worn);
              ` : ''}
              diffuseColor.rgb *= 0.42 + 1.35 * grit;
              // Renkaiden kiillottamat ajourat kummallakin kaistalla
              float track = abs(abs(abs(vRoad.x) - 3.0) - 0.8);
              float polished = exp(-track * track * 9.0);
              diffuseColor.rgb *= 1.0 - 0.16 * polished;
              // Halkeamat kulkevat kohinan korkeuskäyrää pitkin
              float line = abs(blotch - 0.5);
              float crack = (1.0 - smoothstep(0.0, 0.006 + fwidth(blotch), line)) * smoothstep(0.45, 0.6, texture2D(wetNoise, vGround.xz * 0.013).g);
              diffuseColor.rgb *= 1.0 - 0.6 * crack;
            ` : ''}
            ${paving ? /* glsl */ `
              vec2 slab = vRoad / vec2(0.6, 0.9);
              slab.y += 0.5 * mod(floor(slab.x), 2.0);
              vec2 joint = abs(fract(slab) - 0.5);
              vec2 thin = fwidth(slab) + 0.015;
              float seam = max(smoothstep(0.5 - thin.x, 0.5, joint.x), smoothstep(0.5 - thin.y, 0.5, joint.y));
              float near = 1.0 - smoothstep(0.15, 0.6, max(thin.x, thin.y));
              float tone = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 437.5);
              diffuseColor.rgb *= 1.0 + near * (0.4 * (tone - 0.5) - 0.6 * seam);
            ` : ''}
            diffuseColor.rgb *= 1.0 - 0.5 * puddle;
            float snowCover = ${snow.toFixed(1)} * smoothstep(0.44, 0.34, patches + 0.16 * (fineNoise.r - 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.38, 0.43) * (0.8 + 0.4 * fineNoise.r), snowCover);
          `)
          .replace('#include <normal_fragment_maps>', /* glsl */ `
            #include <normal_fragment_maps>
            ${asphalt ? /* glsl */ `
              vec2 relief = (stones.gb - 0.5) * 1.1 * (1.0 - 0.9 * puddle) * (1.0 - 0.7 * snowCover);
              normal = normalize((viewMatrix * vec4(-relief.x, 1.0, -relief.y, 0.0)).xyz);
            ` : ''}
          `)
          .replace('#include <opaque_fragment>', /* glsl */ `
            ${wet ? /* glsl */ `
              vec3 toEye = normalize(cameraPosition - vGround);
              vec2 slope = (fineNoise.ba - 0.5) * mix(0.16, 0.012, puddle)${asphalt ? ' + (stones.gb - 0.5) * 0.34 * (1.0 - puddle)' : ''};
              vec3 wetNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
              float facing = max(dot(wetNormal, toEye), 0.02);
              float roughness = mix(${asphalt ? '0.34 - 0.06 * polished' : '0.26'}, 0.09, puddle);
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
                float graze = (1.0 - lh) * (1.0 - lh);
                float fresnel = 0.03 + 0.97 * graze * graze * (1.0 - lh);
                float lobe = min(a2 / (3.14159 * spread * spread), 60.0);
                mirrored += reflectColor[i] * lobe * fresnel * 0.25 / (lh * lh + 0.1) * max(l.y, 0.0) / d2;
              }
              float skyFresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
              outgoingLight += (1.0 - snowCover) * ${wetness.toFixed(2)} * (0.4 + 0.6 * puddle) * (mirrored + wetSky * skyFresnel);
            ` : ''}
            #include <opaque_fragment>
          `);
      };
      material.customProgramCacheKey = () => `ground-${wetness}-${grain}-${snow}-${asphalt}-${paintedOn}-${paving}`;
      return material;
    },
  };
}
