import * as THREE from 'three';

// Shared materials. Part modules may add their own materials to `mats`
// (e.g. mats.turretTrim = ...); everything in `mats` is disposed on rebuild.
export function createMaterials(tex) {
  const grimeWorld = tex.grime.clone(); // extrude UVs are in world units
  grimeWorld.repeat.set(0.3, 0.3);
  grimeWorld.needsUpdate = true;
  return {
    armor: new THREE.MeshStandardMaterial({ color: 0x5e6166, metalness: 0.25, roughness: 0.55, map: grimeWorld }),
    armorPlate: new THREE.MeshStandardMaterial({ color: 0x55585c, metalness: 0.25, roughness: 0.6, map: tex.grime }),
    dark: new THREE.MeshStandardMaterial({ color: 0x33373b, metalness: 0.6, roughness: 0.6 }),
    seam: new THREE.MeshStandardMaterial({ color: 0x17191b, metalness: 0.3, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.9, roughness: 0.28 }),
    track: new THREE.MeshStandardMaterial({ color: 0x2e3134, metalness: 0.7, roughness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x232527, metalness: 0.1, roughness: 0.85 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x4d5257, metalness: 0.6, roughness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x0a1a1c, emissive: 0x47f3ff, emissiveIntensity: 2.2, roughness: 0.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff2a2a, emissiveIntensity: 2 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 0.3, roughness: 0.08 }),
    _textures: [grimeWorld],
  };
}
