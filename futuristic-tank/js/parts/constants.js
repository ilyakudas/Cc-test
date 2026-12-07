// Shared layout constants. Changing one moves parts owned by other modules,
// so treat these as the contract between part files.
// Axes: +x = forward, +y = up, +z = right side. Units ~ meters.
export const HULL_TOP = 2.38; // hull deck height (turret ring sits here)
export const TRACK_Z = 1.62; // track / side-skirt center offset
export const TURRET_POS = [-0.6, HULL_TOP + 0.08, 0]; // turret pivot on the hull
export const HULL_REAR = -4.4; // rear face of hull + skirts (front noses sit at x ~4.2)

// Side-view running-gear layout, shared by tracks.js (wheels + track loop)
// and sides.js (skirt cut-outs must clear it). Measured from the concept art.
export const WHEELS = [
  { x: 3.95, y: 1.05, r: 0.27, type: 'idler' },
  ...[2.72, 1.59, 0.57, -0.73, -1.69, -2.76].map((x) => ({ x, y: 0.5, r: 0.37, type: 'road' })),
  { x: -3.9, y: 1.05, r: 0.3, type: 'sprocket' },
];
