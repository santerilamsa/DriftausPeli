import * as THREE from 'three';

export const FOG_COLOR = 0x101a27;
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
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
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

/** Yötaivas: tähdet, kuun kajo ja metsäisten mäkien siluetti. */
export function createSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: { horizon: { value: new THREE.Color(FOG_COLOR) } },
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
      varying vec3 vDirection;
      float hash(vec3 p) {
        p = fract(p * 0.3183 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 d = normalize(vDirection);
        float up = max(d.y, 0.0);
        vec3 color = mix(horizon * 1.25, vec3(0.0022, 0.0045, 0.011), 1.0 - exp(-up * 5.0));

        vec3 moon = normalize(vec3(0.5, 0.42, -0.75));
        float glow = max(dot(d, moon), 0.0);
        color += vec3(0.20, 0.27, 0.40) * (0.22 * pow(glow, 40.0) + 0.05 * pow(glow, 6.0));
        color += vec3(1.1, 1.15, 1.2) * smoothstep(0.99955, 0.9997, glow);

        vec3 cell = floor(d * 330.0);
        float star = step(0.9955, hash(cell)) * smoothstep(0.5, 0.05, length(fract(d * 330.0) - 0.5));
        color += vec3(0.55, 0.62, 0.75) * star * smoothstep(0.12, 0.4, up) * (0.3 + 0.7 * hash(cell + 7.0));

        float a = atan(d.x, d.z);
        float ridge = 0.075 + 0.028 * sin(a * 3.0 + 1.0) + 0.018 * sin(a * 7.0 + 4.0)
          + 0.006 * sin(a * 23.0) + 0.003 * abs(sin(a * 190.0)) + 0.002 * abs(sin(a * 411.0));
        color = mix(horizon * 0.62, color, smoothstep(ridge - 0.002, ridge + 0.002, d.y));
        color = mix(horizon, color, smoothstep(-0.01, 0.07, d.y));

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
