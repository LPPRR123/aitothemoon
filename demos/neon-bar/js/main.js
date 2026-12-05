import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildWorld, ROOM } from './world.js';
import { FloorReflection } from './floor.js';
import { Player, bindTouch } from './player.js';
import { AudioEngine } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isTouch = matchMedia('(pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4);

// The last pass: lens, exposure, filmic curve, grade, grain. One shader so the frame is touched once.
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0.0032 }, uExposure: { value: 1 },
    uGrain: { value: 0.04 }, uVig: { value: 0.4 }, uSat: { value: 1.05 }, uWarp: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uCA, uExposure, uGrain, uVig, uSat, uWarp; varying vec2 vUv;
    vec3 rrt(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c) {
      const mat3 mi = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 mo = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(mo * rrt(mi * c), 0.0, 1.0);
    }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      vec2 uv = vUv - c * r2 * 0.03 + vec2(sin(vUv.y * 9.0 + uTime * 1.3), cos(vUv.x * 8.0 + uTime * 1.1)) * uWarp * 0.004;
      vec2 d = c * (0.35 + r2 * 2.4) * uCA;
      vec3 col = vec3(texture2D(tDiffuse, uv + d).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d).b);
      col *= 1.0 - uVig * smoothstep(0.3, 0.92, length(c * vec2(1.0, 0.8)) * 1.3);
      col = aces(col * uExposure / 0.6);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = mix(col, col * vec3(0.93, 1.0, 1.08), (1.0 - l) * 0.5);
      col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
      col += (hash(gl_FragCoord.xy + fract(uTime * 7.13) * vec2(311.0, 173.0)) - 0.5) * uGrain * (1.0 - 0.5 * l);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const QUALITY = [
  { name: '低', pr: 1, px: 1.2e6, msaa: 0, refl: 0.4, fanShadow: false },
  { name: '中', pr: 1.5, px: 2.2e6, msaa: 2, refl: 0.5, fanShadow: true },
  { name: '高', pr: 2, px: 3.4e6, msaa: 4, refl: 0.6, fanShadow: true },
];
const DRINKS = [
  { name: '「锈月」', note: '烟熏威士忌、铜锈苦精、一块老冰', color: [1.0, 0.46, 0.08], pour: '招牌。铜锈味是故意的，别投诉。', sip: ['烟、铁、蜂蜜。像舔了一口旧月亮。', '第二口顺多了。冰块在杯底转了半圈。', '见底。杯壁上留着一圈琥珀色。'] },
  { name: '「雨歇」', note: '金酒、蝶豆花、电解气泡', color: [0.12, 0.62, 1.0], pour: '名字是骗人的。这座城的雨没歇过。', sip: ['很凉，带一点静电，舌尖发麻。', '气泡在喉咙里噼啪作响，像短路。', '见底。窗外的雨好像真的小了一点。'] },
  { name: '「霓虹故障」', note: '荔枝烧酒、发光藻、一点点坏掉的甜', color: [1.0, 0.1, 0.48], pour: '喝完看灯会有重影，属于正常现象。', sip: ['甜得不讲道理。', '窗外的招牌多了一圈光。', '见底。你的指尖在微微发亮，大概是错觉。'] },
];

function fatal(msg) { $('fatalText').innerHTML = msg; $('fatal').classList.add('on'); $('title').classList.add('gone'); }

