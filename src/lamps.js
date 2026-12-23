import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lampTone } from './lampLight.js';
import { COAST_EDGE } from './coastRoom.js';
import { EDGE_OFFSET } from './road.js';
import { tunnelRange } from './tunnel.js';

export const LAMP_ARM = EDGE_OFFSET - 4.9; // katuvalon varren pituus (m)
/**
 * Valaisinten mitat (m): offset on tolpan etäisyys keskilinjasta, arm varren pituus tielle päin
 * aim valon keskikohta lampusta tielle päin
 * ja spacing näytepisteiden määrä valaisinten välissä.
 */
const STYLES = {
  street: { spacing: 28, height: 7.5, offset: EDGE_OFFSET + 0.6, arm: LAMP_ARM, aim: 1.9, halo: 6.5, brightness: 420 },
  /** Jääradan varikon työvalo lyhyessä tolpassa. */
  work: { height: 5, offset: 0, arm: 0.9, aim: 0.6, halo: 5.5, brightness: 300 },
  /** Rantatien korkea natriumvalo, jonka tolppa on heti kaiteen takana. */
  coast: { height: 9.8, offset: COAST_EDGE + 0.55, arm: 2.6, aim: 2.2, halo: 10, haloColor: 0xff7414, brightness: 520 },
  /** Kilparadan valonheitinmasto. Paikat tulevat radan suunnitelmasta. */
  flood: { height: 16, arm: 1.6, aim: 6, halo: 11, brightness: 1300 },
};
const VIEW_AHEAD = 25; // heijastuvat lamput valitaan auton edestä

