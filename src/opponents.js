import * as THREE from 'three';
import { createBarriers } from './barriers.js';
import { unpackCar } from './carState.js';
import { handlingOf } from './cars.js';
import { createOtherCar } from './otherCar.js';
import { createRemoteCar } from './remoteCar.js';
import { createSmoke } from './smoke.js';
import { HANDLING } from './vehicle.js';

const BODY = [0.55, 1]; // oman auton päällä: osuus auton mitoista, jossa toinen auto on näkymätön ja kokonaan näkyvissä
const SIZE = { across: 1.9, along: 4.6 }; // m
const SIGHT = [0.9, 1.9]; // m kameran ja oman auton välisestä linjasta
const DECK = 3; // m; toisessa kerroksessa ajava ei ole tiellä
const FADE = 2.5; // 1/s; yhteyden kadottanut auto häipyy
const SMOKE_SHARE = 0.6;
const SMOKE_REACH = 140; // m; kauempana savua ei erota

const smooth = (value, [from, to]) => {
  const part = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** Toisen auton peitto 0…1: se ei saa peittää omaa autoa eikä näkymää. place on toinen auto, eye kameran paikka. */
export function opponentOpacity(place, vehicle, eye) {
  if (Math.abs(place.y - vehicle.y) > DECK) return 1;
  const [dx, dz] = [place.x - vehicle.x, place.z - vehicle.z];
  const [sin, cos] = [Math.sin(vehicle.heading), Math.cos(vehicle.heading)];
  const body = Math.hypot((dx * cos - dz * sin) / SIZE.across, (dx * sin + dz * cos) / SIZE.along);
  const [ex, ez] = [eye.x - vehicle.x, eye.z - vehicle.z];
  const along = Math.min(Math.max((dx * ex + dz * ez) / Math.max(ex * ex + ez * ez, 1e-6), 0), 1);
  return smooth(body, BODY) * smooth(Math.hypot(dx - ex * along, dz - ez * along), SIGHT);
}

/** Muiden pelaajien autot savuineen. Ne vain näkyvät: ne eivät törmää eivätkä kuulu. */
export function createOpponents(models, lampUniforms) {
  const object = new THREE.Group();
  const slots = new Map(); // paikka huoneessa → auto; samat autot käyvät ajosta toiseen
  let theme = null;
  let day = false;
  let racing = [];

  function slotOf(seat) {
    if (!slots.has(seat)) {
      const car = createOtherCar(models, { fades: true });
      const smoke = createSmoke(lampUniforms, SMOKE_SHARE);
      car.setDaylight(day);
      if (theme) smoke.setTheme(...theme);
      object.add(car.object, smoke.object);
      slots.set(seat, { car, smoke, id: null });
    }
    return slots.get(seat);
  }
  function clear() {
    for (const { car, smoke } of slots.values()) {
      car.hide();
      smoke.clear();
    }
  }

  return {
    object,
    /** Lataa autot valmiiksi jo huoneessa. players: { seat, car }. */
    prepare(players) {
      for (const { seat, car: id } of players) {
        const slot = slotOf(seat);
        if (slot.id === id) continue;
        slot.id = id;
        slot.car.show(id).catch(() => {
          if (slot.id === id) slot.id = null; // seuraava muutos yrittää uudelleen
        });
      }
    },
    /** Ajo alkaa. drivers: { seat, car, place }, ja track on kentän rata. */
    begin(drivers, track) {
      this.prepare(drivers);
      clear();
      racing = drivers.map(({ seat, car, place }) => ({
        ...slotOf(seat), seat, strength: 1, barriers: createBarriers(track.samples, track.room),
        remote: createRemoteCar(place, { ...HANDLING, ...handlingOf(car) }),
      }));
    },
    /** Pelaajan seat lähettämä tila hetkellä time (s lähdöstä). */
    receive(seat, text, time) {
      racing.find((driver) => driver.seat === seat)?.remote.push(unpackCar(text), time);
    },
    end() {
      racing = [];
      clear();
    },
    /** Kutsutaan joka kuvassa kameran jälkeen. isHere(seat) kertoo, onko pelaaja yhä mukana. */
    update(time, dt, vehicle, camera, shadeAt, isHere) {
      for (const driver of racing) {
        const { remote, car, smoke, barriers } = driver;
        const fresh = remote.update(time, dt) && isHere(driver.seat);
        driver.strength = Math.min(Math.max(driver.strength + (fresh ? FADE : -FADE) * dt, 0), 1);
        const place = remote.vehicle;
        car.update(place, { braking: remote.braking, opacity: driver.strength * opponentOpacity(place, vehicle, camera.position) });
        const near = Math.hypot(place.x - camera.position.x, place.z - camera.position.z) < SMOKE_REACH;
        smoke.object.visible = near;
        if (!near) smoke.clear();
        else {
          barriers.follow(place);
          smoke.update(place, dt, camera, car.tailLights(), barriers.roughAt, shadeAt(place).shade);
        }
      }
    },
    /** Kentän valot ja savun väri; smokeTheme ovat smoke.setTheme-kutsun arvot. */
    setTheme(daylight, smokeTheme) {
      day = daylight;
      theme = smokeTheme;
      for (const { car, smoke } of slots.values()) {
        car.setDaylight(day);
        smoke.setTheme(...theme);
      }
    },
    /** Piilottaa autot ympäristökuvien ajaksi. */
    setVisible(visible) {
      object.visible = visible;
    },
  };
}
