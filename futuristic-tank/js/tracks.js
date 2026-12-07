// Animated tracks: wheels + individual track links that run along a loop
// wrapped around the wheels (convex hull of the wheel circles).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { WHEELS } from './parts/constants.js';

export { WHEELS };

// Link cross-section (local -y = outward / ground side). The loop runs along
// the link's pin line, which is also the top of the pads:
//   +HORN_H  .. guide horn tip (sits between the wheel halves)
//   +SHOE    .. inner shoe plate the wheels roll on
//   0        .. pin line / loop (pad top)
//   -PAD     .. pad bottom = ground on the bottom run
const SHOE = 0.02;
const PAD = 0.11;
const HORN_H = 0.1;
const TARGET_PITCH = 0.32;
// Distance from a wheel's rim to the loop: the wheels roll on the shoes.
const LOOP_OFFSET = SHOE;

// Convex hull (monotone chain) of densely sampled wheel circles -> CCW loop.
function buildLoop(circles, samples = 96) {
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
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { pts: hull, cum, length: cum[cum.length - 1] };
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
  return out;
}

// Links are rigid: each one spans the chord between two pins on the loop, so
// around a tight wheel its middle cuts inside the loop by the sagitta. Push the
// pin circle of the high idler/sprocket out so the link middles still clear
// the rim. (Road wheels only see shallow bends, and pushing them out would
// lift the ground run.)
function pinRadius(r, pitch) {
  let R = r;
  for (let i = 0; i < 8; i++) R = r / Math.cos(Math.asin(Math.min(0.99, pitch / 2 / R)));
  return R;
}

const alongZ = (g) => g.rotateX(Math.PI / 2); // lathe / cylinder axis (y) -> z

// Lathe a (radius, z) profile around the wheel axis with hard edges: every
// profile corner is doubled so each band keeps its own flat normal.
// LatheGeometry faces point outwards when the profile runs from -z to +z, so
// the (+z first) profiles below are reversed here.
function lathe(profile, segments = 32) {
  const pts = [];
  profile.slice().reverse().forEach(([rad, z], i, arr) => {
    const p = new THREE.Vector2(rad, z);
    pts.push(p);
    if (i > 0 && i < arr.length - 1) pts.push(p.clone());
  });
  const geo = new THREE.LatheGeometry(pts, segments);
  // Drop the zero-area triangles left by the doubled corners and the axis.
  const pos = geo.attributes.position;
  const src = geo.index.array;
  const keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < src.length; i += 3) {
    a.fromBufferAttribute(pos, src[i]);
    b.fromBufferAttribute(pos, src[i + 1]);
    c.fromBufferAttribute(pos, src[i + 2]);
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12) keep.push(src[i], src[i + 1], src[i + 2]);
  }
  geo.setIndex(keep);
  return alongZ(geo);
}

// Mirror a front-face (+z) profile listed from the axis outwards onto the back
// face, giving a symmetric profile from the +z face round to the -z face.
const mirrored = (front) => front.concat(front.slice().reverse().map(([r, z]) => [r, -z]));

// Dished wheel: thick tyre ring, recessed disc with a raised ring at ~0.6 r
// and a small hub cap. Dark and matte, no chrome bolts. Returns the body
// (tyre ring + disc) and the trim (raised ring, hub cap, a few bosses so the
// spin reads).
function dishedWheel(r, halfW) {
  const face = halfW;
  const recess = halfW - 0.075;
  const tyreIn = r - 0.09;
  const tyre = lathe(mirrored([
    [tyreIn, recess - 0.01],
    [tyreIn + 0.006, face - 0.01],
    [tyreIn + 0.02, face],
    [r - 0.025, face],
    [r, face - 0.03],
  ]));
  const disc = lathe(mirrored([
    [0, recess],
    [tyreIn + 0.002, recess],
  ]));
  const trim = [
    lathe(mirrored([
      [r * 0.54, recess - 0.01],
      [r * 0.555, recess + 0.03],
      [r * 0.635, recess + 0.03],
      [r * 0.65, recess - 0.01],
    ])),
    lathe(mirrored([
      [0, recess + 0.055],
      [0.06, recess + 0.055],
      [0.085, recess + 0.035],
      [0.095, recess - 0.01],
    ]), 20),
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    for (const s of [1, -1]) {
      trim.push(alongZ(new THREE.CylinderGeometry(0.024, 0.028, 0.03, 6))
        .translate(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, s * recess));
    }
  }
  return { body: mergeGeometries([tyre, disc]), trim: mergeGeometries(trim) };
}

function roadWheelGeometries(r) {
  return dishedWheel(r, 0.28);
}

function sprocketGeometries(r) {
  const g = dishedWheel(r, 0.22);
  // Toothed ring between the two discs; tips reach into the link shoes.
  const teeth = [alongZ(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.3, 28))];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    teeth.push(new THREE.BoxGeometry(0.08, 0.1, 0.3).rotateZ(a + Math.PI / 2).translate(Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, 0));
  }
  // Spokes across the recessed disc faces.
  const spokes = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    for (const s of [1, -1]) {
      spokes.push(new THREE.BoxGeometry(r * 0.42, 0.045, 0.04).translate(r * 0.33, 0, s * 0.145).rotateZ(a));
    }
  }
  return { ...g, trim: mergeGeometries([g.trim, ...spokes]), teeth: mergeGeometries(teeth) };
}

