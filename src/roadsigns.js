import * as THREE from 'three';
import { roadside } from './props.js';
import { EDGE_OFFSET } from './road.js';

const POST_SPACING = 14; // näytepisteinä
const TIGHT = 34; // tätä pienemmän kaarresäteen mutkat merkitään (m)

/** Taulut vierekkäin: mutkanuoli vasemmalle, oikealle ja hirvivaroitus. */
function createSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  for (const [index, way] of [[0, -1], [1, 1]]) {
    c.save();
    c.translate(index * 256 + 128, 128);
    c.fillStyle = '#e3b21c';
    c.fillRect(-128, -128, 256, 256);
    c.fillStyle = '#121212';
    c.scale(way, 1);
    c.beginPath();
    for (const [x, y] of [[-75, -112], [5, -112], [88, 0], [5, 112], [-75, 112], [8, 0]]) c.lineTo(x, y);
    c.fill();
    c.restore();
  }
  c.translate(512, 0);
  c.lineJoin = 'round';
  c.beginPath();
  for (const [x, y] of [[128, 24], [240, 226], [16, 226]]) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = '#e8bd2a';
  c.strokeStyle = '#b3201c';
  c.lineWidth = 26;
  c.stroke();
  c.fill();
  // Hirvi sivulta
  c.fillStyle = '#141414';
  c.beginPath();
  for (const [x, y] of [[82, 150], [96, 134], [146, 138], [158, 122], [176, 124], [186, 138], [180, 144], [168, 142], [160, 160], [158, 206], [150, 206], [147, 168], [108, 166], [104, 206], [96, 206], [95, 172], [84, 206], [76, 206], [86, 168]]) c.lineTo(x, y);
  c.fill();
  c.strokeStyle = '#141414';
  c.lineWidth = 5;
  for (const [x, y] of [[142, 100], [154, 94], [168, 94], [182, 102]]) {
    c.beginPath();
    c.moveTo(162, 124);
    c.lineTo(x, y);
    c.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Mutkien kohdat: { index, way }, way on 1 oikealle ja -1 vasemmalle. */
export function findBends(samples) {
  const count = samples.length;
  const spacing = samples[0].position.distanceTo(samples[1].position);
  const bends = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = [samples[(i + count - 5) % count].tangent, samples[(i + 5) % count].tangent];
    const turn = a.x * b.z - a.z * b.x;
    if ((10 * spacing) / Math.max(Math.abs(turn), 1e-6) < TIGHT) bends.push({ index: i, way: Math.sign(turn) });
  }
  return bends;
}

/** Heijastinpaalut tien reunassa ja kaarretaulut mutkien ulkoreunalla. snowy lisää aurausviitat. */
export function createRoadsigns({ samples }, { snowy = false, posts = true, moose = [] }) {
  const group = new THREE.Group();
  const boards = [];
  const poles = [];
  const place = (sample, side, offset, height, size, image) => {
    const spot = roadside(sample, side, offset);
    // Taulu katsoo tulevaa autoa kohti.
    boards.push({ ...spot, y: height, size, image, turn: Math.atan2(-sample.tangent.x, -sample.tangent.z) });
    poles.push({ ...spot, height });
  };
  let previous = -99;
  for (const { index, way } of findBends(samples)) {
    if (index - previous < 7) continue;
    previous = index;
    place(samples[index], -way, EDGE_OFFSET + 1.15, 1.35, 0.95, way < 0 ? 0 : 1);
  }
  for (const at of moose) place(samples[Math.round(at * samples.length)], 1, EDGE_OFFSET + 1, 2.3, 1.15, 2);

  const dummy = new THREE.Object3D();
  if (boards.length) {
    const texture = createSignTexture();
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshLambertMaterial({ map: texture, emissiveMap: texture, emissive: 0x4a4a4a, alphaTest: 0.5, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float image;\n${shader.vertexShader}`
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vEmissiveMapUv.x = (uv.x + image) / 3.0;');
    };
    material.customProgramCacheKey = () => 'roadsign';
    material.userData.retro = 3; // heijastava kalvo hohtaa ajovaloissa
    geometry.setAttribute('image', new THREE.InstancedBufferAttribute(Float32Array.from(boards, ({ image }) => image), 1));
    const faces = new THREE.InstancedMesh(geometry, material, boards.length);
    boards.forEach(({ x, y, z, turn, size }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = turn;
      dummy.translateZ(0.06);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      faces.setMatrixAt(i, dummy.matrix);
    });
    const stands = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x6c7076 }), poles.length);
    poles.forEach(({ x, z, height }, i) => stands.setMatrixAt(i, dummy.matrix.makeScale(1, height + 0.3, 1).setPosition(x, 0, z)));
    group.add(faces, stands);
  }
  if (posts) {
    const places = [];
    for (let i = 4; i < samples.length; i += POST_SPACING) {
      for (const side of [-1, 1]) places.push(roadside(samples[i], side, EDGE_OFFSET + 0.2));
    }
    const tall = snowy ? 1.9 : 1;
    const parts = snowy
      ? [[0.045, tall, 0xb8561c], [0.05, 0.14, 0xffffff, tall - 0.25]]
      : [[0.11, tall, 0xc9ccca], [0.118, 0.24, 0x17181a, tall - 0.28], [0.122, 0.13, 0xffffff, tall - 0.23]];
    parts.forEach(([width, height, color, base = 0], part) => {
      const material = new THREE.MeshLambertMaterial({ color });
      if (part === parts.length - 1) {
        material.emissive.set(0x4a5054);
        material.userData.retro = 6;
      }
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(width, height, width).translate(0, base + height / 2, 0), material, places.length);
      places.forEach(({ x, z, turn }, i) => mesh.setMatrixAt(i, dummy.matrix.makeRotationY(turn).setPosition(x, 0, z)));
      group.add(mesh);
    });
  }
  return group;
}
