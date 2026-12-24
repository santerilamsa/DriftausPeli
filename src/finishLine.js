import * as THREE from 'three';
import { FINISH_SAMPLE } from './race.js';

const GATE = { height: 5.2, banner: 1.3, columns: 60 }; // banderollin alareuna, korkeus (m) ja ruutujen määrä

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
    const width = rows * cell * 4.5;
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

/** Ruutuviiva tiessä ja portti sen yllä. Kierros alkaa ja päättyy tähän. Matalassa hallissa radan tila antaa portin mitat (room.gate). */
export function createFinishLine({ samples, room }) {
  const { position, tangent } = samples[FINISH_SAMPLE];
  const { height, banner: tall, columns } = room.gate ?? GATE;
  const group = new THREE.Group();
  group.position.copy(position);
  group.rotation.y = Math.atan2(-tangent.x, -tangent.z);

  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(room.half * 2, 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: createCheckers(room.half * 4, 3) }),
  );
  strip.position.y = 0.066;
  group.add(strip);

  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
  const reach = room.gate?.reach ?? room.edgeAt(1, FINISH_SAMPLE) + 0.5;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, height + tall, 0.22), metal);
    post.position.set(side * reach, (height + tall) / 2, 0);
    group.add(post);
  }

  // Banderolli hohtaa hieman itse, jotta maali näkyy pimeässäkin.
  const banner = createCheckers(columns, 4, 'MAALI');
  for (const turn of [0, Math.PI]) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(reach * 2, tall),
      new THREE.MeshBasicMaterial({ map: banner, color: 0xb0b0b0 }),
    );
    face.position.y = height + tall / 2;
    face.rotation.y = turn;
    face.translateZ(0.12);
    group.add(face);
  }
  return group;
}