// Pad block side profile (x along the track, y up), chamfered so it reads
// as a rounded block; extruded across the track width.
function padGeometry(len, depth) {
  const h = len / 2;
  const c = 0.022; // chamfer on the ground side
  const ct = 0.012; // small chamfer on the pin side
  const shape = new THREE.Shape([
    new THREE.Vector2(-h + ct, 0),
    new THREE.Vector2(h - ct, 0),
    new THREE.Vector2(h, -ct),
    new THREE.Vector2(h, -PAD + c),
    new THREE.Vector2(h - c, -PAD),
    new THREE.Vector2(-h + c, -PAD),
    new THREE.Vector2(-h, -PAD + c),
    new THREE.Vector2(-h, -ct),
  ]);
  const bevel = 0.012;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -(depth - bevel * 2) / 2);
  return geo;
}

function linkGeometry(pitch, width) {
  // Local x = along the track, local -y = outward (ground side).
  // Two chunky pads side by side with a centre gap plus the hinge pin
  // (group 0), and the darker inner shoe the wheels run on with its centre
  // guide horn (group 1).
  const padLen = pitch * 0.88;
  const padW = width * 0.44;
  const padZ = width * 0.27;
  const outer = [
    padGeometry(padLen, padW).translate(0, 0, padZ),
    padGeometry(padLen, padW).translate(0, 0, -padZ),
    // Hinge pin at the joint with the next link (shows in the pad gaps).
    alongZ(new THREE.CylinderGeometry(0.02, 0.02, width * 0.96, 8)).translate(pitch / 2, 0.012, 0),
  ];
  const inner = [
    new THREE.BoxGeometry(pitch * 0.62, SHOE, width * 0.86).translate(0, SHOE / 2, 0),
    new THREE.BoxGeometry(pitch * 0.8, HORN_H, 0.09).translate(0, SHOE + HORN_H / 2, 0),
  ];
  const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  return mergeGeometries([merge(outer), merge(inner)], true);
}

export function createTrack({ z, width, mats }) {
  const group = new THREE.Group();
  group.position.z = z;
  const inner = z < 0 ? 1 : -1; // local z direction towards the hull

  // Loop through the link pin line. Pitch is fixed by the loop length, which
  // in turn depends on the idler/sprocket pin radius (so iterate once).
  const circles = (pitch) => WHEELS.map((w) => ({
    x: w.x,
    y: w.y,
    r: w.type === 'road' ? w.r + LOOP_OFFSET : pinRadius(w.r + LOOP_OFFSET, pitch),
  }));
  let loop = buildLoop(circles(TARGET_PITCH));
  let count = Math.round(loop.length / TARGET_PITCH);
  const pinCircles = circles(loop.length / count);
  loop = buildLoop(pinCircles);
  count = Math.round(loop.length / TARGET_PITCH);
  const pitch = loop.length / count;

  const wheels = [];
  const geoCache = {};
  WHEELS.forEach((w, i) => {
    const key = `${w.type === 'sprocket' ? 'sprocket' : 'wheel'}-${w.r}`;
    geoCache[key] ??= w.type === 'sprocket' ? sprocketGeometries(w.r) : roadWheelGeometries(w.r);
    const g = geoCache[key];
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(g.body, mats.rubber));
    wheel.add(new THREE.Mesh(g.trim, mats.wheel));
    if (g.teeth) wheel.add(new THREE.Mesh(g.teeth, mats.dark));
    wheel.position.set(w.x, w.y, 0);
    wheel.userData.radius = pinCircles[i].r; // pin line speed / radius = spin
    group.add(wheel);
    wheels.push(wheel);
  });

  // Suspension arms / bump-stop blocks between the road wheels, inboard.
  const extras = [];
  const road = WHEELS.filter((w) => w.type === 'road');
  const blockGeo = new THREE.BoxGeometry(0.18, 0.46, 0.26);
  for (let i = 0; i < road.length - 1; i++) {
    const block = new THREE.Mesh(blockGeo, mats.dark);
    block.position.set((road[i].x + road[i + 1].x) / 2, 0.63, inner * 0.18);
    group.add(block);
    extras.push(block);
  }

  const linkGeo = linkGeometry(pitch, width);
  const linkMats = [mats.track, mats.rubber];
  const links = [];
  for (let i = 0; i < count; i++) {
    const link = new THREE.Mesh(linkGeo, linkMats);
    group.add(link);
    links.push(link);
  }

  const pins = Array.from({ length: count }, () => ({ x: 0, y: 0 }));
  function update(distance) {
    // Moving forward, the ground run slides backwards relative to the hull.
    for (let i = 0; i < count; i++) sampleLoop(loop, i * pitch - distance, pins[i]);
    for (let i = 0; i < count; i++) {
      const a = pins[i];
      const b = pins[(i + 1) % count];
      links[i].position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
      links[i].rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    }
    for (const w of wheels) w.rotation.z = -distance / w.userData.radius;
  }
  update(0);

  return { group, wheels, links, extras, update };
}
