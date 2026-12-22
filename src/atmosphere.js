import * as THREE from 'three';

const FOG_DENSITY = 0.0035; // tasainen utu
const GROUND_FOG = 0.011; // maan pinnassa makaava sumu
const FOG_HEIGHT = 2.6; // metriä, jossa maasumu ohenee kolmasosaan

/**
 * Sumun määrä kameran ja pisteen välillä. Maasumu ohenee ylöspäin,
 * ja sen summa näkösäteen matkalta lasketaan tarkasti integraalina.
 */
export const FOG_AMOUNT = /* glsl */ `
  float fogAmount(float dist, float height) {
    const float k = ${(1 / FOG_HEIGHT).toFixed(4)};
    float a = max(cameraPosition.y, 0.0) * k;
    float b = max(height, 0.0) * k;
    float d = b - a;
    float layer = abs(d) < 0.001 ? exp(-a) : (exp(-a) - exp(-b)) / d;
    return 1.0 - exp(-dist * (${FOG_DENSITY} + ${GROUND_FOG} * layer));
  }
`;

/** Korvaa Three.js:n sumun korkeuden mukaan ohenevalla. Kutsuttava ennen materiaalien luontia. */
export function installHeightFog(scene) {
  scene.fog = new THREE.FogExp2(0x000000, FOG_DENSITY); // väri tulee kentästä
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
    #ifdef USE_FOG
      varying vec3 vFogView;
      varying float vFogHeight;
    #endif
  `;
  // Etäisyys lasketaan vasta kuvapisteessä: suuren maatason kulmista laskettuna se menisi väärin.
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
    #ifdef USE_FOG
      vFogView = mvPosition.xyz;
      vFogHeight = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz);
    #endif
  `;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      uniform float fogDensity;
      varying vec3 vFogView;
      varying float vFogHeight;
      ${FOG_AMOUNT}
    #endif
  `;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
    #ifdef USE_FOG
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogAmount(length(vFogView), vFogHeight));
    #endif
  `;
}

/** Yötaivas: tähdet ja kuun kajo sekä kentän mukaan mäet, revontulet tai kaupungin valot. */
export function createSky({ fog, sky: { zenith, hills, aurora, city } }) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      horizon: { value: new THREE.Color(fog) },
      zenith: { value: new THREE.Color(zenith) },
      hills: { value: hills },
      aurora: { value: aurora },
      city: { value: city },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform float hills;
      uniform float aurora;
      uniform float city;
      varying vec3 vDirection;
      float hash(vec3 p) {
        p = fract(p * 0.3183 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 d = normalize(vDirection);
        float up = max(d.y, 0.0);
        vec3 color = mix(horizon * 1.25, zenith, 1.0 - exp(-up * 5.0));

        vec3 moon = normalize(vec3(0.5, 0.42, -0.75));
        float glow = max(dot(d, moon), 0.0);
        color += vec3(0.20, 0.27, 0.40) * (0.22 * pow(glow, 40.0) + 0.05 * pow(glow, 6.0));
        color += vec3(1.1, 1.15, 1.2) * smoothstep(0.99955, 0.9997, glow);

        vec3 cell = floor(d * 330.0);
        float star = step(0.9955, hash(cell)) * smoothstep(0.5, 0.05, length(fract(d * 330.0) - 0.5));
        color += vec3(0.55, 0.62, 0.75) * star * smoothstep(0.12, 0.4, up) * (0.3 + 0.7 * hash(cell + 7.0));

        float a = atan(d.x, d.z);
        if (aurora > 0.0) {
          // Kaksi aaltoilevaa verhoa, joiden alareuna on terävä ja yläreuna häipyy.
          for (int i = 0; i < 2; i++) {
            float n = float(i);
            float base = 0.24 + n * 0.13 + 0.07 * sin(a * 2.0 + n * 2.4) + 0.03 * sin(a * 5.0 + n);
            float h = d.y - base;
            float curtain = smoothstep(-0.015, 0.03, h) * exp(-max(h, 0.0) * 7.0);
            float rays = 0.65 + 0.2 * sin(a * 47.0 + 3.0 * sin(a * 9.0)) + 0.15 * sin(a * 113.0);
            float sweep = 0.5 + 0.5 * sin(a * 1.0 + 2.6 + n * 1.3);
            color += aurora * curtain * rays * sweep * mix(vec3(0.03, 0.30, 0.15), vec3(0.16, 0.06, 0.26), clamp(h * 4.0, 0.0, 1.0));
          }
        }
        if (city > 0.0) {
          color += city * vec3(0.10, 0.055, 0.025) * exp(-up * 9.0);
          float block = floor(a * 40.0);
          float roof = 0.012 + 0.05 * hash(vec3(block, 1.0, 2.0)) * step(0.35, hash(vec3(block, 5.0, 3.0)));
          vec2 grid = vec2(a * 480.0, d.y * 420.0);
          float window = step(0.8, hash(vec3(floor(grid), 4.0))) * step(0.3, fract(grid.x)) * step(0.4, fract(grid.y));
          color = mix(color, horizon * 0.5 + window * vec3(0.5, 0.33, 0.15), step(d.y, roof));
        }
        float ridge = 0.075 + 0.028 * sin(a * 3.0 + 1.0) + 0.018 * sin(a * 7.0 + 4.0)
          + 0.006 * sin(a * 23.0) + 0.003 * abs(sin(a * 190.0)) + 0.002 * abs(sin(a * 411.0));
        color = mix(horizon * 0.62, color, max(smoothstep(ridge - 0.002, ridge + 0.002, d.y), 1.0 - hills));
        color = mix(horizon, color, smoothstep(-0.01, mix(0.07, 0.015, city), d.y));

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1; // muiden jälkeen, jotta puiden taakse jäävää taivasta ei lasketa
  return sky;
}
