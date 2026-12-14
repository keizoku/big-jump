'use strict';
// 効果音はすべてその場で合成する（音声ファイルなし）
const Sound = {
  ctx: null, muted: false,
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.5;
    const comp = c.createDynamicsCompressor();
    this.out.connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.Q.value = 0.7;
    this.windG = c.createGain(); this.windG.gain.value = 0;
    src.connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.out); src.start();
    this.chOsc = c.createOscillator(); this.chOsc.type = 'triangle';
    this.chG = c.createGain(); this.chG.gain.value = 0;
    this.chOsc.connect(this.chG); this.chG.connect(this.out); this.chOsc.start();
  },
  pause() { if (this.ctx) this.ctx.suspend(); },
  toggle() { this.muted = !this.muted; if (this.ctx) this.out.gain.value = this.muted ? 0 : 0.5; return this.muted; },
  update(speed, charge) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = clamp((speed - 8) / 70, 0, 1);
    this.windG.gain.setTargetAtTime(s * 0.55, t, 0.08);
    this.windF.frequency.setTargetAtTime(250 + s * 1300, t, 0.08);
    this.chG.gain.setTargetAtTime(charge > 0.1 ? 0.05 + charge * 0.06 : 0, t, 0.03);
    this.chOsc.frequency.setTargetAtTime(90 + charge * 330, t, 0.02);
  },
  burst(vol, f0, f1, len, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + len);
  },
  tone(vol, f0, f1, len, type = 'sine') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + len);
  },
  thud(p) { this.tone(0.3 + p * 0.9, 80 + p * 60, 30, 0.2 + p * 0.5); this.burst(0.15 + p * 0.7, 900, 70, 0.15 + p * 0.6, 'lowpass'); },
  whoosh(p) { this.burst(0.2 + p * 0.5, 350, 2200, 0.16 + p * 0.25); },
  ko(p) { this.thud(0.7 * p); this.tone(0.35 * p, 900, 120, 0.22, 'square'); this.burst(0.6 * p, 2600, 500, 0.12); },
  notes(list, vol, len, type = 'square') { list.forEach(([f, at]) => setTimeout(() => this.tone(vol, f, f, len, type), at * 1000)); },
  blade(p) { this.tone(0.14 * p, 2400, 3600, 0.3, 'sawtooth'); this.burst(0.35 * p, 5200, 2600, 0.25); },
  screech(p) { this.tone(0.2 * p, 1900, 310, 0.55, 'sawtooth'); this.tone(0.16 * p, 2030, 290, 0.6, 'square'); this.burst(0.25 * p, 4200, 700, 0.5); },
  roar() { this.tone(0.5, 95, 48, 1.1, 'sawtooth'); this.tone(0.3, 140, 60, 0.9, 'square'); this.burst(0.5, 700, 160, 1, 'lowpass'); },
  good() { this.notes([[784, 0], [1175, 0.09]], 0.1, 0.18); },
  levelUp() { this.notes([[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3]], 0.12, 0.3); },
  cell() { this.notes([[440, 0], [660, 0.06], [990, 0.12]], 0.12, 0.2, 'triangle'); },
  empty() { this.tone(0.2, 220, 140, 0.09, 'square'); },
  heal() { this.notes([[880, 0], [1320, 0.08]], 0.14, 0.25, 'sine'); },
  hurt() { this.thud(0.8); this.tone(0.25, 420, 110, 0.25, 'sawtooth'); },
  shot(p) { this.tone(0.2 * p, 900, 250, 0.18, 'square'); },
  clank() { this.tone(0.2, 1500, 700, 0.12, 'triangle'); this.burst(0.4, 3000, 900, 0.08); },
  beat() { this.tone(0.5, 70, 45, 0.12); setTimeout(() => this.tone(0.35, 62, 40, 0.14), 170); },
  over() { this.notes([[392, 0], [370, 0.22], [349, 0.44], [262, 0.7]], 0.14, 0.4, 'triangle'); },
  lock() { this.tone(0.05, 1200, 1500, 0.07, 'square'); },
  beam(c, len) {
    this.tone(0.3 + c * 0.2, 1500 - c * 500, 130, len + 0.15, 'sawtooth'); this.tone(0.4 + c * 0.4, 130, 45, len + 0.3);
    this.burst(0.5 + c * 0.4, 3200, 400, len + 0.25);
  },
  pop(p) { this.burst(0.5 * p, 1400, 300, 0.14); this.tone(0.2 * p, 260, 620, 0.1, 'triangle'); },
  twinkle(p) { [1760, 2637].forEach((f, i) => setTimeout(() => this.tone(0.16 * p, f, f * 1.01, 0.5), i * 90)); },
  step(p) { this.burst(0.05 + p * 0.1, 500, 120, 0.06, 'lowpass'); },
};
