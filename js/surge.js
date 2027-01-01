'use strict';
// 集中。短い間だけ、自分の力を何倍にもする。レベルが上がるほど倍率が大きくなる
//   1回めのボタンで赤い炎をまとう。もう一度押すたびに、敵の目の前へ一瞬で動いて一撃を入れる。3発めは大爆発
//   まとっている間は何倍も速く走り、触れた敵を体当たりではね飛ばす
//   体力がどんどん減り、使い終わると息切れする。体力が少なくなると、自分から止まる（これでやられることはない）
const SURGE = {
  from: 3,                        // 使えるようになるレベル
  time: 6, charge: 0.55,          // 続く時間と、力をためる時間（秒）
  start: 8, drain: 5, blow: 5,    // 減る体力：使った時 / 1秒ごと / 1発ごと
  heal: 0.35,                     // 発動中は、回復がこの割合しか効かない
  floor: 5, need: 25,             // ここまで減ったら止まる / 使うのに必要な体力
  tired: 2.6, rest: 18,           // 息切れの時間と、次に使えるまで（秒）
  slow: 0.55,                     // 息切れ中に走る速さ（ふだんの何倍か）
  base: 28, fast: 24,             // 発動中に走る速さのもと m/s（これに、下の表の「速さ」をかける）/ 体当たりになる速さ m/s
  ram: 0.4, again: 0.8,           // ボスや巨大な敵への体当たりの強さ（突撃の何割か）と、次に当たるまでの間（秒）
  reach: 75, near: 45,            // 届く距離 m：前にいる敵 / まわりの敵
  fly: 0.13, gap: 0.42,           // 敵の前へ動く時間と、次の一発までの間（秒）
  //  レベル、倍率、ふつうの敵への強さ、ボスの体力の何割か、速さ（ふだんの何倍か）
  power: [[15, 20, 14, 0.068, 4], [10, 10, 9, 0.055, 3.6], [6, 5, 6, 0.048, 3.3], [3, 4, 5, 0.042, 3]],
};
const FLAME = [1.0, 0.20, 0.10], FLAME2 = [1.0, 0.52, 0.16];
const Surge = {
  t: -1, tired: 0, rest: 0, hits: 0, move: null, wait: 0, rings: [], trails: [], rams: 0, ramT: 0,

  reset() { Object.assign(this, { t: -1, tired: 0, rest: 0, hits: 0, move: null, wait: 0, rings: [], trails: [], rams: 0, ramT: 0 }); },
  level() { return SURGE.power.find((p) => Level.n >= p[0]) || null; },
  get on() { return this.t >= 0; },
  get lit() { return this.t >= SURGE.charge; },
  ready() { return !!this.level() && !this.on && this.rest <= 0 && !Course.on() && !Game.dead; },
  pace() { return this.lit ? this.level()[4] : this.tired > 0 ? SURGE.slow : 1; },

  // ボタン。まとう前なら発動、まとっていれば突撃
  press() {
    if (Game.dead || Course.on() || Game.trip > 0 || !this.level()) return;
    if (this.on) { if (this.lit) this.strike(); return; }
    if (this.rest > 0) { Sound.empty(); Game.sfx(this.tired > 0 ? 'ハァ…ハァ…' : 'まだ力が戻らない', 1); return; }
    if (Game.hp < SURGE.need) { Sound.empty(); Game.sfx('体力が足りない!', 1); return; }
    if (Ride.kind) { Sound.empty(); Game.sfx('乗り物の上では使えない', 1); return; }
    if (Demon.clash || Ult.t >= 0) return;
    this.t = 0; this.hits = 0; this.rams = 0; this.wait = 0; this.pay(SURGE.start); Game.hpMove(-SURGE.start); Game.inv = Math.max(Game.inv, SURGE.charge + 0.3);
    Sound.tone(0.35, 70, 520, SURGE.charge, 'sawtooth'); Sound.whoosh(1); Game.sfx('集中…!!', 1.6);
  },
  pay(n) { Game.hp = Math.max(SURGE.floor, Game.hp - n); },
  stop(why) {
    if (!this.on) return; this.t = -1; this.move = null; this.tired = SURGE.tired; this.rest = SURGE.rest; if (Game.dead) return;
    Sound.tone(0.25, 420, 60, 0.7, 'sawtooth'); Game.sfx(why || 'ハァ…ハァ…', 1.2); Game.dust(Game.feet(), 16, 6);
  },

  // ねらう敵。見ている方の、いちばん正面に近い敵。鳥瞰と、正面にいない時は、いちばん近い敵
  target() {
    const P = Player.p, l = Player.look(); let best = null, m = Infinity;
    for (const e of Enemies.list) {
      if (!Enemies.alive(e) || (e.kind === 'boss' && e.enter)) continue; const c = Enemies.center(e), d = [c[0] - P[0], c[1] - P[1], c[2] - P[2]], r = V.len(d), a = Math.acos(clamp(V.dot(d, l) / (r || 1), -1, 1));
      const front = !View.bird && a < 0.6 && r < SURGE.reach, s = front ? a * 40 + r * 0.25 - (e.kind === 'boss' ? 8 : 0) : r < SURGE.near ? 200 + r - (e.kind === 'boss' ? 15 : 0) : Infinity; if (s < m) { m = s; best = e; }
    }
    return best;
  },
  body: (e) => e.kind === 'boss' ? (e.demon ? 2.2 * Math.max(0.6, e.scale || 1) : 4.2) : Enemies.giant(e) ? 3 : 0.9 * (e.s || 1),
  strike() {
    if (this.move || this.wait > 0) return; const e = this.target(), P = Player; if (!e) { Sound.whoosh(0.4); Game.sfx('敵が遠い!', 1); this.wait = 0.3; return; }
    // 敵の手前の、体が入る所へ
    const c = Enemies.center(e), a0 = Math.atan2(P.p[0] - c[0], P.p[2] - c[2]), R = this.body(e) + (View.bird ? 1.3 : e.kind === 'boss' || Enemies.giant(e) ? 5 : 2.6), old = P.p.slice(); let to = null;
    for (const k of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, 2.6, -2.6, 3.14]) { const x = c[0] + Math.sin(a0 + k) * R, z = c[2] + Math.cos(a0 + k) * R, y = Math.max(World.floorBelow(x, c[1] + 1, z) + P.hh + 0.05, c[1] - 0.2 - (e.kind === 'boss' ? 1 : 0)); P.p = [x, y, z]; if (!P.near(0).some((b) => P.overlaps(b))) { to = P.p; break; } }
    P.p = old; if (!to) { this.wait = 0.3; return; }
    this.move = { e, from: old, to, t: 0, yaw: P.yaw, pitch: P.pitch }; Object.assign(P, { charging: false, charge: 0, dashT: 0, slamming: false, wall: null }); Game.inv = Math.max(Game.inv, 0.5); this.trails.push({ a: old, b: to, t: 0 }); Sound.whoosh(1); Sound.tone(0.16, 1500, 260, 0.12, 'sawtooth'); Game.sfx('シュンッ', 1);
  },
  land(m) {
    const e = m.e, P = Player, L = this.level(), last = ++this.hits % 3 === 0; this.wait = SURGE.gap + (last ? 0.25 : 0); this.pay(SURGE.blow); Game.inv = Math.max(Game.inv, 0.6); P.setV([0, 4, 0]); P.grounded = false; P.airTime = 0.2; P.fallFrom = P.p[1]; P.canDouble = true; P.dashes = TUNE.dashes;
    if (!Enemies.alive(e)) return; const c = Enemies.center(e), d = V.norm([c[0] - P.p[0], 0, c[2] - P.p[2]]), p = c.map((x, i) => (x * 0.4 + P.p[i] * 0.6)), g = [p[0], World.floorBelow(p[0], p[1] + 1, p[2]), p[2]], big = last ? 1.8 : 1, push = [d[0] * 46, 20, d[2] * 46];
    if (e.kind === 'boss') { e.inv = 0; Boss.hit(e, Math.max(3, Math.round(e.max * L[3] * big)), false); } else for (let i = 0; i < 2 && Enemies.alive(e); i++) { e.inv = 0; if (e.guard === false || i || e.kind !== 'shield') { Enemies.hit(e, push, L[2] * big); break; } Enemies.hit(e, push, L[2]); }      // 盾は、割ってから当てる
    Enemies.blast(...p, (last ? 13 : 6) + L[1] * 0.25, 24, null, last ? 4 : 2, new Set([e, ...(Boss.e ? [Boss.e] : [])])); Props.blast(...p, last ? 14 : 7, 24);
    this.rings.push({ p, t: 0, R: last ? 17 : 8 }); Game.dust(p, last ? 46 : 18, last ? 20 : 12, FLAME2); Game.dust(p, last ? 26 : 10, last ? 14 : 9, C.yellow); if (p[1] - g[1] < 4) Game.crack(g, last ? 13 : 5);
    Sound.ko(last ? 1 : 0.8); Sound.thud(1); if (last) Sound.explode(1); Game.addShake(last ? 1 : 0.55); Game.stop = last ? 0.14 : 0.07; if (last) Game.slowT = 0.3; Game.sfx(last ? 'ドカーン!!' : ['ドゴォッ!!', 'ズガァン!!'][this.hits % 2], last ? 2.3 : 1.6);
  },
  // 体当たり。速く動いている間に触れた敵を、はね飛ばす。大きな敵には痛手を与えて、はね返る
  ram(dt) {
    const P = Player, v = P.v, sp = V.len(v), L = this.level(); if (sp < SURGE.fast) return; const d = v.map((x) => x / sp), a = P.was;
    if ((this.ramT -= dt) < 0) { this.ramT = 0.045; this.trails.push({ a: a.slice(), b: P.p.map((x, i) => x - d[i] * 3), t: 0.1 }); if (P.grounded) Game.dust(Game.feet(), 1, 5, FLAME2); }
    for (const e of Enemies.list) {
      if (!Enemies.alive(e) || (e.kind === 'boss' && e.enter) || (e.ramT || 0) > Game.time) continue;
      const c = Enemies.center(e), big = e.kind === 'boss' || Enemies.giant(e), w = P.p.map((x, i) => x - a[i]), ww = V.dot(w, w), k = ww > 0 ? clamp(V.dot(c.map((x, i) => x - a[i]), w) / ww, 0, 1) : 0, q = a.map((x, i) => x + w[i] * k), R = this.body(e) + 1.5;
      if (Math.hypot(c[0] - q[0], c[2] - q[2]) > R || Math.abs(c[1] - q[1]) > (big ? Math.max(4, this.body(e) * 2.6) : 2.4 * (e.s || 1))) continue;
      e.ramT = Game.time + SURGE.again; Game.inv = Math.max(Game.inv, 0.4); this.rams++; const push = [d[0] * 55, 20, d[2] * 55], hit = c.map((x, i) => lerp(q[i], x, big ? 0.4 : 0.7)); e.inv = 0;
      if (e.kind === 'boss') Boss.hit(e, Math.max(3, Math.round(e.max * L[3] * SURGE.ram)), false); else { Enemies.hit(e, push, L[2] * (big ? SURGE.ram : 1)); if (!big && Enemies.alive(e)) { e.inv = 0; Enemies.hit(e, push, L[2]); } }      // 盾は、割ってから当てる
      Game.dust(hit, big ? 26 : 12, big ? 16 : 12, FLAME2); Game.dust(hit, 6, 9, C.yellow); this.rings.push({ p: hit, t: 0.1, R: big ? 9 : 5 }); Sound.ko(big ? 0.9 : 0.6); Sound.thud(1); Game.addShake(big ? 0.6 : 0.25); Game.stop = big ? 0.08 : 0.035;
      Game.sfx(this.rams > 2 && !big ? this.rams + '連発!!' : big ? 'ドゴォン!!' : 'ドカッ!!', big ? 1.9 : 1.3 + Math.min(0.6, this.rams * 0.1));
      if (big) { const o = V.norm([q[0] - c[0], 0, q[2] - c[2]]); this.pay(2); P.shove([o[0] * 26, 12, o[2] * 26]); P.canDouble = true; P.dashes = TUNE.dashes; return; }
    }
  },
  step(dt) {
    this.tired -= dt; this.rest -= dt; for (const l of [this.rings, this.trails]) { for (const o of l) o.t += dt; } this.rings = this.rings.filter((o) => o.t < 0.5); this.trails = this.trails.filter((o) => o.t < 0.35);
    if (!this.on) { if (this.level() && !Course.on() && !Game.trip && Level.noteT <= 0 && this.ready() && !Level.seen.surge && Enemies.list.length) this.news(); return; }
    if (Game.dead || Course.on() || Game.trip > 0) { this.stop(); return; }
    const P = Player, was = this.lit, m = this.move; this.t += dt; this.wait -= dt;
    if (!this.lit) { P.v[0] *= 0.93; P.v[2] *= 0.93; if (Math.random() < dt * 70) Game.dust(Game.feet(), 2, 8, FLAME2); return; }
    if (!was) { const L = this.level(); Game.sfx(L[1] + '倍だあああっ!!', 2.2); Sound.explode(0.6); Sound.roar(); Game.addShake(0.6); Game.crack(Game.feet(), 6); Game.dust(Game.feet(), 36, 16, FLAME2); this.rings.push({ p: P.p.slice(), t: 0, R: 9 }); Enemies.blast(...P.p, 6, 18, null, 1, new Set(Boss.e ? [Boss.e] : [])); }
    if (m) {
      const k = clamp((m.t += dt) / SURGE.fly, 0, 1), c = Enemies.center(m.e), d = c.map((x, i) => x - m.to[i]), yaw = Math.atan2(-d[0], -d[2]), turn = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw)); P.p = m.from.map((x, i) => lerp(x, m.to[i], k)); P.was = P.p.slice(); P.setV([0, 0, 0]); P.fallFrom = P.p[1]; P.airTime = 0.2;
      P.yaw = m.yaw + turn * k; if (!View.bird) P.pitch = lerp(m.pitch, clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.7, 0.7), k); if (k >= 1) { this.move = null; this.land(m); } return;
    }
    this.ram(dt); this.pay(SURGE.drain * dt); if (Math.random() < dt * 14) Game.dust(Game.feet(), 1, 4, FLAME2); if ((this.hum = (this.hum || 0) - dt) < 0) { this.hum = 0.22; Sound.burst(0.10, 500, 160, 0.26, 'lowpass'); }
    if (Game.hp <= SURGE.floor + 0.01) this.stop('体がもたない…!'); else if (this.t > SURGE.charge + SURGE.time) this.stop();
  },
  news() { const x = this.level()[1]; Level.tell('surge', Touch.on ? `<b>集中を覚えた！</b>「集中」で力が${x}倍。ものすごい速さで走り、体当たりで敵をはね飛ばせる。もう一度押すと、敵の前へ一瞬で動いて一撃` : `<b>集中を覚えた！</b>Z で力が${x}倍。ものすごい速さで走り、体当たりで敵をはね飛ばせる。もう一度 Z で、敵の前へ一瞬で動いて一撃`); },

  // ---- 絵 ----
  draw(t) {
    for (const o of this.trails) { const k = 1 - o.t / 0.35; for (const [x, y, w] of [[0, 0.3, 0.16], [0.3, -0.2, 0.07], [-0.3, 0, 0.07]]) Demon.ray([o.a[0] + x, o.a[1] + y, o.a[2] + x], [o.b[0] + x, o.b[1] + y, o.b[2] + x], w * k, w > 0.1 ? C.white : FLAME); }
    for (const o of this.rings) { const k = o.t / 0.5, R = o.R * (1 - (1 - k) ** 3), w = 0.5 * (1 - k), n = 32; for (let i = 0; i < n; i++) { const a = i / n * 6.283; Render.push(o.p[0] + Math.cos(a) * R, o.p[1], o.p[2] + Math.sin(a) * R, w * 0.5, w, R * 3.3 / n, i & 1 ? FLAME2 : C.white, 5, Q.yaw(-a)); } }
    if (!this.on || !View.bird) return; const p = Player.p, f = this.lit ? 1 : this.t / SURGE.charge, y0 = p[1] - Player.hh, b = VIEW.body;      // 一人称では、目の前をふさぐので画面のふちだけ赤くする
    for (let i = 0; i < 64; i++) {      // 体のまわりから、大きく燃え上がる
      const out = i % 4, u = (t * (1.5 + (i % 7) * 0.17) + i * 0.381) % 1, a = i * 2.399 + Math.sin(t * 5 + i) * 0.25, r = (0.75 + out * 0.17) * b * (1 - 0.62 * u * u) * (0.6 + 0.4 * f), h = Math.sin(Math.min(1, u * 1.25 + 0.12) * Math.PI) * (0.30 - out * 0.03) * b * f; if (h < 0.01) continue;
      Render.push(p[0] + Math.cos(a) * r, y0 + u * (3.9 - out * 0.5) * b, p[2] + Math.sin(a) * r, h * 0.42, h * 1.7, h * 0.42, out === 3 ? FLAME : out ? FLAME2 : C.yellow, 5, Q.yaw(a));
    }
    if (this.lit) { const w = 0.10 * (1 + Math.sin(t * 40) * 0.3); for (let i = 0; i < 3; i++) { const a = Math.floor(t * 14 + i * 7) * 2.4 + i * 2, r = 1.3 * b, q = [p[0] + Math.cos(a) * r, y0 + (0.6 + i * 0.8) * b, p[2] + Math.sin(a) * r], m = [q[0] * 0.6 + p[0] * 0.4 + 0.3, q[1] + 0.7 * b, q[2] * 0.6 + p[2] * 0.4]; Demon.ray(q, m, w * 0.6, C.white); } }
  },
  hud() {
    const L = this.level(), b = $('surge'), s = !L || Course.on() ? '' : this.on ? 'on' : this.rest > 0 || Game.hp < SURGE.need ? 'rest' : 'ok', left = Math.ceil(Math.max(0, this.rest)), key = s + (L ? L[1] : '') + (s === 'rest' ? left : ''); $('heat').style.opacity = this.on ? (0.55 + 0.25 * Math.sin(Game.time * 11)) * (this.lit ? 1 : this.t / SURGE.charge) : 0;
    if (key === this.key) return; this.key = key; b.hidden = !s; b.className = 'surge ' + s; b.textContent = s === 'on' ? '突撃' : '集中'; $('sk').hidden = !s; $('sk').className = s; $('sk').innerHTML = `集中 ×${L ? L[1] : ''} <kbd>${s === 'rest' && left ? left : 'Z'}</kbd>`;
  },
};
