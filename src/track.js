import { createCircuitRoom } from './circuitRoom.js';
import { createTrack } from './road.js';
import { ROAD_ROOM } from './room.js';

/** Kentän rata: näytepisteet, pituus ja ajettava tila (room). */
export function trackOf({ points, circuit }) {
  const track = createTrack(points);
  return { ...track, room: circuit ? createCircuitRoom(track, circuit) : ROAD_ROOM };
}
