import { handlingOf } from './cars.js';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { createBarriers } from './barriers.js';
import { createBeltDrive, updateBeltDrive } from './beltDrive.js';
import { engineOf } from './engines.js';
import { TRAIL, fellSurface, snowHeight } from './fellShape.js';
import { createRide, updateRide } from './rideModel.js';
import { createRideGround } from './rideGround.js';
import { SLED } from './sled.js';
import { createVehicle, updateVehicle } from './vehicle.js';

/**
 * Ajoneuvot, joilla on oma kenttänsä autojen sijaan. Kentän ride (levels.js) on tämän listan id, ja sama id on mallin
 * tiedostonimi (public/models/<id>.glb), asentojen tekijä (rigs.js) ja jälkien ja hiukkasten tekijä (wakes.js).
 *
 *   category  kategorian nimi valikossa ja tulostaululla (categories.js)
 *   spec    ajettavuus (rideModel.js), sound  moottorin tai muun äänen id (engines.js)
 *   ground  maan korkeus ja pinta (rideGround.js)
 *   drive   { create(spec), update(engine, vehicle, input, dt) }: kierrokset äänelle
 *   camera  poikkeamat ajokamerasta (chaseCamera.js), jumps  saako hypyistä pisteitä (race.js)
 */
export const RIDES = [
  {
    id: 'kelkka',
    name: 'Moottorikelkka',
    category: 'Kelkka',
    description: 'Kaksitahtinen tunturikelkka',
    color: '#d9601a',
    spec: SLED,
    sound: 'kelkka',
    ground: { heightAt: snowHeight, surfaceAt: fellSurface, soft: TRAIL.soft, hard: TRAIL.hard },
    drive: { create: createBeltDrive, update: updateBeltDrive },
    camera: { distance: 0.9, height: 0.5, lift: 0.35 },
    jumps: true,
  },
];

export const rideOf = (id) => RIDES.find((ride) => ride.id === id) ?? null;
/** Ajoneuvon ajettavuus id:n mukaan, oli se auto tai muu. */
export const specOf = (id, grip) => rideOf(id)?.spec ?? handlingOf(id, grip);

/** Radan reunat ja maa kentän ajoneuvolle. */
export const groundOf = (track, ride) => (rideOf(ride) ? createRideGround(track, rideOf(ride).ground) : createBarriers(track.samples, track.room));

/** Millä kentällä ajetaan: kentän oma ajoneuvo tai pelaajan valitsema auto. */
export function driverOf(level, carId) {
  const ride = rideOf(level.ride);
  const spec = specOf(ride?.id ?? carId, level.grip);
  const engine = engineOf(ride?.sound ?? carId);
  const [create, update, drive] = ride ? [createRide, updateRide, ride.drive] : [createVehicle, updateVehicle, { create: createDrivetrain, update: updateDrivetrain }];
  return {
    id: ride?.id ?? carId,
    ride,
    create: (place) => create(place, spec),
    update,
    createEngine: () => drive.create(engine),
    updateEngine: drive.update,
  };
}
