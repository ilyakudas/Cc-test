// The tank model, built from code to match reference/concept-*.jpg.
// Axes: +x = forward, +y = up, +z = right side. Units ~ meters.
import * as THREE from 'three';
import { createTrack } from './tracks.js';

export const HULL_TOP = 2.38;
export const TRACK_Z = 1.62; // track / side-skirt center offset

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function createMaterials(tex) {
  const grimeWorld = tex.grime.clone(); // extrude UVs are in world units
  grimeWorld.repeat.set(0.3, 0.3);
  grimeWorld.needsUpdate = true;
  return {
    armor: new THREE.MeshStandardMaterial({ color: 0x5f656b, metalness: 0.6, roughness: 0.45, map: grimeWorld }),
    armorPlate: new THREE.MeshStandardMaterial({ color: 0x565c62, metalness: 0.6, roughness: 0.5, map: tex.grime }),
    dark: new THREE.MeshStandardMaterial({ color: 0x33373b, metalness: 0.6, roughness: 0.6 }),
    seam: new THREE.MeshStandardMaterial({ color: 0x17191b, metalness: 0.3, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.9, roughness: 0.28 }),
    track: new THREE.MeshStandardMaterial({ color: 0x2e3134, metalness: 0.7, roughness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x232527, metalness: 0.1, roughness: 0.85 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x4d5257, metalness: 0.6, roughness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x0a1a1c, emissive: 0x47f3ff, emissiveIntensity: 2.2, roughness: 0.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff2a2a, emissiveIntensity: 2 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 0.3, roughness: 0.08 }),
    _textures: [grimeWorld],
  };
}

// Extrude a side-view (x, y) profile across z, centered, with a one-step
// chamfer for the faceted hard-surface look.
function extrudeProfile(points, depth, bevel = 0.05) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function cylX(r, len, mat, seg = 20) {
  const g = new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

// Thin bar between two points (emissive light strips, rails).
function strip(from, to, mat, t = 0.04) {
  const dir = to.clone().sub(from);
  const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, dir.length()), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 0, 1), dir.normalize());
  return m;
}

// Slatted vent panel; the group's origin sits on the surface.
function vent(w, d, n, mats) {
  const g = new THREE.Group();
  const base = box(w, 0.07, d, mats.armorPlate);
  base.position.y = 0.035;
  g.add(base);
  const well = box(w * 0.86, 0.02, d * 0.8, mats.seam);
  well.position.y = 0.075;
  g.add(well);
  for (let i = 0; i < n; i++) {
    const s = box(w * 0.8 / n * 0.45, 0.05, d * 0.78, mats.dark);
    s.position.set(-w * 0.4 + (i + 0.5) * (w * 0.8 / n), 0.09, 0);
    s.rotation.z = 0.35;
    g.add(s);
  }
  return g;
}

// Outward miter offset of polygon vertex i (plan in x/z), matching how
// ExtrudeGeometry expands the outline by bevelSize.
function expandedVertex(plan, i, d) {
  const n = plan.length;
  const cx = plan.reduce((s, p) => s + p[0], 0) / n;
  const cz = plan.reduce((s, p) => s + p[1], 0) / n;
  const normal = (a, b) => {
    let nx = b[1] - a[1];
    let nz = -(b[0] - a[0]);
    const len = Math.hypot(nx, nz);
    nx /= len; nz /= len;
    const mx = (a[0] + b[0]) / 2 - cx;
    const mz = (a[1] + b[1]) / 2 - cz;
    if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
    return [nx, nz];
  };
  const p = plan[i];
  const n1 = normal(plan[(i - 1 + n) % n], p);
  const n2 = normal(p, plan[(i + 1) % n]);
  const sx = n1[0] + n2[0];
  const sz = n1[1] + n2[1];
  const k = (2 * d) / (sx * sx + sz * sz);
  return [p[0] + sx * k, p[1] + sz * k];
}

