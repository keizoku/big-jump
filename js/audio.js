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
    this.wet = c.createBiquadFilter(); this.wet.type = 'lowpass'; this.wet.frequency.value = 20000; this.wet.Q.value = 0.4;      // 水の中でこもらせる（js/sea.js）
    this.out.connect(this.wet); this.wet.connect(comp); comp.connect(c.destination);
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
  // 乗り物の音。やわらかい和音が鳴り続け、走るほど明るく開く。進んだ距離に合わせて、鈴のような音がぽつぽつ鳴る。
  // 音程は動かさず、どの音が重なっても濁らない5つの音だけを使う
  engine(kind, speed, turn = 0) {
    this.riding = !!kind;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, c = this.ctx, k = clamp(speed / 60, 0, 1);
    if (!this.pads) {
      const pad = (freqs) => {
        const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 0.3; f.connect(g); g.connect(this.out);
        const top = c.createGain(); top.gain.value = 0; top.connect(f);                                  // 速い時だけ重なる高い音
        freqs.forEach(([hz, vol, high]) => { for (const d of [-0.13, 0.13]) { const o = c.createOscillator(), v = c.createGain(); o.type = 'triangle'; o.frequency.value = hz + d; v.gain.value = vol; o.connect(v); v.connect(high ? top : f); o.start(); } });
        return { g, f, top };
      };
      this.pads = { bike: pad([[110, 0.5], [164.81, 0.34], [220, 0.3], [277.18, 0.16], [329.63, 0.16, 1], [493.88, 0.1, 1]]), board: pad([[220, 0.36], [329.63, 0.26], [369.99, 0.12], [554.37, 0.1, 1], [659.26, 0.08, 1]]) };
      this.bellAt = 0; this.bellN = 4; this.went = 0; this.lastT = t;
    }
    for (const name in this.pads) {
      const p = this.pads[name], on = name === kind;
      p.g.gain.setTargetAtTime(on ? (name === 'bike' ? 0.028 + 0.03 * k : 0.024 + 0.034 * k) : 0, t, on ? 0.35 : 0.25);
      p.f.frequency.setTargetAtTime(420 + 1500 * k - turn * 200, t, 0.4); p.top.gain.setTargetAtTime(clamp(k * 1.6 - 0.3, 0, 1), t, 0.5);
    }
    this.went += speed * Math.min(0.1, t - this.lastT); this.lastT = t;
    if (kind && speed > 6 && this.went > (kind === 'bike' ? 24 : 13)) {
      this.went = 0; this.bellN = clamp(this.bellN + [-2, -1, 1, 1, 2][Math.floor(Math.random() * 5)], 0, 9);
      this.bell([440, 493.88, 554.37, 659.26, 739.99, 880, 987.77, 1108.73, 1318.51, 1479.98][this.bellN] * (kind === 'bike' ? 0.5 : 1), 0.035 + 0.02 * k, 1.1);
    }
  },
  bell(f, vol, len, wait = 0) {                          // 角のない、鈴のような音
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + wait;
    for (const [r, v, l] of [[1, 1, len], [2, 0.22, len * 0.5]]) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * r;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.015); g.gain.setTargetAtTime(0, t + 0.015, l / 4);
      o.connect(g); g.connect(this.out); o.start(t); o.stop(t + l * 1.6);
    }
  },
  mount(kind) { if (kind !== 'rhino') (kind === 'bike' ? [220, 329.63, 440, 554.37, 659.26] : kind ? [440, 659.26, 880] : [659.26, 440]).forEach((f, i) => this.bell(f, 0.1, 1, i * 0.08)); },
  pause() { if (this.ctx) this.ctx.suspend(); },
  toggle() { this.muted = !this.muted; if (this.ctx) this.out.gain.value = this.muted ? 0 : 0.5; return this.muted; },
  update(speed, charge) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = clamp((speed - 8) / 70, 0, 1);
    const soft = this.riding && Player.grounded;        // 乗り物で走っている間は、風の音をごく小さく
    this.windG.gain.setTargetAtTime(s * (soft ? 0.09 : 0.55), t, 0.15);
    this.windF.frequency.setTargetAtTime(soft ? 220 + s * 260 : 250 + s * 1300, t, 0.15);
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
  raptor(p) { this.tone(0.16 * p, 1300, 2100, 0.09, 'sawtooth'); setTimeout(() => { this.tone(0.2 * p, 2300, 900, 0.22, 'sawtooth'); this.burst(0.16 * p, 3800, 1500, 0.2); }, 80); },
  rex(p) { this.tone(0.5 * p, 170, 55, 1.2, 'sawtooth'); this.tone(0.4 * p, 118, 38, 1.4, 'sawtooth'); this.tone(0.14 * p, 620, 190, 0.8, 'square'); this.burst(0.8 * p, 1100, 180, 1.2, 'lowpass'); },
  howl(p) { this.tone(0.16 * p, 290, 560, 0.45, 'triangle'); setTimeout(() => this.tone(0.2 * p, 560, 500, 0.8, 'triangle'), 380); setTimeout(() => this.tone(0.14 * p, 500, 300, 0.6, 'triangle'), 1080); },
  bark(p) { this.tone(0.3 * p, 520, 170, 0.11, 'sawtooth'); this.burst(0.3 * p, 1500, 500, 0.1); },
  mantis(p) { for (let i = 0; i < 6; i++) setTimeout(() => { this.tone(0.12 * p, 2300 + Math.random() * 600, 1500, 0.05, 'square'); this.burst(0.15 * p, 4200, 2400, 0.04); }, i * 55); this.tone(0.14 * p, 900, 2600, 0.35, 'sawtooth'); },
  rhino(p) { this.burst(0.5 * p, 900, 220, 0.28, 'lowpass'); this.tone(0.22 * p, 130, 75, 0.4, 'sawtooth'); setTimeout(() => { this.burst(0.6 * p, 1300, 260, 0.4, 'lowpass'); this.tone(0.2 * p, 210, 90, 0.45, 'sawtooth'); }, 300); },
  growl(p) { for (let i = 0; i < 4; i++) setTimeout(() => this.tone(0.2 * p, 95 + i * 6, 70, 0.1, 'sawtooth'), i * 75); },
  splash(p) { this.burst(0.5 * p, 2600, 350, 0.45, 'lowpass'); this.burst(0.2 * p, 5200, 1800, 0.25); },
  explode(p) { this.tone(0.9 * p, 150, 24, 0.9); this.burst(1.1 * p, 2600, 60, 0.9, 'lowpass'); this.burst(0.5 * p, 5000, 900, 0.12); },
  crumble(p) { this.burst(0.6 * p, 1500, 120, 0.5, 'lowpass'); for (let i = 0; i < 5; i++) setTimeout(() => this.burst((0.3 + Math.random() * 0.25) * p, 900 + Math.random() * 900, 140, 0.12, 'lowpass'), 90 + i * 85 + Math.random() * 50); },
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
  // ボスが倒れる時。低いうなりが、崩れる地響きに変わる。over（自分がやられた時のメロディー）とは別の音にする
  fell() {
    this.tone(0.5, 125, 30, 1.7, 'sawtooth'); this.tone(0.35, 88, 24, 1.9, 'sawtooth'); this.burst(0.7, 1100, 70, 1.7, 'lowpass');
    [0.35, 0.75, 1.15].forEach((at, i) => setTimeout(() => this.burst(0.45 + i * 0.12, 700, 60, 0.5, 'lowpass'), at * 1000));
  },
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
