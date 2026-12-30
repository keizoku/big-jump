'use strict';
// 恐竜。森と渓谷に出る。
//   raptor: 小さくて速い。群れでまわりを回り、低く構えてから飛びかかる
//   rex   : 高さ約15mのティラノサウルス。走るのも速い。足もとは踏みつけ、前は噛みつき、離れると突進。木を踏み倒して進む。
//           突進が壁にぶつかると瓦礫が落ちて目を回し、その間はダメージが2倍
const DINO = {
  raptorSpeed: 1.25, pounce: 23, pounceFrom: 11,   // 走る速さ（レベルの速さの何倍か）、飛びかかる速さ m/s、飛びかかる距離 m
  size: 9.3,                                       // ティラノの大きさ
  run: 14, runUp: 0.8, runMax: 24,                 // ティラノの走る速さ m/s、1レベルごとの増え方、上限
  charge: 40, chargeTime: 1.7,                     // ティラノの突進の速さ m/s と長さ（秒）
  stun: 3,                                       // 壁にぶつかって目を回す秒数
};
const CREAM = [0.95, 0.86, 0.66], MOUTH = [0.72, 0.16, 0.20];
Object.assign(KINDS, {
  raptor: { color: [0.38, 0.60, 0.92], size: () => 1.45 + Math.random() * 0.2, speed: 1, windup: 1, damage: 1.1 },
  rex: { color: [0.74, 0.54, 0.22], size: () => DINO.size, speed: 1, windup: 1, damage: 2 },
});

