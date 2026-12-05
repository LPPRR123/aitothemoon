// Procedural textures. Everything the scene shows is painted here at load time.
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function tex(canvas, { srgb = false, repeat = null, aniso = 8, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  return t;
}

// Tileable value-noise fBm, returned as a Float32Array in [0,1].
export function fbm(size, { px = 4, py = 4, octaves = 5, gain = 0.5, seed = 1 } = {}) {
  const out = new Float32Array(size * size);
  const rnd = mulberry32(seed);
  let amp = 1, total = 0;
  for (let oc = 0; oc < octaves; oc++) {
    if (px > size || py > size) break;
    const lat = new Float32Array(px * py);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const sx = px / size, sy = py / size;
    for (let y = 0; y < size; y++) {
      const fy = y * sy, y0 = Math.floor(fy), ty = fy - y0, wy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % py) * px, r1 = ((y0 + 1) % py) * px, row = y * size;
      for (let x = 0; x < size; x++) {
        const fx = x * sx, x0 = Math.floor(fx), tx = fx - x0, wx = tx * tx * (3 - 2 * tx);
        const c0 = x0 % px, c1 = (x0 + 1) % px;
        const a = lat[r0 + c0], b = lat[r0 + c1], c = lat[r1 + c0], d = lat[r1 + c1];
        out[row + x] += amp * (a + (b - a) * wx + (c - a) * wy + (a - b - c + d) * wx * wy);
      }
    }
    total += amp; amp *= gain; px *= 2; py *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Height field (canvas orientation, y down) to an OpenGL-convention tangent-space normal map.
export function normalCanvas(h, size, strength = 4) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  const s = strength * size / 256;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size, yd = ((y + 1) % size) * size, yy = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      const dx = (h[yy + xr] - h[yy + xl]) * s, dy = (h[yd + x] - h[yu + x]) * s;
      const inv = 1 / Math.hypot(dx, dy, 1), i = (yy + x) * 4;
      d[i] = (-dx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function paint(size, fn) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) fn(d, (y * size + x) * 4, x, y, y * size + x);
  ctx.putImageData(img, 0, 0);
  return c;
}
const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- concrete
export function concrete() {
  const S = 1024;
  const big = fbm(S, { px: 3, py: 3, octaves: 4, seed: 11 });
  const fine = fbm(S, { px: 32, py: 32, octaves: 5, seed: 12 });
  const h = new Float32Array(S * S);
  const seam = (v, n) => { const f = (v * n / S) % 1; return Math.min(f, 1 - f) * S / n; };
  const col = paint(S, (d, i, x, y, k) => {
    const sx = seam(x, 2), sy = seam(y, 2);
    const seamD = Math.min(sx, sy);
    const groove = 1 - smooth(0, 3.5, seamD);
    const v = 0.62 + big[k] * 0.42 + (fine[k] - 0.5) * 0.16;
    const pore = fine[k] < 0.26 ? (0.26 - fine[k]) * 2.0 : 0;
    h[k] = big[k] * 0.25 + fine[k] * 0.16 - groove * 0.9 - pore * 0.5;
    const g = clamp01(v - groove * 0.35 - pore * 0.4);
    d[i] = 66 * g; d[i + 1] = 71 * g; d[i + 2] = 76 * g; d[i + 3] = 255;
  });
  const ctx = col.getContext('2d');
  const rnd = mulberry32(5);
  // tie holes at panel corners
  for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) for (const [ox, oy] of [[60, 60], [452, 60], [60, 452], [452, 452]]) {
    const cx = px * 512 + ox, cy = py * 512 + oy;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 9);
    g.addColorStop(0, 'rgba(6,7,8,.9)'); g.addColorStop(1, 'rgba(6,7,8,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - 10, cy - 10, 20, 20);
  }
  // water stains running down
  for (let n = 0; n < 46; n++) {
    const x = rnd() * S, w = 6 + rnd() * 40, len = 120 + rnd() * 620, y0 = rnd() < 0.6 ? 0 : rnd() * S * 0.5;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    const dark = rnd() < 0.75;
    g.addColorStop(0, dark ? `rgba(8,10,12,${0.16 + rnd() * 0.22})` : `rgba(150,160,150,${0.05 + rnd() * 0.06})`);
    g.addColorStop(1, 'rgba(8,10,12,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y0, w, len); ctx.fillRect(x - S, y0, w, len);
  }
  const rough = paint(S, (d, i, x, y, k) => {
    const r = 255 * clamp01(0.72 + (fine[k] - 0.5) * 0.4 + (big[k] - 0.5) * 0.2);
    d[i] = d[i + 1] = d[i + 2] = r; d[i + 3] = 255;
  });
  return { map: tex(col, { srgb: true }), normalMap: tex(normalCanvas(h, S, 1.6)), roughnessMap: tex(rough) };
}

// ---------------------------------------------------------------- floor tiles (2.4 m per repeat, 4x4 tiles)
export function floorTiles() {
  const S = 1024, N = 4, cell = S / N;
  const big = fbm(S, { px: 4, py: 4, octaves: 5, seed: 21 });
  const fine = fbm(S, { px: 48, py: 48, octaves: 4, seed: 22 });
  const smudge = fbm(S, { px: 6, py: 6, octaves: 5, seed: 23 });
  const rnd = mulberry32(8);
  const tint = Array.from({ length: N * N }, () => 0.8 + rnd() * 0.4);
  const tilt = Array.from({ length: N * N }, () => [(rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1]);
  const h = new Float32Array(S * S);
  const R = new Float32Array(S * S);
  const col = paint(S, (d, i, x, y, k) => {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), id = cy * N + cx;
    const fx = x - cx * cell, fy = y - cy * cell;
    const e = Math.min(fx, fy, cell - fx, cell - fy);
    const grout = 1 - smooth(1.5, 4.5, e);
    const bevel = smooth(0, 9, e);
    const v = tint[id] * (0.7 + big[k] * 0.55) + (fine[k] - 0.5) * 0.16;
    h[k] = bevel * 1.0 - grout * 0.6 + (fx / cell - 0.5) * tilt[id][0] + (fy / cell - 0.5) * tilt[id][1] + (fine[k] - 0.5) * 0.05;
    R[k] = lerp(clamp01(0.16 + smudge[k] * 0.34 + (fine[k] - 0.5) * 0.12), 0.95, grout);
    const g = lerp(v, 0.35, grout);
    d[i] = 30 * g; d[i + 1] = 33 * g; d[i + 2] = 38 * g; d[i + 3] = 255;
  });
  const rough = paint(S, (d, i, x, y, k) => { d[i] = d[i + 1] = d[i + 2] = R[k] * 255; d[i + 3] = 255; });
  return { map: tex(col, { srgb: true }), normalMap: tex(normalCanvas(h, S, 1.3)), roughnessMap: tex(rough) };
}

// ---------------------------------------------------------------- copper with verdigris (albedo + ORM)
export function copperPatina() {
  const S = 512;
  const a = fbm(S, { px: 4, py: 4, octaves: 6, seed: 31 });
  const b = fbm(S, { px: 12, py: 2, octaves: 5, seed: 32 });
  const fine = fbm(S, { px: 64, py: 64, octaves: 3, seed: 33 });
  const h = new Float32Array(S * S);
  const P = new Float32Array(S * S);
  const col = paint(S, (d, i, x, y, k) => {
    const seamX = Math.min(x % 256, 256 - (x % 256));
    const seam = 1 - smooth(0, 3, seamX);
    const low = y / S; // more patina toward the bottom of each panel and beside seams
    const p = smooth(0.56, 0.78, a[k] * 0.42 + b[k] * 0.62 + low * 0.14 + (1 - smooth(0, 40, seamX)) * 0.1) * 0.9;
    P[k] = p;
    const tarnish = 0.62 + a[k] * 0.5;
    const cr = lerp(196 * tarnish, 52 + fine[k] * 30, p), cg = lerp(108 * tarnish, 128 + fine[k] * 40, p), cb = lerp(58 * tarnish, 112 + fine[k] * 36, p);
    const s = 1 - seam * 0.7;
    h[k] = p * 0.5 + fine[k] * 0.12 * p - seam * 1.2;
    d[i] = cr * s; d[i + 1] = cg * s; d[i + 2] = cb * s; d[i + 3] = 255;
  });
  // rivets
  const ctx = col.getContext('2d');
  for (let px = 0; px < 2; px++) for (let n = 0; n < 6; n++) for (const ox of [14, 242]) {
    const cx = px * 256 + ox, cy = 40 + n * 86;
    const g = ctx.createRadialGradient(cx - 1, cy - 1, 0, cx, cy, 5);
    g.addColorStop(0, 'rgba(255,200,150,.7)'); g.addColorStop(0.6, 'rgba(90,50,30,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - 6, cy - 6, 12, 12);
  }
  const orm = paint(S, (d, i, x, y, k) => {
    d[i] = 255;
    d[i + 1] = 255 * lerp(clamp01(0.26 + b[k] * 0.3), 0.92, P[k]);
    d[i + 2] = 255 * lerp(1, 0.05, P[k]);
    d[i + 3] = 255;
  });
  const o = tex(orm);
  return { map: tex(col, { srgb: true }), normalMap: tex(normalCanvas(h, S, 2.5)), roughnessMap: o, metalnessMap: o };
}

// ---------------------------------------------------------------- brushed metal (roughness + normal)
export function brushed() {
  const S = 512;
  const st = fbm(S, { px: 2, py: 128, octaves: 3, seed: 41 });
  const bl = fbm(S, { px: 4, py: 4, octaves: 4, seed: 42 });
  const rough = paint(S, (d, i, x, y, k) => {
    d[i] = 255; d[i + 1] = 255 * clamp01(0.3 + st[k] * 0.3 + bl[k] * 0.18); d[i + 2] = 255; d[i + 3] = 255;
  });
  return { roughnessMap: tex(rough), normalMap: tex(normalCanvas(st, S, 0.8)) };
}

// ---------------------------------------------------------------- leather grain
export function leather() {
  const S = 256;
  const n = fbm(S, { px: 40, py: 40, octaves: 3, gain: 0.6, seed: 51 });
  const w = fbm(S, { px: 3, py: 3, octaves: 4, seed: 52 });
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = Math.abs(n[i] - 0.5) * 2;
  const rough = paint(S, (d, i, x, y, k) => { d[i] = d[i + 1] = d[i + 2] = 255 * clamp01(0.38 + w[k] * 0.3 + h[k] * 0.15); d[i + 3] = 255; });
  return { normalMap: tex(normalCanvas(h, S, 2.4)), roughnessMap: tex(rough) };
}

// ---------------------------------------------------------------- bar top: black stone, copper veins, glass rings
export function barTop() {
  const S = 1024;
  const a = fbm(S, { px: 5, py: 5, octaves: 5, seed: 61 });
  const col = paint(S, (d, i, x, y, k) => { const g = 8 + a[k] * 14; d[i] = g; d[i + 1] = g * 0.96; d[i + 2] = g * 0.94; d[i + 3] = 255; });
  const ctx = col.getContext('2d');
  const rnd = mulberry32(77);
  ctx.lineCap = 'round';
  for (let n = 0; n < 26; n++) {
    let x = rnd() * S, y = rnd() * S, ang = rnd() * 6.28;
    ctx.strokeStyle = `rgba(${200 + rnd() * 55},${110 + rnd() * 60},${50 + rnd() * 40},${0.06 + rnd() * 0.16})`;
    ctx.lineWidth = 0.6 + rnd() * 1.8;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 60; s++) { ang += (rnd() - 0.5) * 0.7; x += Math.cos(ang) * 14; y += Math.sin(ang) * 14; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const sm = fbm(S, { px: 7, py: 7, octaves: 5, seed: 62 });
  const rough = paint(S, (d, i, x, y, k) => { d[i] = d[i + 1] = d[i + 2] = 255 * clamp01(0.06 + smooth(0.45, 0.8, sm[k]) * 0.13); d[i + 3] = 255; });
  const rc = rough.getContext('2d');
  for (let n = 0; n < 34; n++) { // rings left by wet glasses
    rc.strokeStyle = `rgba(255,255,255,${0.08 + rnd() * 0.16})`; rc.lineWidth = 2 + rnd() * 3;
    rc.beginPath(); rc.arc(rnd() * S, rnd() * S, 18 + rnd() * 9, rnd() * 6, rnd() * 6 + 3 + rnd() * 3.2); rc.stroke();
  }
  return { map: tex(col, { srgb: true }), roughnessMap: tex(rough) };
}

// ---------------------------------------------------------------- the rust moon
export function moon() {
  const S = 1024, c = makeCanvas(S, S), ctx = c.getContext('2d');
  const a = fbm(S, { px: 3, py: 3, octaves: 6, seed: 71 });
  const b = fbm(S, { px: 9, py: 9, octaves: 5, seed: 72 });
  const img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, i = k * 4;
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2), r = Math.hypot(dx, dy);
    const limb = Math.sqrt(Math.max(0, 1 - r * r));
    const mare = smooth(0.42, 0.62, a[k]);
    const v = (0.5 + limb * 0.5) * (1 - mare * 0.52) * (0.8 + b[k] * 0.4);
    d[i] = 255 * clamp01(v * 1.08);
    d[i + 1] = 255 * clamp01(v * (0.52 - mare * 0.12) + limb * 0.1);
    d[i + 2] = 255 * clamp01(v * (0.17 - mare * 0.06) + limb * 0.03);
    d[i + 3] = r < 0.995 ? 255 : 0;
  }
  ctx.putImageData(img, 0, 0);
  const rnd = mulberry32(19);
  for (let n = 0; n < 70; n++) { // craters
    const ang = rnd() * 6.28, rr = Math.sqrt(rnd()) * 0.92, cx = S / 2 + Math.cos(ang) * rr * S / 2, cy = S / 2 + Math.sin(ang) * rr * S / 2;
    const cr = 5 + rnd() * rnd() * 54;
    const g = ctx.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
    g.addColorStop(0, `rgba(60,14,4,${0.18 + rnd() * 0.2})`); g.addColorStop(0.78, 'rgba(60,14,4,.1)');
    g.addColorStop(0.9, `rgba(255,214,150,${0.2 + rnd() * 0.25})`); g.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, 6.3); ctx.fill();
  }
  const t = tex(c, { srgb: true, wrap: false });
  return t;
}

