import * as THREE from 'three';
import { createSky } from './atmosphere.js';
import { createBarriers } from './barriers.js';
import { createCircuit, createFlatGround } from './circuit.js';
import { findRacingLine, planCircuit } from './circuitPlan.js';
import { createCity } from './city.js';
import { createFinishLine } from './finishLine.js';
import { createForest } from './forest.js';
import { createHarbour } from './harbour.js';
import { createLake } from './lake.js';
import { createLamps } from './lamps.js';
import { createMountain } from './mountain.js';
import { planMountain } from './mountainPlan.js';
import { createRandom } from './random.js';
import { createGround, createRoad } from './road.js';
import { createSnowfall } from './snowfall.js';
import { createHeightField, createTerrainTiles } from './terrain.js';
import { trackOf } from './track.js';

const LANE = 2.6; // oikean kaistan keskikohta

/** Rakentaa kentän: tien, maiseman, valot ja reunat. */
export function createWorld(level, surfaces) {
  const { theme } = level;
  const track = trackOf(level);
  const racing = theme.scenery === 'circuit';
  const plan = racing ? planCircuit(track, createRandom(9), theme) : null;
  const mountain = theme.scenery === 'mountain' ? planMountain(track) : null;
  const lamps = createLamps(track, theme.lamps, theme.tunnel, theme.lampStyle, (plan ?? mountain)?.lamps);
  const snowy = theme.scenery === 'winter';
  const wooded = theme.scenery === 'forest' || snowy;
  const heightAt = wooded ? createHeightField(track.samples, theme.lakes) : null;
  const terrain = heightAt ? createTerrainTiles(track.samples, heightAt) : racing ? createFlatGround(theme.lakes) : null;
  const city = theme.scenery === 'city' ? createCity(track, surfaces, theme) : null;
  const racingLine = racing ? findRacingLine(track) : null;
  const scenery = city?.object
    ?? (racing ? createCircuit(track, plan, surfaces, racingLine, theme) : null)
    ?? (mountain ? createMountain(track, surfaces, theme, mountain) : null)
    ?? (wooded ? createForest(track, heightAt, surfaces, theme, snowy) : createHarbour(track, surfaces, theme));
  const snowfall = snowy ? createSnowfall() : null;
  const object = new THREE.Group();
  const sky = createSky(theme, surfaces.noise);
  const lakes = (theme.lakes ?? []).map((lake) => createLake(lake, sky.material.uniforms, surfaces.noise, snowy ? 1 : 0));
  for (const lake of lakes) object.add(lake.object);
  object.add(
    sky, ...(mountain ? [] : [createGround(surfaces, theme.ground, terrain)]), createRoad(track, surfaces, { ...theme.road, racingLine }, theme.ground),
    scenery, createFinishLine(track), lamps.object,
  );
  if (snowfall) object.add(snowfall.object);
  // Maisema pysyy paikallaan, joten kappaleiden paikat lasketaan vain kerran.
  object.updateMatrixWorld(true);
  object.traverse((part) => {
    part.matrixAutoUpdate = false;
  });

  const { position, right, tangent } = track.samples[0];
  return {
    object,
    track,
    lamps,
    updateWeather(dt) {
      snowfall?.update(dt);
      city?.update(dt);
      for (const lake of lakes) lake.update(dt);
    },
    barriers: createBarriers(track.samples, track.room),
    // Auto lähtee oikealta kaistalta tien suuntaan
    start: {
      x: position.x + right.x * LANE,
      y: position.y,
      z: position.z + right.z * LANE,
      heading: Math.atan2(-tangent.x, -tangent.z),
    },
    dispose() {
      city?.dispose();
      object.traverse((part) => {
        part.geometry?.dispose();
        part.material?.map?.dispose();
        part.material?.dispose();
        if (part.isInstancedMesh) part.dispose();
      });
    },
  };
}
