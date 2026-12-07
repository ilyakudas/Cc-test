import * as THREE from 'three';

// Shared materials. Part modules may add their own materials to `mats`
// (e.g. mats.turretTrim = ...); everything in `mats` is disposed on rebuild.
//
// Look (see reference/concept-*.jpg): warm-neutral satin grey armour, dark
// steel running gear, pale-cyan light strips. Tones are tuned against the
// studio lighting in main.js (vertical armour ~sRGB 87, lit tops ~130-160,
// wheels ~50), so retune both together.
export function createMaterials(tex) {
  const grimeWorld = tex.grime.clone(); // extrude UVs are in world units
  grimeWorld.repeat.set(0.3, 0.3);
  grimeWorld.needsUpdate = true;
  return {
    // Satin painted armour: mostly diffuse so the studio lights set the tone
    // ratios, a little metalness for soft bevel highlights.
    armor: new THREE.MeshStandardMaterial({ color: 0x807f7b, metalness: 0.1, roughness: 0.64, map: grimeWorld }),
    armorPlate: new THREE.MeshStandardMaterial({ color: 0x7a7975, metalness: 0.1, roughness: 0.66, map: tex.grime }),
    // Recesses, rods, sensor neck: darker than the armour but not black.
    dark: new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: 0.3, roughness: 0.6 }),
    seam: new THREE.MeshStandardMaterial({ color: 0x1c1c1b, metalness: 0.2, roughness: 0.9 }),
    // Dark steel (coils, small fittings): bright glints on edges only.
    metal: new THREE.MeshStandardMaterial({ color: 0x56585a, metalness: 0.8, roughness: 0.42 }),
    track: new THREE.MeshStandardMaterial({ color: 0x6c6c69, metalness: 0.3, roughness: 0.75 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x3c3c3a, metalness: 0, roughness: 0.9 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x626260, metalness: 0.3, roughness: 0.65 }),
    // Light strips: pale cyan, bright core; bloom in main.js adds only a
    // small halo, so they don't tint the surrounding panels.
    glow: new THREE.MeshStandardMaterial({ color: 0x0c1414, emissive: 0x7cfaf6, emissiveIntensity: 2.4, roughness: 0.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff2a2a, emissiveIntensity: 2 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 0.3, roughness: 0.08 }),
    _textures: [grimeWorld],
  };
}