// ---------------------------------------------------------------- soft sprites & gradients
export function radialSprite(size = 128, stops = [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return tex(c, { srgb: true, wrap: false });
}
export function linearGlow(h = 128) { // bright at the bottom edge, fading upward
  const c = makeCanvas(4, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.38)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, h);
  return tex(c, { srgb: true, wrap: false });
}

// opaque greyscale falloffs, for use as alpha maps: light that lands on a textured surface should carry that texture
export function maskLinear(h = 128) {
  const c = makeCanvas(4, h), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, '#fff'); g.addColorStop(0.12, '#9a9a9a'); g.addColorStop(0.45, '#2e2e2e'); g.addColorStop(1, '#000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, h);
  return tex(c, { wrap: false });
}
export function maskRadial(size = 128) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#777'); g.addColorStop(0.7, '#1c1c1c'); g.addColorStop(1, '#000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return tex(c, { wrap: false });
}

// ---------------------------------------------------------------- neon lettering: crisp tubes + the wash they throw on the wall
export function neonSign(draw, w, h, color, { tube = 9, core = 0.92 } = {}) {
  const mk = (pass) => {
    const c = makeCanvas(w, h), ctx = c.getContext('2d');
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    if (pass === 'glow') {
      ctx.shadowColor = color; ctx.strokeStyle = color; ctx.fillStyle = color;
      for (const blur of [70, 40, 18]) { ctx.shadowBlur = blur; ctx.lineWidth = tube * 1.6; draw(ctx, true); }
    } else {
      ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = tube; draw(ctx, false);
      ctx.shadowBlur = 0; ctx.strokeStyle = `rgba(255,255,255,${core})`; ctx.fillStyle = `rgba(255,255,255,${core})`; ctx.lineWidth = tube * 0.42; draw(ctx, false, true);
    }
    return tex(c, { srgb: true, wrap: false });
  };
  return { tube: mk('tube'), glow: mk('glow') };
}

