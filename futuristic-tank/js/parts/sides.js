import * as THREE from 'three';
import { V, box, strip } from './util.js';
import { TRACK_Z, HULL_REAR, WHEELS } from './constants.js';

// Side skirts (armoured sponsons over the tracks) with their front noses.
//
// Everything is modelled for the right-hand sponson in a local frame whose
// +z points outwards (z = -0.41 inner face, +0.41 outer face, i.e. world
// z 1.21..2.03 around TRACK_Z). The left sponson reuses the same build inside
// a child group mirrored with scale.z = -1 (the detached group itself keeps a
// positive scale so the explosion can re-parent it safely).
//
// Layers (concept-side.jpg / concept-3q.jpg):
//  - upper body: side profile from the ledge (y 1.0, 1.34 at the rear) up to
//    the top line, with a big top-outer chamfer band;
//  - lower plate: under the ledge down to y 0.49, leaning inwards, with the
//    long diagonal rear cut-out that shows the raised sprocket;
//  - nose: an open hood over the raised idler (top slab + outer and inner
//    cheek plates, dark inside) so the track wraps visibly under it.

const Z_IN = -0.41;
const Z_OUT = 0.41;
const BAND_CZ = 0.22; // how far the top chamfer band reaches in across z

const IDLER = WHEELS.find((w) => w.type === 'idler');
// Underside of the nose hood: just above the track wrapped round the idler
// (link thickness ~0.12 plus a hair of clearance).
const NOSE_UNDER = IDLER.y + IDLER.r + 0.13;
const NOSE_X = 3.66; // seam between the nose hood and the skirt body
const NOSE_FRONT = 4.18; // top-front corner of the nose

// Top line of the sponson (side view).
const TOP = [[NOSE_FRONT, 1.64], [2.14, 2.125], [1.55, 2.25], [HULL_REAR + 0.12, 2.25]];
function topY(x) {
  for (let i = 0; i < TOP.length - 1; i++) {
    const [x0, y0] = TOP[i];
    const [x1, y1] = TOP[i + 1];
    if (x <= x0 && x >= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return x > TOP[0][0] ? TOP[0][1] : TOP[TOP.length - 1][1];
}

// ---------- Geometry helper ----------

// Prism from a CCW side-view (x, y) polygon spanning z0..z1, where z1 is the
// outer face. chamfer[i] = [d, cz, dIn, czIn] for edge i (pts[i] -> pts[i+1]):
// towards the outer face that edge is pulled in by d, starting cz before z1
// (d == cz gives a 45° chamfer); dIn / czIn (optional) do the same towards
// the inner face z0. `warp(p)` may move
// vertices before normals are computed. Flat-shaded, box-projected UVs in
// world units (the armour grime map is set up for that).
function chamferPrism(pts, z0, z1, chamfer, warp) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % n];
    area += ax * by - bx * ay;
  }
  if (area <= 0) throw new Error('chamferPrism: polygon must be counter-clockwise');

  // Inward (left-hand) unit normal and line constant of every edge.
  const edges = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    return { nx, ny, c: a[0] * nx + a[1] * ny };
  });

  const zs = new Set([z0, z1]);
  for (const [d, cz, dIn = 0, czIn = 0] of chamfer) {
    if (d > 0 && z1 - cz > z0) zs.add(z1 - cz);
    if (dIn > 0 && z0 + czIn < z1) zs.add(z0 + czIn);
  }
  const ramp = (t) => Math.min(1, Math.max(0, t));
  const levels = [...zs].sort((a, b) => a - b).map((z) => {
    const off = chamfer.map(([d, cz, dIn = 0, czIn = 0]) =>
      (d > 0 ? d * ramp((z - (z1 - cz)) / cz) : 0) + (dIn > 0 ? dIn * ramp((z0 + czIn - z) / czIn) : 0));
    const poly = pts.map((p, i) => {
      const e1 = edges[(i - 1 + n) % n];
      const e2 = edges[i];
      const c1 = e1.c + off[(i - 1 + n) % n];
      const c2 = e2.c + off[i];
      const det = e1.nx * e2.ny - e1.ny * e2.nx;
      if (Math.abs(det) < 1e-9) return [p[0] + e2.nx * off[i], p[1] + e2.ny * off[i]];
      return [(c1 * e2.ny - c2 * e1.ny) / det, (e1.nx * c2 - e2.nx * c1) / det];
    });
    return { z, poly };
  });

  const pos = [];
  const tri = (a, b, c, expect) => {
    const ab = b.clone().sub(a);
    const ac = c.clone().sub(a);
    const nrm = ab.cross(ac);
    if (nrm.lengthSq() < 1e-14) return;
    if (nrm.dot(expect) < 0) [b, c] = [c, b];
    for (const v of [a, b, c]) pos.push(v.x, v.y, v.z);
  };
  const P = (lv, i) => V(lv.poly[i][0], lv.poly[i][1], lv.z);

  // Caps.
  const capTris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const [lv, expect] of [[levels[0], V(0, 0, -1)], [levels[levels.length - 1], V(0, 0, 1)]]) {
    for (const [a, b, c] of capTris) tri(P(lv, a), P(lv, b), P(lv, c), expect);
  }
  // Walls between consecutive levels.
  for (let k = 0; k < levels.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const out = V(-edges[i].nx, -edges[i].ny, 0);
      const a0 = P(levels[k], i);
      const b0 = P(levels[k], j);
      const a1 = P(levels[k + 1], i);
      const b1 = P(levels[k + 1], j);
      tri(a0, b0, b1, out);
      tri(a0, b1, a1, out);
    }
  }

  if (warp) {
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      v.set(pos[i], pos[i + 1], pos[i + 2]);
      warp(v);
      pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal.array;
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) {
    const ax = Math.abs(nrm[i]);
    const ay = Math.abs(nrm[i + 1]);
    const az = Math.abs(nrm[i + 2]);
    if (az >= ax && az >= ay) uv.push(pos[i], pos[i + 1]);
    else if (ax >= ay) uv.push(pos[i + 2], pos[i + 1]);
    else uv.push(pos[i], pos[i + 2]);
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return { geo, levels };
}

