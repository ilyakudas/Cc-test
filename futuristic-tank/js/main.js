import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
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
// Studio look matching reference/concept-3q.jpg: a seamless warm-neutral
// grey cyclorama. A soft pool of light on the floor follows the tank (see
// floorLight); away from it the floor fades into the fog color, which is
// also the backdrop at the horizon, so there is no visible horizon line.
const FLOOR_FAR = 0x9c9b98; // fog color = backdrop at the horizon
scene.background = studioBackdrop(FLOOR_FAR, 0x828180);
scene.fog = new THREE.Fog(FLOOR_FAR, 65, 280); // starts beyond the max orbit distance (60): the tank is never fogged
const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnv = studioEnvironment();
scene.environment = pmrem.fromScene(studioEnv, 0.04).texture;
disposeScene(studioEnv);
pmrem.dispose();

// Image-based light of a photo studio, symmetric left/right so both sides
// of the tank read the same: a big overhead softbox, softboxes on both
// sides, weaker ones front and back, a mid-grey cyc and a dark floor (so
// down-facing facets fall to ~half the vertical sides, as in the concept).
function studioEnvironment() {
  const env = new THREE.Scene();
  const dome = new THREE.SphereGeometry(20, 32, 16);
  const col = [];
  const pos = dome.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 20;
    const v = y >= 0 ? 0.42 + 0.12 * y : 0.42 * Math.max(0, 1 + y * 6) + 0.07;
    col.push(v, v * 0.997, v * 0.98);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  env.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = (w, h, x, y, z, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setRGB(k, k * 0.995, k * 0.97);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  box(16, 16, 2, 15, 0, 3.2); // overhead key softbox, a little forward
  box(28, 14, 0, 5, -15, 1.3); // left: large and dim, so a head-on
  box(28, 14, 0, 5, 15, 1.3); // right: reflection doesn't brighten the sides
  box(7, 6, 15, 5, 0, 0.8); // front
  box(7, 6, -15, 5, 0, 0.6); // rear
  return env;
}

function disposeScene(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
}

// Vertical gradient mapped onto the sky sphere (equirectangular), so the
// horizon always matches the fog color whatever the camera angle.
function studioBackdrop(horizon, top) {
  const H = 256;
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = H;
  const g = c.getContext('2d');
  const css = (hex) => `#${new THREE.Color(hex).getHexString()}`;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, css(top)); // straight up
  gr.addColorStop(0.32, css(top)); // ~32 degrees up
  gr.addColorStop(0.5, css(horizon));
  gr.addColorStop(1, css(horizon)); // horizon and below
  g.fillStyle = gr;
  g.fillRect(0, 0, 2, H);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

// Lighting = the studio environment above (soft fill from every side)
// plus one overhead key that casts the soft shadows. Tone targets from the
// concept: lit tops ~1.5x the vertical sides, down-facing facets ~0.5x.
const sun = new THREE.DirectionalLight(0xfffcf7, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(COARSE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = COARSE ? 4 : 8; // very soft: no crisp cast shadows on the hull
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(7, 30, 0); // overhead, a little in front

// Contact shadow under the tank: near-black right under the hull and tracks
// (ambient occlusion), a quick fade over ~1.5 m beyond the footprint and a
// faint wide penumbra out to ~4.5 m, like the concept. It follows and turns
// with the tank (see the render loop) and is hidden when the tank explodes.
const CONTACT = { w: 18, d: 13, hx: 4.3, hz: 1.95 }; // plane size / footprint half-extents (m)
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(CONTACT.w, CONTACT.d),
  new THREE.MeshBasicMaterial({ map: contactTexture(CONTACT), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, fog: false }),
);
contactShadow.rotation.x = -Math.PI / 2;
scene.add(contactShadow);

// Alpha falls off with the distance outside the rounded footprint rectangle.
function contactTexture({ w, d, hx, hz }) {
  const W = 256;
  const H = Math.round((W * d) / w);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const r = 0.6; // corner radius
  const smooth = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = Math.abs(((i + 0.5) / W - 0.5) * w) - (hx - r);
      const z = Math.abs(((j + 0.5) / H - 0.5) * d) - (hz - r);
      const dist = Math.hypot(Math.max(x, 0), Math.max(z, 0)) + Math.min(Math.max(x, z), 0) - r;
      const core = 1 - smooth(-0.5, 1.4, dist);
      const wide = (1 - smooth(-0.2, 4.5, dist)) ** 1.4;
      const a = Math.min(0.92, 0.62 * core + 0.42 * wide);
      img.data[(j * W + i) * 4 + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

textures.ground.repeat.set(100, 100);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(800, 800),
  // Seamless floor; away from floorLight it matches the fog / horizon tone.
  new THREE.MeshStandardMaterial({ map: textures.ground, color: 0x868581, roughness: 0.95, metalness: 0 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// The softbox's pool of light on the floor around the tank: an additive
// radial gradient (one cheap quad) drawn before the contact shadow and the
// scorch mark so those still darken it. Brightest band right around the
// tank, darker toward the foreground and the distance, like the concept.
const floorLight = new THREE.Mesh(
  new THREE.PlaneGeometry(64, 64),
  new THREE.MeshBasicMaterial({ map: floorLightTexture(), color: new THREE.Color().setScalar(0.3), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }),
);
floorLight.rotation.x = -Math.PI / 2;
floorLight.position.y = 0.006;
floorLight.renderOrder = -1;
scene.add(floorLight);

function floorLightTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const r = Math.hypot((i + 0.5) / S - 0.5, (j + 0.5) / S - 0.5) * 64; // meters
      const v = Math.round(255 * Math.exp(-((r / 11) ** 2)));
      img.data.set([v, v, v, 255], (j * S + i) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c); // linear values: an even falloff of light
}

// ---------- Post-processing (bloom makes the cyan strips & fire glow) ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: COARSE ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
// Small, tight halo: threshold above every lit surface so only emissives
// (strips, fire) bloom, and low radius so strips don't tint nearby panels.
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.045, 0, 1.35);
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
  floorLight.position.set(drive.pos.x, 0.006, drive.pos.z);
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