export function buildTank(tex) {
  const mats = createMaterials(tex);
  const root = new THREE.Group();
  root.name = 'tank';
  const body = new THREE.Group(); // pitches / rolls / vibrates on the move
  root.add(body);

  const detachables = [];
  const detach = (obj, blast = {}) => {
    obj.userData.blast = blast;
    detachables.push(obj);
    return obj;
  };

  // ---------- Hull core ----------
  const hullCore = new THREE.Mesh(
    extrudeProfile([[-4.15, 0.75], [3.2, 0.75], [4.0, 1.3], [4.1, 1.62], [2.25, 2.33], [-4.05, 2.33], [-4.15, 2.2]], 2.3, 0.05),
    mats.armor,
  );
  body.add(hullCore);
  detach(hullCore, { up: [2.5, 3.5], out: [0, 0.4], spin: 0.25, bounce: 0.12, heavy: true });

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.22, 0.12, 40), mats.dark);
  ring.position.set(-0.6, HULL_TOP + 0.02, 0);
  hullCore.add(ring);

  for (const s of [-1, 1]) {
    const tail = box(0.04, 0.12, 0.38, mats.tail);
    tail.position.set(-4.215, 2.0, s * 0.8);
    hullCore.add(tail);
    const rearSeam = box(0.02, 1.1, 0.03, mats.seam);
    rearSeam.position.set(-4.205, 1.45, s * 0.35);
    hullCore.add(rearSeam);
  }

  // Glacis helper: height of the upper front slope at x (plus a small lift).
  const glacisY = (x, lift = 0.06) => 2.33 - 0.384 * (x - 2.25) + lift;
  const glacisAngle = Math.atan(-0.384);

  for (const s of [-1, 1]) {
    hullCore.add(strip(V(2.6, glacisY(2.6, 0.07), s * 0.62), V(3.55, glacisY(3.55, 0.07), s * 0.62), mats.glow));
    hullCore.add(strip(V(1.2, HULL_TOP + 0.02, s * 1.05), V(-0.1, HULL_TOP + 0.02, s * 1.05), mats.glow, 0.035));
  }

  // Central ridge on the glacis.
  const ridge = new THREE.Mesh(
    extrudeProfile([[4.12, 1.5], [4.3, 1.65], [4.25, 1.9], [2.3, 2.55], [2.0, 2.45], [2.0, 2.3]], 0.6, 0.04),
    mats.armor,
  );
  body.add(ridge);
  detach(ridge, { up: [6, 9], out: [2, 5], spin: 6, trail: true });

  // Glacis vents.
  for (const s of [-1, 1]) {
    const v = vent(0.55, 0.45, 4, mats);
    v.position.set(2.95, glacisY(2.95, 0.04), s * 0.78);
    v.rotation.z = glacisAngle;
    body.add(v);
    detach(v, { up: [5, 9], out: [3, 7], spin: 8 });
  }

  // Driver hatch.
  const hatch = new THREE.Group();
  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.08, 8), mats.armorPlate);
  hatchLid.position.y = 0.04;
  hatch.add(hatchLid);
  const handle = box(0.3, 0.04, 0.05, mats.dark);
  handle.position.set(0, 0.1, 0);
  hatch.add(handle);
  hatch.position.set(1.65, HULL_TOP, -0.7);
  body.add(hatch);
  detach(hatch, { up: [8, 12], out: [2, 4], spin: 10 });

  // Rear engine deck.
  const engine = vent(1.5, 1.7, 7, mats);
  engine.position.set(-3.2, HULL_TOP, 0);
  body.add(engine);
  detach(engine, { up: [6, 10], out: [3, 6], spin: 6, trail: true });

  // ---------- Side skirts + front fender pods ----------
  const skirtProfile = [[-4.2, 0.6], [3.35, 0.6], [3.95, 1.2], [4.05, 1.62], [2.25, 2.28], [-4.05, 2.28], [-4.2, 2.13]];
  const skirtTopY = (x) => 2.28 - 0.3667 * (x - 2.25);
  for (const s of [-1, 1]) {
    const skirt = new THREE.Group();
    skirt.position.z = s * TRACK_Z;
    body.add(skirt);
    skirt.add(new THREE.Mesh(extrudeProfile(skirtProfile, 0.7, 0.06), mats.armor));

    const zFace = s * 0.415;
    for (const x of [2.27, 0.22, -1.58]) {
      const seam = box(0.035, 1.6, 0.02, mats.seam);
      seam.position.set(x, 1.45, zFace);
      skirt.add(seam);
    }
    const h1 = box(2.05, 0.03, 0.02, mats.seam);
    h1.position.set(1.245, 1.78, zFace);
    const h2 = box(2.5, 0.03, 0.02, mats.seam);
    h2.position.set(-2.85, 1.62, zFace);
    skirt.add(h1, h2);
    for (const [x, y] of [[0.55, 1.95], [-1.0, 1.3]]) {
      const mark = box(0.18, 0.05, 0.02, mats.seam);
      mark.position.set(x, y, zFace);
      skirt.add(mark);
    }

    const zs = s * 0.43;
    skirt.add(strip(V(3.55, 1.0, zs), V(2.7, 1.0, zs), mats.glow));
    skirt.add(strip(V(0.05, 1.0, zs), V(-1.45, 1.0, zs), mats.glow));
    skirt.add(strip(V(-2.95, 1.35, zs), V(-3.85, 1.35, zs), mats.glow));
    const zTop = s * 0.22;
    skirt.add(strip(V(2.5, skirtTopY(2.5) + 0.09, zTop), V(3.75, skirtTopY(3.75) + 0.09, zTop), mats.glow));

    const sideVent = vent(1.0, 0.5, 5, mats);
    sideVent.position.set(-2.35, 2.34, 0);
    skirt.add(sideVent);

    detach(skirt, { up: [5, 8], out: [7, 11], spin: 3, trail: true });

    // Fender pod with louvered front plates.
    const pod = new THREE.Group();
    pod.position.z = s * TRACK_Z;
    body.add(pod);
    pod.add(new THREE.Mesh(
      extrudeProfile([[3.5, 0.9], [4.3, 0.9], [4.52, 1.15], [4.47, 1.6], [3.65, 1.78], [3.5, 1.55]], 0.72, 0.04),
      mats.armor,
    ));
    const backing = box(0.05, 0.55, 0.7, mats.seam);
    backing.position.set(4.53, 1.36, 0);
    pod.add(backing);
    for (let i = 0; i < 3; i++) {
      const plate = box(0.16, 0.05, 0.8, mats.armorPlate);
      plate.position.set(4.6, 1.12 + i * 0.19, 0);
      plate.rotation.z = -0.35;
      pod.add(plate);
    }
    const podTopY = (x) => 1.78 - 0.2195 * (x - 3.65) + 0.07;
    pod.add(strip(V(3.8, podTopY(3.8), -s * 0.22), V(4.25, podTopY(4.25), -s * 0.22), mats.glow, 0.035));
    detach(pod, { up: [4, 7], out: [8, 12], spin: 5, trail: true });
  }

  // ---------- Turret ----------
  const turret = new THREE.Group();
  turret.position.set(-0.6, HULL_TOP + 0.08, 0);
  body.add(turret);

  // Top-face outline in plan (x, z); the chamfer widens it by TS mid-height.
  const plan = [[1.7, 0], [1.15, 0.7], [-0.5, 0.95], [-1.7, 0.9], [-2.0, 0.55], [-2.0, -0.55], [-1.7, -0.9], [-0.5, -0.95], [1.15, -0.7]];
  const TB = 0.3; // chamfer height
  const TD = 0.45; // vertical band height
  const TS = 0.32; // chamfer width
  const TOP = TD + 2 * TB;
  const tShape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
  const tGeo = new THREE.ExtrudeGeometry(tShape, {
    depth: TD, steps: 1, bevelEnabled: true, bevelThickness: TB, bevelSize: TS, bevelSegments: 1,
  });
  tGeo.rotateX(-Math.PI / 2);
  tGeo.translate(0, TB, 0);
  turret.add(new THREE.Mesh(tGeo, mats.armor));

  // Light strips on the turret's vertical band and front upper facets.
  const exp = plan.map((_, i) => expandedVertex(plan, i, TS + 0.015));
  const bandStrip = (i, j, y, t0 = 0.12, t1 = 0.88) => {
    const a = exp[i];
    const b = exp[j];
    turret.add(strip(
      V(a[0] + (b[0] - a[0]) * t0, y, a[1] + (b[1] - a[1]) * t0),
      V(a[0] + (b[0] - a[0]) * t1, y, a[1] + (b[1] - a[1]) * t1),
      mats.glow, 0.035,
    ));
  };
  bandStrip(1, 2, TB + 0.12);
  bandStrip(7, 8, TB + 0.12);
  bandStrip(2, 3, TB + 0.3, 0.1, 0.7);
  bandStrip(6, 7, TB + 0.3, 0.3, 0.9);
  bandStrip(4, 5, TB + 0.22, 0.3, 0.7);
  for (const j of [1, 8]) {
    const a = plan[0];
    const b = plan[j];
    const ea = exp[0];
    const eb = exp[j];
    const mid = (p, e) => [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2];
    const ma = mid(a, ea);
    const mb = mid(b, eb);
    const y = TB + TD + TB / 2 + 0.02;
    turret.add(strip(V(ma[0] + (mb[0] - ma[0]) * 0.3, y, ma[1] + (mb[1] - ma[1]) * 0.3),
      V(ma[0] + (mb[0] - ma[0]) * 0.85, y, ma[1] + (mb[1] - ma[1]) * 0.85), mats.glow, 0.035));
  }
  // Vertical panel seams on the band.
  for (const [i, j, t] of [[2, 3, 0.75], [6, 7, 0.25], [1, 2, 0.5], [7, 8, 0.5]]) {
    const a = exp[i];
    const b = exp[j];
    const seam = box(0.03, TD + 0.02, 0.03, mats.seam);
    seam.position.set(a[0] + (b[0] - a[0]) * t, TB + TD / 2, a[1] + (b[1] - a[1]) * t);
    turret.add(seam);
  }

  const topLight = box(0.22, 0.05, 0.1, mats.glow);
  topLight.position.set(0.55, TOP + 0.02, -0.5);
  turret.add(topLight);

  const turretVent = vent(0.7, 0.9, 5, mats);
  turretVent.position.set(-1.35, TOP, -0.3);
  turret.add(turretVent);
  detach(turretVent, { up: [8, 12], out: [3, 6], spin: 8 });

  const cupola = new THREE.Group();
  const cupolaLid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.08, 8), mats.armorPlate);
  cupolaLid.position.y = 0.04;
  cupola.add(cupolaLid);
  cupola.position.set(-0.75, TOP, 0.42);
  turret.add(cupola);
  detach(cupola, { up: [10, 14], out: [2, 4], spin: 10 });

  // Sensor head (scans slowly).
  const sensor = new THREE.Group();
  sensor.position.set(0.25, TOP, -0.15);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.16, 12), mats.dark);
  pedestal.position.y = 0.08;
  sensor.add(pedestal);
  const sensorHead = new THREE.Group();
  sensorHead.position.y = 0.16;
  sensor.add(sensorHead);
  const headBox = box(0.32, 0.22, 0.4, mats.dark);
  headBox.position.y = 0.11;
  sensorHead.add(headBox);
  const lens = cylX(0.075, 0.08, mats.lens, 16);
  lens.position.set(0.18, 0.11, -0.08);
  sensorHead.add(lens);
  const lensRing = cylX(0.09, 0.04, mats.metal, 16);
  lensRing.position.set(0.165, 0.11, -0.08);
  sensorHead.add(lensRing);
  const lensGlow = cylX(0.035, 0.05, mats.glow, 10);
  lensGlow.position.set(0.17, 0.12, 0.1);
  sensorHead.add(lensGlow);
  turret.add(sensor);
  detach(sensor, { up: [10, 14], out: [3, 6], spin: 10 });

  const antenna = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.95, 6), mats.metal);
  mast.position.y = 0.5;
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.06, 8), mats.dark);
  mastBase.position.y = 0.03;
  antenna.add(mast, mastBase);
  antenna.position.set(-1.0, TOP, 0.62);
  turret.add(antenna);
  detach(antenna, { up: [9, 13], out: [4, 7], spin: 12 });

  // ---------- Railgun ----------
  const gun = new THREE.Group(); // pivots for elevation
  gun.position.set(2.0, 0.52, 0);
  turret.add(gun);
  const mantlet = box(0.55, 0.44, 0.7, mats.armorPlate);
  mantlet.position.x = 0.02;
  gun.add(mantlet);
  const mantlet2 = box(0.3, 0.34, 0.5, mats.dark);
  mantlet2.position.x = 0.35;
  gun.add(mantlet2);
  const sleeve = cylX(0.12, 0.85, mats.dark);
  sleeve.position.x = 0.9;
  gun.add(sleeve);
  const coilGeo = new THREE.TorusGeometry(0.155, 0.03, 8, 20).rotateY(Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Mesh(coilGeo, mats.metal);
    c.position.x = 0.55 + i * 0.065;
    gun.add(c);
  }
  const tube = cylX(0.095, 1.85, mats.dark);
  tube.position.x = 2.15;
  gun.add(tube);
  for (const y of [0.155, -0.155]) {
    const rail = box(1.95, 0.05, 0.08, mats.armorPlate);
    rail.position.set(2.05, y, 0);
    gun.add(rail);
  }
  for (const x of [1.25, 1.85, 2.45]) {
    const bracket = box(0.07, 0.36, 0.1, mats.dark);
    bracket.position.x = x;
    gun.add(bracket);
  }
  const coil2Geo = new THREE.TorusGeometry(0.14, 0.026, 8, 18).rotateY(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(coil2Geo, mats.metal);
    c.position.x = 2.52 + i * 0.065;
    gun.add(c);
  }
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 18).rotateY(Math.PI / 2), mats.glow);
  glowRing.position.x = 2.95;
  gun.add(glowRing);
  const brake = box(0.5, 0.26, 0.3, mats.armorPlate);
  brake.position.x = 3.2;
  gun.add(brake);
  for (const x of [3.07, 3.2, 3.33]) {
    const slot = box(0.06, 0.18, 0.32, mats.seam);
    slot.position.x = x;
    gun.add(slot);
  }
  const bore = cylX(0.065, 0.04, mats.seam, 12);
  bore.position.x = 3.455;
  gun.add(bore);
  detach(gun, { up: [8, 12], out: [6, 9], spin: 7, trail: true });

  // The turret itself goes last so its children above leave first.
  detach(turret, { up: [11, 14], out: [1.5, 3.5], spin: 2.5, trail: true, delay: 0.05 });

  // ---------- Tracks ----------
  const left = createTrack({ z: -TRACK_Z, width: 0.72, mats });
  const right = createTrack({ z: TRACK_Z, width: 0.72, mats });
  for (const t of [left, right]) {
    body.add(t.group);
    for (const w of t.wheels) detach(w, { up: [3, 7], out: [4, 9], spin: 9, bounce: 0.4 });
    for (const l of t.links) detach(l, { up: [2, 7], out: [2, 8], spin: 12, bounce: 0.25 });
  }

  root.traverse((o) => {
    if (o.isMesh) {
      const isLight = o.material === mats.glow || o.material === mats.tail;
      o.castShadow = !isLight;
      o.receiveShadow = !isLight;
    }
  });

  const glowBase = mats.glow.emissiveIntensity;

  function update(dt, state, time) {
    left.update(state.distL);
    right.update(state.distR);
    turret.rotation.y = state.turret;
    gun.rotation.z = state.gun;
    sensorHead.rotation.y = Math.sin(time * 0.7) * 0.7;
    mats.glow.emissiveIntensity = glowBase * (0.88 + 0.12 * Math.sin(time * 2.2));
  }

  function dispose() {
    const geos = new Set();
    const collect = (o) => o.traverse((c) => { if (c.geometry) geos.add(c.geometry); });
    collect(root);
    detachables.forEach(collect);
    geos.forEach((g) => g.dispose());
    for (const [k, m] of Object.entries(mats)) if (k !== '_textures') m.dispose();
    mats._textures.forEach((t) => t.dispose());
  }

  return { root, body, turret, gun, detachables, mats, update, dispose };
}
