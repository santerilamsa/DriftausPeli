import * as THREE from 'three';
import { createAirport } from './airport.js';
import { createSky } from './atmosphere.js';
import { createCircuit, createFlatGround } from './circuit.js';
import { findRacingLine, planCircuit } from './circuitPlan.js';
import { createCity } from './city.js';
import { createCoast } from './coast.js';
import { planCoast } from './coastPlan.js';
import { createDesert } from './desert.js';
import { createFell } from './fell.js';
import { createFinishLine } from './finishLine.js';
import { createForest, wind } from './forest.js';
import { createHarbour } from './harbour.js';
import { createIce, pitLamps } from './ice.js';
import { planIce } from './icePlan.js';
import { createLake } from './lake.js';
import { createLamps } from './lamps.js';
import { createMoto } from './moto.js';
import { createMountain } from './mountain.js';
import { planMountain } from './mountainPlan.js';
import { createParking } from './parking.js';
import { planParking } from './parkingPlan.js';
import { createQuarry } from './quarry.js';
import { createRainfall } from './rainfall.js';
import { createRandom } from './random.js';
import { groundOf } from './rides.js';
import { createGround, createRoad } from './road.js';
import { createFrost, createSnowfall } from './snowfall.js';
import { createSurf } from './surf.js';
import { createHeightField, createTerrainTiles } from './terrain.js';
import { trackOf } from './track.js';
import { tunnelRange } from './tunnel.js';
import { createVillage } from './village.js';

const LANE = 2.6; // oikean kaistan keskikohta
const OPEN_AIR = { shade: 0, roof: 0 };

/** Tasaisen lumen väri päivänvalossa. */
function litSnow({ ground, ambient, sun }) {
  const light = new THREE.Color(ambient.sky).multiplyScalar(ambient.intensity);
  light.add(new THREE.Color(sun.color).multiplyScalar(sun.light * new THREE.Vector3(...sun.from).normalize().y));
  return light.multiply(new THREE.Color(ground.color)).multiplyScalar(1 / Math.PI);
}