// ---------------------------------------------------------------- posters
export function poster(kind) {
  const W = 512, H = 720, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const F = '"Chakra Petch","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
  ctx.textBaseline = 'top';
  if (kind === 0) {
    ctx.fillStyle = '#d8442a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#12100e'; ctx.beginPath(); ctx.arc(W / 2, 300, 170, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#d8442a'; ctx.beginPath(); ctx.arc(W / 2 + 60, 270, 150, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#f2e3c8'; ctx.font = `600 92px ${F}`; ctx.fillText('月蚀之夜', 44, 500);
    ctx.font = `500 26px ${F}`; ctx.fillText('LIVE · 合成器三重奏 · 每周五 23:00', 46, 620);
    ctx.fillText('RUST MOON TAVERN  41F', 46, 660);
  } else if (kind === 1) {
    ctx.fillStyle = '#0d2a33'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) { ctx.fillStyle = i % 2 ? '#0f3d49' : '#13505e'; ctx.fillRect(0, 60 + i * 34, W, 14); }
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 150px ${F}`; ctx.fillText('雨', 60, 90);
    ctx.fillStyle = '#e9f6f7'; ctx.font = `600 54px ${F}`; ctx.fillText('不会停', 240, 190);
    ctx.font = `500 24px ${F}`; ctx.fillText('市气象局 · 酸雨橙色预警', 60, 600); ctx.fillText('外出请携带镀膜雨具', 60, 640);
  } else if (kind === 2) {
    ctx.fillStyle = '#e9dcc3'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#151515'; ctx.font = `600 64px ${F}`; ctx.fillText('寻人', 50, 50);
    ctx.fillRect(50, 140, 412, 300);
    ctx.fillStyle = '#e9dcc3'; ctx.font = `600 40px ${F}`; ctx.fillText('NO SIGNAL', 150, 270);
    ctx.fillStyle = '#151515'; ctx.font = `500 26px ${F}`;
    ['型号 K-7 调酒臂，左手第三指缺失', '最后出现于第 12 层夜市', '提供线索者：免单一个月'].forEach((s, i) => ctx.fillText(s, 50, 480 + i * 44));
    ctx.fillStyle = '#c2371f'; ctx.font = `600 34px ${F}`; ctx.fillText('联系吧台', 50, 640);
  } else {
    ctx.fillStyle = '#15121c'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#ff2f7d'); g.addColorStop(1, '#63e6ff');
    ctx.strokeStyle = g; ctx.lineWidth = 10;
    for (let i = 0; i < 7; i++) ctx.strokeRect(60 + i * 26, 80 + i * 26, W - 120 - i * 52, 380 - i * 52);
    ctx.fillStyle = '#f3e7d5'; ctx.font = `600 58px ${F}`; ctx.fillText('义体保养', 60, 500);
    ctx.font = `500 26px ${F}`; ctx.fillText('关节润滑 · 固件降级 · 当日取件', 60, 590); ctx.fillText('B2 层 14 号铺', 60, 632);
  }
  // paper wear
  const rnd = mulberry32(90 + kind);
  for (let n = 0; n < 900; n++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`; ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3); }
  for (let n = 0; n < 5; n++) { ctx.strokeStyle = `rgba(255,255,255,${0.04 + rnd() * 0.05})`; ctx.lineWidth = 1; ctx.beginPath(); const y = rnd() * H; ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 30); ctx.stroke(); }
  return tex(c, { srgb: true, wrap: false });
}

