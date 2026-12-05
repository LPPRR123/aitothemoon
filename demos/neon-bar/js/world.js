// The room: 14 m x 10 m x 3.4 m. North wall is the back bar, east wall is the window.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import * as T from './tex.js';
import * as P from './props.js';
import { createCityGlass } from './cityglass.js';
import { createFloorMaterial } from './floor.js';

export const ROOM = { W: 14, D: 10, H: 3.4 };
const { hdr, glowMat, addMat } = P;
const tick = () => new Promise((r) => setTimeout(r, 0));

function scaleUV(geo, su, sv) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return geo; }
function boxUV(w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
  return g;
}
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// Everything that never moves and shares a material becomes one mesh: a few hundred draw calls fewer per pass,
// and the scene is drawn three times a frame (view, mirror, fan shadow).
function mergeStatic(scene, dynamicRoots) {
  scene.updateMatrixWorld(true);
  const dyn = new Set(dynamicRoots);
  const isDyn = (o) => { for (let p = o; p; p = p.parent) if (dyn.has(p)) return true; return false; };
  const list = [];
  scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !isDyn(o)) list.push(o); });
  for (const m of list) for (const c of [...m.children]) scene.attach(c);
  const groups = new Map();
  for (const m of list) {
    if (m.material.isShaderMaterial) continue;
    const k = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const parts = g.map((m) => { m.updateMatrixWorld(true); const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); geo.applyMatrix4(m.matrixWorld); return geo; });
    const n = parts.reduce((s, p) => s + p.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3);
      if (p.attributes.uv) uv.set(p.attributes.uv.array, o * 2);
      o += p.attributes.position.count; p.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const merged = new THREE.Mesh(geo, g[0].material);
    merged.castShadow = g[0].castShadow; merged.receiveShadow = g[0].receiveShadow; merged.renderOrder = g[0].renderOrder;
    scene.add(merged);
    for (const m of g) m.removeFromParent();
  }
}