// y of the top chain of a polygon at x (max y over the edges spanning x).
function chainTopY(poly, x) {
  let best = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    if ((x - ax) * (x - bx) > 0 || ax === bx) continue;
    best = Math.max(best, ay + ((by - ay) * (x - ax)) / (bx - ax));
  }
  return best;
}

// Orient a mesh so its local x runs along `along`, local z along `normal`.
function orient(mesh, pos, along, normal) {
  const z = normal.clone().normalize();
  const x = along.clone().sub(z.clone().multiplyScalar(along.dot(z))).normalize();
  const y = z.clone().cross(x);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  mesh.position.copy(pos);
  return mesh;
}

export function buildSides({ mats, body, detach }) {
  for (const s of [-1, 1]) {
    // ================= Skirt (upper body + lower plate) =================
    const skirt = new THREE.Group();
    skirt.position.z = s * TRACK_Z;
    body.add(skirt);
    const sk = new THREE.Group();
    sk.scale.z = s; // mirror the right-hand build for the left side
    skirt.add(sk);

    // ---- Upper body ----
    const upperPts = [
      [HULL_REAR, 1.34], [-3.0, 1.34], [-2.57, 1.0], [NOSE_X, 1.0],
      [NOSE_X, topY(NOSE_X)], [2.14, topY(2.14)], [1.55, 2.25],
      [HULL_REAR + 0.12, 2.25], [HULL_REAR, 2.1],
    ];
    const band = [0.2, 0.24, 0.27]; // band width on the front slope / knee / flat top
    const upperCh = [
      [0.02, 0.02], [0.02, 0.02], [0.02, 0.02], [0, 0],
      [band[0], BAND_CZ], [band[1], BAND_CZ], [band[2], BAND_CZ],
      [0.12, 0.12], [0.03, 0.03],
    ];
    const upper = chamferPrism(upperPts, Z_IN, Z_OUT, upperCh);
    sk.add(new THREE.Mesh(upper.geo, mats.armor));
    const outerPoly = upper.levels[upper.levels.length - 1].poly; // outline on the outer face
    const bandLow = (x) => chainTopY(outerPoly, x); // lower edge of the band on the outer face

    // ---- Lower plate (leans inwards; diagonal rear cut-out) ----
    // Kept shallow enough that the road-wheel hubs (outer end ~0.32 out from
    // TRACK_Z) stay behind it.
    const lean = (y) => 0.045 + 0.07 * Math.min(0.6, Math.max(0, 1.0 - y));
    const lowerPts = [
      [-2.43, 0.49], [3.04, 0.49], [3.74, 0.97], [3.74, 1.0],
      [-2.57, 1.0], [-3.0, 1.34], [-3.96, 1.34],
    ];
    const lowerCh = [[0.03, 0.03], [0.03, 0.03], [0, 0], [0, 0], [0, 0], [0, 0], [0.03, 0.03]];
    const lower = chamferPrism(lowerPts, Z_IN, Z_OUT, lowerCh, (p) => {
      p.z -= lean(p.y) * (p.z - Z_IN) / (Z_OUT - Z_IN);
    });
    sk.add(new THREE.Mesh(lower.geo, mats.armorPlate));
    const lowZ = (y) => Z_OUT - lean(y); // outer face of the lower plate

    // ---- Panel seams (S4) ----
    const seamW = 0.022;
    const seam = (a, b, w = seamW) => sk.add(strip(a, b, mats.seam, w));
    const zF = Z_OUT; // outer face
    // Lower edge of the band, all along.
    {
      const xs = [NOSE_X, 2.14, 1.55, HULL_REAR + 0.06];
      for (let i = 0; i < xs.length - 1; i++) {
        seam(V(xs[i], bandLow(xs[i]), zF), V(xs[i + 1], bandLow(xs[i + 1]), zF), 0.018);
      }
    }
    // Vertical seams, continued across the band.
    const acrossBand = (x) => seam(V(x, bandLow(x), zF), V(x, topY(x), Z_OUT - BAND_CZ));
    for (const x of [NOSE_X, 2.14, 0.08, -1.71]) acrossBand(x);
    seam(V(NOSE_X, 1.0, zF), V(NOSE_X, bandLow(NOSE_X), zF));
    for (const x of [0.08, -1.71]) seam(V(x, 1.0, zF), V(x, bandLow(x), zF));
    // 2.14: notch down to the ledge.
    seam(V(2.14, bandLow(2.14), zF), V(2.14, 1.24, zF));
    seam(V(2.14, 1.24, zF), V(1.84, 1.0, zF));
    // Rear panel: horizontal + diagonal.
    seam(V(-2.45, 1.79, zF), V(HULL_REAR + 0.02, 1.79, zF));
    seam(V(-2.45, 1.79, zF), V(-1.73, 1.37, zF));
    // Shadow line in the ledge between the upper panels and the lower plate.
    seam(V(-2.57, 0.995, Z_OUT - 0.03), V(NOSE_X, 0.995, Z_OUT - 0.03), 0.025);
    seam(V(-3.0, 1.335, Z_OUT - 0.03), V(-2.57, 0.995, Z_OUT - 0.03), 0.025);
    seam(V(HULL_REAR + 0.03, 1.335, Z_OUT - 0.03), V(-3.0, 1.335, Z_OUT - 0.03), 0.025);
    // Lower plate verticals and the front diagonal.
    for (const x of [1.6, 0.08, -1.71]) seam(V(x, 0.52, lowZ(0.52)), V(x, 0.99, lowZ(0.99)));
    seam(V(2.54, 0.99, lowZ(0.99)), V(1.74, 0.52, lowZ(0.52)));

    // ---- Light strips under the ledge, set in dark slots (S5) ----
    for (const [x0, x1, y] of [[3.53, 2.55, 1.0], [-0.07, -1.62, 1.0], [-3.07, -3.97, 1.34]]) {
      const slot = box(Math.abs(x1 - x0) + 0.05, 0.075, 0.02, mats.seam);
      slot.position.set((x0 + x1) / 2, y + 0.03, Z_OUT - 0.004);
      sk.add(slot);
      sk.add(strip(V(x0, y + 0.035, Z_OUT - 0.005), V(x1, y + 0.035, Z_OUT - 0.005), mats.glow, 0.034));
    }

    // ---- Side vent housing built into the band (S6) ----
    {
      const x0 = -2.74;
      const x1 = -1.68;
      const yTop = 2.26;
      const yBot = 2.25 - band[2] + 0.01;
      const zOut = Z_OUT - 0.01;
      const ch = 0.19; // sloped outer-top face carrying the slots
      const housing = chamferPrism(
        [[x0, yBot], [x1, yBot], [x1, yTop], [x0, yTop]],
        Z_OUT - 0.4, zOut,
        [[0, 0], [0.05, 0.05], [ch, ch], [0.05, 0.05]],
      );
      sk.add(new THREE.Mesh(housing.geo, mats.armor));
      const across = V(0, ch, -ch); // up the sloped face
      const normal = V(0, 1, 1);
      for (let i = 0; i < 6; i++) {
        const slot = box(0.2, 0.04, 0.012, mats.seam);
        const c = V(x0 + 0.21 + i * 0.128, yTop - ch / 2, zOut - ch / 2);
        sk.add(orient(slot, c, across, normal));
      }
    }

    // ---- Small panel details (S7) ----
    // Points on the band: t = 0 at its lower edge (outer face), 1 at the top.
    const bandPoint = (x, t) => {
      const yb = bandLow(x);
      return V(x, yb + (topY(x) - yb) * t, Z_OUT - BAND_CZ * t);
    };
    const bandNormal = (x) => {
      const a = bandPoint(x, 0);
      const b = bandPoint(x, 1);
      const across = b.clone().sub(a);
      const along = bandPoint(x - 0.1, 0).sub(a);
      return { along: along.normalize(), normal: along.clone().cross(across).normalize().multiplyScalar(-1) };
    };
    // "IIII" badge on the rear band.
    for (let i = 0; i < 4; i++) {
      const x = -3.93 - i * 0.065;
      const { normal } = bandNormal(x);
      const m = box(0.13, 0.032, 0.012, mats.seam); // local x runs across the band
      const a = bandPoint(x, 0.25);
      const b = bandPoint(x, 0.75);
      sk.add(orient(m, a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), normal));
    }
    // Plate with two grooves on the front band.
    {
      const xc = 1.85;
      const { along, normal } = bandNormal(xc);
      const plate = box(0.5, 0.15, 0.016, mats.armorPlate);
      sk.add(orient(plate, bandPoint(xc, 0.5), along, normal));
      for (const t of [0.36, 0.64]) {
        const g = box(0.44, 0.016, 0.02, mats.seam);
        sk.add(orient(g, bandPoint(xc, t), along, normal));
      }
    }
    // "=" badge, small recesses and the slot on the front lower plate.
    for (const [x, y, w, h] of [[0.36, 1.66, 0.17, 0.045], [0.36, 1.74, 0.17, 0.045]]) {
      const m = box(w, h, 0.02, mats.metal);
      m.position.set(x, y, Z_OUT + 0.002);
      sk.add(m);
    }
    for (const [x, y, w, h] of [[1.95, 1.24, 0.16, 0.035], [-2.65, 1.67, 0.16, 0.04]]) {
      const m = box(w, h, 0.016, mats.seam);
      m.position.set(x, y, Z_OUT);
      sk.add(m);
    }
    {
      const m = box(0.05, 0.2, 0.016, mats.seam);
      m.position.set(2.68, 0.67, lowZ(0.67));
      m.rotation.x = Math.atan(0.07); // follow the plate's lean
      sk.add(m);
    }
    // Bolt dots near panel corners.
    const boltGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.02, 8).rotateX(Math.PI / 2);
    for (const [x, y] of [[3.55, 1.48], [2.06, 1.78], [0.16, 1.86], [-1.63, 1.86], [-1.8, 1.86], [-4.3, 1.62], [2.06, 1.1], [0.0, 1.1], [-1.63, 1.1]]) {
      const b = new THREE.Mesh(boltGeo, mats.dark);
      b.position.set(x, y, Z_OUT + 0.004);
      sk.add(b);
    }

    // ---- Top cover plate + light strip on the front slope (S8) ----
    {
      const xa = 3.95;
      const xb = 2.32;
      const ang = Math.atan2(topY(xb) - topY(xa), xb - xa) + Math.PI; // slope angle (rises to the rear)
      const len = Math.hypot(xa - xb, topY(xb) - topY(xa));
      const plate = box(len, 0.03, 0.44, mats.armorPlate);
      const xc = (xa + xb) / 2;
      plate.position.set(xc, topY(xc) + 0.015 / Math.cos(ang), -0.1);
      plate.rotation.z = ang;
      sk.add(plate);
      const zs = 0.14;
      sk.add(strip(V(xa - 0.05, topY(xa - 0.05) + 0.018, zs), V(xb + 0.15, topY(xb + 0.15) + 0.018, zs), mats.glow, 0.034));
    }

    detach(skirt, { up: [5, 8], out: [7, 11], spin: 3, trail: true });

    // ================= Nose hood over the idler =================
    const nose = new THREE.Group();
    nose.position.z = s * TRACK_Z;
    body.add(nose);
    const nz = new THREE.Group();
    nz.scale.z = s;
    nose.add(nz);

    // Top slab: band chamfer continues from the skirt, thin lip at the front.
    const slab = chamferPrism(
      [[NOSE_X, NOSE_UNDER], [NOSE_FRONT - 0.03, NOSE_UNDER], [NOSE_FRONT, topY(NOSE_FRONT)], [NOSE_X, topY(NOSE_X)]],
      Z_IN, Z_OUT,
      [[0, 0], [0.03, 0.03], [0.17, BAND_CZ, 0.1, 0.1], [0, 0]],
    );
    nz.add(new THREE.Mesh(slab.geo, mats.armor));
    // Outer cheek: carries the skirt face down to the ledge line.
    const cheek = chamferPrism(
      [[NOSE_X, 0.97], [4.0, 0.97], [4.1, NOSE_UNDER], [NOSE_X, NOSE_UNDER]],
      Z_OUT - 0.1, Z_OUT,
      [[0.02, 0.02], [0.03, 0.03], [0, 0], [0, 0]],
    );
    nz.add(new THREE.Mesh(cheek.geo, mats.armor));
    // Inner cheek: short, front edge swept back.
    const inner = chamferPrism(
      [[NOSE_X, 1.12], [3.82, 1.12], [NOSE_FRONT - 0.05, NOSE_UNDER], [NOSE_X, NOSE_UNDER]],
      Z_IN, Z_IN + 0.05,
      [[0, 0], [0, 0], [0, 0], [0, 0]],
    );
    nz.add(new THREE.Mesh(inner.geo, mats.armor));
    // Dark inside of the hood: back wall and ceiling.
    const back = box(0.02, NOSE_UNDER - 1.0, Z_OUT - Z_IN - 0.1, mats.dark);
    back.position.set(NOSE_X + 0.011, (NOSE_UNDER + 1.0) / 2, 0);
    nz.add(back);
    const ceil = box(NOSE_FRONT - NOSE_X - 0.08, 0.012, Z_OUT - Z_IN - 0.1, mats.dark);
    ceil.position.set((NOSE_X + NOSE_FRONT - 0.08) / 2, NOSE_UNDER - 0.008, 0);
    nz.add(ceil);

    detach(nose, { up: [4, 7], out: [8, 12], spin: 5, trail: true });
  }

  return {};
}
