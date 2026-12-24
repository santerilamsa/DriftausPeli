import * as THREE from 'three';
import { createCar } from './car.js';
import { findParts, placeCar, poseParts } from './carParts.js';

const GHOST_PAINT = new THREE.Color(0.5, 0.52, 0.54); // haamun värit haalistuvat tätä kohti
const GHOST_FADE = 0.3;
const GHOST_GLOW = 0.035; // haamu erottuu hieman myös katuvalojen välissä
// Läpikuultavasta autosta piirretään vain ulkopinta: sisusta ja raot eivät erotu mutta hidastaisivat piirtoa.
const GHOST_BODY = new Set(['paint', 'stripe', 'trim', 'steel', 'glass', 'head', 'amber', 'tail', 'tailDark', 'plate', 'rubber']);
const GHOST_WHEEL = new Set(['rubber', 'rim']);
// Nämä peittävät takanaan olevat pinnat. Muut ovat näiden päällä, joten niiden syvyyttä ei tarvita.
const GHOST_SHAPE = new Set(['paint', 'trim', 'steel', 'glass', 'rubber']);
// Renkaanjälkien (1) jälkeen ja savun (2) alle
const GHOST_ORDER = 1.5;

/**
 * Auton läpikuultava versio. Ensin piirretään pelkkä syvyys ja sitten värit, joten auton läpi näkyy vain maisema
 * eivätkä sen omat takimmaiset pinnat.
 */
function createGhostLook(models) {
  // Syvyys on hieman kauempana, jotta väri osuu varmasti sen päälle.
  const depth = new THREE.MeshBasicMaterial({
    colorWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const looks = new Map(); // auton materiaali → haamun materiaali

  function lookOf(material) {
    if (!looks.has(material)) {
      const look = new THREE.MeshLambertMaterial({
        color: material.color.clone().lerp(GHOST_PAINT, GHOST_FADE),
        emissive: new THREE.Color().copy(GHOST_PAINT).multiplyScalar(GHOST_GLOW),
        vertexColors: material.vertexColors, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      });
      looks.set(material, look);
    }
    return looks.get(material);
  }

  async function load(id) {
    const model = (await models.get(id)).clone();
    const surfaces = [];
    model.traverse((object) => {
      const drawn = object.parent?.name.startsWith('Wheel') ? GHOST_WHEEL : GHOST_BODY;
      if (object.isMesh && drawn.has(object.material.name)) surfaces.push(object);
      else if (object.isMesh || object.isSprite) object.visible = false;
    });
    for (const surface of surfaces) {
      if (GHOST_SHAPE.has(surface.material.name)) {
        const shape = new THREE.Mesh(surface.geometry, depth);
        shape.renderOrder = GHOST_ORDER;
        surface.add(shape);
      }
      surface.material = lookOf(surface.material);
      surface.castShadow = false;
      surface.renderOrder = GHOST_ORDER + 0.1;
    }
    models.prepare(model);
    return { model, ...findParts(model), materials: new Set(surfaces.map(({ material }) => material)) };
  }

  const car = new THREE.Group();
  car.rotation.order = 'YXZ';
  const loaded = new Map();
  let wanted = null;
  let parts = null;
  return {
    object: car,
    setDaylight() {},
    async show(id) {
      wanted = id;
      if (!loaded.has(id)) loaded.set(id, await load(id));
      if (wanted !== id) return;
      if (parts) car.remove(parts.model);
      parts = loaded.get(id);
      car.add(parts.model);
    },
    apply(vehicle, braking, opacity) {
      if (!parts) return;
      placeCar(car, vehicle);
      poseParts(parts, vehicle);
      for (const material of parts.materials) material.opacity = opacity;
    },
  };
}

function createFullLook(models) {
  const car = createCar(models);
  return { object: car.object, setDaylight: car.setDaylight, show: car.show, apply: car.applyVehicle };
}

/**
 * Pelissä näkyvä toinen auto: haamu (ghost) tai toinen pelaaja täysin näkyvänä. Auto vain piirretään: se ei törmää,
 * jätä jälkiä eikä kuulu. Geometriat ja materiaalit ovat samat kuin pelaajan autolla (models, src/carModels.js).
 *
 * show(id) vaihtaa automallin. update(vehicle, …) kutsutaan joka kuvassa, ja vehicle on ajomallin auto,
 * createPlayback-kutsun vehicle tai muu olio, jossa on samat tiedot: x, y, z, heading, climb, bank, steer, pitch, roll,
 * frontSpin, rearSpin ja handling.lean.
 */
export function createOtherCar(models, { ghost = false } = {}) {
  const look = ghost ? createGhostLook(models) : createFullLook(models);
  const object = new THREE.Group();
  object.add(look.object);
  look.object.visible = false;
  return {
    object,
    show: look.show,
    setDaylight: look.setDaylight,
    /** Näyttää auton annetussa tilassa. opacity 0…1 koskee haamua; nolla piilottaa kummankin. */
    update(vehicle, { braking = false, opacity = 1 } = {}) {
      look.object.visible = opacity > 0;
      if (opacity > 0) look.apply(vehicle, braking, opacity);
    },
    hide() {
      look.object.visible = false;
    },
    /** Piilottaa auton ympäristökuvien ajaksi. */
    setVisible(visible) {
      object.visible = visible;
    },
  };
}