async function boot(saved = {}) {
  // ---------------------------------------------------------------- renderer
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    if (!renderer.capabilities.isWebGL2) throw new Error('no webgl2');
  } catch {
    fatal('这台设备的浏览器没有开启 WebGL 2，酒馆的灯点不亮。<br>请换用较新的 Chrome、Edge、Safari 或 Firefox，并确认硬件加速已打开。');
    return;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('stage').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020304);
  scene.fog = new THREE.FogExp2(0x0d1118, 0.03);
  const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.06, 80);
  camera.rotation.order = 'YXZ';
  const reflection = new FloorReflection(renderer, scene);

  const startBtn = $('start');
  const progress = (p) => { startBtn.textContent = `正在点亮霓虹 ${Math.round(p * 100)}%`; };
  // the sign is painted with web fonts if they arrive in time, and with the system's brush face if they do not
  const link = $('fonts');
  const sheet = new Promise((r) => { if (link.sheet) r(); else { link.addEventListener('load', r); link.addEventListener('error', r); } });
  const fontsReady = Promise.race([
    sheet.then(() => Promise.all([document.fonts.load('400 120px "Ma Shan Zheng"', '锈月酒馆'), document.fonts.load('600 40px "Chakra Petch"', 'RUST MOON TAVERN 24H')])).catch(() => {}),
    new Promise((r) => setTimeout(r, 3000)),
  ]);

  const world = await buildWorld(scene, reflection, { progress, small, fontsReady });
  const L = world.lights, floorU = world.floorMat.userData.u;

  // image-based light captured from the room itself, so metal and glass reflect the real neon
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 60, cubeRT); cubeCam.position.set(0.4, 1.55, 0.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const captureEnv = () => {
    floorU.uReflK.value = 0; world.motes.visible = false;
    cubeCam.update(renderer, scene);
    scene.environment?.dispose?.();
    scene.environment = pmrem.fromCubemap(cubeRT.texture).texture;
    world.motes.visible = true;
  };
  scene.environmentIntensity = 0.55;
  captureEnv(); captureEnv();
  for (const l of [L.barA, L.winL]) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; }
  progress(1);

  // ---------------------------------------------------------------- pipeline
  let q = saved.q ?? (params.has('q') ? +params.get('q') : (small ? 0 : 2));
  let postOn = true, dyn = 1, dynCeil = 1, lastRaise = -10;
  const dynOn = params.get('dyn') !== '0';
  let composer, bloom, finalPass;
  const buildComposer = () => {
    composer?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: QUALITY[q].msaa });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.7, 1.0);
    // a pinpoint highlight thousands of times over white would bloom into the shape of the blur kernel: cap what feeds it
    const hp = bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );', 'gl_FragColor = mix( outputColor, min( texel, vec4( 6.0 ) ), alpha );');
    composer.addPass(bloom);
    finalPass = new ShaderPass(FinalShader);
    composer.addPass(finalPass);
  };
  const size = new THREE.Vector2();
  const applySize = () => {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, QUALITY[q].pr, Math.sqrt(QUALITY[q].px / (w * h))) * dyn;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    composer.setPixelRatio(pr); composer.setSize(w, h);
    reflection.setSize(w * pr * QUALITY[q].refl, h * pr * QUALITY[q].refl);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    world.motes.material.uniforms.uScale.value = h * pr;
    renderer.getDrawingBufferSize(size);
  };
  const applyQuality = () => {
    const Q = QUALITY[q];
    if (L.fanL.castShadow !== Q.fanShadow) { L.fanL.castShadow = Q.fanShadow; scene.traverse((o) => { if (o.material && o.material.isMeshStandardMaterial) o.material.needsUpdate = true; }); }
    buildComposer(); applySize();
    $('btnQuality').lastElementChild.textContent = Q.name;
  };
  applyQuality();
  addEventListener('resize', applySize);

  // ---------------------------------------------------------------- player, sound, hud
  const player = new Player(camera, renderer.domElement, world, { minX: -6.68, maxX: 6.68, minZ: -4.68, maxZ: 4.68 });
  const audio = new AudioEngine();
  player.onStep = (run) => audio.sfx('step', run);
  const hud = $('hud'), promptEl = $('prompt'), cross = $('cross');
  let started = false, t = 0, hudHidden = false;
  let buzz = 0, pulse = 0;

  let subTimer = 0, toastTimer = 0;
  const say = (who, text, secs = 5) => { const s = $('subtitle'); s.innerHTML = (who ? `<span class="who">${who}</span>` : '') + text; s.classList.add('on'); clearTimeout(subTimer); subTimer = setTimeout(() => s.classList.remove('on'), secs * 1000); };
  const toast = (html, secs = 4) => { const s = $('toast'); s.innerHTML = html; s.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => s.classList.remove('on'), secs * 1000); };

  // dialogue
  const dlg = { open: false, options: [], timer: 0 };
  const closeDialog = () => { dlg.open = false; clearInterval(dlg.timer); $('dialog').classList.remove('on'); };
  const openDialog = (who, text, options) => {
    dlg.open = true; dlg.options = options;
    $('dialogWho').textContent = who; $('subtitle').classList.remove('on');
    const p = $('dialogText'), box = $('options'); p.textContent = ''; box.innerHTML = '';
    options.forEach((o, i) => {
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = `<kbd>${i + 1}</kbd><span>${o.label}</span>${o.note ? `<small>${o.note}</small>` : ''}`;
      b.addEventListener('click', () => choose(i)); box.appendChild(b);
    });
    $('dialog').classList.add('on');
    let i = 0; clearInterval(dlg.timer);
    dlg.timer = setInterval(() => {
      p.textContent = text.slice(0, ++i); world.bot.state.talk = 0.25;
      if (i % 3 === 0) audio.sfx('voice');
      if (i >= text.length) clearInterval(dlg.timer);
    }, 30);
  };
  const choose = (i) => { const o = dlg.options[i]; if (!o) return; audio.sfx('ui', 660 + i * 110); closeDialog(); o.run?.(); };

  // the drink on the counter
  const drink = { def: null, sips: 0, busy: false };
  const order = (def) => {
    drink.busy = true; drink.def = null; world.drink.group.visible = false;
    world.bot.state.mode = 'shake'; world.bot.state.modeT = 0; audio.sfx('shake');
    say('酒保 K-7', `${def.name}。稍等。`, 2.6);
    setTimeout(() => { world.bot.state.mode = 'serve'; world.bot.state.modeT = 0; audio.sfx('pour'); }, 2700);
    setTimeout(() => {
      const d = world.drink; d.group.visible = true;
      d.liquidMat.color.setRGB(def.color[0] * 1.15, def.color[1] * 1.15, def.color[2] * 1.15);
      d.glow.material.color.setRGB(def.color[0] * 0.3, def.color[1] * 0.3, def.color[2] * 0.3);
      d.liquid.scale.y = 1; d.liquid.position.y = 0.046; d.liquid.visible = true; d.ice.visible = true;
      drink.def = def; drink.sips = 0; audio.sfx('clink');
    }, 3600);
    setTimeout(() => { world.bot.state.mode = 'idle'; drink.busy = false; say('酒保 K-7', def.pour, 5); world.bot.state.talk = 1.6; }, 4200);
  };
  const sip = () => {
    const def = drink.def, d = world.drink; if (!def) return;
    audio.sfx('sip'); say('', def.sip[drink.sips], 5);
    drink.sips++; buzz = Math.min(1, buzz + 0.34); pulse = 1;
    const left = 1 - drink.sips / 3;
    d.liquid.scale.y = Math.max(0.02, left); d.liquid.position.y = 0.011 + 0.035 * left;
    if (drink.sips >= 3) { d.liquid.visible = false; d.glow.material.color.setScalar(0); drink.def = null; setTimeout(() => audio.sfx('clink'), 500); }
  };
  const talk = () => {
    if (drink.busy) return;
    if (drink.def) { openDialog('酒保 K-7', '先把手上这杯喝完。我不赶时间，电池还有九十年。', [{ label: '好。' }]); return; }
    const first = !talk.met; talk.met = true;
    openDialog('酒保 K-7', first ? '欢迎来到锈月。外面的雨是酸的，里面的酒不是。喝点什么？' : '还是老规矩，三选一。喝点什么？', [
      ...DRINKS.map((def) => ({ label: def.name, note: def.note, run: () => order(def) })),
      { label: '先不喝，随便看看。', run: () => say('酒保 K-7', '请便。全息台别用手摸，会串色。', 4) },
    ]);
  };

  const P = world.points;
  const things = [
    { pos: P.bartender, range: 3.4, cone: 0.9, label: '交谈', on: () => !drink.def && !drink.busy, run: talk },
    { pos: P.drink, range: 1.7, cone: 0.7, label: '喝一口', on: () => !!drink.def, run: sip },
    { pos: P.juke, range: 2.2, cone: 0.84, label: '换一首', on: () => true, run: () => { const n = audio.nextTrack(); world.jukeState.playing = !!n; toast(n ? `正在播放 · <b>${n}</b>` : '点唱机停了', 4); } },
    { pos: P.vend, range: 2.0, cone: 0.84, label: '买一罐', on: () => true, run: () => { audio.sfx('clunk'); say('', '机器吞了硬币，什么也没掉下来。最后一罐合成荔枝汽水的保质期写着 2091 年。', 6); } },
    { pos: P.door, range: 2.0, cone: 0.84, label: '推门', on: () => true, run: () => { audio.sfx('clunk'); say('', '门外是电梯间，雨声顺着电梯井灌上来。再坐一会儿吧。', 5); } },
    { pos: P.holo, range: 2.1, cone: 0.84, label: '查看', on: () => true, run: () => { audio.sfx('ui', 1320); say('全息月面图', '第三次登月纪念。月壤含铁量 14%，氧化后呈锈色。', 6); } },
  ];
  const fwd = new THREE.Vector3(), v = new THREE.Vector3();
  let target = null;
  const pick = () => {
    if (!started || dlg.open) return null;
    camera.getWorldDirection(fwd);
    let best = null, bestDot = 0;
    for (const it of things) {
      if (!it.on()) continue;
      v.copy(it.pos).sub(camera.position); const d = v.length(); if (d > it.range) continue;
      const dot = v.multiplyScalar(1 / d).dot(fwd); if (dot > it.cone && dot > bestDot) { best = it; bestDot = dot; }
    }
    return best;
  };
  const interact = () => { if (dlg.open) return; if (target) target.run(); };

  // controls outside walking
  const setPost = (on) => { postOn = on; $('btnPost').lastElementChild.textContent = on ? '开' : '关'; toast(on ? '后期管线 <b>开</b> · 反射、泛光、镜头、胶片颗粒' : '后期管线 <b>关</b> · 裸光栅化', 3); };
  const cycleQuality = () => { q = (q + 1) % QUALITY.length; dyn = 1; dynCeil = 1; applyQuality(); toast(`画质 <b>${QUALITY[q].name}</b>`, 2.5); };
  const toggleMute = () => { audio.setMuted(!audio.muted); $('btnMute').lastElementChild.textContent = audio.muted ? '关' : '开'; };
  $('btnPost').addEventListener('click', () => setPost(!postOn));
  $('btnQuality').addEventListener('click', cycleQuality);
  $('btnMute').addEventListener('click', toggleMute);
  $('act').addEventListener('click', interact);
  addEventListener('keydown', (e) => {
    if (!started || e.repeat) return;
    if (dlg.open && /^Digit[1-9]$/.test(e.code)) { choose(+e.code.slice(5) - 1); return; }
    if (dlg.open && (e.code === 'KeyE' || e.code === 'Enter') && dlg.options.length === 1) { choose(0); return; }
    if (e.code === 'KeyE') interact();
    else if (e.code === 'KeyF') setPost(!postOn);
    else if (e.code === 'KeyQ') cycleQuality();
    else if (e.code === 'KeyM') toggleMute();
    else if (e.code === 'KeyH') { hudHidden = !hudHidden; hud.classList.toggle('hidden', hudHidden); }
  });

  const pause = $('pause');
  player.onLockChange = (locked) => { if (started && !isTouch && !player.dragLook) pause.classList.toggle('on', !locked); if (player.dragLook) { pause.classList.remove('on'); if (started) toast('按住鼠标拖动来环顾', 5); } };
  pause.addEventListener('click', () => player.requestLock());

  const begin = () => {
    if (started) return;
    started = true; audio.start(world.points);
    player.pos.set(camera.position.x, 0, camera.position.z); player.yaw = camera.rotation.y; player.pitch = camera.rotation.x;
    player.enabled = true;
    $('title').classList.add('gone'); hud.classList.add('on');
    if (isTouch) { $('touch').classList.add('on'); bindTouch(player, $('touch'), $('stick')); toast('左手走路 · 右手环顾', 6); }
    else { player.requestLock(); toast('W A S D 走动 · 鼠标环顾 · <b>E</b> 互动', 7); }
    setTimeout(() => { if (!talk.met) say('', '凌晨三点十七分。吧台后面那台机器抬头看了你一眼。', 6); }, 2200);
  };
  startBtn.addEventListener('click', begin);
  startBtn.disabled = false; startBtn.textContent = '推门进去';

  // ---------------------------------------------------------------- loop
  let last = performance.now(), acc = 0, frames = 0, fps = 60, good = 0, slow = 0, nextFlash = 14 + Math.random() * 20, flashAt = -10, frameCount = 0;
  const rectBase = L.rect.intensity;
  const cine = (tt) => {
    const k = reduced ? 0 : 1;
    camera.position.set(-0.7 + Math.sin(tt * 0.07) * 0.9 * k, 1.68, 3.75 + Math.cos(tt * 0.05) * 0.35 * k);
    camera.rotation.set(-0.015 + Math.sin(tt * 0.09) * 0.012 * k, -0.2 + Math.sin(tt * 0.06 + 1) * 0.16 * k, 0);
  };

  function frame(now) {
    requestAnimationFrame(frame);
    const real = (now - last) / 1000; last = now;
    const dt = Math.min(0.05, Math.max(0.0001, real)); t += dt; frameCount++;

    if (started) player.update(dt, t); else cine(t);
    camera.updateMatrixWorld();
    for (const u of world.updaters) u(t, dt, camera);
    world.bot.update(t, dt, camera.position);

    // lightning, then thunder a beat later
    if (t > nextFlash) { flashAt = t; nextFlash = t + 26 + Math.random() * 40; const far = 0.4 + Math.random() * 0.6; setTimeout(() => audio.sfx('thunder', far), 900 + Math.random() * 2200); }
    const ft = t - flashAt;
    const flash = ft < 0.07 ? 1 : ft < 0.15 ? 0.2 : ft < 0.24 ? 0.8 : Math.max(0, 0.45 * (1 - (ft - 0.24) / 0.6));
    world.glassMat.uniforms.uFlash.value = flash; L.rect.intensity = rectBase * (1 + flash * 4);

    // what the guest is looking at
    target = pick();
    promptEl.classList.toggle('on', !!target); cross.classList.toggle('hot', !!target);
    if (target) $('promptText').textContent = target.label;
    if (isTouch) $('act').classList.toggle('on', !!target), target && ($('act').textContent = target.label);
    if (dlg.open && camera.position.distanceTo(P.bartender) > 4.6) closeDialog();

    // the drink works on you for a while
    buzz = Math.max(0, buzz - dt / 55); pulse = Math.max(0, pulse - dt * 0.9);
    player.sway = buzz;
    if (started) {
      camera.getWorldDirection(fwd); audio.listener(camera.position, fwd); audio.tick();
    }

    if (postOn) {
      floorU.uReflK.value = 1;
      reflection.render(camera);
      const u = finalPass.uniforms;
      u.uTime.value = t; u.uCA.value = 0.0032 + buzz * 0.007 + pulse * 0.012; u.uSat.value = 1.05 + buzz * 0.22; u.uWarp.value = reduced ? 0 : buzz * 0.5;
      u.uGrain.value = reduced ? 0.015 : 0.04;
      bloom.strength = 0.5 + buzz * 0.3 + pulse * 0.25;
      composer.render(dt);
    } else {
      floorU.uReflK.value = 0;
      renderer.setRenderTarget(null); renderer.render(scene, camera);
    }

    // hold the frame rate by trading resolution, and remember the ceiling once it has been found
    acc += real; frames++;
    if (acc >= 1) {
      fps = frames / acc; acc = 0; frames = 0;
      if (dynOn && postOn && t > 3) {
        if (fps < 43 && dyn > 0.5) { if (t - lastRaise < 5) dynCeil = dyn * 0.9; dyn = Math.max(0.5, dyn * 0.86); good = 0; applySize(); }
        else if (fps < 30 && dyn <= 0.5 && q > 0 && ++slow >= 3) { q--; slow = 0; dyn = 0.8; dynCeil = 1; applyQuality(); toast(`帧率偏低，画质已降到 <b>${QUALITY[q].name}</b>`, 4); }
        else if (fps > 57) { if (++good >= 3 && dyn * 1.1 <= dynCeil + 1e-3) { dyn = Math.min(1, dyn * 1.1); good = 0; lastRaise = t; applySize(); } }
        else good = 0;
      }
      $('stats').textContent = `${Math.round(fps)} FPS · ${size.x}×${size.y}`;
    }
  }
  requestAnimationFrame(frame);

  window.claude?.hot?.snapshot?.(() => ({ q }));
  window.__demo = {
    world, scene, camera, renderer, player, audio, begin, get frames() { return frameCount; },
    pose(x, z, yaw, pitch = 0) { player.pos.set(x, 0, z); player.yaw = yaw; player.pitch = pitch; },
    order: (i) => order(DRINKS[i]), setPost, setTime: (v) => { t = v; },
  };
}

const run = (data) => boot(data || {}).catch((e) => { console.error(e); fatal('酒馆没能开门：' + (e && e.message ? e.message : e)); });
if (window.claude?.hot?.ready) window.claude.hot.ready(run); else run(window.claude?.hot?.data ?? {});
