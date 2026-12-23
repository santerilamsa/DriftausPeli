import { HANDLING } from './vehicle.js';

/**
 * Valittavat autot. Mallit tehdään skriptillä tools/blender/car.py, ja id on mallitiedoston nimi.
 * handling kertoo, missä auton ajettavuus poikkeaa perusarvoista (HANDLING tiedostossa vehicle.js).
 */
export const CARS = [
  {
    id: 'viima',
    name: 'Nissan Skyline GT-R',
    description: 'R34-katucoupé',
    color: '#b9c0cb',
    // Tasapainoinen ja nopea: pitää hyvin ja oikenee varmasti.
    handling: { engine: 8.8, topSpeed: 52, frontGrip: 5.5, rearGrip: 6.2, recovery: 3.6, angle: 0.7 },
  },
  {
    id: 'varjo',
    name: 'Mazda RX-7',
    description: 'Matala leveäkorinen',
    color: '#5d6673',
    // Matala ja jäykkä: terävä ohjaus ja paljon pitoa, mutta turbo herää viiveellä.
    handling: {
      engine: 9.2, topSpeed: 51, response: 3.2, brake: 13, frontGrip: 5.9, rearGrip: 6.4, yawInertia: 1.65, steering: 1.15,
      weight: 0.7, suspension: 2.4, damping: 0.8, lean: 0.6, powerSlide: 0.44, recovery: 4.2, angle: 0.66,
    },
  },
  {
    id: 'supra',
    name: 'Toyota Supra',
    description: '90-luvun turbocoupé',
    color: '#b3171a',
    // Iso turbo: teho tulee viiveellä mutta vie pisimmälle, ja syvä luisu on pitkä ja rauhallinen.
    handling: {
      engine: 9.8, topSpeed: 52, response: 2.4, brake: 11.5, frontGrip: 5.8, rearGrip: 6.2, yawInertia: 2.2, steering: 0.95,
      weight: 0.9, suspension: 1.5, damping: 0.6, lean: 1.1, breakaway: 0.72, powerSlide: 0.47, recovery: 1.8, angle: 0.84,
    },
  },
  {
    id: 'bmw',
    name: 'BMW 2002 Turbo',
    description: '70-luvun pikkuturbo',
    color: '#e9e8e3',
    // Kevyt ja lyhyt: kääntyy herkästi, kallistelee, ja perä irtoaa helposti. Turbo nukkuu pitkään ja potkaisee sitten,
    // joten luisu pysyy yllä vain kaasulla. Suorilla isommat autot menevät ohi.
    handling: {
      engine: 9.4, topSpeed: 47, response: 2.1, boost: 2.4, brake: 11.5, frontGrip: 5.7, rearGrip: 5.7, yawInertia: 1.55, steering: 1.12,
      weight: 1.15, suspension: 1.4, damping: 0.5, lean: 1.35, breakaway: 0.78, powerSlide: 0.46, recovery: 5.2, angle: 0.75,
    },
  },
];

/** Auto id:n mukaan. Vanhassa valinnassa voi olla auto, jota pelissä ei enää ole: silloin käytetään oletusautoa. */
export const carOf = (id) => CARS.find((car) => car.id === id) ?? CARS[0];

/** Auton ajettavuus. grip on kentän pinta: kertoimet ajettavuuden arvoille, esimerkiksi { frontGrip: 0.6 } jäällä. */
export function handlingOf(id, grip = null) {
  const { handling } = carOf(id);
  if (!grip) return handling;
  const full = { ...HANDLING, ...handling };
  return { ...full, ...Object.fromEntries(Object.entries(grip).map(([key, factor]) => [key, full[key] * factor])) };
}
