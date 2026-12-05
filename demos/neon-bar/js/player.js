// First-person walking: pointer lock where the frame allows it, drag-to-look where it does not, twin-thumb on touch.
import * as THREE from 'three';

const EYE = 1.68, RADIUS = 0.3;

export class Player {
  constructor(camera, dom, world, bounds) {
    this.camera = camera; this.dom = dom; this.world = world; this.bounds = bounds;
    this.pos = new THREE.Vector3(-0.6, 0, 3.9);
    this.yaw = 0; this.pitch = -0.02; this.roll = 0;
    this.vel = new THREE.Vector2();
    this.keys = new Set();
    this.move = new THREE.Vector2(); // touch stick
    this.enabled = false; this.locked = false; this.everLocked = false; this.dragLook = false; this.dragging = false;
    this.bob = 0; this.bobAmp = 0; this.onStep = () => {}; this.onLockChange = () => {};
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.sway = 0;
    camera.rotation.order = 'YXZ';
    this._bind();
  }

  _bind() {
    addEventListener('keydown', (e) => { if (!e.repeat) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      if (this.locked) this.everLocked = true;
      this.onLockChange(this.locked);
    });
    // a refusal before the lock has ever worked means the frame forbids it; after that it is only the browser's cool-down
    document.addEventListener('pointerlockerror', () => { if (!this.everLocked) this.dragLook = true; this.onLockChange(false); });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || (this.dragLook && this.dragging)) this.look(e.movementX, e.movementY, 0.0021);
    });
    this.dom.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
  }

  requestLock() {
    if (this.dragLook) return;
    try {
      const p = this.dom.requestPointerLock?.();
      if (p && p.catch) p.catch(() => { if (!this.everLocked) this.dragLook = true; this.onLockChange(false); });
      else if (!this.dom.requestPointerLock) { this.dragLook = true; }
    } catch { this.dragLook = true; }
  }

  look(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.35, 1.35);
  }

  update(dt, t) {
    const k = this.keys;
    let fx = 0, fz = 0;
    if (this.enabled) {
      fz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      fx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      fx += this.move.x; fz += this.move.y;
    }
    const len = Math.hypot(fx, fz); if (len > 1) { fx /= len; fz /= len; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const speed = (run ? 3.3 : 1.85) * (1 - this.sway * 0.25);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const tx = (fx * c - fz * s) * speed, tz = (-fx * s - fz * c) * speed;
    const a = 1 - Math.exp(-dt * 9);
    this.vel.x += (tx - this.vel.x) * a; this.vel.y += (tz - this.vel.y) * a;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    this._collide();

    const v = this.vel.length();
    const prev = this.bob;
    this.bob += v * dt * 0.62;
    if (Math.floor(this.bob * 2) !== Math.floor(prev * 2) && v > 0.4) this.onStep(run);
    this.bobAmp += ((v > 0.2 ? Math.min(1, v / 1.85) : 0) - this.bobAmp) * (1 - Math.exp(-dt * 6));
    const amp = this.reduced ? 0 : this.bobAmp;
    const by = Math.sin(this.bob * Math.PI * 2) * 0.022 * amp + Math.sin(t * 1.1) * 0.004;
    const bx = Math.cos(this.bob * Math.PI) * 0.012 * amp;
    const strafe = (this.vel.x * c - this.vel.y * s);
    this.roll += ((-strafe * 0.008) - this.roll) * (1 - Math.exp(-dt * 6));
    const drunk = this.reduced ? 0 : this.sway;
    this.camera.position.set(this.pos.x + bx * c, EYE + by, this.pos.z - bx * s);
    this.camera.rotation.set(this.pitch + Math.sin(t * 0.83) * 0.012 * drunk, this.yaw + Math.sin(t * 0.61) * 0.018 * drunk, this.roll + Math.sin(t * 0.47) * 0.03 * drunk);
  }

  _collide() {
    const p = this.pos, b = this.bounds;
    for (let it = 0; it < 2; it++) {
      for (const r of this.world.colliders) {
        const cx = Math.max(r.minX, Math.min(p.x, r.maxX)), cz = Math.max(r.minZ, Math.min(p.z, r.maxZ));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (RADIUS - d) / d; p.x += dx * push; p.z += dz * push; }
        else { // centre is inside the box: leave by the nearest face
          const l = p.x - r.minX, rr = r.maxX - p.x, n = p.z - r.minZ, f = r.maxZ - p.z, m = Math.min(l, rr, n, f);
          if (m === l) p.x = r.minX - RADIUS; else if (m === rr) p.x = r.maxX + RADIUS; else if (m === n) p.z = r.minZ - RADIUS; else p.z = r.maxZ + RADIUS;
        }
      }
      for (const s of this.world.circles) {
        const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), min = s.r + RADIUS;
        if (d < min && d > 1e-5) { p.x += dx / d * (min - d); p.z += dz / d * (min - d); }
      }
      p.x = Math.max(b.minX, Math.min(b.maxX, p.x)); p.z = Math.max(b.minZ, Math.min(b.maxZ, p.z));
    }
  }
}

// Touch: left half of the screen is a floating stick, right half drags the view.
export function bindTouch(player, zone, stick) {
  let moveId = null, lookId = null, ox = 0, oy = 0, lx = 0, ly = 0;
  const knob = stick.firstElementChild;
  zone.style.pointerEvents = 'auto';
  zone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    if (e.clientX < innerWidth * 0.45 && moveId === null) {
      moveId = e.pointerId; ox = e.clientX; oy = e.clientY;
      stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; stick.classList.add('on');
    } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
    zone.setPointerCapture?.(e.pointerId);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId === moveId) {
      let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), max = 48;
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      player.move.set(dx / max, -dy / max);
    } else if (e.pointerId === lookId) {
      player.look(e.clientX - lx, e.clientY - ly, 0.0048); lx = e.clientX; ly = e.clientY;
    }
  });
  const end = (e) => {
    if (e.pointerId === moveId) { moveId = null; player.move.set(0, 0); stick.classList.remove('on'); knob.style.transform = ''; }
    if (e.pointerId === lookId) lookId = null;
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
}
