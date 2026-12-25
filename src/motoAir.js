import * as THREE from 'three';

/** Motocrossradan ilma: leijuva pöly, valomastojen keilat ja niiden varjot maassa. */
const MOTES = 520;
const BOX = 26; // hiukkaset kiertävät kameran ympärillä tämän kokoisessa kuutiossa (m)

/** Leijuva pöly. Se hohtaa eniten valoa vasten katsottuna. from on suunta aurinkoon, yöllä null (valo tulee ylhäältä). */
export function createDustMotes({ dust, from = null }) {
  const seeds = Float32Array.from({ length: MOTES * 3 }, () => Math.random() * BOX);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, toSun: { value: new THREE.Vector3(...(from ?? [0, 1, 0])).normalize() }, tone: { value: new THREE.Color(dust).multiplyScalar(from ? 1.5 : 0.9) } },
    vertexShader: /* glsl */ `
      uniform float time;
      uniform vec3 toSun;
      varying float vGlow;
      void main() {
        vec3 drift = vec3(time * 0.42 + 0.4 * sin(time * 0.31 + position.z), 0.22 * sin(time * 0.23 + position.x * 3.0) - time * 0.03, -time * 0.24 + 0.35 * sin(time * 0.27 + position.y));
        vec3 p = mod(position + drift - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(p + cameraPosition, 1.0);
        gl_Position = projectionMatrix * view;
        float large = fract(position.x * 7.3);
        gl_PointSize = clamp((9.0 + 16.0 * large * large) / -view.z, 1.2, 5.0);
        float toward = max(dot(normalize(p), toSun), 0.0);
        vGlow = (0.10 + ${from ? '0.55 * pow(toward, 4.0)' : '0.10'}) * (0.35 + 0.65 * fract(position.y * 5.1)) * smoothstep(${(BOX / 2).toFixed(1)}, 4.0, length(p)) * smoothstep(0.6, 2.2, -view.z);
        vGlow *= smoothstep(1.2, -0.8, p.y); // taivasta vasten pöly ei erotu
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 tone;
      varying float vGlow;
      void main() {
        gl_FragColor = vec4(tone * vGlow * smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)), 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return {
    object: points,
    update(dt) {
      material.uniforms.time.value = (material.uniforms.time.value + dt) % 3600;
    },
  };
}

/** Valomastojen keilat pölyisessä ilmassa. heads: [{ x, y, z, turn }], turn osoittaa radalle päin (+x). */
export function createDustBeams(heads, color, noise) {
  const long = 17.5;
  const geometry = new THREE.CylinderGeometry(0.9, 8.5, long, 26, 1, true).translate(0, -long / 2, 0).rotateZ(0.27);
  const material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, noise: { value: noise }, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vPlace;
      void main() {
        mat4 placed = modelViewMatrix * instanceMatrix;
        vec4 view = placed * vec4(position, 1.0);
        vFade = uv.y;
        vNormalView = normalize(mat3(placed) * normal);
        vToEye = -view.xyz;
        vPlace = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D noise;
      uniform float time;
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vPlace;
      void main() {
        float dist = length(vToEye);
        float edge = abs(dot(normalize(vNormalView), vToEye / dist));
        // Pöly ajelehtii keilan läpi hitaasti, ja maan lähellä sitä on eniten.
        float cloud = texture2D(noise, vec2(vPlace.x * 0.021 + time * 0.007 + vPlace.y * 0.03, vPlace.z * 0.021 - time * 0.004)).g;
        float strength = (0.095 * pow(vFade, 6.0) + 0.021 * vFade + 0.011) * (0.35 + 1.3 * smoothstep(0.32, 0.68, cloud)) * smoothstep(0.0, 0.22, vFade);
        strength *= pow(edge, 2.6) * exp(-dist * 0.007) * smoothstep(3.0, 13.0, dist);
        gl_FragColor = vec4(color * strength, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, // vain etupuoli: keilan sisällä kamera ei näe sitä, ja päällekkäistä piirtoa on puolet vähemmän
  });
  const mesh = new THREE.InstancedMesh(geometry, material, heads.length);
  const [matrix, spin, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
  const up = new THREE.Vector3(0, 1, 0);
  heads.forEach(({ x, y, z, turn }, i) => mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, y, z), spin.setFromAxisAngle(up, turn), one)));
  mesh.renderOrder = 1.5;
  return {
    object: mesh,
    update(dt) {
      material.uniforms.time.value = (material.uniforms.time.value + dt) % 3600;
    },
  };
}

const TEXEL = 0.4; // m
const MARGIN = 30;
const LONGEST = 24; // varjon suurin pituus (m)

const smooth = (value, low, high) => {
  const t = Math.min(Math.max((value - low) / (high - low), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Mastojen valon pitkät varjot maassa ylhäältä katsottuna. casters: [{ x, z, height, width, length = 0, turn }], length on
 * leveän esineen pituus sen omassa z-suunnassa. Jokainen esine varjostaa kahden lähimmän maston valon, jälkimmäisen heikommin.
 */
export function paintLampShade(casters, heads, lampHeight) {
  const range = (axis) => [Math.min(...casters.map((spot) => spot[axis])) - MARGIN, Math.max(...casters.map((spot) => spot[axis])) + MARGIN];
  const [[left, right], [top, bottom]] = [range('x'), range('z')];
  const width = Math.max(right - left, bottom - top);
  const size = Math.round(width / TEXEL);
  const data = new Uint8Array(size * size);
  for (const { x, z, height, width: wide, length = 0, turn = 0 } of casters) {
    const near = heads.map((head) => ({ head, distance: Math.hypot(head.x - x, head.z - z) })).filter(({ distance }) => distance < 34 && distance > 0.8).sort((a, b) => a.distance - b.distance).slice(0, 2);
    near.forEach(({ head, distance }, order) => {
      const [ux, uz] = [(x - head.x) / distance, (z - head.z) / distance];
      const reach = Math.min((distance * height) / Math.max(lampHeight - height, 1), LONGEST);
      const share = order === 0 ? 1 : 0.55 * smooth(near[0].distance / distance, 0.35, 0.95);
      const parts = Math.max(Math.ceil(length / 0.5), 1);
      for (let part = 0; part < parts; part++) {
        const shift = length ? ((part + 0.5) / parts - 0.5) * length : 0;
        const [px, pz] = [x + Math.sin(turn) * shift, z + Math.cos(turn) * shift];
        for (let along = 0; along <= reach; along += TEXEL * 0.7) {
          const blur = 0.18 + 0.045 * along;
          const half = wide / 2 + (length ? 0.26 : 0);
          const strength = 235 * share * Math.min(half / blur, 1) * (1 - 0.6 * (along / LONGEST)) * smooth(reach - along, 0, 0.5 + 0.12 * reach);
          for (let side = -half - blur; side <= half + blur; side += TEXEL * 0.7) {
            const [i, j] = [Math.floor((px + ux * along - uz * side - left) / TEXEL), Math.floor((pz + uz * along + ux * side - top) / TEXEL)];
            if (i < 0 || j < 0 || i >= size || j >= size) continue;
            const value = strength * smooth(half + blur - Math.abs(side), 0, 2 * blur);
            if (value > data[j * size + i]) data[j * size + i] = value;
          }
        }
      }
    });
  }
  return { data, size, area: new THREE.Vector3(left, top, 1 / (size * TEXEL)) };
}

export function createLampShade(...plan) {
  const { data, size, area } = paintLampShade(...plan);
  const map = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return { map, area, cast: { value: 0 } };
}