export function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.08, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.17)');
  gradient.addColorStop(0.65, 'rgba(255,255,255,0.035)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** Sumussa näkyvä valokeila lampun alla. */
function createBeamMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vTone;
      void main() {
        vTone = instanceColor;
        mat4 placed = modelViewMatrix * instanceMatrix;
        vec4 view = placed * vec4(position, 1.0);
        vFade = uv.y;
        vNormalView = normalize(mat3(placed) * normal);
        vToEye = -view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      varying float vFade;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      varying vec3 vTone;
      void main() {
        float dist = length(vToEye);
        float edge = abs(dot(normalize(vNormalView), vToEye / dist));
        // Valo on kirkkainta kuvun alla ja häviää sumuun ennen maata. Reunat ovat pehmeät.
        float strength = (0.05 * pow(vFade, 7.0) + 0.009 * vFade * vFade) * edge * edge * edge * edge * exp(-dist * 0.012) * smoothstep(2.0, 9.0, dist);
        gl_FragColor = vec4(color * vTone * strength, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** Aina kameraan päin kääntyvä hehku lampun ympärillä. Kaikki hehkut ovat yksi piirtokutsu. */
export function createHaloMaterial(map, color) {
  const material = new THREE.MeshBasicMaterial({
    map, color, transparent: true, opacity: 0.85, fog: false, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += position.xy;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  material.customProgramCacheKey = () => 'halo';
  return material;
}

/** spots antaa valaisinten paikat [{ i, side, offset, drop, inside }], muuten ne seisovat tasavälein vuorotellen kummallakin puolella. Tunnelissa (inside) valo tulee katosta, joten siellä lampuilla ei ole tolppaa. drop laskee valoa alemmas (m). lit = false sammuttaa valot päiväksi, mutta tunnelissa ne palavat aina. */
export function createLamps({ samples }, lampColor, tunnel, style = 'street', spots = null, lit = true) {
  const { spacing, height, offset, arm, aim, halo, haloColor = lampColor, brightness } = STYLES[style];
  const group = new THREE.Group();
  const places = [];
  const standing = [];
  const [tunnelStart, tunnelEnd] = tunnelRange(tunnel, samples.length);
  const stand = ({ x, z, turn, i, side, offset: far = offset, drop = 0, inside = i >= tunnelStart - 6 && i <= tunnelEnd + 6 }) => {
    // Lampun paikallinen +x osoittaa tielle päin.
    const lamp = new THREE.Object3D();
    if (x !== undefined) {
      // Vapaasti sijoitettu lamppu
      lamp.position.set(x, 0, z);
      lamp.rotation.y = turn;
      lamp.updateMatrix();
      places.push(lamp.matrix.clone());
      standing.push(places.at(-1));
      return;
    }
    const { position, right } = samples[i];
    lamp.position.copy(position).addScaledVector(right, side * far);
    lamp.position.y -= drop;
    lamp.rotation.y = Math.atan2(side * right.z, -side * right.x);
    lamp.updateMatrix();
    places.push(lamp.matrix.clone());
    if (!inside) standing.push(places.at(-1));
  };
  if (spots) spots.forEach(stand);
  else for (let i = 8; i < samples.length; i += spacing) stand({ i, side: places.length % 2 === 0 ? 1 : -1 });

  const lightOf = (matrix) => new THREE.Vector3(arm, height - 0.2, 0).applyMatrix4(matrix);
  const tones = standing.map((matrix) => lampTone(lightOf(matrix)));

  /** Sama osa jokaiseen lamppuun yhdellä piirtokutsulla. toned antaa osalle lampun oman sävyn. */
  const repeat = (geometry, material, x, y, toned = false) => {
    const mesh = new THREE.InstancedMesh(geometry.translate(x, y, 0), material, standing.length);
    standing.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      if (toned) mesh.setColorAt(i, tones[i]);
    });
    group.add(mesh);
    return mesh;
  };
  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
  const bulbs = lit ? new THREE.MeshBasicMaterial({ color: lampColor }) : new THREE.MeshLambertMaterial({ color: 0xa9b0b2 });
  if (style === 'flood') {
    repeat(new THREE.CylinderGeometry(0.11, 0.24, height + 0.9, 8), metal, 0, height / 2 + 0.45);
    repeat(new THREE.CylinderGeometry(0.42, 0.46, 0.7, 8), new THREE.MeshLambertMaterial({ color: 0x86857f }), 0, 0.35);
    // Kaksi riviä heittimiä kallistettuna kohti rataa
    const frames = [];
    const lenses = [];
    for (const row of [0, 1]) {
      for (const z of [-1.35, -0.45, 0.45, 1.35]) {
        const tilt = (geometry, out) => geometry.translate(0, out, 0).rotateZ(0.75).translate(row * -0.55, row * 0.75, z);
        frames.push(tilt(new THREE.BoxGeometry(0.72, 0.26, 0.76), 0));
        lenses.push(tilt(new THREE.BoxGeometry(0.6, 0.04, 0.64), -0.14));
      }
    }
    frames.push(new THREE.BoxGeometry(0.12, 0.12, 3.6).translate(-0.5, 0.2, 0), new THREE.BoxGeometry(arm, 0.14, 0.14).translate(-arm / 2, 0.2, 0));
    repeat(mergeGeometries(frames), metal, arm, height);
    repeat(mergeGeometries(lenses), bulbs, arm, height, true);
  } else {
    repeat(new THREE.CylinderGeometry(0.07, 0.11, height, 8), metal, 0, height / 2);
    repeat(new THREE.BoxGeometry(arm, 0.09, 0.09), metal, arm / 2, height);
    repeat(new THREE.BoxGeometry(0.8, 0.1, 0.28), bulbs, arm, height - 0.06, true);
    if (lit) {
      const beam = repeat(
        new THREE.CylinderGeometry(0.3, 4.4, height - 0.2, 28, 1, true), createBeamMaterial(lampColor), arm + 0.6, height / 2 - 0.05, true,
      );
      beam.renderOrder = 1;
    }
  }

  if (lit) {
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(halo, halo), createHaloMaterial(createGlowTexture(), haloColor), standing.length);
    const head = new THREE.Vector3();
    standing.forEach((matrix, i) => {
      head.set(arm, height - 0.06, 0).applyMatrix4(matrix);
      halos.setMatrixAt(i, new THREE.Matrix4().setPosition(head));
      halos.setColorAt(i, tones[i]);
    });
    halos.frustumCulled = false;
    group.add(halos);
  }
  const indoors = places.filter((matrix) => !standing.includes(matrix));
  const heads = places.map((matrix) => ({
    light: lightOf(matrix),
    target: new THREE.Vector3(arm + aim, 0, 0).applyMatrix4(matrix),
  }));

  const byDistance = (x, z) => heads
    .map((head) => ({ head, distance: Math.hypot(head.target.x - x, head.target.z - z) }))
    .sort((a, b) => a.distance - b.distance);
  const reflectionColor = new THREE.Color(lampColor).multiplyScalar(brightness);

  return {
    object: group,
    lit,

    /** Lamppujen paikat. */
    positions: heads.map(({ light }) => light),

    /** Palavien lamppujen paikat. */
    burning: (lit ? places : indoors).map(lightOf),

    /** Lamput, joiden heijastukset näkyvät auton edessä märässä tiessä. */
    reflections({ x, z, heading }, count) {
      if (!lit) return [];
      const nearest = byDistance(x - Math.sin(heading) * VIEW_AHEAD, z - Math.cos(heading) * VIEW_AHEAD);
      const { distance: next } = nearest[count];
      return nearest.slice(0, count).map(({ head, distance }) => ({
        position: head.light,
        color: lampTone(head.light).multiply(reflectionColor).multiplyScalar(THREE.MathUtils.clamp((next - distance) / 15, 0, 1)),
      }));
    },
  };
}
