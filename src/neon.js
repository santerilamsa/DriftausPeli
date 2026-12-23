import * as THREE from 'three';
import { FOG_AMOUNT } from './atmosphere.js';

const WORDS = [
  'RAMEN', 'YÖKAHVILA', 'KIOSKI', 'KARAOKE', 'BAARI 24 H', 'PIZZA', 'KINO', 'PELIHALLI',
  'KEBAB', 'DISKO', 'KIRPPIS', 'APTEEKKI',
];
/** Kuhunkin liikkeeseen sopivat sanat: kauppa, vaatteet, ravintola ja pelihalli. */
export const SHOP_WORDS = [[2, 11], [10], [0, 1, 4, 5, 8], [3, 6, 7, 9]];
const COLUMNS = 2;
const ROWS = 9;
/** Kyltin kuvat: 0–11 sanoja, sitten nuoli, valoputki, kaksi näyteikkunaa heijastuksia varten ja pyöreä valo. */
export const NEON = { words: WORDS.length, arrow: 12, tube: 13, shops: [14, 15], dot: 16 };
const REFLECT_REACH = '150.0'; // heijastuksen suurin etäisyys kamerasta (m)
const REFLECT_BELOW = 16; // tätä korkeammalla olevat valot eivät heijastu katuun
const STREET = 0.075;
const STRETCH = '0.8'; // heijastuksen venymä kyltin korkeuksina

