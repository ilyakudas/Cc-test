import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createTextures } from './textures.js';
import { buildTank, TRACK_Z } from './tank.js';
import { ExplosionSystem } from './explosion.js';
import { createJoystick, setupTouchMode } from './touchControls.js';

// Phones/tablets: lighter render settings.
const COARSE = window.matchMedia('(pointer: coarse)').matches;

// ---------- Renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, COARSE ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Studio look matching the concept art: light-grey backdrop, and the floor
// fades into it (fog = background color) like a seamless photo cyclorama.
const BG = 0xaeb0b2;
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 70, 190);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(11, 6.5, 12.5);
// Portrait screens: wider lens and a step back so the whole tank fits.
function fitCamera() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 1 ? 58 : 42;
  camera.updateProjectionMatrix();
}
fitCamera();
if (camera.aspect < 1) camera.position.multiplyScalar(1.45);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.6, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 6;
controls.maxDistance = 60;

const textures = createTextures(renderer);

// Soft overhead key + bright fill, low contrast, like a softbox studio.
scene.add(new THREE.HemisphereLight(0xffffff, 0x8d8f91, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 1.15);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(COARSE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = COARSE ? 3 : 6; // soft-edged shadows
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(5, 30, 4); // mostly overhead
// Shadowless side fills (softboxes left and right) so the vertical armor
// reads mid-grey like the concept instead of falling into shadow.
for (const [x, y, z, i] of [[8, 6, -12, 0.75], [-8, 6, 12, 0.75], [-14, 4, -2, 0.35]]) {
  const fill = new THREE.DirectionalLight(0xffffff, i);
  fill.position.set(x, y, z);
  scene.add(fill);
}

// Soft contact shadow under the tank (grounds it like the studio shot).
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(11, 6.2),
  new THREE.MeshBasicMaterial({ map: textures.soft, color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
);
contactShadow.rotation.x = -Math.PI / 2;
scene.add(contactShadow);

textures.ground.repeat.set(100, 100);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(800, 800),
  // Floor albedo tuned so the lit floor matches the backdrop tone.
  new THREE.MeshStandardMaterial({ map: textures.ground, color: 0xa4a5a6, roughness: 0.95, metalness: 0 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---------- Post-processing (bloom makes the cyan strips & fire glow) ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: COARSE ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.2, 0.25, 1.35); // threshold > lit surfaces: only emissives bloom
composer.addPass(bloom);
composer.addPass(new OutputPass());
composer.setSize(window.innerWidth, window.innerHeight);

window.addEventListener('resize', () => {
  fitCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Tank state ----------
const MAX_SPEED = 7; // m/s
const MAX_YAW = 0.9; // rad/s
const ACCEL = 5;
const YAW_ACCEL = 2.5;
const TURRET_SPEED = 1.1;
const GUN_SPEED = 0.35;
const GUN_MIN = -0.08;
const GUN_MAX = 0.3;

const drive = {
  pos: new THREE.Vector3(), heading: 0, speed: 0, yawRate: 0,
  distL: 0, distR: 0, turret: 0, gun: 0.03, pitch: 0, roll: 0,
};
const keys = new Set();
let demoDrive = true;
let autoTurret = true;
let exploded = false;
let time = 0;

const explosion = new ExplosionSystem(scene, textures);
let tank = spawnTank();

function spawnTank() {
  const t = buildTank(textures);
  scene.add(t.root);
  t.root.position.copy(drive.pos);
  t.root.rotation.y = drive.heading;
  return t;
}

const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

function updateDrive(dt) {
  let throttle;
  let steer;
  if (demoDrive) {
    throttle = 0.42;
    steer = 0.38 + 0.25 * Math.sin(time * 0.21);
  } else {
    throttle = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + driveStick.y;
    steer = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0) - driveStick.x;
    throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    steer = THREE.MathUtils.clamp(steer, -1, 1);
  }
  const prevSpeed = drive.speed;
  drive.speed = approach(drive.speed, throttle * MAX_SPEED, ACCEL * dt);
  drive.yawRate = approach(drive.yawRate, steer * MAX_YAW, YAW_ACCEL * dt);
  drive.heading += drive.yawRate * dt;
  drive.pos.x += Math.cos(drive.heading) * drive.speed * dt;
  drive.pos.z -= Math.sin(drive.heading) * drive.speed * dt;
  // Skid steering: the outer track runs faster than the inner one.
  drive.distL += (drive.speed - drive.yawRate * TRACK_Z) * dt;
  drive.distR += (drive.speed + drive.yawRate * TRACK_Z) * dt;

  if (autoTurret) {
    const target = Math.sin(time * 0.35) * 2.4;
    drive.turret += (target - drive.turret) * Math.min(1, dt * 2);
    drive.gun = 0.05 + 0.06 * Math.sin(time * 0.7);
  } else {
    const turn = THREE.MathUtils.clamp((keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0) - aimStick.x, -1, 1);
    const lift = THREE.MathUtils.clamp((keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0) + aimStick.y, -1, 1);
    drive.turret += turn * TURRET_SPEED * dt;
    drive.gun += lift * GUN_SPEED * dt;
    drive.gun = THREE.MathUtils.clamp(drive.gun, GUN_MIN, GUN_MAX);
  }

  // Body squats on acceleration and leans out of turns.
  const accel = dt > 0 ? (drive.speed - prevSpeed) / dt : 0;
  const blend = Math.min(1, dt * 4);
  drive.pitch += (accel * 0.012 - drive.pitch) * blend;
  drive.roll += (drive.speed * drive.yawRate * 0.012 - drive.roll) * blend;
  tank.body.rotation.set(drive.roll, 0, drive.pitch);
  const effort = Math.min(1, Math.abs(drive.speed) / 3 + Math.abs(drive.yawRate));
  tank.body.position.y = Math.sin(time * 38) * 0.006 * (0.4 + effort);

  tank.root.position.copy(drive.pos);
  tank.root.rotation.y = drive.heading;
  tank.update(dt, drive, time);
}

// ---------- Actions / UI ----------
const ui = {
  demo: document.getElementById('btn-demo'),
  turret: document.getElementById('btn-turret'),
  explode: document.getElementById('btn-explode'),
  rebuild: document.getElementById('btn-rebuild'),
  speed: document.getElementById('stat-speed'),
  angle: document.getElementById('stat-turret'),
  status: document.getElementById('status'),
};

function refreshUI() {
  ui.demo.classList.toggle('on', demoDrive);
  ui.turret.classList.toggle('on', autoTurret);
  ui.demo.disabled = ui.turret.disabled = ui.explode.disabled = exploded;
  ui.status.textContent = exploded ? 'DESTROYED — hit Rebuild' : '';
}

function explode() {
  if (exploded) return;
  exploded = true;
  explosion.trigger(tank);
  contactShadow.visible = false;
  refreshUI();
}

function rebuild() {
  explosion.clear();
  tank.root.removeFromParent();
  tank.dispose();
  drive.speed = drive.yawRate = drive.pitch = drive.roll = 0;
  tank = spawnTank();
  contactShadow.visible = true;
  exploded = false;
  refreshUI();
}

const click = (el, fn) => el.addEventListener('click', () => { fn(); el.blur(); });
click(ui.demo, () => { demoDrive = !demoDrive; refreshUI(); });
click(ui.turret, () => { autoTurret = !autoTurret; refreshUI(); });
click(ui.explode, explode);
click(ui.rebuild, rebuild);

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code) && demoDrive) { demoDrive = false; refreshUI(); }
  if (['KeyQ', 'KeyE', 'KeyR', 'KeyF'].includes(e.code) && autoTurret) { autoTurret = false; refreshUI(); }
  if (e.code === 'KeyX') explode();
  if (e.code === 'KeyB') rebuild();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// Touch: left stick drives (up = forward, sides = steer), right stick
// turns the turret (sides) and raises / lowers the gun (up / down).
const driveStick = createJoystick(document.getElementById('stick-drive'), () => {
  if (demoDrive) { demoDrive = false; refreshUI(); }
});
const aimStick = createJoystick(document.getElementById('stick-aim'), () => {
  if (autoTurret) { autoTurret = false; refreshUI(); }
});
setupTouchMode();
window.addEventListener('blur', () => keys.clear());
refreshUI();

// ---------- Loop ----------
const timer = new THREE.Timer();
const camOffset = new THREE.Vector3();
const lastFollow = new THREE.Vector3();

renderer.setAnimationLoop((timestamp) => {
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 1 / 30);
  if (dt <= 0) return;
  time += dt;

  if (!exploded) updateDrive(dt);
  explosion.update(dt);

  // Camera follows the tank while keeping the user's orbit.
  const delta = drive.pos.clone().sub(lastFollow);
  lastFollow.copy(drive.pos);
  controls.target.add(delta);
  camera.position.add(delta);
  controls.update();

  sun.position.copy(drive.pos).add(SUN_OFFSET);
  sun.target.position.copy(drive.pos);
  contactShadow.position.set(drive.pos.x, 0.012, drive.pos.z);
  contactShadow.rotation.z = drive.heading;

  ui.speed.textContent = exploded ? '0' : Math.round(Math.abs(drive.speed) * 3.6);
  ui.angle.textContent = Math.round(THREE.MathUtils.radToDeg(drive.turret) % 360);

  const shake = explosion.shake;
  camOffset.set(0, 0, 0);
  if (shake > 0.002) {
    camOffset.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.6 * shake);
    camera.position.add(camOffset);
  }
  composer.render();
  camera.position.sub(camOffset);
});

// Handy for debugging from the console.
window.tankDemo = {
  explode, rebuild, drive, scene,
  get tank() { return tank; },
  // Camera offset relative to the tank; optional look-at target (also
  // relative to the tank) and vertical field of view.
  setView(x, y, z, { target = [0, 1.6, 0], fov } = {}) {
    controls.target.copy(drive.pos).add(new THREE.Vector3(...target));
    camera.position.copy(drive.pos).add(new THREE.Vector3(x, y, z));
    controls.maxPolarAngle = Math.PI * 0.5; // allow level views for screenshots
    if (fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  },
};
