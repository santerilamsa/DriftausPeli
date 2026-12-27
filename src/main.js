import * as THREE from 'three';
import './vignette.css';
import { createAccount } from './account.js';
import { installHeightFog } from './atmosphere.js';
import { createCar } from './car.js';
import { createCarModels } from './carModels.js';
import { CARS, carOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { readCloudConfig } from './cloudConfig.js';
import { createControls } from './controls.js';
import { createDaylight } from './daylight.js';
import { setDetail } from './detail.js';
import { atTime, createTimeChoice } from './daytime.js';
import { createDirectionChoice, drivenTrack, hasDirections, inDirection, startOf } from './direction.js';
import { guardFrames } from './frameGuard.js';
import { createGuest } from './guest.js';
import { createHeadlights } from './headlights.js';
import { createHud } from './hud.js';
import { createTouchControls } from './touchControls.js';
import { createTrickKeys } from './trickKeys.js';
import { createTurnWatch, goLandscape, isHandheld } from './landscape.js';
import { createLampLighting } from './lampLight.js';
import { LEVELS } from './levels.js';
import { createLoader } from './loader.js';
import { createMenu } from './menu.js';
import { createMultiplayer } from './multiplayer.js';
import { createOpponents } from './opponents.js';
import { createPebbles } from './pebbles.js';
import { createProgress } from './progress.js';
import { qualityOf } from './quality.js';
import { createRace } from './race.js';
import { resultOf } from './results.js';
import { createPlayback, createRecorder } from './recording.js';
import { createReplay, createReplayHint } from './replay.js';
import { createResolutionControl } from './resolution.js';
import { aboutRide, driverOf, rideOf } from './rides.js';
import { createRivalBikes } from './rivalBikes.js';
import { RIVALS, createRivals } from './rivals.js';
import { createSettings } from './settings.js';
import { createSkidMarks } from './skidMarks.js';
import { createSmoke } from './smoke.js';
import { createSound } from './sound.js';
import { createSpeedBlur } from './speedBlur.js';
import { createStartCount } from './startCount.js';
import { startGrid } from './startGrid.js';
import { createSurroundings } from './surroundings.js';
import { createAsphaltTexture, createLitterTexture, createNoiseTexture, createWearTexture } from './textures.js';
import { installToneMapping } from './toneMapping.js';
import { createWake } from './wakes.js';
import { MAX_REFLECTIONS, createWetSurfaces } from './wetSurface.js';
import { createWorld } from './world.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const settings = createSettings();
const handheld = isHandheld();
const quality = () => qualityOf(settings.get().graphics, handheld);
let adjustResolution;
/** Pelaajan valitsema tarkkuus ja yksityiskohtien piirtoetäisyys. */
function applyQuality() {
  const display = window.devicePixelRatio;
  adjustResolution = createResolutionControl(display, (scale) => renderer.setPixelRatio(scale), quality().limits(display));
  setDetail(quality().detail);
}
applyQuality();
renderer.shadowMap.enabled = true;
renderer.debug.checkShaderErrors = import.meta.env.DEV; // tarkistus pysäyttäisi pelin jokaisen varjostimen kohdalla
installToneMapping(renderer);
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
installHeightFog(scene);
const ambient = new THREE.HemisphereLight();
scene.add(ambient);

const noise = createNoiseTexture();
const surfaces = createWetSurfaces(noise, createAsphaltTexture(), createWearTexture(), createLitterTexture());
const headlights = createHeadlights();
const lampLighting = createLampLighting(headlights.uniforms);
const timeChoice = createTimeChoice();
let roomTime = null; // moninpelissä huoneen luojan valinta, joka ei muuta pelaajan omaa
const currentTime = () => roomTime ?? timeChoice.get();
const directionChoice = createDirectionChoice();
let level = LEVELS[0];
/** Kenttä siihen suuntaan, johon sitä ajetaan. Moninpelissä kaikki ajavat tavalliseen suuntaan. */
const drivenLevel = () => (roomTime === null ? inDirection(level, directionChoice.get()) : level);
let world = createWorld(atTime(level, currentTime()), surfaces);
let carId = CARS[0].id;
let driver = driverOf(level, carId); // kentän oma ajoneuvo tai pelaajan auto
let course = drivenTrack(drivenLevel(), world.track); // rata siihen suuntaan, johon ajetaan
const startPlace = () => (course === world.track ? world.start : startOf(course));
let vehicle = driver.create(startPlace());
let race = createRace(course, driver.ride ?? undefined);
scene.add(world.object);
const surroundings = createSurroundings(renderer, scene);
surfaces.setMirror(surroundings.uniforms);
const carModels = createCarModels(renderer, noise, surroundings, lampLighting.apply);
const car = createCar(carModels);
await car.show(driver.id);
let shownCar = driver.id; // viimeisin auto, jonka malli on ladattu
scene.add(car.object);

// Kuun tai auringon valo, joka piirtää auton varjon
const MOON = { from: [12, 22, 8], color: 0x9db8e8, softness: 1 };
const moon = new THREE.DirectionalLight();
const moonOffset = new THREE.Vector3();
moon.target = car.object;
moon.castShadow = quality().shadow;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 50 });
moon.shadow.normalBias = 0.03;
scene.add(moon);

