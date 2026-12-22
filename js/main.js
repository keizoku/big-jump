'use strict';
// 入力・カメラ・演出・ゲームループ
const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

const input = { f: 0, r: 0, jump: false, sprint: false, beam: false, jumpPressed: false, dashPressed: false, hitPressed: false, beamPressed: false, saberPressed: false };
const BEAM_COLOR = [0.35, 0.82, 0.98];
const keys = new Set();
const TURN_SPEED = 2.6;   // 矢印キーで見回す速さ（ラジアン/秒）

const Game = {
  running: false, time: 0, turn: 0, shake: 0, dip: 0, roll: 0, fov: 80, bob: 0, lines: 0, parts: [], stars: [], stop: 0, hp: 100, inv: 0, dead: false, deadT: 0, hits: [], hitIdx: 0, best: 0,
  effects: true, sens: 1, trip: 0,

  feet() { return [Player.p[0], Player.p[1] - Player.hh, Player.p[2]]; },

  // 衝撃波：木箱や車と、敵の両方に効く
  blast(...a) { const n = Enemies.blast(...a); return Props.blast(...a) + n; },

  // ---- できごと ----
  onKo(e, combo) {
    const near = Math.max(Enemies.near(e), Beam.on ? 0.5 : 0);      // ビームなら遠くでも手応えを出す
    if (near <= 0) return;
    Sound.ko(0.3 + near * 0.7); this.addShake(0.3 * near); this.stop = 0.06;
    this.dust([e.p[0], e.p[1] - 0.3, e.p[2]], 8, 8, C.yellow);
    Extras.kill();
    this.sfx(combo > 1 ? combo + '連発!!' : ['ボカッ!!', 'ドカッ!!', 'バコーン!!'][Math.floor(Math.random() * 3)], Math.min(2, 1.15 + combo * 0.12));
  },
  onPoof(p, star, near, color) {
    this.dust(p, 14, 6); this.dust(p, 8, 9, star ? C.yellow : color);
    if (star) { this.stars.push({ p: p.slice(), t: 0 }); Sound.twinkle(0.3 + near * 0.7); } else Sound.pop(near);
  },
  onFoeHit(e) {
    Sound.clank(); Sound.thud(0.4); this.addShake(0.2); this.stop = 0.04;
    this.dust([e.p[0], e.p[1] + e.s, e.p[2]], 6, 7, C.yellow); this.sfx('ガキンッ!', 1);
  },
  onGuard(e, broken) {
    Sound.clank(); this.addShake(0.2); this.dust([e.p[0], e.p[1] + e.s, e.p[2]], broken ? 18 : 5, broken ? 10 : 6, broken ? C.metal : C.yellow);
    if (broken) { Sound.ko(0.6); this.stop = 0.06; }
    this.sfx(broken ? 'バリーン!!' : 'カキン!', broken ? 1.4 : 0.9);
  },
  onRide(kind) { Sound.mount(kind); this.sfx(kind === 'rhino' ? 'ドッシーン!!' : kind === 'bike' ? 'フワッ!!' : kind ? 'スイッ' : 'スタッ', kind === 'rhino' ? 1.7 : kind === 'bike' ? 1.4 : 0.9); this.dust(this.feet(), kind ? 14 : 5, 6, kind && kind !== 'rhino' ? JET : C.white); },
  onStomp() { Sound.whoosh(0.5); this.sfx('ムギュッ', 1); },

  // ---- 体力 ----
  hurt(damage, push) {                             // ダッシュ中と急降下中、当たった直後は無敵
    if (this.dead || this.inv > 0 || Player.dashT > 0 || Player.slamming) return;
    if (Ride.kind === 'rhino') { damage *= 0.5; push = [push[0] * 0.25, Math.min(push[1], 3), push[2] * 0.25]; }      // サイの上では、半分しか効かない
    damage = Math.round(damage); this.hp = Math.max(0, this.hp - damage); this.inv = 1.1;
    Player.shove(push); Sound.hurt(); this.addShake(0.6); this.sfx(damage > 20 ? 'ドガァッ!!' : 'ボコッ!', damage > 20 ? 1.4 : 1);
    this.hpMove(-damage);
    if (this.hp <= 0) { this.dead = true; this.deadT = 0; Beam.reset(); Player.charging = false; Player.charge = 0; Sound.over(); }
  },
  onSpare() { Sound.cell(); this.sfx('ガシャッ!', 1); this.replay($('en')); },             // 予備の電池に入れ替えた
  onCell(kept, p) { Sound.cell(); this.dust(p, 12, 7, CELL_COLOR); this.sfx(kept ? '予備 +1' : 'ギュイン!', 1); this.replay($('en')); },
  onEmpty() {                                      // エネルギー切れで撃とうとした
    Sound.empty(); Level.low = Math.max(Level.low, 2.5);
    if ($('en').animate) $('en').animate([0, -8, 7, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), 300);
  },
  heal(n) { const up = Math.min(100, this.hp + n) - this.hp; this.hp += up; if (up > 0) this.hpMove(up); },
  hpMove(d) {                                      // HPの増減を、画面のふち・数字・バーの揺れで知らせる
    const f = $('flash'), n = $('delta');
    f.classList.toggle('good', d > 0); this.replay(f);
    n.textContent = (d > 0 ? '+' : '−') + Math.abs(d); n.classList.toggle('good', d > 0); this.replay(n);
    if (d < 0 && $('life').animate) $('life').animate([0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), 350);
  },
  banner(title, text) { $('banner').innerHTML = `<b>${title}</b><span>${text}</span>`; this.replay($('banner')); },
  replay(el) { el.hidden = false; el.getAnimations().forEach((a) => { a.cancel(); a.play(); }); },
  onJump(c) {
    Sound.whoosh(c);
    if (c) { Sound.thud(c * 0.8); this.dust(this.feet(), 10 + c * 30, 5 + c * 12); this.addShake(c * 0.5); this.sfx(c > 0.75 ? 'ドンッ!!' : 'ダンッ', 0.8 + c * 0.6); this.crack(this.feet(), c > 0.5 ? 2 + c * 4 : 0); if (c > 0.5) this.blast(...this.feet(), 3 + c * 4, 8 * c); }
  },
  onBounce(vin, up) {                              // トランポリンで跳ね返った
    Sound.tone(0.06 + Math.min(0.2, up * 0.004), 140 + up * 4, 260 + up * 9, 0.16, 'sine');
    if (up > 30) { this.sfx(up > 55 ? 'ボヨヨーン!!' : 'ボヨーン!', 0.8 + up * 0.012); this.dust(this.feet(), 10, 5, C.white); }
    Level.tell('bounce', Touch.on ? '<b>トランポリンの世界</b>ジャンプを押したまま着地すると、どんどん高く跳ねる。離すと低くなる' : '<b>トランポリンの世界</b>スペースを押したまま着地すると、どんどん高く跳ねる。離すと低くなる');
  },
  onDouble() { Sound.whoosh(0.6); Sound.tone(0.2, 300, 700, 0.15, 'triangle'); this.dust(this.feet(), 10, 5); this.sfx('タンッ', 0.8); },
  onWallKick(n) { Sound.thud(0.4); Sound.whoosh(0.7); this.dust([Player.p[0] - n[0] * 0.4, Player.p[1] - 0.5, Player.p[2] - n[2] * 0.4], 14, 6); this.addShake(0.15); this.sfx('ダンッ!', 1); },
  onWallStart() { Sound.step(1); },
  onDash() { Sound.whoosh(1); this.addShake(0.12); this.sfx('シュバッ', 1); },
  onSlamStart() { Sound.whoosh(1); },
  onBeam(c, dur) {
    Sound.beam(c, dur); this.addShake(0.3 + c * 0.4);
    this.sfx(c > 0.6 ? 'ズギャアアッ!!' : c ? 'ズバァッ!!' : 'ビシュッ!', 0.9 + c * 0.8);
    if (Player.grounded) this.dust(this.feet(), 6 + c * 24, 5 + c * 9);
  },
  onBeamHit(p, c, first) {
    if (c || !Beam.hurt.size) this.blast(...p, 3 + c * 5, 14 + c * 20, null, 1, Beam.hurt); else Props.blast(...p, 3, 14);
    this.dust([p[0], p[1] - 0.2, p[2]], 7 + c * 10, 7 + c * 8); this.dust(p, 4, 9, BEAM_COLOR);
    const near = clamp(1 - Beam.len / 120, 0.15, 1);
    Sound.thud((0.3 + c * 0.5) * near);
    if (first) { const f = World.floorBelow(p[0], p[1] + 1.2, p[2]); if (p[1] - f < 1.2) this.crack([p[0], f, p[2]], 2 + c * 5); }
  },
  onBump(speed, b) { Sound.thud(clamp(speed / 60, 0.2, 0.8)); this.addShake(speed / 120); if (speed > 16) this.sfx(b.car ? 'ガシャン!' : 'バキッ', 0.9); },
  onStep(speed) { if (Ride.kind) return; Sound.step(speed / 25); if (speed > 14) this.dust(this.feet(), 2, 2); },
  onLand(speed, drop, slam) {
    if (drop >= 50 && !Course.on() && !Ride.kind) { this.dip = 0.75; Extras.meteor(this.feet(), drop); return; }      // メテオ踏みつけ
    this.dip = Math.min(0.75, speed * 0.012);
    const power = clamp((speed - 12) / 70, 0, 1);
    Sound.thud(slam ? 1 : power);
    if (slam) {
      const r = clamp(7 + drop * 0.13, 7, 24);
      this.blast(...this.feet(), r, clamp(14 + drop * 0.2, 14, 38), null, 2);
      this.crack(this.feet(), r * 0.8); this.dust(this.feet(), 70, 10 + r); this.addShake(0.9); this.sfx('ズドォォン!!', 1.7);
    } else if (speed > 28) {
      this.blast(...this.feet(), 3 + power * 7, power * 16);
      this.crack(this.feet(), 1.5 + power * 5.5); this.dust(this.feet(), 12 + power * 30, 5 + power * 12); this.addShake(power * 0.8); this.sfx(power > 0.45 ? 'ズンッ!!' : 'ズザッ', 0.9 + power * 0.5);
    } else if (speed > 12) this.dust(this.feet(), 6, 3);
  },

  addShake(a) { this.shake = Math.min(1, this.shake + a); },
  crack(p, r) { if (r > 0) { this.hits[this.hitIdx] = { p, r, t: this.time }; this.hitIdx = (this.hitIdx + 1) % 8; } },
  dust(p, n, speed, c = C.white) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.8);
      this.parts.push({ p: [p[0] + Math.cos(a) * 0.4, p[1] + 0.15, p[2] + Math.sin(a) * 0.4], v: [Math.cos(a) * s, Math.random() * speed * 0.45, Math.sin(a) * s], y: p[1] + 0.05, s: 0.05 + Math.random() * (0.05 + 0.009 * speed), life: 0.5 + Math.random() * 0.6, t: 0, q: Q.yaw(a), c });
    }
    if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
  },
  sfx(text, size) {                                // 擬音の書き文字
    if (!this.effects) return;
    if (/[ぁ-ん]/.test(text) && text.length > 6) size = Math.min(size, 13 / text.length);      // 長いせりふは、画面からはみ出さない大きさに
    const e = document.createElement('div'), side = this.sfxSide = -(this.sfxSide || 1);   // 左右交互に出して重ならせない
    e.className = 'sfx'; e.textContent = text;
    e.style.left = 50 + side * (15 + Math.random() * 7) + '%'; e.style.top = 24 + Math.random() * 34 + '%';
    e.style.fontSize = size * 6 + 'vmin'; e.style.setProperty('--r', side * (6 + Math.random() * 8) + 'deg');
    $('sfx').append(e);
    while ($('sfx').children.length > 2) $('sfx').firstChild.remove();
    setTimeout(() => e.remove(), 750);
  },

  // ---- 進める ----
  acc: 0, tick: 0,
  update(dt) {
    if (Flight.now) { Flight.now.update(dt); return; }
    input.f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    input.r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    input.f += Touch.f; input.r += Touch.r;
    let turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    if (Spiral.on() && Spiral.onStair()) {      // らせん階段の上：左右は「次の分かれ道でどちらへ行くか」を選ぶだけ。横へは動かない
      const s = -turn || (Math.abs(input.r) > 0.4 ? Math.sign(input.r) : 0);
      if (s) Spiral.choose(s);
      input.r = 0; turn = 0;
    }
    this.turn = damp(this.turn, turn * TURN_SPEED, 14, dt);   // 左右の矢印キーで見回す
    Player.yaw += this.turn * dt;
    input.beam = keys.has('Mouse') || keys.has('KeyE') || Touch.beam;
    input.jump = keys.has('Space') || Touch.jump; input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Touch.sprint;
    if (this.dead) {                               // やられたら操作を止め、少しして結果を出す
      this.deadT += dt; keys.clear(); Touch.clear();
      Object.assign(input, { f: 0, r: 0, jump: false, sprint: false, beam: false, jumpPressed: false, dashPressed: false, hitPressed: false, beamPressed: false, saberPressed: false });
      if (this.deadT > 1.6) { gameOver(); return; }
    }
    this.inv -= dt;
    if (this.trip > 0) {                           // 次の場所へ移る。画面が白くなっている間に入れ替える
      const was = this.trip; this.trip -= dt * 1.1; this.inv = Math.max(this.inv, 1);
      if (was > 0.5 && this.trip <= 0.5) travel();
    }
    this.beatT = this.hp > 0 && this.hp <= 30 ? (this.beatT || 0) - dt : 0;       // 残りわずかになると鼓動が鳴る
    if (this.beatT < 0) { this.beatT = 1; Sound.beat(); }
    const H = 1 / 120;
    this.stop -= dt;
    this.slowT = (this.slowT || 0) - dt;
    this.acc += Math.min(dt, 0.1) * (this.dead ? 0.35 : this.stop > 0 && this.effects ? 0.1 : this.slowT > 0 ? 0.3 : 1);   // 当たった瞬間だけ時間をほぼ止める
    while (this.acc >= H) {
      this.acc -= H; this.time += H;
      Player.step(H, input); Beam.input(H, input); Saber.input(H, input); Saber.step(H); Extras.step(H); Ult.step(H);
      input.jumpPressed = input.dashPressed = input.hitPressed = input.beamPressed = input.saberPressed = false;
      if (Course.on()) { if (this.tick++ & 1) { Props.step(H * 2); Course.step(H * 2); Enemies.step(H * 2); Attacks.step(H * 2); Items.step(H * 2); Level.tick(H * 2); } } else if (this.tick++ & 1) { Ride.step(H * 2); Props.step(H * 2); Wreck.step(H * 2); Enemies.step(H * 2); River.step(H * 2); Beam.step(H * 2); Shots.step(H * 2); Attacks.step(H * 2); Items.step(H * 2); Cells.step(H * 2); Level.tick(H * 2); }
    }
    for (const p of this.parts) {
      p.t += dt; const d = Math.exp(-3 * dt);
      p.v[0] *= d; p.v[2] *= d; p.v[1] -= 5 * dt;
      for (let i = 0; i < 3; i++) p.p[i] += p.v[i] * dt;
      p.p[1] = Math.max(p.p[1], p.y);
    }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const s of this.stars) s.t += dt;
    this.stars = this.stars.filter((s) => s.t < 0.7);

    const P = Player, sp = V.len(P.v), right = [Math.cos(P.yaw), 0, -Math.sin(P.yaw)], fx = this.effects;
    this.shake = Math.max(0, this.shake - dt * 1.8); this.dip = damp(this.dip, 0, 8, dt);
    const still = View.calm || View.bird;             // 酔い止め中は、揺れ・傾き・視野の変化・上下動を止める
    View.update(dt);
    this.roll = still ? 0 : damp(this.roll, P.wall ? V.dot(P.wall, right) * -0.22 : fx ? -V.dot(P.v, right) * 0.0012 : 0, 9, dt);
    this.fov = still ? 80 : damp(this.fov, 80 + (fx ? clamp(sp - 10, 0, 80) * 0.36 : 0) - Math.max(P.charge, Beam.charge * 0.7) * 9, 8, dt);
    this.lines = damp(this.lines, fx && !still ? clamp((sp - 24) / 55, 0, 1) : 0, 10, dt);
    if (P.grounded) this.bob += Math.hypot(P.v[0], P.v[2]) * dt;
    this.best = Math.max(this.best, P.p[1] - P.hh);
    Sound.engine(this.dead || Ride.kind === 'rhino' ? null : Ride.kind, Math.hypot(P.v[0], P.v[2]), Math.abs(Ride.lean));
    Sound.update(sp, Math.max(P.charge, Beam.charge)); Mood.step(dt); Music.step();
  },

  draw() {
    if (Flight.now) { Flight.now.draw(); return; }
    Space.dress(false);
    const P = Player, t = this.time, still = View.calm || View.bird, at = P.at(clamp(this.acc * 120, 0, 1)), sh = this.effects && !still ? this.shake * this.shake : 0, wob = (k) => Math.sin(t * 61 * k + k * 9) * Math.cos(t * 37 + k);
    const bob = P.grounded && this.effects && !still ? Math.sin(this.bob * 1.3) * 0.035 * clamp(Math.hypot(P.v[0], P.v[2]) / 9, 0, 1) : 0;
    const yaw = P.yaw + wob(1.1) * sh * 0.03, pitch = P.pitch + wob(1.7) * sh * 0.04, roll = this.roll + (this.dead && !still ? Math.min(1, this.deadT * 1.6) * 0.5 : 0) + wob(0.8) * sh * 0.03;
    const cp = Math.cos(pitch); let fwd = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)], u0 = V.cross(r0, fwd), c = Math.cos(roll), s = Math.sin(roll);
    let right = r0.map((x, i) => x * c + u0[i] * s), up_ = u0.map((x, i) => x * c - r0[i] * s); let up = up_;
    let eye = [at[0] + wob(1.3) * sh * 0.1, at[1] + 0.72 + (Ride.kind ? Ride.stats().lift : 0) + P.eye + bob - River.sink * 0.45 - this.dip * (still ? 0.2 : 1) - P.charge * (still ? 0.12 : 0.5) - (this.dead ? Math.min(1, this.deadT * 1.6) * 1.1 : 0) + wob(0.6) * sh * 0.15, at[2]];

    let fov = this.fov * Math.PI / 180;
    if (Touch.on) fov = Math.min(fov, 2 * Math.atan(Math.tan((this.fov + 26) * Math.PI / 360) / Math.max(1, innerWidth / innerHeight)));   // 横長の画面で広がりすぎないように
    if (View.bird) { const b = View.camera(); ({ eye, right, up, fwd } = b); fov = b.fov * Math.PI / 180; }
    this.cam = { eye, right, up, fwd, ty: Math.tan(fov / 2), tx: Math.tan(fov / 2) * innerWidth / innerHeight };
    Render.begin();
    if (View.bird) View.floors();
    for (const b of Props.list) {
      if (!b.car) { Render.push(...b.p, ...b.h, b.color, 0, b.q); continue; }
      const part = (x, y, z, hx, hy, hz, col) => { const o = Q.rot(b.q, [x, y, z]); Render.push(b.p[0] + o[0], b.p[1] + o[1], b.p[2] + o[2], hx, hy, hz, col, 0, b.q); };
      part(0, -0.13, 0, 0.95, 0.32, 2.1, b.color); part(0, 0.42, 0.15, 0.8, 0.28, 1.15, C.white); part(0, 0.42, 0.15, 0.82, 0.19, 0.95, C.navy); part(0, 0.42, 0.15, 0.65, 0.2, 1.17, C.navy);
      for (const x of [-0.85, 0.85]) for (const z of [-1.3, 1.3]) part(x, -0.4, z, 0.14, 0.3, 0.3, C.navy);
    }
    for (const p of this.parts) { const k = p.s * (1 - (p.t / p.life) ** 2); Render.push(...p.p, k, k, k, p.c, 0, p.q); }
    Wreck.draw(t); Enemies.draw(); Shots.draw(t); Attacks.draw(t); Items.draw(t); Cells.draw(t);
    for (const s of this.stars) {                      // 空の彼方でキラーン
      const k = Math.sin(Math.min(1, s.t / 0.7) * Math.PI) * clamp(Math.hypot(s.p[0] - P.p[0], s.p[1] - P.p[1], s.p[2] - P.p[2]) * 0.06, 1, 6), a = s.t * 2.5, c = Math.cos(a / 2), n = Math.sin(a / 2), y = Q.yaw(yaw);
      const q = [y[1] * n, y[1] * c, y[3] * n, y[3] * c];   // カメラの方を向けて回す
      Render.push(...s.p, k, k * 0.1, 0.02, C.yellow, 5, q); Render.push(...s.p, k * 0.1, k, 0.02, C.yellow, 5, q); Render.push(...s.p, k * 0.24, k * 0.24, 0.03, C.white, 5, q);
    }

    let aim = [0, 0, 0, 0];
    if (P.charging && P.charge > 0.18) {
      const { path, end } = P.predict(P.launchVelocity(P.charge, input));
      for (let i = 5; i < path.length; i += 3) { const k = View.bird ? 0.2 : 0.07 + i * 0.0022; Render.push(...path[i], k, k, k, C.yellow, 5, [0, 0, 0, 1]); }
      if (end) aim = [...end, 1];
    }

    Ride.draw(at, t); if (Course.on()) Course.draw(at, t, this.cam);
    if (View.bird) View.body(at, t);
    Mood.draw(); Ult.draw(t); Saber.draw(this.cam); Extras.draw(t); Extras.drawGhost();
    // 一人称では、自分の影だけを描く
    const q = Q.yaw(P.yaw), sw = P.grounded ? Math.sin(this.bob * 1.3) * 0.35 * clamp(V.len(P.v) / 9, 0, 1) : 0.25, base = this.count0 = Render.count;
    if (!View.bird) for (const [x, y, z, a, b, d] of [[0, 0.68, 0, 0.16, 0.18, 0.16], [0, 0.2, 0, 0.24, 0.3, 0.14], [-0.13, -0.5, sw, 0.1, 0.4, 0.12], [0.13, -0.5, -sw, 0.1, 0.4, 0.12], [-0.34, 0.2, -sw, 0.08, 0.3, 0.1], [0.34, 0.2, sw, 0.08, 0.3, 0.1]]) {
      const o = Q.rot(q, [x, y, z]);
      Render.push(P.p[0] + o[0], P.p[1] + o[1], P.p[2] + o[2], a, b, d, C.navy, 0, q);
    }

    const fl = World.floorBelow(P.p[0], P.p[1] - P.hh, P.p[2]), hits = new Float32Array(32), ages = new Float32Array(8);
    this.hits.forEach((h, i) => { if (t - h.t < 12) hits.set([...h.p, h.r], i * 4); ages[i] = t - h.t; });
    Render.frame({ p: eye, right, up, fwd, fov, focus: View.bird && at },
      { cut: View.bird ? [at[0], P.p[1] - P.hh, at[2], 0.5] : [0, 0, 0, 0], mark: [P.p[0], fl, P.p[2], P.grounded ? 0 : P.p[1] - P.hh - fl], aim, hits, ages, lines: this.lines, focus: V.norm(P.v), beam: this.beamView(eye, right, up, fwd, fov) }, t, Render.count - base);
    this.hud();
  },

  // 世界の点が画面のどこに映るか（中央が 0、端が ±1）。後ろなら null
  // 一人称：画面に映っていない近くの敵を、その向きの画面のふちに赤い弧で出す（上が前、下が後ろ）。すぐ後ろなら「うしろ!!」と音
  behind() {
    const P = Player, arcs = $('behind').children, list = [];
    if (!View.bird && !this.dead && this.cam) for (const e of Enemies.list) {
      if (!Enemies.alive(e)) continue;
      const c = Enemies.center(e), d = Math.hypot(c[0] - P.p[0], c[1] - P.p[1], c[2] - P.p[2]), far = e.kind === 'boss' || e.kind === 'rhino' || Enemies.giant(e) ? 45 : 28;
      if (d > far) continue;
      const s = this.toScreen(c);
      if (s && Math.abs(s.x) < 0.9 && Math.abs(s.y) < 0.9) continue;       // 見えている敵は出さない
      const dx = c[0] - P.p[0], dz = c[2] - P.p[2], a = Math.atan2(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw));
      list.push({ a, k: 1 - d / far, d });
    }
    list.sort((x, y) => x.d - y.d);
    const R = Math.min(innerWidth, innerHeight) * 0.4;
    for (let i = 0; i < 4; i++) {
      const el = arcs[i], o = list[i];
      el.style.display = o ? 'block' : 'none';
      if (!o) continue;
      el.style.transform = `rotate(${o.a}rad) translateY(${-R}px)`;
      el.style.opacity = (0.35 + o.k * 0.65).toFixed(2);
      el.classList.toggle('close', o.d < 9);
    }
    const back = list.find((o) => o.d < 9 && Math.abs(o.a) > 1.9), now = performance.now();
    arcs[4].hidden = !back;
    if (back && !this.backOn && now - (this.backAt || 0) > 1500) { this.backAt = now; Sound.tone(0.22, 1250, 820, 0.12, 'square'); setTimeout(() => Sound.tone(0.22, 1250, 820, 0.12, 'square'), 140); }
    this.backOn = !!back;
  },

  toScreen(p) {
    const c = this.cam, d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], z = V.dot(d, c.fwd);
    return z < 0.1 ? null : { x: V.dot(d, c.right) / z / c.tx, y: V.dot(d, c.up) / z / c.ty, z };
  },

  // 鳥瞰：場所の札。画面の外なら、その方向のふちに矢印つきで出す
  birdMark(el, p, name) {
    const s = this.toScreen(p), P = Player.p, r = this.cam.right, d = [p[0] - P[0], 0, p[2] - P[2]], dx = V.dot(d, r), dy = d[0] * r[2] - d[2] * r[0];
    const out = !s || Math.abs(s.x) > 0.84 || s.y > 0.5 || s.y < -0.7, l = Math.hypot(d[0], d[2]) || 1;
    const k = 1 / Math.max(Math.abs(dx) / l / 0.84, Math.abs(dy) / l / (dy > 0 ? 0.42 : 0.66)), x = out ? dx / l * k : s.x, y = out ? dy / l * k : s.y;
    el.style.transform = `translate(${clamp((x + 1) / 2 * innerWidth, 72, innerWidth - 72)}px, ${(1 - y) / 2 * innerHeight}px)`;
    el.firstElementChild.textContent = (out ? (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '▶ ' : '◀ ') : dy > 0 ? '▲ ' : '▼ ') : '') + name + ' ' + V.len([0, 1, 2].map((i) => p[i] - P[i])).toFixed(0) + 'm';
  },

  // 画面の手前下から伸びるビームと、溜めている間の光の玉
  beamView(eye, right, up, fwd, fov) {
    if (!Beam.on && !(Beam.charging && Beam.charge > 0.06)) return null;
    if (View.bird) {                                  // 鳥瞰では主人公の手から出る
      const f = Player.look(), h = [0, 1, 2].map((i) => Player.p[i] + f[i] * 1.1 + (i === 1 ? 0.3 : 0)), e = Beam.eye(), k = Beam.swell();
      if (!Beam.on) return { o: h, d: f, len: 0, ball: 0.2 + Beam.charge * 0.6, r: 1 };
      const d = e.map((x, i) => x + Beam.dir[i] * Beam.len - h[i]);
      return { o: h, d: V.norm(d), len: V.len(d), ball: (0.35 + Beam.c * 0.8) * k, r: Beam.radius() * k };
    }
    const dn = Math.tan(fov / 2) * 0.75 * (Beam.on ? 1.3 : 0.66), o = eye.map((x, i) => x + fwd[i] * 0.75 - up[i] * dn);
    if (!Beam.on) return { o, d: fwd, len: 0, ball: 0.03 + Beam.charge * 0.075, r: 1 };
    const e = Beam.eye(), end = e.map((x, i) => x + Beam.dir[i] * Beam.len), d = end.map((x, i) => x - o[i]), k = Beam.swell();
    return { o, d: V.norm(d), len: V.len(d), ball: (0.1 + Beam.c * 0.2) * k, r: Beam.radius() * k };
  },

  hud() {
    const P = Player, charge = Math.max(P.charge, Beam.charge), e = Beam.target, s = Beam.live(e) && this.toScreen(Beam.mid(e)), L = $('lock');
    if (L.hidden = !s) this.locked = null;
    else {                                             // ロックオンの枠を敵に重ねる
      L.classList.toggle('item', !!e.item); L.classList.toggle('thing', !!(e.car || e.spot)); if (e.car || e.spot) Level.found(e);
      const size = Math.max(34, (e.kind === 'boss' ? 1.2 : Enemies.giant(e) ? 0.9 : 2.3) * (e.s || 1.5) / s.z / this.cam.ty * innerHeight / 2);
      L.style.transform = `translate(${(s.x + 1) / 2 * innerWidth}px, ${(1 - s.y) / 2 * innerHeight}px)`;
      L.style.setProperty('--s', size + 'px');
      if (this.locked !== e) { this.locked = e; L.firstElementChild.getAnimations().forEach((a) => { a.cancel(); a.play(); }); }
    }
    const me = View.bird && this.toScreen(P.p);         // 鳥瞰では、溜めの輪を主人公のまわりに出す
    $('reticle').style.transform = me ? `translate(${me.x / 2 * innerWidth}px, ${-me.y / 2 * innerHeight}px) scale(1.3)` : '';
    $('tunnel').style.opacity = View.tunnel;
    $('wipe').style.opacity = this.trip > 0 ? clamp(1.6 - Math.abs(this.trip - 0.5) * 3.2, 0, 1) : 0;
    $('ride').hidden = !Ride.kind; $('mount').hidden = Ride.kind !== 'rhino' || this.dead; if (Ride.kind === 'rhino') { $('mount').querySelector('i').style.width = clamp(Ride.left / RIDES.rhino.time, 0, 1) * 100 + '%'; $('mount').classList.toggle('low', Ride.left < 4); }
    $('alt').textContent = Math.max(0, P.p[1] - P.hh).toFixed(0);
    $('spd').textContent = (V.len(P.grounded ? [P.v[0], 0, P.v[2]] : P.v) * 3.6).toFixed(0);
    $('best').textContent = this.best.toFixed(0);
    $('kills').textContent = Enemies.kills;
    const set = (id, v) => { if (this['_' + id] !== v) { this['_' + id] = v; $(id).innerHTML = v; return true; } };
    set('lv', 'LEVEL ' + Level.n); set('left', Course.on() ? `ドアまで<b>${Course.left().toFixed(0)}</b>m` : Level.c.boss ? 'ボス戦' : `あと<b>${Level.c.quota - Level.got}</b>体`);
    set('hpn', Math.ceil(this.hp));
    const fork = Spiral.on() && !Course.done && !this.dead ? Spiral.forkText() : ''; $('fork').hidden = !fork; if (fork && $('fork').innerHTML !== fork) $('fork').innerHTML = fork;      // らせん階段の分かれ道
    $('clash').hidden = !Demon.clash; if (Demon.clash) $('clash').querySelector('i').style.width = clamp(Demon.clash.k, 0, 1) * 100 + '%';
    const door = Course.on() && !Course.done && !this.dead ? Course.near() : null;      // 空のコースでは、行きやすいドアを矢印で指す
    $('arrow').hidden = !door;
    if (door) {
      const y = P.yaw, dx = door.x - P.p[0], dz = door.z - P.p[2], far = Math.hypot(dx, dz), down = P.p[1] - P.hh - door.y;
      const a = far < 4 ? (down > 1 ? 180 : 0) : Math.atan2(Math.cos(y) * dx - Math.sin(y) * dz, -Math.sin(y) * dx - Math.cos(y) * dz) * 180 / Math.PI;
      $('arrow').firstChild.style.transform = `rotate(${a.toFixed(0)}deg)`;
      const L = Course.land, aim = L && L.door;
      $('arrow').lastChild.textContent = aim ? (L.door.gold ? '◎ このまま金のドアに着地!' : '◎ このままドアに着地!') : (door.gold ? '金のドア ' : 'ドア ') + (far < 4 ? '' : far.toFixed(0) + 'm 先') + (Math.abs(down) > 2 ? (far < 4 ? '' : '・') + Math.abs(down).toFixed(0) + (down > 0 ? 'm 下' : 'm 上') : far < 4 ? 'すぐそこ' : '');
      $('arrow').classList.toggle('gold', door.gold);
    }
    for (const id of ['hp', 'lag']) $(id).style.transform = `scaleX(${this.hp / 100})`;
    const low = this.hp <= 30; $('life').classList.toggle('mid', this.hp <= 60 && !low); $('life').classList.toggle('low', low); $('danger').hidden = !low;
    const b = Boss.e || Dino.big(); $('boss').hidden = !b; $('hud').classList.toggle('fight', !!b);
    if (b) { set('bname', b.kind === 'rex' ? 'ティラノサウルス' : b.kind === 'mantis' ? '巨大カマキリ' : b.demon ? ['大魔王', '大魔王・真の姿', '大魔王・最終形態'][(b.form || 1) - 1] : Boss.name()); $('bhp').style.transform = $('blag').style.transform = `scaleX(${b.hp / b.max})`; $('boss').classList.toggle('open', b.state === 'tired' || b.state === 'dizzy' || b.state === 'stuck'); }
    $('dread').style.opacity = this.effects || Cyborg.dread < 0.02 ? Cyborg.dread : 0.3 * Cyborg.dread;
    const en = Cells.energy; $('ebar').style.transform = `scaleX(${en / CELL.max})`; $('en').classList.toggle('low', en <= CELL.low && !Cells.spare); set('spare', '<u></u>'.repeat(Cells.spare)); $('beam').classList.toggle('empty', en < CELL.tap);
    $('ubar').style.transform = `scaleX(${Ult.g / 100})`; const full = Ult.g >= 100; $('en').classList.toggle('full', full); $('ult').hidden = !full;
    const cell = en <= CELL.low && !Cells.spare && !this.dead && Cells.nearest(), mk = $('cell');   // 電池の場所。画面の外なら、ふちに出して向きを知らせる
    if (mk.hidden = !cell) ; else {
      const s = this.toScreen(cell.p), d = [cell.p[0] - this.cam.eye[0], 0, cell.p[2] - this.cam.eye[2]], side = Math.sign(V.dot(d, this.cam.right)) || 1, out = !s || Math.abs(s.x) > 0.86;
      if (View.bird) this.birdMark(mk, cell.p, '電池'); else {
      mk.style.transform = `translate(${clamp(((out ? side * 0.86 : s.x) + 1) / 2 * innerWidth, 72, innerWidth - 72)}px, ${(1 - (out ? 0 : clamp(s.y, -0.5, 0.45))) / 2 * innerHeight}px)`;
      mk.firstElementChild.textContent = (out && side < 0 ? '◀ ' : '') + '電池 ' + V.len([0, 1, 2].map((i) => cell.p[i] - P.p[i])).toFixed(0) + 'm' + (out && side > 0 ? ' ▶' : '');
      }
    }
    const sky = Course.on(), wolf = sky && !this.dead && Course.wolfNear;      // 空のコース：得点、記録、近くの狼、速さ
    set('score', sky ? `★<b>${Course.score}</b>` : ''); $('skyrec').hidden = !(sky && Course.recT > 0 && Course.rec); if (sky) set('skyrec', Course.rec);
    $('wolf').hidden = !wolf; if (wolf) { this.birdMark($('wolf'), Enemies.center(wolf.e), wolf.e.kind === 'gorilla' ? 'ゴリラ' : '狼'); $('wolf').classList.toggle('close', wolf.d < 12); }
    $('rush').style.opacity = sky ? Course.rush * 0.9 : 0;
    this.behind();
    const foe = View.lost(); $('foe').hidden = !foe;
    if (foe) this.birdMark($('foe'), Enemies.center(foe), '敵');
    const g = Level.guide(); $('guide').hidden = !g;
    if (g && set('guide', g)) this.replay($('guide'));
    $('ring').style.strokeDashoffset = 100 - charge * 100;
    $('reticle').classList.toggle('full', charge >= 1);
    if (this.sky !== Course.on()) { this.sky = Course.on(); document.body.classList.toggle('course', this.sky); }
    if (Touch.on) $('hit').hidden = P.grounded || P.airTime < 0.15;     // 急降下は空中でだけ出す
    $('d1').classList.toggle('off', P.dashes < 1); $('d2').classList.toggle('off', P.dashes < 2); $('dj').classList.toggle('off', !P.canDouble);
  },
};