// ---------------------------------------------------------------- machine faces (emissive)
export function vendingFront() {
  const W = 512, H = 1024, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const F = '"Chakra Petch","PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillStyle = '#04070a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0b2d38'; ctx.fillRect(24, 24, W - 48, 110);
  ctx.fillStyle = '#7ff0ff'; ctx.font = `600 58px ${F}`; ctx.textBaseline = 'middle'; ctx.fillText('合成饮料', 44, 66);
  ctx.font = `500 22px ${F}`; ctx.fillStyle = '#c9f7ff'; ctx.fillText('SYNTH DRINK · 24H', 46, 112);
  const rnd = mulberry32(404);
  const cols = ['#ff2f7d', '#63e6ff', '#ffd23f', '#9dff6a', '#ff8436', '#b98cff'];
  for (let r = 0; r < 5; r++) {
    const y = 160 + r * 132;
    ctx.fillStyle = '#d8f4ff'; ctx.globalAlpha = 0.16; ctx.fillRect(24, y, W - 48, 118); ctx.globalAlpha = 1;
    for (let k = 0; k < 6; k++) {
      const x = 42 + k * 74, col = cols[Math.floor(rnd() * cols.length)];
      if (rnd() < 0.14) continue; // sold out
      ctx.fillStyle = col; ctx.fillRect(x, y + 14, 46, 84);
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(x, y + 40, 46, 22);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 34, y + 14, 12, 84);
    }
    ctx.fillStyle = '#ff5a3c'; ctx.font = `500 15px ${F}`;
    for (let k = 0; k < 6; k++) ctx.fillText(`¥${8 + Math.floor(rnd() * 30)}`, 46 + k * 74, y + 110);
  }
  ctx.fillStyle = '#10161b'; ctx.fillRect(24, 830, W - 48, 170);
  ctx.fillStyle = '#ff8436'; ctx.font = `500 20px ${F}`; ctx.fillText('请刷神经支付环', 260, 870);
  ctx.strokeStyle = '#ff8436'; ctx.lineWidth = 3; ctx.strokeRect(300, 900, 120, 70);
  ctx.fillStyle = '#020304'; ctx.fillRect(48, 890, 200, 90);
  return tex(c, { srgb: true, wrap: false });
}