const skidMarks = createSkidMarks();
const smoke = createSmoke(lampLighting.uniforms);
const pebbles = createPebbles();
const wakes = new Map(); // muiden ajoneuvojen kuin autojen jäljet, tehdään vasta niiden kentällä
let wake = null; // nykyisen ajoneuvon jäljet, autolla null
let opponents = null; // muiden pelaajien autot, tehdään vasta moninpelissä
let rivals = null; // crossin vastustajat (rivals.js) tai null
let rivalBikes = null; // niiden pyörät, tehdään vasta crossissa
let rivalReplays = [];
const rivalRecorders = [];
let smokeTheme;
scene.add(skidMarks.object, smoke.object, pebbles.object);

const daylight = createDaylight(surroundings.setPaint, (exposure) => {
  renderer.toneMappingExposure = exposure;
});

const chase = createChaseCamera();
chase.setView(driver.ride?.camera);
const { camera } = chase;

/** Kentän sumu ja valaistus kaikkeen, mikä säilyy kentän vaihtuessa. */
function applyTheme(theme) {
  const { fog, haze = 1, ambient: light, moonlight, moon: moonStyle = MOON, sun, lamps, lampPower, lampStyle, smokeShade, snowCloud, skidMarks: marks, view, dust = null, pebbles: stones = null } = theme;
  // Päivällä valot palavat vain tunnelissa, joten muualta jää pois niiden ja ajovalojen laskenta.
  const { burning, positions } = world.lamps;
  lampLighting.setLamps(burning.length ? burning : positions, burning.length ? lamps : 0x000000, lampPower, lampStyle === 'flood' || Boolean(world.lamps.heightAt ?? world.lamps.above), world.lamps.age);
  lampLighting.uniforms.lampAbove.value = world.lamps.above ?? 0;
  for (const part of world.day ? world.indoors : [world.object]) lampLighting.apply(part);
  scene.fog.color.set(fog);
  scene.fog.density = haze;
  surfaces.setSky(fog);
  chase.setReach(view);
  smokeTheme = [fog, light, haze, smokeShade, snowCloud, dust, sun];
  smoke.setTheme(...smokeTheme);
  opponents?.setTheme(world.day, smokeTheme);
  skidMarks.setStyle(marks);
  pebbles.setStyle(stones);
  // Irtomaan urat ja lentävät kivet saavat saman valon kuin maa.
  if (marks?.rut && !world.day) lampLighting.apply(skidMarks.object);
  if (stones !== null && !world.day) lampLighting.apply(pebbles.object);
  if (driver.ride && !wakes.has(driver.id)) wakes.set(driver.id, createWake(driver.id, headlights.uniforms));
  wake = wakes.get(driver.id) ?? null;
  for (const other of wakes.values()) scene.remove(other.object);
  if (wake) {
    wake.begin(world, theme, lampLighting.apply);
    scene.add(wake.object);
  }
  ambient.color.set(light.sky);
  ambient.groundColor.set(light.ground);
  ambient.intensity = light.intensity;
  const { from, color, softness } = sun ?? moonStyle;
  moon.color.set(color);
  moon.intensity = sun?.light ?? moonlight;
  moon.shadow.radius = softness;
  moonOffset.fromArray(from);
  headlights.setOn(!world.day);
  carModels.setDaylight(world.day);
  car.setDaylight(world.day);
  surroundings.setDaylight(world.day);
  surroundings.begin(world.track);
  daylight.update(world.shadeAt(vehicle), Infinity);
}
applyTheme(atTime(level, currentTime()).theme);

