import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { V, box, cylX, strip } from './util.js';
import { TURRET_POS } from './constants.js';
import { buildGun } from './gun.js';

// Turret: a faceted, tapered lozenge built from convex hulls (flat-shaded
// planar facets), with the gun slot in the nose, light strips along the low
// crease, panel seams, roof sensor, glow box and antenna.
// Also mounts the gun (built in gun.js) at the mantlet pivot.
// Local space: origin = turret pivot (TURRET_POS), world x = local x - 0.6.

// Convex hull of points (with ±z mirroring) as a flat-shaded mesh with
// box-mapped UVs in world units (like ExtrudeGeometry, for the grime map).
function hullMesh(pts, mat, mirror = true) {
  const all = [];
  for (const [x, y, z] of pts) {
    all.push(V(x, y, z));
    if (mirror && z !== 0) all.push(V(x, y, -z));
  }
  const geo = new ConvexGeometry(all);
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    let u;
    let v;
    if (ax >= ay && ax >= az) { u = pos.getZ(i); v = pos.getY(i); }
    else if (ay >= az) { u = pos.getX(i); v = pos.getZ(i); }
    else { u = pos.getX(i); v = pos.getY(i); }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return new THREE.Mesh(geo, mat);
}

// Box with all edges chamfered by c (hard-surface look for small parts).
function chamferBox(w, h, d, c, mat) {
  const pts = [];
  const [a, b, e] = [w / 2, h / 2, d / 2];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push([sx * a, sy * (b - c), sz * (e - c)]);
    pts.push([sx * (a - c), sy * b, sz * (e - c)]);
    pts.push([sx * (a - c), sy * (b - c), sz * e]);
  }
  return hullMesh(pts, mat, false);
}

// Vertices of the convex polyhedron { p : n . p <= d for every plane }.
function planeVerts(planes) {
  const out = [];
  const m = new THREE.Matrix3();
  const p = new THREE.Vector3();
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      for (let k = j + 1; k < planes.length; k++) {
        const [a, b, c] = [planes[i], planes[j], planes[k]];
        m.set(a.n.x, a.n.y, a.n.z, b.n.x, b.n.y, b.n.z, c.n.x, c.n.y, c.n.z);
        if (Math.abs(m.determinant()) < 1e-6) continue;
        p.set(a.d, b.d, c.d).applyMatrix3(m.invert());
        if (!planes.every((q) => q.n.dot(p) <= q.d + 1e-5)) continue;
        if (!out.some((o) => Math.abs(o[0] - p.x) + Math.abs(o[1] - p.y) + Math.abs(o[2] - p.z) < 1e-4)) {
          out.push([p.x, p.y, p.z]);
        }
      }
    }
  }
  return out;
}

