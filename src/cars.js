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
    id: 'kulma',
    name: 'Toyota Corolla AE86',
    description: '80-luvun viistoperä',
    color: '#c42a22',
    // Kevyt ja ketterä: vähän tehoa, mutta kääntyy ja vaihtaa puolta herkästi.
    handling: {
      engine: 6.9, topSpeed: 43, response: 8, frontGrip: 5.2, rearGrip: 5.4, yawInertia: 1.5, steering: 1.25,
      weight: 1.1, suspension: 1.9, damping: 0.5, lean: 1.25, breakaway: 0.7, powerSlide: 0.38, recovery: 3.4, angle: 0.72,
    },
  },
  {
    id: 'jyry',
    name: 'Ford Mustang',
    description: 'Leveä V8',
    color: '#e07b16',
    // Raaka V8: kaasu irrottaa perän heti, ja luisu on syvä.
    handling: {
      engine: 9.7, topSpeed: 50, response: 12, brake: 11, frontGrip: 5.4, rearGrip: 6, yawInertia: 1.95,
      weight: 1.1, suspension: 1.5, damping: 0.5, lean: 1.15, breakaway: 0.76, powerSlide: 0.48, recovery: 2.8, angle: 0.8,
    },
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
    id: 'karhu',
    name: 'Volvo 740',
    description: 'Kulmikas farmari',
    color: '#a5a5a9',
    // Raskas ja pehmeä: paino heilahtaa hitaasti, ja pitkä luisu pysyy rauhallisena.
    handling: {
      engine: 7.6, topSpeed: 46, response: 5, brake: 10.5, frontGrip: 5.2, rearGrip: 5.9, yawInertia: 2.35, steering: 0.92,
      weight: 1.45, suspension: 1.2, damping: 0.45, lean: 1.5, breakaway: 0.7, powerSlide: 0.42, recovery: 2.1, angle: 0.68,
    },
  },
];

export const handlingOf = (id) => CARS.find((car) => car.id === id).handling;