const speedBlur = createSpeedBlur(renderer);

const sound = createSound();
sound.setVolumes(settings.get());
sound.setTrack(world.track, level);
let engine = driver.createEngine();

const REPLAY_TAIL = 3; // s; uusinta näyttää vielä jarrutuksen maalin jälkeen
const RIVAL_MEMORY = 300; // s; tätä pidemmän ajon uusinnassa ei ole vastustajia
const recorder = createRecorder();
const replayHint = createReplayHint();
let replay = null; // käynnissä oleva uusinta; oikea auto odottaa sen ajan paikallaan

/** Kuvaa auton heijastuksiin puuttuvat ympäristöt ilman autoa ja sen savua. */
function captureSurroundings(count) {
  surroundings.work((visible) => {
    car.setVisible(visible);
    opponents?.setVisible(visible);
    if (rivalBikes) rivalBikes.object.visible = visible && Boolean(rivals) && mode !== 'menu';
    headlights.setOn(visible && !world.day);
    smoke.object.visible = skidMarks.object.visible = visible;
    pebbles.setVisible(visible);
    if (wake) wake.object.visible = visible;
  }, count);
}

const RESULT_DELAY = 600; // ms; ajossa painettu risti ei saa ohittaa tuloksia
let finishedAt = 0;
let previous = performance.now(); // edellisen kuvan hetki

/** Tila on 'menu', 'driving', 'paused', 'finished' tai 'replay'. */
let mode;

const LONGEST_COMPILE = 30000; // ms; sen jälkeen varjostimia odotetaan ensimmäisessä kuvassa
const SETTLE = 120; // ms; valinta ehtii näkyä, ja listaa selatessa rakennetaan vain viimeisin kenttä
let lost = false; // onko yhteys näytönohjaimeen poikki
let restored = false; // palautuiko yhteys juuri: heijastukset kuvataan ennen ensimmäistä kuvaa
let screen = null; // lataus- ja virhenäkymä (startScreen.js)
let hasPicture = false; // onko ensimmäinen kuva piirretty
let startWhenReady = false; // painettiinko Aja ennen kuin kenttä oli valmis
const retired = []; // puretaan vasta uuden valmistuttua, jotta kenttien yhteiset varjostimet säilyvät
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Kääntää kentän varjostimet rinnakkain taustalla. Ensimmäisessä kuvassa ne käännettäisiin yksitellen, ja peli seisoisi.
 * Ympäristökuvat tarvitsevat omat versionsa.
 */
async function compileShaders() {
  startCompile();
  await shadersReady();
}

function startCompile() {
  renderer.compile(scene, camera);
  surroundings.compile(world.object);
}

async function shadersReady() {
  const start = performance.now();
  while (!lost && performance.now() - start < LONGEST_COMPILE && !renderer.info.programs.every((program) => program.isReady())) await wait(16);
}

const loader = createLoader({ settle: () => wait(SETTLE), build: buildLevel, compile: compileShaders, onReady: reveal, onFail: levelFailed });

/** Tuo valmiin kentän näkyviin. */
function reveal() {
  for (const old of retired.splice(0)) old.dispose();
  previous = performance.now();
  if (restored) captureSurroundings(mode === 'menu' ? 1 : Infinity);
  restored = false;
  if (!lost) screen?.hide('lost');
  renderer.domElement.classList.remove('loading');
  menu.setLoading(false);
  online.setLoaded(level.id, currentTime());
  applyShadow(); // taso on voinut vaihtua latauksen aikana
  if (startWhenReady) play();
}

/** Kenttää ei saatu valmiiksi. Edellinen kuva jää taustalle, ja pelaaja valitsee, mitä tehdään. */
function levelFailed(error) {
  console.error(error);
  if (!hasPicture) return screen?.show('crash');
  screen?.hide('lost');
  renderer.domElement.classList.remove('loading');
  menu.setLoading(false);
  const wanted = startWhenReady;
  startWhenReady = false;
  const together = online.isOpen();
  menu.showProblem({
    title: 'Kenttä ei latautunut',
    text: together ? `${level.name} ei auennut. Yritä uudelleen, tai huoneen luoja voi valita toisen kentän.` : `${level.name} ei auennut. Yritä uudelleen tai valitse toinen kenttä.`,
    back: together ? 'Takaisin huoneeseen' : 'Valitse toinen kenttä',
    retry() {
      loadLevel();
      if (wanted) play();
    },
    leave: () => setMode(mode),
  });
}

