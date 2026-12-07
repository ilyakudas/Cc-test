// Procedural canvas textures — no image assets needed.
import * as THREE from 'three';

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

// Small deterministic RNG so textures look the same on every load.
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function addNoise(ctx, size, amount, rand) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, size, count, rgba, minR, maxR, rand) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = minR + rand() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function groundTexture(anisotropy) {
  const S = 512;
  const [c, g] = makeCanvas(S);
  const rand = rng(42);
  g.fillStyle = '#c4c6c8';
  g.fillRect(0, 0, S, S);
  blotches(g, S, 120, 'rgba(60,62,65,0.035)', 20, 90, rand);
  blotches(g, S, 60, 'rgba(255,255,255,0.04)', 20, 70, rand);
  addNoise(g, S, 8, rand);

  // Concrete slab joints (2 x 2 slabs per tile).
  for (const p of [1.5, S / 2 + 0.5]) {
    g.strokeStyle = 'rgba(60,64,68,0.16)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(p, 0); g.lineTo(p, S);
    g.moveTo(0, p); g.lineTo(S, p);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(p + 2.5, 0); g.lineTo(p + 2.5, S);
    g.moveTo(0, p + 2.5); g.lineTo(S, p + 2.5);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Subtle wear/grime used as the armor color map (multiplies the base color).
function grimeTexture() {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const rand = rng(7);
  g.fillStyle = '#d2d2d2';
  g.fillRect(0, 0, S, S);
  blotches(g, S, 70, 'rgba(40,40,40,0.05)', 8, 40, rand);
  blotches(g, S, 40, 'rgba(255,255,255,0.05)', 8, 30, rand);
  for (let i = 0; i < 50; i++) {
    g.strokeStyle = `rgba(45,45,45,${0.04 + rand() * 0.05})`;
    g.lineWidth = 1 + rand() * 2;
    const x = rand() * S;
    const y = rand() * S;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 4, y + 10 + rand() * 50);
    g.stroke();
  }
  addNoise(g, S, 12, rand);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function softTexture() {
  const [c, g] = makeCanvas(64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Puffy smoke / fire blob.
function smokeTexture() {
  const S = 128;
  const [c, g] = makeCanvas(S);
  const rand = rng(11);
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * 26;
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d;
    const r = 20 + rand() * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.38)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, S / 2 - 1);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

// Burn mark left on the ground after the explosion.
function scorchTexture() {
  const S = 256;
  const [c, g] = makeCanvas(S);
  const rand = rng(3);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.92)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0.65)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2;
    const d = 40 + rand() * 70;
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d;
    const r = 6 + rand() * 18;
    const b = g.createRadialGradient(x, y, 0, x, y, r);
    b.addColorStop(0, 'rgba(0,0,0,0.5)');
    b.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = b;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new THREE.CanvasTexture(c);
}

export function createTextures(renderer) {
  return {
    ground: groundTexture(renderer.capabilities.getMaxAnisotropy()),
    grime: grimeTexture(),
    soft: softTexture(),
    smoke: smokeTexture(),
    scorch: scorchTexture(),
  };
}
