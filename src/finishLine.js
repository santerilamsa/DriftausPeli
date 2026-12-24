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

/** Ilmatäytteinen maalikaari: pullea putki, jonka saumat kiristävät kangasta, ja kummallakin puolella ruutunauha. */
function createInflatedArch({ position, tangent }, { height, reach }) {
  const group = new THREE.Group();
  group.position.copy(position);
  group.rotation.y = Math.atan2(-tangent.x, -tangent.z);
  const fat = 0.72; // putken säde (m)
  const corner = 1.7;
  const path = new THREE.CurvePath();
  const [low, top] = [-2.2, height + fat];
  const point = (x, y) => new THREE.Vector3(x, y, 0);
  path.add(new THREE.LineCurve3(point(-reach - fat, low), point(-reach - fat, top - corner)));
  path.add(new THREE.QuadraticBezierCurve3(point(-reach - fat, top - corner), point(-reach - fat, top), point(-reach - fat + corner, top)));
  path.add(new THREE.LineCurve3(point(-reach - fat + corner, top), point(reach + fat - corner, top)));
  path.add(new THREE.QuadraticBezierCurve3(point(reach + fat - corner, top), point(reach + fat, top), point(reach + fat, top - corner)));
  path.add(new THREE.LineCurve3(point(reach + fat, top - corner), point(reach + fat, low)));
  const rings = 132;
  const tube = new THREE.TubeGeometry(path, rings, fat, 18);
  const [spots, colors] = [tube.getAttribute('position'), []];
  const [base, second, tint] = [new THREE.Color(0xc4241b), new THREE.Color(0xe9e6df), new THREE.Color()];
  const length = path.getLength();
  for (let ring = 0; ring <= rings; ring++) {
    const along = (ring / rings) * length;
    const middle = path.getPointAt(ring / rings);
    const seam = Math.abs(((along / 1.32) % 1) - 0.5) * 2; // 1 sauman kohdalla
    const slim = 1 - 0.07 * seam ** 6;
    const edge = Math.min(along, length - along);
    tint.copy(edge > 4.4 && edge < 6.4 ? second : base).multiplyScalar(1 - 0.3 * seam ** 10);
    for (let i = 0; i <= 18; i++) {
      const v = ring * 19 + i;
      spots.setXYZ(v, middle.x + (spots.getX(v) - middle.x) * slim, middle.y + (spots.getY(v) - middle.y) * slim, spots.getZ(v) * slim);
      colors.push(...tint.toArray());
    }
  }
  tube.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  tube.computeVertexNormals();
  group.add(new THREE.Mesh(tube, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x160504 })));

  // Kangasbanderolli kulkee putken pinnalla, joten se kaartuu mukana.
  const map = createCheckers(56, 4, 'MAALI');
  const wide = (reach - 1.6) * 2;
  for (const turn of [0, Math.PI]) {
    const cloth = new THREE.CylinderGeometry(fat + 0.015, fat + 0.015, wide, 14, 1, true, -0.72, 1.44).rotateZ(-Math.PI / 2);
    const [normal, uv] = [cloth.getAttribute('position'), cloth.getAttribute('uv')];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, normal.getX(i) / wide + 0.5, normal.getY(i) / (2 * (fat + 0.015) * Math.sin(0.72)) + 0.5);
    const face = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x2c2c2c }));
    face.position.y = top;
    face.rotation.y = turn;
    group.add(face);
  }
  return group;
}

/** Ruutuviiva tiessä ja portti sen yllä. Kierros alkaa ja päättyy tähän. Matalassa hallissa radan tila antaa portin mitat (room.gate), ja gate.inflated tekee portista ilmatäytteisen kaaren. */
export function createFinishLine({ samples, room }) {
  if (room.gate?.inflated) return createInflatedArch(samples[FINISH_SAMPLE], room.gate);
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
