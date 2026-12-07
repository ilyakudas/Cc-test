import * as THREE from 'three';
import { V, extrudeProfile, box, cylX, strip, vent, expandedVertex } from './util.js';
import { HULL_TOP, TRACK_Z, TURRET_POS } from './constants.js';

// Side skirts (armored sponsons over the tracks) and front fender pods.
export function buildSides({ mats, body, detach }) {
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

  return {};
}