function restart(place = null) {
  course = drivenTrack(drivenLevel(), world.track);
  driver = driverOf(level, carId);
  vehicle = driver.create(place ?? startPlace());
  race = createRace(course, driver.ride ?? undefined);
  engine = driver.createEngine();
  sound.setEngine(engine.spec);
  rivals = driver.ride?.rivals && settings.get().rivals ? createRivals(level, world.track) : null;
  if (!rivals) rivalBikes?.hide();
  beginRecording();
  showFrom(vehicle);
  chase.setView(driver.ride?.camera);
  chase.snap(vehicle);
}

function beginRecording() {
  recorder.begin({ level: level.id, car: driver.id, ...aboutRide(driver.ride) }, vehicle, engine);
  rivals?.riders.forEach(({ bike, engine: motor }, i) => {
    rivalRecorders[i] ??= createRecorder(RIVAL_MEMORY);
    rivalRecorders[i].begin({ level: level.id, car: driver.id, ...aboutRide(driver.ride) }, bike, motor);
  });
}

/** Näkymä alkaa puhtaana uudesta paikasta: vanhat jäljet ja savut poistuvat. */
function showFrom(place) {
  world.barriers.reset();
  skidMarks.clear();
  smoke.clear();
  pebbles.clear();
  wake?.clear();
  daylight.update(world.shadeAt(place), Infinity);
}

// Kameran linssin tummuvat reunat
const vignette = document.createElement('div');
vignette.className = 'vignette';
document.body.append(vignette);
const hud = createHud();
const trickKeys = createTrickKeys();
// Maalin jälkeen auto jarruttaa vielä pysähdyksiin tulosten takana.
// Moninpelissä tauko ei pysäytä muita, joten oma auto jarruttaa tauonkin ajan.
const isRacing = () => mode === 'driving' || (mode === 'paused' && online.racing());
const isMoving = () => isRacing() || mode === 'finished' || mode === 'replay';

function setMode(next) {
  mode = next;
  if (mode === 'menu' && shownCar !== driver.id) showCar();
  controls.setEnabled(mode === 'driving');
  sound.setPlaying(isMoving());
  hud.setVisible(mode === 'driving', world.day);
  showKeys();
  menu.setTurn(false);
  const together = online.isOpen();
  menu.show({ menu: together ? 'room' : 'main', paused: 'pause', finished: together ? 'room' : 'result', driving: null, replay: null }[mode], {
    level: level.id, car: carId, time: timeChoice.get(), direction: directionChoice.get(), gamepad: controls.usingPad(), online: online.racing(),
  });
}

/** Kosketusohjauksen painikkeet tai temppunapit, sen mukaan millä ajetaan. */
function showKeys() {
  const touch = controls.usingTouch();
  touchControls.setVisible(mode === 'driving' && touch, driver.ride, world.day);
  trickKeys.setVisible(mode === 'driving' && !touch, driver.ride, world.day);
}

let shownTouch = null;
/** Ohjaustavan ja puhelimen asennon muutokset, kerran kuvassa. */
function followDevice() {
  const touch = controls.usingTouch();
  if (touch !== shownTouch) {
    shownTouch = touch;
    menu.setTouch(touch);
    showKeys();
  }
  const turn = watchTurn(mode);
  if (turn) {
    setMode(turn === 'pause' ? 'paused' : 'driving');
    menu.setTurn(turn === 'pause');
  }
  touchControls.draw();
}

function selectLevel(id) {
  if (id === level.id) return;
  level = LEVELS.find((candidate) => candidate.id === id);
  loadLevel();
}

function selectTime(time) {
  if (time === timeChoice.get()) return;
  timeChoice.set(time);
  if (level.day) loadLevel();
}

/** Maisema on molempiin suuntiin sama, joten vain auto siirtyy lähtöön. */
function selectDirection(direction) {
  directionChoice.set(direction);
  if (hasDirections(level) && loader.ready) restart();
}

/** Huoneen luojan valitsema kenttä. */
function showTrack(id, time) {
  const [oldLevel, oldTime] = [level, currentTime()];
  level = LEVELS.find((candidate) => candidate.id === id);
  roomTime = time;
  menu.selectLevel(id);
  if (level !== oldLevel || time !== oldTime) loadLevel();
  else if (loader.ready) online.setLoaded(id, time);
}

