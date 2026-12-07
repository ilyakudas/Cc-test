// Explosion: blast effects (flash, fireball, smoke, sparks, shockwave,
// scorch mark) plus simple rigid-body debris for every detachable tank part.
import * as THREE from 'three';

const GRAVITY = -15;
const MAX_PARTICLES = 700;
const SPARK_COUNT = 600;

const rand = (a, b) => a + Math.random() * (b - a);
const randIn = (range, fallback) => {
  const r = range ?? fallback;
  return rand(r[0], r[1]);
};
function randDir(out = new THREE.Vector3()) {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return out.set(s * Math.cos(a), u, s * Math.sin(a));
}

const _box = new THREE.Box3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _c = new THREE.Color();

const CHAR = new THREE.Color(0x1d1c1b);
const FIRE_HOT = new THREE.Color(4.5, 2.6, 1.0);
const FIRE_MID = new THREE.Color(2.2, 0.6, 0.12);
const FIRE_COOL = new THREE.Color(0.25, 0.05, 0.02);

export class ExplosionSystem {
  constructor(scene, textures) {
    this.scene = scene;
    this.tex = textures;
    this.debris = [];
    this.particles = [];
    this.emitters = [];
    this.events = [];
    this.time = 0;
    this.active = false;
    this.shake = 0;

    this.light = new THREE.PointLight(0xff8f3a, 0, 90, 1.7);
    scene.add(this.light);

    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flash.visible = false;
    scene.add(this.flash);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.7, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.ring);

    this.scorch = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: textures.scorch, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    this.scorch.rotation.x = -Math.PI / 2;
    this.scorch.visible = false;
    scene.add(this.scorch);

