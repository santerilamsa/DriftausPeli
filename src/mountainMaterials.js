import * as THREE from 'three';

export const WALL_KIND = { rock: 0, lattice: 1, masonry: 2 };

/** Rinteen maa: kariketta ja sammalta, jyrkissä kohdissa paljasta kalliota. */
export function createSlopeMaterial(surfaces, color) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: 0.7, look: 'litter' });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-slope`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
      {
        float level = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
        float ledge = texture2D(wetNoise, vec2(vGround.x + vGround.z, vGround.y * 2.4) * 0.043).g;
        float bare = smoothstep(0.80, 0.62, level + 0.5 * (ledge - 0.5) + 0.16 * (fineNoise.r - 0.5));
        vec3 stone = vec3(0.150, 0.146, 0.138) * (0.35 + 1.3 * ledge) * (0.6 + 0.8 * fineNoise.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, stone, bare);
      }
    `);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * Seinämät tien vieressä: uv on matka ja korkeus metreinä ja attribuutti kind pinnan laji (WALL_KIND).
 * Kallion peittää teräsverkko, tukimuurissa on betoniristikko ja kaiteena on ladottua kiveä.
 */
export function createWallMaterial(noise) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wallNoise = { value: noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float kind;\nvarying vec2 vWall;\nvarying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = uv;\nvKind = kind;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D wallNoise;
        varying vec2 vWall;
        varying float vKind;
        vec2 relief;
        float gridLine(vec2 at, float width) {
          vec2 off = abs(fract(at) - 0.5);
          vec2 thin = fwidth(at);
          vec2 line = smoothstep(0.5 - width - thin, vec2(0.5 - width * 0.5), off) * min(width / thin, vec2(1.0));
          return max(line.x, line.y);
        }
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 fine = texture2D(wallNoise, vWall * vec2(0.23, 0.31));
        vec4 grit = texture2D(wallNoise, vWall.yx * vec2(0.83, 0.71));
        float streak = texture2D(wallNoise, vec2(vWall.x * 0.13, vWall.y * 0.012)).g;
        float damp = smoothstep(0.52, 0.66, streak);
        if (vKind < 0.5) {
          // Vinot kerrokset, pystyraot ja lohkojen eri sävyt
          float bend = texture2D(wallNoise, vWall * vec2(0.019, 0.043)).g;
          vec2 bed = vec2(vWall.x + 0.5 * vWall.y, vWall.y - 0.22 * vWall.x + 3.0 * bend)
            + 1.7 * (texture2D(wallNoise, vWall * vec2(0.11, 0.13)).rg - 0.5) + vec2(1.6, 0.9) * (fine.gr - 0.5);
          vec2 block = bed / vec2(2.9, 1.25);
          block.x += 0.43 * floor(block.y) + 0.5 * texture2D(wallNoise, vec2(floor(block.y) * 0.13, bed.x * 0.03)).g;
          float tone = fract(sin(dot(floor(block), vec2(12.99, 78.23))) * 437.5);
          vec2 seam = abs(fract(block) - 0.5) + 0.22 * (fine.rg - 0.5);
          float crack = max(smoothstep(0.40, 0.52, seam.x), 0.8 * smoothstep(0.36, 0.52, seam.y));
          float layers = texture2D(wallNoise, bed * vec2(0.021, 0.19)).g;
          diffuseColor.rgb = mix(vec3(0.105, 0.100, 0.094), vec3(0.33, 0.315, 0.29), smoothstep(0.32, 0.7, 0.82 * layers + 0.18 * tone));
          diffuseColor.rgb *= (0.6 + 0.8 * fine.r) * (0.65 + 0.7 * grit.r) * (1.0 - 0.6 * crack * smoothstep(0.38, 0.62, texture2D(wallNoise, vWall * 0.047 + 0.6).g));
          float moss = smoothstep(0.55, 0.72, texture2D(wallNoise, vWall * vec2(0.041, 0.06) + 0.2).g + 0.25 * (grit.r - 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.088, 0.045) * (0.5 + grit.r), 0.5 * moss);
          relief = (vec2(tone, fract(tone * 7.3)) - 0.5) * 0.4 + (texture2D(wallNoise, vWall * vec2(0.085, 0.12)).ba - 0.5) * 1.8 + (fine.ba - 0.5) * 1.7;
          // Kivien putoamisen estävä teräsverkko ja sen vaijerit
          vec2 mesh = vec2(vWall.x + vWall.y, vWall.x - vWall.y) * 3.2;
          float net = 0.55 * gridLine(mesh, 0.05) + 0.8 * gridLine(vWall / vec2(3.6, 2.4), 0.012);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.32), min(net, 1.0) * 0.55);
        } else if (vKind < 1.5) {
          vec2 cell = vWall / vec2(2.4, 1.7);
          vec2 inside = abs(fract(cell) - 0.5);
          float beam = max(smoothstep(0.375, 0.39, inside.x), smoothstep(0.335, 0.355, inside.y));
          float drop = smoothstep(0.30, 0.41, inside.y) * step(0.5, fract(cell.y));
          vec3 filling = mix(vec3(0.085, 0.082, 0.072), vec3(0.055, 0.07, 0.03), smoothstep(0.4, 0.6, fine.g + 0.4 * (grit.r - 0.5))) * (0.5 + grit.r) * (1.0 - 0.55 * drop);
          vec3 poured = vec3(0.34, 0.335, 0.32) * (0.72 + 0.34 * grit.r) * (0.6 + 0.8 * texture2D(wallNoise, vWall * 0.037).g);
          diffuseColor.rgb = mix(filling, poured, beam);
          relief = (fine.ba - 0.5) * mix(1.8, 0.25, beam);
        } else {
          vec2 stone = vWall / vec2(0.62, 0.30);
          stone.x += 0.5 * mod(floor(stone.y), 2.0) + 0.25 * (texture2D(wallNoise, vec2(floor(stone.y) * 0.37, 0.2)).r - 0.5);
          float joint = gridLine(stone, 0.05);
          float tone = fract(sin(dot(floor(stone), vec2(12.99, 78.23))) * 437.5);
          diffuseColor.rgb = vec3(0.25, 0.24, 0.22) * (0.6 + 0.55 * tone) * (0.7 + 0.6 * grit.r) * (1.0 - 0.6 * joint);
          relief = (fine.ba - 0.5) * 1.2;
        }
        diffuseColor.rgb *= 1.0 - 0.45 * damp;
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec3 along = normalize(cross(up, normal) + vec3(1e-4));
          float close = smoothstep(90.0, 12.0, length(vViewPosition));
          normal = normalize(normal - close * (relief.x * along + relief.y * up));
        }
      `);
  };
  material.customProgramCacheKey = () => 'mountain-wall';
  return material;
}
