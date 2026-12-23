import * as THREE from 'three';

/**
 * Avomeren iltataivas: päivällä auringonlasku, yöllä sininen hetki. Taivaanranta hehkuu suunnassa, johon aurinko laskee
 * (sunDirection), ja värit vaihtuvat siitä poispäin ja ylöspäin. evening laskee pelkän taivaan ilman pilviä, ja
 * mirrorSky on kevyt versio veden heijastukseen.
 */
export const COAST_SKY_COLOR = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 duskLow;
  uniform vec3 duskMiddle;
  uniform vec3 cloudLit;
  uniform vec3 cloudShade;
  uniform float cover;
  uniform float stars;
  uniform float discPower;
  uniform vec3 sunDirection;
  uniform vec3 sunColor;
  uniform sampler2D clouds;
  float sunset;
  vec3 evening(vec3 d) {
    float up = max(d.y, 0.0);
    float toward = 0.5 + 0.5 * dot(normalize(d.xz + 0.0001), normalize(sunDirection.xz));
    sunset = toward * toward * toward;
    vec3 low = mix(horizon, duskLow, sunset);
    vec3 middle = mix(mix(horizon, zenith, 0.35), duskMiddle, 0.25 + 0.75 * sunset);
    vec3 color = mix(low, middle, smoothstep(0.0, 0.20, up));
    color = mix(color, zenith, smoothstep(0.08, 0.62, up));
    float glow = max(dot(d, sunDirection), 0.0);
    return color + sunColor * (0.50 * pow(glow, 60.0) + 0.24 * pow(glow, 7.0));
  }
  float bank(vec2 at) {
    return 0.56 * texture2D(clouds, at * vec2(0.034, 0.085)).g + 0.30 * texture2D(clouds, at * vec2(0.10, 0.22) + 0.3).g + 0.14 * texture2D(clouds, at * vec2(0.33, 0.61) + 0.7).g;
  }
  vec3 cloudColor(vec3 d, float up, float thick, float ahead) {
    float glow = max(dot(d, sunDirection), 0.0);
    // Matala valo osuu pilvien alareunaan auringon puolelta.
    float lit = clamp(0.42 + 5.5 * (thick - ahead) - 1.8 * (thick - 0.5), 0.0, 1.0);
    vec3 shade = mix(cloudShade, cloudShade * 0.55 + duskMiddle * 0.45, sunset);
    return mix(shade, cloudLit * (0.45 + 0.55 * sunset), lit * (0.35 + 0.65 * sunset)) + sunColor * (0.6 * pow(glow, 24.0) + 0.16 * pow(glow, 5.0)) * lit;
  }
  vec3 mirrorSky(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 color = evening(d);
    vec2 deck = d.xz / (up + 0.14);
    float thick = texture2D(clouds, deck * vec2(0.034, 0.085)).g;
    return mix(color, mix(cloudShade, cloudLit, 0.25 + 0.4 * sunset), 0.6 * smoothstep(0.0, 0.2, thick - mix(0.72, 0.30, cover)) * smoothstep(0.02, 0.2, up));
  }
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 color = evening(d);
    float glow = max(dot(d, sunDirection), 0.0);
    vec2 deck = d.xz / (up + 0.14);
    float thick = bank(deck);
    float veil = smoothstep(0.0, 0.17, thick - mix(0.70, 0.30, cover)) * smoothstep(0.015, 0.13, up);
    vec3 cloud = cloudColor(d, up, thick, bank(deck + normalize(sunDirection.xz) * 0.55));
    if (stars > 0.0) {
      vec3 cell = floor(d * 300.0);
      vec3 p = fract(cell * 0.3183 + 0.1) * 17.0;
      float dice = fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      color += stars * vec3(0.55, 0.62, 0.8) * step(0.9972, dice) * smoothstep(0.5, 0.05, length(fract(d * 300.0) - 0.5)) * smoothstep(0.22, 0.6, up);
    }
    // Aurinko on hieman litistynyt, ja ohut pilvi kulkee sen editse.
    vec3 off = d - sunDirection;
    float disc = smoothstep(0.0262, 0.0238, length(vec3(off.x, off.y * 1.1, off.z)));
    color += sunColor * discPower * disc;
    color = mix(color, cloud, veil * (0.88 - 0.4 * disc));
    // Kaukaiset niemet usvan takana
    if (d.y < 0.06) {
      float a = atan(d.x, -d.z);
      float far = 0.013 * sin(a * 2.6 + 0.4) + 0.010 * sin(a * 5.3 + 2.0) + 0.003 * sin(a * 17.0) + 0.0012 * sin(a * 61.0) - 0.004;
      float near = 0.016 * sin(a * 1.9 + 3.6) + 0.011 * sin(a * 4.1 + 0.6) + 0.004 * sin(a * 13.0 + 1.0) + 0.0016 * sin(a * 47.0) - 0.012;
      vec3 land = mix(cloudShade * 0.8, color, 0.55);
      color = mix(land, color, smoothstep(far - 0.0012, far + 0.0012, d.y));
      color = mix(mix(cloudShade * 0.5, land, 0.35), color, smoothstep(near - 0.0012, near + 0.0012, d.y));
    }
    return color;
  }
`;

/** Taivaan arvot kentän teemasta. Yöllä auringon suunta on theme.sky.coast.from ja sen kajo glow. */
export function coastSky({ fog, sky: { zenith, cloud, shade, cover, coast }, sun }, noise) {
  return {
    clouds: { value: noise },
    horizon: { value: new THREE.Color(fog) },
    zenith: { value: new THREE.Color(zenith) },
    duskLow: { value: new THREE.Color(coast.low) },
    duskMiddle: { value: new THREE.Color(coast.middle) },
    cloudLit: { value: new THREE.Color(cloud) },
    cloudShade: { value: new THREE.Color(shade) },
    cover: { value: cover },
    discPower: { value: sun ? 11 : 0 },
    stars: { value: coast.stars ?? 0 },
    sunDirection: { value: new THREE.Vector3(...(sun?.from ?? coast.from)).normalize() },
    sunColor: { value: sun ? new THREE.Color(sun.color).multiplyScalar(sun.glow) : new THREE.Color(coast.low).multiplyScalar(coast.glow) },
  };
}