export function jukeFront() {
  const W = 512, H = 768, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const F = '"Chakra Petch","PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillStyle = '#060406'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 5; i++) {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#ff2f7d'); g.addColorStop(0.5, '#ffb347'); g.addColorStop(1, '#63e6ff');
    ctx.strokeStyle = g; ctx.lineWidth = 12; ctx.globalAlpha = 1 - i * 0.16;
    ctx.beginPath(); ctx.arc(W / 2, 330, 215 - i * 30, Math.PI, 0); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#12090c'; ctx.fillRect(70, 330, W - 140, 180);
  ctx.fillStyle = '#ffcf9a'; ctx.font = `600 34px ${F}`; ctx.textBaseline = 'top'; ctx.fillText('点唱机', 92, 346);
  ctx.font = `500 20px ${F}`; ctx.fillStyle = '#ff9b6b';
  ['A1  锈月慢板', 'A2  雨线', 'A3  末班磁浮'].forEach((s, i) => ctx.fillText(s, 92, 398 + i * 34));
  for (let k = 0; k < 9; k++) { ctx.fillStyle = k % 3 === 0 ? '#63e6ff' : '#ff8436'; ctx.fillRect(74 + k * 42, 540, 28, 28); }
  ctx.fillStyle = '#0c0c10'; ctx.fillRect(70, 600, W - 140, 130);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 34; x++) { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(78 + x * 10.6, 608 + y * 10, 5, 5); }
  return tex(c, { srgb: true, wrap: false });
}

