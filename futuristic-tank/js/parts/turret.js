import * as THREE from 'three';
import { V, extrudeProfile, box, cylX, strip, vent, expandedVertex } from './util.js';
import { HULL_TOP, TRACK_Z, TURRET_POS } from './constants.js';
import { buildGun } from './gun.js';

// Turret shell, light strips, seams, hatches, vent, sensor head, antenna.
// Also mounts the gun (built in gun.js) at the mantlet pivot.
export function buildTurret({ mats, body, detach }) {
  // ---------- Turret ----------
  const turret = new THREE.Group();
  turret.position.set(...TURRET_POS);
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

  // Gun elevation pivot (gun.js builds everything in front of it).
  const gun = buildGun({ mats, detach });
  gun.position.set(2.0, 0.52, 0);
  turret.add(gun);

  // The turret itself goes last so its children above leave first.
  detach(turret, { up: [11, 14], out: [1.5, 3.5], spin: 2.5, trail: true, delay: 0.05 });

  return { turret, gun, sensorHead };
}
