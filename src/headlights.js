import * as THREE from 'three';

/** Umpioiden väli auton koordinaateissa. */
export const HEAD_PLACE = new THREE.Vector3(0, 0.62, -2.4);
const COLOR = 0xfff0dc; // halogeeni
const ROAD_LIGHT = 88; // valaistus tiessä heti keilan alussa
const BEAM = 5200; // rajan alapuolella esineisiin osuva valo
const HIGH = 3600; // rajan yläpuolelle hajoava valo: puut, merkit ja seinät

/**
 * Auton ajovalot. Keila lasketaan suoraan varjostimessa, joten sillä on oikean lähivalon muoto: kirkas
 * keskusta, terävä yläraja, joka nousee oikealle, ja heikompi hajavalo rajan yläpuolella.
 * headBeam antaa valon voimakkuuden pisteessä: x = esineisiin, y = tien pintaan.
 */
export const HEADLIGHT = /* glsl */ `
  uniform vec3 headPlace;
  uniform vec3 headAhead;
  uniform vec3 headSide;
  uniform vec3 headColor;
  vec2 headBeam(vec3 ray) {
    float ahead = dot(ray, headAhead);
    if (ahead < 0.2 || ahead > 150.0 || headColor.r <= 0.0) return vec2(0.0);
    float side = dot(ray, headSide) / ahead;
    if (abs(side) > 1.5) return vec2(0.0);
    float rise = dot(ray, cross(headSide, headAhead)) / ahead;
    float d2 = dot(ray, ray);
    float wide = exp(-side * side * 3.6);
    float narrow = exp(-side * side * 34.0);
    float limit = 0.004 + 0.16 * clamp(side, 0.0, 0.16);
    float under = smoothstep(limit + 0.022, limit - 0.012, rise);
    float high = (0.75 * narrow + 0.25 * wide) * exp(-max(rise, 0.0) * 5.5);
    float things = ${BEAM.toFixed(1)} * under * (0.7 * narrow + 0.3 * wide) + ${HIGH.toFixed(1)} * high;
    // Tien pinta saa valon loivassa kulmassa, mutta karkea asfaltti heijastaa sitä takaisin kuljettajalle.
    float road = ${ROAD_LIGHT.toFixed(1)} * (0.62 * narrow + 0.38 * wide) * smoothstep(0.4, 6.5, ahead) / (1.0 + d2 / 420.0);
    return vec2(things / (d2 + 16.0), road * smoothstep(0.05, 0.0, rise));
  }
`;

export function createHeadlights() {
  const uniforms = {
    headPlace: { value: new THREE.Vector3() },
    headAhead: { value: new THREE.Vector3(0, 0, -1) },
    headSide: { value: new THREE.Vector3(1, 0, 0) },
    headColor: { value: new THREE.Color(COLOR) },
  };
  return {
    uniforms,
    /** Valot sammutetaan ympäristökuvien ajaksi. */
    setOn(on) {
      uniforms.headColor.value.set(on ? COLOR : 0x000000);
    },
    /** place on valojen paikka ajoneuvon koordinaateissa (rigs.js), null jos valoja ei ole. */
    update(car, place = HEAD_PLACE) {
      if (!place) { // ajoneuvossa ei ole valoja: keila jää kauas kentän alle
        uniforms.headPlace.value.set(0, -1e5, 0);
        return;
      }
      car.updateMatrixWorld();
      const { elements } = car.matrixWorld;
      uniforms.headSide.value.set(elements[0], elements[1], elements[2]);
      uniforms.headAhead.value.set(-elements[8], -elements[9], -elements[10]);
      uniforms.headPlace.value.copy(place).applyMatrix4(car.matrixWorld);
    },
  };
}
