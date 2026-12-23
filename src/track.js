import { createCircuitRoom } from './circuitRoom.js';
import { ICE_ROOM } from './iceRoom.js';
import { createTrack } from './road.js';
import { ROAD_ROOM } from './room.js';

/** Kentän rata: näytepisteet korkeuksineen, pituus ja ajettava tila (room). */
export function trackOf({ points, heights, circuit, ice }) {
  const track = createTrack(points, heights);
  return { ...track, room: circuit ? createCircuitRoom(track, circuit) : ice ? ICE_ROOM : ROAD_ROOM };
}