function loadLevel() {
  startWhenReady = false;
  renderer.domElement.classList.add('loading');
  menu.setLoading(false);
  if (menu.hasProblem()) setMode(mode);
  loader.load();
}

async function buildLevel() {
  const timed = atTime(level, currentTime());
  const next = createWorld(timed, surfaces); // jos tämä kaatuu, vanha kenttä jää paikalleen
  scene.remove(world.object);
  retired.push(world);
  world = next;
  moon.castShadow = quality().shadow;
  scene.add(world.object);
  driver = driverOf(level, carId);
  applyTheme(timed.theme);
  sound.setTrack(world.track, level);
  restart();
  // Ajoneuvolajin vaihtuessa kenttä on valmis vasta, kun myös uusi malli on ladattu.
  const { id } = driver;
  if (driver.ride?.rivals && settings.get().rivals) await loadRivals(id);
  if (shownCar === id || (!driver.ride && !rideOf(shownCar))) return;
  await car.show(id);
  shownCar = id;
}

/** Vastustajien pyörät. Ilman niitä kentällä voi silti ajaa. */
async function loadRivals(id) {
  if (!rivalBikes) {
    rivalBikes = createRivalBikes(carModels, id);
    scene.add(rivalBikes.object);
  }
  try {
    await rivalBikes.load(RIVALS.map(({ paint }) => paint));
  } catch (error) {
    console.error(error);
  }
}

/** Näyttää valitun auton. Vanha auto näkyy, kunnes uusi on ladattu tai jos lataus ei onnistu. */
async function showCar() {
  const { id } = driver;
  try {
    await car.show(id);
    if (id === driver.id) shownCar = id;
  } catch (error) {
    console.error(error);
    if (id !== driver.id || mode !== 'menu' || driver.ride) return; // valikkoon palatessa yritetään uudelleen
    menu.showProblem({
      title: 'Auto ei latautunut',
      text: `${carOf(id).name} ei auennut. Tarkista verkkoyhteys ja yritä uudelleen tai valitse toinen auto.`,
      back: 'Valitse toinen auto',
      retry: () => setMode(mode),
      leave() {
        selectCar(shownCar);
        setMode(mode);
      },
    });
  }
}

function selectCar(id) {
  carId = carOf(id).id;
  driver = driverOf(level, carId);
  showCar();
  online.setCar(carId);
}

/** Varjon vaihto tarvitsee uudet varjostimet. Peli jatkuu vanhoilla, kunnes ne ovat valmiit. */
async function applyShadow() {
  const { shadow } = quality();
  if (moon.castShadow === shadow || !loader.ready || lost) return; // kesken latauksen varjo vaihtuu, kun kenttä on valmis
  moon.castShadow = shadow;
  startCompile();
  moon.castShadow = !shadow;
  await shadersReady();
  if (quality().shadow === shadow) moon.castShadow = shadow;
}

function applySettings({ rivals: wanted, graphics, volume, engine: motor, effects, keys, rumble, deadZone }) {
  if (graphics) {
    applyQuality();
    applyShadow();
  }
  if (wanted && driver.ride?.rivals) loadRivals(driver.id);
  if ([volume, motor, effects].some((value) => value !== undefined)) sound.setVolumes(settings.get());
  if (keys || rumble !== undefined || deadZone !== undefined) controls.configure(settings.get());
}

function finish() {
  recorder.finish();
  if (rivals) rivalRecorders.forEach((other) => other.finish());
  const result = resultOf(level, race);
  const isRecord = progress.finishLap(drivenLevel(), result, driver.ride ? '' : carId);
  if (online.racing()) online.finish(result, isRecord);
  menu.setResult(drivenLevel(), race, isRecord, recorder.fits(), rivals && { place: rivals.place(), of: rivals.riders.length + 1 });
  account.sync();
  endRun();
}

function endRun() {
  startCount.hide();
  finishedAt = performance.now();
  setMode('finished');
}

