import { createCircuitRoom } from './circuitRoom.js';
import { createTrack } from './road.js';
import { ROAD_ROOM } from './room.js';

/** Kentän rata: näytepisteet korkeuksineen, pituus ja ajettava tila (room). */
export function trackOf({ points, heights, circuit }) {
  const track = createTrack(points, heights);
  return { ...track, room: circuit ? createCircuitRoom(track, circuit) : ROAD_ROOM };
}
