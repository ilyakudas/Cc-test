import * as THREE from 'three';
import { V, extrudeProfile, box, cylX, strip, vent, expandedVertex } from './util.js';
import { HULL_TOP, TRACK_Z, TURRET_POS } from './constants.js';

// Railgun: mantlet, coils, rails, barrel, muzzle brake.
// Local space: origin = elevation pivot, +x along the barrel.
// turret.js positions this group on the turret.
export function buildGun({ mats, detach }) {
  const gun = new THREE.Group(); // pivots for elevation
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

  return gun;
}