/** Uusinta vain näyttää tallenteen. Pisteet, ennätykset ja oikea auto pysyvät sellaisina kuin ne maalissa olivat. */
function startReplay() {
  const recording = mode === 'finished' ? recorder.take() : null;
  if (!recording) return;
  replay = createReplay(recording, { track: course, level, camera, handling: vehicle.handling, spec: engine.spec });
  rivalReplays = rivals ? rivalRecorders.map((other) => other.take()).filter(Boolean).map((taken) => createPlayback(taken, vehicle.handling)) : [];
  showFrom(replay.vehicle);
  setMode('replay');
  replayHint.show(controls.usingPad(), controls.usingTouch());
  previous = performance.now(); // kuvien suunnitteluun kulunut aika ei kuulu uusintaan
}

function endReplay() {
  replay = null;
  replayHint.hide();
  showFrom(vehicle);
  world.barriers.follow(vehicle); // kamera tarvitsee tien korkeuden jo ennen ajomallin seuraavaa askelta
  chase.snap(vehicle);
  finishedAt = performance.now();
  setMode('finished');
}

function play() {
  if (!loader.ready) {
    if (loader.failed) loadLevel();
    startWhenReady = true;
    menu.setLoading(true);
    return;
  }
  startWhenReady = false;
  restart();
  captureSurroundings(Infinity);
  setMode('driving');
}

/** Moninpelin ajo alkaa. Autot odottavat lähtöpaikoillaan, kunnes palvelimen kello sallii lähdön. */
function beginRace({ seat, grid }) {
  if (replay) endReplay();
  const places = startGrid(world.track, grid.length);
  const drivers = grid.map((driver, i) => ({ ...driver, place: places[i] }));
  startWhenReady = waiting = false;
  restart(drivers.find((driver) => driver.seat === seat).place);
  opponents.begin(drivers.filter((driver) => driver.seat !== seat), world.track);
  captureSurroundings(Infinity);
  waiting = true;
  setMode('driving');
}

/** Takaisin huoneeseen tai valikkoon. */
function leaveRace() {
  opponents?.end();
  startCount.hide();
  waiting = false;
  restart();
  setMode('menu');
}

/** Pelaaja poistui huoneesta: oma vuorokaudenajan valinta palaa. */
function leaveRoom() {
  const time = currentTime();
  roomTime = null;
  if (level.day && currentTime() !== time) loadLevel();
  else if (drivenLevel().reverse && loader.ready) restart();
}

