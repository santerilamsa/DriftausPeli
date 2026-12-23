import * as THREE from 'three';
import { createRandom } from './random.js';

/** Kylät laakson pohjalla: [x, z, säde, talojen määrä]. */
const VILLAGES = [[-120, -470, 95, 230], [130, -590, 130, 260], [-340, -580, 100, 150], [330, -440, 70, 110], [-20, -330, 40, 50], [540, -330, 90, 120], [-560, -330, 80, 100]];
const MIST = { left: -1000, right: 1000, top: -1060, bottom: -60, cell: 25, layers: [[7, 0.62], [15, 0.4]] }; // kerroksen korkeus ja peittävyys
const LIGHT_COLORS = [0xffb45e, 0xffc987, 0xffa040, 0xfff0d0, 0xcfe4ff];

const highwayAt = (x) => -505 + 34 * Math.sin(x * 0.009) + 9 * Math.sin(x * 0.031);

/** Kylien talot: { x, z, up, hex, power, turn }, joissa up on valon korkeus, hex väri ja power kirkkaus. */
function placeHomes() {
  const random = createRandom(48);
  const places = [];
  for (const [cx, cz, radius, homes] of VILLAGES) {
    const turn = random() * 3;
    for (let i = 0; i < homes; i++) {
      // Talot ovat katujen varsilla.
      const street = Math.round((random() + random() - 1) * 4) * 0.22;
      const along = random() + random() - 1;
      const [u, v] = i % 2 ? [along, street] : [street, along];
      const [x, z] = [cx + (u * Math.cos(turn) - v * Math.sin(turn)) * radius, cz + (u * Math.sin(turn) + v * Math.cos(turn)) * radius * 0.8];
      places.push({
        x: x + random() * 3, z: z + random() * 3, up: 2 + random() * 4,
        hex: LIGHT_COLORS[Math.floor(random() ** 1.6 * LIGHT_COLORS.length)], power: 0.35 + random() ** 2 * 1.4, turn: -turn + (i % 2 ? 0 : Math.PI / 2),
      });
    }
  }
  return places;
}

/** Kylien ja teiden valot yhtenä pistejoukkona. Valot näkyvät usvan läpi kauas. */
function createVillageLights(slopeAt) {
  const [position, color] = [[], []];
  const tint = new THREE.Color();
  const add = (x, z, up, hex, power) => {
    position.push(x, slopeAt(x, z) + up, z);
    color.push(...tint.set(hex).multiplyScalar(power).toArray());
  };
  for (const { x, z, up, hex, power } of placeHomes()) add(x, z, up, hex, power);
  // Valtatie laakson poikki
  for (let x = -760; x < 800; x += 19) add(x, highwayAt(x), 7, 0xffa040, 0.6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const lights = new THREE.Points(geometry, new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vColor;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); // kauimmatkin valot mahtuvat kuvaan
        gl_PointSize = clamp(1500.0 / -view.z, 2.5, 9.0);
        vColor = color * exp(view.z * 0.0011);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float away = length(gl_PointCoord - 0.5) * 2.0;
        float glow = smoothstep(0.42, 0.1, away) + 0.22 * (1.0 - smoothstep(0.2, 1.0, away));
        gl_FragColor = vec4(vColor * glow, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  lights.renderOrder = 1.4;
  return lights;
}

/** Päivällä kylät näkyvät harjakattoisina taloina ja valtatie vaaleana nauhana. */
function createVillages(slopeAt) {
  const [walls, roofs] = [[0xc9c4b8, 0xb5a78c, 0xa39e94, 0xd2cec4], [0x55565a, 0x6e4436, 0x5a4c43, 0x484f57]];
  const homes = placeHomes();
  const body = new THREE.BoxGeometry(9, 5, 7).translate(0, 1.5, 0);
  const roof = new THREE.CylinderGeometry(0.1, 5.4, 3, 4).rotateY(Math.PI / 4).scale(1.32, 1, 1.02).translate(0, 5.5, 0);
  const [matrix, spot, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);
  const group = new THREE.Group();
  for (const [geometry, colors] of [[body, walls], [roof, roofs]]) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), homes.length);
    homes.forEach(({ x, z, up: tall, power, turn }, i) => {
      const scale = 0.5 + 0.2 * power;
      mesh.setMatrixAt(i, matrix.compose(spot.set(x, slopeAt(x, z), z), spin.setFromAxisAngle(up, turn), size.set(scale, scale * (0.7 + tall * 0.1), scale)));
      mesh.setColorAt(i, tint.set(colors[(i * 7 + Math.floor(tall * 5)) % 4]));
    });
    group.add(mesh);
  }
  const [position, index] = [[], []];
  for (let x = -680, n = 0; x <= 640; x += 10, n += 2) {
    const z = highwayAt(x);
    const y = Math.max(slopeAt(x, z - 6), slopeAt(x, z + 6)) + 1.4;
    position.push(x, y, z - 6, x, y, z + 6);
    if (n) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
  }
  const highway = new THREE.BufferGeometry();
  highway.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  highway.setIndex(index);
  highway.computeVertexNormals();
  group.add(new THREE.Mesh(highway, new THREE.MeshLambertMaterial({ color: 0x8b8c8b, side: THREE.DoubleSide })));
  return group;
}