// ---- 画面と入力 ----
let everPlayed = false, freeLook = false, everLocked = false, drag = false, last = 0, slow = 0, slowFrom = 0;

function play() {
  if (Game.dead) restart(Level.n, true);
  everPlayed = true;
  Sound.start();
  if (Touch.on) {
    const root = document.documentElement;          // Android は全画面・横向きにする（iPad の全画面は下スワイプで終わってしまうので使わない）
    if (/Android/.test(navigator.userAgent)) try { root.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape'))?.catch(() => {}); } catch {}
    resume();
    return;
  }
  const fail = () => {                            // マウス固定が使えない環境ではドラッグで見回す
    if (everLocked) $('note').textContent = 'もう一度クリックしてください';
    else { freeLook = true; resume(); }
  };
  if (freeLook || !Render.canvas.requestPointerLock) { freeLook = true; resume(); return; }
  try { const r = Render.canvas.requestPointerLock(); if (r && r.catch) r.catch(fail); } catch { fail(); }
}
function resume() { Game.running = true; last = 0; $('note').textContent = ''; $('menu').hidden = true; $('hud').hidden = false; document.body.classList.add('playing');
  if (Game.intro && Speeder.on()) { Game.intro = false; Game.banner(`第${Level.n}波`, '森を駆け抜けろ！ 追っ手を倒せ'); }
  if (Game.intro && Space.on()) { Game.intro = false; Game.banner(`第${Level.n}波`, '宇宙へ！ 敵の編隊を撃ち落とせ'); }
  if (Game.intro) { Game.intro = false; Game.banner('LEVEL ' + Level.n, Level.c.boss ? Boss.name() + 'が来る！ 倒せば次のレベルへ' : Course.on() ? '敵に触られたら終わり！ ドアに逃げ込め' : `ロボを${Level.c.quota}体倒そう`); }
}
function pause() { if (!Game.running) return; Game.running = false; keys.clear(); Touch.clear(); Beam.reset(); Sound.pause(); document.body.classList.remove('playing'); menuText(); $('again').hidden = false; $('menu').hidden = false; $('menu').scrollTop = 0; $('go').focus(); }

// level から始める。keep なら撃破数などを引き継ぐ（やられた後のやりなおし）
function restart(level = 1, keep = false) {
  Game.trip = 0;
  if (!keep) Demon.resume = 1; else if (Game.dead && Boss.e && Boss.e.demon) Demon.resume = Boss.e.form || 1;      // 大魔王には、負けた時の姿から挑み直す
  Ult.reset(keep); Mood.reset();
  Level.set(level);
  const own = { space: Space, speeder: Speeder }[World.sceneFor(level)];      // 宇宙と森の疾走は別の遊び（js/space.js、js/speeder.js）
  if (own) {
    if (World.scene !== World.choice) World.load(World.choice);
    Boss.reset(); Enemies.list = []; Props.list = []; Ride.kind = Ride.rhino = null; Ride.list = []; Beam.reset(); Saber.reset(); Cells.list = []; Player.reset(); View.reset();
    Shots.list = []; Attacks.list = []; Attacks.waves = []; Items.list = []; Game.hits = []; Game.stars = []; Game.parts = [];
    Game.hp = 100; Game.inv = 0; Game.dead = false; Game.intro = true; $('banner').hidden = $('flash').hidden = $('delta').hidden = true;
    own.reset(keep); menuText(); return;
  }
  if (World.broken || World.scene !== World.sceneFor(level) || World.scene === 'sky' || !World.boxes.length) World.load(World.sceneFor(level));
  Player.reset(); View.reset(); Props.spawn(); Wreck.reset(); Beam.reset(); Saber.reset();
  if (keep) Enemies.stage(); else { Enemies.spawn(); Game.best = 0; }
  Shots.list = []; Attacks.list = []; Attacks.waves = []; Items.list = []; Game.hits = []; Game.stars = [];
  Ride.kind = null;
  Ride.reset(); Cells.reset(); Level.low = 0; Game.sky = null;
  Game.hp = 100; Game.inv = 0; Game.dead = false;
  $('banner').hidden = $('flash').hidden = $('delta').hidden = true;
  Game.intro = true;
  menuText();
}
// 遊んでいる途中で次の場所へ移る。体力・エネルギー・乗り物はそのまま
function travel() {
  const { energy, spare } = Cells;
  if (Ride.kind === 'rhino') { Ride.kind = Ride.rhino = null; }      // サイは、次の場所へは連れていけない
  World.load(World.sceneFor(Level.n)); Mood.reset(); Ult.reset(true); Player.reset(); View.reset(); Props.spawn(); Wreck.reset(); Beam.reset(); Saber.reset(); Enemies.stage();
  Shots.list = []; Attacks.list = []; Attacks.waves = []; Items.list = []; Game.hits = []; Game.stars = []; Game.parts = [];
  Ride.reset(); Cells.reset(); Cells.energy = energy; Cells.spare = spare;
}
// メニューの見出しとボタンを、いまの状況に合わせる
function menuText() {
  const over = Game.dead, n = Level.n;
  $('logo').hidden = over; $('over').hidden = !over; $('over').textContent = over ? (Course.on() && Course.got ? 'つかまった…' : 'やられた…') : '';
  $('result').hidden = !over;
  $('result').textContent = `Level ${n} ・ 撃破 ${Enemies.kills}体 ・ これまでの最高 Level ${Math.max(n, +store.get('bestLevel', 0))}`;
  if (Speeder.on()) $('result').textContent = `第${n}波 ・ 撃破 ${Enemies.kills}台 ・ ${((Speeder.far || 0) / 1000).toFixed(1)}km ・ 得点 ${Speeder.score}`;
  if (Space.on()) $('result').textContent = `第${n}波 ・ 撃墜 ${Enemies.kills}機 ・ 得点 ${Space.score}`;
  $('go').textContent = over && Flight.now ? `第${n}波からもう一度` : over ? (Boss.e && Boss.e.form > 1 ? `大魔王の${Boss.e.form > 2 ? '最終形態' : '真の姿'}からもう一度` : `Level ${n} からもう一度`) : everPlayed ? 'つづける' : 'はじめる';
  const top = clamp(Math.max(n, +store.get(Level.bestKey(), 0)), 10, 50);   // 10 までは最初から選べる。その先は進んだ所まで
  $('levels').replaceChildren(...Array.from({ length: top }, (_, k) => {
    const i = k + 1;
    const b = document.createElement('button');
    b.textContent = i; b.setAttribute('aria-label', `Level ${i} から始める`);
    b.classList.toggle('boss', i % BOSS.every === 0); b.classList.toggle('sky', World.skyAt(i));
    if (i === n) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => { restart(i); play(); });
    return b;
  }));
}
function gameOver() {
  pause();
  if (document.pointerLockElement) document.exitPointerLock();
}
function lookBy(dx, dy, k) {
  Player.yaw -= dx * k * Game.sens * (View.bird ? 0.7 : 1);
  if (View.bird && !Flight.now) return;
  Player.pitch = clamp(Player.pitch - dy * k * Game.sens, -1.55, 1.55);
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) { everLocked = true; resume(); } else if (!freeLook) pause();
});
document.addEventListener('mousemove', (e) => {
  if (!Game.running || Touch.on || (freeLook && !drag)) return;
  lookBy(e.movementX, e.movementY, 0.0022);
});
document.addEventListener('mousedown', (e) => { if (!Game.running || Touch.on) return; drag = true; if (e.button === 0) { keys.add('Mouse'); input.beamPressed = true; } if (e.button === 2) input.hitPressed = true; if (e.button === 1) { e.preventDefault(); input.saberPressed = true; } });
document.addEventListener('mouseup', (e) => { drag = false; if (e.button === 0) keys.delete('Mouse'); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('blur', () => { if (!Touch.on) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
document.addEventListener('keydown', (e) => {
  if (!Game.running || e.metaKey) return;
  if (e.code === 'Escape') { pause(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') input.jumpPressed = true;
  if (e.code.startsWith('Shift')) input.dashPressed = true;
  if (e.code === 'KeyF') input.hitPressed = true;
  if (e.code === 'KeyE') input.beamPressed = true;
  if (e.code === 'KeyC') input.saberPressed = true;
  if (e.code === 'KeyX') Ult.use();
  if (e.code === 'KeyM') Sound.toggle();
  if (e.code === 'KeyQ') Ride.toggle();
  if (e.code === 'KeyV') Flight.now ? Flight.now.flip() : View.set(!View.bird);
  if (e.code === 'KeyR') restart();
});
document.addEventListener('keyup', (e) => keys.delete(e.code));

function loop(now) {
  requestAnimationFrame(loop);
  const dt = last ? (now - last) / 1000 : 1 / 60;
  last = now;
  if (Game.running) {
    Game.update(dt);
    if (dt < 0.08) slow = damp(slow, dt, 1, dt);  // 重い時は解像度を自動で下げる（裏に回った時の間引きは無視）
    if (slow > 0.021 && Render.scale > 0.5 && slowFrom >= 0) {
      slowFrom = slowFrom || slow;
      if (Render.scale < 0.75 && slow > slowFrom * 0.9) { Render.scale = 1; slowFrom = -1; }   // 下げても速くならない（省電力の30fps制限など）なら元に戻す
      else { Render.scale -= 0.1; slow = 0.016; }
    }
  }
  Game.draw();
}

function boot() {
  World.choice = store.get('place', ''); restart(1);
  try { if (!Render.init($('view'))) throw new Error('WebGL2 を使えません'); }
  catch (e) { console.error(e); $('note').textContent = 'このブラウザでは3D表示を使えません。最新の Chrome か Safari で開いてください。'; $('go').disabled = true; return; }
  Game.sens = +store.get('sens', 1) || 1;
  Game.effects = store.get('effects', matchMedia('(prefers-reduced-motion: reduce)').matches ? '0' : '1') === '1';
  $('sens').value = Game.sens; $('fx').checked = Game.effects;
  $('sens').addEventListener('input', (e) => { Game.sens = +e.target.value; store.set('sens', Game.sens); });
  $('fx').addEventListener('change', (e) => { Game.effects = e.target.checked; store.set('effects', Game.effects ? '1' : '0'); });
  View.calm = store.get('calm', '1') === '1'; $('calm').checked = View.calm;
  $('calm').addEventListener('change', (e) => { View.calm = e.target.checked; store.set('calm', View.calm ? '1' : '0'); });
  View.set(store.get('view', 'first') === 'bird');
  $('v1').addEventListener('click', () => View.set(false)); $('v2').addEventListener('click', () => View.set(true));
  Ride.auto = store.get('auto', '1') === '1'; $('auto').checked = Ride.auto;
  $('auto').addEventListener('change', (e) => { Ride.auto = e.target.checked; store.set('auto', Ride.auto ? '1' : '0'); });
  const places = [...$('places').children], mark = () => { places.forEach((b) => b.setAttribute('aria-pressed', b.dataset.p === World.choice)); $('pick').classList.toggle('calm', World.choice === 'sky' || World.choice === 'daily' || World.choice === 'spiral' || !!{ space: 1, speeder: 1 }[World.choice]); $('pick').classList.toggle('tour', !SCENES[World.choice]); };      // 空のコースにボスはいない
  for (const b of places) b.addEventListener('click', () => {      // 場所を変えたら、いまのレベルをその場所で始め直す
    World.choice = b.dataset.p; store.set('place', World.choice); mark();
    if (World.sceneFor(Level.n) !== World.scene || Course.on()) restart(Level.n, true);
  });
  mark();
  Touch.tap('eye', () => Flight.now ? Flight.now.flip() : View.set(!View.bird)); Speeder.cockpit = store.get('handle', '0') === '1'; Space.cockpit = store.get('cockpit', '0') === '1';
  $('go').addEventListener('click', play);
  $('again').addEventListener('click', () => { restart(); play(); });
  Style.init();
  $('styles').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) Style.set(b.dataset.k, +b.dataset.i); });
  $('share').addEventListener('click', () => Extras.share());
  Touch.init();
  requestAnimationFrame(loop);
}
boot();