const pause = () => {
  if (mode === 'driving') setMode('paused');
};
const touchControls = createTouchControls(pause);
const upright = window.matchMedia('(orientation: portrait)');
const watchTurn = createTurnWatch(() => controls.usingTouch() && upright.matches);
const controls = createControls({
  onReset() {
    if (!online.racing()) restart();
  },
  onMute: sound.toggleMute,
  onPause() {
    if (screen?.fault || menu.closeSettings()) return;
    if (mode === 'driving') setMode('paused');
    else if (mode === 'paused') setMode('driving');
    else if (mode === 'replay') endReplay();
  },
  onMenu(action) {
    if (screen?.fault) {
      if (action === 'accept') screen.press();
      return;
    }
    if (mode === 'replay') {
      if (action === 'back') endReplay();
      return;
    }
    if (mode === 'finished' && performance.now() - finishedAt < RESULT_DELAY) return;
    menu.navigate(action);
  },
  onPadLost: pause,
}, undefined, touchControls, handheld);
controls.configure(settings.get());
const progress = createProgress();
// Muuttujat luetellaan yksitellen: koko import.meta.env veisi pelin koodiin myös Vercelin omat julkaisutiedot.
const config = readCloudConfig({
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_DATABASE_URL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  VITE_FIREBASE_EMULATOR: import.meta.env.VITE_FIREBASE_EMULATOR,
  DEV: import.meta.env.DEV,
});
const account = createAccount({ progress, config, onChange(state) {
  menu.setAccount(state);
  online.refresh();
} });
// Kehityspalvelimessa moninpeliä voi kokeilla ilman pilveä (localRoom.js). Julkaistuun peliin tämä ei tule mukaan.
const localRoom = import.meta.env.DEV ? await import('./localRoom.js') : null;
const localPlayer = localRoom?.readLocalPlayer(location.search);
const startCount = createStartCount();
let waiting = false; // odottaako auto moninpelin lähtöä
let wasInRoom = false;
const online = createMultiplayer({
  available: Boolean(localPlayer || config?.databaseURL),
  levels: LEVELS.filter(({ ride }) => !ride), // moninpeli ajetaan autoilla (firestore ja huoneen säännöt)
  identity: () => (localPlayer?.name ? { signedIn: true, nickname: localPlayer.name } : account.state()),
  async connect() {
    if (localPlayer) return localRoom.openLocalRoom(localPlayer);
    const uid = await account.session();
    const { openOnlineStore } = await import('./onlineStore.js');
    return { uid, store: openOnlineStore() };
  },
  guest: createGuest({
    load: async () => (localPlayer ? localRoom.openLocalGuest(localPlayer) : (await import('./guestCloud.js')).connectGuest(config)),
  }),
  game: {
    track: () => ({ level: level.ride ? LEVELS[0].id : level.id, time: currentTime() }),
    showTrack,
    begin: beginRace,
    stop: leaveRace,
    timeUp() {
      if (isRacing()) endRun();
    },
    prepare(players) {
      if (!opponents) {
        opponents = createOpponents(carModels, lampLighting.uniforms);
        opponents.setTheme(world.day, smokeTheme);
        scene.add(opponents.object);
      }
      opponents.prepare(players);
    },
    receive: (seat, text, time) => opponents.receive(seat, text, time),
  },
  onChange(state) {
    if (wasInRoom && !online.inRoom()) leaveRoom();
    wasInRoom = online.inRoom();
    menu.setRoom(state);
  },
});
const menu = createMenu({
  levels: LEVELS,
  cars: CARS,
  account,
  online,
  settings,
  readRecord: progress.readRecord,
  onSelectLevel: selectLevel,
  onSelectTime: selectTime,
  onSelectDirection: selectDirection,
  onSelectCar: selectCar,
  onSettings: applySettings,
  onRoom: () => online.open(carId),
  onPlay() {
    if (controls.usingTouch()) goLandscape();
    play();
  },
  onResume: () => setMode('driving'),
  onRestart: play,
  onReplay: startReplay,
  onQuit() {
    restart();
    setMode('menu');
  },
});
menu.setAccount(account.state());
setMode('menu');
if (online.invited()) menu.openRoom();
// Kirjautuneen tiedot haetaan vasta, kun peli on jo ruudulla. Kirjautumaton ei lataa mitään.
setTimeout(account.sync, 1500);
window.addEventListener('online', account.sync);
// Ikkunasta poistuminen pysäyttää pelin.
window.addEventListener('blur', () => {
  if (!controls.usingTouch()) pause(); // puhelimella koko näytön avaus voi viedä kohdistuksen hetkeksi
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
renderer.domElement.addEventListener('click', () => {
  if (mode === 'replay' && controls.usingTouch()) endReplay();
});
// Esc sulkee koko näytön, eikä selain kerro painalluksesta pelille.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) pause();
});

renderer.domElement.addEventListener('webglcontextlost', () => {
  lost = true;
  if (mode === 'driving') setMode('paused');
  screen?.show('lost');
});
// Three.js lähettää mallit ja tekstuurit uudelleen itse. Näytönohjaimella piirretyt kuvat pitää tehdä uudelleen.
renderer.domElement.addEventListener('webglcontextrestored', () => {
  lost = false;
  restored = true;
  carModels.restore();
  surroundings.begin(world.track);
  loader.refresh();
});