/** R = valkoisena hehkuva putki, G = värillinen hehku sen ympärillä. */
function createAtlas() {
  const [width, height] = [512, 128];
  const canvas = document.createElement('canvas');
  canvas.width = width * COLUMNS;
  canvas.height = height * ROWS;
  const context = canvas.getContext('2d');
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = 'lighter';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = context.lineCap = 'round';

  const cell = (index, draw) => {
    context.save();
    context.beginPath();
    context.rect((index % COLUMNS) * width, Math.floor(index / COLUMNS) * height, width, height);
    context.clip();
    context.translate(((index % COLUMNS) + 0.5) * width, (Math.floor(index / COLUMNS) + 0.5) * height);
    draw();
    context.restore();
  };
  /** Piirtää saman ääriviivan ensin leveänä hehkuna ja lopuksi ohuena putkena. */
  const tube = (stroke) => {
    for (const [line, blur, style] of [[9, 26, 'rgb(0 120 0)'], [6, 8, 'rgb(0 150 0)'], [3, 0, 'rgb(255 90 0)']]) {
      context.lineWidth = line;
      context.shadowBlur = blur;
      context.shadowColor = 'rgb(0 255 0)';
      context.strokeStyle = style;
      stroke();
    }
  };

  WORDS.forEach((word, index) => cell(index, () => {
    let size = 96;
    const font = () => { context.font = `700 ${size}px Bahnschrift, 'Segoe UI', sans-serif`; };
    font();
    size = Math.min(size, (size * 400) / context.measureText(word).width);
    font();
    tube(() => context.strokeText(word, 0, 6));
    context.fillStyle = 'rgb(150 60 0)';
    context.fillText(word, 0, 6);
    if (index % 3 === 0) tube(() => context.strokeRect(-238, -52, 476, 104));
  }));
  cell(NEON.arrow, () => tube(() => {
    context.beginPath();
    for (const x of [-120, 0, 120]) {
      context.moveTo(x - 30, -36);
      context.lineTo(x + 30, 0);
      context.lineTo(x - 30, 36);
    }
    context.stroke();
  }));
  cell(NEON.tube, () => tube(() => {
    context.beginPath();
    context.moveTo(-225, 0);
    context.lineTo(225, 0);
    context.stroke();
  }));
  cell(NEON.dot, () => {
    context.filter = 'blur(8px)';
    context.fillStyle = 'rgb(200 255 0)';
    context.beginPath();
    context.ellipse(0, 0, 150, 38, 0, 0, Math.PI * 2);
    context.fill();
  });
  // Näyteikkunat: valaistu tila, hyllyt ja karmit
  NEON.shops.forEach((index, kind) => cell(index, () => {
    context.globalCompositeOperation = 'source-over';
    const light = context.createLinearGradient(0, -56, 0, 56);
    light.addColorStop(0, 'rgb(60 170 0)');
    light.addColorStop(0.5, 'rgb(12 85 0)');
    light.addColorStop(1, 'rgb(0 32 0)');
    context.fillStyle = light;
    context.fillRect(-244, -54, 488, 108);
    for (let i = 0; i < 46; i++) {
      const x = -236 + ((i * 97) % 466);
      const row = i % 3;
      context.fillStyle = `rgb(${(i * 53) % 40} ${8 + ((i * 71) % 130)} 0)`;
      if (kind === 0) context.fillRect(x, -22 + row * 26, 7 + (i % 4) * 4, 14);
      else if (row === 0) context.fillRect(x, -10 + (i % 5) * 5, 22, 60);
    }
    context.fillStyle = '#000';
    for (const x of [-124, -2, 120]) context.fillRect(x, -56, 5, 112);
  }));

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

const shared = /* glsl */ `
  uniform sampler2D atlas;
  uniform float time;
  varying vec2 vCell;
  varying vec2 vSign;
  varying vec3 vColor;
  varying float vFlicker;
  vec3 neon(vec2 uv, float bias) {
    vec2 tube = texture2D(atlas, (vCell + clamp(uv, 0.01, 0.99)) / vec2(${COLUMNS}.0, ${ROWS}.0), bias).rg;
    return vColor * tube.g * 1.5 + mix(vColor, vec3(1.0), 0.55) * tube.r * 1.6;
  }
  float glow() {
    // Muutama viallinen kyltti räpsyy.
    return vFlicker < 0.93 ? 1.0 : 0.35 + 0.65 * step(0.32, fract(sin(floor(time * 11.0) * 12.9 + vFlicker * 400.0) * 437.5));
  }
`;
const vertexStart = /* glsl */ `
  attribute vec4 sign; // kuva, räpsyntä, kirkkaus, taustan peittävyys
  varying vec2 vCell;
  varying vec2 vSign;
  varying vec3 vColor;
  varying float vFlicker;
  void prepare() {
    vSign = uv;
    vCell = vec2(mod(sign.x, ${COLUMNS}.0), ${ROWS - 1}.0 - floor(sign.x / ${COLUMNS}.0));
    vColor = instanceColor * sign.z;
    vFlicker = sign.y;
  }
`;

/** plate on kyltin taustalevyn väri: yöllä musta, päivällä tummanharmaa. */
function createSignMaterial(uniforms, plate) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${vertexStart}
      varying float vFog;
      varying float vSolid;
      ${FOG_AMOUNT}
      void main() {
        prepare();
        vSolid = sign.w;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vFog = fogAmount(distance(world.xyz, cameraPosition), world.y);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      ${shared}
      varying float vFog;
      varying float vSolid;
      void main() {
        vec2 uv = gl_FrontFacing ? vSign : vec2(1.0 - vSign.x, vSign.y);
        gl_FragColor = vec4(${plate ? `(neon(uv, 0.0) * glow() + vec3(${plate.toFixed(3)}) * vSolid)` : 'neon(uv, 0.0) * glow()'} * (1.0 - vFog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.a = vSolid * (1.0 - vFog); // kyltin tumma tausta peittää seinän ikkunat
      }
    `,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/**
 * Kylttien peilikuvat märässä kadussa. Kyltti peilataan kadun alle, mutta sen syvyys lasketaan
 * kohdasta, jossa katse osuu katuun. Siksi autot ja talot peittävät heijastuksen oikein
 * eikä maisemaa tarvitse piirtää toiseen kertaan.
 */
function createReflectionMaterial(uniforms, strength) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${vertexStart}
      varying vec3 vMirrored;
      varying vec2 vRise; // kuvan suunta, joka osoittaa maailmassa ylös
      void main() {
        prepare();
        // Märkä asfaltti venyttää heijastuksen katsojaa kohti: kuva jatkuu kyltin yläpuolelle.
        vec2 lift = vec2(instanceMatrix[0].y, instanceMatrix[1].y);
        vRise = abs(lift.x) > abs(lift.y) ? vec2(lift.x > 0.0 ? 1.0 : -1.0, 0.0) : vec2(0.0, lift.y > 0.0 ? 1.0 : -1.0);
        float top = step(0.0, dot(position.xy, vRise)) * ${STRETCH};
        vSign += vRise * top;
        vec4 world = modelMatrix * instanceMatrix * vec4(position + vec3(vRise * top, 0.0), 1.0);
        world.y = ${STREET} - (world.y - ${STREET}) * 1.12;
        vMirrored = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
        vec3 ray = world.xyz - cameraPosition;
        vec3 street = cameraPosition + ray * (cameraPosition.y - ${STREET}) / max(-ray.y, 0.001);
        vec4 surface = projectionMatrix * viewMatrix * vec4(street, 1.0);
        gl_Position.z = surface.z / surface.w * gl_Position.w;
        // Sumu peittää kaukaiset heijastukset, joten ne jätetään piirtämättä.
        if (distance(instanceMatrix[3].xz, cameraPosition.xz) > ${REFLECT_REACH}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${shared}
      uniform sampler2D noise;
      varying vec3 vMirrored;
      varying vec2 vRise;
      ${FOG_AMOUNT}
      void main() {
        // Takaa katsottuna valoputki, nuoli tai näyteikkuna on rakenteen takana piilossa.
        if (gl_FrontFacing && vCell.y < 2.5) discard;
        vec3 ray = vMirrored - cameraPosition;
        vec3 street = cameraPosition + ray * (cameraPosition.y - ${STREET}) / max(-ray.y, 0.001);
        vec4 grain = texture2D(noise, street.xz * 0.42);
        float puddle = smoothstep(0.50, 0.62, texture2D(noise, street.xz * 0.021).g);
        vec2 uv = gl_FrontFacing ? vec2(1.0 - vSign.x, vSign.y) : vSign;
        uv += (grain.ba - 0.5) * mix(0.75, 0.07, puddle);
        // Korkeus kyltissä 0…1 ja siitä ylöspäin venymä, jossa valo hiipuu.
        float climb = dot(vSign - 0.5, vRise) + 0.5;
        float over = max(climb - 0.7, 0.0);
        vec2 turned = gl_FrontFacing ? vec2(-vRise.x, vRise.y) : vRise;
        uv -= turned * over * 0.9;
        vec2 smear = turned * mix(0.42, 0.10, puddle);
        float blur = mix(5.0, 1.8, puddle) + 1.6 * over;
        vec3 color = (neon(uv + smear * 0.6, blur) + neon(uv - smear * 0.6, blur)) * 0.5;
        float beside = dot(vSign - 0.5, vRise.yx) + 0.5;
        // Karhea pinta levittää valon ilman rajoja: kirkkain kohta on keskellä ja häntä venyy katsojaa kohti.
        float middle = clamp(1.0 - 4.0 * (beside - 0.5) * (beside - 0.5) * mix(1.0, 0.75, puddle), 0.0, 1.0);
        middle *= smoothstep(0.0, 0.12, beside) * smoothstep(1.0, 0.88, beside);
        float tail = smoothstep(0.0, 0.5, climb) * exp(-1.9 * max(climb - 0.55, 0.0)) * smoothstep(1.8, 1.25, climb);
        vec2 edge = vec2(middle * middle, tail);
        float facing = -normalize(ray).y;
        float fresnel = 0.05 + 0.95 * pow(1.0 - facing, 5.0);
        float seen = length(ray);
        color *= edge.x * edge.y * fresnel * mix(0.75, 1.0, puddle) * (1.0 - fogAmount(seen, 1.0));
        gl_FragColor = vec4(color * glow()${strength < 1 ? ` * ${strength.toFixed(2)}` : ''}, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** signs: [{ matrix, image, color, brightness }]. Näyteikkunoista ja pyöreistä valoista piirretään vain heijastus. Kyltit ja heijastukset ovat yksi piirtokutsu kumpikin. */
export function createNeon(signs, noise, random, day = false) {
  const uniforms = { atlas: { value: createAtlas() }, noise: { value: noise }, time: { value: 0 } };
  const build = (list, material) => {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const data = new Float32Array(list.length * 4);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const color = new THREE.Color();
    list.forEach(({ matrix, image, color: hex, brightness = 1, flicker }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.set(hex));
      data.set([image, flicker, brightness, image === NEON.tube || image === NEON.arrow ? 0 : 0.92], i * 4);
    });
    geometry.setAttribute('sign', new THREE.InstancedBufferAttribute(data, 4));
    mesh.frustumCulled = false;
    return mesh;
  };
  const all = signs.map((sign) => ({ ...sign, flicker: sign.image < NEON.words ? random() : 0 }));
  const height = new THREE.Vector3();
  const low = all.filter(({ matrix }) => height.setFromMatrixPosition(matrix).y < REFLECT_BELOW);
  const object = new THREE.Group();
  const reflections = build(low, createReflectionMaterial(uniforms, day ? 0.6 : 1));
  reflections.renderOrder = 1;
  const faces = build(all.filter(({ image }) => image < NEON.shops[0]), createSignMaterial(uniforms, day ? 0.045 : 0));
  faces.renderOrder = 1;
  object.add(reflections, faces);
  return {
    object,
    update(dt) {
      uniforms.time.value = (uniforms.time.value + dt) % 1000;
    },
    dispose: () => uniforms.atlas.value.dispose(),
  };
}