    // Sparks: one Points cloud, recycled.
    const geo = new THREE.BufferGeometry();
    this.sparkPos = new Float32Array(SPARK_COUNT * 3);
    this.sparkCol = new Float32Array(SPARK_COUNT * 3);
    this.sparkVel = new Float32Array(SPARK_COUNT * 3);
    this.sparkLife = new Float32Array(SPARK_COUNT);
    this.sparkMax = new Float32Array(SPARK_COUNT);
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    this.sparks = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.16, map: textures.soft, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
  }

  trigger(tank) {
    this.clear();
    this.active = true;
    this.time = 0;
    this.shake = 1;
    this.tank = tank;

    tank.root.updateMatrixWorld(true);
    const center = new THREE.Vector3(rand(-0.4, 0.8), 1.5, rand(-0.3, 0.3)).applyMatrix4(tank.root.matrixWorld);
    this.center = center;

    // Throw every part off the tank.
    for (const part of tank.detachables) {
      this.scene.attach(part);
      const cfg = part.userData.blast || {};
      _box.setFromObject(part).getCenter(_v);
      const dir = _v.clone().sub(center);
      dir.y = 0;
      if (dir.lengthSq() < 1e-4) dir.set(rand(-1, 1), 0, rand(-1, 1));
      dir.normalize();
      const vel = dir.multiplyScalar(randIn(cfg.out, [3, 8]));
      vel.x += rand(-1, 1);
      vel.z += rand(-1, 1);
      vel.y = randIn(cfg.up, [4, 9]);
      const spin = cfg.spin ?? 5;
      this.debris.push({
        obj: part,
        vel,
        ang: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spin),
        delay: cfg.delay ?? 0,
        bounce: cfg.bounce ?? 0.35,
        trail: cfg.trail ? 0 : -1,
        sleeping: false,
        heavy: !!cfg.heavy,
      });
    }

    // Burn the paint, kill the lights.
    this.charMats = [tank.mats.armor, tank.mats.armorPlate, tank.mats.wheel].map((m) => ({
      m, from: m.color.clone(), r0: m.roughness,
    }));
    this.lights = [tank.mats.glow, tank.mats.tail].map((m) => ({ m, base: m.emissiveIntensity }));

    this.flash.position.copy(center);
    this.flash.visible = true;
    this.ring.position.set(center.x, 0.06, center.z);
    this.ring.visible = true;
    this.scorch.position.set(center.x, 0.015, center.z);
    this.scorch.scale.setScalar(12);
    this.scorch.material.opacity = 0;
    this.scorch.visible = true;

    this.blast(center, 1);
    // Ammo cook-off: a couple of smaller secondary blasts.
    this.events.push(
      { at: 0.4, fn: () => this.blast(center.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 0.6, rand(-1, 1))), 0.45) },
      { at: 0.95, fn: () => this.blast(center.clone().add(new THREE.Vector3(rand(-2, 2), 0.3, rand(-1, 1))), 0.3) },
    );

    const hull = this.debris.find((d) => d.heavy);
    const turret = this.debris.find((d) => d.obj === tank.turret);
    if (hull) this.emitters.push({ obj: hull.obj, start: 0.3, end: 11, fire: 16, smoke: 7, spread: 1.6, accF: 0, accS: 0 });
    if (turret) this.emitters.push({ obj: turret.obj, start: 0.6, end: 7, fire: 6, smoke: 3, spread: 0.6, accF: 0, accS: 0 });
  }

  // One explosion burst at `pos`; `power` scales everything.
  blast(pos, power) {
    this.shake = Math.max(this.shake, power);
    this.lightBoost = Math.max(this.lightBoost ?? 0, power);
    const fireCount = Math.round(48 * power);
    for (let i = 0; i < fireCount; i++) {
      const d = randDir();
      if (d.y < 0) d.y *= -0.4;
      this.spawn({
        pos: pos.clone().addScaledVector(randDir(), rand(0, 1.2) * power),
        vel: d.multiplyScalar(rand(3, 10) * power),
        life: rand(0.6, 1.4), size0: rand(1, 2) * power, size1: rand(3.5, 6) * power,
        fire: true, drag: 2.6, lift: 2.5,
      });
    }
    const smokeCount = Math.round(36 * power);
    for (let i = 0; i < smokeCount; i++) {
      const d = randDir();
      d.y = Math.abs(d.y) * 0.6 + 0.4;
      const g = rand(0.16, 0.32);
      this.spawn({
        pos: pos.clone().addScaledVector(randDir(), rand(0, 1.5) * power),
        vel: d.multiplyScalar(rand(1.5, 6) * power),
        life: rand(3, 6), size0: rand(1.5, 2.5) * power, size1: rand(7, 11) * power,
        color: new THREE.Color(g, g, g), alpha: 0.7, drag: 1.3, lift: 0.7, delay: rand(0.05, 0.25),
      });
    }
    this.spawnSparks(pos, Math.round(400 * power), 6 * power, 24 * power);
  }

  spawn(o) {
    if (this.particles.length >= MAX_PARTICLES) return;
    const mat = new THREE.SpriteMaterial({
      map: this.tex.smoke,
      transparent: true,
      depthWrite: false,
      blending: o.fire ? THREE.AdditiveBlending : THREE.NormalBlending,
      color: o.color ? o.color.clone() : FIRE_HOT.clone(),
      opacity: 0,
      rotation: Math.random() * Math.PI * 2,
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(o.pos);
    s.scale.setScalar(o.size0);
    s.visible = !(o.delay > 0);
    this.scene.add(s);
    this.particles.push({
      s, vel: o.vel ?? new THREE.Vector3(), life: o.life, age: -(o.delay ?? 0),
      size0: o.size0, size1: o.size1, alpha: o.alpha ?? 1, drag: o.drag ?? 1, lift: o.lift ?? 0,
      spin: rand(-0.6, 0.6), fire: !!o.fire,
    });
  }

  spawnSparks(pos, n, vMin, vMax) {
    for (let i = 0; i < SPARK_COUNT && n > 0; i++) {
      if (this.sparkLife[i] > 0) continue;
      n--;
      randDir(_v);
      this.sparkPos.set([pos.x + _v.x * 0.5, pos.y + _v.y * 0.5, pos.z + _v.z * 0.5], i * 3);
      if (_v.y < 0) _v.y *= -0.5;
      _v.multiplyScalar(rand(vMin, vMax));
      _v.y += 3;
      this.sparkVel.set([_v.x, _v.y, _v.z], i * 3);
      this.sparkLife[i] = this.sparkMax[i] = rand(0.6, 2.2);
    }
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    const t = this.time;

    for (let i = this.events.length - 1; i >= 0; i--) {
      if (t >= this.events[i].at) {
        this.events[i].fn();
        this.events.splice(i, 1);
      }
    }

    // Light: big flash, then flickering fire glow.
    this.lightBoost = (this.lightBoost ?? 0) * Math.exp(-dt * 4);
    const burn = Math.max(0, 1 - t / 11);
    this.light.intensity = 2200 * this.lightBoost + burn * (220 + Math.random() * 160);
    const hull = this.debris.find((d) => d.heavy);
    this.light.position.copy(hull ? hull.obj.position : this.center).setY(2.5);

    if (this.flash.visible) {
      const k = t / 0.45;
      if (k >= 1) this.flash.visible = false;
      else {
        this.flash.scale.setScalar(0.5 + 3.2 * Math.sqrt(k));
        this.flash.material.opacity = (1 - k) ** 3;
      }
    }
    if (this.ring.visible) {
      const k = t / 0.9;
      if (k >= 1) this.ring.visible = false;
      else {
        this.ring.scale.setScalar(1 + 26 * k ** 0.6);
        this.ring.material.opacity = (1 - k) ** 1.5;
      }
    }
    this.scorch.material.opacity = Math.min(1, t * 3) * 0.9;
    this.shake *= Math.exp(-dt * 3.2);

    const ck = Math.min(1, t / 1.5);
    for (const { m, from, r0 } of this.charMats) {
      m.color.copy(from).lerp(CHAR, ck);
      m.roughness = r0 + (0.92 - r0) * ck;
    }
    for (const { m, base } of this.lights) {
      m.emissiveIntensity = t < 1.6 && Math.random() > 0.45 ? base * (1 - t / 1.6) : 0;
    }

    this.updateDebris(dt, t);
    this.updateEmitters(dt, t);
    this.updateParticles(dt);
    this.updateSparks(dt);
  }

  updateDebris(dt, t) {
    for (const d of this.debris) {
      if (d.sleeping) continue;
      if (d.delay > 0) {
        d.delay -= dt;
        continue;
      }
      const o = d.obj;
      d.vel.y += GRAVITY * dt;
      o.position.addScaledVector(d.vel, dt);
      _q.setFromEuler(_e.set(d.ang.x * dt, d.ang.y * dt, d.ang.z * dt));
      o.quaternion.premultiply(_q);
      o.updateMatrixWorld(true);

      _box.setFromObject(o);
      const airborne = _box.min.y > 0.05;
      if (_box.min.y < 0) {
        o.position.y -= _box.min.y;
        const impact = -d.vel.y;
        if (impact > 0) {
          d.vel.y = impact * d.bounce;
          d.ang.multiplyScalar(0.6);
          if (impact > 5 && d.trail >= 0) this.dust(o.position, Math.min(1.5, impact / 8));
        }
        const f = Math.exp(-dt * 7);
        d.vel.x *= f;
        d.vel.z *= f;
        d.ang.multiplyScalar(Math.exp(-dt * 9));
        if (d.vel.lengthSq() < 0.5 && d.ang.lengthSq() < 0.2) {
          d.sleeping = true;
          d.vel.set(0, 0, 0);
        }
      }

      // Smoke trail behind big flying parts.
      if (d.trail >= 0 && airborne && t < 3.5) {
        d.trail -= dt;
        if (d.trail <= 0) {
          d.trail = 0.035;
          o.getWorldPosition(_v);
          const g = rand(0.12, 0.25);
          this.spawn({ pos: _v.clone(), vel: new THREE.Vector3(0, 0.5, 0), life: rand(1.2, 2), size0: 0.5, size1: 2.4, color: new THREE.Color(g, g, g), alpha: 0.55, drag: 1 });
          if (t < 1.4) this.spawn({ pos: _v.clone(), life: 0.35, size0: 0.7, size1: 0.2, fire: true, drag: 1 });
        }
      }
    }
  }

  dust(pos, power) {
    for (let i = 0; i < 3; i++) {
      this.spawn({
        pos: new THREE.Vector3(pos.x + rand(-0.4, 0.4), 0.3, pos.z + rand(-0.4, 0.4)),
        vel: new THREE.Vector3(rand(-1.5, 1.5), rand(0.3, 1), rand(-1.5, 1.5)),
        life: rand(1, 1.8), size0: 0.6 * power, size1: 3 * power,
        color: new THREE.Color(0.32, 0.3, 0.28), alpha: 0.45, drag: 2,
      });
    }
  }

  updateEmitters(dt, t) {
    for (const e of this.emitters) {
      if (t < e.start || t > e.end) continue;
      const fade = Math.sqrt(1 - (t - e.start) / (e.end - e.start));
      e.obj.getWorldPosition(_v);
      e.accF += e.fire * fade * dt;
      e.accS += e.smoke * fade * dt;
      while (e.accF >= 1) {
        e.accF--;
        this.spawn({
          pos: new THREE.Vector3(_v.x + rand(-e.spread, e.spread), _v.y + rand(0.4, 1.0), _v.z + rand(-e.spread * 0.6, e.spread * 0.6)),
          vel: new THREE.Vector3(rand(-0.3, 0.3), rand(1.2, 2.6), rand(-0.3, 0.3)),
          life: rand(0.5, 1), size0: rand(0.7, 1.1), size1: rand(1.6, 2.4), fire: true, drag: 1.2, lift: 1.5,
        });
      }
      while (e.accS >= 1) {
        e.accS--;
        const g = rand(0.1, 0.22);
        this.spawn({
          pos: new THREE.Vector3(_v.x + rand(-e.spread, e.spread) * 0.6, _v.y + rand(1, 1.6), _v.z + rand(-0.5, 0.5)),
          vel: new THREE.Vector3(rand(-0.4, 0.4) + 0.4, rand(1.4, 2.4), rand(-0.4, 0.4)),
          life: rand(3, 5), size0: rand(1, 1.6), size1: rand(5, 8),
          color: new THREE.Color(g, g, g), alpha: 0.5, drag: 0.5, lift: 0.4,
        });
      }
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age < 0) continue;
      p.s.visible = true;
      const k = p.age / p.life;
      if (k >= 1) {
        this.scene.remove(p.s);
        p.s.material.dispose();
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.vel.y += p.lift * dt;
      p.s.position.addScaledVector(p.vel, dt);
      if (p.s.position.y < 0.25) p.s.position.y = 0.25;
      p.s.scale.setScalar(p.size0 + (p.size1 - p.size0) * (1 - (1 - k) ** 2.2));
      p.s.material.rotation += p.spin * dt;
      const fadeIn = Math.min(1, p.age / (p.life * 0.08 + 0.02));
      if (p.fire) {
        if (k < 0.35) _c.copy(FIRE_HOT).lerp(FIRE_MID, k / 0.35);
        else _c.copy(FIRE_MID).lerp(FIRE_COOL, (k - 0.35) / 0.65);
        p.s.material.color.copy(_c);
        p.s.material.opacity = p.alpha * fadeIn * (1 - k) ** 1.2;
      } else {
        p.s.material.opacity = p.alpha * fadeIn * (1 - k) ** 1.5;
      }
    }
  }

  updateSparks(dt) {
    const drag = Math.exp(-dt * 1.2);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const i3 = i * 3;
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      if (this.sparkLife[i] <= 0) {
        this.sparkCol[i3] = this.sparkCol[i3 + 1] = this.sparkCol[i3 + 2] = 0;
        continue;
      }
      const v = this.sparkVel;
      v[i3 + 1] += GRAVITY * 0.7 * dt;
      v[i3] *= drag; v[i3 + 1] *= drag; v[i3 + 2] *= drag;
      this.sparkPos[i3] += v[i3] * dt;
      this.sparkPos[i3 + 1] += v[i3 + 1] * dt;
      this.sparkPos[i3 + 2] += v[i3 + 2] * dt;
      if (this.sparkPos[i3 + 1] < 0.03) {
        this.sparkPos[i3 + 1] = 0.03;
        v[i3 + 1] *= -0.35;
        v[i3] *= 0.6;
        v[i3 + 2] *= 0.6;
      }
      const k = this.sparkLife[i] / this.sparkMax[i];
      this.sparkCol[i3] = 5 * k;
      this.sparkCol[i3 + 1] = 2.4 * k ** 1.5;
      this.sparkCol[i3 + 2] = 0.7 * k ** 3;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.color.needsUpdate = true;
  }

  // Remove all debris and effects (call before rebuilding the tank;
  // the tank's own dispose() frees the debris geometry/materials).
  clear() {
    for (const d of this.debris) d.obj.removeFromParent();
    this.debris = [];
    for (const p of this.particles) {
      this.scene.remove(p.s);
      p.s.material.dispose();
    }
    this.particles = [];
    this.emitters = [];
    this.events = [];
    this.sparkLife.fill(0);
    this.sparkCol.fill(0);
    this.sparks.geometry.attributes.color.needsUpdate = true;
    this.flash.visible = this.ring.visible = this.scorch.visible = false;
    this.light.intensity = 0;
    this.lightBoost = 0;
    this.shake = 0;
    this.active = false;
  }
}
