'use strict';
// 巨大ロボ（ボス）。5レベルごとに空から降ってくる。倒すと次のレベルへ進む。
//   leap  : 大ジャンプで踏みつける。着地から広がる衝撃波は、跳んでかわす
//   fist  : 近くにいると、拳を叩きつける
//   volley: 爆弾をまとめて投げる。ビームで撃ち落とせる
//   laser : 目からビーム。走るか、建物の陰に隠れてかわす
//   tired : 大技の後は動けなくなり、胸のコアが開く。ダメージ2倍
// Level 10、20… は細身の「巨大サイボーグ」。同じ技を、ずっと速く仕掛けてくる。
// Level 15、30… は「大魔王」（demon.js）。あたり一帯を吹き飛ばす、いちばん強いボス。
// 体力が半分になると怒って、攻撃が激しくなる。
const BOSS = {
  every: 5,                       // 何レベルごとに出るか
  hp: 60, hpUp: 7,                // Level 5 での体力と、1レベルごとの増え方
  size: 7,                        // 当たりの大きさ
  mid: 7.5, top: 13.6,            // 体の中心と頭の高さ m
  walk: 5.5,                      // 歩く速さ m/s
  tired: 3,                       // 大技の後に動けない時間（秒）
};
const BOSS_COLOR = [0.36, 0.27, 0.58];

