import * as THREE from 'three';
import { TAIL_LIGHTS, createContactShadow, createTailGlow, findParts, placeCar, poseParts } from './carParts.js';

const TAIL_POWER = 0.55;

/**
 * Täysin näkyvä auto: malli, varjo auton alla, takavalot ja jarruvalot. Keula osoittaa paikalliseen -z-suuntaan ja
 * renkaat ovat tasolla y = 0. Malli vaihdetaan show-kutsulla, ja jo näytetyt mallit pysyvät muistissa.
 */
export function createCar(models) {
  const car = new THREE.Group();
  car.rotation.order = 'YXZ';
  const tailGlow = createTailGlow(models.glowMap);
  const shadow = createContactShadow();
  car.add(shadow, tailGlow.object);
  const shown = new Map();
  let wanted = null;
  let parts = null;
  let visible = true;
  let brakeLight = 0;

  async function load(id) {
    const { model, tail } = await models.create(id);
    return { model, tail, tailIntensity: tail.emissiveIntensity * TAIL_POWER, ...findParts(model) };
  }

  /** Vaihtaa näkyvän auton. Vanha malli näkyy, kunnes uusi on ladattu. */
  async function show(id) {
    wanted = id;
    if (!shown.has(id)) shown.set(id, load(id));
    let next;
    try {
      next = await shown.get(id);
    } catch (error) {
      shown.delete(id); // seuraava valinta yrittää uudelleen
      throw error;
    }
    if (wanted !== id) return; // pelaaja ehti valita toisen
    if (parts) car.remove(parts.model);
    parts = next;
    parts.model.visible = visible;
    car.add(parts.model);
  }

  /** Siirtää mallin ajomallin asentoon: sijainti, pyörät ja korin kallistelu. */
  function applyVehicle(vehicle, braking = false) {
    placeCar(car, vehicle);
    if (!parts) return;
    brakeLight += ((braking ? 1 : 0) - brakeLight) * 0.35;
    parts.tail.emissiveIntensity = parts.tailIntensity * (1 + 1.6 * brakeLight);
    tailGlow.set(1 + 0.8 * brakeLight);
    poseParts(parts, vehicle);
    tailGlow.object.rotation.copy(parts.body.rotation);
  }

  /** Takavalot maailman koordinaateissa märän tien heijastuksia varten. */
  function tailLights() {
    car.updateMatrixWorld();
    const color = new THREE.Color(0xff1a0c).multiplyScalar(9 + 9 * brakeLight);
    return TAIL_LIGHTS.map((place) => ({ position: car.localToWorld(place.clone()), color }));
  }

  /** Piilottaa auton ympäristökuvien ajaksi. Ryhmä itse pysyy, koska kuun valo seuraa sitä. */
  function setVisible(on) {
    visible = on;
    for (const part of [parts?.model, shadow, tailGlow.object]) if (part) part.visible = visible;
  }

  return { object: car, setVisible, setDaylight: tailGlow.setDaylight, show, applyVehicle, tailLights };
}