export function exitSign() {
  const c = makeCanvas(256, 96), ctx = c.getContext('2d');
  ctx.fillStyle = '#03170c'; ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#5dffa0'; ctx.font = '600 44px "Chakra Petch","PingFang SC","Microsoft YaHei",sans-serif'; ctx.textBaseline = 'middle';
  ctx.fillText('出口', 18, 50); ctx.font = '600 30px "Chakra Petch",sans-serif'; ctx.fillText('EXIT', 130, 52);
  return tex(c, { srgb: true, wrap: false });
}

export function crtScreen() {
  const c = makeCanvas(512, 384), ctx = c.getContext('2d');
  const F = '"Chakra Petch","PingFang SC","Microsoft YaHei",sans-serif';
  const g = ctx.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#102a44'); g.addColorStop(1, '#06101c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 384);
  ctx.fillStyle = '#ff5a3c'; ctx.fillRect(0, 300, 512, 54);
  ctx.fillStyle = '#fff'; ctx.font = `600 30px ${F}`; ctx.textBaseline = 'middle'; ctx.fillText('酸雨橙色预警 · 磁浮 7 号线延误', 16, 328);
  ctx.fillStyle = '#bfe9ff'; ctx.font = `600 96px ${F}`; ctx.fillText('14°', 40, 110);
  ctx.font = `500 30px ${F}`; ctx.fillText('降水概率 100%', 40, 200); ctx.fillText('夜城气象台 03:17', 40, 244);
  ctx.strokeStyle = '#63e6ff'; ctx.lineWidth = 4;
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(330 + i * 18, 70); ctx.lineTo(318 + i * 18, 110); ctx.stroke(); ctx.beginPath(); ctx.moveTo(340 + i * 18, 130); ctx.lineTo(328 + i * 18, 170); ctx.stroke(); }
  return tex(c, { srgb: true, wrap: false });
}

