// Everything you hear is synthesised: rain on the glass, the room, the jukebox and its three tunes.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const TRACKS = [
  { name: 'A1 锈月慢板', bpm: 72, steps: 16,
    chords: [[38, [53, 57, 60, 64]], [34, [50, 53, 57, 60]], [41, [57, 60, 64, 67]], [36, [52, 55, 57, 62]]],
    arp: [0, -1, 2, -1, 1, -1, 3, 2, -1, 1, -1, 2, 0, -1, 3, -1], kick: [0, 8], hat: [4, 12], pad: 1, pluck: 0.5 },
  { name: 'A2 雨线', bpm: 94, steps: 16,
    chords: [[45, [57, 60, 64, 67]], [41, [57, 60, 65, 69]], [36, [55, 60, 64, 67]], [43, [55, 59, 62, 67]]],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 3, 2, 1, 2], kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], pad: 0.7, pluck: 0.8 },
  { name: 'A3 末班磁浮', bpm: 60, steps: 16,
    chords: [[40, [55, 59, 62, 66]], [36, [55, 59, 60, 64]], [33, [52, 57, 60, 64]], [35, [54, 57, 59, 62]]],
    arp: [-1, -1, 3, -1, -1, -1, 1, -1, -1, 2, -1, -1, -1, -1, 0, -1], kick: [], hat: [], pad: 1.2, pluck: 0.6, bell: true },
];

