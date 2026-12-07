import * as THREE from 'three';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Extrude a side-view (x, y) profile across z, centered, with a one-step
// chamfer for the faceted hard-surface look.
export function extrudeProfile(points, depth, bevel = 0.05) {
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

export function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

export function cylX(r, len, mat, seg = 20) {
  const g = new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

// Thin bar between two points (emissive light strips, rails).
export function strip(from, to, mat, t = 0.04) {
  const dir = to.clone().sub(from);
  const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, dir.length()), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 0, 1), dir.normalize());
  return m;
}

// Slatted vent panel; the group's origin sits on the surface.
export function vent(w, d, n, mats) {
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
export function expandedVertex(plan, i, d) {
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
