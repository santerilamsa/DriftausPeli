import * as THREE from 'three';
import { createCar } from './car.js';

const HIDDEN = 1.7; // m; näin lähellä kameraa pyörä peittäisi koko kuvan
const REACH = 260; // m; kauempana pyörää ei erota

/** Vastustajien pyörät: kevyt malli (tools/blender/lighten.py), jokaisella oma väri. riders on rivals.js:n lista. */
export function createRivalBikes(models, id) {
  const object = new THREE.Group();
  object.visible = false;
  const bikes = [];
  let loading = null;
  return {
    object,
    /** Lataa pyörät. Epäonnistunut lataus yritetään seuraavalla kerralla uudelleen. */
    load(paints) {
      loading ??= Promise.all(paints.map(async (paint) => {
        const bike = createCar(models, { light: true, paint });
        await bike.show(id);
        return bike;
      })).then((made) => {
        bikes.push(...made);
        object.add(...made.map((bike) => bike.object));
      }).catch((error) => {
        loading = null;
        throw error;
      });
      return loading;
    },
    /** vehicles: pyörien tilat samassa järjestyksessä kuin värit. */
    update(vehicles, camera) {
      object.visible = bikes.length > 0;
      bikes.forEach((bike, i) => {
        const vehicle = vehicles[i];
        const away = vehicle ? Math.hypot(vehicle.x - camera.position.x, vehicle.y + 0.8 - camera.position.y, vehicle.z - camera.position.z) : Infinity;
        bike.object.visible = away > HIDDEN && away < REACH;
        if (bike.object.visible) bike.applyVehicle(vehicle);
      });
    },
    hide() {
      object.visible = false;
    },
  };
}
