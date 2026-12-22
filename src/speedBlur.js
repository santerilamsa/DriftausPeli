import * as THREE from 'three';
import { velocityOf } from './vehicle.js';

const START = 13; // m/s, jossa reunat alkavat sumentua
const FULL = 38;
const LENGTH = 0.2; // sumennuksen pituus reunalla osuutena etäisyydestä kuvan pakopisteeseen
const INNER = 0.5; // tätä lähempänä kuvan keskustaa kaikki pysyy terävänä
const SAMPLES = 8;

/** Sumennuksen voimakkuus 0…1 vauhdin (m/s) mukaan. */
export const blurStrength = (speed) => THREE.MathUtils.smoothstep(speed, START, FULL);

/**
 * Kuvan reunojen sumennus kovassa vauhdissa. Valmis kuva kopioidaan kerran, ja vain reunoilla
 * oleva rengas piirretään uudelleen. Hitaassa vauhdissa mitään ei tehdä.
 */
export function createSpeedBlur(renderer) {
  const uniforms = {
    picture: { value: null },
    strength: { value: 0 },
    center: { value: new THREE.Vector2(0.5, 0.5) },
  };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(INNER, 1.6, 40, 1),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv2;
        void main() {
          vUv2 = position.xy * 0.5 + 0.5;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D picture;
        uniform float strength;
        uniform vec2 center;
        varying vec2 vUv2;
        void main() {
          float edge = smoothstep(${INNER}, 1.25, length(vUv2 * 2.0 - 1.0)) * strength;
          vec2 step = (center - vUv2) * edge * ${(LENGTH / SAMPLES).toFixed(4)};
          // Porrastuksen sijaan jokainen pikseli aloittaa hieman eri kohdasta.
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec2 at = vUv2 + step * jitter;
          vec3 color = vec3(0.0);
          for (int i = 0; i < ${SAMPLES}; i++) {
            color += texture2D(picture, at).rgb;
            at += step;
          }
          gl_FragColor = vec4(color / ${SAMPLES}.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ring.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(ring);
  const size = new THREE.Vector2();
  const ahead = new THREE.Vector3();

  function pictureOfSize({ x, y }) {
    const old = uniforms.picture.value;
    if (old?.image.width === x && old.image.height === y) return old;
    old?.dispose();
    const picture = new THREE.FramebufferTexture(x, y);
    picture.minFilter = picture.magFilter = THREE.LinearFilter;
    uniforms.picture.value = picture;
    return picture;
  }

  return {
    /** Kutsutaan heti, kun kuva on piirretty. */
    render(vehicle, camera) {
      const strength = blurStrength(Math.hypot(vehicle.speed, vehicle.sideSpeed));
      if (strength < 0.02) return;
      uniforms.strength.value = strength;

      // Maisema virtaa kuvassa poispäin kohdasta, johon auto on menossa.
      const { x, z } = velocityOf(vehicle);
      ahead.set(x, vehicle.speed * vehicle.climb, z).normalize().multiplyScalar(200).add(camera.position).project(camera);
      if (ahead.z < 1) {
        uniforms.center.value.set(
          0.5 + 0.5 * THREE.MathUtils.clamp(ahead.x, -0.6, 0.6),
          0.5 + 0.5 * THREE.MathUtils.clamp(ahead.y, -0.5, 0.5),
        );
      } else {
        uniforms.center.value.set(0.5, 0.5);
      }

      renderer.copyFramebufferToTexture(pictureOfSize(renderer.getDrawingBufferSize(size).floor()));
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = true;
    },
  };
}
