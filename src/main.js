import * as THREE from 'three';
import './vignette.css';
import { createAccount } from './account.js';
import { installHeightFog } from './atmosphere.js';
import { createCar } from './car.js';
import { createCarModels } from './carModels.js';
import { CARS, carOf, handlingOf } from './cars.js';
import { createChaseCamera } from './chaseCamera.js';
import { readCloudConfig } from './cloudConfig.js';
import { createControls } from './controls.js';
import { createDaylight } from './daylight.js';
import { setDetail } from './detail.js';
import { atTime, createTimeChoice } from './daytime.js';
import { createDrivetrain, updateDrivetrain } from './drivetrain.js';
import { engineOf } from './engines.js';
import { guardFrames } from './frameGuard.js';
import { ON, createGhost, createGhostChoice } from './ghost.js';
import { createGhostStore, trackId } from './ghostStore.js';
import { createHeadlights } from './headlights.js';
import { createHud } from './hud.js';
import { createLampLighting } from './lampLight.js';
import { LEVELS } from './levels.js';
import { createLoader } from './loader.js';
import { createMenu } from './menu.js';
import { createMultiplayer } from './multiplayer.js';
import { createOpponents } from './opponents.js';
import { createPebbles } from './pebbles.js';
import { createProgress } from './progress.js';
import { QUALITY } from './quality.js';
import { createRace } from './race.js';
import { createRecorder } from './recording.js';
import { createReplay, createReplayHint } from './replay.js';
import { createResolutionControl } from './resolution.js';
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
import { createVehicle, updateVehicle } from './vehicle.js';
import { MAX_REFLECTIONS, createWetSurfaces } from './wetSurface.js';
import { createWorld } from './world.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const settings = createSettings();
const quality = () => QUALITY[settings.get().graphics];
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
let level = LEVELS[0];
let world = createWorld(atTime(level, currentTime()), surfaces);
let carId = CARS[0].id;
let vehicle = createVehicle(world.start, handlingOf(carId, level.grip));
let race = createRace(world.track);
scene.add(world.object);
const surroundings = createSurroundings(renderer, scene);
surfaces.setMirror(surroundings.uniforms);
const carModels = createCarModels(renderer, noise, surroundings, lampLighting.apply);
const car = createCar(carModels);
await car.show(carId);
let shownCar = carId; // viimeisin auto, jonka malli on ladattu
const ghost = createGhost(carModels, createGhostStore());
const ghostChoice = createGhostChoice();
await ghost.prepare(carId);
scene.add(car.object, ghost.object);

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
let opponents = null; // muiden pelaajien autot, tehdään vasta moninpelissä
let smokeTheme;
scene.add(skidMarks.object, smoke.object, pebbles.object);

const daylight = createDaylight(surroundings.setPaint, (exposure) => {
  renderer.toneMappingExposure = exposure;
});

const chase = createChaseCamera();
const { camera } = chase;

