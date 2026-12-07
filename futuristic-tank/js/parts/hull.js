import * as THREE from 'three';
import { V, extrudeProfile, box, cylX, strip, vent, expandedVertex } from './util.js';
import { HULL_TOP, TRACK_Z, TURRET_POS } from './constants.js';

// Hull core, turret ring, rear lights, glacis ridge / vents / strips,
// driver hatch and rear engine deck.
export function buildHull({ mats, body, detach }) {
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

  return { hullCore };
}
