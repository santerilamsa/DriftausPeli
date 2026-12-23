import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';
import { createRandom } from './random.js';

const KINDS = 4;
const ROW = 256;
const SPAN = 9; // kuvan leveys metreinä
const DEPTH = 3.4; // liikkeen syvyys
const NEAR = 0.75; // näyteikkunan esineiden etäisyys lasista

/** Liikkeiden takaseinät (rivit 0–3) ja ikkunan lähellä olevat esineet (rivit 4–7). */
function createInteriors() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = ROW * KINDS * 2;
  const c = canvas.getContext('2d');
  const random = createRandom(31);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const rect = (color, x, y, w, h) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const row = (index, draw) => {
    c.save();
    c.beginPath();
    c.rect(0, index * ROW, 1024, ROW);
    c.clip();
    c.translate(0, index * ROW);
    draw();
    c.restore();
  };
  /** Ihminen: pää on noin kahdeksasosa pituudesta, ja asento vaihtelee. Hieman epätarkka kuten lasin takana. */
  const person = (x, base, size, coat) => {
    c.save();
    c.filter = 'blur(0.8px)';
    c.translate(x, base);
    c.scale((random() < 0.5 ? -1 : 1) * size, size);
    const part = (color, points) => {
      c.fillStyle = color;
      c.beginPath();
      for (const [px, py] of points) c.lineTo(px, -py);
      c.fill();
    };
    const step = 0.02 + random() * 0.05;
    const legs = pick(['#1d2028', '#2b2a2c', '#38332e', '#232c3a']);
    part(legs, [[-0.085, 0.5], [0.01, 0.5], [-0.01 - step, 0.02], [-0.075 - step, 0.02]]);
    part(legs, [[-0.01, 0.5], [0.085, 0.5], [0.075 + step, 0.02], [0.01 + step, 0.02]]);
    part('#141210', [[-0.08 - step, 0.03], [0.02 - step, 0.03], [0.03 - step, 0], [-0.08 - step, 0]]);
    part('#141210', [[0.005 + step, 0.03], [0.09 + step, 0.03], [0.11 + step, 0], [0.005 + step, 0]]);
    // Takki ja hartiat, käsivarret hieman varjossa
    part(coat, [[-0.045, 0.85], [0.045, 0.85], [0.115, 0.81], [0.1, 0.62], [0.11, 0.42], [-0.11, 0.42], [-0.1, 0.62], [-0.115, 0.81]]);
    c.globalAlpha = 0.75;
    part('#0d0c0d', [[-0.115, 0.81], [-0.15, 0.62], [-0.125, 0.46], [-0.1, 0.46], [-0.112, 0.62], [-0.085, 0.76]]);
    part('#0d0c0d', [[0.115, 0.81], [0.155, 0.64], [0.09, 0.53], [0.08, 0.56], [0.115, 0.64], [0.085, 0.76]]);
    c.globalAlpha = 1;
    c.fillStyle = pick(['#8a6a56', '#6b4a3a', '#a07e68']);
    c.beginPath();
    c.ellipse(0.008, -0.915, 0.042, 0.056, 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(-0.02, -0.875, 0.04, 0.04);
    c.fillStyle = pick(['#17110e', '#2e2018', '#4a3a28', '#20232a']);
    c.beginPath();
    c.ellipse(-0.006, -0.94, 0.05, 0.045, 0.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  };

  // 0: ruokakauppa, hyllyt täynnä tavaraa ja kylmäkaapit
  row(0, () => {
    rect('#b9b6a8', 0, 0, 1024, ROW);
    for (let x = 0; x < 1024; x += 128) {
      const fridge = (x / 128) % 4 === 3;
      rect(fridge ? '#dcecf4' : '#8f8a7c', x + 3, 52, 122, 204);
      for (let y = 88; y < 256; y += 34) {
        for (let at = x + 8; at < x + 116;) {
          const [w, h] = [5 + random() * 9, 14 + random() * 13];
          rect(`hsl(${random() * 360} ${40 + random() * 40}% ${32 + random() * 34}%)`, at, y - h, w, h);
          at += w + 1.5;
        }
        rect(fridge ? '#9fb4c0' : '#5c574c', x + 3, y, 122, 4);
      }
      rect(pick(['#a83228', '#2c6a4a', '#30507e']), x + 3, 34, 122, 16);
    }
  });
  // 1: vaateliike, rekit ja puuseinä
  row(1, () => {
    rect('#8d7257', 0, 0, 1024, ROW);
    for (let x = 0; x < 1024; x += 32) rect('rgb(50 34 22 / 0.35)', x, 0, 2, ROW);
    for (let x = 24; x < 1000; x += 250) {
      rect('#2a2522', x, 96, 190, 4);
      for (let at = x + 6; at < x + 180; at += 9) {
        rect(`hsl(${pick([10, 30, 210, 220, 345])} ${12 + random() * 30}% ${16 + random() * 55}%)`, at, 100, 8, 66 + random() * 34);
      }
      rect('#e9dcc2', x + 40, 34, 110, 40);
      rect('#5a4633', x + 44, 38, 102, 32);
    }
  });
  // 2: ravintola, tiski, pullot, lamput ja asiakkaita
  row(2, () => {
    rect('#6b3c2a', 0, 0, 1024, ROW);
    rect('#3a2018', 0, 150, 1024, 106);
    for (const y of [66, 104]) {
      rect('#2a1710', 0, y, 1024, 5);
      for (let x = 6; x < 1016; x += 12) if (random() < 0.8) rect(pick(['#d8a24a', '#57875a', '#b9c7c0', '#a4482c']), x, y - 24, 7, 24);
    }
    for (let x = 60; x < 1024; x += 170) {
      rect('#efe2bd', x, 14, 96, 30);
      for (let y = 20; y < 40; y += 6) rect('#7a3424', x + 8, y, 60 + random() * 20, 2);
    }
    for (let x = 90; x < 1000; x += 120 + random() * 60) person(x, 210, 122, pick(['#e8e4da', '#33404f', '#2d2a2a']));
    rect('#a8794c', 0, 172, 1024, 9);
    rect('#4e2c1c', 0, 181, 1024, 75);
  });
  // 3: pelihalli, seinä täynnä hehkuvia ruutuja
  row(3, () => {
    rect('#1c1630', 0, 0, 1024, ROW);
    for (let x = 10; x < 1000; x += 76) {
      const hue = pick([190, 300, 330, 45, 140]);
      rect('#0c0a14', x, 60, 64, 196);
      rect(`hsl(${hue} 90% 60%)`, x + 4, 64, 56, 18);
      rect(`hsl(${hue + 40} 80% 34%)`, x + 8, 92, 48, 46);
      for (let i = 0; i < 9; i++) rect(`hsl(${random() * 360} 90% 65%)`, x + 10 + random() * 40, 94 + random() * 38, 3 + random() * 7, 3 + random() * 5);
      rect(`hsl(${hue} 60% 40%)`, x + 4, 150, 56, 6);
    }
    rect('#ff4fa0', 0, 36, 1024, 4);
    rect('#38d6ff', 0, 46, 1024, 3);
  });

  // Ikkunan lähellä olevat esineet läpinäkyvällä pohjalla
  row(4, () => {
    for (const x of [90, 420, 760]) {
      rect('#5d5a50', x, 172, 150, 84);
      for (let i = 0; i < 26; i++) rect(`hsl(${pick([8, 38, 95, 28])} 70% ${38 + random() * 20}%)`, x + 4 + (i % 13) * 11, 158 + Math.floor(i / 13) * 30, 10, 16);
      rect('#f0e4b8', x + 40, 128, 66, 26);
    }
    person(320, 250, 145, '#2f4660');
  });
  row(5, () => {
    for (const [x, coat, legs] of [[70, '#7d2c2c', '#23262c'], [190, '#c9b99a', '#3a3a40'], [330, '#24364c', '#8a8172'], [610, '#33463a', '#1f2024'], [740, '#b58a3c', '#2b2b30'], [900, '#d9d6cf', '#4b3a30']]) {
      c.fillStyle = '#d9c7b4';
      c.beginPath();
      c.ellipse(x, 92, 10, 14, 0, 0, Math.PI * 2);
      c.fill();
      rect('#d9c7b4', x - 4, 102, 8, 12);
      c.fillStyle = coat;
      c.beginPath();
      c.moveTo(x - 25, 114);
      c.quadraticCurveTo(x, 106, x + 25, 114);
      c.lineTo(x + 31, 172);
      c.lineTo(x + 19, 174);
      c.lineTo(x + 23, 196);
      c.lineTo(x - 23, 196);
      c.lineTo(x - 19, 174);
      c.lineTo(x - 31, 172);
      c.fill();
      rect(legs, x - 17, 194, 15, 54);
      rect(legs, x + 2, 194, 15, 54);
      rect('#e6e0d4', x - 34, 248, 68, 8);
    }
  });
  row(6, () => {
    for (let x = 80; x < 1000; x += 190) {
      rect('#2b1a12', x - 1, 0, 2, 46);
      c.fillStyle = '#ffd890';
      c.beginPath();
      c.arc(x, 58, 17, 0, Math.PI * 2);
      c.fill();
      rect('#3a2317', x - 48, 196, 96, 7);
      rect('#26160e', x - 4, 203, 8, 53);
      if (random() < 0.8) person(x - 62, 250, 118, pick(['#54302e', '#2c3c4c', '#46503c']));
      if (random() < 0.6) person(x + 62, 250, 118, pick(['#8a7a62', '#26262c', '#5c2f3c']));
      rect('#f2eee2', x - 16, 188, 14, 8);
    }
  });
  row(7, () => {
    for (let x = 60; x < 1000; x += 235) {
      rect('#15111f', x, 96, 84, 160);
      rect('#e04a92', x, 96, 84, 5);
      rect('#48c8ee', x + 78, 101, 6, 155);
      person(x + 128, 254, 150, pick(['#2c2a3a', '#4a2030', '#203a44']));
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Näyteikkunat, joista näkee sisään. Huone lasketaan varjostimessa katseen suunnasta,
 * joten jokainen liike on vain yksi pinta, mutta sen sisällä on syvyyttä.
 * shops: [{ matrix, width, height, kind, tint, seed }]. Päivällä (day) sisällä on hämärämpää kuin kadulla, ja lasista
 * heijastuvat taivas ja vastapäiset talot.
 */
export function createShopfronts(shops, day = false) {
  const interiors = createInteriors();
  const material = new THREE.ShaderMaterial({
    uniforms: { interiors: { value: interiors } },
    vertexShader: /* glsl */ `
      attribute vec4 shop; // leveys, korkeus, laji, siirto
      varying vec2 vAt;
      varying vec3 vRay;
      varying vec4 vShop;
      varying vec3 vTint;
      varying float vFog;
      ${FOG_AMOUNT}
      void main() {
        vShop = shop;
        vTint = instanceColor;
        vAt = vec2(position.x, position.y + 0.5) * shop.xy;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 ray = world.xyz - cameraPosition;
        vec3 side = normalize(instanceMatrix[0].xyz);
        vRay = vec3(dot(ray, side), ray.y, dot(ray, vec3(-side.z, 0.0, side.x)));
        vFog = fogAmount(length(ray), world.y);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D interiors;
      varying vec2 vAt;
      varying vec3 vRay;
      varying vec4 vShop;
      varying vec3 vTint;
      varying float vFog;
      vec4 look(vec3 at, float row) {
        float v = clamp(at.y / vShop.y, 0.01, 0.99);
        return texture2D(interiors, vec2(at.x / ${SPAN.toFixed(1)} + vShop.w, (${KINDS * 2 - 1}.0 - row + v) / ${KINDS * 2}.0));
      }
      void main() {
        vec3 ray = vRay / max(-vRay.z, 0.02);
        float half_ = vShop.x * 0.5;
        vec3 start = vec3(vAt, 0.0);
        vec3 back = start + ray * ${DEPTH.toFixed(1)};
        vec3 color = look(back, vShop.z).rgb * (0.55 + 0.45 * smoothstep(0.0, 2.2, back.y));

        // Seinä, lattia tai katto tulee vastaan ennen takaseinää.
        float toSide = (ray.x > 0.0 ? half_ - vAt.x : -half_ - vAt.x) / (abs(ray.x) < 0.001 ? 0.001 : ray.x);
        float toLevel = (ray.y > 0.0 ? vShop.y - vAt.y : -vAt.y) / (abs(ray.y) < 0.001 ? 0.001 : ray.y);
        float near = min(toSide, toLevel);
        if (near < ${DEPTH.toFixed(1)}) {
          vec3 hit = start + ray * near;
          float inward = near / ${DEPTH.toFixed(1)};
          if (toSide < toLevel) {
            color = vec3(0.34) * (0.4 + 0.6 * clamp(hit.y / vShop.y, 0.0, 1.0)) * (1.0 - 0.3 * inward);
          } else if (ray.y > 0.0) {
            vec2 panel = abs(fract(vec2(hit.x / 2.4, near / 1.5)) - 0.5);
            color = mix(vec3(0.3), vec3(2.6), step(panel.x, 0.3) * step(panel.y, 0.13));
          } else {
            vec2 slab = step(0.04, fract(vec2(hit.x, near) / 0.6));
            color = vec3(0.26) * (0.7 + 0.3 * slab.x * slab.y) + 0.12 * color;
          }
        }
        vec3 front = start + ray * ${NEAR.toFixed(2)};
        vec4 item = look(front, vShop.z + ${KINDS}.0);
        float inside = step(abs(front.x), half_) * step(0.0, front.y) * step(front.y, vShop.y);
        color = mix(color, item.rgb * 0.8, item.a * inside);
        color *= vTint;

        // Karmit, ovi ja sokkeli
        float bay = vShop.x / max(floor(vShop.x / 2.3), 1.0);
        float column = abs(fract((vAt.x + half_) / bay + 0.5) - 0.5) * bay;
        float edge = min(column, min(vAt.y - 0.22, vShop.y - vAt.y));
        float soft = max(fwidth(vAt.x) + fwidth(vAt.y), 0.01) * 0.7;
        float glass = smoothstep(0.055 - soft, 0.055 + soft, edge);
        float bar = abs(vAt.y - vShop.y + 0.62);
        glass *= smoothstep(0.03 - soft, 0.03 + soft, bar);
        float graze = pow(1.0 - clamp(-vRay.z / length(vRay), 0.0, 1.0), 4.0);
        color = mix(color, vec3(0.05, 0.055, 0.075), 0.65 * graze);
        ${day ? /* glsl */ `
        vec3 out_ = normalize(vec3(vRay.xy, -vRay.z));
        float house = 0.30 + 0.16 * step(0.5, fract(sin(floor(out_.x * 5.0 + vShop.w * 9.0) * 12.9) * 437.5));
        vec3 seen = mix(vec3(0.17, 0.165, 0.16), vec3(0.62, 0.72, 0.84), smoothstep(house - 0.02, house + 0.02, out_.y));
        seen = mix(vec3(0.14, 0.14, 0.145), seen, smoothstep(-0.03, 0.03, out_.y));
        color = mix(color * 0.42, seen, 0.16 + 0.75 * graze);
        color = mix(vec3(0.07, 0.072, 0.078), color, glass);` : 'color = mix(vec3(0.016, 0.017, 0.02), color, glass);'}
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.a = 1.0 - vFog;
      }
    `,
    transparent: true,
  });
  const geometry = new THREE.PlaneGeometry(1, 1);
  const data = new Float32Array(shops.length * 4);
  const mesh = new THREE.InstancedMesh(geometry, material, shops.length);
  const color = new THREE.Color();
  shops.forEach(({ matrix, width, height, kind, tint, seed }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color.set(tint));
    data.set([width, height, kind, seed], i * 4);
  });
  geometry.setAttribute('shop', new THREE.InstancedBufferAttribute(data, 4));
  mesh.frustumCulled = false;
  return { object: mesh, dispose: () => interiors.dispose() };
}