const Boss = {
  e: null, laser: null,

  slim: (n) => n % (BOSS.every * 2) === 0 && !Demon.is(n),               // 細身のボスが出るレベル
  name: (n = Level.n) => Demon.is(n) ? '大魔王' : Boss.slim(n) ? '巨大サイボーグ' : '巨大ロボ',
  mid: (e) => e.demon ? DEMON.mid * (e.scale || 1) : e.slim ? 10 : BOSS.mid,
  reset() { this.e = this.laser = null; Demon.clash = null; },
  alive() { return !!this.e && Enemies.alive(this.e); },
  angry(e) { return e.hp <= e.max / 2; },

  // 巨大ロボが立てる、平らで広い場所か。立てるなら足もとの座標
  stand(x, y, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > (World.deep ? ISLAND - 4 : 880)) return null;                                        // 海の上まで逃げても追ってくる
    y = World.floorBelow(x, y, z);
    for (const [i, k] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) if (Math.abs(World.floorBelow(x + i, y + 1, z + k) - y) > 0.6) return null;
    const big = World.query(x - 3.6, y + 1.2, z - 3.6, x + 3.6, y + BOSS.top, z + 3.6).some((b) => b.hx > 1.4 || b.hz > 1.4);   // 木や細い柱は気にしない
    return big ? null : [x, y, z];
  },
  // 目標にいちばん近い、立てる場所
  spot(c, far = 26) {
    for (let r = 0; r <= far; r += 2) for (let n = r ? 12 : 1, k = 0; k < n; k++) {
      const a = k / n * 6.283 + r, p = this.stand(c[0] + Math.cos(a) * r, c[1] + 1, c[2] + Math.sin(a) * r);
      if (p) return p;
    }
    return null;
  },

  // ---- 登場 ----
  // 先にいたロボたちは、みんな逃げ出す
  clear() { for (const e of Enemies.list) if (Enemies.alive(e)) { e.p = Enemies.center(e); e.mark = null; e.q = Q.yaw(e.yaw); e.w = [9, 5, 7]; e.hits = 0; e.t = 0; e.state = 'fly'; const d = V.norm([e.p[0] - Player.p[0], 0, e.p[2] - Player.p[2]]); e.v = [d[0] * 24, 34, d[2] * 24]; } },
  enter() {
    const P = Player.p, f = [P[0] - Math.sin(Player.yaw) * 24, World.floorBelow(P[0], P[1], P[2]), P[2] - Math.cos(Player.yaw) * 24];
    const p = this.spot(f, 40) || this.spot([f[0], 0, f[2]], 60) || [0, 0.2, 0];
    const e = this.e = Enemies.make(p[0], p[1] + 75, p[2], 'boss');
    e.yaw = Math.atan2(p[0] - P[0], p[2] - P[2]); e.slim = this.slim(Level.n); e.last = ''; e.jumps = 0; e.rage = false; e.stagger = 0; e.arm = [0, 0]; e.open = 0;
    Enemies.list.push(e);
    if (Demon.is(Level.n)) { Demon.enter(e, p); return; }
    this.jump(e, p, 1.5); e.enter = true; Sound.whoosh(1);
  },

  // ---- やられ ----
  hit(e, damage, beam) {
    if (e.inv > 0 || e.enter) return false;
    const weak = e.state === 'tired', n = (damage > 2 ? damage : damage > 1 ? (beam ? 4 : 3) : 1) * (weak ? 2 : 1);
    e.hp = Math.max(0, e.hp - n); e.inv = 0.28; e.flash = 0.12; Ult.add(n * ULT.boss);
    Sound.clank(); if (n > 1) Sound.thud(0.5); Game.addShake(n > 4 ? 0.35 : 0.1); if (n > 4) Game.stop = 0.05;
    if (e.hp > 0 && Math.floor(e.hp / e.max * 4) < Math.floor((e.hp + n) / e.max * 4 - 1e-6)) { const a = e.yaw + (Math.random() - 0.5) * 2, x = e.p[0] - Math.sin(a) * 8, z = e.p[2] - Math.cos(a) * 8; Items.add([x, World.floorBelow(x, e.p[1] + 2, z), z]); }   // 4分の1減るごとに救急箱を落とす
    const c = Enemies.center(e), d = V.norm([Player.p[0] - c[0], 0, Player.p[2] - c[2]]);
    Game.dust([c[0] + d[0] * 3.4, c[1], c[2] + d[2] * 3.4], 4 + Math.min(12, n * 2), 9, weak ? C.yellow : C.white);
    if (weak) Game.sfx('効いてる!!', 1.2); else if (n > 2) Game.sfx('ガキィン!!', 1.2);
    if (e.hp <= 0 && e.demon && (e.form || 1) < 3) { Demon.next(e); return true; }      // 大魔王は変身する
    if (e.hp <= 0) {
      Sound.screech(e.slim ? 1 : 0); e.state = 'dying'; e.t = 0; e.boomT = 0; e.mark = null; this.laser = null; Attacks.list = []; Attacks.waves = [];
      Sound.fell(); Game.stop = 0.15; Game.slowT = 1.2;      // 最期はスローモーション
    } else if (!e.rage && this.angry(e) && e.state !== 'leap') { e.rage = true; this.to(e, 'roar'); this.laser = null; e.mark = null; Sound.roar(); Game.sfx('グオオオッ!!', 1.8); }
    return true;
  },
  // 体のあちこちで爆発してから、空の彼方へ
  dying(e, dt) {
    e.boomT -= dt;
    if (e.boomT <= 0) {
      e.boomT = 0.16;
      const p = [e.p[0] + (Math.random() - 0.5) * 8, e.p[1] + 2 + Math.random() * 10, e.p[2] + (Math.random() - 0.5) * 8];
      Game.dust(p, 10, 11, C.yellow); Game.dust(p, 6, 8, C.vermilion); Sound.thud(0.5); Game.addShake(0.15);
    }
    if (e.t < 1.7) return;
    const p = e.p.slice(), d = V.norm([p[0] - Player.p[0], 0, p[2] - Player.p[2]]);
    e.state = 'tired';                                  // ko は、生きている敵にだけ効く
    Enemies.ko(e, [d[0] * 20, 74, d[2] * 20]); e.w = [5, 3, 4];
    this.e = null;
    Enemies.blast(p[0], p[1] + 2, p[2], 45, 24, null, 9);
    Game.crack(p, 16); Game.dust(p, 50, 22); Game.dust(p, 30, 18, C.yellow); Props.blast(...p, 26, 26);
    Sound.ko(1); Game.addShake(1); Game.stop = 0.2; Game.slowT = 0.7; Style.reward(); Game.sfx('ドッゴォォン!!', 2.2); Game.banner('撃破!!', `${this.name()}を吹っ飛ばした！`);
    for (let i = 0; i < 3; i++) Items.add([p[0] + Math.cos(i * 2.1) * 3, p[1], p[2] + Math.sin(i * 2.1) * 3]);
  },

  // ---- 動き ----
  to(e, s) { e.state = s; e.t = 0; },
  turn(e, rate, dt) { const a = Math.atan2(e.p[0] - Player.p[0], e.p[2] - Player.p[2]); e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-rate * dt)); },
  jump(e, p, T) {
    e.v = [0, 1, 2].map((i) => (p[i] - e.p[i]) / T + (i === 1 ? GRAVITY * T / 2 : 0));
    e.mark = { p, r: 8, T }; this.to(e, 'leap');
  },
  eye(e) { if (e.demon) return Demon.eye(e); const r = Q.rot(Q.yaw(e.yaw), [0, e.slim ? 13.8 : 12, -2.2]); return [e.p[0] + r[0], e.p[1] + r[1], e.p[2] + r[2]]; },

  think(e, dt) {
    if (e.demon) { Demon.think(e, dt); return; }
    const P = Player, L = Level.c, rage = e.rage, slim = e.slim, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]);
    e.stagger -= dt;
    const tired = e.state === 'tired', up = e.state === 'fist' ? (e.done ? -0.9 : clamp(e.t / 0.6, 0, 1) * 2.7) : e.state === 'volley' ? 2.4 : e.state === 'leap' ? 1.6 : e.state === 'roar' ? 2 : tired ? -0.25 : 0;
    e.arm = [0, 1].map((i) => damp(e.arm[i], e.state === 'fist' && i ? 0 : up, e.done ? 30 : 9, dt));
    e.open = damp(e.open, tired ? 1 : 0, 10, dt);
    if (Game.dead) { this.laser = null; if (e.state !== 'leap') { this.to(e, 'chase'); return; } }

    if (e.state === 'leap') {
      e.v[1] -= GRAVITY * dt;
      for (let i = 0; i < 3; i++) e.p[i] += e.v[i] * dt;
      if (e.t < e.mark.T) return;
      const m = e.mark, first = e.enter;
      e.p = m.p.slice(); e.v = [0, 0, 0]; e.mark = null; e.squash = 0.7; e.enter = false;
      Attacks.boom(m.p, m.r, first ? 0 : L.damage * 1.5, { ground: true }); Game.dust(m.p, 40, 18); Game.addShake(0.6 * Enemies.near(e) + 0.2); Props.blast(...m.p, 15, 18);
      if (first) { e.cool = 1.2; this.to(e, 'roar'); Sound.roar(); Game.sfx('ズズゥゥン!!', 2); return; }
      Attacks.wave(m.p, L.damage);
      if (!e.rage && this.angry(e)) { e.rage = true; this.to(e, 'roar'); Sound.roar(); Game.sfx('グオオオッ!!', 1.8); }
      else if ((rage || slim) && e.jumps++ < (rage && slim ? 2 : 1)) { this.to(e, 'crouch'); } else { e.jumps = 0; this.to(e, 'tired'); }
    } else if (e.state === 'roar') {
      this.turn(e, 4, dt); Game.addShake(0.5 * dt);
      if (e.t > 1.1) { e.cool = 0.5; this.to(e, 'chase'); }
    } else if (e.state === 'chase' || e.state === 'walk') {
      this.turn(e, slim ? 6 : 2.5, dt);
      e.run = slim && flat > 10; if (flat > (slim ? 10 : 12)) this.walk(e, (slim ? 17 : BOSS.walk) * (rage ? 1.35 : 1), dt);
      if (e.cool > 0 || Game.dead) return;
      let next;
      if (flat > 70) next = 'crouch';
      else if (flat < 15 && Math.abs(d[1]) < 8 && e.last !== 'fist') next = 'fist';
      else {
        const l = ['crouch', 'volley', 'laser'].filter((s) => s !== e.last);
        next = l[Math.floor(Math.random() * l.length)];
      }
      if (next === 'laser' && !this.sees(e)) next = 'crouch';                       // 隠れていたら、跳んで追いかける
      e.last = next; e.done = false; e.shots = 0; this.to(e, next);
      if (next === 'fist') { const c = Attacks.ahead(0.8, 0.3), k = Math.min(1, 13 / Math.max(0.1, Math.hypot(c[0] - e.p[0], c[2] - e.p[2]))); e.mark = { p: [e.p[0] + (c[0] - e.p[0]) * k, c[1], e.p[2] + (c[2] - e.p[2]) * k], r: 5.5, T: (rage ? 0.7 : 0.95) * (slim ? 0.8 : 1) }; Sound.whoosh(0.5); }
      if (next === 'laser') Sound.tone(0.2, 120, 900, 1.1, 'sawtooth');
    } else if (e.state === 'crouch') {
      this.turn(e, 6, dt); e.squash = Math.max(e.squash, clamp(e.t * 2, 0, 1) * 0.5);
      if (e.t < (rage ? 0.45 : 0.7) * (slim ? 0.7 : 1)) return;
      const T = (slim ? 1.2 : 1.5) + Math.min(flat, 90) * 0.008 + Math.max(0, d[1]) * 0.02, c = Attacks.ahead(T, 0.35), p = this.spot(c) || this.spot([c[0], 0, c[2]], 40);
      if (!p) { e.cool = 1; e.last = 'crouch'; this.to(e, 'chase'); return; }
      e.squash = 0; this.jump(e, p, T); Sound.whoosh(1); Game.dust(e.p, 24, 14); Game.sfx('ダァンッ!!', 1.4);
    } else if (e.state === 'fist') {
      if (!e.done && e.t >= e.mark.T) {
        const m = e.mark; e.done = true; e.mark = null;
        Attacks.boom(m.p, m.r, L.damage * 1.6); if (rage) Attacks.wave(m.p, L.damage);
      }
      if (e.done && e.t > (slim ? 1.2 : 1.7)) this.rest(e);
    } else if (e.state === 'volley') {
      this.turn(e, 4, dt);
      const n = rage ? 8 : 5;
      if (e.t > 0.7 + e.shots * 0.13 && e.shots < n) {
        const T = 1.6 + flat * 0.006, c = Attacks.ahead(T, 0.5), r = e.shots ? 4 + Math.random() * 8 : 0, a = Math.random() * 6.283, h = Q.rot(Q.yaw(e.yaw), [e.shots % 2 ? 5 : -5, 13, -2]);
        const x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r;
        Attacks.lob([e.p[0] + h[0], e.p[1] + h[1], e.p[2] + h[2]], [x, World.floorBelow(x, c[1] + 2, z), z], T, 'bomb', 3.6, L.damage, true);
        Sound.shot(0.7); e.shots++;
      }
      if (e.shots >= n && e.t > 1.1 + n * 0.13) this.rest(e);
    } else if (e.state === 'laser') this.fire(e, dt, rage);
    else if (tired) {
      if (Math.random() < dt * 8) Game.dust([e.p[0], e.p[1] + 10, e.p[2]], 2, 5);
      if (e.t > BOSS.tired) this.rest(e);
    }
  },
  rest(e) { e.cool = (e.rage ? 0.5 + Math.random() * 0.5 : 1 + Math.random() * 0.8) * (e.slim ? 0.7 : 1) * (e.form3 ? 0.5 : 1); this.to(e, 'chase'); },
  sees(e) { const o = this.eye(e), a = [0, 1, 2].map((i) => Player.p[i] - o[i]), l = V.len(a); return Beam.cast(o, V.norm(a), l) >= l - 1; },

  // 歩く。1歩ごとに地響き
  walk(e, sp, dt) {
    const x = e.p[0] - Math.sin(e.yaw) * sp * dt, z = e.p[2] - Math.cos(e.yaw) * sp * dt, p = this.stand(x, e.p[1] + 1, z);
    if (!p || Math.abs(p[1] - e.p[1]) > 0.6) return;
    e.p = p;
    const was = Math.sign(Math.sin(e.step)); e.step += sp * dt * (e.slim ? 0.36 : 0.62);
    if (Math.sign(Math.sin(e.step)) !== was) { const n = Enemies.near(e); Sound.thud(0.5 * n); Game.addShake(0.22 * n); Game.dust(e.p, 8, 7); Props.blast(...e.p, 7, 10); }
  },

  // 目からビーム。主人公を少し遅れて追いかける
  fire(e, dt, rage) {
    const o = this.eye(e), wait = rage ? 0.85 : 1.15, time = rage ? 2.4 : 1.8, P0 = Player, P = P0.p;
    const to = V.norm([P[0] - o[0], P[1] - o[1], P[2] - o[2]]);
    this.turn(e, e.t < wait ? 6 : 2, dt);
    if (e.t < wait) {                                   // 狙いは足もとの横から始まる
      const v = P0.v[0] * -to[2] + P0.v[2] * to[0];                // 動いている方の後ろから追いかけさせ、走れば逃げ切れるようにする
      if (!this.laser) e.side = Math.random() < 0.5 ? -1 : 1;
      if (Math.abs(v) > 3) e.side = -Math.sign(v);
      const a = 0.4 * e.side * (1 - e.t / wait * 0.35), c = Math.cos(a), s = Math.sin(a);
      this.laser = { o, d: [to[0] * c - to[2] * s, to[1], to[0] * s + to[2] * c], len: 0, on: false };
      this.laser.len = Beam.cast(o, this.laser.d, 140);
      return;
    }
    const l = this.laser;
    if (!l || e.t > wait + time) { this.laser = null; this.to(e, 'tired'); return; }
    if (!l.on) { l.on = true; l.tick = 0; Sound.beam(1, time); Game.sfx('ズビィィィッ!!', 1.6); }
    const gap = Math.acos(clamp(V.dot(l.d, to), -1, 1)), k = Math.min(1, Math.min(0.6, (rage ? 16 : 12) / V.len([P[0] - o[0], P[1] - o[1], P[2] - o[2]])) * dt / Math.max(gap, 1e-4));
    l.o = o; l.d = V.norm(l.d.map((x, i) => lerp(x, to[i], k))); l.len = Beam.cast(o, l.d, 140);
    const w = [P[0] - o[0], P[1] - o[1], P[2] - o[2]], s = V.dot(w, l.d);
    if (s > 0 && s < l.len + 1.2 && Math.hypot(w[0] - l.d[0] * s, (w[1] - l.d[1] * s) * 0.7, w[2] - l.d[2] * s) < 1.25 && Game.inv <= 0 && P0.dashT <= 0 && !P0.slamming) { Game.hurt(Level.c.damage * 1.4, [l.d[0] * 14, 9, l.d[2] * 14]); this.laser = null; this.to(e, 'tired'); return; }   // 1回当たったら終わり
    l.tick -= dt;
    if (l.tick <= 0) { l.tick = 0.07; const q = [0, 1, 2].map((i) => o[i] + l.d[i] * (l.len - 0.4)); Game.dust(q, 5, 9, C.yellow); Game.dust(q, 3, 6); Game.addShake(0.06); Props.blast(...q, 3, 10); }
  },

  // 主人公との接触。頭の上への急降下がいちばん効く
  touch(e) {
    const wide = e.demon ? Math.max(1.2, 3.2 * (e.scale || 1)) : 4.6;
    const P = Player, d = [P.p[0] - e.p[0], P.p[2] - e.p[2]], flat = Math.hypot(...d), feet = P.p[1] - P.hh - e.p[1], n = flat > 0.1 ? [d[0] / flat, d[1] / flat] : [1, 0];
    const top = e.demon ? DEMON.top * (e.scale || 1) : BOSS.top;
    if (flat > wide || feet > top + 0.6 || feet < -1.5 || (Game.inv > 0.5 && P.dashT <= 0 && !P.slamming)) return;
    const head = feet > top - Math.min(3.1 * Math.max(1, e.scale || 1), top * 0.5) && P.v[1] < -3;
    if (P.slamming || head) {
      const slam = P.slamming;
      e.inv = 0;
      if (slam && head && e.stagger <= 0 && e.state !== 'leap' && e.state !== 'tired') { e.stagger = 9; e.mark = null; this.laser = null; this.to(e, 'tired'); Game.sfx('グラッ…', 1.3); }   // 頭に決まると、よろける
      this.hit(e, slam ? (head ? 6 : 4) : 2, false);
      P.shove([n[0] * (head ? 6 : 14), slam ? 30 : 22, n[1] * (head ? 6 : 14)]); P.bounce(slam ? 30 : 22); Game.inv = Math.max(Game.inv, 0.45); Game.onStomp();
      return;
    }
    if (P.dashT > 0) { this.hit(e, 2, false); P.shove([n[0] * 16, 14, n[1] * 16]); P.bounce(14); Game.inv = Math.max(Game.inv, 0.35); return; }
    const m = Math.min(0.3, wide - flat), solids = P.near(1);                        // 歩いて当たったら押し出す
    P.moveAxis(0, n[0] * m, solids); P.moveAxis(2, n[1] * m, solids);
  },

  // ---- 描く ----
  // 細身のボスは、サイボーグの体を大きくして描く
  drawSlim(e) {
    const fly = e.state === 'fly', t = Game.time, dying = e.state === 'dying', S = 7.6, sq = 1 - e.squash * 0.3;
    if (e.mark) Attacks.ring(e.mark.p, e.mark.r, e.t / e.mark.T);
    const st = e.state, pose = st === 'fist' ? (e.done ? 'cut' : 'slash') : st === 'volley' || st === 'roar' ? 'slash' : st === 'chase' ? (e.run ? 'burst' : 'chase') : st === 'leap' ? 'burst' : dying ? 'tired' : st;
    const q = fly ? e.q : Q.yaw(e.yaw), o = fly ? e.p : [e.p[0] + (dying ? Math.sin(t * 70) * 0.25 : 0), e.p[1] + 0.85 * S * sq, e.p[2]], rig = Enemies.rig(o, q, S, sq), white = e.flash > 0 || (dying && Math.sin(e.t * 40) > 0);
    Looks.cyborg({ state: pose, t: st === 'fist' && e.done ? Math.max(0, e.t - 0.6) : e.t, step: e.step, flash: white ? 1 : 0, hp: e.hp }, { ...rig, fly, mat: white ? 5 : 0, t });
    if (st === 'laser') for (const i of [-1, 1]) rig.part(i * 0.05, 0.99, -0.36, 0.05, 0.05, 0.03, C.yellow, 5);
    if (e.open > 0.05) { const k = (0.13 + Math.sin(t * 14) * 0.02) * e.open; rig.part(0, 0.2, -0.62, k, k, 0.05, C.yellow, 5); rig.part(0, 0.2, -0.68, k * 0.5, k * 0.5, 0.03, C.vermilion, 5); }   // むき出しのコア
    if (st === 'tired') for (let k = 0; k < 4; k++) { const a = t * 4 + k * 1.57; rig.part(Math.cos(a) * 0.4, 0.95, -0.5 + Math.sin(a) * 0.4, 0.05, 0.05, 0.05, C.yellow, 5); }
    this.drawLaser(e, t);
  },
  draw(e) {
    if (e.demon) { Demon.draw(e); return; }
    if (e.slim) { this.drawSlim(e); return; }
    const fly = e.state === 'fly', t = Game.time, dying = e.state === 'dying', tired = e.state === 'tired', jit = dying ? Math.sin(t * 70) * 0.25 : 0;
    const sq = 1 - e.squash * 0.35 - (tired ? 0.06 : 0), q = fly ? e.q : Q.yaw(e.yaw), o = fly ? e.p : [e.p[0] + jit, e.p[1] + BOSS.mid * sq, e.p[2]];
    const part = (x, y, z, a, b, c, col, mat = 0, spin = null) => { const r = Q.rot(q, [x, (y - BOSS.mid) * sq, z]); Render.push(o[0] + r[0], o[1] + r[1], o[2] + r[2], a, b * sq, c, col, mat, spin || q); };
    if (e.mark) Attacks.ring(e.mark.p, e.mark.r, e.t / e.mark.T);
    const white = e.flash > 0 || (dying && Math.sin(e.t * 40) > 0), body = white ? C.white : e.rage ? [0.72, 0.17, 0.22] : BOSS_COLOR, mat = white ? 5 : 0, st = Math.sin(e.step), head = tired ? -0.6 : 0;
    for (const i of [-1, 1]) {
      const z = fly ? 0 : st * i * 1.1, y = fly ? 0 : Math.max(0, Math.cos(e.step) * i) * 0.8 * (e.state === 'chase' ? 1 : 0);
      part(i * 2, 2.6 + y, z, 1, 1.6, 1.1, C.metal, mat); part(i * 2.1, 0.75 + y, z - 0.4, 1.5, 0.75, 2, C.navy);      // 足
      const a = e.arm[i < 0 ? 0 : 1] + (e.state === 'chase' ? st * i * 0.3 : 0), reach = (l) => [8.7 - Math.cos(a) * l, -Math.sin(a) * l];   // 肩から腕を回す
      part(i * 5, 8.9, 0, 1.3, 1.3, 1.5, C.yellow, 0);
      const [uy, uz] = reach(2.2), [fy, fz] = reach(4.9), ta = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
      const tw = [q[3] * ta[0] + q[0] * ta[3], q[1] * ta[3] + q[2] * ta[0], q[2] * ta[3] - q[1] * ta[0], q[3] * ta[3] - q[0] * ta[0]];        // 体の向き × 腕の角度
      part(i * 5.3, uy, uz, 0.75, 1.6, 0.75, C.metal, mat, tw); part(i * 5.3, fy, fz, 1.5, 1.6, 1.5, body, mat, tw); part(i * 5.3, fy, fz, 1.56, 0.3, 1.56, C.navy, 0, tw);
      part(i * 1.6, 14.1 + head, 0, 0.35, 1, 0.35, C.yellow);                                                       // 角
      part(i * 1.05, 12.2 + head, -2.02, 0.72, e.state === 'laser' ? 0.5 : tired ? 0.14 : 0.36, 0.1, tired ? C.navy : e.state === 'laser' || e.rage ? C.yellow : C.white, e.state === 'laser' ? 5 : 0);   // 目
      part(i * 1.05, 12.75 + head, -2.1, 0.9, 0.16, 0.15, C.navy);
    }
    part(0, 7.3, 0, 3.8, 3, 2.6, body, mat); part(0, 4.2, 0, 2.6, 0.6, 2, C.navy);                              // 胴と腰
    part(0, 11.9 + head, 0, 2.1, 1.5, 1.95, body, mat); part(0, 11.1 + head, -2, 1.3, 0.3, 0.12, C.white); for (let i = -2; i <= 2; i++) part(i * 0.5, 11.1 + head, -2.08, 0.05, 0.3, 0.1, C.navy);   // 頭と歯
    const op = e.open * 1.5;                                                                                          // 胸の扉。疲れると開いてコアが光る
    if (op > 0.1) { const k = 1 + Math.sin(t * 14) * 0.12; part(0, 7.6, -2.6, 1.6, 1.5, 0.1, C.navy); part(0, 7.6, -2.8, 0.95 * k, 0.95 * k, 0.3, C.yellow, 5); part(0, 7.6, -3.05, 0.5 * k, 0.5 * k, 0.2, C.vermilion, 5); }
    for (const i of [-1, 1]) part(i * (0.85 + op), 7.6, -2.75, 0.83, 1.6, 0.16, C.metal), part(i * (0.85 + op), 7.6, -2.95, 0.4, 0.2, 0.06, C.vermilion);
    if (tired) for (let k = 0; k < 4; k++) { const a = t * 4 + k * 1.57; part(Math.cos(a) * 3, 15, Math.sin(a) * 3, 0.35, 0.35, 0.35, C.yellow, 5); }
    this.drawLaser(e, t);
  },
  drawLaser(e, t) {
    const l = this.laser;
    if (l && e === this.e) {
      const ya = Math.atan2(-l.d[0], -l.d[2]) / 2, pa = Math.asin(clamp(l.d[1], -1, 1)) / 2, lq = [Math.cos(ya) * Math.sin(pa), Math.sin(ya) * Math.cos(pa), -Math.sin(ya) * Math.sin(pa), Math.cos(ya) * Math.cos(pa)];
      const c = [0, 1, 2].map((i) => l.o[i] + l.d[i] * l.len / 2), bar = (a, b, col) => Render.push(...c, a, b, l.len / 2, col, 5, lq), r = 0.85 + Math.sin(t * 50) * 0.12;
      if (l.on) { bar(r, r * 0.4, C.vermilion); bar(r * 0.4, r, C.vermilion); bar(r * 0.72, r * 0.72, C.yellow); }
      else bar(0.05, 0.05, C.vermilion);
    }
  },
};
