// The tank model, built from code to match reference/concept-*.jpg.
// Each part lives in its own module under ./parts (plus ./tracks.js);
// this file assembles them and drives the per-frame animation.
// Axes: +x = forward, +y = up, +z = right side. Units ~ meters.
import * as THREE from 'three';
import { createTrack } from './tracks.js';
import { createMaterials } from './parts/materials.js';
import { TRACK_Z } from './parts/constants.js';
import { buildHull } from './parts/hull.js';
import { buildSides } from './parts/sides.js';
import { buildTurret } from './parts/turret.js';

export { HULL_TOP, TRACK_Z } from './parts/constants.js';

export function buildTank(tex) {
  const mats = createMaterials(tex);
  const root = new THREE.Group();
  root.name = 'tank';
  const body = new THREE.Group(); // pitches / rolls / vibrates on the move
  root.add(body);

  // Parts registered here fly off when the tank explodes (see explosion.js).
  const detachables = [];
  const detach = (obj, blast = {}) => {
    obj.userData.blast = blast;
    detachables.push(obj);
    return obj;
  };

  const ctx = { mats, body, detach };
  const parts = [buildHull(ctx), buildSides(ctx)];
  const turretPart = buildTurret(ctx);
  parts.push(turretPart);
  const { turret, gun, sensorHead } = turretPart;

  // ---------- Tracks ----------
  const left = createTrack({ z: -TRACK_Z, width: 0.72, mats });
  const right = createTrack({ z: TRACK_Z, width: 0.72, mats });
  for (const t of [left, right]) {
    body.add(t.group);
    for (const w of t.wheels) detach(w, { up: [3, 7], out: [4, 9], spin: 9, bounce: 0.4 });
    for (const l of t.links) detach(l, { up: [2, 7], out: [2, 8], spin: 12, bounce: 0.25 });
    for (const e of t.extras) detach(e, { up: [2, 6], out: [3, 7], spin: 8, bounce: 0.3 });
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
    for (const p of parts) if (p.update) p.update(dt, state, time);
    mats.glow.emissiveIntensity = glowBase * (0.97 + 0.03 * Math.sin(time * 2.2)); // subtle breathing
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