export async function buildWorld(scene, reflection, { progress = () => {}, small = false, fontsReady = Promise.resolve() } = {}) {
  RectAreaLightUniformsLib.init();
  const { W, D, H } = ROOM;
  const colliders = [], circles = [], updaters = [], ao = { rects: [], circles: [] };
  const block = (minX, maxX, minZ, maxZ, aoK) => { colliders.push({ minX, maxX, minZ, maxZ }); if (aoK !== 0) ao.rects.push({ minX, maxX, minZ, maxZ, k: aoK }); };
  const post = (x, z, r, k) => { circles.push({ x, z, r }); ao.circles.push({ x, z, r, k }); };
  const add = (geo, mat, x, y, z, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    m.castShadow = o.cast ?? true; m.receiveShadow = o.recv ?? true;
    (o.parent ?? scene).add(m); return m;
  };
  const glowPlane = (w, h, map, hex, k, x, y, z, o = {}) => { const m = add(new THREE.PlaneGeometry(w, h), addMat(map, hex, k), x, y, z, { cast: false, recv: false, ...o }); m.renderOrder = 3; return m; };

  // ------------------------------------------------------------ materials
  progress(0.05, '浇筑混凝土');
  const conc = T.concrete(); await tick();
  const mWall = new THREE.MeshStandardMaterial({ ...conc, roughness: 1, color: 0xd7dade });
  mWall.normalScale.set(0.8, 0.8);
  const mCeil = new THREE.MeshStandardMaterial({ ...conc, roughness: 1, color: 0x4a4e54 });
  const brushed = T.brushed();
  const mGun = new THREE.MeshStandardMaterial({ color: 0x23272c, metalness: 0.9, roughness: 1, roughnessMap: brushed.roughnessMap, normalMap: brushed.normalMap });
  mGun.normalScale.set(0.3, 0.3);
  const mSteel = new THREE.MeshStandardMaterial({ color: 0x8b9299, metalness: 0.95, roughness: 1, roughnessMap: brushed.roughnessMap, normalMap: brushed.normalMap });
  mSteel.normalScale.set(0.25, 0.25);
  const mDuct = new THREE.MeshStandardMaterial({ color: 0x6d7379, metalness: 0.7, roughness: 0.62, normalMap: brushed.normalMap });
  mDuct.normalScale.set(0.25, 0.25);
  const mChrome = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.14 });
  const mBrass = new THREE.MeshStandardMaterial({ color: 0xc9944a, metalness: 1, roughness: 0.28 });
  const mRubber = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.7 });
  const mPlastic = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.45 });
  progress(0.12, '打磨铜板');
  const cop = T.copperPatina(); await tick();
  const mCopper = new THREE.MeshStandardMaterial({ ...cop, roughness: 1, metalness: 1 });
  mCopper.normalScale.set(0.8, 0.8);
  const mCopperPlain = new THREE.MeshStandardMaterial({ color: 0xc8703a, metalness: 1, roughness: 0.3 });
  const lea = T.leather();
  const mLeather = new THREE.MeshStandardMaterial({ color: 0x4a0d12, roughness: 1, roughnessMap: lea.roughnessMap, normalMap: lea.normalMap });
  mLeather.normalScale.set(0.6, 0.6);
  lea.normalMap.repeat.set(4, 4); lea.roughnessMap.repeat.set(4, 4);
  const top = T.barTop(); await tick();
  const mTop = new THREE.MeshPhysicalMaterial({ ...top, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.5 });
  const mGlass = new THREE.MeshPhysicalMaterial({ color: 0x222626, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.4, envMapIntensity: 2.6, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide });
  const mShelf = new THREE.MeshPhysicalMaterial({ color: 0x9fd8e0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 1.6, depthWrite: false });
  const sprite = T.radialSprite(128);
  const wash = T.linearGlow(128);
  const maskL = T.maskLinear(), maskR = T.maskRadial();
  maskL.channel = 1; maskR.channel = 1;
  // light landing on a wall: the surface's own albedo, revealed through a falloff mask, added on top
  const litPlane = (w, h, albedo, tileSize, mask, hex, k, x, y, z, o = {}) => {
    const geo = new THREE.PlaneGeometry(w, h);
    geo.setAttribute('uv1', geo.attributes.uv.clone());
    scaleUV(geo, w / tileSize, h / tileSize);
    const m = add(geo, new THREE.MeshBasicMaterial({ map: albedo, alphaMap: mask, color: hdr(hex, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), x, y, z, { cast: false, recv: false, ...o });
    m.renderOrder = 3; return m;
  };
  const mats = { gun: mGun, copper: mCopperPlain, chrome: mChrome, rubber: mRubber, plastic: mPlastic, glass: mGlass };

  // ------------------------------------------------------------ shell
  progress(0.2, '立墙');
  const tile = 3.2;
  const wallGeo = (w, h) => scaleUV(new THREE.PlaneGeometry(w, h), w / tile, h / tile);
  add(wallGeo(W, H), mWall, 0, H / 2, -D / 2, { cast: false });
  add(wallGeo(W, H), mWall, 0, H / 2, D / 2, { ry: Math.PI, cast: false });
  add(wallGeo(D, H), mWall, -W / 2, H / 2, 0, { ry: Math.PI / 2, cast: false });
  add(scaleUV(new THREE.PlaneGeometry(W, D), W / tile, D / tile), mCeil, 0, H, 0, { rx: Math.PI / 2, cast: false });
  // east wall, built around the window opening (z -3.5..3.5, y 0.9..3.0)
  const ex = W / 2 + 0.2;
  add(boxUV(0.4, 0.9, D, tile), mWall, ex, 0.45, 0);
  add(boxUV(0.4, 0.4, D, tile), mWall, ex, 3.2, 0);
  add(boxUV(0.4, 2.1, 1.5, tile), mWall, ex, 1.95, -4.25);
  add(boxUV(0.4, 2.1, 1.5, tile), mWall, ex, 1.95, 4.25);
  // an occluder outside so shadow-casting window light does not leak around the frame
  add(new THREE.BoxGeometry(0.1, 0.9, D + 2), mRubber, W / 2 + 0.5, 0.45, 0, { recv: false });
  add(new THREE.BoxGeometry(0.1, 1.2, D + 2), mRubber, W / 2 + 0.5, 3.6, 0, { recv: false });

  progress(0.26, '描绘窗外的城市');
  await fontsReady;
  const glassMat = createCityGlass({ small }); await tick();
  const glass = add(new THREE.PlaneGeometry(7, 2.1), glassMat, W / 2 + 0.3, 1.95, 0, { ry: -Math.PI / 2, cast: false, recv: false });
  updaters.push((t) => { glassMat.uniforms.uTime.value = t; });
  for (const z of [-3.5, -1.75, 0, 1.75, 3.5]) add(new THREE.BoxGeometry(0.1, 2.1, 0.07), mGun, W / 2 + 0.22, 1.95, z);
  add(new THREE.BoxGeometry(0.1, 0.06, 7), mGun, W / 2 + 0.22, 2.52, 0);
  add(new THREE.BoxGeometry(0.12, 0.05, 7.1), mGun, W / 2 + 0.2, 0.92, 0);
  add(new THREE.BoxGeometry(0.12, 0.05, 7.1), mGun, W / 2 + 0.2, 2.98, 0);

  // beams, ducts, pipes, cables
  for (const x of [-4.2, -1.4, 1.4, 4.2]) add(boxUV(0.26, 0.3, D, tile), mCeil, x, H - 0.15, 0);
  add(boxUV(W, 0.36, 0.62, 2), mDuct, 0, 2.86, 3.55);
  for (let x = -6.3; x < 7; x += 1.4) add(new THREE.BoxGeometry(0.03, 0.42, 0.68), mDuct, x, 2.86, 3.55);
  for (const x of [-3.4, 0.4, 4.4]) { const v = add(new THREE.BoxGeometry(0.5, 0.02, 0.3), mRubber, x, 2.675, 3.55); for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.46, 0.012, 0.02), mSteel, 0, -0.012, -0.125 + i * 0.05, { parent: v }); }
  add(new THREE.CylinderGeometry(0.19, 0.19, 8.2, 24), mDuct, 5.6, 2.98, -0.9, { rx: Math.PI / 2 });
  for (let z = -4.6; z < 3.2; z += 1.1) add(new THREE.TorusGeometry(0.195, 0.012, 8, 24), mDuct, 5.6, 2.98, z);
  const pipeCols = [0x7a2a1c, 0x8b9299, 0xb87333];
  pipeCols.forEach((c, i) => {
    const m = new THREE.MeshStandardMaterial({ color: c, metalness: i ? 0.9 : 0.3, roughness: 0.45 });
    add(new THREE.CylinderGeometry(0.03 + i * 0.008, 0.03 + i * 0.008, W, 12), m, 0, 3.22 - i * 0.02, -4.86 + i * 0.11, { rz: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.025, 0.025, D, 12), m, -6.88 + i * 0.09, 3.2, 0, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 12), m, -6.88 + i * 0.09, 2.2, 4.4 - i * 0.14);
  });
  const rnd = T.mulberry32(42);
  for (let i = 0; i < 9; i++) { // sagging cable runs between the beams
    const x0 = -6 + rnd() * 12, z0 = -4 + rnd() * 7.4, len = 1.6 + rnd() * 2.6, alongX = rnd() < 0.5, sag = 0.12 + rnd() * 0.3;
    const pts = []; for (let s = 0; s <= 8; s++) { const u = s / 8; pts.push(new THREE.Vector3(x0 + (alongX ? u * len : 0), H - 0.04 - Math.sin(u * Math.PI) * sag, z0 + (alongX ? 0 : u * len))); }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012 + rnd() * 0.012, 6), mRubber, 0, 0, 0, { cast: false });
  }
  // skirting and wainscot with a warm strip along its top
  const wains = (x, z, len, ry) => {
    add(boxUV(len, 1.0, 0.04, 1), mGun, x, 0.5, z, { ry, cast: false });
    add(new THREE.BoxGeometry(len, 0.03, 0.06), mBrass, x, 1.015, z, { ry, cast: false });
    add(new THREE.BoxGeometry(len - 0.1, 0.012, 0.012), glowMat(0xff9a4a, 2.4), x, 1.045, z, { ry, cast: false, recv: false });
    const off = 0.045;
    litPlane(len, 0.9, conc.map, tile, maskL, 0xff8a3a, 2.6, x + Math.sin(ry) * off, 1.5, z + Math.cos(ry) * off, { ry });
  };
  wains(-W / 2 + 0.02, 1.0, 7.6, Math.PI / 2);
  wains(3.55, D / 2 - 0.02, 6.7, Math.PI);
  wains(-4.2, D / 2 - 0.02, 5.4, Math.PI);

  // ------------------------------------------------------------ the bar
  progress(0.36, '安装吧台');
  const cz = -2.5;
  add(boxUV(7.2, 1.06, 0.7, 1.3), mCopper, -1, 0.53, cz);
  add(boxUV(7.36, 0.06, 0.92, 1.7), mTop, -1, 1.09, cz + 0.03);
  for (const x of [-4.3, 2.3]) { add(boxUV(0.6, 1.06, 2.15, 1.3), mCopper, x, 0.53, -3.925); add(boxUV(0.72, 0.06, 2.2, 1.7), mTop, x, 1.09, -3.9); }
  add(new THREE.BoxGeometry(7.2, 0.1, 0.72), mRubber, -1, 0.05, cz + 0.005);
  add(new THREE.CylinderGeometry(0.022, 0.022, 7.0, 12), mBrass, -1, 0.24, cz + 0.5, { rz: Math.PI / 2 });
  for (let x = -4.3; x <= 2.31; x += 1.1) add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), mBrass, x, 0.24, cz + 0.43, { rx: Math.PI / 2 });
  add(new THREE.BoxGeometry(7.0, 0.012, 0.02), glowMat(0xff7a2a, 3.2), -1, 1.05, cz + 0.42, { cast: false, recv: false });
  litPlane(7.0, 0.95, cop.map, 1.3, maskL, 0xff7a30, 1.5, -1, 0.575, cz + 0.356, { rx: Math.PI });
  glowPlane(7.6, 1.5, sprite, 0xff6a20, 0.16, -1, 0.004, cz + 0.75, { rx: -Math.PI / 2 });
  block(-4.6, 2.6, -5, -2.02, 0.9);

  // back bar: cabinet, the moon, three lit shelves of bottles
  const bz = -D / 2;
  add(boxUV(5.6, 0.92, 0.5, 1.3), mGun, -1, 0.46, bz + 0.27);
  add(boxUV(5.7, 0.04, 0.56, 1.7), mTop, -1, 0.94, bz + 0.29);
  const moonTex = T.moon(); await tick();
  const moonMat = new THREE.MeshBasicMaterial({ map: moonTex, color: hdr(0xffffff, 1.25), transparent: true });
  add(new THREE.CircleGeometry(1.0, 96), moonMat, -1, 2.08, bz + 0.03, { cast: false, recv: false });
  add(new THREE.TorusGeometry(1.03, 0.028, 12, 120), mCopperPlain, -1, 2.08, bz + 0.035, { cast: false });
  litPlane(4.8, 4.8, conc.map, tile, maskR, 0xff6a1e, 2.6, -1, 2.08, bz + 0.012);
  const shelfY = [1.3, 1.72, 2.14];
  for (const y of shelfY) {
    add(new THREE.BoxGeometry(5.4, 0.014, 0.27), mShelf, -1, y, bz + 0.2, { cast: false });
    add(new THREE.BoxGeometry(5.4, 0.01, 0.008), glowMat(0xffb070, 3.2), -1, y - 0.004, bz + 0.07, { cast: false, recv: false });
    litPlane(5.4, 0.4, conc.map, tile, maskL, 0xff8436, 3.2, -1, y + 0.2, bz + 0.016);
  }
  for (const x of [-3.7, -2.35, 0.35, 1.7]) add(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 8), mBrass, x, 1.69, bz + 0.33, { cast: false });

  progress(0.44, '码放酒瓶');
  const shapes = [
    { body: [[0, 0], [0.038, 0], [0.04, 0.012], [0.04, 0.17], [0.036, 0.2], [0.015, 0.236], [0.013, 0.29], [0.016, 0.293], [0.016, 0.306], [0, 0.306]], fill: 0.17, r: 0.04, label: [0.06, 0.08] },
    { body: [[0, 0], [0.035, 0], [0.036, 0.16], [0.03, 0.2], [0.013, 0.25], [0.012, 0.31], [0.015, 0.313], [0.015, 0.326], [0, 0.326]], fill: 0.17, r: 0.036, label: [0.05, 0.085] },
    { body: [[0, 0], [0.046, 0], [0.048, 0.012], [0.048, 0.13], [0.04, 0.16], [0.016, 0.186], [0.015, 0.226], [0.019, 0.229], [0.019, 0.24], [0, 0.24]], fill: 0.13, r: 0.048, label: [0.04, 0.07] },
    { body: [[0, 0], [0.028, 0], [0.03, 0.2], [0.022, 0.25], [0.011, 0.3], [0.011, 0.36], [0.014, 0.363], [0.014, 0.376], [0, 0.376]], fill: 0.2, r: 0.03, label: null },
  ];
  const tints = [[0.95, 1, 1], [0.3, 0.75, 0.4], [0.75, 0.42, 0.14], [0.3, 0.5, 1], [0.5, 0.5, 0.55], [0.95, 1, 1]];
  const liquids = [[1.0, 0.42, 0.06], [0.5, 0.13, 0.02], [0.8, 0.3, 0.04], [0.6, 0.7, 0.72], [0.3, 0.9, 0.2], [0.06, 0.4, 1.0], [1.0, 0.08, 0.4], [1.0, 0.55, 0.1], [0.7, 0.2, 0.03], [0.95, 0.36, 0.05]];
  const labels = [[0.92, 0.88, 0.76], [0.1, 0.1, 0.1], [0.7, 0.1, 0.08], [0.85, 0.7, 0.3], [0.1, 0.25, 0.35]];
  const spots = shapes.map(() => []);
  for (const y of shelfY) for (const [zz, off, p] of [[bz + 0.24, 0, 0.92], [bz + 0.13, 0.06, 0.55]]) {
    let x = -3.6 + off;
    while (x < 1.6) { if (rnd() < p) spots[Math.floor(rnd() * shapes.length)].push([x, y + 0.008, zz + (rnd() - 0.5) * 0.03]); x += 0.11 + rnd() * 0.05; }
  }
  for (let i = 0; i < 9; i++) spots[Math.floor(rnd() * 3)].push([-3.5 + rnd() * 1.6, 0.962, bz + 0.2 + rnd() * 0.2]);
  for (let i = 0; i < 6; i++) spots[Math.floor(rnd() * 4)].push([0.2 + rnd() * 1.4, 0.962, bz + 0.2 + rnd() * 0.2]);
  const mLiquid = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mLabel = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  shapes.forEach((s, si) => {
    const list = spots[si]; if (!list.length) return;
    const gGlass = lathe(s.body, 18);
    const gLiq = new THREE.CylinderGeometry(s.r * 0.86, s.r * 0.86, s.fill, 14); gLiq.translate(0, s.fill / 2 + 0.006, 0);
    const iG = new THREE.InstancedMesh(gGlass, mGlass, list.length), iL = new THREE.InstancedMesh(gLiq, mLiquid, list.length);
    const iLab = s.label ? new THREE.InstancedMesh(new THREE.CylinderGeometry(s.r * 1.012, s.r * 1.012, s.label[1], 18, 1, true), mLabel, list.length) : null;
    list.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, rnd() * 6.28, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      iG.setMatrixAt(i, dummy.matrix);
      const t = tints[Math.floor(rnd() * tints.length)]; iG.setColorAt(i, col.setRGB(t[0], t[1], t[2]));
      if (iLab) { dummy.position.y = y + s.label[0] + s.label[1] / 2; dummy.updateMatrix(); iLab.setMatrixAt(i, dummy.matrix); const l = labels[Math.floor(rnd() * labels.length)]; iLab.setColorAt(i, col.setRGB(l[0], l[1], l[2])); dummy.position.y = y; }
      dummy.scale.set(1, 0.25 + rnd() * 0.75, 1); dummy.updateMatrix(); iL.setMatrixAt(i, dummy.matrix);
      const lq = liquids[Math.floor(rnd() * liquids.length)], k = 0.45 + rnd() * 0.4; iL.setColorAt(i, col.setRGB(lq[0] * (0.4 + 0.6 * t[0]) * k, lq[1] * (0.4 + 0.6 * t[1]) * k, lq[2] * (0.4 + 0.6 * t[2]) * k));
    });
    iG.renderOrder = 2; iG.castShadow = false; iL.castShadow = false;
    scene.add(iL, iG); if (iLab) scene.add(iLab);
  });
  // tumblers: a rack on the back bar, a few strays on the counter
  const gTumbler = lathe([[0.0, 0.004], [0.03, 0.004], [0.031, 0], [0.037, 0.09], [0.035, 0.09], [0.029, 0.008], [0, 0.008]], 20);
  const tumblerAt = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) tumblerAt.push([-1.65 + i * 0.085, 0.962, bz + 0.2 + r * 0.09]);
  for (const [x, z] of [[-3.2, cz - 0.05], [-3.05, cz + 0.12], [0.5, cz + 0.1], [1.6, cz - 0.12]]) tumblerAt.push([x, 1.122, z]);
  const iT = new THREE.InstancedMesh(gTumbler, mGlass, tumblerAt.length);
  tumblerAt.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); iT.setMatrixAt(i, dummy.matrix); iT.setColorAt(i, col.setRGB(1, 1, 1)); });
  iT.renderOrder = 2; scene.add(iT);

  // on the counter: taps, an ashtray with a cigarette still going, a lamp, the till
  const tap = add(new THREE.BoxGeometry(0.5, 0.09, 0.12), mChrome, 1.15, 1.32, cz - 0.12);
  add(new THREE.CylinderGeometry(0.035, 0.045, 0.24, 16), mChrome, 1.15, 1.24, cz - 0.12);
  [0xff2f7d, 0xffd23f, 0x63e6ff].forEach((c, i) => {
    add(new THREE.CylinderGeometry(0.009, 0.009, 0.1, 8), mChrome, -0.16 + i * 0.16, -0.06, 0.07, { parent: tap, rx: 0.5 });
    add(new THREE.CylinderGeometry(0.014, 0.01, 0.13, 10), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 }), -0.16 + i * 0.16, 0.1, 0.03, { parent: tap, rx: -0.25 });
    add(new THREE.SphereGeometry(0.016, 10, 8), glowMat(c, 2.4), -0.16 + i * 0.16, 0.17, 0.012, { parent: tap, cast: false });
  });
  add(new THREE.BoxGeometry(0.46, 0.012, 0.2), mRubber, 1.15, 1.126, cz + 0.02);
  add(new THREE.CylinderGeometry(0.06, 0.05, 0.022, 20), mGun, -3.0, 1.131, cz + 0.22);
  add(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.9 }), -2.985, 1.146, cz + 0.22, { rz: 1.35, cast: false });
  add(new THREE.SphereGeometry(0.005, 6, 6), glowMat(0xff5a1e, 6), -2.946, 1.155, cz + 0.22, { cast: false });
  const wisp = P.smokeWisp(); wisp.position.set(-2.946, 1.6, cz + 0.22); scene.add(wisp);
  updaters.push((t, dt, cam) => { wisp.material.uniforms.uTime.value = t; wisp.rotation.y = Math.atan2(cam.position.x - wisp.position.x, cam.position.z - wisp.position.z); });
  // mushroom lamp on the west return
  add(new THREE.CylinderGeometry(0.05, 0.065, 0.02, 20), mBrass, -4.3, 1.13, -3.3);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 8), mBrass, -4.3, 1.23, -3.3);
  add(new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(0xffa050, 2.6), -4.3, 1.31, -3.3, { cast: false, recv: false });
  glowPlane(1.1, 1.1, sprite, 0xff8a3a, 0.5, -4.3, 1.123, -3.3, { rx: -Math.PI / 2 });
  // till on the east return
  const till = add(new RoundedBoxGeometry(0.3, 0.2, 0.24, 2, 0.02), mPlastic, 2.3, 1.22, -3.5, { ry: -0.5 });
  add(new THREE.PlaneGeometry(0.22, 0.12), glowMat(0x39ffb0, 1.3), 0, 0.02, 0.122, { parent: till, cast: false, recv: false });

  // the bartender
  const bot = P.bartender(mats);
  bot.group.position.set(-1, 0, -3.72); scene.add(bot.group);

  // pendant lamps over the counter
  const lampX = [-3.4, -1.8, -0.2, 1.4];
  const cones = [];
  for (const x of lampX) {
    add(new THREE.CylinderGeometry(0.004, 0.004, 1.02, 6), mRubber, x, 2.89, cz, { cast: false });
    add(new THREE.CylinderGeometry(0.05, 0.19, 0.2, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xb8683a, metalness: 1, roughness: 0.35, side: THREE.DoubleSide }), x, 2.28, cz, { cast: false });
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), mBrass, x, 2.4, cz, { cast: false });
    add(new THREE.SphereGeometry(0.05, 16, 12), glowMat(0xffc27a, 3.6), x, 2.185, cz, { cast: false, recv: false });
    const c = P.lightCone(0.1, 0.62, 1.1, 0xffa860, 0.16); c.position.set(x, 1.69, cz); scene.add(c); cones.push(c);
  }
  // stools along the counter and at the window ledge
  const stoolAt = [];
  for (let i = 0; i < 6; i++) stoolAt.push([-4.0 + i * 1.2, cz + 0.82, 0.78]);
  for (const z of [-2.8, -1.4, 0, 1.4, 2.8]) stoolAt.push([6.1, z, 0.78]);
  for (const [x, z] of [[-2.55, 1.35], [-3.2, 0.5], [0.5, 2.25], [1.2, 3.0], [4.35, 2.2], [5.1, 3.05]]) stoolAt.push([x, z, 0.78]);
  const seatG = lathe([[0, 0], [0.17, 0], [0.19, 0.015], [0.195, 0.045], [0.18, 0.07], [0.1, 0.082], [0, 0.085]], 28);
  const parts = [
    [seatG, mLeather, (h) => h - 0.085],
    [new THREE.CylinderGeometry(0.028, 0.028, 0.7, 14), mChrome, () => 0.37],
    [new THREE.CylinderGeometry(0.21, 0.23, 0.025, 28), mChrome, () => 0.0125],
    [new THREE.TorusGeometry(0.15, 0.011, 8, 28), mChrome, () => 0.3, Math.PI / 2],
  ];
  for (const [geo, mat, yf, rx] of parts) {
    const im = new THREE.InstancedMesh(geo, mat, stoolAt.length);
    stoolAt.forEach(([x, z, h], i) => { dummy.position.set(x, yf(h), z); dummy.rotation.set(rx ?? 0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  }
  for (const [x, z] of stoolAt) post(x, z, 0.2, 0.7);

  // ------------------------------------------------------------ window ledge
  progress(0.52, '擦亮窗台');
  // the ledge sits in the direct path of the billboard light: a softer coat keeps its highlight from burning out
  const mLedge = mTop.clone(); mLedge.roughnessMap = null; mLedge.roughness = 0.42; mLedge.clearcoatRoughness = 0.34;
  add(boxUV(0.5, 0.05, 6.9, 1.7), mLedge, W / 2 - 0.25, 1.03, 0);
  for (const z of [-3.2, -1.6, 0, 1.6, 3.2]) add(new THREE.BoxGeometry(0.4, 0.04, 0.04), mGun, W / 2 - 0.22, 0.99, z);
  block(W / 2 - 0.52, W / 2, -3.5, 3.5, 0.5);
  const cupG = lathe([[0, 0], [0.032, 0], [0.04, 0.1], [0.037, 0.1], [0.03, 0.006], [0, 0.006]], 18);
  add(cupG, mGlass, 6.72, 1.056, 1.25, { cast: false }).renderOrder = 2;
  add(new THREE.CylinderGeometry(0.028, 0.026, 0.035, 14), new THREE.MeshBasicMaterial({ color: hdr(0xff9a30, 0.9) }), 6.72, 1.08, 1.25, { cast: false });

  // high tables
  for (const [x, z] of [[-2.9, 1.0], [0.9, 2.65], [4.75, 2.65]]) {
    add(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 40), mTop, x, 1.05, z);
    add(new THREE.CylinderGeometry(0.035, 0.035, 1.02, 14), mChrome, x, 0.52, z);
    add(new THREE.CylinderGeometry(0.27, 0.3, 0.03, 32), mGun, x, 0.015, z);
    add(new THREE.TorusGeometry(0.385, 0.006, 6, 60), glowMat(0x38d8ff, 1.6), x, 1.03, z, { rx: Math.PI / 2, cast: false, recv: false });
    post(x, z, 0.36, 0.6);
    add(cupG, mGlass, x + 0.12, 1.071, z - 0.08, { cast: false }).renderOrder = 2;
  }

  // sofa and low table under the sign
  add(new THREE.BoxGeometry(3.3, 0.22, 0.8), mGun, 4.7, 0.11, -4.55);
  add(new RoundedBoxGeometry(3.3, 0.26, 0.82, 4, 0.08), mLeather, 4.7, 0.34, -4.54);
  for (let i = 0; i < 3; i++) add(new RoundedBoxGeometry(1.06, 0.62, 0.22, 4, 0.09), mLeather, 3.62 + i * 1.08, 0.8, -4.84, { rx: -0.12 });
  block(3.0, 6.4, -5, -4.12, 0.8);
  add(new RoundedBoxGeometry(1.0, 0.04, 0.5, 2, 0.015), mTop, 4.7, 0.44, -3.45);
  for (const [dx, dz] of [[-0.42, -0.2], [0.42, -0.2], [-0.42, 0.2], [0.42, 0.2]]) add(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 8), mBrass, 4.7 + dx, 0.21, -3.45 + dz);
  block(4.18, 5.22, -3.72, -3.18, 0.6);
  add(cupG, mGlass, 4.5, 0.461, -3.4, { cast: false }).renderOrder = 2;
  add(new THREE.CylinderGeometry(0.028, 0.026, 0.05, 14), new THREE.MeshBasicMaterial({ color: hdr(0xff2f7d, 0.8) }), 4.5, 0.49, -3.4, { cast: false });

  // ------------------------------------------------------------ signs
  progress(0.6, '弯制霓虹灯管');
  const KAI = '"Ma Shan Zheng","STKaiti","KaiTi","Kaiti SC",serif';
  const LAT = '"Chakra Petch","Avenir Next","Segoe UI",sans-serif';
  const sz = bz + 0.07, sx = 4.7, sy = 2.34;
  add(new THREE.BoxGeometry(2.9, 1.5, 0.03), new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.6, metalness: 0.5 }), sx, sy, bz + 0.02, { cast: false });
  const neon = [];
  const mkNeon = (draw, w, h, cw, ch, hex, k, x, y, opt) => {
    const s = T.neonSign(draw, cw, ch, hex, opt);
    const tube = glowPlane(w, h, s.tube, 0xffffff, k, x, y, sz);
    const glow = glowPlane(w, h, s.glow, 0xffffff, 0.5, x, y, sz - 0.03);
    neon.push({ tube, glow, k }); return neon[neon.length - 1];
  };
  mkNeon((c) => { c.font = `400 330px ${KAI}`; c.fillText('锈月', 512, 250); }, 2.0, 1.0, 1024, 512, '#ff2a6e', 2.6, sx + 0.3, sy + 0.14, { core: 0.5 });
  const latin = mkNeon((c) => { c.font = `600 76px ${LAT}`; c.strokeText('RUST MOON TAVERN', 512, 64); }, 2.2, 0.275, 1024, 128, '#3fe0ff', 2.2, sx + 0.1, sy - 0.52, { tube: 5 });
  mkNeon((c) => { c.beginPath(); c.arc(256, 256, 170, 0.95, 5.35); c.stroke(); c.beginPath(); c.arc(330, 256, 150, 1.45, 4.83); c.stroke(); }, 0.8, 0.8, 512, 512, '#ffb24a', 2.4, sx - 1.0, sy + 0.2, { tube: 12 });
  updaters.push((t) => { // the latin line has a failing transformer
    const f = (Math.sin(t * 2.1) > 0.93 || Math.sin(t * 13.7) * Math.sin(t * 5.3) > 0.82) ? 0.25 : 1;
    latin.tube.material.color.setScalar(latin.k * f); latin.glow.material.color.setScalar(0.5 * f);
  });
  // WC, on the west wall
  const wc = T.neonSign((c) => { c.font = `600 150px ${LAT}`; c.strokeText('WC', 150, 128); c.beginPath(); c.moveTo(300, 128); c.lineTo(440, 128); c.moveTo(390, 78); c.lineTo(440, 128); c.lineTo(390, 178); c.stroke(); }, 512, 256, '#7dffb2', { tube: 7 });
  glowPlane(0.7, 0.35, wc.tube, 0xffffff, 2.2, -W / 2 + 0.06, 2.45, -3.7, { ry: Math.PI / 2 });
  glowPlane(0.7, 0.35, wc.glow, 0xffffff, 0.5, -W / 2 + 0.03, 2.45, -3.7, { ry: Math.PI / 2 });
  add(new THREE.BoxGeometry(0.06, 2.15, 1.0), mGun, -W / 2 + 0.03, 1.075, -3.7, { cast: false });
  add(new THREE.BoxGeometry(0.05, 2.05, 0.86), new THREE.MeshStandardMaterial({ color: 0x2c3a3e, metalness: 0.6, roughness: 0.5 }), -W / 2 + 0.05, 1.03, -3.7, { cast: false });
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), mChrome, -W / 2 + 0.11, 1.05, -3.36, { cast: false });

  // ------------------------------------------------------------ entrance
  progress(0.66, '装门');
  const dz = D / 2;
  add(new THREE.BoxGeometry(1.36, 2.3, 0.1), mGun, -0.6, 1.15, dz - 0.03, { cast: false });
  const door = add(boxUV(1.16, 2.16, 0.06, 1), mSteel, -0.6, 1.08, dz - 0.07, { cast: false });
  add(new THREE.BoxGeometry(1.16, 0.3, 0.012), mCopperPlain, 0, -0.93, -0.034, { parent: door, cast: false });
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.8, 10), mChrome, 0, -0.02, -0.08, { parent: door, rz: Math.PI / 2, cast: false });
  add(new THREE.TorusGeometry(0.17, 0.022, 10, 40), mBrass, 0, 0.55, -0.034, { parent: door, cast: false });
  add(new THREE.CircleGeometry(0.165, 40), glowMat(0x4a7fae, 0.55), 0, 0.55, -0.032, { parent: door, ry: Math.PI, cast: false, recv: false });
  const exit = add(new THREE.BoxGeometry(0.5, 0.19, 0.05), mPlastic, -0.6, 2.47, dz - 0.05, { cast: false });
  add(new THREE.PlaneGeometry(0.46, 0.17), new THREE.MeshBasicMaterial({ map: T.exitSign(), color: hdr(0xffffff, 2.0) }), 0, 0, -0.027, { parent: exit, ry: Math.PI, cast: false, recv: false });
  litPlane(2.2, 1.8, conc.map, tile, maskR, 0x35ff8a, 1.6, -0.6, 2.45, dz - 0.008, { ry: Math.PI });
  // umbrella stand, extinguisher
  const mBin = mGun.clone(); mBin.side = THREE.DoubleSide;
  add(new THREE.CylinderGeometry(0.15, 0.13, 0.5, 20, 1, true), mBin, -1.75, 0.25, 4.6);
  [[0x15171a, 0.1, 0.06], [0x7a1620, -0.08, -0.05], [0x1c3f52, 0.02, -0.1]].forEach(([c, tx, tz], i) => {
    const u = add(new THREE.ConeGeometry(0.035, 0.75, 10), new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 }), -1.75 + tx * 0.5, 0.52, 4.6 + tz * 0.5, { rx: Math.PI + tz * 1.6, rz: tx * 1.6 });
    add(new THREE.TorusGeometry(0.03, 0.007, 6, 14, Math.PI), mRubber, 0, -0.43, 0, { parent: u });
  });
  post(-1.75, 4.6, 0.17, 0.7);
  add(new THREE.CylinderGeometry(0.065, 0.065, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0xa3120e, roughness: 0.3, metalness: 0.3 }), 0.55, 0.75, dz - 0.1);
  add(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 10), mRubber, 0.55, 0.99, dz - 0.1);

  // posters
  const posterAt = [[1.75, 1.95, dz - 0.012, Math.PI, 0.02, 0], [2.5, 1.9, dz - 0.012, Math.PI, -0.03, 1], [-W / 2 + 0.012, 1.95, 3.9, Math.PI / 2, 0.015, 2], [-W / 2 + 0.012, 1.95, -1.9, Math.PI / 2, -0.02, 3]];
  for (const [x, y, z, ry, rz, kind] of posterAt) add(new THREE.PlaneGeometry(0.6, 0.845), new THREE.MeshStandardMaterial({ map: T.poster(kind), roughness: 0.75 }), x, y, z, { ry, rz, cast: false });

  // ------------------------------------------------------------ machines
  progress(0.72, '给机器通电');
  const vend = add(new RoundedBoxGeometry(0.72, 1.9, 1.0, 3, 0.03), mGun, -W / 2 + 0.4, 0.95, -0.55);
  add(new THREE.PlaneGeometry(0.9, 1.78), new THREE.MeshBasicMaterial({ map: T.vendingFront(), color: hdr(0xffffff, 1.5) }), 0.362, 0, 0, { parent: vend, ry: Math.PI / 2, cast: false, recv: false });
  glowPlane(2.4, 2.0, sprite, 0x4fdcff, 0.2, -W / 2 + 1.7, 0.005, -0.55, { rx: -Math.PI / 2 });
  block(-W / 2, -W / 2 + 0.78, -1.08, -0.02, 0.9);

  const juke = new THREE.Group(); juke.position.set(-W / 2 + 0.36, 0, 1.75); juke.rotation.y = Math.PI / 2; scene.add(juke);
  add(new RoundedBoxGeometry(0.9, 1.25, 0.6, 4, 0.06), mCopperPlain, 0, 0.625, 0, { parent: juke });
  const arch = new THREE.CylinderGeometry(0.45, 0.45, 0.6, 40, 1, false, 0, Math.PI); arch.rotateZ(Math.PI / 2); arch.rotateY(Math.PI / 2);
  add(arch, mCopperPlain, 0, 1.25, 0, { parent: juke });
  const jukeFace = add(new THREE.PlaneGeometry(0.8, 1.2), new THREE.MeshBasicMaterial({ map: T.jukeFront(), color: hdr(0xffffff, 1.6) }), 0, 0.98, 0.304, { parent: juke, cast: false, recv: false });
  const tubes = [-0.42, 0.42].map((x) => add(new THREE.CylinderGeometry(0.022, 0.022, 1.2, 12), glowMat(0xff2f7d, 3), x, 0.66, 0.29, { parent: juke, cast: false, recv: false }));
  const jukeGlow = glowPlane(2.6, 2.2, sprite, 0xff3a7a, 0.22, -W / 2 + 1.7, 0.005, 1.75, { rx: -Math.PI / 2 });
  const jukeState = { playing: true, beat: 0 };
  const jc = new THREE.Color();
  updaters.push((t) => {
    const pulse = jukeState.playing ? 0.75 + 0.25 * Math.sin(t * 4.0) : 0.35;
    jc.setHSL((t * 0.03) % 1, 1, 0.5).multiplyScalar(3 * pulse);
    tubes[0].material.color.copy(jc); tubes[1].material.color.copy(jc);
    jukeGlow.material.color.copy(jc).multiplyScalar(0.07);
    jukeFace.material.color.setScalar(1.2 + 0.5 * pulse);
  });
  block(-W / 2, -W / 2 + 0.68, 1.28, 2.22, 0.9);

  const tv = P.crt(mats);
  tv.group.position.set(6.45, 2.5, 4.5); tv.group.lookAt(2.5, 1.5, 0.5); scene.add(tv.group);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), mGun, 6.55, 3.1, 4.6, { cast: false });
  updaters.push(tv.update);

  // hologram table
  const hx = 2.9, hz = 0.9;
  add(new THREE.CylinderGeometry(0.52, 0.6, 0.42, 48), mGun, hx, 0.21, hz);
  add(new THREE.CylinderGeometry(0.44, 0.44, 0.02, 48), mTop, hx, 0.43, hz);
  add(new THREE.TorusGeometry(0.46, 0.012, 8, 80), glowMat(0x38d8ff, 3), hx, 0.43, hz, { rx: Math.PI / 2, cast: false, recv: false });
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 24), glowMat(0x9ff0ff, 4), hx, 0.446, hz, { cast: false, recv: false });
  const holo = P.hologram(moonTex); holo.group.position.set(hx, 1.42, hz); scene.add(holo.group);
  const hcone = P.lightCone(0.5, 0.08, 0.95, 0x38d8ff, 0.2, true); hcone.position.set(hx, 0.92, hz); scene.add(hcone); cones.push(hcone);
  glowPlane(2.6, 2.6, sprite, 0x2ac8ff, 0.2, hx, 0.005, hz, { rx: -Math.PI / 2 });
  updaters.push(holo.update);
  post(hx, hz, 0.6, 0.85);

  // ceiling fan under a caged work lamp
  const fx = 0.6, fz = 1.2;
  add(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 20), mGun, fx, H - 0.04, fz, { cast: false });
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20), glowMat(0xfff0d8, 3.2), fx, H - 0.085, fz, { cast: false, recv: false });
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 8), mGun, fx, H - 0.23, fz, { cast: false });
  const fan = new THREE.Group(); fan.position.set(fx, H - 0.4, fz); scene.add(fan);
  add(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 20), mGun, 0, 0, 0, { parent: fan });
  for (let i = 0; i < 4; i++) { const b = new THREE.Group(); b.rotation.y = i * Math.PI / 2; fan.add(b); add(new THREE.BoxGeometry(0.72, 0.008, 0.15), mGun, 0.46, 0, 0, { parent: b, rx: 0.14 }); }
  updaters.push((t, dt) => { fan.rotation.y -= dt * 0.75; });
  const fcone = P.lightCone(0.12, 2.3, 3.2, 0xffe2bd, 0.05); fcone.position.set(fx, H - 1.7, fz); scene.add(fcone); cones.push(fcone);

  // flickering tube by the WC
  const tubeMat = glowMat(0xd9ffe8, 4);
  add(new THREE.BoxGeometry(0.08, 0.05, 1.0), mSteel, -W / 2 + 0.3, H - 0.03, -3.7, { cast: false });
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.9, 8), tubeMat, -W / 2 + 0.3, H - 0.07, -3.7, { rx: Math.PI / 2, cast: false, recv: false });

  // ------------------------------------------------------------ light
  progress(0.8, '布光');
  scene.add(new THREE.HemisphereLight(0x33405a, 0x1a0f0a, 0.22));
  const spot = (hex, i, x, y, z, tx, ty, tz, ang, pen, dist, shadow) => {
    const l = new THREE.SpotLight(hex, i, dist, ang, pen, 1.6);
    l.position.set(x, y, z); l.target.position.set(tx, ty, tz); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(shadow, shadow); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 3; l.shadow.camera.near = 0.2; l.shadow.camera.far = dist || 12; }
    return l;
  };
  const barA = spot(0xffb26b, 40, -1.8, 2.2, cz, -1.6, 0, cz + 0.15, 1.15, 0.7, 7, small ? 1024 : 2048);
  const barB = spot(0xffb26b, 30, 1.4, 2.2, cz, 1.2, 0, cz + 0.15, 1.15, 0.8, 6, 0);
  const barC = spot(0xffb26b, 30, -3.4, 2.2, cz, -3.4, 0, cz + 0.15, 1.15, 0.8, 6, 0);
  const fanL = spot(0xffe2bd, 34, fx, H - 0.1, fz, fx, 0, fz, 1.02, 0.55, 9, small ? 512 : 1024);
  const winL = spot(0xff4a9a, 300, 15.5, 6.2, 2.4, 2.0, 0, -0.4, 0.5, 0.35, 30, small ? 1024 : 2048);
  winL.shadow.camera.near = 6; winL.shadow.camera.far = 26; winL.shadow.bias = -0.0015;
  const pMoon = new THREE.PointLight(0xff7a2e, 4.5, 6.5, 1.8); pMoon.position.set(-1, 2.1, -4.15); scene.add(pMoon);
  const pNeon = new THREE.PointLight(0xff2a6e, 14, 6.5, 1.8); pNeon.position.set(4.9, 2.3, -4.3); scene.add(pNeon);
  const pHolo = new THREE.PointLight(0x38d8ff, 5, 4.5, 1.8); pHolo.position.set(hx, 1.4, hz); scene.add(pHolo);
  const pVend = new THREE.PointLight(0x5fdcff, 7, 5, 1.8); pVend.position.set(-5.9, 1.3, -0.55); scene.add(pVend);
  const pJuke = new THREE.PointLight(0xff3a7a, 5, 4.5, 1.8); pJuke.position.set(-5.9, 1.0, 1.75); scene.add(pJuke);
  const pWC = new THREE.PointLight(0xd9ffe8, 9, 5.5, 1.8); pWC.position.set(-6.5, 3.1, -3.7); scene.add(pWC);
  const rect = new THREE.RectAreaLight(0x5f7dff, 2.4, 7, 2.1); rect.position.set(W / 2 + 0.15, 1.95, 0); rect.lookAt(0, 1.6, 0); scene.add(rect);
  const c1 = new THREE.Color(1.0, 0.16, 0.5), c2 = new THREE.Color(0.2, 0.75, 1.0);
  updaters.push((t) => {
    // billboard across the street swaps its ad: the light it throws into the room changes with it
    const s = THREE.MathUtils.smoothstep(0.5 + 0.5 * Math.sin(t * 0.4), 0.35, 0.65);
    winL.color.copy(c1).lerp(c2, s);
    const fl = (Math.sin(t * 31) > 0.2 || Math.sin(t * 2.3) > -0.55) ? 1 : 0.08;
    pWC.intensity = 9 * fl; tubeMat.color.copy(hdr(0xd9ffe8, 0.4 + 3.6 * fl));
    jc.setHSL((t * 0.03) % 1, 1, 0.5); pJuke.color.copy(jc);
    pHolo.intensity = 5 * (0.85 + 0.15 * Math.sin(t * 31) * Math.sin(t * 7.3));
    for (const c of cones) c.material.uniforms.uTime.value = t;
  });

  // ------------------------------------------------------------ floor, last: it bakes the occlusion of everything above
  progress(0.88, '拖地');
  const floorSet = T.floorTiles(); await tick();
  for (const k of ['map', 'normalMap', 'roughnessMap']) floorSet[k].repeat.set(W / 2.4, D / 2.4);
  const mask = T.floorMask(W, D, ao); await tick();
  const floorMat = createFloorMaterial(floorSet, mask, reflection, ROOM);
  const floor = add(new THREE.PlaneGeometry(W, D), floorMat, 0, 0, 0, { rx: -Math.PI / 2, cast: false });
  reflection.hide.push(floor);

  const motes = P.dust(small ? 220 : 520, new THREE.Box3(new THREE.Vector3(-6.5, 0.3, -4.5), new THREE.Vector3(6.5, 3.1, 4.5)));
  scene.add(motes);
  updaters.push((t) => { motes.material.uniforms.uTime.value = t; });

  // the drink the bartender will pour
  const drink = new THREE.Group(); drink.position.set(-1, 1.121, cz + 0.2); drink.visible = false; scene.add(drink);
  const dGlass = add(lathe([[0, 0.004], [0.034, 0.004], [0.036, 0], [0.04, 0.105], [0.038, 0.105], [0.033, 0.01], [0, 0.01]], 24), mGlass, 0, 0, 0, { parent: drink, cast: false }); dGlass.renderOrder = 2;
  const dLiqMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const dLiq = add(new THREE.CylinderGeometry(0.035, 0.032, 0.07, 20), dLiqMat, 0, 0.046, 0, { parent: drink, cast: false });
  const dIce = add(new RoundedBoxGeometry(0.036, 0.036, 0.036, 2, 0.006), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.5, envMapIntensity: 2 }), 0.004, 0.066, 0.002, { parent: drink, ry: 0.5, rz: 0.2, cast: false });
  const dGlow = glowPlane(0.8, 0.8, sprite, 0xffffff, 0.5, 0, 0.003, 0, { parent: drink, rx: -Math.PI / 2 });

  mergeStatic(scene, [fan, bot.group, holo.group, drink]);
  progress(0.94, '点亮');
  return {
    colliders, circles, updaters, glassMat, floor, floorMat, bot, jukeState, motes,
    drink: { group: drink, liquid: dLiq, liquidMat: dLiqMat, glow: dGlow, ice: dIce },
    lights: { fanL, barA, barB, barC, winL, rect },
    points: {
      bartender: new THREE.Vector3(-1, 1.5, -3.72), drink: new THREE.Vector3(-1, 1.17, cz + 0.2), juke: new THREE.Vector3(-W / 2 + 0.7, 1.1, 1.75),
      vend: new THREE.Vector3(-W / 2 + 0.76, 1.2, -0.55), door: new THREE.Vector3(-0.6, 1.3, dz - 0.1), holo: new THREE.Vector3(hx, 1.3, hz),
      window: new THREE.Vector3(W / 2, 1.6, 0), sign: new THREE.Vector3(sx, sy, bz), tv: new THREE.Vector3(6.45, 2.5, 4.5),
    },
  };
}
