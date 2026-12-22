import * as THREE from 'three';
import { EDGE_OFFSET } from './road.js';
import { tunnelRange } from './tunnel.js';

const LAMP_SPACING = 28; // näytepisteitä lamppujen välissä
const LAMP_HEIGHT = 7.5;
const POLE_OFFSET = EDGE_OFFSET + 0.6; // tolppa ajettavan alueen ulkopuolella
const ARM = POLE_OFFSET - 5.5; // varsi, joka tuo lampun tien reunan ylle
const LAMP_BRIGHTNESS = 420;
const VIEW_AHEAD = 25; // heijastuvat lamput valitaan auton edestä

function createGlowTexture() {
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
      void main() {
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
      void main() {
        float dist = length(vToEye);
        float edge = abs(dot(normalize(vNormalView), vToEye / dist));
        float strength = 0.075 * edge * edge * vFade * vFade * exp(-dist * 0.012) * smoothstep(2.0, 9.0, dist);
        gl_FragColor = vec4(color * strength, 1.0);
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
function createHaloMaterial(map, color) {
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

/** Tunnelissa valo tulee katosta, joten siellä lampuilla ei ole tolppaa. */
export function createLamps({ samples }, lampColor, tunnel) {
  const group = new THREE.Group();
  const places = [];
  const standing = [];
  const [tunnelStart, tunnelEnd] = tunnelRange(tunnel, samples.length);
  for (let i = 8; i < samples.length; i += LAMP_SPACING) {
    const { position, right } = samples[i];
    const side = places.length % 2 === 0 ? 1 : -1;
    // Lampun paikallinen +x osoittaa tielle päin.
    const lamp = new THREE.Object3D();
    lamp.position.copy(position).addScaledVector(right, side * POLE_OFFSET);
    lamp.rotation.y = Math.atan2(side * right.z, -side * right.x);
    lamp.updateMatrix();
    places.push(lamp.matrix.clone());
    if (i < tunnelStart - 6 || i > tunnelEnd + 6) standing.push(places.at(-1));
  }

  /** Sama osa jokaiseen lamppuun yhdellä piirtokutsulla. */
  const repeat = (geometry, material, x, y) => {
    const mesh = new THREE.InstancedMesh(geometry.translate(x, y, 0), material, standing.length);
    standing.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    group.add(mesh);
    return mesh;
  };
  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
  repeat(new THREE.CylinderGeometry(0.07, 0.11, LAMP_HEIGHT, 8), metal, 0, LAMP_HEIGHT / 2);
  repeat(new THREE.BoxGeometry(ARM, 0.09, 0.09), metal, ARM / 2, LAMP_HEIGHT);
  repeat(
    new THREE.BoxGeometry(0.8, 0.1, 0.28), new THREE.MeshBasicMaterial({ color: lampColor }), ARM, LAMP_HEIGHT - 0.06,
  );

  const glowTexture = createGlowTexture();
  repeat(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: glowTexture, color: lampColor, transparent: true, opacity: 0.2, fog: false,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }), ARM + 1.9, 0.08);
  const beam = repeat(
    new THREE.CylinderGeometry(0.25, 4.4, LAMP_HEIGHT - 0.2, 28, 1, true), createBeamMaterial(lampColor), ARM + 0.6, LAMP_HEIGHT / 2 - 0.05,
  );
  beam.renderOrder = 1;

  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(6.5, 6.5), createHaloMaterial(glowTexture, lampColor), standing.length);
  const head = new THREE.Vector3();
  standing.forEach((matrix, i) => {
    head.set(ARM, LAMP_HEIGHT - 0.06, 0).applyMatrix4(matrix);
    halos.setMatrixAt(i, new THREE.Matrix4().setPosition(head));
  });
  halos.frustumCulled = false;
  group.add(halos);
  const heads = places.map((matrix) => ({
    light: new THREE.Vector3(ARM, LAMP_HEIGHT - 0.2, 0).applyMatrix4(matrix),
    target: new THREE.Vector3(ARM + 1.9, 0, 0).applyMatrix4(matrix),
  }));

  const byDistance = (x, z) => heads
    .map((head) => ({ head, distance: Math.hypot(head.target.x - x, head.target.z - z) }))
    .sort((a, b) => a.distance - b.distance);
  const reflectionColor = new THREE.Color(lampColor).multiplyScalar(LAMP_BRIGHTNESS);

  return {
    object: group,

    /** Lamppujen paikat. */
    positions: heads.map(({ light }) => light),

    /** Lamput, joiden heijastukset näkyvät auton edessä märässä tiessä. */
    reflections({ x, z, heading }, count) {
      const nearest = byDistance(x - Math.sin(heading) * VIEW_AHEAD, z - Math.cos(heading) * VIEW_AHEAD);
      const { distance: next } = nearest[count];
      return nearest.slice(0, count).map(({ head, distance }) => ({
        position: head.light,
        color: reflectionColor.clone().multiplyScalar(THREE.MathUtils.clamp((next - distance) / 15, 0, 1)),
      }));
    },
  };
}
