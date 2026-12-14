'use strict';
// 空のコース。浮かぶ柱と綱を渡って下のゴールまで逃げ切る。ビームは使えず、素手で戦う。
// 歩いても跳んでも足は踏み外さない。落ちるのは、敵に殴られて足場から飛ばされた時だけ。落ちたらおしまい。
const COURSE = {
  walk: 8, sprint: 13, rope: 4.6, ropeFast: 7,    // 足場と綱の上を進む速さ m/s
  rise: 2.6,                      // 跳ぶ高さ m
  reach: 2.7, punch: 0.3,         // こぶしの届く距離 m と、次を打てるまで（秒）
  push: 5, up: 5,                 // 殴られた時に飛ばされる強さ。大きいほど落ちやすい
  grab: 1.5,                      // 綱から落ちかけた時、つかまれる秒数
};
const STONE = [[0.93, 0.90, 0.82], [0.84, 0.86, 0.88], [0.95, 0.84, 0.70]], TURF = [0.46, 0.74, 0.42];

const Course = {
  nodes: [], ropes: [], at: null, mode: 'stand', rope: null, t: 0, hop: 0, aim: null, arc: null, fist: 0, side: 1, packs: [], calm: 0, fallT: 0, sway: 0, done: false,

  on: () => World.scene === 'sky',

  // ---- 地形 ----
  build() {
    const n = Level.n, rnd = makeRng(n * 97 + 5), R = (a, b) => a + (b - a) * rnd(), rows = [];
    let x = 0, y = 0, z = 0, pack = 0;
    const row = (kind, list) => { rows.push(list.map(([dx, r]) => ({ kind, p: [x + dx, y, z], r, row: rows.length, next: [], prev: [], rope: null, pack }))); };
    const pillars = (k) => {
      for (let i = 0; i < k; i++) {
        y -= R(4.5, 7); z -= R(8, 10) + (i ? 0 : 3); x += R(-5, 5);
        const fork = i % 2 === 1; row('pillar', fork ? [[-4.4, R(1.7, 2)], [4.4, R(1.7, 2)]] : [[0, R(2.1, 2.6)]]);
      }
    };
    const rope = () => { const last = rows[rows.length - 1][0]; y -= 2.5; z -= last.r + 26; x += R(-4, 4); row('arena', [[0, 5.5]]); last.rope = rows[rows.length - 1][0]; };
    row('arena', [[0, 5]]); pillars(4); y -= 5; z -= 10; row('pillar', [[0, 2.4]]); rope(); pack = 1; pillars(4 + Math.min(4, n >> 1)); y -= 5; z -= 10; row('pillar', [[0, 2.4]]); rope(); pack = 2; pillars(5);
    y -= 6; z -= 17; row('goal', [[0, 9]]);

    const base = 5 - y; this.nodes = rows.flat(); this.ropes = [];
    for (const a of this.nodes) { a.p[1] += base; a.p[2] += 60; }
    for (const a of this.nodes) for (const b of rows[a.row + 1] || []) {
      if (a.rope) this.ropes.push({ a, b, sag: 1.3 }); else { a.next.push(b); b.prev.push(a); }
    }
    const add = World.add.bind(World);
    for (const a of this.nodes) {
      const [px, py, pz] = a.p, r = a.r, c = STONE[Math.floor(rnd() * 3)], big = a.kind !== 'pillar';
      add(px, py - 0.5, pz, r, 0.5, r, big ? TURF : c, MAT.SOFT); add(px, py - 1.6, pz, r * 0.9, 1.1, r * 0.9, big ? [0.70, 0.52, 0.36] : c, MAT.ROCK);
      const h = big ? 5 : R(8, 15); add(px, py - 1.6 - h, pz, r * 0.66, h, r * 0.66, c, MAT.ROCK); add(px, py - 1.6 - h - 3, pz, r * 0.34, 3, r * 0.34, c, MAT.ROCK);
    }
    for (const { a, b } of this.ropes) for (const [n, s] of [[a, -1], [b, 1]]) { const e = this.end(n, n === a ? b : a); for (const i of [-1, 1]) add(e[0] + i * 0.9, e[1], e[2], 0.12, 1.7, 0.12, C.vermilion, MAT.SOFT, false); }
    const g = this.nodes[this.nodes.length - 1].p;      // ゴールの門
    for (const i of [-1, 1]) add(g[0] + i * 4, g[1], g[2] - 3, 0.5, 8, 0.5, C.vermilion); add(g[0], g[1] + 8, g[2] - 3, 5.6, 0.8, 0.7, C.vermilion); add(g[0], g[1] + 6.2, g[2] - 3, 4, 0.5, 0.4, C.yellow);
    for (let i = 0; i < 90; i++) {                      // 雲と、遠くに浮かぶ柱
      const s = rnd() < 0.5 ? -1 : 1, cx = s * R(26, 150), cz = R(-330, 130), cy = R(4, 150);
      if (i % 3) { const w = R(5, 14); add(cx, cy, cz, w, R(1.5, 3), w * 0.6, C.white, MAT.SOFT, false); add(cx + R(-4, 4), cy + 1.5, cz, w * 0.5, R(2, 4), w * 0.4, C.white, MAT.SOFT, false); } else { const w = R(2, 6), h = R(12, 34); add(cx, cy, cz, w, h, w, STONE[i % 2], MAT.ROCK, false); add(cx, cy + h, cz, w * 1.1, 0.8, w * 1.1, TURF, MAT.SOFT, false); }
    }
  },
  top() { return this.nodes[0].p[1]; },
  left() { return Math.max(0, Player.p[1] - Player.hh - this.nodes[this.nodes.length - 1].p[1]); },
  // 綱の端。足場 n のふちの、m に向いた側
  end(n, m) { const s = m.p[2] < n.p[2] ? -1 : 1; return [n.p[0], n.p[1], n.p[2] + s * (n.r - 0.15)]; },
  onRope(r, t) { const a = this.end(r.a, r.b), b = this.end(r.b, r.a); return [lerp(a[0], b[0], t) + Math.sin(Game.time * 2.1) * this.sway * Math.sin(t * Math.PI), lerp(a[1], b[1], t) - r.sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]; },

  // ---- はじめる ----
  begin() {
    const P = Player, s = this.nodes[0], n = Level.n;
    Object.assign(this, { at: s, mode: 'stand', rope: null, t: 0, hop: 0, aim: null, arc: null, fist: 0, calm: 1.5, fallT: 0, sway: 0.12, done: false, time: 0 });
    P.p = [s.p[0], s.p[1] + P.hh, s.p[2] - s.r + 1.4]; P.was = P.p.slice(); P.v = [0, 0, 0]; P.yaw = 0; P.pitch = -0.38; P.grounded = true;
    Ride.kind = null; Enemies.list = [];
    this.packs = [{ node: s, n: Math.min(3, 1 + (n >> 1)), wait: 3, go: false }, { node: this.ropes[0].b, n: Math.min(4, 2 + (n >> 1)), wait: 3, go: false }, { node: this.ropes[1].b, n: Math.min(4, 2 + (n >> 1)), wait: 2.5, go: false }];
    // 柱の上の番人。分かれ道では片方だけにいるので、避けて通れる。レベルが上がると、避けられない柱にも立つ
    const rnd = makeRng(n * 31 + 9), rows = this.nodes.filter((a) => a.kind === 'pillar' && a.row > 1 && !this.ropes.some((r) => r.a === a));
    for (const row of new Set(rows.map((a) => a.row))) {
      const l = rows.filter((a) => a.row === row);
      if (l.length > 1 ? rnd() < 0.45 + n * 0.08 : rnd() < n * 0.07) this.foe(n > 5 && rnd() < 0.25 ? 'big' : 'small', l[Math.floor(rnd() * l.length)], [0, 0]);
    }
    this.ropes.forEach((r, i) => {
      const g = ['small', n + i > 1 ? 'big' : 'small', n > 3 ? 'small' : null, n > 6 ? 'big' : null].filter(Boolean);
      g.forEach((k, j) => this.foe(k, r.b, [(j - (g.length - 1) / 2) * 2.8, -1.5]));                       // 広い足場の番人
      for (let j = 0; j < (n + i > 1 ? Math.min(3, 1 + (n >> 2)) : 1); j++) { const e = this.foe('fly', r.b, [0, 0]); e.over = r; e.cool = 1 + j * 1.6; e.p = [r.b.p[0] + (j % 2 ? -9 : 9), r.b.p[1] + 6, r.b.p[2] + 12]; }
    });
  },
  foe(kind, node, [x, z]) {
    const e = Enemies.make(node.p[0] + x, node.p[1], node.p[2] + z, kind);
    Object.assign(e, { course: true, node, state: 'chase', yaw: Math.PI, cool: 0.5 + Math.random(), t: 0 });
    if (kind === 'big') { e.s = 1.7; e.hp = e.max = 3; } else if (kind === 'small' || kind === 'fly') e.hp = e.max = 1;
    Enemies.list.push(e); return e;
  },

  // ---- 主人公（120Hz。Player.step の代わり） ----
  move(P, dt, input) {
    P.was = P.p.slice(); P.eye = damp(P.eye, 0, 12, dt); this.fist -= dt;
    const w = P.wish(input), moving = w[0] || w[2], fast = input.sprint;
    if (input.beamPressed && this.mode !== 'fall' && this.mode !== 'hang') this.punch(P);
    if (this.mode === 'stand') {
      const n = this.at, sp = (fast ? COURSE.sprint : COURSE.walk) * (this.fist > 0 ? 0.5 : 1), k = 1 - Math.exp(-16 * dt), m = n.r - 0.28;
      for (const i of [0, 2]) { P.v[i] += (w[i] * sp - P.v[i]) * k; P.p[i] = clamp(P.p[i] + P.v[i] * dt, n.p[i] - m, n.p[i] + m); }
      P.v[1] = 0; P.p[1] = n.p[1] + P.hh; P.grounded = true; P.airTime = 0;
      P.stepDist += Math.hypot(P.v[0], P.v[2]) * dt; if (P.stepDist > 2.4) { P.stepDist = 0; Sound.step(0.5); }
      this.aim = this.pick(P, w, moving);
      const r = this.ropes.find((r) => r.a === n || r.b === n && n.row === r.b.row);
      if (r && moving) {                                // 綱の端へ向かって歩くと、綱に乗る
        const from = r.a === n, e = this.end(n, from ? r.b : r.a), s = from ? -1 : 1;
        if (Math.abs(P.p[0] - e[0]) < 1.3 && Math.abs(P.p[2] - e[2]) < 0.5 && w[2] * s > 0.5) { this.mode = 'rope'; this.rope = r; this.t = from ? 0.02 : 0.98; this.hop = 0; this.aim = null; Sound.step(1); if (from) Level.tell('rope', '<b>綱渡り</b>踏み外さない。飛んでくる敵は、ジャンプでかわすか殴れ'); return; }
      }
      if (input.jumpPressed) { if (this.aim) this.leap(P, this.aim); else { this.mode = 'hop'; P.v[1] = 8.5; Sound.whoosh(0.3); } }
      if (n.kind === 'goal' && !this.done) this.goal();
    } else if (this.mode === 'hop') {                   // その場の小さなジャンプ
      const n = this.at, m = n.r - 0.28; P.grounded = false; P.airTime += dt; P.v[1] -= GRAVITY * dt; P.p[1] += P.v[1] * dt;
      for (const i of [0, 2]) { P.v[i] += (w[i] * COURSE.walk - P.v[i]) * 6 * dt; P.p[i] = clamp(P.p[i] + P.v[i] * dt, n.p[i] - m, n.p[i] + m); }
      if (P.p[1] <= n.p[1] + P.hh) this.land(P, n);
    } else if (this.mode === 'leap') {                  // 次の足場へ。必ず届く
      const a = this.arc, b = a.to, m = b.r - 0.5; a.t += dt; P.grounded = false; P.airTime += dt;
      for (const [i, k] of [[0, 0], [2, 1]]) if (moving) a.end[k] = clamp(a.end[k] + w[i] * 5 * dt, b.p[i] - m, b.p[i] + m);      // 着地の場所を少し選べる
      const k = Math.min(1, a.t / a.T); P.p = [lerp(a.from[0], a.end[0], k), a.from[1] + a.vy * a.t - GRAVITY * a.t * a.t / 2, lerp(a.from[2], a.end[1], k)];
      P.v = [(a.end[0] - a.from[0]) / a.T, a.vy - GRAVITY * a.t, (a.end[1] - a.from[2]) / a.T];
      if (k >= 1) this.land(P, b);
    } else if (this.mode === 'rope') this.walkRope(P, w, dt, input);
    else if (this.mode === 'hang') {                    // 綱から落ちかけて、片手でぶら下がっている
      const r = this.onRope(this.rope, this.t); this.fallT += dt; P.p = [r[0], r[1] - 0.9 + Math.sin(this.fallT * 9) * 0.08, r[2]]; P.v = [0, 0, 0]; P.grounded = false;
      if (input.jumpPressed) { this.mode = 'rope'; this.hop = 0; Game.inv = 1; Sound.whoosh(0.6); Game.sfx('ガシッ!!', 1.4); } else if (this.fallT > COURSE.grab) { P.v = [2, 0, 0]; this.drop(P); }
    } else {                                            // blown: 殴り飛ばされた / fall: 落ちていく
      P.grounded = false; P.airTime += dt; const y = P.p[1] - P.hh; P.v[1] -= GRAVITY * dt;
      for (let i = 0; i < 3; i++) P.p[i] += P.v[i] * dt;
      if (this.mode === 'blown') {
        const n = this.nodes.find((n) => Math.abs(P.p[0] - n.p[0]) < n.r + 0.15 && Math.abs(P.p[2] - n.p[2]) < n.r + 0.15 && y >= n.p[1] - 0.3 && P.p[1] - P.hh <= n.p[1] && P.v[1] < 0);
        if (n) { const edge = Math.max(Math.abs(P.p[0] - n.p[0]), Math.abs(P.p[2] - n.p[2])) > n.r - 0.7; this.land(P, n); if (edge) Game.sfx('おっとっと…', 1.1); } else if (P.p[1] - P.hh < this.at.p[1] - 1.2) this.drop(P);
      } else {
        this.fallT += dt;
        if (P.p[1] < 1) { P.p[1] = 1; P.v = [0, 0, 0]; if (!this.wet) { this.wet = true; Sound.splash(1); Game.dust([P.p[0], 0.2, P.p[2]], 40, 16); Game.sfx('ザバーン!!', 1.4); } }
        if ((this.fallT > 1.5 || this.wet) && !Game.dead) { Game.hp = 0; Game.dead = true; Game.deadT = 0; Sound.over(); }
      }
    }
  },

  // 跳ぶ先。入力した向き（なければ見ている向き）にいちばん近い、つながった足場
  pick(P, w, moving) {
    const d = moving ? w : View.bird ? [-Math.sin(View.face), 0, -Math.cos(View.face)] : [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)];
    let best = null, m = 0.45;
    for (const n of [...this.at.next, ...this.at.prev]) { const x = n.p[0] - P.p[0], z = n.p[2] - P.p[2], l = Math.hypot(x, z) || 1, k = (x * d[0] + z * d[2]) / l; if (k > m) { m = k; best = n; } }
    return best;
  },
  // a から b へ届く放物線
  path(a, b) { const dy = b[1] - a[1], rise = Math.max(0, dy) + COURSE.rise, vy = Math.sqrt(2 * GRAVITY * rise); return { vy, T: vy / GRAVITY + Math.sqrt(2 * (rise - dy) / GRAVITY) }; },
  leap(P, to) {
    const m = to.r - 0.8, end = [clamp(P.p[0], to.p[0] - m, to.p[0] + m), clamp(P.p[2], to.p[2] - m, to.p[2] + m)], from = P.p.slice();
    this.arc = { ...this.path(from, [0, to.p[1] + P.hh, 0]), from, end, to, t: 0 }; this.mode = 'leap'; this.aim = null; this.fromNode = this.at;
    Sound.whoosh(0.7); Game.sfx('バッ!!', 0.9); Game.dust(Game.feet(), 8, 5);
  },
  land(P, n) {
    const hard = P.v[1] < -9; this.mode = 'stand'; this.at = n; P.p[1] = n.p[1] + P.hh; P.v[0] *= 0.3; P.v[2] *= 0.3; P.v[1] = 0; P.grounded = true; P.airTime = 0; P.fallFrom = P.p[1];
    Sound.thud(hard ? 0.45 : 0.2); Game.dust(Game.feet(), hard ? 10 : 4, 5); if (hard) { Game.dip = 0.2; Game.addShake(0.1); }
  },

  walkRope(P, w, dt, input) {
    const r = this.rope, a = this.end(r.a, r.b), b = this.end(r.b, r.a), d = V.norm([b[0] - a[0], 0, b[2] - a[2]]), l = Math.hypot(b[0] - a[0], b[2] - a[2]), go = w[0] * d[0] + w[2] * d[2];
    const sp = Math.abs(go) > 0.25 ? Math.sign(go) * (input.sprint ? COURSE.ropeFast : COURSE.rope) : 0;
    this.t += sp * dt / l; this.sway = damp(this.sway, input.sprint && sp ? 0.3 : 0.14, 2, dt);
    if (input.jumpPressed && this.hop <= 0) { this.hop = 0.62; Sound.whoosh(0.4); }
    this.hop -= dt; const k = clamp(this.hop / 0.62, 0, 1), c = this.onRope(r, clamp(this.t, 0, 1));
    P.p = [c[0], c[1] + P.hh + 4 * k * (1 - k) * 1.5, c[2]]; P.v = [d[0] * sp, 0, d[2] * sp]; P.grounded = this.hop <= 0; P.airTime = 0;
    P.stepDist += Math.abs(sp) * dt; if (P.stepDist > 1.4) { P.stepDist = 0; Sound.tone(0.05, 190 + Math.random() * 60, 120, 0.12, 'triangle'); }
    if (this.hop > 0) return;
    if (this.t >= 1 || this.t <= 0) { const n = this.t >= 1 ? r.b : r.a; this.mode = 'stand'; this.at = n; this.rope = null; P.p[1] = n.p[1] + P.hh; this.calm = Math.max(this.calm, 1.3); }      // 渡り終えてすぐは、敵も間を置く
  },

  // ---- 殴る・殴られる ----
  punch(P) {
    if (this.fist > 0) return;
    this.fist = COURSE.punch; this.side = -this.side; Sound.whoosh(0.5);
    const near = Enemies.list.filter((e) => Enemies.alive(e)).map((e) => { const c = Enemies.center(e), d = [c[0] - P.p[0], c[1] - P.p[1], c[2] - P.p[2]]; return { e, d, l: Math.hypot(d[0], d[2]) - 0.4 * e.s }; }).filter((h) => h.l < COURSE.reach && Math.abs(h.d[1]) < 2.2).sort((a, b) => a.l - b.l);
    const f = View.bird ? null : [-Math.sin(P.yaw), -Math.cos(P.yaw)];
    let n = 0;
    for (const h of near) {
      const u = V.norm([h.d[0], 0, h.d[2]]); if (f && u[0] * f[0] + u[2] * f[1] < 0.1) continue;       // 一人称では、前にいる敵だけ
      if (!n && View.bird) View.face = Math.atan2(-u[0], -u[2]);
      h.e.inv = 0; const big = h.e.kind === 'big';
      if (Enemies.hit(h.e, [u[0] * 24, 13, u[2] * 24], 1)) { n++; if (Enemies.alive(h.e)) { this.shift(h.e, u[0] * 1.3, u[2] * 1.3); h.e.cool = 0.5; } Game.sfx(big ? 'ドスッ!!' : 'バキッ!!', 1.3); }
      if (n >= 2) break;
    }
    if (n) { Sound.thud(0.7); Game.stop = 0.06; Game.addShake(0.2); }
  },
  // 殴られた（Player.shove から）。綱の上なら、ぶら下がる
  blown(v) {
    const P = Player; this.aim = null;
    if (this.mode === 'rope') { this.mode = 'hang'; this.fallT = 0; Game.inv = COURSE.grab + 0.4; Game.sfx('グラッ!!', 1.6); return; }
    if (this.mode === 'fall' || this.mode === 'hang') return;
    if (this.mode === 'leap') this.at = this.arc.to;
    P.v[0] = v[0]; P.v[1] = v[1]; P.v[2] = v[2]; this.mode = 'blown';
  },
  drop(P) { this.mode = 'fall'; this.fallT = 0; this.wet = false; Game.sfx('うわぁっ!!', 1.5); Sound.tone(0.25, 900, 180, 1.2, 'triangle'); },
  hit(e, u, k = 1) { Game.hurt(6 + Math.min(8, Level.n), [u[0] * COURSE.push * k, COURSE.up, u[1] * COURSE.push * k]); },
  goal() {
    this.done = true; Game.dust(Game.feet(), 40, 16, C.yellow); Game.sfx('ゴール!!', 2.2); Sound.levelUp(); Enemies.list = Enemies.list.filter((e) => !Enemies.alive(e)); this.packs = []; Level.winT = 1.6;
  },

  // ---- 敵（60Hz） ----
  step(dt) {
    this.time += dt; this.calm -= dt;
    Enemies.list = Enemies.list.filter((e) => e.state !== 'gone' && !(e.kind !== 'fly' && Enemies.alive(e) && this.at.row - e.node.row > 4 && e.state === 'chase'));
    if (this.done || Game.dead) return;
    // 出発してしばらくすると、後ろから狼が来る
    for (const p of this.packs) {
      if (p.n <= 0 || this.at.row < p.node.row || this.mode === 'rope') continue;
      if (!p.go && p.node.row > 0 && this.at === p.node && Enemies.list.some((e) => Enemies.alive(e) && e.node === p.node && e.kind !== 'fly')) continue;       // 番人と戦っている間は待つ
      if ((p.wait -= dt) > 0) continue;
      if (!p.go) { p.go = true; Sound.howl(0.9); Game.sfx('アオォーン!!', 1.6); Level.tell('pack', '<b>狼だ！</b>柱を跳んで逃げろ。追いつかれたら殴り落とせ'); }
      p.n--; p.wait = 1.3;
      const s = p.node, e = this.foe('wolf', s, [(Math.random() - 0.5) * s.r, s.r - 0.6]); e.yaw = 0; e.cool = 0.8;
      Game.dust([e.p[0], e.p[1] + 0.5, e.p[2]], 10, 5);
    }
  },
  // 足場から出ないように動かす
  shift(e, x, z) { const n = e.node, m = n.r - 0.3 * e.s; e.p[0] = clamp(e.p[0] + x, n.p[0] - m, n.p[0] + m); e.p[2] = clamp(e.p[2] + z, n.p[2] - m, n.p[2] + m); },

  think(e, dt) {
    const P = Player, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]) || 0.01, u = [d[0] / flat, d[2] / flat], n = Level.n, to = (s) => { e.state = s; e.t = 0; };
    const turn = (r, a = Math.atan2(-d[0], -d[2])) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    const here = this.at === e.node && this.mode !== 'leap' && this.mode !== 'rope' && this.mode !== 'fall' && Math.abs(d[1]) < 2.5, safe = Game.dead || this.mode === 'fall';
    if (e.kind === 'fly') { this.swoop(e, d, flat, turn, to, dt); return; }
    const wolf = e.kind === 'wolf', big = e.kind === 'big';
    if (e.state === 'hop') {                            // 柱から柱へ
      const a = e.arc; a.t += dt; const k = Math.min(1, a.t / a.T); e.p = [lerp(a.from[0], a.end[0], k), a.from[1] + a.vy * a.t - GRAVITY * a.t * a.t / 2, lerp(a.from[2], a.end[1], k)];
      if (k >= 1) { e.node = a.to; e.p[1] = a.to.p[1]; e.hopT = Math.max(0.08, 0.4 - n * 0.04) + Math.random() * 0.2; e.cool = Math.max(e.cool, 0.35); to('chase'); Sound.step(0.5); Game.dust(e.p, 4, 4); }
      return;
    }
    if (e.state === 'chase') {
      turn(10);
      if (!here || safe) {
        e.hopT = (e.hopT ?? 0.4) - dt;
        if (!wolf || safe || e.hopT > 0) return;
        const goal = this.mode === 'leap' ? this.arc.to : this.at, dir = Math.sign(goal.row - e.node.row);
        const l = dir > 0 ? e.node.next : dir < 0 ? e.node.prev : goal !== e.node ? e.node.prev : [], next = l.includes(goal) ? goal : l[Math.floor(Math.random() * l.length)];
        if (!next) { if (dir > 0 && !e.sad) { e.sad = true; Sound.howl(0.4); } return; }                // 綱は渡れない
        const m = next.r - 0.7, end = [clamp(goal === next ? P.p[0] : e.p[0], next.p[0] - m, next.p[0] + m), clamp(e.p[2], next.p[2] - m, next.p[2] + m)];
        e.arc = { ...this.path(e.p, next.p), from: e.p.slice(), end, to: next, t: 0 }; e.yaw = Math.atan2(e.p[0] - end[0], e.p[2] - end[1]); to('hop'); return;
      }
      const want = big ? 2.3 : 1.9, sp = (wolf ? 7 : big ? 3.4 : 4.6) + n * 0.25;
      if (flat > want) { e.step += sp * dt * (wolf ? 1.6 : 3.2); this.shift(e, u[0] * sp * dt, u[1] * sp * dt); }
      if (flat < want + 0.8 && e.cool <= 0 && this.calm <= 0 && this.mode === 'stand') { to('wind'); this.calm = Math.max(0.5, 1.2 - n * 0.07); if (wolf) Sound.growl(0.7); }
    } else if (e.state === 'wind') {                    // ため。この間に殴るか、離れる
      turn(10);
      if (e.t > Math.max(0.32, (big ? 0.85 : 0.6) - n * 0.03)) { e.struck = false; to('lunge'); if (wolf) Sound.bark(0.8); else Sound.whoosh(0.6); }
    } else if (e.state === 'lunge') {
      const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)]; this.shift(e, f[0] * 12 * dt, f[1] * 12 * dt);
      if (!e.struck && here && flat < (big ? 2 : 1.45) && d[1] < 1.1) { e.struck = true; this.hit(e, f, big ? 1.7 : 1); }
      if (e.t > 0.24) { e.cool = 0.9 + Math.random() * 0.7; to('chase'); }
    } else to('chase');
  },

  // 綱をねらう飛行ロボ。横にまわり、ねらいをつけて突っ込んでくる
  swoop(e, d, flat, turn, to, dt) {
    const r = e.over, P = Player, on = this.mode === 'rope' && this.rope === r;
    if (e.state === 'dive') {
      const k = e.t / 0.75, a = e.from, b = e.to; for (let i = 0; i < 3; i++) e.p[i] = lerp(a[i], b[i], k) - (i === 1 ? 0 : 0);
      if (!e.struck && on && Math.hypot(d[0], d[2]) < 1.1 && d[1] < 0.75 && d[1] > -1.6) { e.struck = true; this.hit(e, [0, 0]); }
      if (k >= 1) { e.cool = Math.max(0.8, 2.2 - Level.n * 0.12) + Math.random(); to('chase'); }
      return;
    }
    turn(8);
    const c = this.onRope(r, clamp(on ? this.t + 0.12 : 0.5, 0, 1)), s = e.sideX || (e.sideX = Math.random() < 0.5 ? -1 : 1), w = [c[0] + s * 8, c[1] + 2.6 + Math.sin(this.time * 2 + e.step) * 0.5, c[2] + Math.sin(this.time + e.step) * 1.5];
    for (let i = 0; i < 3; i++) e.p[i] = damp(e.p[i], w[i], e.state === 'aim' ? 1 : 2.5, dt);
    if (e.state === 'aim') {
      if (e.t > Math.max(0.5, 0.95 - Level.n * 0.04)) {            // いまいる所を通り抜ける
        const p = this.onRope(r, clamp(this.t, 0, 1)), x = p[0] - e.p[0], z = p[2] + P.v[2] * 0.37 - e.p[2]; e.from = e.p.slice(); e.to = [e.p[0] + x * 2, p[1] * 2 - e.p[1] + 0.3, e.p[2] + z * 2]; e.to[1] = p[1] + 0.2 - (e.p[1] - p[1] - 0.2); e.struck = false; e.sideX = -s; to('dive'); Sound.whoosh(0.8);
      }
    } else if (on && this.t > 0.12 && this.t < 0.9 && e.cool <= 0 && this.calm <= 0 && !Game.dead) { this.calm = Math.max(0.9, 1.7 - Level.n * 0.08); to('aim'); e.alert = 0.8; Sound.tone(0.15, 700, 1100, 0.2, 'square'); }
  },

  guide() {
    if (this.mode === 'fall' || Game.dead) return '';
    if (this.mode === 'hang') return Touch.on ? '<b>つかまれ！</b>ジャンプを押して、よじ登れ' : '<b>つかまれ！</b>スペースを押して、よじ登れ';
    if (this.time < 5) return Touch.on ? '<b>素手で戦え</b>「なぐる」で敵を突き落とす。ジャンプで黄色い足場へ' : '<b>素手で戦え</b>クリックか E で殴る。スペースで黄色い足場へ跳ぶ';
    return '';
  },

  // ---- 描く ----
  draw(at, t, cam) {
    const I = [0, 0, 0, 1];
    for (const r of this.ropes) {
      let a = this.onRope(r, 0);
      for (let i = 1; i <= 16; i++) { const b = this.onRope(r, i / 16), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; Render.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.06, (a[2] + b[2]) / 2, 0.07, V.len(d) / 2 + 0.02, 0.07, i % 2 ? C.wood : C.yellow, 0, Q.up(d)); a = b; }
    }
    if (this.aim && this.mode === 'stand') {            // 跳べる足場のふちを光らせる
      const { p, r } = this.aim, y = p[1] + 0.06, w = 0.1 + Math.sin(t * 7) * 0.03;
      for (const s of [-1, 1]) { Render.push(p[0] + s * r, y, p[2], w, 0.08, r, C.yellow, 5, I); Render.push(p[0], y, p[2] + s * r, r, 0.08, w, C.yellow, 5, I); }
      Render.push(p[0], y + 2.6 + Math.sin(t * 5) * 0.25, p[2], 0.28, 0.28, 0.28, C.yellow, 5, Q.mul(Q.yaw(t * 2), [0.38, 0, 0, 0.92]));
      const h = Math.max(1, at[1] + 1 - y) / 2; Render.push(p[0], y + 3 + h, p[2], 0.06, h, 0.06, C.yellow, 5, I);      // 手前のふちに隠れていても分かるように、光の柱を立てる
    }
    if (View.bird || Game.dead || this.mode === 'fall') return;
    const q = Q.mul(Q.yaw(Player.yaw), [Math.sin(Player.pitch / 2), 0, 0, Math.cos(Player.pitch / 2)]), k = this.fist > 0 ? Math.sin(clamp(1 - this.fist / COURSE.punch, 0, 1) * Math.PI) : 0;       // 一人称のこぶし
    const put = (x, y, z, a, b, c, col) => { const o = Q.rot(q, [x, y, z]); Render.push(cam.eye[0] + o[0], cam.eye[1] + o[1], cam.eye[2] + o[2], a, b, c, col, 0, q); };
    for (const s of [-1, 1]) {
      const h = s === this.side ? k : 0, up = this.mode === 'hang' && s > 0 ? 0.9 : 0, b = this.mode === 'stand' ? Math.sin(Game.bob * 1.3 + s) * 0.02 : 0;
      put(s * (1.02 - h * 0.8), -0.98 + h * 0.62 + up + b, -1.5 - h * 1.1, 0.16, 0.15, 0.18, C.vermilion); put(s * (1.07 - h * 0.6), -1.05 + h * 0.5 + up + b, -1.05 - h * 0.8, 0.1, 0.09, 0.3, C.white);
    }
  },
};