const Dino = {
  is(e) { return e.kind === 'raptor' || e.kind === 'rex'; },

  go(e, yaw, sp, dt) {
    e.step += sp * dt * 1.7;
    return Enemies.walk(e, -Math.sin(yaw) * sp * dt, -Math.cos(yaw) * sp * dt);
  },

  think(e, d, flat, face, sees, dt) {
    const L = Level.c, to = (s) => { e.state = s; e.t = 0; }, turn = (r, a = face) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    if (e.state !== 'pounce') e.lift = 0;
    if (e.state === 'chase' && !sees) { if (flat > L.sight * 1.4 || e.t > 4) { to('walk'); return; } } else if (e.state === 'chase') e.t = 0;
    if (e.state === 'wind' || e.state === 'lunge') to('chase');
    this.raptor(e, d, flat, face, dt, L, to, turn);
  },

  raptor(e, d, flat, face, dt, L, to, turn) {
    if (!e.side) e.side = Math.random() < 0.5 ? -1 : 1;
    const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)];
    if (e.state === 'chase') {
      if (flat < DINO.pounceFrom && flat > 2 && e.cool <= 0 && Enemies.calm <= 0 && Math.abs(d[1]) < 3 && !Game.dead) { to('coil'); Enemies.calm = L.gap; Sound.raptor(0.4 + 0.6 * Enemies.near(e)); return; }
      // 左右に分かれて近づき、8m くらいの所を回って隙をうかがう
      const a = face + e.side * (flat < 13 ? 1.45 - clamp((flat - 8) * 0.22, -0.6, 1) : 0.35), sp = (L.chase * DINO.raptorSpeed + 3) * (flat < 9 ? 0.75 : 1);
      turn(9, a);
      if (!this.go(e, e.yaw, sp, dt)) { e.stuck = (e.stuck || 0) + dt; if (e.stuck > 0.25) { e.side = -e.side; e.stuck = 0; } }
    } else if (e.state === 'coil') {                    // 低く構える
      turn(12);
      if (e.t > Math.max(0.38, L.windup * 1.1)) { e.struck = false; to('pounce'); Sound.whoosh(0.6 * Enemies.near(e)); }
    } else if (e.state === 'pounce') {                  // 飛びかかる
      const T = 0.5; e.lift = Math.sin(clamp(e.t / T, 0, 1) * Math.PI) * 1.5;
      Enemies.walk(e, f[0] * DINO.pounce * dt, f[1] * DINO.pounce * dt);
      if (!e.struck && flat < 1.8 && Math.abs(d[1] - e.lift) < 1.9) { e.struck = true; Game.hurt(L.damage * KINDS.raptor.damage, [f[0] * 13, 8, f[1] * 13]); }
      if (e.t > T) { to('skid'); Game.dust(e.p, 5, 5); }
    } else if (e.state === 'skid') {                    // 着地で少し滑る。ここが隙
      Enemies.walk(e, f[0] * 8 * (1 - e.t / 0.7) * dt, f[1] * 8 * (1 - e.t / 0.7) * dt);
      if (e.t > 0.7) { e.cool = 1.6 + Math.random() * 1.6; e.side = -e.side; to('chase'); }
    } else to('chase');
  },

  // ---- ティラノサウルス（高さ 約15m）----
  // 起きているティラノ。体力の表示やカメラの引きに使う
  big() { return Enemies.list.find((e) => (e.kind === 'rex' || e.kind === 'mantis' || e.kind === 'yanma') && Enemies.alive(e) && e.state !== 'walk') || null; },      // 巨大カマキリも
  windup: () => Math.max(0.55, 0.85 - Level.n * 0.025),    // 攻撃の溜め（秒）
  hp: () => 14 + Math.floor(Math.max(0, Level.n - 4) / 2),

  // 巨体が立てる所か。低い岩や木は踏み越え、崖・ビル・太い木には入れない。立てるなら足もとの高さ、だめなら null
  stand(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 4) return null;
    const y = World.floorBelow(x, 3, z), r = 2.9;
    return World.query(x - r, y + 2.6, z - r, x + r, y + 9, z + r).some((b) => b.hx > 1.4 || b.hz > 1.4) ? null : y;
  },
  place(e, fall) {
    const P = Player.p, hp = e.kind === 'rex' && e.state !== 'gone' && e.hp > 0 ? e.hp : 0;        // 遠くから追いかけ直す時は、体力を引き継ぐ
    for (let n = 0; n < 90; n++) {
      const a = Math.random() * 6.283, r = 48 + Math.random() * 35, x = P[0] - Math.sin(a) * r, z = P[2] - Math.cos(a) * r, y = this.stand(x, z);
      if (y === null) continue;
      Object.assign(e, Enemies.make(x, y + (fall ? 70 : 0), z, 'rex'), { air: fall, yaw: Math.atan2(x - P[0], z - P[2]) });
      if (hp) e.hp = hp;
      return true;
    }
    e.state = 'gone'; e.t = 1;
    return false;
  },

  // 足もとの木やサボテンを踏み倒す
  trample(e, r = 4.2) {
    const [x, y, z] = e.p; let n = 0;
    for (const b of World.query(x - r, y + 0.5, z - r, x + r, y + 14, z + r).slice()) {
      if (b.hx > 1.4 || b.hz > 1.4 || b.y1 - b.y0 < 2 || b.mat === MAT.BUILDING || n > 3) continue;
      n++;
      const k = World.boxes.indexOf(b), volley = new Set([e]), out = V.norm([b.x - x, 0, b.z - z]), tree = [b];
      for (let i = k + 1; i < k + 5; i++) { const o = World.boxes[i]; if (!o || o.solid || Math.hypot(o.x - b.x, o.z - b.z) > 2.2) break; tree.push(o); }   // 幹に続けて置かれた葉
      for (const o of tree) {
        World.remove(o);
        const s = Math.min(o.hx, 1.4); Wreck.chunk([o.x, o.y, o.z], [s, Math.min(o.hy, 3), Math.min(o.hz, 1.4)], o.color, [out[0] * (6 + Math.random() * 5), 3 + Math.random() * 3, out[2] * (6 + Math.random() * 5)], volley);
        Game.dust([o.x, o.y, o.z], 4, 6, o.color);
      }
    }
    if (n) { Sound.crumble(0.5 * Enemies.near(e)); if (Enemies.near(e) > 0.4) Game.sfx('メキメキッ!!', 1.1); }
  },

  // 1歩ぶん進む。進めなければ false
  stride(e, yaw, sp, dt) {
    const x = e.p[0] - Math.sin(yaw) * sp * dt, z = e.p[2] - Math.cos(yaw) * sp * dt, y = this.stand(x, z), was = Math.floor(e.step / Math.PI);
    if (y === null && this.stand(e.p[0], e.p[2]) !== null) return false;
    e.p = [x, damp(e.p[1], y ?? e.p[1], 8, dt), z]; e.step += sp * dt * 0.37;
    if (Math.floor(e.step / Math.PI) !== was) {           // 地響き
      const n = clamp(1 - Math.hypot(x - Player.p[0], z - Player.p[2]) / 110, 0, 1), side = was & 1 ? 2.5 : -2.5, f = [x + Math.cos(e.yaw) * side, y ?? 0, z - Math.sin(e.yaw) * side];
      Sound.thud(0.55 * n); Game.addShake(0.2 * n * n); Game.dust(f, 7, 7); Props.blast(...f, 4, 7);
    }
    this.trample(e);
    return true;
  },

  // 進める向きをさがす。まっすぐがだめなら、左右にだんだん広げる
  way(e, face) {
    for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) { const b = face + a * (e.side || 1); if ([3, 8].every((r) => this.stand(e.p[0] - Math.sin(b) * r, e.p[2] - Math.cos(b) * r) !== null)) { if (a) e.side = Math.sign(a * (e.side || 1)); return b; } }
    return face;
  },

  rex(e, dt) {
    const P = Player, L = Level.c, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]), face = Math.atan2(-d[0], -d[2]);
    const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)], ahead = (d[0] * f[0] + d[2] * f[1]) / (flat || 1), dmg = L.damage * KINDS.rex.damage, near = clamp(1 - flat / 110, 0, 1);
    const to = (s) => { e.state = s; e.t = 0; }, turn = (r, a = face) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    if (flat > 160) { this.place(e, true); return; }
    if (e.air) {                                          // 空から降ってくる
      const y = World.floorBelow(e.p[0], 3, e.p[2]);
      e.v[1] -= GRAVITY * dt; e.p[1] += e.v[1] * dt;
      if (e.p[1] > y) return;
      e.p[1] = y; e.v[1] = 0; e.air = false; e.squash = 0.6; this.trample(e, 7); Game.crack(e.p, 10); Game.dust(e.p, 40, 18); Sound.thud(1); Game.addShake(0.3 + 0.6 * near); Game.sfx('ズズゥゥン!!', 2); Props.blast(...e.p, 14, 16);
    }
    if (Game.dead && e.state !== 'charge') { e.mark = null; if (e.state !== 'walk') to('walk'); }

    const aim = (T, lo, hi) => {                          // 狙う場所。体から lo〜hi m の範囲
      const c = Attacks.ahead(T, 0.45), x = c[0] - e.p[0], z = c[2] - e.p[2], l = Math.hypot(x, z) || 1, k = clamp(l, lo, hi) / l, q = [e.p[0] + x * k, 0, e.p[2] + z * k];
      q[1] = World.floorBelow(q[0], c[1] + 1, q[2]); return q;
    };
    const T = this.windup();

    if (e.state === 'walk') {
      if (!Game.dead && flat < Math.max(80, L.sight) && Enemies.calm <= 0) { to('roar'); Sound.rex(0.5 + 0.5 * near); Game.sfx('グオオオオッ!!', 2); return; }
      const w = this.way(e, e.yaw); turn(1, w); this.stride(e, e.yaw, 4, dt);
    } else if (e.state === 'roar') { turn(2); Game.addShake(0.9 * dt * near); if (e.t > 1.4) { e.cool = 0.2; to('chase'); }
    } else if (e.state === 'chase') {
      if (e.cool <= 0 && flat < 7.5 && d[1] < 7) { e.foot = d[0] * Math.cos(e.yaw) - d[2] * Math.sin(e.yaw) > 0 ? 1 : -1; e.mark = { p: aim(T, 2.5, 5.5), r: 4.5, T }; to('stomp'); Sound.whoosh(0.6); return; }
      if (e.cool <= 0 && flat >= 6 && flat < 15 && ahead > 0.6 && d[1] < 11) { e.mark = { p: aim(T, 7, 11.5), r: 4.5, T }; to('rear'); Sound.rex(0.3); return; }
      if (e.cool <= 0 && flat > 18 && flat < 70 && ahead > 0.92 && d[1] < 6) { to('paw'); Sound.rex(0.4 + 0.4 * near); return; }
      const w = this.way(e, face); turn(3.6, flat < 9 ? face : w);
      if (flat > 8.5) this.stride(e, e.yaw, Math.min(DINO.runMax, DINO.run + Level.n * DINO.runUp) * (flat > 35 ? 1.25 : 1) * (e.wet ? 0.6 : 1), dt);
    } else if (e.state === 'stomp') {                     // 片足を上げて踏みつける
      if (e.mark && e.t < T * 0.5) e.mark.p = aim(T - e.t, 2.5, 5.5);
      if (e.mark && e.t >= T) { const m = e.mark; e.mark = null; Attacks.boom(m.p, m.r, dmg * 0.9, { ground: true }); Game.addShake(0.4); Game.sfx('ズシィィン!!', 1.7); }
      if (e.t > T + 0.55) { e.cool = 0.5 + Math.random() * 0.6; to('chase'); }
    } else if (e.state === 'rear') {                      // 頭を引いてから、地面ごと噛みつく
      if (e.t < T * 0.55) { e.mark.p = aim(T - e.t, 7, 11.5); turn(8, Math.atan2(e.p[0] - e.mark.p[0], e.p[2] - e.mark.p[2])); }
      if (e.t >= T) {
        const m = e.mark, x = P.p[0] - m.p[0], z = P.p[2] - m.p[2], h = P.p[1] - P.hh - m.p[1]; e.mark = null; e.low = clamp(1 - m.p[1] / 8.5, 0, 1); to('bite');
        Game.crack(m.p, 5); Game.dust(m.p, 26, 14); Sound.clank(); Sound.thud(near); Game.addShake(0.5 * near); Game.sfx('ガブゥッ!!', 1.8); Props.blast(...m.p, 7, 14);
        if (Math.hypot(x, z) < m.r && h < 6 && h > -3) Game.hurt(dmg, [f[0] * 20, 14, f[1] * 20]);
      }
    } else if (e.state === 'bite') { if (e.t > 0.85) { e.cool = 0.5 + Math.random() * 0.7; to('chase'); }
    } else if (e.state === 'paw') {                       // 地面を蹴って突進の構え
      if (e.t < 0.55) turn(8);
      if (Math.floor(e.t * 4) !== Math.floor((e.t - dt) * 4)) { Game.dust(e.p, 10, 12); Sound.thud(0.4 * near); }
      if (e.t > 0.8) { e.struck = false; to('charge'); Sound.whoosh(1); }
    } else if (e.state === 'charge') {                    // 突進。あまり曲がれない
      turn(0.5);
      const side = d[0] * f[1] - d[2] * f[0], fore = d[0] * f[0] + d[2] * f[1];
      if (!e.struck && Math.abs(side) < 3.4 && fore > -3 && fore < 9 && d[1] < 7) { e.struck = true; Game.hurt(dmg, [f[0] * 26, 18, f[1] * 26]); }
      for (const o of Enemies.list) if (o !== e && Enemies.alive(o) && o.kind !== 'boss' && o.p[1] < e.p[1] + 6 && Math.hypot(o.p[0] - e.p[0] - f[0] * 3, o.p[2] - e.p[2] - f[1] * 3) < 5) Enemies.hit(o, [f[0] * 34, 22, f[1] * 34], 3);   // ほかの敵もはね飛ばす
      Props.blast(e.p[0] + f[0] * 3, e.p[1] + 1, e.p[2] + f[1] * 3, 5, 18);
      const h = [e.p[0] + f[0] * 7.5, e.p[2] + f[1] * 7.5], wall = World.query(h[0] - 1, e.p[1] + 2.8, h[1] - 1, h[0] + 1, e.p[1] + 9, h[1] + 1).find((b) => b.hx > 1.4 || b.hz > 1.4), ok = !wall && this.stride(e, e.yaw, DINO.charge * (e.wet ? 0.6 : 1), dt);
      if (wall || (!ok && Math.max(Math.abs(e.p[0]), Math.abs(e.p[2])) < ISLAND - 8)) this.crash(e, f, near);
      else if (!ok || e.t > DINO.chargeTime) { e.cool = 0.8 + Math.random() * 0.8; to('chase'); }
    } else if (e.state === 'dizzy') { if (e.t > DINO.stun) { e.cool = 0.5; to('chase'); } } else to('chase');
  },

  // 壁に激突。瓦礫が落ち、自分も傷ついて目を回す
  crash(e, f, near) {
    e.state = 'dizzy'; e.t = 0; e.squash = 0.5;
    found: for (const y of [8, 5, 3]) for (const n of [4, 5.5, 7, 8.5, 10]) if (Wreck.smash([e.p[0] + f[0] * n, e.p[1] + y, e.p[2] + f[1] * n], [f[0], 0, f[1]], 1)) break found;
    Sound.thud(1); Game.addShake(0.3 + 0.5 * near); Game.sfx('ゴチーン!!', 2);
    e.inv = 0; Enemies.hit(e, [-f[0] * 20, 10, -f[1] * 20], 1);
  },

  // 倒れた時。空の彼方へ吹っ飛ばす
  fell(e, v) {
    const l = Math.hypot(v[0], v[2]) || 1; e.v = [v[0] / l * 26, 66, v[2] / l * 26]; e.w = [2.4, 1.2, 1.8];
    Level.c.kinds.rex = 0;                                // 1つのレベルに1頭だけ
    for (let i = 0; i < 2; i++) { const a = i * 3 + e.yaw, x = e.p[0] + Math.cos(a) * 4, z = e.p[2] + Math.sin(a) * 4; Items.add([x, World.floorBelow(x, 3, z), z]); }
    Game.dust(e.p, 40, 20); Game.dust(e.p, 24, 16, C.yellow); Game.addShake(0.9); Sound.ko(1); Sound.rex(0.5); Game.sfx('ドッゴォォン!!', 2.2); Game.banner('撃破!!', 'ティラノサウルスを吹っ飛ばした！');
  },

  // 主人公との接触。背中や頭は踏める。足には押される
  touch(e) {
    const P = Player, c = Math.cos(e.yaw), s = Math.sin(e.yaw), x = P.p[0] - e.p[0], z = P.p[2] - e.p[2], lx = x * c - z * s, lz = x * s + z * c, feet = P.p[1] - P.hh - e.p[1];
    if (e.air || (Game.inv > 0.35 && P.dashT <= 0 && !P.slamming)) return;
    const low = e.state === 'dizzy' || e.state === 'bite', top = lz < -3.6 ? (low ? 9 : 15.6) : 12.6, n = V.norm([-x, 0, -z]), over = Math.abs(lx) < 3.2 && lz > -9 && lz < 7.5;
    if (over && P.v[1] < -3 && feet < top + 1 && feet > top - 4) {
      const slam = P.slamming; if (Enemies.hit(e, [n[0] * 20, 16, n[2] * 20], slam ? 3 : 1)) { P.bounce(slam ? 28 : 22); Game.inv = Math.max(Game.inv, 0.4); Game.onStomp(); }
      return;
    }
    if (P.dashT > 0 && feet < top && Math.hypot(x, z) < 4.8) { if (Enemies.hit(e, [n[0] * 20, 12, n[2] * 20], 2)) { P.shove([-n[0] * 16, 14, -n[2] * 16]); P.bounce(14); Game.inv = Math.max(Game.inv, 0.35); } return; }
    if (feet < 5) for (const i of [-2.5, 2.5]) {
      const a = P.p[0] - e.p[0] - c * i, b = P.p[2] - e.p[2] + s * i, l = Math.hypot(a, b);
      if (l > 2.1 || l < 0.01) continue;
      const m = Math.min(0.3, 2.1 - l), solids = P.near(1); P.moveAxis(0, a / l * m, solids); P.moveAxis(2, b / l * m, solids);
    }
  },
};

