import * as THREE from 'three';
import { createContactShadow, createTailGlow } from './carParts.js';
import { rigOf } from './rigs.js';

const TAIL_POWER = 0.55;

/**
 * Täysin näkyvä auto tai muu ajoneuvo (rigs.js): malli, varjo sen alla, takavalot ja jarruvalot. Keula osoittaa
 * paikalliseen -z-suuntaan ja renkaat ovat tasolla y = 0. Malli vaihdetaan show-kutsulla, ja jo näytetyt mallit pysyvät muistissa.
 * look: { light, paint } on vastustajan kevyt malli ja väri (carModels.js).
 */
export function createCar(models, look = {}) {
  const car = new THREE.Group();
  car.rotation.order = 'YXZ';
  let rig = rigOf(null);
  let tailGlow = createTailGlow(models.glowMap, rig.tailLights);
  let shadow = createContactShadow(rig.shadow);
  car.add(shadow, tailGlow.object);
  let daylight = false;
  const shown = new Map();
  let wanted = null;
  let parts = null;
  let visible = true;
  let brakeLight = 0;

  async function load(id) {
    const { model, tail } = await models.create(id, look);
    return { model, tail, tailIntensity: tail ? tail.emissiveIntensity * TAIL_POWER : 0, rig: rigOf(id), ...rigOf(id).find(model) };
  }

  /** Varjon ja valojen paikat vaihtuvat, kun ajoneuvolaji vaihtuu. */
  function useRig(next) {
    if (next === rig) return;
    rig = next;
    car.remove(shadow, tailGlow.object);
    tailGlow = createTailGlow(models.glowMap, rig.tailLights);
    tailGlow.setDaylight(daylight);
    shadow = createContactShadow(rig.shadow);
    shadow.visible = tailGlow.object.visible = visible;
    car.add(shadow, tailGlow.object);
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
    useRig(parts.rig);
    parts.model.visible = visible;
    car.add(parts.model);
  }

  /** Siirtää mallin ajomallin asentoon: sijainti, pyörät ja korin kallistelu. */
  function applyVehicle(vehicle, braking = false) {
    rig.place(car, vehicle);
    if (!parts) return;
    brakeLight += ((braking ? 1 : 0) - brakeLight) * 0.35;
    if (parts.tail) parts.tail.emissiveIntensity = parts.tailIntensity * (1 + 1.6 * brakeLight);
    tailGlow.set(1 + 0.8 * brakeLight);
    rig.pose(parts, vehicle);
    if (rig.ground) shadow.material.opacity = rig.ground(vehicle);
    tailGlow.object.rotation.copy(parts.body.rotation);
  }

  /** Takavalot maailman koordinaateissa märän tien heijastuksia varten. */
  function tailLights() {
    car.updateMatrixWorld();
    const color = new THREE.Color(0xff1a0c).multiplyScalar(9 + 9 * brakeLight);
    return rig.tailLights.map((place) => ({ position: car.localToWorld(place.clone()), color }));
  }

  /** Piilottaa auton ympäristökuvien ajaksi. Ryhmä itse pysyy, koska kuun valo seuraa sitä. */
  function setVisible(on) {
    visible = on;
    for (const part of [parts?.model, shadow, tailGlow.object]) if (part) part.visible = visible;
  }

  function setDaylight(on) {
    daylight = on;
    tailGlow.setDaylight(on);
  }

  return {
    object: car,
    setVisible,
    setDaylight,
    show,
    applyVehicle,
    tailLights,
    /** Ajovalojen väli ajoneuvon koordinaateissa. */
    get headlight() {
      return rig.headlight;
    },
  };
}
