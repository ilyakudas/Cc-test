// Shared layout constants. Changing one moves parts owned by other modules,
// so treat these as the contract between part files.
// Axes: +x = forward, +y = up, +z = right side. Units ~ meters.
export const HULL_TOP = 2.38; // hull deck height (turret ring sits here)
export const TRACK_Z = 1.62; // track / side-skirt center offset
export const TURRET_POS = [-0.6, HULL_TOP + 0.08, 0]; // turret pivot on the hull
