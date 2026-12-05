// The window: three painted skyline layers with true parallax, seen through rain running down the glass.
import * as THREE from 'three';
import { makeCanvas, mulberry32, tex } from './tex.js';

const WARM = [[255, 196, 120], [255, 170, 90], [255, 220, 170]];
const COOL = [[150, 210, 255], [190, 235, 255], [120, 255, 230]];
const ODD = [[255, 60, 140], [170, 120, 255], [150, 255, 120]];
const SIGN = ['#ff2f7d', '#63e6ff', '#ffd23f', '#ff5a3c', '#9dff6a', '#c58cff'];
const WORDS = ['酒', '麺', '薬', '電', '夜市', '旅館', '修理', '当', '湯', '茶', '賭', '義体', '24H', '網'];

function windows(ctx, rnd, x, top, w, bottom, o) {
  const pal = rnd() < o.warm ? WARM : rnd() < 0.8 ? COOL : ODD;
  for (let yy = top + o.pad; yy < bottom - o.ch; yy += o.ch + o.gy) {
    const row = rnd();
    const dens = row < 0.12 ? 0.85 : row < 0.3 ? 0.05 : o.lit;
    for (let xx = x + o.pad; xx <= x + w - o.cw - o.pad; xx += o.cw + o.gx) {
      if (rnd() > dens) continue;
      const c = pal[Math.floor(rnd() * pal.length)], a = 0.3 + rnd() * 0.7;
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
      ctx.fillRect(xx, yy, o.cw, o.ch);
      if (o.detail && rnd() < 0.5) { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(xx, yy, o.cw, o.ch * (0.2 + rnd() * 0.6)); } // blinds
    }
  }
}
function wrapDraw(W, x, w, fn) { fn(x); if (x + w > W) fn(x - W); }
function vertSign(ctx, rnd, x, y, w, h, F) {
  const col = SIGN[Math.floor(rnd() * SIGN.length)];
  ctx.save();
  ctx.shadowColor = col; ctx.shadowBlur = w * 0.9;
  ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, w * 0.08); ctx.strokeRect(x, y, w, h);
  const word = WORDS[Math.floor(rnd() * WORDS.length)], chars = [...word];
  ctx.fillStyle = col; ctx.font = `700 ${w * 0.78}px ${F}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const n = Math.max(2, Math.floor(h / (w * 1.05)));
  for (let i = 0; i < n; i++) ctx.fillText(chars[i % chars.length], x + w / 2, y + (i + 0.5) * (h / n));
  ctx.restore();
}

function paintLayers(size) {
  const W = size, H = size / 2;
  const F = '"Chakra Petch","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';
  const k = W / 2048;

  // ---- far skyline: 1400 m x 420 m
  const far = makeCanvas(W, H), fc = far.getContext('2d');
  let rnd = mulberry32(1001);
  for (let pass = 0; pass < 2; pass++) {
    let x = 0;
    while (x < W) {
      const w = (14 + rnd() * 50) * k, tall = rnd() < 0.12;
      const top = H * (pass ? 0.42 : 0.3) + rnd() * H * 0.3 - (tall ? H * 0.26 * rnd() : 0);
      const sh = pass ? 20 : 30;
      wrapDraw(W, x, w, (xx) => {
        fc.fillStyle = `rgb(${sh * 0.7},${sh * 0.8},${sh * 1.35})`; fc.fillRect(xx, top, w, H - top);
        windows(fc, rnd, xx, top, w, H, { cw: 1.6 * k, ch: 1.6 * k, gx: 2.6 * k, gy: 3.2 * k, pad: 2 * k, lit: 0.2, warm: 0.6 });
        if (tall) { fc.fillStyle = '#ff4030'; fc.fillRect(xx + w / 2 - 1.5 * k, top - 3 * k, 3 * k, 3 * k); fc.fillStyle = `rgb(${sh},${sh},${sh * 1.4})`; fc.fillRect(xx + w / 2 - 0.5 * k, top - 22 * k, 1.2 * k, 22 * k); }
        if (rnd() < 0.1) { const c = SIGN[Math.floor(rnd() * SIGN.length)]; fc.save(); fc.shadowColor = c; fc.shadowBlur = 10 * k; fc.fillStyle = c; fc.fillRect(xx + 2 * k, top + 4 * k, w - 4 * k, 5 * k); fc.restore(); }
      });
      x += w + (rnd() < 0.3 ? rnd() * 20 * k : 0);
    }
  }
  // ---- mid: 360 m x 180 m
  const mid = makeCanvas(W, H), mc = mid.getContext('2d');
  rnd = mulberry32(2002);
  let x = 0;
  while (x < W - 40 * k) {
    const w = (90 + rnd() * 190) * k, top = H * (0.08 + rnd() * 0.5);
    const g = 14 + rnd() * 8;
    wrapDraw(W, x, w, (xx) => {
      mc.fillStyle = `rgb(${g * 0.8},${g * 0.85},${g * 1.25})`; mc.fillRect(xx, top, w, H - top);
      const cw = (3 + rnd() * 3) * k;
      windows(mc, rnd, xx, top, w, H, { cw, ch: cw * 1.5, gx: cw * 0.9, gy: cw * 1.4, pad: 6 * k, lit: 0.24 + rnd() * 0.2, warm: 0.55 });
      const lg = mc.createLinearGradient(0, top, 0, H); lg.addColorStop(0, 'rgba(255,80,120,0)'); lg.addColorStop(1, 'rgba(255,90,90,.16)');
      mc.fillStyle = lg; mc.fillRect(xx, top, w, H - top);
      // roof clutter
      mc.fillStyle = 'rgb(9,10,16)';
      for (let n = 0; n < 4; n++) mc.fillRect(xx + rnd() * (w - 20 * k), top - (4 + rnd() * 14) * k, (8 + rnd() * 22) * k, 18 * k);
      mc.fillRect(xx + w * rnd(), top - 46 * k, 1.5 * k, 46 * k);
      for (let n = 0; n < 2; n++) if (rnd() < 0.75) vertSign(mc, rnd, xx + rnd() * (w - 26 * k), top + (20 + rnd() * 200) * k, (16 + rnd() * 12) * k, (90 + rnd() * 150) * k, F);
      if (rnd() < 0.55) { // billboard
        const bw = (70 + rnd() * 70) * k, bh = bw * 0.5, bx = xx + rnd() * Math.max(1, w - bw), by = top + (30 + rnd() * 160) * k;
        const c1 = SIGN[Math.floor(rnd() * SIGN.length)], c2 = SIGN[Math.floor(rnd() * SIGN.length)];
        const bg = mc.createLinearGradient(bx, by, bx + bw, by + bh); bg.addColorStop(0, c1); bg.addColorStop(1, c2);
        mc.save(); mc.shadowColor = c1; mc.shadowBlur = 24 * k; mc.fillStyle = bg; mc.fillRect(bx, by, bw, bh); mc.restore();
        mc.fillStyle = 'rgba(0,0,0,.55)'; mc.font = `700 ${bh * 0.62}px ${F}`; mc.textAlign = 'center'; mc.textBaseline = 'middle';
        mc.fillText(WORDS[Math.floor(rnd() * WORDS.length)], bx + bw / 2, by + bh / 2);
      }
    });
    x += w + (rnd() < 0.7 ? (18 + rnd() * 70) * k : 0);
  }
  // ---- near: 128 m x 64 m, the block across the street
  const near = makeCanvas(W, H), nc = near.getContext('2d');
  rnd = mulberry32(3003);
  const blocks = [[0.02, 0.2, 0.0], [0.33, 0.14, 0.56], [0.6, 0.23, 0.2], [0.9, 0.07, 0.42]];
  for (const [bx, bw, bt] of blocks) {
    const xx = bx * W, w = bw * W, top = bt * H;
    nc.fillStyle = 'rgb(10,11,15)'; nc.fillRect(xx, top, w, H - top);
    // floor slabs and pilasters
    nc.fillStyle = 'rgb(17,18,24)';
    for (let yy = top; yy < H; yy += 50 * k) nc.fillRect(xx, yy, w, 5 * k);
    for (let px = xx; px < xx + w; px += 58 * k) nc.fillRect(px, top, 5 * k, H - top);
    windows(nc, rnd, xx + 6 * k, top + 8 * k, w - 12 * k, H, { cw: 40 * k, ch: 30 * k, gx: 18 * k, gy: 20 * k, pad: 6 * k, lit: 0.3, warm: 0.7, detail: true });
    // pipes and units
    nc.fillStyle = 'rgb(5,6,8)';
    for (let n = 0; n < 5; n++) nc.fillRect(xx + rnd() * w, top, 4 * k, H - top);
    for (let n = 0; n < 14; n++) nc.fillRect(xx + rnd() * (w - 20 * k), top + rnd() * (H - top), 18 * k, 12 * k);
    const lg = nc.createLinearGradient(0, top, 0, H); lg.addColorStop(0, 'rgba(255,60,130,.03)'); lg.addColorStop(1, 'rgba(255,110,70,.2)');
    nc.fillStyle = lg; nc.fillRect(xx, top, w, H - top);
    if (bt > 0.1) { // rooftop: tank, mast, a sign with its back to us
      nc.fillStyle = 'rgb(8,9,12)'; nc.fillRect(xx + w * 0.15, top - 30 * k, 60 * k, 30 * k); nc.fillRect(xx + w * 0.7, top - 90 * k, 3 * k, 90 * k);
      nc.fillStyle = '#ff4030'; nc.fillRect(xx + w * 0.7 - 2 * k, top - 94 * k, 7 * k, 6 * k);
    }
    vertSign(nc, rnd, xx + w - 46 * k, top + 40 * k, 34 * k, 300 * k, F);
    if (bw > 0.15) vertSign(nc, rnd, xx + 20 * k, top + 120 * k, 44 * k, 260 * k, F);
  }
  const mk = (c) => { const t = tex(c, { srgb: true, aniso: 4 }); t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  return { far: mk(far), mid: mk(mid), near: mk(near) };
}

const VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */`
uniform sampler2D tFar, tMid, tNear;
uniform float uTime, uFlash, uGain;
varying vec3 vWorld;

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }

// A drop that sticks, then slips. The grid scrolls at exactly the rate the drop climbs inside its cell,
// so on the glass it holds still for three quarters of each cycle and then runs.
vec3 slide(vec2 uv, float t, float scale, float seed) {
  vec2 g = uv * scale * vec2(7.0, 1.0);
  float col = floor(g.x);
  float rate = 0.10 + 0.16 * h11(col * 7.31 + seed);
  g.y += t * rate * (0.7 / 0.75) + h11(col * 3.17 + seed) * 31.0;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float n = h21(id + seed);
  if (n < 0.42) return vec3(0.0);
  float ph = fract(t * rate + n * 17.0);
  float py = ph < 0.25 ? mix(0.35, -0.35, smoothstep(0.0, 0.25, ph)) : mix(-0.35, 0.35, (ph - 0.25) / 0.75);
  float px = (n - 0.71) * 0.6 + sin(g.y * 9.0 + n * 40.0) * 0.06;
  float R = (0.14 + 0.1 * fract(n * 91.7)) / (scale * 7.0);
  vec2 d = vec2((f.x - px) / (scale * 7.0), (f.y - py) / scale);
  if (d.y > 0.0) d.y *= 0.62; // teardrop
  float m = smoothstep(R, R * 0.55, length(d));
  float above = f.y - py;
  float trail = step(0.0, above) * smoothstep(R * 0.75, R * 0.2, abs(d.x)) * clamp(1.0 - above / 0.75, 0.0, 1.0);
  vec2 off = d / R * m + vec2(d.x / R * 0.35, 0.0) * trail * (1.0 - m);
  return vec3(off, max(m, trail * 0.85));
}
vec3 beads(vec2 uv, float t) {
  vec2 g = uv * 46.0, id = floor(g), f = fract(g) - 0.5;
  float n = h21(id + 5.0);
  vec2 o = (h22(id) - 0.5) * 0.55;
  float life = fract(t * 0.035 * (0.5 + n) + n * 9.0);
  float R = (0.1 + 0.22 * fract(n * 53.0)) * smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.85, life);
  vec2 d = f - o;
  float m = smoothstep(R, R * 0.45, length(d)) * step(0.72, n);
  return vec3(d / max(R, 0.001) * m, m);
}

