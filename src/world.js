import * as THREE from 'three';
import { createSky } from './atmosphere.js';
import { createBarriers } from './barriers.js';
import { createFinishLine } from './finishLine.js';
import { createForest } from './forest.js';
import { createHarbour } from './harbour.js';
import { createLamps } from './lamps.js';
import { createGround, createRoad, createTrack } from './road.js';
import { createSnowfall } from './snowfall.js';
import { createHeightField, createTerrainGeometry } from './terrain.js';

const LANE = 2.6; // oikean kaistan keskikohta

/** Rakentaa kentän: tien, maiseman, valot ja reunat. */
export function createWorld({ points, theme }, surfaces) {
  const track = createTrack(points);
  const lamps = createLamps(track, theme.lamps);
  const snowy = theme.scenery === 'winter';
  const heightAt = theme.scenery === 'harbour' ? null : createHeightField(track.samples);
  const terrain = heightAt && createTerrainGeometry(track.samples, heightAt);
  const scenery = theme.scenery === 'harbour'
    ? createHarbour(track, surfaces, theme.ground.eastEdge)
    : createForest(track, heightAt, snowy);
  const snowfall = snowy ? createSnowfall() : null;
  const object = new THREE.Group();
  object.add(
    createSky(theme), createGround(surfaces, { ...theme.ground, snowy }, terrain), createRoad(track, surfaces, theme.road),
    scenery, createFinishLine(track), lamps.object,
  );
  if (snowfall) object.add(snowfall.object);

  const { position, right, tangent } = track.samples[0];
  return {
    object,
    track,
    lamps,
    updateWeather: (dt) => snowfall?.update(dt),
    barriers: createBarriers(track.samples),
    // Auto lähtee oikealta kaistalta tien suuntaan
    start: {
      x: position.x + right.x * LANE,
      z: position.z + right.z * LANE,
      heading: Math.atan2(-tangent.x, -tangent.z),
    },
    dispose() {
      object.traverse((part) => {
        part.geometry?.dispose();
        part.material?.map?.dispose();
        part.material?.dispose();
        if (part.isInstancedMesh) part.dispose();
      });
    },
  };
}
