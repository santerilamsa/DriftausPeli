import * as THREE from 'three';
import { bendJoint } from './riderPose.js';

/**
 * Surffaajan asento laudalla. Luuranko on sama kuin muilla kuljettajilla (riderPose.js), mutta surffaaja seisoo sivuttain:
 * vasen jalka on edessä, rinta osoittaa aaltoon (+x), ja jalat pysyvät kannella. Kädet kulkevat vapaasti.
 */
const SIDES = ['L', 'R'];
const [turn, hips, gaze, rest] = [0, 1, 2, 3].map(() => new THREE.Quaternion());
const euler = new THREE.Euler();
const [one, two, pole] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const place = Object.fromEntries(['pelvis', 'waist', 'neck', ...SIDES.flatMap((s) => [`shoulder${s}`, `elbow${s}`, `wrist${s}`, `hip${s}`, `knee${s}`])].map((name) => [name, new THREE.Vector3()]));
const inverse = new THREE.Quaternion();
const undo = (quaternion) => inverse.copy(quaternion).invert();
const free = { L: new THREE.Vector3(), R: new THREE.Vector3() };

/**
 * Mitat ovat mallin omissa koordinaateissa (keula -z, metreinä):
 *   crouch  kyykky 0…1        lean   koko vartalon kallistus varpaiden puolelle eli oikealle (rad)
 *   shift   lantion siirto taakse (m), bow  kumarrus varpaiden puolelle (rad)
 *   twist   rinnan kierto keulaa kohti (rad), look  katseen kierto keulaa kohti (rad)
 *   spread  käsien levitys 0…1, lift  käsien nosto { L, R } (m)
 *   hands   { L, R }: [x, y, z, osuus]: käsi viedään annettuun kohtaan, osuus 0…1
 */
export function poseSurfer({ bones, lengths, aim }, { crouch, lean, shift = 0, bow = 0, twist = 0.4, look = 1.1, level = 0, spread = 0.5, lift, hands }) {
  const at = (name) => bones[name].at;
  const root = at('Pelvis');
  const feet = one.copy(at('FootL')).add(at('FootR')).multiplyScalar(0.5);
  // Lantio laskeutuu kantapäiden yläpuolelle ja kallistuu jalkojen ympäri.
  const height = root.y - feet.y - 0.40 * crouch + 0.05 * (1 - crouch);
  const back = root.x - feet.x - 0.10 * crouch;
  place.pelvis.set(feet.x + back * Math.cos(lean) + height * Math.sin(lean), feet.y + height * Math.cos(lean) - back * Math.sin(lean), root.z + shift);
  turn.setFromEuler(euler.set(0, twist, -(lean * 0.8 + bow), 'ZYX'));
  hips.setFromEuler(euler.set(0, twist * 0.35, -(lean + bow * 0.35), 'ZYX'));
  const swing = (name, target, by, from, origin) => target.copy(at(name)).sub(at(from)).applyQuaternion(by).add(origin);
  swing('Torso', place.waist, hips, 'Pelvis', place.pelvis);
  swing('Head', place.neck, turn, 'Torso', place.waist);

  const put = (name, from, to) => {
    const { object, rest: own } = bones[name];
    object.position.copy(from);
    object.quaternion.setFromUnitVectors(aim[name], two.subVectors(to, from).normalize()).multiply(own);
  };
  const rigid = (name, from, rotation) => {
    bones[name].object.position.copy(from);
    bones[name].object.quaternion.copy(rotation).multiply(bones[name].rest);
  };
  rigid('Torso', place.waist, turn);
  rigid('Pelvis', place.pelvis, hips);
  rigid('Head', place.neck, gaze.setFromEuler(euler.set(0, look, -(level + 0.12), 'ZYX')));

  for (const side of SIDES) {
    const way = side === 'L' ? -1 : 1; // vasen on keulan puolella (-z)
    const [shoulder, elbow, wrist] = [swing(`Arm${side}`, place[`shoulder${side}`], turn, 'Torso', place.waist), place[`elbow${side}`], place[`wrist${side}`]];
    // Vapaa käsi: levällään tasapainossa tai lähempänä vartaloa.
    const hand = free[side].set(0.10 + 0.12 * (1 - spread), -0.26 + 0.30 * spread + (lift?.[side] ?? 0), way * (0.36 + 0.14 * spread)).applyQuaternion(turn);
    wrist.copy(shoulder).add(hand);
    const goal = hands?.[side];
    if (goal?.[3] > 0) wrist.lerp(two.set(goal[0], goal[1], goal[2]), goal[3]);
    pole.set(-0.35, -1, way * 0.5).applyQuaternion(turn);
    const [upper, lower] = lengths[`arm${side}`];
    const reach = two.subVectors(wrist, shoulder).length();
    if (reach > (upper + lower) * 0.985) wrist.copy(shoulder).add(two.setLength((upper + lower) * 0.985));
    bendJoint(shoulder, wrist, upper, lower, pole.clone(), elbow);
    put(`Arm${side}`, shoulder, elbow);
    put(`Fore${side}`, elbow, wrist);
    // Kämmen jatkaa kyynärvarren suuntaa.
    rigid(`Hand${side}`, wrist, rest.copy(bones[`Fore${side}`].object.quaternion).multiply(undo(bones[`Fore${side}`].rest)));

    const [hip, knee, ankle] = [swing(`Thigh${side}`, place[`hip${side}`], hips, 'Pelvis', place.pelvis), place[`knee${side}`], at(`Foot${side}`)];
    pole.set(1, 0.25, way * (side === 'R' ? 0.05 - 0.45 * crouch : 0.35));
    bendJoint(hip, ankle, ...lengths[`leg${side}`], pole.clone(), knee);
    put(`Thigh${side}`, hip, knee);
    put(`Shin${side}`, knee, ankle);
    rigid(`Foot${side}`, ankle, rest.identity());
  }
}