vec4 layer(sampler2D t, vec3 ro, vec3 rd, float dist, vec2 span, float y0, float bias) {
  vec3 p = ro + rd * (dist / max(rd.x, 0.04));
  vec2 uv = vec2(p.z / span.x + 0.5, (p.y - y0) / span.y);
  vec4 c = texture2D(t, uv, bias);
  c.a *= step(uv.y, 1.0);
  return c;
}
vec3 billboard(vec3 ro, vec3 rd, float t, out float a) {
  vec3 p = ro + rd * (58.0 / max(rd.x, 0.04));
  vec2 q = (p.zy - vec2(-17.0, 6.0)) / vec2(26.0, 15.0);
  a = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  float swap = 0.5 + 0.5 * sin(t * 0.4);
  vec3 c1 = vec3(1.0, 0.12, 0.42), c2 = vec3(0.2, 0.85, 1.0);
  vec3 base = mix(c1, c2, smoothstep(0.35, 0.65, swap));
  float ring = smoothstep(0.03, 0.0, abs(length((q - vec2(0.3, 0.5)) * vec2(1.73, 1.0)) - 0.3 - 0.03 * sin(t * 1.3)));
  float bars = step(0.5, fract(q.x * 9.0 - t * 0.25)) * step(0.62, q.x) * step(0.2, q.y) * step(q.y, 0.8) * (0.3 + 0.7 * h11(floor(q.x * 9.0 - t * 0.25)));
  float scan = 0.82 + 0.18 * sin(q.y * 260.0);
  return base * (0.22 + ring * 2.2 + bars * 1.3) * scan * 2.4;
}
vec3 traffic(vec3 ro, vec3 rd, float t) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), dist = 44.0 + 36.0 * fi;
    vec3 p = ro + rd * (dist / max(rd.x, 0.04));
    float dir = mod(fi, 2.0) * 2.0 - 1.0;
    float s = p.z + t * (13.0 + 7.0 * fi) * dir;
    float cell = floor(s / 46.0), fz = mod(s, 46.0) - 23.0;
    float on = step(0.4, h11(cell * 1.7 + fi * 13.0));
    float dy = p.y - (-9.0 + 15.0 * fi + sin(cell + fi) * 2.0);
    float glow = on * exp(-(fz * fz * 0.5 + dy * dy * 2.4));
    vec3 c = dir * fz > 0.0 ? vec3(1.0, 0.92, 0.8) : vec3(1.0, 0.12, 0.06);
    acc += c * glow * 5.0;
  }
  return acc;
}

