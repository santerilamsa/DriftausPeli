import * as THREE from 'three';

export const COAST_WALL = { stone: 0, gabion: 1 };

/**
 * Rantatien maa: silokalliota ja lohkareista graniittia, ruohoa loivilla kohdilla ja kivikkoa vesirajassa.
 * Geometrian attribuutti hollow (0…1) on kallion raon syvyys.
 */
export function createLandMaterial(surfaces, { ground: { color }, land }, day) {
  const material = surfaces.apply(new THREE.MeshLambertMaterial({ color }), { wetness: 0, grain: 0.6, look: 'litter', open: true });
  const { onBeforeCompile } = material;
  const key = `${material.customProgramCacheKey()}-coast${day ? '-day' : ''}`;
  const tone = (hex) => `vec3(${new THREE.Color(hex).toArray().map((c) => c.toFixed(4)).join()})`;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hollow;\nvarying float vHollow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHollow = hollow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `varying float vHollow;
        vec3 chisel;
        vec3 faces;
        vec4 threeWay(float scale) {
          return texture2D(wetNoise, vGround.zy * scale) * faces.x + texture2D(wetNoise, vGround.xz * scale) * faces.y + texture2D(wetNoise, vGround.xy * scale + 0.4) * faces.z;
        }
        void main() {
      `)
      .replace('#include <alphamap_fragment>', /* glsl */ `#include <alphamap_fragment>
        {
          vec3 outward = inverseTransformDirection(normalize(vNormal), viewMatrix);
          faces = outward * outward;
          faces *= faces;
          faces /= faces.x + faces.y + faces.z;
          float dist = length(vViewPosition);
          vec4 vast = threeWay(0.0063);
          vec4 broad = threeWay(0.031);
          vec4 rough = threeWay(0.17);
          vec4 fine = threeWay(0.93);
          float close = smoothstep(70.0, 10.0, dist);
          float away = smoothstep(60.0, 320.0, dist); // kaukana pieni kuvio toistuisi näkyvästi
          broad = mix(broad, vast, 0.8 * away);
          rough = mix(rough, 0.5 * vast.garb + 0.25, 0.85 * away);

          // Graniitti: vaaleita ja tummia juovia, halkeamia, jäkälää ja veden valumia
          vec3 stone = mix(${tone(land.dark)}, ${tone(land.light)}, smoothstep(0.34, 0.66, 0.55 * broad.g + 0.45 * rough.g));
          stone *= (0.62 + 0.76 * rough.r) * mix(1.0, 0.55 + 0.9 * fine.r, 0.35 + 0.65 * close);
          float crack = 1.0 - smoothstep(0.0, 0.020 + 0.0002 * dist, abs(rough.g - 0.5 + 0.10 * (fine.g - 0.5)));
          stone *= 1.0 - 0.20 * crack * smoothstep(0.40, 0.58, broad.r);
          // Louhikon pystyssä pinnassa on lohkoja, joiden välit ovat varjossa.
          float steep = (1.0 - smoothstep(0.02, 0.22, faces.y)) * smoothstep(95.0, 25.0, dist) * smoothstep(0.30, 0.52, broad.a);
          vec2 bed = vec2(faces.x > faces.z ? vGround.z : vGround.x, vGround.y) + 5.0 * (vast.rg - 0.5) + 2.4 * (broad.rg - 0.5) + 0.9 * (rough.gr - 0.5);
          bed = vec2(bed.x + 0.25 * bed.y, bed.y - 0.18 * bed.x) / vec2(4.6, 3.1);
          bed.x += 0.41 * floor(bed.y);
          vec2 number = floor(bed);
          float dice = fract(sin(dot(number, vec2(12.99, 78.23))) * 437.5);
          vec2 seam = abs(fract(bed) - 0.5) + 0.10 * (rough.br - 0.5);
          float gap = max(smoothstep(0.455, 0.497, seam.x), 0.7 * smoothstep(0.43, 0.497, seam.y));
          stone *= mix(1.0, (0.70 + 0.55 * dice) * (1.0 - 0.62 * gap), steep);
          stone = mix(stone, ${tone(land.lichen)} * (0.6 + 0.8 * fine.r), 0.55 * smoothstep(0.56, 0.70, rough.a + 0.30 * (fine.g - 0.5)));
          float runs = texture2D(wetNoise, vec2((vGround.x + vGround.z) * 0.10, vGround.y * 0.013)).g;
          stone *= 1.0 - 0.40 * smoothstep(0.52, 0.64, runs) * (1.0 - faces.y);
          stone *= 1.0 - 0.78 * vHollow;

          // Ruoho kasvaa loivilla kohdilla ja hyllyillä, ei vesirajassa eikä korkealla vuorella.
          float soil = outward.y + 0.34 * (broad.g - 0.5) + 0.42 * (rough.r - 0.5) + 0.22 * (fine.g - 0.5);
          float turf = smoothstep(0.70, 0.84, soil - 0.0009 * max(vGround.y - 30.0, 0.0)) * smoothstep(1.7, 3.1, vGround.y + 2.4 * (rough.g - 0.5));
          float blades = min(dot(diffuseColor.rgb, vec3(0.3333)) * ${(3 / new THREE.Color(color).toArray().reduce((a, b) => a + b)).toFixed(3)}, 1.6);
          vec3 grass = mix(${tone(land.turf)}, ${tone(land.dry)}, smoothstep(0.38, 0.62, 0.6 * rough.r + 0.4 * broad.b)) * (0.30 + 1.15 * blades);
          grass *= 1.0 - 0.35 * vHollow;

          // Rantakivikko ja märkä kallio
          float pebble = texture2D(asphaltMap, vGround.xz * 0.115).r;
          float grit = texture2D(asphaltMap, vGround.zx * 0.31).r;
          float strand = smoothstep(2.7, 1.5, vGround.y + 1.4 * (rough.r - 0.5)) * smoothstep(0.78, 0.93, outward.y);
          stone = mix(stone, ${tone(land.pebble)} * (0.25 + 1.0 * pebble + 0.65 * grit), strand);
          float wet = smoothstep(0.95, 0.25, vGround.y + 0.6 * (rough.g - 0.5));
          stone *= mix(vec3(1.0), vec3(0.34, 0.33, 0.29), wet);
          diffuseColor.rgb = mix(stone, grass, turf);
          chisel = (1.0 - 0.75 * turf) * ((rough.gba - 0.5) * 0.95 + (fine.gba - 0.5) * 0.9 * close + steep * 0.8 * (vec3(dice, fract(dice * 7.3), fract(dice * 3.1)) - 0.5));
        }
      `)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(chisel, 0.0)).xyz);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Luonnonkivimuuri ja kivikorit. uv on matka ja korkeus metreinä, ja attribuutti kind pinnan laji (COAST_WALL). */
