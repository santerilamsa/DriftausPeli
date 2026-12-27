import { createSled, updateSled } from './sledTricks.js';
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
import { SURFBOARD } from './surfboard.js';
import { createSurfGround } from './surfGround.js';
import { createSurf, updateSurf } from './surfModel.js';
import { createVehicle, updateVehicle } from './vehicle.js';

/**
 * Ajoneuvot, joilla on oma kenttänsä autojen sijaan. Kentän ride (levels.js) on tämän listan id, ja sama id on mallin
 * tiedostonimi (public/models/<id>.glb), asentojen tekijä (rigs.js) ja jälkien ja hiukkasten tekijä (wakes.js).
 *
 *   category  kategorian nimi valikossa ja tulostaululla (categories.js)
 *   hint    ajo-ohje valikkoon; {flip} ja {grab} korvataan käytössä olevan ohjaustavan napeilla (hintOf)
 *   spec    ajettavuus (rideModel.js), sound  moottorin tai muun äänen id (engines.js)
 *   model   { create(place, spec), update(ride, controls, dt, ground) }: oma ajomalli, jos yhteinen (rideModel.js) ei riitä
 *   ground  maan korkeus ja pinta (rideGround.js) tai { create(track) }, jos pinta liikkuu (surfGround.js)
 *   drive   { create(spec), update(engine, vehicle, input, dt) }: kierrokset äänelle
 *   camera  poikkeamat ajokamerasta (chaseCamera.js); steady tasaa kumpujen nyökkimisen (1/s), jumps  saako hypyistä ja tubes  putkesta pisteitä (race.js)
 *   rivals  kentällä on tietokoneen ohjaamia vastustajia (rivals.js), ja malli <id>-kevyt.glb on niitä varten
 *   tricks  ajon aikana ruudulla näkyvät temppunapit (trickButtons.js)
 *   touch   kosketusohjauksen painikkeet [syöte, nimi] (touchControls.js), jos muut kuin autolla
 *   timed   ajetaan aikaa vastaan ilman driftipisteitä (race.js, results.js)
 *   slip    pienin luisukulma (rad), josta saa pisteitä (race.js)
 *   scoring oma laskutavan versio, jos pisteitä saa eri tavalla kuin muilla (records.js)
 *   rolling ajoneuvo ei pysähdy maalin jälkeen vaan liukuu eteenpäin
 *   extras  ajomallin omat kentät, jotka tallennetaan uusintaan (recording.js)
 */
export const RIDES = [
  {
    id: 'kelkka',
    name: 'Moottorikelkka',
    category: 'Kelkka',
    description: 'Kaksitahtinen tunturikelkka',
    hint: 'Hyppyreissä voi tehdä temppuja. Takavoltti: {flip} heti ponnistuksessa, myöhässä aloitettu jää kesken. Ohjaamalla ilmassa heität perän sivulle.',
    color: '#d9601a',
    spec: SLED,
    sound: 'kelkka',
    model: { create: createSled, update: updateSled },
    extras: 'sled',
    ground: { heightAt: snowHeight, surfaceAt: fellSurface, soft: TRAIL.soft, hard: TRAIL.hard },
    drive: { create: createBeltDrive, update: updateBeltDrive },
    camera: { distance: 0.9, height: 0.5, lift: 0.35 },
    jumps: true,
    touch: [['throttle', 'Kaasu'], ['brake', 'Jarru'], ['handbrake', 'Käsijarru'], ['flip', 'Voltti']],
  },
  {
    id: 'motocross',
    name: 'Motocrosspyörä',
    category: 'Cross',
    description: '450-kuutioinen nelitahtinen',
    hint: 'Nopein kierros ratkaisee. Mutkan ulkoreunan vallista pääsee läpi kovempaa kuin tasaiselta. Vastustajat saa pois asetuksista.',
    color: '#c8201c',
    spec: BIKE,
    sound: 'motocross',
    model: { create: createBike, update: updateBike },
    ground: { heightAt: earthHeight, surfaceAt: motoSurface, rutAt, soft: LANE.soft, hard: LANE.hard, guide: 1.5, glance: 0.75 },
    drive: { create: createDrivetrain, update: updateBikeDrive },
    camera: { distance: 0.9, height: 0.55, lift: 0.35, steady: 3.2 },
    timed: true,
    rivals: true,
    extras: 'bike',
  },
  {
    id: 'surffi',
    name: 'Surffilauta',
    category: 'Surffi',
    description: 'Kolmen evän shortboard',
    hint: 'Ohjaa vauhdilla aallon harjalle, niin ponnistat ilmaan. Ilmassa ohjaus pyörittää lautaa, ja {grab} tartut lautaan. Takavoltti: {flip}. Vaihtelevat temput tuovat eniten pisteitä.',
    color: '#1f9fa6',
    spec: SURFBOARD,
    model: { create: createSurf, update: updateSurf },
    ground: { create: createSurfGround },
    drive: { create: () => ({ spec: { idle: 0 }, rpm: 0, load: 0, cut: 0 }), update() {} }, // ei moottoria
    camera: { distance: 0.9, height: 0.25, lift: 0.3, climb: 0.3, soar: 7 },
    jumps: true,
    tubes: true,
    tricks: [['rise', 'Harjalle ja ilmaan'], ['flip', 'Takavoltti'], ['spin', 'Pyörähdys'], ['toe', 'Indy-ote'], ['heel', 'Method-ote']],
    touch: [['throttle', 'Vauhti'], ['brake', 'Method'], ['handbrake', 'Indy'], ['flip', 'Voltti']],
    slip: 0.5, // tavallinen kaarre ei ole luisu
    scoring: 2001,
    rolling: true,
    extras: 'surf',
  },
];

export const rideOf = (id) => RIDES.find((ride) => ride.id === id) ?? null;
/** Ajo-ohje valikkoon. flipKey on voltin näppäimen nimi. */
export const hintOf = ({ hint = '' }, flipKey, touch = false) => hint
  .replace('{flip}', touch ? 'Voltti-painike' : `${flipKey} tai ohjaimen □`)
  .replace('{grab}', touch ? 'Indy- tai Method-painikkeella' : 'käsijarrulla tai jarrulla');
/** Ajoneuvon ajettavuus id:n mukaan, oli se auto tai muu. */
export const specOf = (id, grip) => rideOf(id)?.spec ?? handlingOf(id, grip);

/** Tallenteen tiedot ajoneuvosta (recording.js). Autolla niitä ei ole. */
export const aboutRide = (ride) => (ride ? { flies: true, ...(ride.extras && { extras: ride.extras }) } : {});

/** Radan reunat ja maa kentän ajoneuvolle. */
export function groundOf(track, id) {
  const ride = rideOf(id);
  if (!ride) return createBarriers(track.samples, track.room);
  return ride.ground.create?.(track) ?? createRideGround(track, ride.ground);
}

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
