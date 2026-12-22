'use strict';
// ボス戦の空気。大魔王が姿を変えるたびに空と光が暗くなり、最終形態では赤い空に稲妻が走る
const GLOOM = {                   // 空（地平線・中ほど・真上）、日なた、日かげ、雲の暗さ
  1: { sky: [[0.74, 0.60, 0.66], [0.42, 0.40, 0.60], [0.16, 0.18, 0.42]], lit: [0.88, 0.84, 0.94], shade: [0.46, 0.44, 0.68], dark: 0.5 },
  2: { sky: [[0.52, 0.28, 0.48], [0.24, 0.14, 0.38], [0.07, 0.04, 0.18]], lit: [0.68, 0.62, 0.88], shade: [0.36, 0.30, 0.56], dark: 0.85 },
  3: { sky: [[0.88, 0.26, 0.13], [0.46, 0.06, 0.09], [0.11, 0.01, 0.04]], lit: [0.94, 0.58, 0.54], shade: [0.42, 0.22, 0.34], dark: 1 },
};
const Mood = {
  sky: null, lit: null, shade: null, dark: 0, flash: 0, wait: 3, bolts: [],

  // いまの大魔王の姿（1〜3）。いなければ 0
  form() { const e = Boss.e; return e && e.demon && e.state !== 'dying' ? e.form || 1 : 0; },
  reset() { this.sky = null; this.flash = 0; this.bolts = []; this.wait = 3; },
  step(dt) {
    const S = SCENES[World.scene], f = this.form(), to = f ? GLOOM[f] : { ...S, dark: 0 };
    if (!this.sky) { this.sky = S.sky.map((c) => c.slice()); this.lit = S.lit.slice(); this.shade = S.shade.slice(); this.dark = 0; }
    const near = (a, b) => a.forEach((x, i) => { a[i] = damp(x, b[i], 1.1, dt); });
    this.sky.forEach((c, i) => near(c, to.sky[i])); near(this.lit, to.lit); near(this.shade, to.shade);
    this.dark = damp(this.dark, to.dark, 1.1, dt); this.flash = damp(this.flash, 0, 5, dt);
    for (const b of this.bolts) b.t += dt;
    this.bolts = this.bolts.filter((b) => b.t < 0.38);
    if (f > 1 && !Game.dead && (this.wait -= dt) <= 0) { this.wait = f === 3 ? 2.6 + Math.random() * 3 : 7 + Math.random() * 5; this.strike(); }
  },
  // 稲妻。飾りなので当たらない
  strike() {
    const P = Player, bird = View.bird, a = P.yaw + (Math.random() - 0.5) * (bird ? 6.28 : 1.6), r = bird ? 16 + Math.random() * 22 : 90 + Math.random() * 120;
    const x = P.p[0] - Math.sin(a) * r, z = P.p[2] - Math.cos(a) * r, y = World.floorBelow(x, 400, z), n = 9, top = bird ? 60 : 170, w = bird ? 1.6 : 9, pts = [];
    for (let i = 0; i <= n; i++) { const k = i && i < n ? w : 0; pts.push([x + (Math.random() - 0.5) * k * 2, y + top * (1 - i / n), z + (Math.random() - 0.5) * k * 2]); }
    this.bolts.push({ pts, t: 0, w: bird ? 0.12 : 0.7 });
    if (Game.effects) this.flash = 0.5;                // 間があくので、点滅にはならない
    if (bird) { Game.crack([x, y, z], 3); Game.dust([x, y, z], 8, 8, C.yellow); }
    setTimeout(() => { if (Game.running) { Sound.burst(0.5, 1800, 60, 1.1, 'lowpass'); Sound.tone(0.3, 90, 32, 1.2); } }, bird ? 60 : 350);
  },
  draw() {
    for (const b of this.bolts) if (b.t < 0.12 || b.t > 0.18) for (let i = 1; i < b.pts.length; i++) {
      const k = b.w * (1 - b.t * 1.8); Demon.ray(b.pts[i - 1], b.pts[i], k, C.white);
    }
  },
};

// ボスの音楽。その場で合成する、このゲームだけの曲。段階が上がるほど速く、音が増える
const SONG = {
  1: { bpm: 122, root: [0, 0, -4, -2], bass: 'x..x..x...x.x...', kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', lead: [[0, 12], [6, 15], [12, 14]] },
  2: { bpm: 144, root: [0, 3, -4, 1], bass: 'x.xxx.x.x.xxx.xx', kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', lead: [[0, 12], [3, 15], [6, 19], [10, 18], [12, 15]] },
  3: { bpm: 172, root: [0, 1, -2, 6], bass: 'xxxxxxxxxxxxxxxx', kick: 'x..xx...x..xx.x.', snare: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx', lead: [[0, 24], [2, 19], [4, 15], [6, 18], [8, 24], [10, 25], [12, 19], [14, 13]], choir: true },
};
const Music = {
  bus: null, n: 0, next: 0, stage: 0,

  want() {                                             // 0 なら鳴らさない
    if (Flight.now) return Game.dead || !Flight.now.foes.length ? 0 : Level.n > 3 ? 2 : 1;
    const e = Boss.e;
    if (!e || Game.dead || e.state === 'dying' || e.state === 'descend' || e.state === 'transform') return 0;
    return e.demon ? e.form || 1 : e.rage ? 2 : 1;
  },
  step() {
    const c = Sound.ctx; if (!c) return;
    if (!this.bus) { this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.connect(Sound.out); }
    const w = this.want(), t = c.currentTime;
    if (w !== this.stage) { this.stage = w; if (w) { this.n = 0; this.next = t + 0.06; } this.bus.gain.setTargetAtTime(w ? 0.62 : 0, t, w ? 0.05 : 0.25); }
    if (!w) return;
    if (this.next < t - 0.1) this.next = t + 0.02;     // 止まっていた分は飛ばす
    const S = SONG[w], d = 15 / S.bpm;
    while (this.next < t + 0.13) { this.play(S, this.n++, this.next, d); this.next += d; }
  },
  play(S, n, t, d) {
    const i = n % 16, bar = Math.floor(n / 16), root = S.root[bar % 4], hz = (k) => 55 * 2 ** ((root + k) / 12);
    if (S.bass[i] === 'x') this.note(t, hz(0), d * 0.9, 0.2, 'sawtooth', 520);
    if (S.kick[i] === 'x') this.note(t, 130, 0.16, 0.6, 'sine', 0, 42);
    if (S.snare[i] === 'x') this.hiss(t, 0.14, 0.26, 1700);
    if (S.hat[i] === 'x') this.hiss(t, 0.035, i % 4 ? 0.05 : 0.09, 7500);
    if (bar % 8 > 1) for (const [at, k] of S.lead) if (at === i) this.note(t, hz(k + 12), d * 1.8, 0.07, 'square', 2400);      // 最初の2小節は、低音と太鼓だけ
    if (S.choir && i === 0) for (const k of [12, 15, 19]) this.note(t, hz(k), d * 15, 0.045, 'sawtooth', 900);
  },
  note(t, f, len, vol, type, cut, to) {
    const c = Sound.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); l.connect(g); } else o.connect(g);
    g.connect(this.bus); o.start(t); o.stop(t + len + 0.02);
  },
  hiss(t, len, vol, f) {
    const c = Sound.ctx, s = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(); s.buffer = Sound.noise; h.type = 'highpass'; h.frequency.value = f;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(h); h.connect(g); g.connect(this.bus); s.start(t, Math.random()); s.stop(t + len);
  },
};
