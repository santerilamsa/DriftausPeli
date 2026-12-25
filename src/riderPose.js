import * as THREE from 'three';

/**
 * Kuljettajan asento. Mallin luut (tools/blender/rider.py) eivät ole toistensa sisällä, joten jokaisen paikka lasketaan
 * suoraan: kädet pysyvät tangossa ja jalat astinlaudoilla, ja kyynärpäät ja polvet taipuvat niiden mukaan. Sama luuranko
 * ja sama laskenta käyvät jokaiselle ajoneuvolle, jonka päällä on kuljettaja.
 */
const SIDES = ['L', 'R'];

/** Kahden luun nivel: keskimmäisen nivelen paikka, kun päät ja luiden pituudet tiedetään. pole on taipumissuunta. */
export function bendJoint(from, to, upper, lower, pole, target) {
  const along = target.subVectors(to, from);
  const distance = Math.min(Math.max(along.length(), 1e-4), (upper + lower) * 0.999);
  along.normalize();
  const near = (distance * distance + upper * upper - lower * lower) / (2 * distance);
  const out = Math.sqrt(Math.max(upper * upper - near * near, 0));
  const side = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
  return along.multiplyScalar(near).add(from).addScaledVector(side, out);
}

/** Lukee mallista luut ja niiden lepoasennon. null, jos mallissa ei ole kuljettajaa. */
export function findRider(model) {
  const bones = {};
  model.traverse((object) => {
    if (object.isBone) bones[object.name] = { object, rest: object.quaternion.clone(), at: object.position.clone() };
  });
  if (!bones.Pelvis) return null;
  const at = (name) => bones[name].at;
  const lengths = {};
  for (const side of SIDES) {
    lengths[`arm${side}`] = [at(`Arm${side}`).distanceTo(at(`Fore${side}`)), at(`Fore${side}`).distanceTo(at(`Hand${side}`))];
    lengths[`leg${side}`] = [at(`Thigh${side}`).distanceTo(at(`Shin${side}`)), at(`Shin${side}`).distanceTo(at(`Foot${side}`))];
  }
  const aim = {}; // luun suunta lepoasennossa
  for (const [name, next] of [['Pelvis', 'Torso'], ['Torso', 'Head'], ...SIDES.flatMap((s) => [[`Arm${s}`, `Fore${s}`], [`Fore${s}`, `Hand${s}`], [`Thigh${s}`, `Shin${s}`], [`Shin${s}`, `Foot${s}`]])]) {
    aim[name] = at(next).clone().sub(at(name)).normalize();
  }
  return { bones, lengths, aim, hold: { rise: 0, side: 0, lean: 0 } };
}

const [turn, twist, one, two] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
const place = Object.fromEntries(['pelvis', 'waist', 'neck', ...SIDES.flatMap((s) => [`shoulder${s}`, `elbow${s}`, `wrist${s}`, `hip${s}`, `knee${s}`, `ankle${s}`])].map((name) => [name, new THREE.Vector3()]));
const euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Asettaa kuljettajan. Kaikki mitat ovat mallin omissa koordinaateissa (keula -z, metreinä):
 *   rise     lantion nousu istuimelta: 0 istuu, noin 0,28 seisoo jalat lähes suorina
 *   shift    lantion siirto sivulle, plus on oikealle
 *   ahead    lantion siirto eteen
 *   lean     ylävartalon kallistus sivulle (rad), plus on oikealle
 *   bow      ylävartalon kumarrus eteen (rad)
 *   look     pään kääntö vasemmalle (rad)
 *   grip     { pivot, turn, axis }: tangon kiertopiste ja kulma. axis on ohjausakseli, oletuksena pystysuora
 *   feet     { L, R }: jalan siirto lepopaikasta [oikealle, ylös, taakse], jos jalka irtoaa tapilta
 */
export function poseRider({ bones, lengths, aim }, { rise = 0, shift = 0, ahead = 0, lean = 0, bow = 0, look = 0, level = 0, grip, feet = null }) {
  const at = (name) => bones[name].at;
  const move = one.set(shift, rise, -ahead);
  place.pelvis.copy(at('Pelvis')).add(move);
  turn.setFromEuler(euler.set(-bow, 0, -lean));
  const swing = (name, target) => target.copy(at(name)).sub(at('Pelvis')).applyQuaternion(turn).add(place.pelvis);
  swing('Torso', place.waist);
  swing('Head', place.neck);

  const put = (name, from, to) => {
    const { object, rest } = bones[name];
    object.position.copy(from);
    object.quaternion.setFromUnitVectors(aim[name], two.subVectors(to, from).normalize()).multiply(rest);
  };
  const rigid = (name, from, rotation) => {
    bones[name].object.position.copy(from);
    bones[name].object.quaternion.copy(rotation).multiply(bones[name].rest);
  };
  // Lantio ja vartalo kiertyvät kokonaisina, jotta reppu ja hartiat seuraavat kallistusta.
  rigid('Torso', place.waist, turn);
  rigid('Pelvis', place.pelvis, twist.identity().slerp(turn, 0.45));
  // Katse pysyy menosuunnassa ja vaakatasossa vartalon asennosta riippumatta.
  rigid('Head', place.neck, twist.setFromEuler(euler.set(level * 0.6 - bow * 0.25, look, -lean * 0.35, 'YXZ')));
  euler.order = 'XYZ';

  for (const side of SIDES) {
    const way = side === 'R' ? 1 : -1;
    const [shoulder, elbow, wrist] = [swing(`Arm${side}`, place[`shoulder${side}`]), place[`elbow${side}`], place[`wrist${side}`]];
    twist.setFromAxisAngle(grip.axis ?? UP, grip.turn);
    wrist.copy(at(`Hand${side}`)).sub(grip.pivot).applyQuaternion(twist).add(grip.pivot);
    rigid(`Hand${side}`, wrist, twist);
    bendJoint(shoulder, wrist, ...lengths[`arm${side}`], two.set(way * 1.0, -0.25 + 0.6 * rise, 0.35).clone(), elbow);
    put(`Arm${side}`, shoulder, elbow);
    put(`Fore${side}`, elbow, wrist);

    const [hip, knee, ankle] = [place[`hip${side}`], place[`knee${side}`], place[`ankle${side}`]];
    hip.copy(at(`Thigh${side}`)).sub(at('Pelvis')).applyQuaternion(bones.Pelvis.object.quaternion.clone().multiply(bones.Pelvis.rest.clone().invert())).add(place.pelvis);
    ankle.copy(at(`Foot${side}`));
    const off = feet?.[side];
    if (off) ankle.set(ankle.x + off[0], ankle.y + off[1], ankle.z + off[2]);
    bendJoint(hip, ankle, ...lengths[`leg${side}`], two.set(way * 0.42, 0.25, -1).clone(), knee);
    put(`Thigh${side}`, hip, knee);
    put(`Shin${side}`, knee, ankle);
    rigid(`Foot${side}`, ankle, twist.identity());
  }
}
