'use strict';
// 森の疾走。空中バイク（スピーダー）で巨木の間を駆け抜け、追っ手を振り切って倒す。レベルの数字は「第何波」にあたる。
//   いつも前へ走り続ける。左右で曲がり、上下で高さを変える。木をぎりぎりでかわすと得点
//   敵は後ろから撃ち、横に並んで体当たりしてくる。こちらから体当たりすると、木にぶつけて倒せる
//   急ブレーキで、後ろの敵を前へ行かせる
// 描くのは js/grove.js。宇宙と同じように、Game.update と Game.draw の代わりにここの update と draw が動く。
const RIDER = {
  cruise: 46, boost: 74, brake: 13,      // 速さ m/s
  yaw: 1.05, turn: 1.7,                  // キーで狙いを動かす速さと、機体が曲がる速さの上限（ラジアン/秒）
  low: 1.15, high: 6.5,                  // 飛べる高さ m
  fire: 0.11, bolt: 260, range: 210, heat: 3, cool: 30, regen: 32,
  assist: 0.10, assistTouch: 0.17,       // 狙いが自動で合う角度
  stop: 0.75, stopWait: 2.4,             // 急ブレーキの長さと、次にできるまで（秒）
};
SCENES.speeder = { name: '森の疾走', id: 7, sky: [[0.5, 0.6, 0.5], [0.5, 0.6, 0.5], [0.5, 0.6, 0.5]], lit: [1, 1, 1], shade: [0.5, 0.5, 0.5], fog: 3200 };
// 2点をつなぐ丸い棒。腕や足、パイプに使う
Shape.prototype.tube = function (a, b, r0, r1, col, mat, seg = 12, ends = 0.35) {
  const d = V.norm(b.map((x, i) => x - a[i])), u = V.norm(V.cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = V.cross(d, u), l = V.len(b.map((x, i) => x - a[i]));
  return this.hull([[-ends * r0, 0.55 * r0], [0, r0], [l * 0.5, (r0 + r1) / 2], [l, r1], [l + ends * r1, 0.55 * r1]].map(([t, r]) => Array.from({ length: seg }, (_, i) => { const q = i / seg * Math.PI * 2, c = Math.cos(q) * r, s = Math.sin(q) * r; return [0, 1, 2].map((k) => a[k] + d[k] * t + u[k] * c + w[k] * s); })), col, mat, false);
};
const makeBike = (foe) => () => {
  const S = new Shape(), R = makeRng(foe ? 8 : 4), A = foe ? [0.085, 0.09, 0.10] : [0.055, 0.17, 0.155], B = foe ? [0.34, 0.03, 0.05] : [0.62, 0.23, 0.035], G = foe ? [1.0, 0.16, 0.06] : [0.25, 0.8, 1.0], P = [0.42, 0.08, 0];
  S.loft(foe ? [[-2.0, 0.05, 0.10, 0.02], [-1.7, 0.13, 0.19, 0], [-1.0, 0.22, 0.22], [-0.2, 0.23, 0.20], [0.6, 0.21, 0.17], [1.2, 0.25, 0.20], [1.5, 0.19, 0.15]] : [[-2.15, 0.03, 0.03, -0.04], [-1.95, 0.12, 0.08, -0.03], [-1.3, 0.21, 0.16, 0], [-0.4, 0.24, 0.20, 0.02], [0.5, 0.21, 0.17, 0.02], [1.15, 0.25, 0.20, 0.04], [1.5, 0.19, 0.15, 0.04]], A, P, 22, 2.6);
  S.box(0, 0.19, -0.95, 0.085, 0.035, 0.62, B, P); S.box(0, 0.24, 0.42, 0.155, 0.055, 0.52, [0.045, 0.032, 0.025], [0.8, 0, 0]); S.box(0, 0.30, 0.98, 0.14, 0.09, 0.14, [0.045, 0.032, 0.025], [0.8, 0, 0]);
  S.loft([[-0.78, 0.17, 0.02, 0.21], [-0.62, 0.15, 0.09, 0.28], [-0.50, 0.12, 0.13, 0.34]], [0.02, 0.025, 0.03], LENS, 16);
  S.both((s) => {
    S.loft([[-1.05, 0.05, 0.04, -0.2, s * 0.5], [-0.85, 0.12, 0.10, -0.2, s * 0.5], [0.2, 0.15, 0.12, -0.2, s * 0.52], [1.0, 0.13, 0.11, -0.18, s * 0.52], [1.3, 0.09, 0.08, -0.18, s * 0.52]], A, P, 18, 2.8); S.box(s * 0.51, -0.09, 0.0, 0.05, 0.03, 0.7, B, P); S.box(s * 0.51, -0.325, 0.05, 0.075, 0.012, 0.75, G, LAMP(1));
    for (const z of [-0.5, 0.5]) S.tube([s * 0.14, -0.04, z], [s * 0.44, -0.17, z + 0.06], 0.045, 0.035, STEEL, METAL, 10); S.loft([[1.28, 0.075, 0.065, -0.18, s * 0.52], [1.32, 0.07, 0.06, -0.18, s * 0.52]], G, LAMP(1), 12);
    if (foe) S.hull([[-1.5, 0.05, 0.5, 0.05], [-2.55, 0.42, 0.10, 0.015]].map(([z, y, l, t]) => [[s * 0.12 + s * (-1.5 - z) * 0.18, y + l * 0.3, z], [s * (0.12 + t) + s * (-1.5 - z) * 0.18, y, z + 0.05], [s * 0.12 + s * (-1.5 - z) * 0.18, y - l * 0.3, z]]), B, P); else S.wing(s * 0.14, s * 0.58, 0.62, 0.26, 0.035, 0.015, -1.35, -1.12, B, P);
    S.tube([s * 0.05, 0.24, -0.62], [s * 0.36, 0.36, -0.60], 0.022, 0.020, STEEL, METAL, 10); S.tube([s * 0.27, 0.345, -0.60], [s * 0.38, 0.365, -0.58], 0.032, 0.030, [0.03, 0.03, 0.03], [0.9, 0, 0], 10); S.tube([s * 0.17, 0.02, 0.75], [s * 0.22, 0.06, 1.75], 0.055, 0.062, STEEL, METAL, 14); S.tube([s * 0.15, -0.18, -0.2], [s * 0.36, -0.22, -0.1], 0.02, 0.02, STEEL, METAL, 8); S.box(s * 0.38, -0.2, 0.32, 0.06, 0.016, 0.10, STEEL, DULL);
    for (let i = 0; i < 9; i++) S.box(s * (0.10 + R() * 0.13), -0.10 + R() * 0.2, 0.7 + R() * 0.7, 0.02 + R() * 0.035, 0.02 + R() * 0.03, 0.03 + R() * 0.08, R() < 0.5 ? STEEL : GUNMETAL, DULL);
  });
  for (let i = 0; i < 5; i++) S.loft([[1.18 + i * 0.075, 0.205 - i * 0.004, 0.165, 0.04], [1.215 + i * 0.075, 0.205 - i * 0.004, 0.165, 0.04]], STEEL, METAL, 18); S.loft([[1.55, 0.14, 0.11, 0.04], [1.6, 0.13, 0.10, 0.04]], G, LAMP(1), 16); S.tube([0, -0.17, -0.9], [0, -0.17, -1.95], 0.035, 0.026, GUNMETAL, METAL, 12); S.box(0, -0.16, -0.75, 0.07, 0.06, 0.22, GUNMETAL, DULL); S.loft([[-2.0, 0.045, 0.03, 0.03], [-1.96, 0.05, 0.035, 0.03]], [1.0, 0.95, 0.8], LAMP(foe ? 0 : 1), 12);
  return S;
};
const makeRider = (foe) => () => {      // 前かがみの乗り手
  const S = new Shape(), J = foe ? [0.045, 0.047, 0.055] : [0.20, 0.105, 0.045], T = foe ? [0.03, 0.03, 0.035] : [0.055, 0.065, 0.075], H = foe ? [0.07, 0.072, 0.085] : [0.50, 0.035, 0.025], C = foe ? [0.35, 0.3, 0] : [0.85, 0, 0], K = [0.022, 0.02, 0.018];
  S.tube([0, 0.40, 0.42], [0, 0.60, 0.14], 0.155, 0.17, J, C, 18); S.tube([0, 0.58, 0.16], [0, 0.80, -0.10], 0.17, 0.175, J, C, 18); S.tube([0, 0.84, -0.12], [0, 0.93, -0.20], 0.07, 0.065, K, C, 12); S.box(0, 0.44, 0.38, 0.165, 0.045, 0.12, K, C);
  const at = (y, z) => [y + 1.02, z - 0.27]; S.loft([[-0.19, 0.03, 0.05], [-0.165, 0.09, 0.105], [-0.09, 0.142, 0.155], [0.0, 0.158, 0.172], [0.09, 0.145, 0.16], [0.15, 0.10, 0.115], [0.18, 0.03, 0.04]].map(([z, w, h]) => [z - 0.27, w, h, 1.02]), H, [0.3, 0.1, 0], 24); S.loft([[-0.200, 0.05, 0.025, -0.005], [-0.165, 0.105, 0.055, 0.0], [-0.09, 0.150, 0.062, 0.005], [-0.03, 0.160, 0.050, 0.01]].map(([z, w, h, y]) => [z - 0.27, w, h, at(y, 0)[0]]), foe ? [1.0, 0.07, 0.03] : [0.012, 0.015, 0.02], foe ? LAMP(1.6) : LENS, 22, 2.6); S.box(0, 1.17, -0.25, 0.028, 0.022, 0.13, foe ? [0.34, 0.03, 0.05] : [0.75, 0.70, 0.6], [0.4, 0, 0]);
  S.both((s) => {
    S.tube([s * 0.19, 0.80, -0.06], [s * 0.33, 0.56, -0.24], 0.075, 0.058, J, C, 12); S.tube([s * 0.33, 0.56, -0.24], [s * 0.32, 0.40, -0.54], 0.058, 0.044, J, C, 12); S.tube([s * 0.32, 0.395, -0.54], [s * 0.32, 0.37, -0.63], 0.052, 0.045, K, C, 10);
    S.tube([s * 0.11, 0.38, 0.40], [s * 0.27, 0.26, -0.06], 0.105, 0.080, T, C, 14); S.tube([s * 0.27, 0.26, -0.06], [s * 0.31, -0.10, 0.26], 0.078, 0.058, T, C, 12); S.tube([s * 0.30, 0.02, 0.17], [s * 0.32, -0.12, 0.29], 0.072, 0.066, K, C, 12); S.tube([s * 0.32, -0.15, 0.32], [s * 0.33, -0.18, 0.14], 0.055, 0.045, K, C, 10); if (foe) S.box(s * 0.21, 0.86, -0.03, 0.075, 0.03, 0.09, [0.34, 0.03, 0.05], [0.4, 0.1, 0]);
  });
  if (!foe) { S.box(0, 0.68, 0.24, 0.12, 0.13, 0.055, [0.10, 0.09, 0.055], [0.9, 0, 0]); }
  return S;
};
const BIKES = { bike: makeBike(false), rider: makeRider(false), foeBike: makeBike(true), foeRider: makeRider(true) };

const Speeder = {
  on: () => World.scene === 'speeder',
  cockpit: false, yaw: 0, roll: 0, spin: 0, speed: 46, energy: 100, score: 0, foes: [], bolts: [], bits: [], booms: [], motes: [],
  reset(keep) {
    Object.assign(Player, { p: [0, landAt(0, 0) + 1.6, 0], v: [0, 0, -RIDER.cruise], yaw: 0, pitch: 0 });
    Object.assign(this, { yaw: 0, roll: 0, spin: 0, nose: 0, speed: 20, slide: 0, energy: 100, cool: 0, side: 1, stopT: -9, stopCool: 0, burst: 0, target: null, wait: 2.2, tip: 0, cam: null, clear: 0, foes: [], bolts: [], bits: [], booms: [], combo: 0, comboT: 0, tail: null, alarm: 0, dist: 0, lift: 1.7, near: new Map(), hurtT: 0, run: 0, drawn: null });
    if (!keep) { this.score = 0; this.far = 0; Enemies.kills = 0; Grove.seed = 7; } Grove.last = null; Grove.trees.clear(); Grove.was = null;
    this.motes = Array.from({ length: 90 }, () => [0, 1, 2].map(() => (Math.random() - 0.5) * 44)); this.begin();
  },
  begin() { this.queue = this.left = Math.min(14, 2 + Level.n); },
  dir(yaw = this.yaw, pitch = 0) { const c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; },
  flip() { this.cockpit = !this.cockpit; this.cam = null; store.set('handle', this.cockpit ? '1' : '0'); $('eye').textContent = this.cockpit ? 'うしろ' : '乗り手'; },
  stopping() { return this.stopT >= 0; },

  update(dt) {
    const G = Game, k = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
    const ctl = { x: clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + Touch.r, -1, 1), y: clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + Touch.f, -1, 1), fire: keys.has('Mouse') || keys.has('KeyE') || Touch.beam, boost: k('ShiftLeft', 'ShiftRight') };
    if (input.dashPressed) this.burst = Math.max(this.burst, 1.6);
    if (input.jumpPressed && !G.dead && this.stopCool <= 0) { this.stopT = 0; this.stopCool = RIDER.stop + RIDER.stopWait; this.burst = 0; Sound.whoosh(1); Sound.tone(0.14, 520, 90, 0.5, 'sawtooth'); for (const e of this.foes) if (e.role === 'tail' || e.role === 'side') { e.over = 1.5; e.role = 'lead'; e.t = 0; } }
    input.jumpPressed = input.dashPressed = input.hitPressed = input.beamPressed = input.saberPressed = false;
    if (G.dead) { G.deadT += dt; ctl.x = ctl.y = 0; ctl.fire = false; if (G.deadT > 2.1) { gameOver(); return; } }
    G.stop -= dt; dt = Math.min(dt, 0.1) * (G.dead ? 0.5 : G.stop > 0 && G.effects ? 0.2 : 1);
    const n = Math.max(1, Math.ceil(dt * 60 - 0.01)); for (let i = 0; i < n; i++) this.step(dt / n, ctl);
    G.shake = Math.max(0, G.shake - dt * 1.8); G.inv -= dt; G.beatT = G.hp > 0 && G.hp <= 30 ? (G.beatT || 0) - dt : 0; if (G.beatT < 0) { G.beatT = 1; Sound.beat(); }
    Sound.engine(null, 0); Sound.update(this.speed * 0.9, G.dead ? 0 : 0.12 + clamp(this.speed / 90, 0, 1) * 0.42); Music.step();
  },

  step(dt, c) {
    const P = Player, S = RIDER, G = Game; G.time += dt; this.tip += dt; this.hurtT -= dt;
    // 狙い（P.yaw）を左右に動かし、機体がそれを追う。押すのをやめると、まっすぐに戻る
    P.yaw -= c.x * S.yaw * dt * (1 + (this.stopping() ? 0.7 : 0)); P.yaw = clamp(P.yaw, this.yaw - 0.55, this.yaw + 0.55);
    P.pitch = clamp(P.pitch + c.y * 1.9 * dt, -0.5, 0.75); if (!c.y) P.pitch = damp(P.pitch, 0, 1.6, dt);
    const m = S.turn * dt, dy = clamp((P.yaw - this.yaw) * (1 - Math.exp(-5.5 * dt)), -m, m); this.yaw += dy; this.spin = damp(this.spin, dy / dt, 9, dt); this.roll = damp(this.roll, clamp(this.spin * 0.85 - this.slide * 0.04, -0.95, 0.95), 8, dt);
    this.burst -= dt; this.stopCool -= dt; if (this.stopT >= 0) { this.stopT += dt; if (this.stopT > S.stop) this.stopT = -9; }
    const fast = (c.boost || this.burst > 0) && !this.stopping() && !G.dead; this.fast = fast; this.speed = damp(this.speed, G.dead ? 0 : this.stopping() ? S.brake : fast ? S.boost : S.cruise + Math.min(8, Level.n), G.dead ? 1.6 : this.stopping() ? 5 : fast ? 2.2 : 1.5, dt);
    const f = this.dir(), r = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)]; this.slide = damp(this.slide, 0, 3.2, dt);
    // ぶつかりそうな木を、少しだけ自動でよける
    let nudge = 0; Grove.around(P.p[0], P.p[2], 34, (t) => { const x = t.x - P.p[0], z = t.z - P.p[2], ah = x * f[0] + z * f[2], sd = x * r[0] + z * r[2], gap = Math.abs(sd) - t.r; if (ah > 0 && ah < this.speed * 0.55 && gap < 1.25) nudge -= Math.sign(sd || 1) * (1.25 - gap) * 5.5 * (1 - ah / (this.speed * 0.55)); }); if (G.dead) nudge = 0;
    const side = this.slide + clamp(nudge, -7, 7); P.v = f.map((x, i) => x * this.speed + r[i] * side); P.p[0] += P.v[0] * dt; P.p[2] += P.v[2] * dt; this.dist += this.speed * dt; this.far = (this.far || 0) + this.speed * dt;
    // 高さ。地面の起伏に沿い、上下で変えられる
    const ahead = landAt(P.p[0] + f[0] * 6, P.p[2] + f[2] * 6), base = landAt(P.p[0], P.p[2]), want = G.dead ? 0.35 : clamp(1.7 + (P.pitch > 0 ? P.pitch * 7.2 : P.pitch * 1.3), S.low, S.high), was = P.p[1]; this.lift = damp(this.lift, want, G.dead ? 2 : 4.2, dt); P.p[1] = damp(P.p[1], Math.max(base, (base + ahead) / 2) + this.lift, 9, dt); P.p[1] = Math.max(P.p[1], base + 0.3); P.v[1] = (P.p[1] - was) / dt; this.nose = damp(this.nose, clamp(P.v[1] / Math.max(this.speed, 15) * 1.1 + (this.stopping() ? 0.30 : fast ? -0.05 : 0), -0.4, 0.5), 7, dt);
    // 木と倒木
    Grove.around(P.p[0], P.p[2], 8, (t) => {
      const x = P.p[0] - t.x, z = P.p[2] - t.z, l = Math.hypot(x, z), R = t.r * (this.lift < 1.6 ? 1.15 : 1.04) + 0.45, id = t.x + t.z * 7;
      if (l < R) { const nx = x / (l || 1), nz = z / (l || 1), hit = -(f[0] * nx + f[2] * nz); P.p[0] = t.x + nx * (R + 0.05); P.p[2] = t.z + nz * (R + 0.05); this.slide = clamp((nx * r[0] + nz * r[2] || 0.5) * 13, -13, 13); if (this.hurtT <= 0) { const head = hit > 0.72; this.hurt(head ? 34 : 13, P.p); this.hurtT = 0.5; this.speed *= head ? 0.25 : 0.7; if (head) { const s = Math.sign(nx * r[0] + nz * r[2]) || 1; this.yaw -= s * 0.5; P.yaw = this.yaw; } this.chips([t.x + nx * t.r, P.p[1], t.z + nz * t.r], head ? 26 : 12); Sound.thud(head ? 1 : 0.6); } this.near.set(id, 9); }
      else if (l < R + 1.15 && this.speed > 38 && !this.near.has(id) && Math.abs(x * f[0] + z * f[2]) < 1.2 && !G.dead) { this.near.set(id, 3); this.run++; const pt = 20 * Math.min(10, this.run); this.score += pt; this.runT = 4; Sound.whoosh(0.7); if (this.run % 5 === 0) G.sfx('すり抜け ' + this.run + '連続', 1); }
    });
    for (const [id, t] of this.near) t <= 0 ? this.near.delete(id) : this.near.set(id, t - dt); this.runT = (this.runT || 0) - dt; if (this.runT <= 0) this.run = 0;
    Grove.logs(P.p[0], P.p[2], 22, (g) => { const ax = Math.cos(g.a), az = -Math.sin(g.a), x = P.p[0] - g.x, z = P.p[2] - g.z, along = x * ax + z * az, off = Math.abs(x * az - z * ax); if (Math.abs(along) > g.l + 0.4 || off > g.r + 0.7 || Math.abs(P.p[1] - g.y) > g.r + 0.45) return; if (this.hurtT <= 0) { this.hurt(10, P.p); this.hurtT = 0.7; this.speed *= 0.7; this.chips(P.p, 14); Sound.thud(0.8); } if (g.high) { P.pitch = -0.3; this.lift = Math.min(this.lift, g.y - g.r - base - 0.6); } else { P.pitch = 0.45; this.lift = Math.max(this.lift, g.y + g.r + 0.6 - base); } P.p[1] = base + this.lift; });

    this.aim(); this.cool -= dt; this.energy = Math.min(100, this.energy + (c.fire ? S.cool * 0.35 : S.regen) * dt);
    if (c.fire && this.cool <= 0 && !G.dead) { if (this.energy > S.heat) this.shoot(); else { this.cool = 0.5; Sound.empty(); } }
    for (const e of this.foes) this.think(e, dt); this.fly(dt); this.foes = this.foes.filter((e) => e.hp > 0);
    for (const b of this.bits) { b.t += dt; b.v[1] -= 14 * dt; for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt; } this.bits = this.bits.filter((b) => b.t < b.life).slice(-300); for (const b of this.booms) b.t += dt; this.booms = this.booms.filter((b) => b.t < b.life);
    if (G.dead) return;
    this.comboT -= dt; this.wait -= dt;
    if (this.queue > 0 && this.wait <= 0 && this.foes.length < Math.min(5, 1 + Math.ceil(Level.n / 2))) { this.queue--; this.wait = 1.6; this.send(); }
    if (!this.queue && !this.foes.length && this.left <= 0 && !this.clear) { this.clear = 2.6; G.heal(30); Sound.heal(); G.banner(`第${Level.n}波 突破!!`, `得点 ${this.score} ・ ここまで ${(this.far / 1000).toFixed(1)}km`); }
    if (this.clear > 0 && (this.clear -= dt) <= 0) { this.clear = 0; Level.set(Level.n + 1); this.begin(); this.wait = 1.2; G.banner(`第${Level.n}波`, '新しい追っ手だ！'); }
    this.tail = this.foes.find((e) => e.role === 'tail' && !e.over && V.len(e.p.map((x, i) => x - P.p[i])) < 45) || null; this.alarm -= dt; if (this.tail && this.alarm <= 0) { this.alarm = 0.9; Sound.tone(0.14, 1250, 820, 0.12, 'square'); }
  },

  aim() {
    const P = Player.p, d = this.dir(Player.yaw); let best = null, m = Touch.on ? RIDER.assistTouch : RIDER.assist;
    for (const e of this.foes) { const w = e.p.map((x, i) => x - P[i]), l = V.len(w), a = Math.acos(clamp((w[0] * d[0] + w[2] * d[2]) / (Math.hypot(w[0], w[2]) || 1), -1, 1)) - Math.atan(1.3 / l) - (e === this.target ? 0.03 : 0); if (l < RIDER.range && l > 3 && a < m) { m = a; best = e; } } this.target = best;
  },
  shoot() {
    const P = Player.p, S = RIDER, T = this.target, d0 = this.dir(Player.yaw), o = P.map((x, i) => x + this.dir()[i] * 2 + (i === 1 ? -0.1 : 0)); this.cool = S.fire; this.energy -= S.heat; this.side = -this.side; let to = P.map((x, i) => x + d0[i] * 120 + (i === 1 ? -0.4 : 0));
    if (T) { const t = V.len(T.p.map((x, i) => x - P[i])) / S.bolt; to = T.p.map((x, i) => x + (T.v[i] - Player.v[i] * 0) * t * 0.85 + (i === 1 ? 0.3 : 0)); }
    const d = V.norm(to.map((x, i) => x - o[i])); this.bolts.push({ p: o, v: d.map((x) => x * S.bolt), t: 0, life: S.range / S.bolt, mine: true }); Sound.tone(0.075, 1300, 230, 0.11, 'square'); Sound.burst(0.1, 3000, 800, 0.06);
  },

  // ---- 追っ手 ----
  send() { const P = Player.p, b = this.dir(this.yaw + (Math.random() - 0.5) * 0.7), n = Level.n, front = Math.random() < 0.3, d = front ? 95 : -46, hp = 3 + Math.floor(n / 4), p = [P[0] + b[0] * d, 0, P[2] + b[2] * d]; p[1] = landAt(p[0], p[2]) + 1.7; this.foes.push({ p, v: [0, 0, 0], yaw: this.yaw, roll: 0, r: 1.5, hp, max: hp, role: front ? 'lead' : this.tip > 7 && !this.foes.some((o) => o.role === 'tail') && Math.random() < 0.65 ? 'tail' : Math.random() < 0.5 ? 'side' : 'lead', t: 0, lat: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 7), off: 34 + Math.random() * 22, cool: 1.5 + Math.random(), shots: 0, flash: 0, wild: 0, over: 0, seed: Math.random() * 9, lift: 1.6 + Math.random(), speed: this.speed, nudge: 0 }); if (!front) Sound.whoosh(0.8); },
  think(e, dt) {
    const P = Player, f = this.dir(), r = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)], w = e.p.map((x, i) => x - P.p[i]), ah = w[0] * f[0] + w[2] * f[2], sd = w[0] * r[0] + w[2] * r[2], n = Level.n; e.t += dt; e.cool -= dt; e.flash -= dt; e.over = Math.max(0, e.over - dt);
    if (e.t > 6 + e.seed * 0.4 && !e.wild && !Game.dead) { const t = Math.random(), busy = this.foes.some((o) => o !== e && o.role === 'tail'); e.role = e.role === 'lead' ? (!busy && t < 0.5 && this.tip > 7 ? 'tail' : t < 0.8 ? 'side' : 'lead') : 'lead'; e.t = 0; e.lat = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 8); e.off = 26 + Math.random() * 26; }
    const goal = e.role === 'tail' ? [-15, Math.sin(e.t * 1.3 + e.seed) * 3] : e.role === 'side' ? [2.5, Math.sign(e.lat) * (e.t < 2.2 ? 7 : 0.6)] : [e.off, e.lat + Math.sin(e.t * 1.1 + e.seed) * 5];
    e.speed = damp(e.speed, e.over ? 56 : Game.dead ? 50 : e.wild ? 42 : clamp(this.speed + clamp((goal[0] - ah) * 1.1, -26, 34), 8, 105), 4, dt);
    let want = this.yaw - clamp((goal[1] - sd) * 0.05, -0.42, 0.42);
    const F = this.dir(e.yaw), Rr = [Math.cos(e.yaw), 0, -Math.sin(e.yaw)]; let dodge = 0;
    if (!e.wild) Grove.around(e.p[0] + F[0] * 18, e.p[2] + F[2] * 18, 26, (t) => { const x = t.x - e.p[0], z = t.z - e.p[2], a = x * F[0] + z * F[2], s = x * Rr[0] + z * Rr[2], gap = t.r * 1.1 + 2.1 - Math.abs(s); if (a > 0 && a < 44 && gap > 0) dodge += Math.sign(s || 1) * gap * 0.42 * (1.15 - a / 44); });
    if (e.wild) { e.wild -= dt; want = e.yaw - e.push * 1.6; if (e.wild <= 0) { e.wild = 0; e.t = 0; e.role = 'lead'; } } want += clamp(dodge, -0.8, 0.8);
    const dy = clamp((want - e.yaw) * (1 - Math.exp(-6 * dt)), -2.2 * dt, 2.2 * dt); e.yaw += dy; e.roll = damp(e.roll, clamp(dy / dt * 0.7 + (e.wild ? Math.sin(e.t * 20) * 0.5 : 0), -1, 1), 7, dt); e.nudge = damp(e.nudge, 0, 2.5, dt);
    e.v = [F[0] * e.speed + Rr[0] * e.nudge, 0, F[2] * e.speed + Rr[2] * e.nudge]; e.p[0] += e.v[0] * dt; e.p[2] += e.v[2] * dt; let lift = e.lift; Grove.logs(e.p[0] + F[0] * 14, e.p[2] + F[2] * 14, 24, (g) => { if (!g.high) lift = Math.max(lift, 2.9); }); e.up = damp(e.up ?? lift, lift, 4, dt); const y = landAt(e.p[0], e.p[2]) + e.up + Math.sin(e.t * 2 + e.seed) * 0.15; e.v[1] = clamp((y - e.p[1]) / dt, -12, 12); e.p[1] = damp(e.p[1], y, 10, dt);
    Grove.around(e.p[0], e.p[2], 7, (t) => { const x = e.p[0] - t.x, z = e.p[2] - t.z, l = Math.hypot(x, z), R = t.r + 0.55; if (l >= R || e.hp <= 0) return; const inFront = ah > -6 && Math.abs(ah) < 120; if (e.wild || (inFront && Math.random() < 0.22)) { this.chips(e.p, 16); if (!e.wild) Game.sfx('木に激突', 1); this.down(e, e.wild ? 300 : 100); return; } e.p[0] = t.x + x / l * R; e.p[2] = t.z + z / l * R; e.nudge = Math.sign(x * Rr[0] + z * Rr[2]) * 6; });
    if (e.hp <= 0) return;
    // 体当たり。こちらから寄せると、相手だけがはじかれる
    if (Math.abs(ah) < 2.6 && Math.abs(sd) < 1.55 && Math.abs(w[1]) < 1.7 && !e.wild && !Game.dead) { const s = Math.sign(sd) || 1, mine = -this.spin * s > 0.12 || Math.abs(Player.yaw - this.yaw) > 0.08 && -(Player.yaw - this.yaw) * s > 0; e.wild = 1.5; e.push = s; e.nudge = s * (mine ? 13 : 8); e.yaw -= s * 0.22; this.slide -= s * (mine ? 3 : 8); Sound.clank(); Sound.thud(0.7); Game.addShake(0.35); this.spark(P.p.map((x, i) => x + w[i] / 2), 14, 16); if (mine) { this.score += 50; Game.sfx('体当たり!!', 1.2); } else this.hurt(7, e.p); }
    if (Math.abs(ah) > 190 || Math.abs(sd) > 120) { const q = this.dir(this.yaw + (Math.random() - 0.5) * 0.5); e.p = [P.p[0] - q[0] * 48, 0, P.p[2] - q[2] * 48]; e.p[1] = landAt(e.p[0], e.p[2]) + 1.7; e.yaw = this.yaw; e.wild = 0; e.role = 'lead'; e.t = 0; }
    // 撃つ。後ろと横の敵だけ
    if (e.cool <= 0 && e.role === 'tail' && ah < -7 && ah > -45 && !e.over && !e.wild && !Game.dead) { const v = 130 + this.speed, t = V.len(w) / v, miss = Math.max(0.7, 2.6 - n * 0.16), d = V.norm(w.map((x, i) => -x + P.v[i] * t + (Math.random() - 0.5) * 2 * miss)); this.bolts.push({ p: e.p.map((x, i) => x + d[i] * 2.4), v: d.map((x) => x * v), t: 0, life: 1.1, mine: false, damage: 6 + Math.min(7, n * 0.6) }); Sound.shot(0.25); e.cool = ++e.shots % 3 ? 0.2 : Math.max(1.0, 2.1 - n * 0.1) + Math.random() * 0.6; }
  },
  down(e, pt) {
    if (e.hp < -50) return; e.hp = -99; this.left--; Enemies.kills++; this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 5; this.score += pt * Math.min(5, this.combo); this.boom(e.p, 2.3); this.spark(e.p, 34, 20, e.v); const near = clamp(1.2 - V.len(e.p.map((x, i) => x - Player.p[i])) / 120, 0.3, 1);
    Sound.explode(0.8 * near); Sound.ko(0.5 * near); Game.addShake(0.4 * near); Game.stop = 0.05; if (this.combo > 1) Game.sfx(this.combo + '台連続', Math.min(1.5, 1 + this.combo * 0.08));
  },
  hurt(d, at) { const G = Game; if (G.dead || G.inv > 0) return; d = Math.round(d); G.hp = Math.max(0, G.hp - d); G.inv = 0.4; Sound.hurt(); G.addShake(d > 20 ? 0.9 : 0.5); G.hpMove(-d); this.spark(at, 8, 12); if (G.hp <= 0) { G.dead = true; G.deadT = 0; Sound.over(); Sound.explode(1); this.boom(Player.p, 2.6); this.spark(Player.p, 40, 18, Player.v); } },
  spark(p, n, v, add = [0, 0, 0]) { for (let i = 0; i < n; i++) { const d = V.norm([Math.random() - 0.5, Math.random() * 0.8 - 0.1, Math.random() - 0.5]), s = v * (0.3 + Math.random()); this.bits.push({ p: p.slice(), v: d.map((x, k) => x * s + add[k] * 0.6), t: 0, life: 0.4 + Math.random() * 0.7, s: 0.2 + Math.random() * 0.5, q: Q.yaw(Math.random() * 6), hot: true }); } },
  chips(p, n) { for (let i = 0; i < n; i++) { const d = V.norm([Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5]), s = 4 + Math.random() * 12; this.bits.push({ p: p.slice(), v: d.map((x, k) => x * s + Player.v[k] * 0.5), t: 0, life: 0.6 + Math.random() * 0.7, s: 0.12 + Math.random() * 0.3, q: Q.yaw(Math.random() * 6), hot: false }); } },
  boom(p, r) { this.booms.push({ p: p.slice(), r, t: 0, life: 1.15 }); },
  fly(dt) {
    const P = Player, close = (b, c, r) => { const w = c.map((x, i) => x - b.p[i]), t = clamp(V.dot(w, b.v) / V.dot(b.v, b.v), 0, dt); return V.len(w.map((x, i) => x - b.v[i] * t)) < r; };
    for (const b of this.bolts) {
      b.t += dt; const vx = b.v[0], vz = b.v[2], q = vx * vx + vz * vz; let hit = null; Grove.around(b.p[0] + vx * dt / 2, b.p[2] + vz * dt / 2, 8, (t) => { const x = t.x - b.p[0], z = t.z - b.p[2], k = clamp((x * vx + z * vz) / q, 0, dt); if (Math.hypot(x - vx * k, z - vz * k) < t.r) hit = k; }); if (hit !== null) { this.spark(b.p.map((x, i) => x + b.v[i] * hit), 4, 7); b.t = 99; continue; }
      if (b.mine) { const e = this.foes.find((e) => e.hp > 0 && close(b, [e.p[0], e.p[1] + 0.3, e.p[2]], e.r)); if (e) { b.t = 99; e.hp--; e.flash = 0.08; this.spark(b.p, 5, 9, e.v); if (e.hp <= 0) this.down(e, 100); else Sound.clank(); } } else if (close(b, [P.p[0], P.p[1] + 0.3, P.p[2]], 0.95)) { b.t = 99; this.hurt(b.damage, P.p); }
      for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt; if (b.p[1] < landAt(b.p[0], b.p[2])) { this.spark(b.p, 3, 6); b.t = 99; }
    }
    this.bolts = this.bolts.filter((b) => b.t <= b.life);
  },

  // ---- 描く ----
  draw() {
    const P = Player, G = Game, t = G.time, dt = clamp(t - (this.drawn ?? t), 0, 0.1); this.drawn = t; const inside = this.cockpit && !G.dead, wide = innerWidth / innerHeight, tall = wide < 0.8, wy = lerp(this.yaw, P.yaw, 0.5), c = this.cam || (this.cam = { yaw: wy, y: P.p[1], fov: 0, back: inside ? 0 : 1, side: 0 });
    c.yaw = damp(c.yaw, wy, 13, dt); c.y = damp(c.y, P.p[1], 11, dt); c.fov = damp(c.fov, clamp((this.speed - 40) / 35, -0.4, 1), 3, dt); c.back = damp(c.back, inside ? 0 : 1, 9, dt);
    const sh = G.effects && !View.calm ? G.shake * G.shake : 0, buzz = G.effects && !View.calm ? clamp((this.speed - 40) / 40, 0, 1) * 0.0022 : 0, pitch = -0.055 + this.nose * 0.25 + Math.sin(t * 57) * (sh * 0.03 + buzz), yaw = c.yaw + Math.cos(t * 49) * (sh * 0.03 + buzz * 0.6), lean = View.calm ? 0 : this.roll * (inside ? 0.34 : 0.17);
    const fwd = this.dir(yaw, pitch), r0 = [Math.cos(yaw), 0, -Math.sin(yaw)], u0 = V.cross(r0, fwd), cl = Math.cos(lean), sl = Math.sin(lean), right = r0.map((x, i) => x * cl + u0[i] * sl), up = u0.map((x, i) => x * cl - r0[i] * sl), far = (tall ? 6.4 : 4.9) - c.fov * 0.5;
    let eye = [P.p[0], c.y, P.p[2]].map((x, i) => x - fwd[i] * far * c.back + (i === 1 ? lerp(1.12, 1.45, c.back) : 0)); if (inside && c.back < 0.3) eye = eye.map((x, i) => x - this.dir()[i] * 0.02); eye[1] = Math.max(eye[1], landAt(eye[0], eye[2]) + 0.5);
    const fov = ((tall ? 84 : 66) + c.fov * (View.calm ? 5 : 13)) * Math.PI / 180; G.cam = { eye, right, up, fwd, ty: Math.tan(fov / 2), tx: Math.tan(fov / 2) * wide };
    const X = Cosmos; if (!Grove.ready) Grove.init(); X.begin(); Grove.items.length = 0;
    const q = Space.turnTo(this.yaw + this.spin * 0.10, this.nose, this.roll + (G.dead ? G.deadT * 3 : 0)), at = (Qx, o, v) => { const w = Q.rot(Qx, v); return o.map((x, i) => x + w[i]); }, bob = Math.sin(t * 5) * 0.03, B = [P.p[0], P.p[1] + bob, P.p[2]], glow = 1 + (this.fast ? 1.3 : 0) + Math.sin(t * 43) * 0.1, blink = G.inv > 0 && Math.sin(t * 60) > 0 ? 0.25 : 0;
    Grove.put('bike', B, q, 1, { glow: (1.6 + glow * 1.6) * (G.dead ? 0 : 1), flash: blink, seed: 2 }); if (c.back > 0.35 && !G.dead) Grove.put('rider', B, q, 1, { flash: blink, seed: 5 });
    if (!G.dead) { X.light(at(q, B, [0, 0.04, 1.65]), 0.14 + glow * 0.06, [0.10, 0.32, 0.66].map((x) => x * glow)); for (const s of [-1, 1]) X.light(at(q, B, [s * 0.52, -0.18, 1.36]), 0.10 + glow * 0.035, [0.08, 0.25, 0.52].map((x) => x * glow)); }
    for (const e of this.foes) { const g = Space.turnTo(e.yaw, clamp(e.v[1] / 60, -0.3, 0.3), e.roll), o = { glow: 4, flash: e.flash > 0 ? 0.6 : 0, seed: e.seed }; Grove.put('foeBike', e.p, g, 1.05, o); Grove.put('foeRider', e.p, g, 1.05, { ...o, glow: 1 }); X.light(at(g, e.p, [0, 0.04, 1.75]), 0.42, [2.4, 0.55, 0.16]); for (const s of [-1, 1]) X.light(at(g, e.p, [s * 0.55, -0.19, 1.45]), 0.24, [1.8, 0.4, 0.12]); }
    const hot = BEAM_COLOR.map((x) => x * x * 7 + 0.4), red = [8, 1.3, 0.3]; for (const b of this.bolts) { const v = V.norm(b.v); X.light(b.p.map((x, i) => x - v[i] * 1.2), 0.10, b.mine ? hot : red, 0, v.map((x) => x * 1.5)); X.light(b.p, 0.7, (b.mine ? hot : red).map((x) => x * 0.10)); }
    for (const m of this.motes) { for (let i = 0; i < 3; i++) m[i] -= Math.round((m[i] - eye[i]) / 44) * 44; const s = this.speed * 0.006, d = V.norm(P.v); X.light(m, 0.012, [0.55, 0.45, 0.26], 0, d.map((x) => x * Math.max(0.02, s))); }
    for (const b of this.bits) { const k = 1 - b.t / b.life; if ((!b.hot || b.s > 0.5) && V.len(b.p.map((x, i) => x - eye[i])) > 3.5) { Grove.put('chip', b.p, Q.mul(b.q, [Math.sin(b.t * 7), 0, 0, Math.cos(b.t * 7)]), b.s * 0.3 * Math.min(1, k * 3), { glow: 0 }); } if (b.hot) X.light(b.p, 0.035 * (0.5 + b.s), [6 * k + 0.3, 2.4 * k * k, 0.6 * k * k * k], 0, b.v.map((x) => x * 0.02)); }
    let best = 1e9; for (const b of this.booms) {
      const k = b.t / b.life, grow = 1 - Math.pow(1 - k, 3), near = V.len(b.p.map((x, i) => x - P.p[i])); if (b.t < 0.16) X.light(b.p, b.r * (2.2 + b.t * 10), [5, 3.6, 2.4].map((x) => x * (1 - b.t / 0.16)));
      for (let i = 0; i < 7; i++) { const a = i * 2.4 + b.r * 7, o = i ? b.r * (0.25 + 0.7 * grow) : 0; X.light([b.p[0] + Math.cos(a) * o, b.p[1] + (0.2 + (i % 3) * 0.32) * o + k * k * 2.4, b.p[2] + Math.sin(a) * o], b.r * (i ? 0.75 : 1.2) * (0.45 + grow), [1, 1, 1], 2, null, clamp(k * 1.05 - i * 0.015, 0, 1), (b.r * 3.7 + i * 0.31 + b.p[0]) % 1); }
      X.light(b.p, b.r * 3.4, [0.7, 0.28, 0.09].map((x) => x * (1 - k) * (1 - k))); if (near < best && b.t < 0.6) { best = near; X.blast = { p: b.p, c: [14, 6.5, 2.4].map((x) => x * (1 - b.t / 0.6)) }; } }
    Grove.frame({ p: eye, right, up, fwd, fov }, t, G.effects ? (View.calm ? 0.35 : 0.85) : 0); this.hud();
  },

  hud() {
    const G = Game, P = Player, set = (id, v) => { if (G['_' + id] !== v) { G['_' + id] = v; $(id).innerHTML = v; return true; } };
    set('lv', `第${Level.n}波`); set('left', `あと<b>${this.left}</b>台`); set('hpn', Math.ceil(G.hp)); set('score', `★<b>${this.score}</b>`); set('spare', ''); for (const id of ['hp', 'lag']) $(id).style.transform = `scaleX(${G.hp / 100})`;
    const low = G.hp <= 30; $('life').classList.toggle('mid', G.hp <= 60 && !low); $('life').classList.toggle('low', low); $('danger').hidden = !low; $('ebar').style.transform = `scaleX(${this.energy / 100})`; $('en').classList.toggle('low', this.energy < 12); $('en').classList.remove('full'); $('beam').classList.remove('empty'); $('spd').textContent = (this.speed * 3.6).toFixed(0); $('kills').textContent = Enemies.kills;
    const d = this.dir(P.yaw), T = this.target, a = G.toScreen(P.p.map((x, i) => x + d[i] * 60 + (i === 1 ? 0.6 : 0))), s = T && G.toScreen(T.p.map((x, i) => x + (i === 1 ? 0.3 : 0))), L = $('lock'); $('reticle').style.transform = a ? `translate(${a.x / 2 * innerWidth}px, ${-a.y / 2 * innerHeight}px)` : ''; $('ring').style.strokeDashoffset = 100 - clamp(1 - this.stopCool / (RIDER.stop + RIDER.stopWait), 0, 1) * 100; $('reticle').classList.remove('full');
    if (L.hidden = !s) G.locked = null; else { L.classList.remove('item', 'thing'); L.style.transform = `translate(${(s.x + 1) / 2 * innerWidth}px, ${(1 - s.y) / 2 * innerHeight}px)`; L.style.setProperty('--s', Math.max(36, 3.4 / s.z / G.cam.ty * innerHeight / 2) + 'px'); if (G.locked !== T) { G.locked = T; L.firstElementChild.getAnimations().forEach((x) => { x.cancel(); x.play(); }); } }
    const arcs = $('behind').children, R = Math.min(innerWidth, innerHeight) * 0.38, c = G.cam, f = this.dir(), out = this.foes.map((e) => { const w = e.p.map((x, i) => x - P.p[i]), q = G.toScreen(e.p); return { on: q && Math.abs(q.x) < 0.97 && Math.abs(q.y) < 0.97, a: Math.atan2(V.dot(w, c.right), V.dot(w, f)), d: V.len(w), tail: e === this.tail }; }).filter((o) => !o.on && !G.dead && o.d < 90).sort((x, y) => x.d - y.d);
    for (let i = 0; i < 4; i++) { const o = out[i], el = arcs[i]; el.style.display = o ? 'block' : 'none'; if (!o) continue; el.style.transform = `rotate(${o.a}rad) translateY(${-R}px)`; el.style.opacity = clamp(1.05 - o.d / 90, 0.3, 1).toFixed(2); el.classList.toggle('close', o.tail); } arcs[4].hidden = !this.tail || G.dead;
    const tip = G.dead || this.clear ? '' : this.tail && Enemies.kills < 12 ? (Touch.on ? '<b>後ろにつかれた！</b>「ブレーキ」で前へ行かせろ' : '<b>後ろにつかれた！</b>スペースの急ブレーキで前へ行かせろ') : this.tip < 9 && Enemies.kills < 3 ? (Touch.on ? '<b>森の疾走</b>スティックの左右で曲がり、上下で高さを変える。「ビーム」で撃つ' : '<b>森の疾走</b>←→ かマウスで曲がり、↑↓ で高さを変える。クリックか E で撃つ') : this.tip < 17 && Enemies.kills < 5 ? '<b>コツ</b>横に並んだ敵には体当たり！ 木にぶつけて倒せる' : '';
    $('guide').hidden = !tip; if (tip && set('guide', tip)) G.replay($('guide')); if (!tip) G._guide = ''; $('tunnel').style.opacity = View.calm ? clamp((Math.abs(this.spin) - 0.6) * 0.4, 0, 0.45) : 0; Space.dress('speeder');
  },
};
BIKES.chip = () => { const S = new Shape(); S.hull([[-1, 0.3], [-0.2, 1], [1, 0.2]].map(([z, k]) => [[0.5, 0.12], [-0.4, 0.2], [-0.5, -0.12], [0.4, -0.2]].map(([x, y]) => [x * k, y * k, z])), [0.17, 0.10, 0.055], [0.9, 0, 0]); return S; };
// 宇宙と森は、どちらも Game の代わりに動く別の遊び
const Flight = { get now() { return Space.on() ? Space : Speeder.on() ? Speeder : null; } };