export class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; this.track = 0; this.playing = true; this.step = 0; this.next = 0; this.bar = 0; this.tracks = TRACKS; }

  start(points) {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    let c; try { c = new AC(); } catch { return; }
    this.ctx = c; c.resume?.();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5;
    this.master.connect(comp); comp.connect(c.destination);

    const len = c.sampleRate * 3, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const imp = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const a = imp.getChannelData(ch); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / a.length, 2.6); }
    this.reverb = c.createConvolver(); this.reverb.buffer = imp;
    const wet = c.createGain(); wet.gain.value = 0.32; this.reverb.connect(wet); wet.connect(this.master);

    const panner = (p, ref = 1.6, roll = 1.3) => {
      const n = c.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = ref; n.rolloffFactor = roll;
      if (n.positionX) { n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; } else n.setPosition(p.x, p.y, p.z);
      n.connect(this.master); return n;
    };
    const loop = (filters, gain, dest, rate = 1) => {
      const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate;
      let n = s; for (const [type, f, q] of filters) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; n.connect(b); n = b; }
      const g = c.createGain(); g.gain.value = gain; n.connect(g); g.connect(dest); s.start(); return g;
    };
    // rain against the window, heard from where the window is
    loop([['highpass', 1100], ['lowpass', 7800]], 0.34, panner(points.window, 2.4, 1.0));
    loop([['bandpass', 420, 0.6]], 0.22, panner(points.window, 2.4, 1.0), 0.7);
    // the building itself
    loop([['lowpass', 110]], 0.5, this.master, 0.5);
    loop([['bandpass', 240, 0.4]], 0.035, this.master, 0.8);
    // transformer hum under the sign
    const hum = c.createGain(); hum.gain.value = 0.02; hum.connect(panner(points.sign, 0.8, 2.2));
    for (const f of [100, 200, 300]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = c.createGain(); g.gain.value = 1 / (f / 100); const bp = c.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900; o.connect(g); g.connect(bp); bp.connect(hum); o.start(); }
    // tv chatter: filtered noise that gates on and off
    this.tv = loop([['bandpass', 1500, 2.5]], 0.0, panner(points.tv, 0.8, 2.4), 1.3);

    // jukebox bus
    this.music = c.createGain(); this.music.gain.value = 0.9;
    const box = c.createBiquadFilter(); box.type = 'lowpass'; box.frequency.value = 5200;
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 180; body.gain.value = 5;
    this.music.connect(box); box.connect(body); body.connect(panner(points.juke, 2.6, 0.9));
    const send = c.createGain(); send.gain.value = 0.5; body.connect(send); send.connect(this.reverb);
    this.delay = c.createDelay(1.5); const fb = c.createGain(); fb.gain.value = 0.36;
    this.delay.connect(fb); fb.connect(this.delay); this.delay.connect(this.music);
    this.next = c.currentTime + 0.3;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }

  listener(pos, fwd) {
    const c = this.ctx; if (!c) return; const l = c.listener;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }

  // ---- voices
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  osc(type, f, t, dur, dest, detune = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(dest); o.start(t); o.stop(t + dur); return o; }
  pad(t, notes, dur, lvl) {
    const c = this.ctx, f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(1500, t + dur * 0.55); f.frequency.linearRampToValueAtTime(420, t + dur + 1);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.055 * lvl, t + dur * 0.3); g.gain.setValueAtTime(0.055 * lvl, t + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.2);
    f.connect(g); g.connect(this.music);
    for (const n of notes) for (const dt of [-8, 7]) this.osc('sawtooth', mtof(n), t, dur + 1.3, f, dt);
  }
  bass(t, n, dur) {
    const c = this.ctx, f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = c.createGain(); this.env(g, t, 0.02, 0.32, dur); f.connect(g); g.connect(this.music);
    this.osc('triangle', mtof(n), t, dur + 0.1, f); this.osc('sine', mtof(n - 12), t, dur + 0.1, f);
  }
  pluck(t, n, lvl) {
    const c = this.ctx, f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 5;
    f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(320, t + 0.22);
    const g = c.createGain(); this.env(g, t, 0.004, 0.09 * lvl, 0.32); f.connect(g); g.connect(this.music); g.connect(this.delay);
    this.osc('square', mtof(n), t, 0.4, f); this.osc('sawtooth', mtof(n + 12), t, 0.4, f, 6);
  }
  bell(t, n) {
    const c = this.ctx, g = c.createGain(); this.env(g, t, 0.005, 0.06, 2.4); g.connect(this.music); g.connect(this.delay);
    this.osc('sine', mtof(n), t, 2.6, g); const g2 = c.createGain(); g2.gain.value = 0.3; g2.connect(g); this.osc('sine', mtof(n) * 2.76, t, 1.2, g2);
  }
  kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    this.env(g, t, 0.003, 0.55, 0.3); o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.4);
  }
  burst(t, hp, peak, dur, dest, lp = 0) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loopStart = Math.random() * 2; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; let n = f; s.connect(f);
    if (lp) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp; f.connect(l); n = l; }
    const g = c.createGain(); this.env(g, t, 0.002, peak, dur); n.connect(g); g.connect(dest); s.start(t, Math.random() * 2); s.stop(t + dur + 0.1);
  }

  // ---- sequencer, called every frame
  tick() {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    const tr = TRACKS[this.track], sp = 60 / tr.bpm / 4;
    this.delay.delayTime.value = sp * 3;
    while (this.next < c.currentTime + 0.2) {
      const t = this.next, s = this.step;
      if (this.playing) {
        const [root, notes] = tr.chords[this.bar % tr.chords.length];
        if (s === 0) { this.pad(t, notes, sp * tr.steps, tr.pad); this.bass(t, root, sp * 7); }
        if (s === 8 || (s === 14 && this.bar % 2)) this.bass(t, root + (s === 14 ? 7 : 0), sp * 3);
        const a = tr.arp[s]; if (a >= 0) { if (tr.bell) this.bell(t, notes[a] + 12); else this.pluck(t, notes[a] + (s % 8 === 7 ? 12 : 0), tr.pluck); }
        if (tr.kick.includes(s)) this.kick(t);
        if (tr.hat.includes(s)) this.burst(t, 7000, 0.05, 0.05, this.music);
      }
      this.next += sp; this.step = (this.step + 1) % tr.steps; if (this.step === 0) this.bar++;
    }
    // tv murmur
    const m = Math.sin(c.currentTime * 7.3) * Math.sin(c.currentTime * 2.9) > 0.1 ? 0.02 : 0.004;
    this.tv.gain.setTargetAtTime(m, c.currentTime, 0.04);
  }
  nextTrack() {
    if (!this.playing) { this.playing = true; this.track = 0; }
    else if (this.track === TRACKS.length - 1) { this.playing = false; }
    else this.track++;
    this.step = 0; this.bar = 0;
    this.sfx('click');
    return this.playing ? TRACKS[this.track].name : null;
  }

  sfx(kind, arg) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + 0.01;
    if (kind === 'step') { this.burst(t, 180, arg ? 0.07 : 0.045, 0.07, this.master, 900 + Math.random() * 500); }
    else if (kind === 'click') { const g = c.createGain(); this.env(g, t, 0.002, 0.12, 0.08); g.connect(this.master); this.osc('square', 180, t, 0.1, g); this.burst(t, 2000, 0.06, 0.03, this.master); }
    else if (kind === 'ui') { const g = c.createGain(); this.env(g, t, 0.003, 0.05, 0.09); g.connect(this.master); this.osc('sine', arg || 880, t, 0.12, g); }
    else if (kind === 'voice') { const g = c.createGain(); this.env(g, t, 0.004, 0.035, 0.05); g.connect(this.master); const k = arg || 1, o = this.osc('square', (300 + Math.random() * 260) * k, t, 0.07, g); o.frequency.linearRampToValueAtTime((260 + Math.random() * 200) * k, t + 0.06); }
    else if (kind === 'shake') { for (let i = 0; i < 16; i++) this.burst(t + i * 0.16 + (i % 2) * 0.03, 2400, 0.12, 0.06, this.master, 9000); }
    else if (kind === 'pour') {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(2600, t + 1.1);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.1); g.gain.linearRampToValueAtTime(0.0001, t + 1.2);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 1.3);
    }
    else if (kind === 'clink') { for (const [f, p] of [[2140, 0.07], [3320, 0.05], [5230, 0.03]]) { const g = c.createGain(); this.env(g, t, 0.001, p, 0.7); g.connect(this.master); g.connect(this.reverb); this.osc('sine', f * (0.98 + Math.random() * 0.04), t, 0.8, g); } }
    else if (kind === 'sip') { this.burst(t, 500, 0.06, 0.22, this.master, 1800); }
    else if (kind === 'clunk') { const g = c.createGain(); this.env(g, t, 0.002, 0.3, 0.2); g.connect(this.master); const o = this.osc('sine', 110, t, 0.25, g); o.frequency.exponentialRampToValueAtTime(50, t + 0.2); this.burst(t, 800, 0.1, 0.05, this.master); }
    else if (kind === 'thunder') {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.4;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(60, t + 4);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55 * (arg || 1), t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
      s.connect(f); f.connect(g); g.connect(this.master); g.connect(this.reverb); s.start(t); s.stop(t + 5.2);
    }
  }
}