/** Kentän sumu ja valaistus kaikkeen, mikä säilyy kentän vaihtuessa. */
function applyTheme({ fog, haze = 1, ambient: light, moonlight, moon: moonStyle = MOON, sun, lamps, lampPower, lampStyle, smokeShade, snowCloud, skidMarks: marks, view, dust = null, pebbles: stones = null }) {
  // Päivällä valot palavat vain tunnelissa, joten muualta jää pois niiden ja ajovalojen laskenta.
  const { burning, positions } = world.lamps;
  lampLighting.setLamps(burning.length ? burning : positions, burning.length ? lamps : 0x000000, lampPower, lampStyle === 'flood' || Boolean(world.lamps.heightAt), world.lamps.age);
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
let engine = createDrivetrain(engineOf(carId));

const REPLAY_TAIL = 3; // s; uusinta näyttää vielä jarrutuksen maalin jälkeen
const recorder = createRecorder();
const replayHint = createReplayHint();
let replay = null; // käynnissä oleva uusinta; oikea auto odottaa sen ajan paikallaan

/** Kuvaa auton heijastuksiin puuttuvat ympäristöt ilman autoa ja sen savua. */
function captureSurroundings(count) {
  surroundings.work((visible) => {
    car.setVisible(visible);
    ghost.setVisible(visible);
    opponents?.setVisible(visible);
    headlights.setOn(visible && !world.day);
    smoke.object.visible = skidMarks.object.visible = visible;
    pebbles.setVisible(visible);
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

function restart(place = world.start) {
  vehicle = createVehicle(place, handlingOf(carId, level.grip));
  race = createRace(world.track);
  engine = createDrivetrain(engineOf(carId));
  sound.setEngine(engine.spec);
  beginRecording();
  if (ghostChoice.get() === ON && !online.racing()) ghost.begin();
  else ghost.stop();
  showFrom(vehicle);
  chase.snap(vehicle);
}

function beginRecording() {
  recorder.begin({ level: level.id, car: carId, track: trackId(world.track) }, vehicle, engine);
}

/** Näkymä alkaa puhtaana uudesta paikasta: vanhat jäljet ja savut poistuvat. */
function showFrom(place) {
  world.barriers.reset();
  skidMarks.clear();
  smoke.clear();
  pebbles.clear();
  daylight.update(world.shadeAt(place), Infinity);
}

// Kameran linssin tummuvat reunat
const vignette = document.createElement('div');
vignette.className = 'vignette';
document.body.append(vignette);
const hud = createHud();
// Maalin jälkeen auto jarruttaa vielä pysähdyksiin tulosten takana.
// Moninpelissä tauko ei pysäytä muita, joten oma auto jarruttaa tauonkin ajan.
const isRacing = () => mode === 'driving' || (mode === 'paused' && online.racing());
const isMoving = () => isRacing() || mode === 'finished' || mode === 'replay';

function setMode(next) {
  mode = next;
  if (mode === 'menu') {
    loadGhost();
    if (shownCar !== carId) showCar();
  }
  controls.setEnabled(mode === 'driving');
  sound.setPlaying(isMoving());
  hud.setVisible(mode === 'driving', world.day);
  const together = online.isOpen();
  menu.show({ menu: together ? 'room' : 'main', paused: 'pause', finished: together ? 'room' : 'result', driving: null, replay: null }[mode], {
    level: level.id, car: carId, time: timeChoice.get(), ghost: ghostChoice.get(), gamepad: controls.usingPad(), online: online.racing(),
  });
}

/** Hakee pelaajan ennätysajon haamuksi. Yöllä ja päivällä on sama ennätys, joten haamukin on sama. */
function loadGhost() {
  ghost.load(level.id, trackId(world.track), ghostChoice.get() === ON ? progress.readRecord(level) : 0);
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

/** Huoneen luojan valitsema kenttä. */
function showTrack(id, time) {
  const [oldLevel, oldTime] = [level, currentTime()];
  level = LEVELS.find((candidate) => candidate.id === id);
  roomTime = time;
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

function buildLevel() {
  const timed = atTime(level, currentTime());
  const next = createWorld(timed, surfaces); // jos tämä kaatuu, vanha kenttä jää paikalleen
  scene.remove(world.object);
  retired.push(world);
  world = next;
  moon.castShadow = quality().shadow;
  scene.add(world.object);
  applyTheme(timed.theme);
  sound.setTrack(world.track, level);
  restart();
  loadGhost();
}

/** Näyttää valitun auton. Vanha auto näkyy, kunnes uusi on ladattu tai jos lataus ei onnistu. */
async function showCar() {
  const id = carId;
  try {
    await car.show(id);
    if (id === carId) shownCar = id;
  } catch (error) {
    console.error(error);
    if (id !== carId || mode !== 'menu') return; // valikkoon palatessa yritetään uudelleen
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

function applySettings({ graphics, volume, engine: motor, effects, keys, rumble, deadZone }) {
  if (graphics) {
    applyQuality();
    applyShadow();
  }
  if ([volume, motor, effects].some((value) => value !== undefined)) sound.setVolumes(settings.get());
  if (keys || rumble !== undefined || deadZone !== undefined) controls.configure(settings.get());
}

function finish() {
  recorder.finish();
  const previousRecord = progress.readRecord(level);
  const isRecord = progress.finishLap(level, race.score, carId);
  if (isRecord) ghost.record(recorder.take(), race.score, previousRecord);
  if (online.racing()) online.finish(race.score, isRecord);
  menu.setResult(race, isRecord, recorder.fits());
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
  replay = createReplay(recording, { track: world.track, level, camera, handling: vehicle.handling, spec: engine.spec });
  ghost.stop();
  showFrom(replay.vehicle);
  setMode('replay');
  replayHint.show(controls.usingPad());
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
}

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
  onPadLost() {
    if (mode === 'driving') setMode('paused');
  },
});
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
  if (mode === 'menu') loadGhost(); // pelaaja tai ennätys on voinut vaihtua
} });
// Kehityspalvelimessa moninpeliä voi kokeilla ilman pilveä (localRoom.js). Julkaistuun peliin tämä ei tule mukaan.
const localRoom = import.meta.env.DEV ? await import('./localRoom.js') : null;
const localPlayer = localRoom?.readLocalPlayer(location.search);
const startCount = createStartCount();
let waiting = false; // odottaako auto moninpelin lähtöä
let wasInRoom = false;
const online = createMultiplayer({
  available: Boolean(localPlayer || config?.databaseURL),
  levels: LEVELS,
  identity: () => (localPlayer ? { signedIn: true, nickname: localPlayer.name } : account.state()),
  async connect() {
    if (localPlayer) return localRoom.openLocalRoom(localPlayer);
    const uid = await account.session();
    const { openOnlineStore } = await import('./onlineStore.js');
    return { uid, store: openOnlineStore() };
  },
  game: {
    track: () => ({ level: level.id, time: currentTime() }),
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
  onSelectGhost(choice) {
    ghostChoice.set(choice);
    loadGhost();
  },
  onSelectCar: selectCar,
  onSettings: applySettings,
  onRoom: () => online.open(carId),
  onPlay: play,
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
  if (mode === 'driving') setMode('paused');
});
// Esc sulkee koko näytön, eikä selain kerro painalluksesta pelille.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && mode === 'driving') setMode('paused');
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

const stopping = ({ speed }) => ({ throttle: 0, brake: speed > 0.5 ? 1 : 0, steer: 0, handbrake: speed > 0.5 ? 0 : 1 });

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
      beginRecording(); // tallenne ja ennätyksen haamu alkavat lähdöstä
    }
  }

  if (replay && dt > 0) {
    replay.advance(dt);
    if (replay.finished) endReplay();
    else sound.update(replay.vehicle, replay.engine, dt);
  } else if (dt > 0) {
    const input = mode === 'driving' && !waiting ? controls.read(vehicle, dt) : stopping(vehicle);
    braking = input.brake > 0 || input.handbrake > 0;
    updateVehicle(vehicle, input, dt, world.barriers);
    updateDrivetrain(engine, vehicle, input, dt);
    if (recorder.isRunning(REPLAY_TAIL)) recorder.add(vehicle, engine, braking, dt);
    sound.update(vehicle, engine, dt);
    if (mode === 'driving') controls.rumble(vehicle, dt);
    if (!waiting) race.update(vehicle, dt);
    online.send(vehicle, braking, dt);
    if (mode === 'driving') hud.update(race, dt);
    if (race.finished && isRacing()) finish();
  }
  const shown = replay?.vehicle ?? vehicle;
  if (replay) world.barriers.follow(shown);
  car.applyVehicle(shown, replay?.braking ?? braking);
  headlights.update(car.object);
  if (world.lamps.heightAt) lampLighting.uniforms.lampHeight.value = world.lamps.heightAt(shown.y);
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
  skidMarks.update(shown, world.barriers.roughAt);
  smoke.update(shown, dt, camera, tailLights, world.barriers.roughAt, world.shadeAt(shown).shade);
  pebbles.update(shown, dt);
  if (replay) return renderer.render(scene, camera);
  if (mode === 'menu') {
    chase.showcase(vehicle, now / 1000);
    ghost.warmUp(vehicle);
  } else if (dt > 0) {
    chase.update(vehicle, dt, world.barriers);
    ghost.update(vehicle, camera.position, dt);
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
const draw = guardFrames(drawFrame, crash);
loader.refresh();
renderer.setAnimationLoop((now) => {
  poll();
  draw(now);
});

/** Peli saa latausnäkymän, joka poistuu ensimmäisen kuvan jälkeen (start.js). */
export function start(startScreen) {
  screen = startScreen;
  if (lost) screen.show('lost');
  else if (hasPicture) screen.hide();
}
