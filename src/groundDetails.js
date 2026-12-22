import * as THREE from 'three';
import { onlyNear } from './detail.js';
import { byArea } from './props.js';

function createCanvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

/** Tasainen kuva moneen kohtaan maassa: { x, y, z, turn, width, length }. */
function createDecals(material, places, reach) {
  const group = new THREE.Group();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const dummy = new THREE.Object3D();
  for (const area of byArea(places)) {
    const mesh = new THREE.InstancedMesh(plane, material, area.length);
    area.forEach(({ x, y = 0, z, turn = 0, width, length }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = turn;
      dummy.scale.set(width, 1, length);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(onlyNear([mesh], reach));
  }
  return group;
}

/** Esineiden pehmeät varjot maassa. Mitat ovat esineen omat: varjo ulottuu niiden yli. Ilman varjoa esine näyttää leijuvan. */
export function createContactShadows(places, { spread = 1.1, strength = 0.8, reach = 90 } = {}) {
  const map = createCanvasTexture(64, 64, (context) => {
    context.filter = 'blur(6px)';
    context.fillRect(14, 14, 36, 36);
  });
  const material = new THREE.MeshBasicMaterial({
    map, color: 0x000000, transparent: true, opacity: strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  return createDecals(material, places.map((place) => ({
    ...place, y: (place.y ?? 0) + 0.02, width: (place.width + spread) * 1.4, length: (place.length + spread) * 1.4,
  })), reach);
}

const COVER = 0.72; // kaivonkannen halkaisija (m)

/** Kadun kaivonkannet ajoradalla ja ritiläkaivot reunakiven vieressä. */
export function createDrains(samples, half, random, isHidden) {
  const covers = [];
  const grates = [];
  const at = (index, offset) => {
    const { position, right, tangent } = samples[index % samples.length];
    return { x: position.x + right.x * offset, y: 0.066, z: position.z + right.z * offset, turn: Math.atan2(tangent.x, tangent.z) };
  };
  for (let i = 14; i < samples.length; i += 17 + Math.floor(random() * 22)) {
    if (!isHidden(i)) covers.push({ ...at(i, (random() < 0.5 ? -1 : 1) * (1.5 + random() * 3)), width: COVER, length: COVER, turn: random() * 6 });
  }
  for (let i = 6; i < samples.length; i += 21) {
    if (!isHidden(i)) for (const side of [-1, 1]) grates.push({ ...at(i + (side > 0 ? 9 : 0), side * (half - 0.24)), width: 0.42, length: 0.62 });
  }
  const cover = createCanvasTexture(128, 128, (context) => {
    context.fillStyle = '#17181a';
    context.beginPath();
    context.arc(64, 64, 62, 0, 7);
    context.fill();
    context.fillStyle = '#4a4b4c';
    context.beginPath();
    context.arc(64, 64, 53, 0, 7);
    context.fill();
    // Valurautakannen kohokuvio on kulunut sileäksi keskeltä.
    for (let y = -4; y <= 4; y++) {
      for (let x = -4; x <= 4; x++) {
        if (Math.hypot(x, y) > 4.2) continue;
        const shade = 92 + Math.round(26 * Math.hypot(x, y) / 4 + 16 * random());
        context.fillStyle = `rgb(${shade} ${shade - 3} ${shade - 8})`;
        context.fillRect(64 + x * 11 - 4, 64 + y * 11 - 4, 8, 8);
      }
    }
  });
  const grate = createCanvasTexture(64, 96, (context) => {
    context.fillStyle = '#5a5b5c';
    context.fillRect(0, 0, 64, 96);
    context.fillStyle = '#060607';
    for (let y = 8; y < 88; y += 12) context.fillRect(8, y, 48, 7);
  });
  const material = (map) => {
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  };
  const group = new THREE.Group();
  group.add(createDecals(material(cover), covers, 60), createDecals(material(grate), grates, 60));
  return group;
}