export function createStoneMaterial(noise, { land }) {
  const material = new THREE.MeshLambertMaterial({ color: land.light, side: THREE.DoubleSide });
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
      `)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          bool basket = vKind > 0.5;
          vec4 grit = texture2D(wallNoise, vWall * vec2(0.61, 0.73));
          vec2 at = vWall / (basket ? vec2(0.26, 0.19) : vec2(0.52, 0.31)) + 0.35 * (grit.rg - 0.5);
          vec2 base = floor(at);
          float first = 9.0, second = 9.0, tone = 0.0;
          vec2 center = vec2(0.0);
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 cell = base + vec2(float(i), float(j));
            vec2 dice = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)))) * 437.5);
            vec2 off = cell + 0.18 + 0.64 * dice - at;
            float d = dot(off, off);
            if (d < first) { second = first; first = d; tone = dice.x; center = off; } else if (d < second) second = d;
          }
          float seam = smoothstep(0.02, 0.22, sqrt(second) - sqrt(first));
          float close = smoothstep(75.0, 14.0, length(vViewPosition));
          diffuseColor.rgb *= mix(0.42 + 0.4 * grit.g, (0.16 + 0.84 * seam) * (0.62 + 0.75 * tone), close) * (0.6 + 0.8 * grit.r) * (0.7 + 0.6 * texture2D(wallNoise, vWall * vec2(0.05, 0.19)).g);
          relief = -center * 1.5 * close + (grit.ba - 0.5) * 0.7;
          if (basket) {
            // Teräsverkko ja korien saumat metrin välein
            vec2 mesh = abs(fract(vec2(vWall.x + vWall.y, vWall.x - vWall.y) * 7.0) - 0.5);
            vec2 edge = abs(fract(vWall / vec2(2.0, 0.9)) - 0.5);
            float wire = max(0.55 * close * step(0.45, max(mesh.x, mesh.y)), step(0.488, max(edge.x, edge.y)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.25, 0.24), 0.6 * wire);
            diffuseColor.rgb *= 0.72;
          }
        }
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec3 along = normalize(cross(up, normal) + vec3(1e-4));
          normal = normalize(normal + relief.x * along + relief.y * up);
        }
      `);
  };
  material.customProgramCacheKey = () => 'coast-stone';
  return material;
}
