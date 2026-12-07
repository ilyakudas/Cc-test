// Animated tracks: wheels + individual track links that run along a loop
// wrapped around the wheels (convex hull of the wheel circles).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Side-view wheel layout (x forward, y up). Matches the reference side view.
export const WHEELS = [
  { x: 3.85, y: 0.75, r: 0.3, type: 'idler' },
  ...[2.85, 1.72, 0.58, -0.56, -1.7, -2.84].map((x) => ({ x, y: 0.4, r: 0.3, type: 'road' })),
  { x: -3.85, y: 0.85, r: 0.36, type: 'sprocket' },
];

const LINK_HALF = 0.035; // half thickness of a link's base plate
const TARGET_PITCH = 0.2;

// Convex hull (monotone chain) of densely sampled wheel circles -> CCW loop.
function buildLoop(circles, samples = 64) {
  const pts = [];
  for (const c of circles) {
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2;
      pts.push([c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r]);
    }
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);

  const cum = [0];
  const angles = [];
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    cum.push(cum[i] + Math.hypot(dx, dy));
    angles.push(Math.atan2(dy, dx));
  }
  return { pts: hull, cum, angles, length: cum[cum.length - 1] };
}

function sampleLoop(loop, s, out) {
  const L = loop.length;
  s = ((s % L) + L) % L;
  let lo = 0;
  let hi = loop.pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (loop.cum[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  const a = loop.pts[lo];
  const b = loop.pts[(lo + 1) % loop.pts.length];
  const seg = loop.cum[lo + 1] - loop.cum[lo];
  const t = seg > 0 ? (s - loop.cum[lo]) / seg : 0;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
  out.angle = loop.angles[lo];
  return out;
}

const alongZ = (g) => g.rotateX(Math.PI / 2); // cylinder axis -> z

function roadWheelGeometries(r) {
  const tire = alongZ(new THREE.CylinderGeometry(r, r, 0.56, 28));
  const rim = alongZ(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.585, 24));
  const parts = [alongZ(new THREE.CylinderGeometry(0.11, 0.11, 0.64, 16))];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(alongZ(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8)).translate(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0));
  }
  return { tire, rim, hub: mergeGeometries(parts) };
}

function sprocketGeometries(r) {
  const teeth = [alongZ(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.5, 24))];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    teeth.push(new THREE.BoxGeometry(0.09, 0.12, 0.5).rotateZ(a + Math.PI / 2).translate(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, 0));
  }
  const rim = alongZ(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.56, 20));
  const parts = [alongZ(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 16))];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(alongZ(new THREE.CylinderGeometry(0.05, 0.05, 0.58, 8)).translate(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, 0));
  }
  return { tire: mergeGeometries(teeth), rim, hub: mergeGeometries(parts) };
}

function linkGeometry(pitch, width) {
  // Local x = along the track, local -y = outward (ground side).
  const plate = new THREE.BoxGeometry(pitch * 0.86, LINK_HALF * 2, width);
  const grouser = new THREE.BoxGeometry(0.06, 0.035, width * 0.94).translate(0, -LINK_HALF - 0.0175, 0);
  const pinA = alongZ(new THREE.CylinderGeometry(0.02, 0.02, width * 1.02, 6)).translate(pitch * 0.43, 0, 0);
  return mergeGeometries([plate, grouser, pinA]);
}

export function createTrack({ z, width, mats }) {
  const group = new THREE.Group();
  group.position.z = z;

  const loop = buildLoop(WHEELS.map((w) => ({ x: w.x, y: w.y, r: w.r + LINK_HALF })));
  const count = Math.round(loop.length / TARGET_PITCH);
  const pitch = loop.length / count;

  const wheels = [];
  const geoCache = {};
  for (const w of WHEELS) {
    const key = `${w.type}-${w.r}`;
    geoCache[key] ??= w.type === 'sprocket' ? sprocketGeometries(w.r) : roadWheelGeometries(w.r);
    const g = geoCache[key];
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(g.tire, w.type === 'sprocket' ? mats.dark : mats.rubber));
    wheel.add(new THREE.Mesh(g.rim, mats.wheel));
    wheel.add(new THREE.Mesh(g.hub, mats.metal));
    wheel.position.set(w.x, w.y, 0);
    wheel.userData.radius = w.r + LINK_HALF;
    group.add(wheel);
    wheels.push(wheel);
  }

  const linkGeo = linkGeometry(pitch, width);
  const links = [];
  for (let i = 0; i < count; i++) {
    const link = new THREE.Mesh(linkGeo, mats.track);
    group.add(link);
    links.push(link);
  }

  const tmp = { x: 0, y: 0, angle: 0 };
  function update(distance) {
    // Moving forward, the ground run slides backwards relative to the hull.
    for (let i = 0; i < count; i++) {
      sampleLoop(loop, i * pitch - distance, tmp);
      links[i].position.set(tmp.x, tmp.y, 0);
      links[i].rotation.z = tmp.angle;
    }
    for (const w of wheels) w.rotation.z = -distance / w.userData.radius;
  }
  update(0);

  return { group, wheels, links, update };
}
