// Characters, machines and atmospheric effects. Each builder returns a group and, where it moves, an update(t, dt).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './tex.js';

export const hdr = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
export const glowMat = (hex, k = 1, extra = {}) => new THREE.MeshBasicMaterial({ color: hdr(hex, k), ...extra });
export const addMat = (map, hex, k = 1, extra = {}) => new THREE.MeshBasicMaterial({
  map, color: hdr(hex, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, ...extra,
});

// ------------------------------------------------------------------ light shafts
const coneVert = /* glsl */`
varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vW;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal; vV = -mv.xyz; vH = uv.y; vW = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
}`;
const coneFrag = /* glsl */`
uniform vec3 uColor; uniform float uK, uTime, uFlip;
varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vW;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.4);
  float hh = mix(vH, 1.0 - vH, uFlip);
  float fall = pow(hh, 1.7);
  float haze = 0.7 + 0.5 * n(vW.xz * 2.2 + vec2(uTime * 0.05, vW.y * 1.5 - uTime * 0.03));
  gl_FragColor = vec4(uColor * edge * fall * haze * uK, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function lightCone(rTop, rBottom, height, color, k, flip = false) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uK: { value: k }, uTime: { value: 0 }, uFlip: { value: flip ? 1 : 0 } },
    vertexShader: coneVert, fragmentShader: coneFrag,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, 40, 1, true), mat);
  m.renderOrder = 5;
  return m;
}

// ------------------------------------------------------------------ dust in the air
export function dust(count, box) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  const rnd = T.mulberry32(313);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = box.min.x + rnd() * (box.max.x - box.min.x);
    pos[i * 3 + 1] = box.min.y + rnd() * (box.max.y - box.min.y);
    pos[i * 3 + 2] = box.min.z + rnd() * (box.max.z - box.min.z);
    seed[i] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime, uScale; varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.04 + aSeed * 0.05);
        p.x += sin(t * 3.1 + aSeed * 40.0) * 0.35; p.z += cos(t * 2.3 + aSeed * 70.0) * 0.35;
        p.y += sin(t * 1.7 + aSeed * 90.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.2 + aSeed * 2.4) * uScale / max(-mv.z, 0.3) * 0.004;
        vA = (0.25 + 0.75 * sin(uTime * 0.6 + aSeed * 50.0) * 0.5 + 0.5) * smoothstep(0.25, 1.2, -mv.z);
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.7) * smoothstep(0.5, 0.0, d) * vA * 0.11, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false; pts.renderOrder = 6;
  return pts;
}

// ------------------------------------------------------------------ a cigarette left burning
export function smokeWisp() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vUv;
      void main() {
        float y = vUv.y, t = uTime * 0.35;
        float cx = 0.5 + (sin(y * 7.0 - t * 3.0) * 0.1 + sin(y * 17.0 - t * 5.0 + 1.3) * 0.05) * y * 1.6;
        float cx2 = 0.5 + (sin(y * 5.0 - t * 2.2 + 2.0) * 0.14 + sin(y * 13.0 - t * 4.0) * 0.05) * y * 1.6;
        float w = 0.012 + y * 0.09;
        float a = smoothstep(w, 0.0, abs(vUv.x - cx)) + 0.7 * smoothstep(w * 1.4, 0.0, abs(vUv.x - cx2));
        a *= smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.35, y);
        gl_FragColor = vec4(vec3(0.75, 0.8, 0.9) * a * 0.1, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.9), mat);
  m.renderOrder = 6;
  return m;
}

// ------------------------------------------------------------------ the bartender
export function bartender(mats) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const { gun, copper, chrome, rubber } = mats;
  add(new THREE.CylinderGeometry(0.13, 0.17, 0.92, 20), gun, 0, 0.46, 0);
  add(new THREE.SphereGeometry(0.15, 24, 16), rubber, 0, 0.98, 0);
  const torso = add(new RoundedBoxGeometry(0.52, 0.58, 0.3, 4, 0.07), gun, 0, 1.32, 0);
  add(new RoundedBoxGeometry(0.32, 0.22, 0.03, 2, 0.012), copper, 0, 1.4, 0.15);
  const chest = add(new THREE.BoxGeometry(0.2, 0.018, 0.01), glowMat(0xff8a3a, 3.5), 0, 1.24, 0.153);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.34, 0.012, 0.012), rubber, 0, 1.08 + i * 0.022, 0.146);
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 16), rubber, 0, 1.65, 0);

  const head = new THREE.Group(); head.position.set(0, 1.8, 0); g.add(head);
  add(new RoundedBoxGeometry(0.3, 0.22, 0.27, 4, 0.06), gun, 0, 0, 0, head);
  const visorMat = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  add(new RoundedBoxGeometry(0.265, 0.1, 0.03, 2, 0.012), visorMat, 0, 0.012, 0.128, head);
  const eyeMat = glowMat(0xffa24a, 5);
  const eyeL = add(new THREE.BoxGeometry(0.05, 0.014, 0.004), eyeMat, -0.06, 0.016, 0.1445, head);
  const eyeR = add(new THREE.BoxGeometry(0.05, 0.014, 0.004), eyeMat, 0.06, 0.016, 0.1445, head);
  for (const s of [-1, 1]) { const e = add(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 20), copper, s * 0.158, 0, 0, head); e.rotation.z = Math.PI / 2; }
  add(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), chrome, 0.1, 0.19, -0.05, head);
  const tip = add(new THREE.SphereGeometry(0.01, 8, 8), glowMat(0xff2a2a, 6), 0.1, 0.275, -0.05, head);

  const arms = [];
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.09, 20, 14), copper, s * 0.33, 1.52, 0);
    const sh = new THREE.Group(); sh.position.set(s * 0.33, 1.52, 0); g.add(sh);
    add(new THREE.CylinderGeometry(0.048, 0.042, 0.3, 14), gun, 0, -0.16, 0, sh);
    const el = new THREE.Group(); el.position.set(0, -0.32, 0); sh.add(el);
    add(new THREE.SphereGeometry(0.055, 16, 12), rubber, 0, 0, 0, el);
    add(new THREE.CylinderGeometry(0.04, 0.036, 0.26, 14), gun, 0, -0.15, 0, el);
    add(new THREE.CylinderGeometry(0.044, 0.044, 0.03, 14), copper, 0, -0.27, 0, el);
    const hand = new THREE.Group(); hand.position.set(0, -0.31, 0); el.add(hand);
    add(new RoundedBoxGeometry(0.075, 0.06, 0.05, 2, 0.012), rubber, 0, 0, 0, hand);
    for (const f of [-0.025, 0, 0.025]) add(new THREE.BoxGeometry(0.016, 0.07, 0.018), gun, f, -0.055, 0.012, hand);
    add(new THREE.BoxGeometry(0.016, 0.055, 0.018), gun, s * -0.034, -0.03, -0.018, hand);
    arms.push({ sh, el, hand, s });
  }
  // what it is busy with: a tumbler in the left hand, a cloth in the right
  const glass = add(new THREE.CylinderGeometry(0.036, 0.03, 0.09, 20, 1, true), mats.glass, 0, -0.06, 0.05, arms[0].hand);
  glass.rotation.x = Math.PI / 2;
  const cloth = add(new RoundedBoxGeometry(0.11, 0.035, 0.09, 2, 0.015), new THREE.MeshStandardMaterial({ color: 0xcfc8ba, roughness: 0.95 }), 0, -0.08, 0.03, arms[1].hand);
  const shaker = add(new THREE.CylinderGeometry(0.034, 0.028, 0.2, 20), chrome, 0, -0.1, 0.04, arms[1].hand);
  shaker.visible = false;

  const state = { mode: 'idle', modeT: 0, yaw: 0, pitch: 0, talk: 0, blink: 0 };
  const tmp = new THREE.Vector3();
  function update(t, dt, playerPos) {
    state.modeT += dt;
    // head follows the guest once they are close enough to be a guest
    g.getWorldPosition(tmp);
    const dx = playerPos.x - tmp.x, dz = playerPos.z - tmp.z, dist = Math.hypot(dx, dz);
    const near = dist < 5.5;
    const wantYaw = near ? THREE.MathUtils.clamp(Math.atan2(dx, dz), -1.25, 1.25) : Math.sin(t * 0.3) * 0.25;
    const wantPitch = near ? THREE.MathUtils.clamp(Math.atan2(1.8 - playerPos.y, dist) * -1, -0.3, 0.3) : 0.28;
    const k = 1 - Math.exp(-dt * 4);
    state.yaw += (wantYaw - state.yaw) * k; state.pitch += (wantPitch - state.pitch) * k;
    head.rotation.set(state.pitch, state.yaw, Math.sin(t * 0.7) * 0.02);
    torso.rotation.y = state.yaw * 0.18;
    // eyes: a slow blink, and they widen in time with speech
    state.blink = (t % 5.2) > 5.05 ? 0.1 : 1;
    const talk = state.talk > 0 ? 0.6 + 0.4 * Math.abs(Math.sin(t * 19)) : 1;
    state.talk = Math.max(0, state.talk - dt);
    eyeL.scale.set(talk, state.blink * (state.talk > 0 ? 1.6 : 1), 1); eyeR.scale.copy(eyeL.scale);
    tip.visible = (t % 1.6) < 0.8;
    chest.material.color.copy(hdr(0xff8a3a, 2.5 + Math.sin(t * 2.1) * 1));

    const [L, R] = arms;
    if (state.mode === 'shake') {
      glass.visible = false; cloth.visible = false; shaker.visible = true;
      const w = Math.sin(t * 17) * 0.22;
      R.sh.rotation.set(-1.0 + w * 0.5, 0, -0.35); R.el.rotation.set(-1.5 + w, 0, 0.5);
      L.sh.rotation.set(-0.95 + w * 0.5, 0, 0.35); L.el.rotation.set(-1.45 + w, 0, -0.55);
    } else if (state.mode === 'serve') {
      glass.visible = false; cloth.visible = false; shaker.visible = false;
      const p = Math.min(1, state.modeT / 0.8), e = Math.sin(p * Math.PI);
      R.sh.rotation.set(-0.55 - e * 0.75, 0, -0.1); R.el.rotation.set(-0.9 + e * 0.5, 0, 0);
      L.sh.rotation.set(-0.3, 0, 0.12); L.el.rotation.set(-1.2, 0, 0);
    } else {
      glass.visible = true; cloth.visible = true; shaker.visible = false;
      L.sh.rotation.set(-0.42, 0, 0.3); L.el.rotation.set(-1.25, 0, -0.5);
      R.sh.rotation.set(-0.45 + Math.sin(t * 2.6) * 0.04, 0, -0.3); R.el.rotation.set(-1.22 + Math.sin(t * 5.2) * 0.07, 0, 0.5 + Math.cos(t * 5.2) * 0.08);
      R.hand.rotation.y = Math.sin(t * 5.2) * 0.5;
    }
  }
  return { group: g, update, state };
}

// ------------------------------------------------------------------ hologram of the moon
export function hologram(moonTex) {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: moonTex }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float tx = texture2D(tMap, vec2(fract(vUv.x * 2.0), vUv.y)).r;
        float scan = 0.55 + 0.45 * sin(vW.y * 190.0 - uTime * 5.0);
        float glitch = step(0.985, fract(sin(floor(vW.y * 26.0) * 91.7 + floor(uTime * 7.0) * 13.1) * 43758.5));
        vec3 c = mix(vec3(0.1, 0.75, 1.0), vec3(1.0, 0.5, 0.2), tx * 0.75) * (0.12 + tx * 0.55 + pow(f, 2.2) * 1.6);
        gl_FragColor = vec4(c * scan * (1.0 + glitch * 2.0) * 1.5, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.4, 48, 32), mat); globe.renderOrder = 7;
  const spin = new THREE.Group(); spin.add(globe); g.add(spin);
  const lineMat = new THREE.LineBasicMaterial({ color: hdr(0x38d8ff, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 });
  const wire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.47, 1)), lineMat); spin.add(wire);
  const rings = [];
  for (const [r, tilt] of [[0.62, 0.4], [0.74, -0.25], [0.86, 1.2]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0035, 6, 120), glowMat(0x5fe3ff, 2.2, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.set(Math.PI / 2 + tilt, 0, tilt * 0.6); g.add(ring); rings.push(ring);
    const sat = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), glowMat(0xffb060, 5)); sat.position.x = r; ring.add(sat);
  }
  function update(t) {
    mat.uniforms.uTime.value = t;
    spin.rotation.y = t * 0.22;
    rings.forEach((r, i) => { r.rotation.z = t * (0.25 + i * 0.13) * (i % 2 ? -1 : 1); });
    const fl = 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 7.3);
    g.scale.setScalar(1 + (fl - 0.9) * 0.02);
    lineMat.opacity = 0.35 + 0.2 * fl;
  }
  return { group: g, update };
}

// ------------------------------------------------------------------ a CRT that never got switched off
export function crt(mats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.58, 0.5, 3, 0.04), mats.plastic); body.castShadow = true; g.add(body);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: T.crtScreen() }, uTime: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; uniform float uTime; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 c = vUv - 0.5; vec2 uv = 0.5 + c * (1.0 + dot(c, c) * 0.22);
        float roll = smoothstep(0.0, 0.06, abs(fract(uv.y - uTime * 0.11) - 0.5) - 0.44);
        uv.x += (h(vec2(floor(uv.y * 190.0), floor(uTime * 24.0))) - 0.5) * 0.006 + roll * 0.02;
        vec3 col = vec3(texture2D(tMap, uv + vec2(0.003, 0.0)).r, texture2D(tMap, uv).g, texture2D(tMap, uv - vec2(0.003, 0.0)).b);
        col *= 0.72 + 0.28 * sin(uv.y * 384.0 * 3.14159);
        col += (h(uv * 300.0 + uTime) - 0.5) * 0.12 + roll * 0.12;
        col *= smoothstep(0.75, 0.3, length(c)) * (0.92 + 0.08 * sin(uTime * 53.0));
        gl_FragColor = vec4(col * 2.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.44), mat); scr.position.z = 0.252; g.add(scr);
  return { group: g, update: (t) => { mat.uniforms.uTime.value = t; } };
}
