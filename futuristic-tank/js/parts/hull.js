import * as THREE from 'three';
import { V, extrudeProfile, box, cylX, strip } from './util.js';
import { HULL_TOP, TURRET_POS, HULL_REAR } from './constants.js';

// Hull core (centre section, z ~ +-1.2, between the side sponsons), the low
// chevron "beak" front with its faceted glacis, glacis intakes and step
// plates, turret ring, flat rear deck plates and rear lights.

// Build a flat-shaded mesh from convex planar polygons. Each face is
// { pts: [Vector3...], out: Vector3 } where `out` is any direction pointing
// out of the solid; the winding is flipped to match it. UVs are planar
// projections in world units (like the extruded parts) so the grime map
// tiles the same way.
function facetGeometry(faces) {
  const pos = [];
  const uv = [];
  const n = new THREE.Vector3();
  for (const { pts, out } of faces) {
    const tris = [];
    for (let i = 1; i < pts.length - 1; i++) tris.push([pts[0], pts[i], pts[i + 1]]);
    // Face normal (Newell) decides the winding and the UV projection.
    n.set(0, 0, 0);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    }
    const flip = n.dot(out) < 0;
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    const proj = ax >= ay && ax >= az ? (p) => [p.z, p.y] : ay >= az ? (p) => [p.x, p.z] : (p) => [p.x, p.y];
    for (const t of tris) {
      const tri = flip ? [t[0], t[2], t[1]] : t;
      for (const p of tri) {
        pos.push(p.x, p.y, p.z);
        uv.push(...proj(p));
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals(); // non-indexed -> flat facets
  return geo;
}

// Faces of a closed convex polyhedron given as vertex lists; outward
// direction taken from the solid's centroid.
function convexFaces(polys) {
  const c = new THREE.Vector3();
  let k = 0;
  for (const p of polys) for (const v of p) { c.add(v); k++; }
  c.multiplyScalar(1 / k);
  return polys.map((pts) => {
    const fc = pts.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    return { pts, out: fc.sub(c) };
  });
}

// Height of the plane through a, b, c at (x, z).
function planeY(a, b, c) {
  const nrm = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  return (x, z) => a.y - (nrm.x * (x - a.x) + nrm.z * (z - a.z)) / nrm.y;
}

// Clip a convex plan polygon [[x, z]...] to one side of the line x = x0.
function clipX(poly, x0, keep) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (keep(a[0])) out.push(a);
    if (keep(a[0]) !== keep(b[0]) && a[0] !== x0 && b[0] !== x0) {
      const t = (x0 - a[0]) / (b[0] - a[0]);
      out.push([x0, a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

export function buildHull({ mats, body, detach }) {
  const W = 1.2; // half width of the hull core (sponsons start at ~1.21)
  const BREAK_X = 1.75; // where the glacis leaves the deck
  const BOTTOM = 0.75;
  const rear = HULL_REAR + 0.05; // + 0.05 bevel = HULL_REAR

  // ---------- Hull core (deck + rear) ----------
  const hullCore = new THREE.Mesh(
    extrudeProfile([[rear, BOTTOM], [BREAK_X - 0.05, BOTTOM], [BREAK_X - 0.05, HULL_TOP - 0.05],
      [rear + 0.1, HULL_TOP - 0.05], [rear, HULL_TOP - 0.18]], 2 * W - 0.1, 0.05),
    mats.armor,
  );
  body.add(hullCore);
  detach(hullCore, { up: [2.5, 3.5], out: [0, 0.4], spin: 0.25, bounce: 0.12, heavy: true });

  // ---------- Chevron beak / glacis ----------
  // Seen from above the front is an arrow: tip on the centre-line, edges
  // sweeping back to the sponson inner faces. The upper surface is a shallow
  // ridge (crease on the centre-line) that folds into a plain slope behind
  // the line tip-corner -> rear centre. Below a short front band, a dark
  // V plate runs down and back under the hull.
  const tipT = V(4.02, 1.3, 0); // tip, top edge
  const tipB = V(3.99, 1.12, 0); // tip, bottom of the front band
  const crease = V(BREAK_X, HULL_TOP, 0); // crease meets the deck
  const lowC = V(3.2, BOTTOM, 0);
  const side = (s) => ({
    t: V(3.66, 1.4, s * W), // outer front corner, top
    b: V(3.64, 1.23, s * W), // outer front corner, band bottom
    r: V(BREAK_X, HULL_TOP, s * W), // rear outer corner on the deck
    l: V(3.0, BOTTOM, s * W), // lower plate meets the floor
    q: V(BREAK_X, BOTTOM, s * W),
  });
  const L = side(-1);
  const R = side(1);
  const beakPolys = [
    // upper facets (crease ridge) and the slopes behind the fold lines
    [tipT, R.t, crease], [R.t, R.r, crease],
    [tipT, crease, L.t], [L.t, crease, L.r],
    // front band and lower V plate
    [tipT, tipB, R.b, R.t], [tipT, L.t, L.b, tipB],
    [tipB, lowC, R.l, R.b], [tipB, L.b, L.l, lowC],
    // closing faces (mostly hidden by the sponsons and the hull core)
    [R.t, R.b, R.l, R.q, R.r], [L.t, L.r, L.q, L.l, L.b],
    [lowC, L.l, L.q, R.q, R.l],
    [crease, R.r, R.q, L.q, L.r],
  ];
  const beak = new THREE.Mesh(facetGeometry(convexFaces(beakPolys)), mats.armor);
  hullCore.add(beak);

  // Glacis height behind the fold lines (plain slope, independent of z).
  const slope = (HULL_TOP - R.t.y) / (R.t.x - BREAK_X);
  const glacisY = (x) => (x <= BREAK_X ? HULL_TOP : HULL_TOP - slope * (x - BREAK_X));
  const glacisAngle = -Math.atan(slope);
  // Height of the front facets (in front of the fold lines).
  const facetY = { 1: planeY(tipT, R.t, crease), [-1]: planeY(tipT, L.t, crease) };

  // Small cyan dash on the far (+z) facet near the tip, parallel to the
  // front edge (the concept shows none on the near facet).
  {
    const fy = facetY[1];
    const edgeX = (z) => tipT.x + (R.t.x - tipT.x) * (z / W) - 0.18;
    const z0 = 0.34;
    const z1 = 0.58;
    beak.add(strip(V(edgeX(z0), fy(edgeX(z0), z0) + 0.012, z0), V(edgeX(z1), fy(edgeX(z1), z1) + 0.012, z1), mats.glow, 0.03));
  }

  for (const s of [-1, 1]) {
    // Dark round sensor/headlight in the pocket at the inner corner of each
    // sponson nose, on a small housing over the beak's outer corner.
    const housing = box(0.2, 0.17, 0.2, mats.dark);
    housing.position.set(3.56, 1.53, s * 1.08);
    beak.add(housing);
    const lens = cylX(0.065, 0.06, mats.lens, 16);
    lens.position.set(3.68, 1.56, s * 1.08);
    beak.add(lens);
    const bezel = cylX(0.085, 0.03, mats.metal, 16);
    bezel.position.set(3.66, 1.56, s * 1.08);
    beak.add(bezel);
  }

  // ---------- Step plates with intakes on the glacis ----------
  // A raised plate either side of the centre crease, from just ahead of the
  // turret ring down the glacis to a front riser at x ~2.95 (where the
  // crease ends). Each holds a recessed grille (slats along z) high on the
  // glacis. Near (-z) side: a short light strip; far (+z) side: a round lamp.
  const PLATE_T = 0.06; // above the plain glacis slope
  const zi = 0.025;
  const zo = 1.1;
  const plan = [[1.15, zi], [2.95, zi], [2.95, 0.7], [2.62, zo], [1.15, zo]];
  for (const s of [-1, 1]) {
    const plate = new THREE.Group();
    body.add(plate);
    const pt = (x, z, dy) => V(x, glacisY(x) + dy, s * z);
    const faces = [];
    for (const keep of [(x) => x <= BREAK_X + 1e-6, (x) => x >= BREAK_X - 1e-6]) {
      const part = clipX(plan, BREAK_X, keep);
      const c = part.reduce((acc, [x, z]) => [acc[0] + x / part.length, acc[1] + z / part.length], [0, 0]);
      const flat = keep(BREAK_X - 1);
      const up = new THREE.Vector3(flat ? 0 : slope, 1, 0);
      faces.push({ pts: part.map(([x, z]) => pt(x, z, PLATE_T)), out: up });
      faces.push({ pts: part.map(([x, z]) => pt(x, z, -0.03)), out: up.clone().negate() });
      for (let i = 0; i < part.length; i++) {
        const [x0, z0] = part[i];
        const [x1, z1] = part[(i + 1) % part.length];
        if (Math.abs(x0 - BREAK_X) < 1e-6 && Math.abs(x1 - BREAK_X) < 1e-6) continue; // internal seam
        const out = new THREE.Vector3((x0 + x1) / 2 - c[0], 0, s * ((z0 + z1) / 2 - c[1]));
        faces.push({ pts: [pt(x0, z0, PLATE_T), pt(x1, z1, PLATE_T), pt(x1, z1, -0.03), pt(x0, z0, -0.03)], out });
      }
    }
    plate.add(new THREE.Mesh(facetGeometry(faces), mats.armorPlate));

    // Intake: a low hood on the plate whose forward-facing lip holds a dark
    // grille (slats along z), like the slots under the plate edges in the
    // concept. Built in slope-local (u along the slope, v normal) coordinates.
    const wid = 0.5;
    const intake = new THREE.Group();
    const ix = 2.32;
    intake.position.set(ix, glacisY(ix) + PLATE_T, s * 0.78);
    intake.rotation.z = glacisAngle;
    const hood = new THREE.Mesh(
      extrudeProfile([[-0.26, -0.02], [0.12, -0.02], [0.07, 0.1], [-0.26, 0.0]], wid + 0.04, 0.012),
      mats.armorPlate,
    );
    intake.add(hood);
    const faceAngle = Math.atan2(0.05, 0.12); // lip face leans back from the normal
    const grille = new THREE.Group();
    grille.position.set(0.1, 0.04, 0);
    grille.rotation.z = faceAngle;
    const well = box(0.02, 0.11, wid, mats.seam);
    grille.add(well);
    for (const v of [-0.025, 0.025]) {
      const slat = box(0.016, 0.016, wid - 0.02, mats.dark);
      slat.position.set(0.006, v, 0);
      grille.add(slat);
    }
    intake.add(grille);
    plate.add(intake);

    const onPlate = (x, z, lift) => V(x, glacisY(x) + PLATE_T + lift, s * z);
    if (s < 0) {
      // Short strip bent over the glacis break.
      plate.add(strip(onPlate(1.98, 1.0, 0.01), onPlate(BREAK_X, 1.0, 0.01), mats.glow, 0.035));
      plate.add(strip(onPlate(BREAK_X, 1.0, 0.01), onPlate(1.5, 1.0, 0.01), mats.glow, 0.035));
    } else {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.03, 16), mats.glow);
      lamp.position.copy(onPlate(1.95, 0.62, 0.012));
      lamp.rotation.z = glacisAngle;
      plate.add(lamp);
    }

    detach(plate, { up: [5, 9], out: [3, 7], spin: 8 });
  }

  // ---------- Turret ring ----------
  // Wide, flat light base plate around the turret, plus a dark gap ring
  // right under it.
  const [tx, , tz] = TURRET_POS;
  const ringBase = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.52, 0.05, 48), mats.armorPlate);
  ringBase.position.set(tx, HULL_TOP + 0.02, tz);
  hullCore.add(ringBase);
  const ringEdge = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.012, 6, 64), mats.seam);
  ringEdge.rotation.x = Math.PI / 2;
  ringEdge.position.set(tx, HULL_TOP + 0.045, tz);
  hullCore.add(ringEdge);
  const gap = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.06, 48), mats.seam);
  gap.position.set(tx, HULL_TOP + 0.06, tz);
  hullCore.add(gap);

  // ---------- Rear deck: low flat plates with seams between them ----------
  const deck = new THREE.Group();
  body.add(deck);
  const segs = [[-2.12, -2.62], [-2.67, -3.03], [-3.08, -3.32], [-3.37, HULL_REAR + 0.32]];
  for (const [x0, x1] of segs) {
    const end = x1 === HULL_REAR + 0.32;
    const prof = end
      ? [[x1, HULL_TOP - 0.03], [x0, HULL_TOP - 0.03], [x0, HULL_TOP + 0.04], [x1 + 0.12, HULL_TOP + 0.04], [x1, HULL_TOP]]
      : [[x1, HULL_TOP - 0.03], [x0, HULL_TOP - 0.03], [x0, HULL_TOP + 0.04], [x1, HULL_TOP + 0.04]];
    const p = new THREE.Mesh(extrudeProfile(prof, 1.9, 0.012), mats.armorPlate);
    deck.add(p);
  }
  detach(deck, { up: [6, 10], out: [3, 6], spin: 6, trail: true });

  // ---------- Rear face: tail lights and seams ----------
  for (const s of [-1, 1]) {
    const tail = box(0.04, 0.12, 0.38, mats.tail);
    tail.position.set(HULL_REAR - 0.015, 2.0, s * 0.8);
    hullCore.add(tail);
    const rearSeam = box(0.02, 1.1, 0.03, mats.seam);
    rearSeam.position.set(HULL_REAR - 0.005, 1.45, s * 0.35);
    hullCore.add(rearSeam);
  }

  return { hullCore };
}