Object.assign(Looks, {
  // ラプトル：細い体、長いしっぽ、後ろに折れた足、赤いとさか
  raptor(e, { part, seg, fly, body, mat, t }) {
    const s = e.state, low = s === 'coil' ? 0.24 : 0, air = s === 'pounce' || fly, open = s === 'coil' || s === 'pounce' ? 0.13 : 0.02, run = air ? 0 : 1, sway = Math.sin(e.step * 0.5 + t * 2) * 0.16, Y = C.yellow;
    const hip = [0, 0.2 - low, 0.18], ch = [0, 0.3 - low * 1.2, -0.42], hd = [0, 0.82 - low * 1.9, -0.82 - low * 0.6];
    seg(hip, ch, 0.22, body, mat); part(0, 0.14 - low, -0.12, 0.15, 0.1, 0.34, CREAM, mat); seg([0, ch[1] + 0.05, ch[2] - 0.1], hd, 0.12, body, mat);
    part(0, hd[1] + 0.05, hd[2] - 0.1, 0.14, 0.12, 0.2, body, mat); part(0, hd[1] + 0.02, hd[2] - 0.42, 0.09, 0.07, 0.18, body, mat);                 // 頭と鼻先
    part(0, hd[1] - 0.09 - open, hd[2] - 0.34, 0.08, 0.035, 0.24, body, mat); if (open > 0.1) part(0, hd[1] - 0.09, hd[2] - 0.28, 0.065, 0.06, 0.14, MOUTH);
    for (let i = 0; i < 3; i++) part(0, hd[1] - 0.05, hd[2] - 0.3 - i * 0.11, 0.095, 0.03, 0.02, C.white);
    for (let i = 0; i < 3; i++) part(0, hd[1] + 0.2 - i * 0.03, hd[2] - 0.02 + i * 0.12, 0.03, 0.12 - i * 0.02, 0.07, C.vermilion);
    const t1 = [sway * 0.5, 0.28 - low * 0.5, 0.85], t2 = [sway * 1.6, 0.38, 1.5]; seg(hip, t1, 0.13, body, mat); seg(t1, t2, 0.07, body, mat);
    for (let i = 0; i < 4; i++) part(0, 0.44 - low - Math.abs(i - 1) * 0.02, -0.32 + i * 0.24, 0.235 - i * 0.025, 0.03, 0.045, Y);                          // 背中のしま
    for (const i of [-1, 1]) {
      part(i * 0.14, hd[1] + 0.09, hd[2] - 0.17, 0.02, fly ? 0.015 : 0.05, 0.05, Y, 5); part(i * 0.155, hd[1] + 0.08, hd[2] - 0.19, 0.012, 0.045, 0.016, C.navy);
      const st = Math.sin(e.step + (i > 0 ? Math.PI : 0)) * run, up = Math.max(0, Math.cos(e.step + (i > 0 ? Math.PI : 0))) * 0.22 * run, x = i * 0.2;
      const kn = air ? [x, 0.02, -0.4] : [x, -0.18 - low * 0.4, -0.12 - st * 0.28], an = air ? [x, -0.3, -0.55] : [x, -0.5 + up, 0.22 - st * 0.4], ft = air ? [x, -0.35, -0.95] : [x, -0.8 + up, 0.02 - st * 0.5];
      seg([x, hip[1], hip[2]], kn, 0.12, body, mat); seg(kn, an, 0.065, body, mat); seg(an, ft, 0.05, C.navy); part(x, ft[1], ft[2] - 0.12, 0.08, 0.04, 0.15, C.navy); part(x, ft[1] + 0.09, ft[2] - 0.16, 0.025, 0.08, 0.04, C.white);
      const arm = air ? [i * 0.24, 0.35, -0.85] : [i * 0.2, 0.02 - low, -0.62]; seg([i * 0.18, ch[1] - 0.05, ch[2]], arm, 0.045, body, mat); part(arm[0], arm[1], arm[2] - 0.06, 0.04, 0.03, 0.07, C.white);
    }
  },

  // ティラノサウルス：大きな頭とあご、小さな手、太い足としっぽ。腰を軸に、上半身ごと前後へ傾く
  rex(e, { part: raw, seg: rawSeg, fly, body, mat, dizzy, t }) {
    const s = e.state, T = Dino.windup(), M = mat || 8, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };       // 8 は、鳥瞰で主人公を隠す所だけ透ける材質
    const roar = s === 'roar' ? Math.sin(clamp(e.t / 1.4, 0, 1) * Math.PI) : 0, drop = s === 'rear' ? ease((e.t - T + 0.14) / 0.14) : s === 'bite' ? 1 - ease((e.t - 0.35) / 0.5) : 0, bite = drop * (s === 'bite' ? e.low ?? 1 : 1), rear = s === 'rear' ? ease(e.t / 0.25) * (1 - drop) : 0;
    const rush = s === 'charge' ? 1 : s === 'paw' ? ease(e.t / 0.3) : 0, want = fly ? 0 : dizzy ? 0.45 + Math.sin(t * 2.2) * 0.06 : bite * 0.75 + rush * 0.3 - roar * 0.28 - rear * 0.25 - (s === 'stomp' ? 0.1 : 0);
    const a = e.bow = dizzy || s === 'chase' || s === 'walk' ? lerp(e.bow || 0, want, 0.15) : want, ca = Math.cos(a), sa = Math.sin(a), Y0 = 0.14, Z0 = 0.22;
    const rot = ([x, y, z], k = 1) => { const c = k === 1 ? ca : Math.cos(a * k), n = k === 1 ? sa : Math.sin(a * k); return [x, Y0 + (y - Y0) * c + (z - Z0) * n, Z0 - (y - Y0) * n + (z - Z0) * c]; }, spin = [-Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
    const up = (x, y, z, hx, hy, hz, col, m = M) => { const p = rot([x, y, z]); raw(p[0], p[1], p[2], hx, hy, hz, col, m, spin); }, part = (x, y, z, hx, hy, hz, col, m = M) => raw(x, y, z, hx, hy, hz, col, m), seg = (p, q, w, col) => rawSeg(p, q, w, col, M), upSeg = (p, q, w, col) => seg(rot(p), rot(q), w, col);
    const jaw = fly || dizzy ? 0.1 : Math.max(roar * 0.3, rear * 0.3, rush * 0.14, s === 'bite' ? 0.03 : drop * 0.2, 0.03), sway = Math.sin(e.step * 0.5 + t * 0.7) * 0.14, dark = mat ? body : body.map((x) => x * 0.58);
    const hip = [0, Y0, Z0], ch = [0, 0.3, -0.3], hd = [dizzy ? Math.sin(t * 3) * 0.12 : 0, 0.78 + roar * 0.08 - rush * 0.18 - bite * 0.3, -0.62 - bite * 0.24 - rush * 0.1 + rear * 0.12];
    upSeg(hip, ch, 0.3, body); up(0, 0.06, -0.08, 0.21, 0.14, 0.34, CREAM); upSeg([0, ch[1] + 0.1, ch[2] - 0.02], hd, 0.19, body);
    up(hd[0], hd[1] + 0.08, hd[2] - 0.06, 0.21, 0.17, 0.24, body); up(hd[0], hd[1] + 0.04, hd[2] - 0.42, 0.165, 0.12, 0.22, body);                      // 頭と鼻先
    up(hd[0], hd[1] - 0.13 - jaw, hd[2] - 0.3 + jaw * 0.2, 0.15, 0.055, 0.31, dark); if (jaw > 0.08) up(hd[0], hd[1] - 0.1 - jaw * 0.4, hd[2] - 0.22, 0.13, jaw * 0.55, 0.18, MOUTH);
    for (let i = 0; i < 5; i++) for (const j of [-1, 1]) { up(hd[0] + j * 0.14, hd[1] - 0.11, hd[2] - 0.2 - i * 0.095, 0.018, i & 1 ? 0.055 : 0.04, 0.024, C.white); if (jaw > 0.08) up(hd[0] + j * 0.12, hd[1] - 0.06 - jaw, hd[2] - 0.18 - i * 0.09 + jaw * 0.2, 0.016, 0.035, 0.02, C.white); }
    const t1 = rot([sway * 0.6, 0.2, 0.85], 0.4), t2 = rot([sway * 1.7, 0.18 + rush * 0.1, 1.45], 0.4), t3 = rot([sway * 2.9, 0.2 + rush * 0.16, 1.95], 0.4);
    seg(hip, t1, 0.2, body); seg(t1, t2, 0.12, body); seg(t2, t3, 0.06, dark);
    for (let i = 0; i < 4; i++) up(0, (i < 1 ? 0.62 : 0.5), -0.4 + i * 0.2, 0.03, 0.07, 0.06, dark);                                                     // 背中のとげ
    for (let i = 0; i < 4; i++) up(0, 0.3 - i * 0.03, -0.3 + i * 0.16, 0.308 - i * 0.002, 0.13 - i * 0.01, 0.03, dark);                                   // 体のしま
    for (let i = 0; i < 3; i++) { const k = 0.3 + i * 0.3; part(lerp(hip[0], t1[0], k), lerp(hip[1], t1[1], k) + 0.2, lerp(hip[2], t1[2], k), 0.03, 0.06, 0.05, dark); }
    const m = s === 'stomp' && e.mark ? e.mark.p : null;
    for (const i of [-1, 1]) {
      up(hd[0] + i * 0.2, hd[1] + 0.15, hd[2] - 0.2, 0.022, fly || dizzy ? 0.01 : 0.032, 0.04, s === 'walk' || s === 'chase' ? C.yellow : C.vermilion, 5); up(hd[0] + i * 0.212, hd[1] + 0.15, hd[2] - 0.205, 0.014, 0.03, 0.01, C.navy); up(hd[0] + i * 0.17, hd[1] + 0.22, hd[2] - 0.18, 0.06, 0.035, 0.12, dark);
      up(hd[0] + i * 0.07, hd[1] + 0.12, hd[2] - 0.64, 0.018, 0.018, 0.012, C.navy);
      const ph = e.step + (i > 0 ? Math.PI : 0), paw = s === 'paw' && i > 0 ? Math.sin(e.t * 10) * 0.35 : 0, st = fly ? 0.4 * i : Math.sin(ph) + paw, lift = fly ? 0 : Math.max(0, Math.cos(ph)) * 0.16, x = i * 0.27;
      let kn = [x, -0.2, -0.04 - st * 0.18], an = [x, -0.55 + lift, 0.24 - st * 0.26], ft = [x, -0.78 + lift, 0.06 - st * 0.34];
      if (s === 'stomp' && i === e.foot) {                                                         // 踏みつける足は、狙った場所へ
        if (m) { const dx = (m[0] - e.p[0]) / e.s, dz = (m[2] - e.p[2]) / e.s, c = Math.cos(e.yaw), n = Math.sin(e.yaw); e.to = [clamp(dx * c - dz * n, -0.6, 0.6), clamp(dx * n + dz * c, -0.6, 0.6)]; }
        const g = e.to || [x, 0], k = ease(e.t / (T * 0.6)), h = e.t > T ? 0 : k * 0.42 * (1 - ease((e.t - T + 0.12) / 0.12)), b = e.t > T + 0.25 ? 1 - ease((e.t - T - 0.25) / 0.3) : k;
        ft = [lerp(ft[0], g[0], b), -0.78 + h, lerp(ft[2], g[1] + 0.1, b)]; an = [ft[0], ft[1] + 0.22, ft[2] + 0.16]; kn = [(x + an[0]) / 2, Math.max(-0.2, an[1] * 0.4), (an[2] + 0.1) / 2 - 0.2];
      }
      seg([x, 0.12, 0.2], kn, 0.17, body); seg(kn, an, 0.09, body); seg(an, ft, 0.07, dark); part(ft[0], ft[1], ft[2] - 0.12, 0.13, 0.06, 0.2, dark); for (const j of [-1, 0, 1]) part(ft[0] + j * 0.08, ft[1] - 0.02, ft[2] - 0.34, 0.025, 0.035, 0.05, C.white);
      upSeg([i * 0.22, 0.2, -0.46], [i * 0.23, 0.05, -0.6], 0.04, body); up(i * 0.23, 0.02, -0.64, 0.03, 0.03, 0.05, C.white);                          // 小さな手
    }
  },
});