/** Rakentaa kentän: tien, maiseman, valot ja reunat. */
export function createWorld(level, surfaces) {
  const { theme } = level;
  const day = Boolean(theme.sun);
  surfaces.setDaylight(day, Boolean(theme.sun?.clear), Boolean(theme.moon));
  const track = trackOf(level);
  const racing = theme.scenery === 'circuit';
  const plan = racing ? planCircuit(track, createRandom(9), theme) : null;
  const mountain = theme.scenery === 'mountain' ? planMountain(track) : null;
  const ice = theme.scenery === 'ice' ? planIce(track, createRandom(19)) : null;
  const coast = theme.scenery === 'coast' ? planCoast(track) : null;
  const parking = theme.scenery === 'parking' ? createParking(track, planParking(track, createRandom(23)), surfaces, theme) : null;
  const quarry = theme.scenery === 'quarry' ? createQuarry(track, surfaces, theme) : null;
  const desert = theme.scenery === 'desert' ? createDesert(track, surfaces, theme) : null;
  const village = theme.scenery === 'village' ? createVillage(track, surfaces, theme) : null;
  const airport = theme.scenery === 'airport' ? createAirport(track, surfaces, theme) : null;
  const fell = theme.scenery === 'fell' ? createFell(track, surfaces, theme) : null;
  const moto = theme.scenery === 'moto' ? createMoto(track, surfaces, theme) : null;
  const surf = theme.scenery === 'surf' ? createSurf(track, surfaces, theme) : null;
  const lamps = (parking ?? quarry ?? desert ?? village ?? airport ?? fell ?? moto ?? surf)?.userData.lamps ?? createLamps(track, theme.lamps, theme.tunnel, theme.lampStyle, ice ? pitLamps(ice) : (plan ?? mountain ?? coast)?.lamps, !day);
  const snowy = theme.scenery === 'winter';
  const wooded = theme.scenery === 'forest' || snowy;
  const heightAt = wooded ? createHeightField(track.samples, theme.lakes) : null;
  const terrain = heightAt ? createTerrainTiles(track.samples, heightAt) : racing ? createFlatGround(theme.lakes) : null;
  const city = theme.scenery === 'city' ? createCity(track, surfaces, theme) : null;
  const racingLine = racing ? findRacingLine(track) : null;
  const scenery = city?.object
    ?? parking
    ?? quarry
    ?? desert
    ?? village
    ?? airport
    ?? fell
    ?? moto
    ?? surf
    ?? (racing ? createCircuit(track, plan, surfaces, racingLine, theme) : null)
    ?? (ice ? createIce(track, ice, surfaces, theme) : null)
    ?? (mountain ? createMountain(track, surfaces, theme, mountain) : null)
    ?? (coast ? createCoast(track, surfaces, theme, coast) : null)
    ?? (wooded ? createForest(track, heightAt, surfaces, theme, snowy) : createHarbour(track, surfaces, theme));
  const snowfall = (ice || fell) && day ? createFrost(theme.sun) : fell ? createSnowfall(0.14) : snowy ? (day ? createFrost(theme.sun) : createSnowfall()) : null;
  const rainfall = theme.rain ? createRainfall(theme.rain) : null;
  const [roofFrom, roofTo] = tunnelRange(theme.tunnel, track.samples.length);
  const roofed = track.samples.slice(roofFrom, roofTo);
  const object = new THREE.Group();
  const sky = createSky(theme, surfaces.noise);
  const lakes = (theme.lakes ?? []).map((lake) => createLake(lake, sky.material.uniforms, surfaces.noise, snowy ? 1 : 0, { day, haze: theme.haze, snow: day && snowy ? litSnow(theme) : null }));
  for (const lake of lakes) object.add(lake.object);
  // Jääradalla, parkkitalossa, soramontussa, kylässä, lentokentällä, tunturissa, motocrossradalla ja surffikentällä maisema tekee myös radan pinnan ja maan.
  const road = ice || parking || quarry || village || airport || fell || moto || surf ? null : createRoad(track, surfaces, { ...theme.road, racingLine }, theme.ground);
  const finish = surf ? surf.userData.finish : createFinishLine(track);
  parking?.userData.light.apply(finish);
  object.add(
    sky, ...(mountain || ice || parking || coast || quarry || desert || village || airport || fell || moto || surf ? [] : [createGround(surfaces, theme.ground, terrain)]), ...(road ? [road] : []), scenery, finish, lamps.object,
  );
  if (snowfall) object.add(snowfall.object);
  if (rainfall) object.add(rainfall.object);
  // Maisema pysyy paikallaan, joten kappaleiden paikat lasketaan vain kerran.
  object.updateMatrixWorld(true);
  object.traverse((part) => {
    part.matrixAutoUpdate = false;
  });

  const { sunShade, interior } = scenery.userData;
  const { position, right, tangent } = track.samples[0];
  return {
    object,
    track,
    day,
    lamps,
    /** Osat, joihin tunnelin valot osuvat päivälläkin. */
    indoors: interior ? [road, interior] : [],
    /** Auringon varjo ja katto (0…1) auton kohdalla. */
    shadeAt: (place) => sunShade?.at(place) ?? OPEN_AIR,
    updateWeather(dt, vehicle) {
      const { x, z } = vehicle;
      wind.value = (wind.value + dt) % 3600;
      snowfall?.update(dt);
      rainfall?.update(dt, roofed.some(({ position }) => Math.hypot(position.x - x, position.z - z) < 9));
      city?.update(dt);
      scenery.userData.update?.(dt, vehicle);
      for (const lake of lakes) lake.update(dt);
      if (sky.material.uniforms.auroraTime) sky.material.uniforms.auroraTime.value += dt;
    },
    barriers: groundOf(track, level.ride),
    /** Lumen valo ja varjot jäljille (snowWake.js) ja kelkan paikka taipuville kepeille. */
    snow: fell?.userData.snow ?? null,
    rider: fell?.userData.rider ?? null,
    /** Motocrossradan maa, jonka sävyisiä pyörän jäljet ovat (dirtWake.js). */
    earth: moto?.userData.earth ?? null,
    /** Surffikentän meri ja aalto laudan vanalle ja pärskeille (surfWake.js). */
    surf: surf?.userData.water ?? null,
    // Auto lähtee oikealta kaistalta tien suuntaan ja lauta aallon seinämältä
    start: surf?.userData.start ?? {
      x: position.x + right.x * LANE,
      y: position.y,
      z: position.z + right.z * LANE,
      heading: Math.atan2(-tangent.x, -tangent.z),
    },
    dispose() {
      city?.dispose();
      scenery.userData.canopy?.dispose();
      sunShade?.dispose();
      scenery.userData.dispose?.();
      sky.material.uniforms.auroraMap?.value.dispose();
      object.traverse((part) => {
        part.geometry?.dispose();
        part.material?.map?.dispose();
        part.material?.alphaMap?.dispose();
        part.material?.dispose();
        if (part.isInstancedMesh) part.dispose();
      });
    },
  };
}
