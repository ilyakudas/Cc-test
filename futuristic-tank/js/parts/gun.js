import * as THREE from 'three';
import { extrudeProfile, box, cylX } from './util.js';

// Railgun: a boxy two-tier mantlet collar, then an open rectangular frame
// (top and bottom beams with two inner rods between them) carrying two coil
// packs wound round the rods inside the frame, ending in a chamfered muzzle
// block with a dark rectangular bore.
// Local space: origin = elevation pivot, +x along the barrel, axis at y=z=0.
// turret.js positions this group on the turret.

// Chamfered rectangle cross-section (z, y), centred on the axis.
// cz / cy: chamfer run across z and along y (cy defaults to cz).
function chamferRect(w, h, cz, cy = cz) {
  const a = w / 2;
  const b = h / 2;
  return [
    [-a + cz, -b], [a - cz, -b], [a, -b + cy], [a, b - cy],
    [a - cz, b], [-a + cz, b], [-a, b - cy], [-a, -b + cy],
  ];
}

// Prism along +x from x0 to x1 with the given (z, y) cross-section,
// shifted up by y.
function prismX(section, x0, x1, mat, y = 0) {
  const shape = new THREE.Shape(section.map(([z, sy]) => new THREE.Vector2(z, sy)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false });
  geo.rotateY(Math.PI / 2); // extrusion +z -> +x; section x -> -z (sections are symmetric)
  geo.translate(x0, y, 0);
  return new THREE.Mesh(geo, mat);
}

export function buildGun({ mats, detach }) {
  const gun = new THREE.Group(); // pivots for elevation

  // Frame (concept: ~0.35 tall, ~0.25 wide, armour grey).
  const FRAME_W = 0.26;
  const BEAM_H = 0.09;
  const BEAM_Y = 0.13; // beam centres; outer faces at +-0.175, inner at +-0.085
  const FRAME_X0 = -0.05; // starts inside the mantlet collar
  const FRAME_X1 = 3.0; // ends inside the muzzle block
  const FRAME_MID = (FRAME_X0 + FRAME_X1) / 2;
  const FRAME_LEN = FRAME_X1 - FRAME_X0;
  const MUZZLE_X0 = 2.94;
  const MUZZLE_TIP = 3.465; // keeps the muzzle where the concept has it

  // ---------- Mantlet: two-tier boxy collar, rear tier sunk in the turret nose ----------
  const mantlet = prismX(chamferRect(0.54, 0.5, 0.08, 0.1), -0.66, -0.3, mats.armor, 0.03);
  gun.add(mantlet);
  // Low ridge on the rear tier's top, rising back into the turret's front slope.
  const ridge = new THREE.Mesh(
    extrudeProfile([[-0.64, 0.27], [-0.4, 0.27], [-0.64, 0.34]], 0.14, 0.02),
    mats.armorPlate,
  );
  gun.add(ridge);
  // Front tier: heavily chamfered top and bottom (light top facet, dark
  // under-facet in the concept's side view).
  const collar = prismX(chamferRect(0.38, 0.45, 0.07, 0.14), -0.3, -0.01, mats.armorPlate, 0.01);
  gun.add(collar);
  // Seam between the tiers, and a recessed throat where the frame enters.
  const tierSeam = prismX(chamferRect(0.4, 0.47, 0.075, 0.145), -0.315, -0.295, mats.seam, 0.01);
  gun.add(tierSeam);
  const throat = prismX(chamferRect(FRAME_W + 0.04, 0.39, 0.04), -0.02, 0.0, mats.seam);
  gun.add(throat);

  // ---------- Open rectangular frame ----------
  const beamSection = chamferRect(FRAME_W, BEAM_H, 0.03);
  for (const y of [BEAM_Y, -BEAM_Y]) {
    gun.add(prismX(beamSection, FRAME_X0, FRAME_X1, mats.armorPlate, y));
  }
  // Thin centre web between the beams (side-on the concept frame is not
  // see-through) and two inner rods, one above the other.
  const web = box(FRAME_LEN, 2 * (BEAM_Y - BEAM_H / 2) + 0.01, 0.03, mats.armor);
  web.position.x = FRAME_MID;
  gun.add(web);
  for (const y of [0.042, -0.042]) {
    const rod = cylX(0.026, FRAME_LEN, mats.metal, 12);
    rod.position.set(FRAME_MID, y, 0);
    gun.add(rod);
  }

  // ---------- Coil packs (wound round the rods, inside the frame) ----------
  const coilGeo = new THREE.TorusGeometry(0.08, 0.02, 6, 22).rotateY(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.098, 0.098, 0.035, 16, 1, true).rotateZ(Math.PI / 2);
  const coilPack = (x0, n, pitch) => {
    const pack = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(coilGeo, mats.metal);
      c.position.x = x0 + i * pitch;
      pack.add(c);
    }
    // Open sleeve ends at both ends of the pack.
    for (const x of [x0 - pitch * 0.6, x0 + (n - 1) * pitch + pitch * 0.6]) {
      const cap = new THREE.Mesh(capGeo, mats.dark);
      cap.position.x = x;
      pack.add(cap);
    }
    gun.add(pack);
    return pack;
  };
  // Rear pack starts right at the mantlet face (concept world x 1.39 -> 2.39).
  const rearCoils = coilPack(0.045, 15, 0.067);
  // Front pack just behind the muzzle block (concept world x 3.9 -> 4.32).
  const frontCoils = coilPack(2.545, 6, 0.068);

  // ---------- Muzzle block ----------
  const muzzle = new THREE.Group();
  const blockSection = chamferRect(0.3, 0.36, 0.07, 0.08);
  muzzle.add(prismX(blockSection, MUZZLE_X0, 3.165, mats.armorPlate));
  muzzle.add(prismX(chamferRect(0.27, 0.33, 0.06, 0.07), 3.165, 3.19, mats.seam));
  muzzle.add(prismX(blockSection, 3.19, 3.405, mats.armorPlate));
  // Narrower chamfered nose.
  muzzle.add(prismX(chamferRect(0.25, 0.27, 0.06), 3.405, MUZZLE_TIP, mats.armorPlate));
  // Dark rectangular bore with small side notches on the front face.
  const bore = box(0.03, 0.15, 0.13, mats.seam);
  bore.position.x = MUZZLE_TIP - 0.012;
  muzzle.add(bore);
  const boreNotch = box(0.03, 0.08, 0.17, mats.seam);
  boreNotch.position.x = bore.position.x;
  muzzle.add(boreNotch);
  // Short raised fin on top at the block's seam.
  const fin = box(0.1, 0.035, 0.05, mats.armorPlate);
  fin.position.set(3.2, 0.18 + 0.0125, 0);
  muzzle.add(fin);
  gun.add(muzzle);

  // Muzzle block and coil packs fly off on their own; the rest goes with the gun.
  detach(muzzle, { up: [7, 11], out: [5, 8], spin: 9, trail: true });
  detach(frontCoils, { up: [6, 10], out: [4, 7], spin: 12 });
  detach(rearCoils, { up: [6, 10], out: [4, 7], spin: 10 });
  detach(gun, { up: [8, 12], out: [6, 9], spin: 7, trail: true });

  return gun;
}