/** Usva laakson pohjalla. Se ohenee rinteen rajassa, joten pinta ei leikkaa maata viivana. */
function createMist(slopeAt, noise, fog) {
  const { left, right, top, bottom, cell, layers } = MIST;
  const [columns, rows] = [(right - left) / cell, (bottom - top) / cell];
  const material = new THREE.ShaderMaterial({
    uniforms: { noise: { value: noise }, tint: { value: new THREE.Color(fog) } },
    vertexShader: /* glsl */ `
      attribute float room;
      varying float vRoom;
      varying vec3 vPlace;
      void main() {
        vRoom = room;
        vPlace = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform vec3 tint;
      varying float vRoom;
      varying vec3 vPlace;
      void main() {
        float wide = texture2D(noise, vPlace.xz * 0.0011 + vPlace.y * 0.03).g;
        float wisps = texture2D(noise, vPlace.zx * vec2(0.0046, 0.0031) + vPlace.y * 0.07).g;
        float cover = smoothstep(0.34, 0.66, 0.6 * wide + 0.4 * wisps);
        float dist = distance(cameraPosition, vPlace);
        float alpha = cover * smoothstep(0.0, 9.0, vRoom) * smoothstep(1000.0, 650.0, dist) * smoothstep(20.0, 90.0, dist);
        gl_FragColor = vec4(tint * 1.5 + vec3(0.050, 0.066, 0.094) * (0.35 + 1.1 * wisps), alpha * 0.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false,
  });
  const group = new THREE.Group();
  for (const [height, strength] of layers) {
    const geometry = new THREE.PlaneGeometry(right - left, bottom - top, columns, rows).rotateX(-Math.PI / 2).translate((left + right) / 2, height, (top + bottom) / 2);
    const position = geometry.getAttribute('position');
    const room = Float32Array.from({ length: position.count }, (_, i) => (height - slopeAt(position.getX(i), position.getZ(i))) * strength * 1.6);
    geometry.setAttribute('room', new THREE.BufferAttribute(room, 1));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1.2 + height * 0.001;
    group.add(mesh);
  }
  return group;
}

/** Vuorijonot laakson takana kuutamossa tai päivällä (sun) auringossa. Ne ovat niin kaukana, että niiden paikka kuvassa riippuu vain katselusuunnasta. */
function createRidges(noise, fog, sun = null) {
  const facing = sun ? Math.atan2(sun.from[0], -sun.from[2]) / Math.PI : 0.187; // valon ilmansuunta
  const material = new THREE.ShaderMaterial({
    uniforms: { noise: { value: noise }, horizon: { value: new THREE.Color(fog) } },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vRay = position;
        vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform vec3 horizon;
      varying vec3 vRay;
      float pixel; // kuvapisteen leveys kohinakuvan pisteinä, kun kuva toistuu kerran
      /** Tarkkuus lasketaan itse, koska silmukan ohitetut haarat rikkoisivat näytönohjaimen oman laskun. */
      vec4 grain(vec2 at, float scale) {
        return textureLod(noise, at, log2(max(scale * pixel, 1.0)));
      }
      float crest(float a, float n) {
        float peaks = grain(vec2(a * (0.55 + n * 0.31), 0.13 + n * 0.29), 0.32).g;
        float jags = grain(vec2(a * (2.3 + n), 0.41 + n * 0.17), 1.2).g;
        float teeth = grain(vec2(a * 11.0, 0.7 + n * 0.1), 3.5).g;
        return 0.24 - n * 0.066 + (peaks - 0.5) * (0.42 - 0.09 * n) + (jags - 0.5) * 0.085 + (teeth - 0.5) * 0.014;
      }
      void main() {
        vec3 d = normalize(vRay);
        float a = atan(d.x, -d.z) * 0.31830989; // laakson suunta on keskellä, sauma vuoren puolella
        pixel = length(fwidth(d)) * float(textureSize(noise, 0).x);
        vec4 color = vec4(0.0);
        // Lähimmästä jonosta kauimpaan: peittoon jäävää tai huipun yläpuolista osaa ei lasketa.
        for (int i = 2; i >= 0; i--) {
          float n = float(i);
          float top = crest(a, n);
          float edge = smoothstep(top + 0.0022, top - 0.0022, d.y);
          if (edge <= 0.0) continue;
          // Kuun puoleiset rinteet ovat vaaleampia, ja jyrkänteissä on uurteita.
          float slope = (crest(a + 0.012, n) - crest(a - 0.012, n)) * 26.0;
          float side = clamp((a - ${facing.toFixed(3)}) * 9.0, -1.0, 1.0);
          // Harjanteet laskeutuvat huipuilta vinosti ja haarautuvat alempana.
          float fall = (top - d.y) * (1.0 + n);
          float spur = grain(vec2(a * (9.0 + 3.0 * n) + fall * 1.7, fall * 1.9 + n * 0.3), 4.0).g - grain(vec2((a + 0.006 * side) * (9.0 + 3.0 * n) + fall * 1.7, fall * 1.9 + n * 0.3), 4.0).g;
          float rib = grain(vec2(a * 31.0 - fall * 4.0, fall * 6.0 + n * 0.2), 10.0).g;
          float patchy = grain(vec2(a * 5.0 + fall, d.y * 2.6 + n * 0.37), 3.0).g;
          float lit = clamp(0.30 + slope * side * 0.6 + spur * 2.2 * smoothstep(0.3, 0.6, patchy) + (rib - 0.5) * 0.5 + (patchy - 0.5) * 0.5, 0.0, 1.0);
          float depth = clamp((top - d.y) / 0.22, 0.0, 1.0);
          ${sun ? /* glsl */ `
          // Alarinteet ovat metsää, ylempänä on paljasta kalliota ja korkeimmilla huipuilla ensilumi.
          float bare = smoothstep(0.02, -0.03, fall - 0.05 - 0.10 * (patchy - 0.4)) * step(n, 1.5);
          float snowy = smoothstep(-0.02, 0.09, d.y - max(0.20, top - 0.085) + 0.10 * (patchy - 0.5) + 0.09 * (rib - 0.5)) * step(n, 1.5);
          vec3 stone = mix(mix(vec3(0.030, 0.055, 0.026), vec3(0.088, 0.112, 0.048), smoothstep(0.46, 0.60, 0.6 * patchy + 0.4 * rib)), vec3(0.24, 0.23, 0.21), bare);
          stone = mix(stone, vec3(0.80, 0.83, 0.88), snowy) * mix(vec3(0.34, 0.42, 0.58), vec3(1.25, 1.18, 1.05), lit);
          float haze = clamp(0.56 - 0.18 * n + 0.24 * smoothstep(0.16, -0.06, d.y), 0.0, 1.0);
          color += (1.0 - color.a) * edge * vec4(mix(stone, horizon * vec3(0.80, 0.90, 1.0), haze), 1.0);
          ` : /* glsl */ `
          vec3 stone = mix(vec3(0.0065, 0.010, 0.017), vec3(0.050, 0.068, 0.100), lit * (1.0 - 0.75 * depth));
          // Kauempi jono ja rinteiden alaosat sulautuvat usvaan.
          float haze = clamp(0.52 - 0.21 * n + 0.75 * smoothstep(0.16, -0.05, d.y), 0.0, 1.0);
          color += (1.0 - color.a) * edge * vec4(mix(stone, horizon * 1.25, haze), 1.0);
          `}
          if (color.a > 0.995) break;
        }
        if (color.a < 0.01) discard;
        color.rgb /= color.a;
        gl_FragColor = color;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide, depthWrite: false, transparent: true,
  });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.95, 48, 1, true).translate(0, 0.16, 0), material);
  band.frustumCulled = false;
  band.renderOrder = 1.1; // taivaan jälkeen
  return band;
}

/** Näkymä tieltä: vuorijonot, usva ja kylien valot, päivällä (sun) usvan ja valojen tilalla kylät. */
export function createBackdrop({ shape: { slopeAt } }, noise, fog, sun = null) {
  const group = new THREE.Group();
  if (sun) group.add(createRidges(noise, fog, sun), createVillages(slopeAt));
  else group.add(createRidges(noise, fog), createMist(slopeAt, noise, fog), createVillageLights(slopeAt));
  return group;
}
