import * as THREE from 'three';
import { FINISH_SAMPLE } from './race.js';
import { RAIL_OFFSET, ROAD_WIDTH } from './road.js';

const HEIGHT = 5.2; // banderollin alareuna
const BANNER = 1.3;

function createCheckers(columns, rows, text) {
  const cell = 32;
  const canvas = document.createElement('canvas');
  canvas.width = columns * cell;
  canvas.height = rows * cell;
  const context = canvas.getContext('2d');
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      context.fillStyle = (x + y) % 2 ? '#e9edf0' : '#15181c';
      context.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  if (text) {
    const width = canvas.width * 0.42;
    context.fillStyle = '#15181c';
    context.fillRect((canvas.width - width) / 2, 0, width, canvas.height);
    context.fillStyle = '#e2a52f';
    context.font = `bold ${canvas.height * 0.8}px Bahnschrift, 'Segoe UI', sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height * 0.54);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Ruutuviiva tiessä ja portti sen yllä. Kierros alkaa ja päättyy tähän. */
export function createFinishLine({ samples }) {
  const { position, tangent } = samples[FINISH_SAMPLE];
  const group = new THREE.Group();
  group.position.copy(position);
  group.rotation.y = Math.atan2(-tangent.x, -tangent.z);

  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH, 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: createCheckers(24, 3) }),
  );
  strip.position.y = 0.066;
  group.add(strip);

  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
  const reach = RAIL_OFFSET + 0.5;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, HEIGHT + BANNER, 0.22), metal);
    post.position.set(side * reach, (HEIGHT + BANNER) / 2, 0);
    group.add(post);
  }

  // Banderolli hohtaa hieman itse, jotta maali näkyy pimeässäkin.
  const banner = createCheckers(48, 4, 'MAALI');
  for (const turn of [0, Math.PI]) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(reach * 2, BANNER),
      new THREE.MeshBasicMaterial({ map: banner, color: 0xb0b0b0 }),
    );
    face.position.y = HEIGHT + BANNER / 2;
    face.rotation.y = turn;
    face.translateZ(0.12);
    group.add(face);
  }
  return group;
}