function resize() {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
new ResizeObserver(resize).observe(document.documentElement);
resize();

/** Maalin jälkeen auto jarruttaa pysähdyksiin, mutta aalto vie lautaa yhä eteenpäin (rolling, rides.js). */
const stopping = ({ speed }) => (driver.ride?.rolling ? { throttle: 0.5, brake: 0, steer: 0, handbrake: 0 } : { throttle: 0, brake: speed > 0.5 ? 1 : 0, steer: 0, handbrake: speed > 0.5 ? 0 : 1 });

let braking = false;
function drawFrame(now) {
  if (!loader.ready || lost) return; // edellinen kuva jää näkyviin
  // Pitkä tauko (esim. toinen välilehti) ei saa heittää autoa eteenpäin.
  const elapsed = Math.max(now - previous, 0) / 1000;
  const dt = isMoving() ? Math.min(elapsed, 0.1) : 0;
  previous = now;
  adjustResolution(elapsed);

  if (waiting) {
    startCount.update(online.time());
    if (online.time() >= 0) {
      waiting = false;
      beginRecording(); // tallenne alkaa lähdöstä
    }
  }

  if (replay && dt > 0) {
    replay.advance(dt);
    if (replay.finished) endReplay();
    else sound.update(replay.vehicle, replay.engine, dt);
  } else if (dt > 0) {
    const input = mode === 'driving' && !waiting ? controls.read(vehicle, dt) : stopping(vehicle);
    braking = input.brake > 0 || input.handbrake > 0;
    driver.update(vehicle, input, dt, world.barriers);
    driver.updateEngine(engine, vehicle, input, dt);
    rivals?.update(vehicle, dt);
    if (recorder.isRunning(REPLAY_TAIL)) {
      recorder.add(vehicle, engine, braking, dt);
      rivals?.riders.forEach((rider, i) => rivalRecorders[i].add(rider.bike, rider.engine, rider.braking, dt));
    }
    sound.update(vehicle, engine, dt);
    if (mode === 'driving') controls.rumble(vehicle, dt);
    if (!waiting) race.update(vehicle, dt);
    online.send(vehicle, braking, dt);
    if (mode === 'driving') {
      hud.update(race, dt);
      trickKeys.update(driver.ride, settings.get().keys, controls.usingPad(), input, vehicle.air > 0);
    }
    if (race.finished && isRacing()) finish();
  }
  const shown = replay?.vehicle ?? vehicle;
  if (replay) world.barriers.follow(shown);
  car.applyVehicle(shown, replay?.braking ?? braking);
  headlights.update(car.object, car.headlight);
  world.rider?.set(shown.x, shown.z, -Math.sin(shown.heading) * shown.speed, -Math.cos(shown.heading) * shown.speed);
  if (world.lamps.heightAt) lampLighting.uniforms.lampHeight.value = world.lamps.heightAt(shown.y);
  world.lamps.aim?.(car.object.position, moonOffset);
  moon.position.copy(car.object.position).add(moonOffset);
  const isHalted = mode === 'paused' && !online.racing();
  if (!isHalted) {
    world.updateWeather(Math.min(elapsed, 0.1), shown);
    surfaces.update(Math.min(elapsed, 0.1));
  }
  surroundings.update(shown);
  if (!isHalted) daylight.update(world.shadeAt(shown), Math.min(elapsed, 0.1));
  const tailLights = car.tailLights();
  surfaces.setLights([...tailLights, ...world.lamps.reflections(shown, MAX_REFLECTIONS - tailLights.length)]);
  if (replay) replay.aim(); // savu järjestetään kameran mukaan, joten kamera siirtyy ensin
  const { shade } = world.shadeAt(shown);
  // Valikossa pyörä on yksin.
  const others = !rivals || mode === 'menu' ? [] : replay ? rivalReplays.map((other) => other.seek(replay.time).vehicle) : rivals.riders.map(({ bike }) => bike);
  if (others.length) rivalBikes?.update(others, camera);
  else rivalBikes?.hide();
  if (wake) wake.update(shown, dt, { others, camera, ground: world.barriers, shade, tail: tailLights[0] });
  else {
    skidMarks.update(shown, world.barriers.roughAt);
    smoke.update(shown, dt, camera, tailLights, world.barriers.roughAt, shade);
    pebbles.update(shown, dt);
  }
  if (replay) return renderer.render(scene, camera);
  if (mode === 'menu') {
    chase.showcase(vehicle, now / 1000);
  } else if (dt > 0) {
    chase.update(vehicle, dt, world.barriers);
    if (online.racing()) opponents.update(online.time(), dt, vehicle, camera, world.shadeAt, online.isHere);
  }
  renderer.render(scene, camera);
  // Valikossa on aikaa kuvata ympäristö valmiiksi, yksi paikka kuvaa kohti.
  if (mode === 'menu') captureSurroundings(1);
  else if (quality().blur) speedBlur.render(vehicle, camera);
  if (!hasPicture) {
    hasPicture = true;
    screen?.hide();
  }
}

function crash() {
  controls.setEnabled(false);
  sound.setPlaying(false);
  screen?.show('crash');
}
const poll = guardFrames(controls.poll, crash);
const follow = guardFrames(followDevice, crash);
const draw = guardFrames(drawFrame, crash);
loader.refresh();
renderer.setAnimationLoop((now) => {
  poll();
  follow();
  draw(now);
});

/** Peli saa latausnäkymän, joka poistuu ensimmäisen kuvan jälkeen (start.js). */
export function start(startScreen) {
  screen = startScreen;
  if (lost) screen.show('lost');
  else if (hasPicture) screen.hide();
}
