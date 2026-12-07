# Futuristic Tank (three.js)

A railgun tank built entirely in code (no 3D model files), based on the concept
art in `reference/`. It drives with animated tracks, has a rotating turret, and
blows apart into pieces that fly, tumble and land.

## Run

ES modules need a local server (opening the file directly won't work):

```bash
cd futuristic-tank
python3 -m http.server 8000     # or: npx serve .
```

Open http://localhost:8000. three.js r187 loads from the jsDelivr CDN through the
import map in `index.html`.

## Controls

| Key | Action |
| --- | --- |
| W / S | Drive forward / reverse |
| A / D | Steer (skid steering: tracks run at different speeds) |
| Q / E | Rotate turret |
| R / F | Raise / lower gun |
| X | Explode |
| B | Rebuild |
| Mouse | Drag to orbit, scroll to zoom |

**Touch (phones / tablets):** the left joystick drives (push up to go forward,
sideways to steer). The right joystick turns the turret (sideways) and raises or
lowers the gun (up / down). Use both at once. Drag anywhere else to orbit the
camera and pinch to zoom. The on-screen buttons explode and rebuild the tank.

**Demo drive** and **Auto turret** are on at start. Pressing a drive or turret
key, or touching a joystick, switches the matching one off.

## Files

| File | What it does |
| --- | --- |
| `js/main.js` | Scene, lighting, bloom, camera follow, driving, UI |
| `js/tank.js` | Tank model: hull, skirts, fender pods, turret, railgun, sensor, light strips |
| `js/tracks.js` | Wheels + track links that run around the wheels (convex-hull loop) |
| `js/explosion.js` | Flash, fireball, smoke, sparks, shockwave, scorch mark, debris physics |
| `js/touchControls.js` | On-screen joysticks and the touch layout switch |
| `js/textures.js` | Procedural canvas textures (ground, grime, smoke, scorch) |

## How it works

- **Model.** Each part is an extruded side-view profile (`ExtrudeGeometry` with a
  one-step chamfer) for the faceted armor look. Axes: +x forward, +y up, +z right.
- **Tracks.** Each link is placed by distance along a closed loop wrapped around
  the wheels. Driving moves the links along the loop and spins each wheel by
  `distance / radius`. The left and right tracks have their own distance.
- **Explosion.** Every part registered with `detach()` in `tank.js` is moved to
  the scene with its world transform kept. It then gets an outward and upward
  velocity, a spin, gravity, and ground bounces with friction. To change how a
  part flies, edit its `blast` settings: `up`, `out`, `spin`, `bounce`, `trail`.
- Open the browser console and use `tankDemo.explode()`, `tankDemo.rebuild()` or
  `tankDemo.setView(x, y, z)` to debug.

This folder is separate from the ChromaWing game and is not part of the Firebase
deploy (`firebase.json` only serves `public/`).
