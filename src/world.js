import * as THREE from 'three';
import { createSky } from './atmosphere.js';
import { createBarriers } from './barriers.js';
import { createFinishLine } from './finishLine.js';
import { createForest } from './forest.js';
import { createLamps } from './lamps.js';
import { RAIL_OFFSET, createGround, createRoad, createTrack } from './road.js';

const LANE = 2.6; // oikean kaistan keskikohta

/** Rakentaa kentän: tien, maiseman, valot ja kaiteet. */
export function createWorld(level, surfaces) {
  const track = createTrack(level.points);
  const lamps = createLamps(track);
  const object = new THREE.Group();
  object.add(
    createSky(), createGround(surfaces), createRoad(track, surfaces), createForest(track), createFinishLine(track), lamps.object,
  );

  const { position, right, tangent } = track.samples[0];
  return {
    object,
    track,
    lamps,
    barriers: createBarriers(track.samples, RAIL_OFFSET),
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
