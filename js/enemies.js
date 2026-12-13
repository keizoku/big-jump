'use strict';
// 敵（紫の箱型ロボ）。1発で倒せる。ここの FOE の数字を変えると強さが変わる。
const FOE = {
  count: 16,                      // 主人公の周りに常にいる数
  walk: 1.6, chase: 4.5,          // うろつく / 追いかける速さ m/s
  sight: 26,                      // 気づく距離 m
  windup: 0.55, rest: 2.5,        // たいあたりの溜め / 次までの休み（秒）
  shove: 11,                      // たいあたりで押される強さ
  respawn: 5,                     // 倒してから補充されるまで（秒）
};
const FOE_COLOR = [0.56, 0.34, 0.74];

const Enemies = {
  list: [], kills: 0, calm: 0, combo: 0, comboT: 0,

  spawn() {
    this.kills = 0; this.combo = 0; this.comboT = 0; this.calm = 2.5; this.list = [];
    for (const [x, z] of [[-5, 0], [1, -4], [7, 1]]) this.list.push(this.make(x, 0.2, z));   // 最初の3体は目の前に
    while (this.list.length < FOE.count) { const e = this.make(0, 0, 0); this.place(e, false); this.list.push(e); }
  },

  // p は足もと。state: walk(うろつく) chase wind(溜め) lunge(突進) fly(吹っ飛び中) gone(補充待ち)
  make(x, y, z) {
    return { p: [x, y, z], v: [0, 0, 0], yaw: Math.random() * 6.283, s: 0.9 + Math.random() * 0.35, state: 'walk', t: Math.random() * 2, air: false, step: Math.random() * 6, squash: 0, cool: 0, alert: 0, hits: 0, q: null, w: null };
  },

  // 主人公の近くの、平らで空いた場所に置く。fall なら空から降ってくる
  place(e, fall) {
    const P = Player.p;
    for (let n = 0; n < 60; n++) {
      const a = Math.random() * 6.283, d = 30 + Math.random() * 80, x = P[0] + Math.cos(a) * d, z = P[2] + Math.sin(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 8) continue;
      const y = World.floorBelow(x, 300, z, 0.8);
      if (n < 40 && (n % 3 === 0) !== (y > 3)) continue;                                   // 3体に1体は屋上
      if ([[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([i, k]) => Math.abs(World.floorBelow(x + i, 300, z + k, 0.3) - y) > 0.3)) continue;
      const s = e.s;
      Object.assign(e, this.make(x, y + (fall ? 60 : 0), z), { s, air: fall });
      if (this.blocked(e, x, y, z)) continue;
      return true;
    }
    e.state = 'gone'; e.t = 1;
    return false;
  },

  blocked(e, x, y, z) {
    const r = 0.5 * e.s, h = 1.5 * e.s;
    return World.query(x - r, y + 0.5, z - r, x + r, y + h, z + r).length > 0 ||
      Props.list.some((b) => b.asleep && b.x0 < x + r && b.x1 > x - r && b.z0 < z + r && b.z1 > z - r && b.y0 < y + h && b.y1 > y + 0.1);
  },

  // 壁にぶつからず、屋上から落ちないように1歩動く。進めなければ false
  walk(e, dx, dz) {
    const stuck = this.blocked(e, ...e.p);
    let ok = true;
    for (const [i, d] of [[0, dx], [2, dz]]) {
      if (!d) continue;
      const p = e.p.slice(); p[i] += d;
      const edge = Math.max(Math.abs(p[0]), Math.abs(p[2])) > ISLAND - 3;
      if ((!stuck && this.blocked(e, ...p)) || edge || World.floorBelow(p[0], p[1] + 0.4, p[2]) < e.p[1] - 0.7) ok = false;
      else e.p = p;
    }
    return ok;
  },

  center(e) { return [e.p[0], e.p[1] + 0.85 * e.s, e.p[2]]; },
  alive(e) { return e.state !== 'fly' && e.state !== 'gone'; },

  // ---- やっつける ----
  ko(e, v) {
    if (!this.alive(e)) return;
    e.p = this.center(e);                               // ここからは体の中心で扱う
    e.state = 'fly'; e.t = 0; e.hits = 0; e.alert = 0; e.v = v.slice(); e.q = Q.yaw(e.yaw);
    e.w = [0, 1, 2].map(() => (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 9));
    this.kills++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 1.5;
    Game.onKo(e, this.combo);
  },

  // 衝撃波に入った敵を吹っ飛ばす。dir を渡すと前方向き（狙いは甘め）
  blast(x, y, z, radius, power, dir) {
    let hits = 0;
    for (const e of this.list) {
      if (!this.alive(e)) continue;
      const c = this.center(e), d = [c[0] - x, c[1] - y, c[2] - z], l = V.len(d);
      if (l > radius) continue;
      const n = V.norm(d);
      if (dir && l > 2.5 && V.dot(n, dir) < 0.2) continue;
      const f = Math.max(22, power * 1.3), out = dir ? V.norm([dir[0] + n[0] * 0.35, Math.max(dir[1], 0), dir[2] + n[2] * 0.35]) : V.norm([n[0], 0, n[2]]);
      this.ko(e, [out[0] * f, 13 + Math.random() * 7 + out[1] * f, out[2] * f]);
      hits++;
    }
    return hits;
  },

  // ---- 進める ----
  step(dt) {
    this.calm -= dt; this.comboT -= dt;
    for (const e of this.list) {
      e.t += dt; e.cool -= dt; e.alert -= dt; e.squash = damp(e.squash, 0, 9, dt);
      if (e.state === 'gone') { if (e.t > FOE.respawn) this.place(e, true); }
      else if (e.state === 'fly') this.fly(e, dt);
      else { this.think(e, dt); if (this.alive(e)) this.touch(e); }
    }
    this.crowd();
  },

  fly(e, dt) {
    e.v[1] -= GRAVITY * 0.8 * dt;
    for (let i = 0; i < 3; i++) e.p[i] += e.v[i] * dt;
    Q.integrate(e.q, e.w, dt);
    for (const o of this.list) {                        // 吹っ飛んだ敵が別の敵に当たると巻き込む
      if (!this.alive(o)) continue;
      const c = this.center(o);
      if (Math.hypot(c[0] - e.p[0], c[1] - e.p[1], c[2] - e.p[2]) < 1.7) this.ko(o, [e.v[0] * 0.8, 14, e.v[2] * 0.8]);
    }
    const hit = World.pointHit([e.p[0], e.p[1] - 0.4, e.p[2]]);
    if (hit) {
      const vn = V.dot(e.v, hit.n);
      for (let i = 0; i < 3; i++) { e.p[i] += hit.n[i] * hit.d; if (vn < 0) e.v[i] = (e.v[i] - hit.n[i] * vn * 1.6) * 0.75; }
      e.hits++;
      Sound.thud(0.2 * this.near(e));
    }
    if (e.hits >= 2 || e.t > 2.2) {
      Game.onPoof(e.p, !e.hits && e.p[1] > 12, this.near(e));
      e.state = 'gone'; e.t = -Math.random() * 3;
    }
  },

  near(e) { return clamp(1 - Math.hypot(e.p[0] - Player.p[0], e.p[1] - Player.p[1], e.p[2] - Player.p[2]) / 70, 0, 1); },

  think(e, dt) {
    const d = [Player.p[0] - e.p[0], Player.p[1] - Player.hh - e.p[1], Player.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]);
    if (flat > 170) { this.place(e, true); return; }                     // 遠く離れたら近くに出し直す

    const floor = World.floorBelow(e.p[0], e.p[1] + 0.4, e.p[2]);
    if (e.air || e.p[1] > floor + 0.5) {
      e.air = true;
      e.v[1] = Math.max(e.v[1] - GRAVITY * dt, -34); e.p[1] += e.v[1] * dt;
      if (e.p[1] > floor) return;
      if (e.v[1] < -15) { e.squash = 1; if (flat < 60) { Game.dust([e.p[0], floor, e.p[2]], 8, 5); Sound.thud(0.35 * this.near(e)); } }
      e.air = false; e.v[1] = 0;
    }
    e.p[1] = floor;

    const face = Math.atan2(-d[0], -d[2]), sees = flat < FOE.sight && Math.abs(d[1]) < 5;
    const turn = (to, rate) => { e.yaw += Math.atan2(Math.sin(to - e.yaw), Math.cos(to - e.yaw)) * (1 - Math.exp(-rate * dt)); };
    const go = (sp) => { e.step += sp * dt * 3.2; return this.walk(e, -Math.sin(e.yaw) * sp * dt, -Math.cos(e.yaw) * sp * dt); };
    const to = (s) => { e.state = s; e.t = 0; };

    if (e.state === 'walk') {
      if (sees && this.calm <= 0) { to('chase'); e.alert = 0.8; Sound.tone(0.06 * this.near(e), 500, 900, 0.12, 'square'); return; }
      if (e.t > 3) { e.t = -Math.random() * 2; e.aim = Math.random() * 6.283; }
      if (e.t > 0) { turn(e.aim ?? e.yaw, 4); if (!go(FOE.walk)) { e.aim = e.yaw + 2 + Math.random() * 2; } }
    } else if (e.state === 'chase') {
      if (!sees && (flat > FOE.sight * 1.4 || e.t > 4)) { to('walk'); return; }
      if (sees) e.t = 0;
      turn(face, 6);
      if (flat > 2.2) go(FOE.chase);
      else if (e.cool <= 0 && this.calm <= 0 && Math.abs(d[1]) < 1.5) { to('wind'); this.calm = 1.4; }   // 順番に1体ずつ来る
    } else if (e.state === 'wind') {
      turn(face, 8);
      if (e.t > FOE.windup) to('lunge');
    } else if (e.state === 'lunge') {
      go(13);
      if (flat < 1.5 && Math.abs(d[1]) < 1.5) {
        const n = V.norm([d[0], 0, d[2]]);
        Player.shove([n[0] * FOE.shove, 7, n[2] * FOE.shove]);
        Game.onHurt();
        this.calm = 1.8; e.cool = FOE.rest; to('chase');
      } else if (e.t > 0.3) { e.cool = FOE.rest; to('chase'); }
    }
  },

  // 主人公や飛んできた物との接触
  touch(e) {
    const P = Player, c = this.center(e), d = [c[0] - P.p[0], c[1] - P.p[1], c[2] - P.p[2]], flat = Math.hypot(d[0], d[2]), h = 0.85 * e.s + P.hh;
    const sp = V.len(P.v), reach = 0.5 * e.s + P.hw;
    if (flat < reach + 0.45 && Math.abs(d[1]) < h + 0.15) {
      const n = flat > 0.01 ? [d[0] / flat, 0, d[2] / flat] : [1, 0, 0];
      if (!P.grounded && P.v[1] < -3 && P.p[1] - P.hh > e.p[1] + 0.5 * e.s) {    // 踏みつけ
        const dir = P.slamming || P.dashT > 0;
        this.ko(e, [n[0] * 20, 16, n[2] * 20]);
        if (!dir) { P.bounce(18); Game.onStomp(); }
        return;
      }
      if (sp > 15 && (P.v[0] * n[0] + P.v[2] * n[2] > 8 || P.dashT > 0)) {       // 体当たり（全力疾走・ダッシュ）
        const l = V.norm(P.v), f = clamp(sp, 24, 55);
        this.ko(e, [l[0] * f, 12 + Math.max(0, l[1]) * f, l[2] * f]);
        return;
      }
      if (flat < reach && e.state !== 'lunge') this.walk(e, n[0] * (reach - flat), n[2] * (reach - flat));   // ゆっくりなら押しのけるだけ
    }
    for (const b of Props.list) {                       // 飛んできた木箱や車
      if (b.asleep || V.len(b.v) < 7) continue;
      const rr = b.r + 0.75 * e.s;
      if (Math.abs(b.p[0] - c[0]) < rr && Math.hypot(b.p[0] - c[0], b.p[1] - c[1], b.p[2] - c[2]) < rr) { this.ko(e, [b.v[0] * 1.1, 13, b.v[2] * 1.1]); return; }
    }
  },

  // 敵どうしが重ならないように
  crowd() {
    const l = this.list.filter((e) => this.alive(e) && !e.air);
    for (let i = 0; i < l.length; i++) for (let k = i + 1; k < l.length; k++) {
      const a = l[i], b = l[k], x = b.p[0] - a.p[0], z = b.p[2] - a.p[2], d = Math.hypot(x, z), r = 0.65 * (a.s + b.s);
      if (d >= r || d < 0.01 || Math.abs(a.p[1] - b.p[1]) > 1.5) continue;
      const m = (r - d) * 0.15 / d;
      this.walk(a, -x * m, -z * m); this.walk(b, x * m, z * m);
    }
  },

  // ---- 描く ----
  draw() {
    for (const e of this.list) {
      if (e.state === 'gone') continue;
      const s = e.s, fly = e.state === 'fly', wind = e.state === 'wind' ? clamp(e.t / FOE.windup, 0, 1) : 0, lunge = e.state === 'lunge';
      const angry = e.state !== 'walk', tilt = fly ? 0 : wind * 0.35 - (lunge ? 0.4 : 0), sw = fly ? 0.25 : Math.sin(e.step) * 0.22;
      const sq = 1 - e.squash * 0.45 - wind * 0.15, hop = fly ? 0 : Math.abs(Math.sin(e.step)) * 0.06;
      const ty = Q.yaw(e.yaw), tq = [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)];
      const q = fly ? e.q : [ty[3] * tq[0], ty[1] * tq[3], -ty[1] * tq[0], ty[3] * tq[3]];   // 向き × 前後の傾き
      const o = fly ? e.p : [e.p[0], e.p[1] + (0.85 * sq + hop) * s, e.p[2]];
      const part = (x, y, z, a, b, c, col, mat = 0) => { const r = Q.rot(q, [x * s, y * s * sq, z * s]); Render.push(o[0] + r[0], o[1] + r[1], o[2] + r[2], a * s, b * s * sq, c * s, col, mat, q); };
      part(0, 0.12, 0, 0.56, 0.52, 0.46, FOE_COLOR);                                          // 体
      part(0, 0.7, 0, 0.05, 0.12, 0.05, C.navy); part(0, 0.9, 0, 0.12, 0.12, 0.12, angry ? C.vermilion : C.yellow);   // アンテナ
      for (const i of [-1, 1]) {
        part(i * 0.24, 0.28, -0.47, 0.17, fly ? 0.06 : 0.17, 0.03, C.white);                 // 目
        if (!fly) part(i * 0.19, 0.25, -0.51, 0.07, 0.09, 0.02, C.navy);
        if (angry && !fly) part(i * 0.24, 0.47, -0.5, 0.2, 0.05, 0.04, C.navy);               // まゆ
        part(i * 0.27, -0.62, i * sw, 0.17, 0.23, 0.2, C.navy);                               // 足
        part(i * 0.68, 0.02 + (angry ? 0.14 : 0), -0.1 - i * sw, 0.11, 0.2, 0.14, C.navy);     // 手
      }
      part(0, -0.14, -0.47, angry ? 0.3 : 0.16, fly ? 0.14 : 0.07, 0.03, angry ? C.white : C.navy);   // 口
      if (e.alert > 0) { const y = e.p[1] + 2.5 * s, k = Math.min(1, (0.8 - e.alert) * 8); for (const [h, c] of [[0.42, 0.28], [-0.18, 0.1]]) Render.push(e.p[0], y + h, e.p[2], 0.11 * k, c * k, 0.11 * k, C.yellow, 0, ty); }   // 「!」
    }
  },
};