void main() {
  vec3 ro = vWorld;
  vec3 rd = normalize(vWorld - cameraPosition);
  vec2 wuv = vec2(vWorld.z, vWorld.y);

  vec3 a = slide(wuv, uTime, 3.2, 0.0);
  vec3 b = slide(wuv * 1.37 + 3.7, uTime * 1.18, 4.6, 19.0);
  vec3 c = beads(wuv, uTime); vec3 c2 = beads(wuv * 0.43 + 11.0, uTime * 0.7 + 30.0); c = c.z > c2.z ? c : c2;
  vec2 off = a.xy + b.xy + c.xy * 0.4;
  float clear = max(max(a.z, b.z), c.z);
  float mist = 0.55 + 0.45 * vnoise(wuv * 1.6 + 7.0);
  float bias = mix(2.3 * mist, 0.0, clear);

  rd = normalize(rd + vec3(0.0, -off.y, -off.x) * 0.3);

  // sky: sodium haze low, bruised cloud above
  float el = rd.y / max(rd.x, 0.04);
  float cloud = vnoise(vec2(rd.z / max(rd.x, 0.04) * 1.6 + uTime * 0.006, el * 3.0));
  vec3 sky = mix(vec3(0.15, 0.05, 0.1), vec3(0.012, 0.015, 0.035), smoothstep(-0.05, 0.7, el));
  sky += vec3(0.5, 0.2, 0.12) * exp(-max(el, 0.0) * 5.0) * 0.2;
  sky *= 0.6 + 0.6 * cloud;
  sky += vec3(0.55, 0.65, 1.0) * uFlash * (0.25 + cloud * 0.75);
  vec3 fogc = vec3(0.12, 0.05, 0.1) + vec3(0.4, 0.5, 0.9) * uFlash * 0.25;

  vec3 col = sky;
  vec4 f = layer(tFar, ro, rd, 330.0, vec2(1400.0, 420.0), -170.0, bias + 0.5);
  col = mix(col, mix(f.rgb * 2.6, fogc, 0.62), f.a);
  vec4 m = layer(tMid, ro, rd, 95.0, vec2(360.0, 180.0), -74.0, bias);
  col = mix(col, mix(m.rgb * 3.0, fogc, 0.3), m.a);
  float ba; vec3 bb = billboard(ro, rd, uTime, ba);
  col = mix(col, bb, ba * (1.0 - 0.6 * smoothstep(0.0, 2.6, bias)));
  col += traffic(ro, rd, uTime) * (1.0 - 0.5 * smoothstep(0.0, 2.6, bias));
  vec4 n = layer(tNear, ro, rd, 30.0, vec2(128.0, 64.0), -42.0, bias);
  col = mix(col, mix(n.rgb * 3.2, fogc, 0.07), n.a);
  col += vec3(0.5, 0.17, 0.14) * smoothstep(0.1, -1.2, el) * 0.22; // street glow from below

  // rain falling outside, caught by the city light
  vec2 rg = vec2(vWorld.z * 60.0 + vWorld.y * 5.0, vWorld.y * 2.2 + uTime * 7.0);
  float rn = h21(floor(rg));
  float streak = step(0.9, rn) * (1.0 - abs(fract(rg.x) - 0.5) * 2.0) * smoothstep(0.0, 0.3, fract(rg.y)) * smoothstep(1.0, 0.3, fract(rg.y));
  col += (fogc + 0.2) * streak * 0.2 * (1.0 - clear);

  // the glass itself: misted where no drop has wiped it, a warm glint on each drop
  col = mix(col, col * 0.88 + fogc * 0.06, (1.0 - clear) * mist);
  float glint = pow(max(dot(normalize(off + 1e-4), normalize(vec2(-0.5, 0.75))), 0.0), 6.0) * smoothstep(0.5, 1.0, length(off));
  col += vec3(1.0, 0.72, 0.45) * glint * 0.18;
  col *= 1.0 - 0.45 * smoothstep(0.75, 1.0, length(off)); // dark rim where the lens bends away

  gl_FragColor = vec4(col * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createCityGlass({ small = false } = {}) {
  const layers = paintLayers(small ? 1024 : 2048);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tFar: { value: layers.far }, tMid: { value: layers.mid }, tNear: { value: layers.near },
      uTime: { value: 0 }, uFlash: { value: 0 }, uGain: { value: 1.25 },
    },
    vertexShader: VERT, fragmentShader: FRAG,
  });
  return material;
}
