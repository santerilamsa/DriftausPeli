import * as THREE from 'three';
import { createGradient } from './carModels.js';

// Korin kallistus radiaaneina jokaista kiihtyvyyden m/s² kohti
const PITCH = 0.003;
const ROLL = 0.0065;
const MAX_LEAN = 0.055;
const ROAD_LEVEL = 0.05;
const FRONT_PARTS = ['WheelFL', 'WheelFR', 'CaliperFL', 'CaliperFR'];
const WHEELS = ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'];
export const TAIL_LIGHTS = [-0.5, 0.5].map((x) => new THREE.Vector3(x, 0.73, 2.33));
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

/** Pehmeä varjo auton alla: se sitoo auton tiehen myös katuvalojen välissä. */
export function createContactShadow([width, length] = [3, 5.9]) {
  const map = createGradient(64, 128, (context) => {
    context.filter = 'blur(5px)';
    context.fillRect(16, 16, 32, 96);
  });
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  shadow.position.y = 0.026;
  shadow.renderOrder = 1;
  return shadow;
}

/** Takavalojen hehku kameran linssissä. */
export function createTailGlow(map, places = TAIL_LIGHTS) {
  const material = new THREE.SpriteMaterial({
    map, color: 0xff2a14, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  let power = 0.55;
  const glow = new THREE.Group();
  for (const place of places) {
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(place);
    sprite.position.z += 0.06;
    glow.add(sprite);
  }
  return {
    object: glow,
    setDaylight(on) {
      power = on ? 0.16 : 0.55;
    },
    set(strength) {
      material.opacity = power * strength;
      glow.children.forEach((sprite) => sprite.scale.setScalar(1.1 + 0.5 * strength));
    },
  };
}

/** Kori ja pyörät, jotka liikkuvat mallin sisällä. */
export function findParts(model) {
  const wheels = [...new Set([...WHEELS, ...FRONT_PARTS])].map((name) => {
    const object = model.getObjectByName(name);
    return {
      object,
      rest: object.quaternion.clone(),
      spin: WHEELS.includes(name) ? (name.startsWith('WheelF') ? 'frontSpin' : 'rearSpin') : null,
      steers: FRONT_PARTS.includes(name),
    };
  });
  return { body: model.getObjectByName('Body'), wheels };
}

const turn = new THREE.Quaternion();

/** Paikka tiellä ja kaltevuus. object.rotation.order pitää olla 'YXZ': ensin suunta, sitten tien kaltevuus. */
export function placeCar(object, vehicle) {
  object.position.set(vehicle.x, vehicle.y + ROAD_LEVEL, vehicle.z);
  object.rotation.set(Math.atan(vehicle.climb), vehicle.heading, -Math.atan(vehicle.bank));
}

/** Korin kallistelu ja pyörien asennot. */
export function poseParts({ body, wheels }, vehicle) {
  const { lean } = vehicle.handling;
  body.rotation.x = THREE.MathUtils.clamp(vehicle.pitch * PITCH * lean, -MAX_LEAN, MAX_LEAN);
  body.rotation.z = THREE.MathUtils.clamp(-vehicle.roll * ROLL * lean, -MAX_LEAN, MAX_LEAN);
  for (const { object, rest, spin, steers } of wheels) {
    object.quaternion.identity();
    if (steers) object.quaternion.multiply(turn.setFromAxisAngle(AXIS_Y, vehicle.steer));
    if (spin) object.quaternion.multiply(turn.setFromAxisAngle(AXIS_X, vehicle[spin]));
    object.quaternion.multiply(rest);
  }
}
