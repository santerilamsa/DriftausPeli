import * as THREE from 'three';

const COMMON = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 cloudLit;
  uniform vec3 cloudShade;
  uniform vec3 sunDirection;
  uniform vec3 sunColor;
  uniform sampler2D clouds;
`;

/** Aavikon päivätaivas: syvän sininen, taivaanrannassa vaalea, ja siellä täällä pieni kumpupilvi, jolla on tasainen pohja. */
export const DESERT_DAY_SKY_COLOR = /* glsl */ `${COMMON}
  uniform float cover;
  float puff(vec2 at) {
    return 0.60 * textureLod(clouds, at, 0.0).g + 0.26 * textureLod(clouds, at * vec2(3.0, 2.6) + 0.3, 0.0).g + 0.14 * textureLod(clouds, at * vec2(9.0, 7.0) + 0.7, 0.0).g;
  }
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    float glow = max(dot(d, sunDirection), 0.0);
    vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 4.4));
    color += sunColor * (0.35 * pow(glow, 40.0) + 0.05 * pow(glow, 6.0) + 14.0 * smoothstep(0.99985, 0.99995, glow));
    // Korkealla on ohuita untuvia.
    vec2 deck = d.xz / (up + 0.25);
    float wisp = smoothstep(0.50, 0.78, textureLod(clouds, deck * vec2(0.055, 0.15) + 0.1, 0.0).g * 0.7 + 0.3 * textureLod(clouds, deck * vec2(0.21, 0.37), 0.0).g);
    color = mix(color, cloudLit, 0.20 * wisp * smoothstep(0.10, 0.4, up));
    // Kumpupilvet: tasainen pohja ja kumpuileva yläosa. Jokaisessa lohkossa on enintään yksi pilvi; alempana ne ovat pienempiä.
    float a = atan(d.x, d.z) / 6.2831853 + 0.5;
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      float count = 7.0 + 6.0 * n;
      float cell = floor(a * count);
      vec4 dice = fract(sin(vec4(1.0, 2.0, 3.0, 4.0) * (cell * 12.9898 + n * 47.3 + 5.1)) * 43758.5453);
      if (dice.x > cover) continue;
      float base = mix(0.27, 0.055, n * 0.5) * (0.85 + 0.4 * dice.y);
      float wide = (0.30 + 0.14 * dice.z) * 0.5 / count;
      vec2 off = vec2(a - (cell + 0.5 + 0.3 * (dice.w - 0.5)) / count, d.y - base);
      vec2 q = off / vec2(wide, wide * 6.2831853 * (0.34 + 0.22 * dice.y));
      if (abs(q.x) > 1.5 || q.y < -0.5 || q.y > 2.2) continue;
      q.y -= 0.35;
      q.y *= q.y < 0.0 ? 2.6 : 0.8;
      vec2 at = vec2(off.x * 6.2831853, off.y) * mix(0.95, 2.6, n * 0.5) + dice.zw;
      float body = puff(at);
      float thick = 0.62 - length(q) + 2.6 * (body - 0.5);
      float veil = smoothstep(0.0, 0.22, thick);
      float lit = clamp(0.55 + 0.45 * q.y + 3.4 * (body - puff(at + vec2(0.018, 0.035))) + 0.2 * (1.0 - thick), 0.0, 1.0);
      color = mix(color, mix(mix(cloudShade, cloudLit, lit), horizon, mix(0.06, 0.45, n * 0.5)), veil * 0.95);
    }
    return color;
  }
`;

/**
 * Aavikon yö: tummanvihreä taivas ja valtava oranssi täysikuu taivaanrannassa. sunDirection on kuun suunta, sunColor sen
 * väri ja glowBand kapea kajo taivaanrannassa.
 */
export const DESERT_NIGHT_SKY_COLOR = /* glsl */ `${COMMON}
  uniform vec3 glowBand;
  uniform float moonSize;
  uniform float stars;
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    float toward = 0.5 + 0.5 * dot(normalize(d.xz + 0.0001), normalize(sunDirection.xz));
    vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 3.4));
    float band = toward * toward * toward;
    float streak = textureLod(clouds, vec2(atan(d.x, d.z) * 0.95, d.y * 6.0), 0.0).g;
    color += glowBand * (0.12 + 0.88 * band) * exp(-up * 34.0) * (0.55 + 0.9 * streak);
    vec3 off = d - sunDirection;
    float away = length(off);
    color += sunColor * vec3(1.0, 1.15, 1.2) * (0.040 * exp(-max(away - moonSize, 0.0) * 16.0) + 0.016 * exp(-away * 3.6));
    if (stars > 0.0) {
      vec3 cell = floor(d * 310.0);
      vec3 p = fract(cell * 0.3183 + 0.1) * 17.0;
      float dice = fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      color += stars * vec3(0.5, 0.62, 0.66) * step(0.9974, dice) * smoothstep(0.5, 0.05, length(fract(d * 310.0) - 0.5)) * smoothstep(0.12, 0.5, up) * smoothstep(0.1, 0.5, away);
    }
    if (away < moonSize * 1.05) {
      vec3 side = normalize(vec3(-sunDirection.z, 0.0, sunDirection.x));
      vec2 at = vec2(dot(off, side), dot(off, cross(side, sunDirection))) / moonSize;
      at.y = -at.y;
      float r = length(at);
      vec2 ball = at * (1.0 + 0.35 * r * r) * 0.31;
      float seas = 0.62 * textureLod(clouds, ball * 0.8 + vec2(0.31, 0.12), 0.0).g + 0.38 * textureLod(clouds, ball * 2.3 + 0.6, 0.0).g;
      float fine = textureLod(clouds, ball * 5.0 + 0.2, 0.0).r;
      float dark = smoothstep(0.42, 0.62, seas);
      vec3 face = mix(vec3(1.0, 0.70, 0.42), vec3(0.70, 0.20, 0.07), dark) * (0.80 + 0.4 * fine);
      face = mix(face, face * vec3(0.95, 0.50, 0.34), smoothstep(0.5, -1.0, at.y)); // lähellä taivaanrantaa punaisempi
      face *= 1.55 * (0.66 + 0.34 * sqrt(max(1.0 - r * r, 0.0)));
      color = mix(color, face * (sunColor / max(max(sunColor.r, sunColor.g), sunColor.b) * 0.5 + 0.5), smoothstep(1.0, 0.985, r));
    }
    return color;
  }
`;

/** Taivaan arvot kentän teemasta. Yöllä kuun suunta ja kajo ovat arvossa theme.sky.desert. */
export function desertSky({ fog, sky: { zenith, cloud = 0, shade = 0, cover = 0, desert }, sun }, noise) {
  return {
    clouds: { value: noise },
    horizon: { value: new THREE.Color(desert.horizon ?? fog) },
    zenith: { value: new THREE.Color(zenith) },
    cloudLit: { value: new THREE.Color(cloud) },
    cloudShade: { value: new THREE.Color(shade) },
    sunDirection: { value: new THREE.Vector3(...(sun?.from ?? desert.moon)).normalize() },
    sunColor: { value: sun ? new THREE.Color(sun.color).multiplyScalar(sun.glow) : new THREE.Color(desert.color) },
    ...(sun ? { cover: { value: cover } } : { glowBand: { value: new THREE.Color(desert.band) }, moonSize: { value: desert.size }, stars: { value: desert.stars } }),
  };
}