// ---------------------------------------------------------------- floor mask: R = wetness, G = baked occlusion
export function floorMask(W, D, ao) {
  const cw = 1024, ch = Math.round(1024 * D / W), c = makeCanvas(cw, ch), ctx = c.getContext('2d');
  const sx = cw / W, sz = ch / D;
  const X = (x) => (x + W / 2) * sx, Z = (z) => (z + D / 2) * sz;
  // occlusion in green
  ctx.fillStyle = 'rgb(0,255,0)'; ctx.fillRect(0, 0, cw, ch);
  ctx.globalCompositeOperation = 'multiply';
  const edge = (x0, y0, x1, y1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgb(0,90,0)'); g.addColorStop(1, 'rgb(0,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); };
  edge(0, 0, 46, 0); edge(cw, 0, cw - 46, 0); edge(0, 0, 0, 46); edge(0, ch, 0, ch - 46);
  for (const r of ao.rects) {
    const pad = (r.pad ?? 0.28) * sx, x0 = X(r.minX), x1 = X(r.maxX), z0 = Z(r.minZ), z1 = Z(r.maxZ);
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${r.k ?? 0.85})`; ctx.shadowBlur = pad; ctx.shadowOffsetX = 5000;
    ctx.fillStyle = '#000'; ctx.fillRect(x0 - 5000, z0, x1 - x0, z1 - z0);
    ctx.restore();
  }
  for (const s of ao.circles) {
    const g = ctx.createRadialGradient(X(s.x), Z(s.z), s.r * sx * 0.4, X(s.x), Z(s.z), s.r * sx * 1.9);
    const k = Math.round(255 * (1 - (s.k ?? 0.75)));
    g.addColorStop(0, `rgb(0,${k},0)`); g.addColorStop(1, 'rgb(0,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(s.x), Z(s.z), s.r * sx * 1.9, 0, 6.3); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // wetness in red, composited on a separate canvas
  const n1 = fbm(512, { px: 5, py: 5, octaves: 5, seed: 91 });
  const wet = makeCanvas(cw, ch), wc = wet.getContext('2d'), img = wc.createImageData(cw, ch), d = img.data;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const wx = x / sx - W / 2, wz = y / sz - D / 2;
    const n = n1[((y >> 1) % 512) * 512 + ((x >> 1) % 512)];
    const door = Math.exp(-(((wx + 0.6) ** 2) / 9 + ((wz - 4.6) ** 2) / 5)); // tracked-in rain
    const win = smooth(4.6, 6.9, wx) * 0.22;
    const v = smooth(0.5, 0.66, n + door * 0.34 + win);
    const i = (y * cw + x) * 4;
    d[i] = v * 255; d[i + 3] = 255;
  }
  wc.putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(wet, 0, 0);
  const t = tex(c, { wrap: false });
  return t;
}
