import { BIKE } from './bike.js';
import { updateBikeDrive } from './bikeDrive.js';
import { createBike, updateBike } from './bikeModel.js';
import { handlingOf } from './cars.js';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { createBarriers } from './barriers.js';
import { createBeltDrive, updateBeltDrive } from './beltDrive.js';
import { engineOf } from './engines.js';
import { TRAIL, fellSurface, snowHeight } from './fellShape.js';
import { LANE, earthHeight, motoSurface, rutAt } from './motoShape.js';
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
 *   model   { create(place, spec), update(ride, controls, dt, ground) }: oma ajomalli, jos yhteinen (rideModel.js) ei riitä
 *   ground  maan korkeus ja pinta (rideGround.js)
 *   drive   { create(spec), update(engine, vehicle, input, dt) }: kierrokset äänelle
 *   camera  poikkeamat ajokamerasta (chaseCamera.js), jumps  saako hypyistä pisteitä (race.js)
 *   extras  ajomallin omat kentät, jotka tallennetaan uusintaan (recording.js)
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
  {
    id: 'motocross',
    name: 'Motocrosspyörä',
    category: 'Motocross',
    description: '450-kuutioinen nelitahtinen',
    color: '#c8201c',
    spec: BIKE,
    sound: 'motocross',
    model: { create: createBike, update: updateBike },
    ground: { heightAt: earthHeight, surfaceAt: motoSurface, rutAt, soft: LANE.soft, hard: LANE.hard, guide: 2.6, glance: 0.55 },
    drive: { create: createDrivetrain, update: updateBikeDrive },
    camera: { distance: 1.3, height: 0.35, lift: 0.35 },
    jumps: true,
    extras: 'bike',
  },
];

export const rideOf = (id) => RIDES.find((ride) => ride.id === id) ?? null;
/** Ajoneuvon ajettavuus id:n mukaan, oli se auto tai muu. */
export const specOf = (id, grip) => rideOf(id)?.spec ?? handlingOf(id, grip);

/** Tallenteen tiedot ajoneuvosta (recording.js). Autolla niitä ei ole. */
export const aboutRide = (ride) => (ride ? { flies: true, ...(ride.extras && { extras: ride.extras }) } : {});

/** Radan reunat ja maa kentän ajoneuvolle. */
export const groundOf = (track, ride) => (rideOf(ride) ? createRideGround(track, rideOf(ride).ground) : createBarriers(track.samples, track.room));

/** Millä kentällä ajetaan: kentän oma ajoneuvo tai pelaajan valitsema auto. */
export function driverOf(level, carId) {
  const ride = rideOf(level.ride);
  const spec = specOf(ride?.id ?? carId, level.grip);
  const engine = engineOf(ride?.sound ?? carId);
  const { create, update } = !ride ? { create: createVehicle, update: updateVehicle } : ride.model ?? { create: createRide, update: updateRide };
  const drive = ride?.drive ?? { create: createDrivetrain, update: updateDrivetrain };
  return {
    id: ride?.id ?? carId,
    ride,
    create: (place) => create(place, spec),
    update,
    createEngine: () => drive.create(engine),
    updateEngine: drive.update,
  };
}
