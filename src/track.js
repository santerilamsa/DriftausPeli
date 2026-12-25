import { createAirportRoom } from './airportRoom.js';
import { COAST_ROOM } from './coastRoom.js';
import { createCircuitRoom } from './circuitRoom.js';
import { createDesertRoom } from './desertRoom.js';
import { ICE_ROOM } from './iceRoom.js';
import { FELL_ROOM } from './fellRoom.js';
import { layOnFell } from './fellShape.js';
import { MOTO_ROOM } from './motoRoom.js';
import { layOnMoto } from './motoShape.js';
import { createParkingRoom } from './parkingRoom.js';
import { createQuarryRoom } from './quarryRoom.js';
import { createTrack } from './road.js';
import { ROAD_ROOM } from './room.js';
import { SURF_ROOM } from './surfRoom.js';
import { createVillageRoom } from './villageRoom.js';

/** Kentän rata: näytepisteet korkeuksineen, pituus ja ajettava tila (room). */
export function trackOf({ points, heights, easing, circuit, ice, parking, coast, quarry, desert, village, airport, fell, moto, surf }) {
  const track = createTrack(points, heights, easing);
  if (fell) layOnFell(track); // korkeudet tulevat tunturin muodosta ja hyppyreistä
  if (moto) layOnMoto(track);
  return { ...track, room: surf ? SURF_ROOM : fell ? FELL_ROOM : moto ? MOTO_ROOM : circuit ? createCircuitRoom(track, circuit) : parking ? createParkingRoom(track) : ice ? ICE_ROOM : coast ? COAST_ROOM : quarry ? createQuarryRoom(track) : desert ? createDesertRoom(track) : village ? createVillageRoom(track) : airport ? createAirportRoom(track) : ROAD_ROOM };
}
