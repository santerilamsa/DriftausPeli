import * as THREE from 'three';
import { createCar } from './car.js';
import { findParts, placeCar, poseParts } from './carParts.js';

// Läpikuultavasta autosta piirretään vain ulkopinta: sisusta ja raot eivät erotu mutta hidastaisivat piirtoa.
const SHEER_BODY = new Set(['paint', 'stripe', 'trim', 'steel', 'glass', 'head', 'amber', 'tail', 'tailDark', 'plate', 'rubber']);
const SHEER_WHEEL = new Set(['rubber', 'rim']);
// Nämä peittävät takanaan olevat pinnat. Muut ovat näiden päällä, joten niiden syvyyttä ei tarvita.
const SHEER_SHAPE = new Set(['paint', 'trim', 'steel', 'glass', 'rubber']);
// Renkaanjälkien (1) jälkeen ja savun (2) alle
const SHEER_ORDER = 1.5;

/**
 * Auton läpikuultava versio. Ensin piirretään pelkkä syvyys ja sitten värit, joten auton läpi näkyy vain maisema
 * eivätkä sen omat takimmaiset pinnat.
 */
function createSheerLook(models) {
  // Syvyys on hieman kauempana, jotta väri osuu varmasti sen päälle.
  const depth = new THREE.MeshBasicMaterial({
    colorWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const looks = new Map(); // auton materiaali → läpikuultava materiaali

  function lookOf(material) {
    if (!looks.has(material)) {
      const look = new THREE.MeshLambertMaterial({
        color: material.color, vertexColors: material.vertexColors, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      });
      looks.set(material, look);
    }
    return looks.get(material);
  }

  async function load(id) {
    const model = (await models.get(id)).clone();
    const surfaces = [];
    model.traverse((object) => {
      const drawn = object.parent?.name.startsWith('Wheel') ? SHEER_WHEEL : SHEER_BODY;
      if (object.isMesh && drawn.has(object.material.name)) surfaces.push(object);
      else if (object.isMesh || object.isSprite) object.visible = false;
    });
    for (const surface of surfaces) {
      if (SHEER_SHAPE.has(surface.material.name)) {
        const shape = new THREE.Mesh(surface.geometry, depth);
        shape.renderOrder = SHEER_ORDER;
        surface.add(shape);
      }
      surface.material = lookOf(surface.material);
      surface.castShadow = false;
      surface.renderOrder = SHEER_ORDER + 0.1;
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
  return { object: car.object, setDaylight: car.setDaylight, show: car.show, apply: car.applyVehicle, tailLights: car.tailLights };
}

/** Täysi auto, joka vaihtuu läpikuultavaksi versioksi, kun sen pitää häipyä näkymän edestä. */
function createFadingLook(models) {
  const full = createFullLook(models);
  const faded = createSheerLook(models);
  const object = new THREE.Group();
  object.add(full.object, faded.object);
  return {
    object,
    setDaylight: full.setDaylight,
    tailLights: full.tailLights,
    show: (id) => Promise.all([full.show(id), faded.show(id)]),
    apply(vehicle, braking, opacity) {
      full.object.visible = opacity >= 1;
      faded.object.visible = opacity < 1;
      full.apply(vehicle, braking); // jarruvalot ja savun valo seuraavat autoa myös häipyneenä
      if (opacity < 1) faded.apply(vehicle, braking, opacity);
    },
  };
}

/**
 * Pelissä näkyvä toinen auto: toinen pelaaja täysin näkyvänä, tarvittaessa häipyvänä (fades). Auto vain piirretään: se ei törmää,
 * jätä jälkiä eikä kuulu. Geometriat ja materiaalit ovat samat kuin pelaajan autolla (models, src/carModels.js).
 *
 * show(id) vaihtaa automallin. update(vehicle, …) kutsutaan joka kuvassa, ja vehicle on ajomallin auto,
 * createPlayback-kutsun vehicle tai muu olio, jossa on samat tiedot: x, y, z, heading, climb, bank, steer, pitch, roll,
 * frontSpin, rearSpin ja handling.lean.
 */
export function createOtherCar(models, { fades = false } = {}) {
  const look = fades ? createFadingLook(models) : createFullLook(models);
  const object = new THREE.Group();
  object.add(look.object);
  look.object.visible = false;
  return {
    object,
    show: look.show,
    setDaylight: look.setDaylight,
    /** Takavalojen paikat ja väri maailmassa. */
    tailLights: look.tailLights,
    /** Näyttää auton annetussa tilassa. opacity 0…1 koskee häipyvää autoa; nolla piilottaa jokaisen. */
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
