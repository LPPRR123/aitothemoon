// The other guests. Three seated figures built from primitives: legs and torso are merged per material,
// arms are solved with two-bone IK every frame so a hand stays on the counter, in the lap or around a glass.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glowMat, hdr } from './props.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), A = 0.27, B = 0.25; // upper arm and forearm
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cloth = (hex, rough = 0.88, extra = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, ...extra });

function place(geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  return geo.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
}
function limb(a, b, r) { // a round-ended tube from a to b
  const pa = V(...a), d = V(...b).sub(pa), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  return new THREE.CapsuleGeometry(r, len, 4, 10).applyMatrix4(new THREE.Matrix4().compose(pa.addScaledVector(d, 0.5), q, V(1, 1, 1)));
}
function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = parts.reduce((s, p) => s + p.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

const SPECS = [
  {
    id: 'zhou', name: '老周', seat: [2.0, -1.68], h: 0.78, ry: Math.PI, kind: 'stool', lean: 0.2, w: 1, swivel: 2.4,
    c: { coat: 0x2a2a21, trim: 0x15150f, pants: 0x1b1c1f, shoes: 0x0b0b0c, skin: 0xa87d5f, hair: 0x8d8c88 },
    rest: [V(-0.14, 1.165, 0.42), V(0.17, 1.15, 0.4)], idle: [0.05, 0.34], look: [0.85, -0.25], drink: 0xff8a2a,
  },
  {
    id: 'zhi', name: '阿稚', seat: [6.1, 1.4], h: 0.78, ry: Math.PI / 2, kind: 'stool', lean: 0.22, w: 0.86, swivel: 2.4,
    c: { coat: 0x14161b, trim: 0x2b2f36, pants: 0x22252a, shoes: 0xc9cdd0, skin: 0xc99a7a, hair: 0x120e10 },
    rest: [V(-0.13, 1.195, 0.5), V(0.16, 1.1, 0.46)], idle: [-0.1, 0.02], look: [-1.25, -0.1], drink: 0,
  },
  {
    id: 'shen', name: '沈医生', seat: [4.35, -4.5], h: 0.47, ry: 0, kind: 'sofa', lean: -0.12, w: 0.88, swivel: 0.3,
    c: { coat: 0x4a515b, trim: 0x0d0f12, pants: 0x26282e, shoes: 0x121213, skin: 0xcfa585, hair: 0x16110f },
    rest: [V(-0.07, 0.67, 0.25), V(0.07, 0.67, 0.25)], idle: [-0.25, 0.16], look: [0.3, 0.05], drink: 0x7a3a12,
  },
];

function figure(spec, seed) {
  const { h, w, kind, c } = spec, sofa = kind === 'sofa';
  const M = { coat: cloth(c.coat, spec.id === 'zhi' ? 0.55 : 0.88), pants: cloth(c.pants), shoes: cloth(c.shoes, 0.6), skin: cloth(c.skin, 0.58), hair: cloth(c.hair, 0.7) };
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.12 });
  const anchor = new THREE.Group(), root = new THREE.Group(), upper = new THREE.Group(), head = new THREE.Group();
  anchor.position.set(spec.seat[0], 0, spec.seat[1]); anchor.rotation.y = spec.ry;
  anchor.add(root); root.add(upper); upper.add(head);
  upper.rotation.order = 'YXZ'; head.rotation.order = 'YXZ';
  upper.position.set(0, h + 0.1, 0); head.position.set(0, 0.5, 0.005);
  const mesh = (geo, mat, parent, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  // ---- hips and legs never move: one mesh for the trousers, one for the shoes
  const legs = [place(new RoundedBoxGeometry(0.36 * w, 0.2, 0.27, 3, 0.08), { p: [0, h + 0.09, -0.01] })], shoes = [];
  for (const s of [-1, 1]) {
    const hip = [s * 0.09, h + 0.07, 0.02], knee = sofa ? [s * 0.115, h + 0.04, 0.45] : [s * 0.12, h + 0.03, 0.4];
    const ankle = sofa ? [s * 0.12, 0.1, 0.5] : [s * 0.1, 0.39, 0.2];
    legs.push(limb(hip, knee, 0.075 * (0.5 + 0.5 * w)), limb(knee, ankle, 0.055));
    shoes.push(place(new RoundedBoxGeometry(0.095, 0.075, 0.25, 2, 0.03), { p: [ankle[0], ankle[1] - 0.055, ankle[2] + 0.06], r: [sofa ? 0 : 0.3, 0, 0] }));
  }
  mesh(merge(legs), M.pants, root); mesh(merge(shoes), M.shoes, root);

  // ---- torso
  const torso = [place(new RoundedBoxGeometry(0.4 * w, 0.46, 0.23, 4, 0.09), { p: [0, 0.26, 0] }), place(new THREE.CylinderGeometry(0.06, 0.078, 0.07, 14), { p: [0, 0.5, 0] }), place(new RoundedBoxGeometry(0.43 * w, 0.13, 0.26, 3, 0.05), { p: [0, 0.07, 0.005] })];
  for (const s of [-1, 1]) torso.push(place(new THREE.SphereGeometry(0.066, 14, 10), { p: [s * 0.2 * w, 0.42, 0] }));
  const chest = mesh(merge(torso), M.coat, upper);

  // ---- head
  const skin = [
    place(new THREE.CylinderGeometry(0.042, 0.048, 0.1, 12), { p: [0, 0.035, 0] }),
    place(new THREE.SphereGeometry(0.1, 22, 16), { p: [0, 0.17, 0.015], s: [0.9, 1.12, 1] }),
    place(new THREE.SphereGeometry(0.07, 16, 12), { p: [0, 0.108, 0.034], s: [0.88, 0.85, 0.92] }),
    place(new THREE.ConeGeometry(0.015, 0.046, 6), { p: [0, 0.158, 0.107], r: [-0.34, 0, 0] }),
  ];
  for (const s of [-1, 1]) skin.push(place(new THREE.SphereGeometry(0.022, 8, 8), { p: [s * 0.09, 0.165, 0.01], s: [0.4, 1, 0.7] }));
  mesh(merge(skin), M.skin, head);
  const face = [place(new THREE.BoxGeometry(0.04, 0.0055, 0.01), { p: [0, 0.117, 0.094] })];
  for (const s of [-1, 1]) face.push(place(new THREE.BoxGeometry(0.034, 0.007, 0.012), { p: [s * 0.034, 0.207, 0.094], r: [0, s * 0.3, s * -0.1] }));
  if (spec.id !== 'zhi') mesh(merge(spec.id === 'zhou' ? face : face.slice(0, 1)), cloth(spec.id === 'zhou' ? 0x6f6c66 : 0x3a201c, 0.8), head, false);
  const hairCap = (r, tilt, len = 0.62) => place(new THREE.SphereGeometry(r, 20, 14, 0, Math.PI * 2, 0, Math.PI * len), { p: [0, 0.175, 0.008], r: [tilt, 0, 0], s: [0.93, 1.12, 1.02] });
  const eyes = (list) => mesh(merge(list.map((s) => place(new THREE.SphereGeometry(0.0095, 10, 8), { p: [s * 0.033, 0.186, 0.0975] }))), eyeMat, head, false);
  const extra = []; // per-frame hooks for the odd blinking thing

  if (spec.id === 'zhou') {
    mesh(hairCap(0.103, -0.75, 0.66), M.hair, head);
    const cap = cloth(0x25211e, 0.9);
    mesh(merge([place(new THREE.SphereGeometry(0.106, 20, 12), { p: [0, 0.262, 0.012], s: [1, 0.4, 1.08] }), place(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 18), { p: [0, 0.244, 0.108], r: [0.2, 0, 0], s: [1, 1, 0.78] })]), cap, head);
    eyes([-1]); // his own right eye; the left one is company issue
    mesh(place(new THREE.SphereGeometry(0.009, 10, 8), { p: [0.033, 0.186, 0.098] }), glowMat(0xffa24a, 1.6), head, false);
    mesh(place(new RoundedBoxGeometry(0.056, 0.014, 0.014, 1, 0.005), { p: [0, 0.131, 0.098] }), M.hair, head, false); // moustache
    mesh(merge([place(new THREE.TorusGeometry(0.072, 0.03, 8, 18), { p: [0, 0.5, 0.004], r: [Math.PI / 2, 0, 0] }), place(new RoundedBoxGeometry(0.075, 0.2, 0.03, 2, 0.012), { p: [0.05, 0.38, 0.118], r: [0.05, 0, 0.1] })]), cloth(0x8c3a1b, 0.95), upper);
    const tag = mesh(place(new THREE.BoxGeometry(0.05, 0.03, 0.006), { p: [-0.1, 0.33, 0.117] }), cloth(0x2a2d31, 0.5), upper, false);
    const led = mesh(new THREE.SphereGeometry(0.004, 6, 6), glowMat(0xffb060, 3), tag, false); led.position.set(-0.085, 0.33, 0.121);
    M.handR = new THREE.MeshStandardMaterial({ color: 0x4a4e54, metalness: 1, roughness: 0.5 });
    const trim = cloth(c.trim, 0.9);
    mesh(merge([...[-1, 1].map((s) => place(new RoundedBoxGeometry(0.1, 0.05, 0.03, 2, 0.012), { p: [s * 0.062, 0.455, 0.1], r: [0.15, 0, s * 0.55] })), place(new THREE.BoxGeometry(0.014, 0.34, 0.008), { p: [0, 0.25, 0.117] }), place(new RoundedBoxGeometry(0.1, 0.07, 0.012, 1, 0.006), { p: [0.1, 0.2, 0.113] })]), trim, upper, false);
  } else if (spec.id === 'zhi') {
    mesh(hairCap(0.103, -0.3, 0.5), M.hair, head);
    const hood = cloth(c.coat, 0.55, { side: THREE.DoubleSide });
    mesh(place(new THREE.SphereGeometry(0.128, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.7), { p: [0, 0.165, -0.014], r: [-0.66, 0, 0], s: [1, 1.1, 1.1] }), hood, head);
    const visor = new THREE.MeshBasicMaterial({ color: hdr(0x38d8ff, 0.85), side: THREE.DoubleSide });
    mesh(place(new THREE.CylinderGeometry(0.098, 0.098, 0.03, 24, 1, true, -1.05, 2.1), { p: [0, 0.186, 0.014], s: [0.94, 1, 1.03] }), visor, head, false);
    extra.push((t) => visor.color.copy(hdr(0x38d8ff, 0.7 + 0.2 * Math.sin(t * 2.3) + (Math.sin(t * 13.1) > 0.96 ? 0.6 : 0))));
    // the parcel she is here to hand over, on the ledge under her right hand
    const box = mesh(new RoundedBoxGeometry(0.24, 0.1, 0.17, 2, 0.015), cloth(0x1d1f22, 0.7), anchor); box.position.set(-0.13, 1.105, 0.52); box.rotation.y = 0.2;
    mesh(new THREE.BoxGeometry(0.245, 0.012, 0.04), cloth(0xd9651c, 0.6), box, false).position.y = 0.046;
    const led = mesh(new THREE.SphereGeometry(0.006, 8, 6), glowMat(0xff2a2a, 5), box, false); led.position.set(0.09, 0.052, 0.06);
    extra.push((t) => { led.visible = (t % 1.9) < 0.18; });
    // a courier's strap across the chest
    mesh(merge([place(new THREE.BoxGeometry(0.05, 0.5, 0.012), { p: [0, 0.27, 0.116], r: [0, 0, 0.62] }), place(new THREE.BoxGeometry(0.05, 0.5, 0.012), { p: [0, 0.27, -0.116], r: [0, 0, -0.62] })]), cloth(c.trim, 0.6), upper, false);
    mesh(place(new THREE.BoxGeometry(0.03, 0.02, 0.006), { p: [-0.06, 0.355, 0.124], r: [0, 0, 0.62] }), glowMat(0x38d8ff, 1.2), upper, false);
  } else {
    mesh(merge([hairCap(0.104, -0.55, 0.6), place(new THREE.SphereGeometry(0.046, 12, 10), { p: [0, 0.265, -0.078] })]), M.hair, head);
    eyes([-1, 1]);
    const rim = new THREE.MeshStandardMaterial({ color: 0x6d7379, metalness: 1, roughness: 0.45 });
    mesh(merge([...[-1, 1].map((s) => place(new THREE.TorusGeometry(0.02, 0.002, 6, 20), { p: [s * 0.034, 0.186, 0.108] })), place(new THREE.BoxGeometry(0.024, 0.004, 0.004), { p: [0, 0.19, 0.108] })]), rim, head, false);
    mesh(place(new THREE.BoxGeometry(0.016, 0.016, 0.004), { p: [0.1, 0.4, 0.119] }), glowMat(0x39ffb0, 2.2), upper, false);
    // a dark roll-neck under the open coat, lapels over it
    mesh(merge([place(new THREE.BoxGeometry(0.11, 0.34, 0.01), { p: [0, 0.29, 0.113] }), place(new THREE.CylinderGeometry(0.052, 0.058, 0.06, 14), { p: [0, 0.53, 0.002] })]), cloth(c.trim, 0.8), upper, false);
    mesh(merge([-1, 1].map((s) => place(new RoundedBoxGeometry(0.07, 0.36, 0.018, 1, 0.008), { p: [s * 0.075, 0.29, 0.119], r: [0, 0, s * -0.13] }))), M.coat, upper, false);
  }

  // ---- arms, shoulder first; index 0 is the right arm (it holds the glass)
  const handGeo = place(new THREE.SphereGeometry(0.04, 12, 10), { s: [0.8, 1.15, 0.62] });
  const arms = [-1, 1].map((s, i) => {
    const arm = {
      s, S: V(s * 0.215 * w, 0.41, 0), T: V(), E: V(), W: V(),
      up: mesh(new THREE.CapsuleGeometry(0.05, A, 4, 10), M.coat, upper), fore: mesh(new THREE.CapsuleGeometry(0.043, B, 4, 10), M.coat, upper),
      hand: mesh(handGeo, i === 0 && M.handR ? M.handR : M.skin, upper),
    };
    if (spec.id === 'zhi') mesh(new THREE.BoxGeometry(0.007, 0.2, 0.007), glowMat(0x38d8ff, 1.5), arm.fore, false).position.set(s * 0.044, 0, 0);
    return arm;
  });

  // ---- what is in the right hand
  let glass = null;
  if (spec.drink) {
    glass = new THREE.Group(); upper.add(glass);
    if (sofa) {
      mesh(new THREE.LatheGeometry([[0, 0.004], [0.03, 0.004], [0.034, 0], [0.037, 0.075], [0.034, 0.075], [0.031, 0.01], [0, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 18), cloth(0xe9e4da, 0.35), glass);
      mesh(place(new THREE.CylinderGeometry(0.032, 0.03, 0.006, 16), { p: [0, 0.058, 0] }), new THREE.MeshBasicMaterial({ color: hdr(spec.drink, 0.5) }), glass, false);
    } else {
      const g = mesh(new THREE.LatheGeometry([[0, 0.004], [0.03, 0.004], [0.031, 0], [0.037, 0.09], [0.035, 0.09], [0.029, 0.008], [0, 0.008]].map(([x, y]) => new THREE.Vector2(x, y)), 20),
        new THREE.MeshPhysicalMaterial({ color: 0x222626, roughness: 0.04, transparent: true, opacity: 0.4, envMapIntensity: 2.6, depthWrite: false, side: THREE.DoubleSide }), glass, false);
      g.renderOrder = 2;
      mesh(place(new THREE.CylinderGeometry(0.03, 0.028, 0.03, 16), { p: [0, 0.024, 0] }), new THREE.MeshBasicMaterial({ color: hdr(spec.drink, 0.9) }), glass, false);
    }
  }

  // ---- motion
  const st = { engaged: false, think: false, talk: 0, swivel: 0, twist: 0, yaw: spec.idle[0], pitch: spec.idle[1], sip: -1, glance: 0, nod: 0, near: false, nextIdle: 5 + seed * 17, gest: 0 };
  const headPos = V(), tmp = V(), dir = V(), pole = V(), q = new THREE.Quaternion(), inv = new THREE.Matrix4();
  const G = V(0.05, -0.045, 0.02); // from the wrist to the foot of the glass
  const lap = [V(-0.11 * w, h + 0.17, 0.24), V(0.11 * w, h + 0.17, 0.24)], sipAt = V(0, 0.56, 0.178);
  const seg = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, dir.copy(b).sub(a).normalize()); };
  function solve(arm) {
    const { S, T, E, W } = arm;
    dir.copy(T).sub(S); let d = dir.length(); dir.multiplyScalar(1 / d); d = clamp(d, 0.08, A + B - 0.004);
    const x = (A * A - B * B + d * d) / (2 * d), up = Math.sqrt(Math.max(0, A * A - x * x));
    pole.set(arm.s * 0.55, -1, -0.3); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    E.copy(S).addScaledVector(dir, x).addScaledVector(pole, up); W.copy(S).addScaledVector(dir, d);
    seg(arm.up, S, E); seg(arm.fore, E, W);
    arm.hand.position.copy(W).addScaledVector(dir.copy(W).sub(E).normalize(), 0.035); arm.hand.quaternion.copy(arm.fore.quaternion);
  }

  function update(t, dt, cam) {
    const k = (r) => 1 - Math.exp(-dt * r);
    head.getWorldPosition(headPos); headPos.y += 0.17;
    const dx = cam.x - headPos.x, dz = cam.z - headPos.z, dist = Math.hypot(dx, dz), toCam = Math.atan2(dx, dz);
    const near = dist < 2.7; if (near && !st.near) st.glance = 2.6; st.near = near;
    st.glance = Math.max(0, st.glance - dt); st.talk = Math.max(0, st.talk - dt); st.nod = Math.max(0, st.nod - dt * 1.4);
    const attend = st.engaged || st.glance > 0;

    // turn to whoever is talking: the stool first, then the shoulders, then the head
    const wantSwivel = st.engaged ? clamp(wrap(toCam - spec.ry), -spec.swivel, spec.swivel) * 0.82 : 0;
    st.swivel += (wantSwivel - st.swivel) * k(2.6); root.rotation.y = st.swivel;
    const rel = wrap(toCam - spec.ry - st.swivel);
    st.twist += ((attend ? clamp(rel * 0.3, -0.32, 0.32) : 0) - st.twist) * k(3);
    let wantYaw, wantPitch;
    if (st.think) { wantYaw = clamp(rel - st.twist, -1.2, 1.2) * 0.4 + 0.38; wantPitch = 0.2; }
    else if (attend) { wantYaw = clamp(rel - st.twist, -1.25, 1.25); wantPitch = clamp(-Math.atan2(cam.y - headPos.y, dist), -0.5, 0.5) - spec.lean; }
    else if (Math.sin(t * 0.071 + seed * 4) > 0.84) { wantYaw = spec.look[0]; wantPitch = spec.look[1]; } // every so often, the thing on their mind
    else { wantYaw = spec.idle[0] + Math.sin(t * 0.23 + seed * 9) * 0.2; wantPitch = spec.idle[1] + Math.sin(t * 0.31 + seed * 5) * 0.04; }

    // a sip now and then; the face comes back to the front to meet the glass
    if (glass && st.sip < 0 && !st.engaged && t > st.nextIdle) { st.sip = 0; st.nextIdle = t + 16 + ((t * 7.3 + seed * 31) % 19); }
    let sw = 0;
    if (st.sip >= 0) { st.sip += dt / 3.6; sw = smooth(st.sip, 0.12, 0.4) * (1 - smooth(st.sip, 0.66, 1)); if (st.sip >= 1) st.sip = -1; else { wantYaw *= 0.1; wantPitch = 0.02 - spec.lean * 0.5; } }
    const speak = st.talk > 0 ? 1 : 0; st.gest += (speak - st.gest) * k(5);
    st.yaw += (wantYaw - st.yaw) * k(st.sip >= 0 ? 7 : 4); st.pitch += (wantPitch - st.pitch) * k(4);
    head.rotation.set(st.pitch - sw * 0.24 + Math.sin(t * 9.5) * 0.022 * st.gest + Math.sin(st.nod * Math.PI * 3) * 0.09 * st.nod, st.yaw + Math.sin(t * 5.3) * 0.02 * st.gest, Math.sin(t * 0.7 + seed) * 0.015);
    upper.rotation.set(spec.lean + Math.sin(t * 1.25 + seed * 3) * 0.008, st.twist, 0);
    chest.scale.z = 1 + Math.sin(t * 1.25 + seed * 3) * 0.018;

    // hands: resting place, or the lap once turned away from it, or the mouth
    upper.updateMatrix(); inv.copy(upper.matrix).invert();
    const away = sofa ? 0 : smooth(Math.abs(st.swivel), 0.25, 0.85);
    arms.forEach((arm, i) => {
      tmp.copy(spec.rest[i]).applyAxisAngle(UP, -st.swivel).lerp(lap[i], away);
      if (i === 1) { tmp.y += st.gest * (0.07 + Math.sin(t * 6.1) * 0.035); tmp.z += st.gest * (0.05 + Math.cos(t * 4.7) * 0.03); if (spec.id === 'zhi' && !away) tmp.y += Math.max(0, Math.sin(t * 13) * Math.sin(t * 0.9)) * 0.012; }
      arm.T.copy(tmp).applyMatrix4(inv);
      if (i === 0 && sw > 0) arm.T.lerp(tmp.copy(sipAt).sub(G), sw);
      solve(arm);
    });
    if (glass) { glass.position.copy(arms[0].W).add(G); glass.rotation.set(-upper.rotation.x - sw * 0.95, 0, 0); }
    for (const f of extra) f(t);
  }

  function react(text) { // act out what the line says the body is doing
    const m = /^\s*[（(]([^）)]{1,40})[）)]/.exec(text || ''), act = m ? m[1] : '';
    if (glass && /喝|抿|杯|酒|茶|sip|drink/i.test(act) && Math.abs(st.swivel) < 0.6) { st.sip = 0; st.talk = 0; }
    else if (/点头|嗯|笑|哈|nod|laugh|smile/i.test(act)) st.nod = 1;
  }

  anchor.updateMatrixWorld(true); head.getWorldPosition(headPos); headPos.y += 0.17;
  update(0, 0.016, V(0, 1.6, 0));
  return { id: spec.id, name: spec.name, group: anchor, head: headPos.clone(), state: st, update, react, seat: spec.seat, sofa };
}

export function buildPeople(scene) {
  const list = SPECS.map((s, i) => figure(s, (i * 0.37 + 0.21) % 1));
  for (const p of list) scene.add(p.group);
  return {
    list, byId: Object.fromEntries(list.map((p) => [p.id, p])),
    circles: list.map((p) => (p.sofa ? { x: p.seat[0], z: p.seat[1] + 0.52, r: 0.26 } : { x: p.seat[0], z: p.seat[1], r: 0.34 })),
    update(t, dt, cam) { for (const p of list) p.update(t, dt, cam); },
  };
}