export function buildTurret({ mats, body, detach }) {
  const turret = new THREE.Group();
  turret.position.set(...TURRET_POS);
  body.add(turret);

  // ---------- Shell ----------
  // The shell is an intersection of half-spaces, one per facet, so every
  // facet is exactly planar. Key heights (local y): bottom 0, crease 0.30
  // (nose) .. 0.48 (rear), side top edge ~0.96, roof 1.03. The crease is the
  // widest line: above it tall, inward-leaning upper facets; below it a short
  // lower chamfer that undercuts strongly at the rear.
  const ROOF = 1.03;
  const SLOT = 0.32; // half-width of the mantlet slot in the nose
  const SLOT_BACK = 1.3; // x of the slot's back wall (mantlet reaches back to 1.34)
  const Z = [0, 0, 1]; // "extend along z" marker for planes holding a z-line
  // Facets as [a, b, c]; a third point of Z means "a + z".
  const centre = [
    [[0, 0, 0], [1, 0, 0], [0, 0, 1]], // bottom
    [[0, ROOF, 0], [1, ROOF, 0], [0, ROOF, 1]], // roof
    [[1.6, 0, 0], [1.85, 0.3, 0], Z], // nose lower chamfer
    [[1.85, 0.3, 0], [1.72, 0.66, 0], Z], // nose upper face
    [[1.72, 0.66, 0], [-0.05, ROOF, 0], Z], // long front slope
    [[-1.36, ROOF, 0], [-2.42, 0.86, 0], Z], // rear upper chamfer
    [[-2.42, 0.86, 0], [-2.58, 0.48, 0], Z], // rear face
    [[-2.58, 0.48, 0], [-1.85, 0, 0], Z], // rear undercut
  ];
  // Plan is a lozenge: angled cheeks, a front side section turned toward the
  // front, a parallel middle section (widest), and a tapering rear section.
  const perSide = [
    [[1.85, 0.3, 0.42], [1.23, 0.31, 0.98], [1.3, 0.7, 0.85]], // cheek upper
    [[1.85, 0.3, 0.42], [1.23, 0.31, 0.98], [1.05, 0, 0.78]], // cheek lower
    [[1.23, 0.31, 0.98], [-0.33, 0.36, 1.27], [-0.33, 0.96, 1.11]], // front side upper
    [[1.23, 0.31, 0.98], [-0.33, 0.36, 1.27], [-0.33, 0, 1.0]], // front side lower
    [[-0.33, 0.36, 1.27], [-1.34, 0.4, 1.27], [-0.8, 0.96, 1.11]], // mid side upper
    [[-0.33, 0.36, 1.27], [-1.34, 0.4, 1.27], [-0.8, 0, 1.0]], // mid side lower
    [[-1.34, 0.4, 1.27], [-2.58, 0.48, 0.95], [-2.42, 0.86, 0.8]], // rear section upper
    [[-1.34, 0.4, 1.27], [-2.58, 0.48, 0.95], [-1.85, 0, 0.74]], // rear section lower
    [[-0.33, 0.96, 1.11], [-1.34, 0.96, 1.11], [-0.8, ROOF, 0.82]], // roof side chamfer
    [[1.3, 0.7, 0.85], [-0.33, 0.96, 1.11], [-0.05, ROOF, 0.82]], // front slope corner
    [[-1.34, 0.96, 1.11], [-2.42, 0.86, 0.8], [-1.36, ROOF, 0.82]], // rear upper corner
  ];

  const inside = V(-0.4, 0.5, 0);
  const toPlane = ([a, b, c]) => {
    const A = V(...a);
    const B = V(...b);
    const C = c === Z ? A.clone().add(V(0, 0, 1)) : V(...c);
    const n = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
    let d = n.dot(A);
    if (n.dot(inside) > d) { n.negate(); d = -d; }
    return { n, d };
  };
  const mirror = (f) => f.map((p) => (p === Z ? Z : [p[0], p[1], -p[2]]));
  const outer = [...centre, ...perSide, ...perSide.map(mirror)].map((f) => toPlane(f));
  const half = (n, d) => ({ n: V(...n), d }); // n . p <= d
  const core = hullMesh(planeVerts([...outer, half([1, 0, 0], SLOT_BACK)]), mats.armor, false);
  // Nose cheeks either side of the gun slot.
  const cheek = (s) => hullMesh(planeVerts([...outer, half([-1, 0, 0], -SLOT_BACK), half([0, 0, -s], -SLOT)]), mats.armor, false);
  // Raised spine over the gun slot, running up the front slope to the roof.
  const spine = hullMesh([
    [1.3, 0.55, 0.3], [1.3, 0.82, 0.3], [1.3, 0.86, 0.24],
    [0.1, 1.03, 0.3], [0.1, 1.07, 0.24], [0.1, 0.55, 0.3],
  ], mats.armor);
  const shell = [core, cheek(-1), cheek(1), spine];
  turret.add(...shell);

  // Dark back wall of the gun slot.
  const slotWall = box(0.04, 0.66, SLOT * 2, mats.seam);
  slotWall.position.set(SLOT_BACK + 0.005, 0.33, 0);
  turret.add(slotWall);

  // ---------- Surface helpers ----------
  const ray = new THREE.Raycaster();
  // Point on the shell hit by a ray from `from` along `dir`, pushed out by
  // `off` along the facet normal.
  const hit = (from, dir, off = 0.012) => {
    ray.set(from, dir.clone().normalize());
    const h = ray.intersectObjects(shell, false)[0];
    if (!h) return null;
    const n = h.face.normal.clone();
    return { p: h.point.clone().addScaledVector(n, off), n };
  };
  // Point on the side (s = ±1) of the shell at local (x, y).
  const side = (x, y, s, off) => hit(V(x, y, s * 3), V(0, 0, -s), off);
  const sideStrip = (x0, y0, x1, y1, s, mat = mats.glow, t = 0.035) => {
    const a = side(x0, y0, s);
    const b = side(x1, y1, s);
    if (a && b) turret.add(strip(a.p, b.p, mat, t));
  };
  // Flat item (plate/slot) lying on a facet; its local +z is the facet normal.
  const onFacet = (mesh, h) => {
    mesh.position.copy(h.p);
    mesh.lookAt(h.p.clone().add(h.n));
    turret.add(mesh);
    return mesh;
  };

  for (const s of [-1, 1]) {
    // ---------- Light strips (just above the crease, plus upper rear) ----------
    sideStrip(1.66, 0.39, 1.38, 0.39, s); // front cheek
    sideStrip(0.73, 0.42, -0.33, 0.44, s); // long crease strip (bends at the
    sideStrip(-0.33, 0.44, -1.14, 0.47, s); // front/mid section edge)
    sideStrip(-1.5, 0.51, -2.3, 0.55, s, mats.glow, 0.03); // rear crease strip
    sideStrip(-1.42, 0.86, -2.22, 0.8, s); // upper rear facet

    // ---------- Panel seams on the upper side facets ----------
    for (const [x0, y0, x1, y1] of [
      [-0.34, 0.38, -0.34, 0.93],
      [-1.35, 0.42, -1.35, 0.94],
      [1.22, 0.33, 1.27, 0.68],
    ]) sideStrip(x0, y0, x1, y1, s, mats.seam, 0.018);
    // Seam along the crease.
    sideStrip(1.2, 0.315, -0.33, 0.365, s, mats.seam, 0.016);
    sideStrip(-0.33, 0.365, -1.34, 0.405, s, mats.seam, 0.016);
    sideStrip(-1.34, 0.405, -2.5, 0.475, s, mats.seam, 0.016);

    // ---------- Two-slot panel on the upper rear of the side ----------
    const ph = side(-1.0, 0.72, s);
    if (ph) {
      const plate = onFacet(box(0.28, 0.42, 0.03, mats.armorPlate), ph);
      for (const dx of [-0.05, 0.05]) {
        const slot = box(0.045, 0.32, 0.02, mats.seam);
        slot.position.set(dx, 0, 0.012);
        plate.add(slot);
      }
    }
    // Small engraved lines / plates.
    for (const [x, y, w] of [[0.45, 0.82, 0.14], [0.2, 0.52, 0.12], [-0.6, 0.86, 0.1]]) {
      const h = side(x, y, s);
      if (h) onFacet(box(w, 0.018, 0.012, mats.seam), h);
    }
    const sp = side(-1.95, 0.62, s);
    if (sp) onFacet(box(0.16, 0.1, 0.02, mats.armorPlate), sp);
  }

  // Sight window on the front of the spine, above the mantlet.
  const win = box(0.03, 0.12, 0.36, mats.seam);
  win.position.set(1.31, 0.76, 0);
  turret.add(win);
  // Small engraved lines on the front slope.
  for (const s of [-1, 1]) {
    const h = hit(V(0.75, 3, s * 0.6), V(0, -1, 0));
    if (h) {
      const l = onFacet(box(0.16, 0.018, 0.012, mats.seam), h);
      l.rotateZ(Math.PI / 2);
    }
  }

  // Two small light dashes at the front edge of the roof (near side).
  for (const z of [-0.42, -0.6]) {
    const h = hit(V(0.02, 3, z), V(0, -1, 0), 0.008);
    if (h) {
      onFacet(box(0.12, 0.03, 0.012, mats.glow), h); // long axis along z
    }
  }

  // ---------- Roof glow box ----------
  const glowBox = chamferBox(0.36, 0.1, 0.22, 0.025, mats.armorPlate);
  glowBox.position.set(-1.0, ROOF + 0.05, -0.45);
  const screen = box(0.22, 0.012, 0.13, mats.glow);
  screen.position.y = 0.051;
  glowBox.add(screen);
  turret.add(glowBox);

  // ---------- Sensor head (scans slowly) ----------
  const sensor = new THREE.Group();
  sensor.position.set(-0.45, ROOF, 0);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.1, 24), mats.armorPlate);
  disc.position.y = 0.05;
  sensor.add(disc);
  const discTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.03, 20), mats.armor);
  discTop.position.y = 0.115;
  sensor.add(discTop);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.06, 12), mats.dark);
  neck.position.y = 0.15;
  sensor.add(neck);
  const sensorHead = new THREE.Group();
  sensorHead.position.y = 0.17;
  sensor.add(sensorHead);
  const yoke = chamferBox(0.26, 0.1, 0.26, 0.02, mats.armorPlate);
  yoke.position.set(0.02, 0.05, 0);
  sensorHead.add(yoke);
  const yokeLens = cylX(0.03, 0.03, mats.lens, 12);
  yokeLens.position.set(0.15, 0.05, 0.05);
  sensorHead.add(yokeLens);
  const head = chamferBox(0.66, 0.24, 0.36, 0.04, mats.armorPlate);
  head.position.set(0.02, 0.2, 0);
  sensorHead.add(head);
  const cap = chamferBox(0.24, 0.05, 0.2, 0.012, mats.armorPlate);
  cap.position.set(-0.05, 0.34, 0);
  sensorHead.add(cap);
  for (const [r, z] of [[0.08, -0.08], [0.052, 0.1]]) {
    const bezel = cylX(r + 0.022, 0.03, mats.dark, 20);
    bezel.position.set(0.355, 0.2, z);
    const lens = cylX(r, 0.03, mats.lens, 20);
    lens.position.set(0.37, 0.2, z);
    sensorHead.add(bezel, lens);
  }
  turret.add(sensor);
  detach(sensor, { up: [10, 14], out: [3, 6], spin: 10 });

  // ---------- Antenna: spring base, rear-leaning lower mast, vertical tip ----------
  const antenna = new THREE.Group();
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.04, 8), mats.dark);
  mastBase.position.y = 0.02;
  antenna.add(mastBase);
  const coilGeo = new THREE.TorusGeometry(0.03, 0.008, 6, 12).rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(coilGeo, mats.metal);
    c.position.y = 0.05 + i * 0.022;
    antenna.add(c);
  }
  const k0 = V(0, 0.04, 0);
  const k1 = V(0, 0.17, 0);
  const k2 = V(-0.15, 0.42, 0);
  const k3 = V(-0.15, 0.8, 0);
  antenna.add(strip(k0, k1, mats.metal, 0.018), strip(k1, k2, mats.metal, 0.014), strip(k2, k3, mats.metal, 0.012));
  antenna.position.set(-0.98, ROOF, 0.14);
  turret.add(antenna);
  detach(antenna, { up: [9, 13], out: [4, 7], spin: 12 });

  // Gun elevation pivot (gun.js builds everything in front of it); the axis
  // sits just above the crease, the mantlet in the nose slot.
  const gun = buildGun({ mats, detach });
  gun.position.set(2.0, 0.4, 0);
  turret.add(gun);

  // The turret itself goes last so its children above leave first.
  detach(turret, { up: [11, 14], out: [1.5, 3.5], spin: 2.5, trail: true, delay: 0.05 });

  return { turret, gun, sensorHead };
}
