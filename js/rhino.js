'use strict';
// サイ。猪突猛進。体の長さ約7m、背の高さ約3.5m。
//   見つけると地面をかいてから、一直線に突っ込んでくる。走り出すとほとんど曲がれない
//   車も細い木も、ほかの敵もはね飛ばす。横へよけるのが正解
//   壁や岩にぶつかると目を回し、その間はダメージが2倍。背中は踏める
//   目を回している間に背中へ飛び乗ると、しばらく操縦できる（js/ride.js）
const RHINO = {
  size: 3,                                         // 大きさ
  run: 8, runUp: 0.4, runMax: 13,                  // ふだん追いかける速さ m/s、1レベルごとの増え方、上限
  charge: 30, chargeUp: 0.7, chargeMax: 40,        // 突進の速さ m/s
  time: 2.1,                                       // 突進を続ける長さ（秒）
  turn: 0.45,                                      // 突進中に曲がれる強さ。小さいほどよけやすい
  stun: 3.6,                                       // 壁にぶつかって目を回す秒数
};
const RHINO_DARK = [0.33, 0.34, 0.40], RHINO_PALE = [0.68, 0.67, 0.72], RHINO_HORN = [0.95, 0.90, 0.78];
Object.assign(KINDS, {
  rhino: { color: [0.52, 0.53, 0.60], size: () => RHINO.size, speed: 1, windup: 1, damage: 1.8 },
});

const Rhino = {
  hp: () => 4 + Math.floor(Math.max(0, Level.n - 3) / 3),
  windup: () => Math.max(0.6, 0.95 - Level.n * 0.025),      // 突っ込む前に、地面をかく時間（秒）

  // 立てる所なら足もとの高さ、壁の中なら null
  stand(x, z, y0 = 0) {
    if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 4) return null;
    const y = World.floorBelow(x, y0 + 2, z);
    return this.wall(x, y, z, 1.4) ? null : y;
  },
  wall(x, y, z, r) { return World.query(x - r, y + 1.3, z - r, x + r, y + 3.6, z + r).find((b) => b.hx > 1.2 || b.hz > 1.2); },

  place(e, fall) {
    const P = Player.p;
    for (let n = 0; n < 90; n++) {
      const a = Math.random() * 6.283, r = 40 + Math.random() * 30, x = P[0] - Math.sin(a) * r, z = P[2] - Math.cos(a) * r, y = this.stand(x, z);
      if (y === null) continue;
      Object.assign(e, Enemies.make(x, y + (fall ? 50 : 0), z, 'rhino'), { air: fall, yaw: Math.atan2(x - P[0], z - P[2]) });
      return true;
    }
    e.state = 'gone'; e.t = 1;
    return false;
  },

  // 1歩ぶん進む。進めなければ false
  stride(e, yaw, sp, dt) {
    const x = e.p[0] - Math.sin(yaw) * sp * dt, z = e.p[2] - Math.cos(yaw) * sp * dt, y = this.stand(x, z, e.p[1]), was = Math.floor(e.step / Math.PI);
    if (y === null && this.stand(e.p[0], e.p[2], e.p[1]) !== null) return false;
    e.p = [x, damp(e.p[1], y ?? e.p[1], 12, dt), z]; e.step += sp * dt * 0.6;
    if (Math.floor(e.step / Math.PI) !== was) { const n = Enemies.near(e); Sound.thud(0.25 * n * Math.min(1, sp / 25)); if (n > 0.3) Game.dust(e.p, sp > 20 ? 6 : 2, 6); if (sp > 20) Game.addShake(0.1 * n * n); }
    Dino.trample(e, 2.2);
    return true;
  },
  way(e, face) {
    for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) { const b = face + a * (e.side || 1); if ([3, 7].every((r) => this.stand(e.p[0] - Math.sin(b) * r, e.p[2] - Math.cos(b) * r, e.p[1]) !== null)) { if (a) e.side = Math.sign(a * (e.side || 1)); return b; } }
    return face;
  },

  think(e, dt) {
    const P = Player, L = Level.c, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]), face = Math.atan2(-d[0], -d[2]);
    const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)], ahead = (d[0] * f[0] + d[2] * f[1]) / (flat || 1), near = Enemies.near(e);
    const to = (s) => { e.state = s; e.t = 0; }, turn = (r, a = face) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    if (flat > 140) { const hp = e.hp; if (this.place(e, true)) e.hp = hp; return; }
    if (e.air) {                                          // 空から降ってくる
      const y = World.floorBelow(e.p[0], 3, e.p[2]);
      e.v[1] -= GRAVITY * dt; e.p[1] += e.v[1] * dt;
      if (e.p[1] > y) return;
      e.p[1] = y; e.v[1] = 0; e.air = false; e.squash = 0.6; Game.dust(e.p, 20, 12); Sound.thud(0.8 * near); Game.addShake(0.35 * near);
    }
    if (Game.dead && e.state !== 'charge') { if (e.state !== 'walk') to('walk'); }

    if (e.state === 'walk') {
      if (!Game.dead && flat < Math.max(60, L.sight) && Enemies.calm <= 0) { e.alert = 0.8; e.cool = 0.3; to('chase'); Sound.rhino(near); return; }
      turn(1, this.way(e, e.yaw)); this.stride(e, e.yaw, 2.5, dt);
    } else if (e.state === 'chase') {                     // 向きを合わせながら近づき、まっすぐ前にとらえたら構える
      if (e.cool <= 0 && flat > 7 && flat < 55 && ahead > 0.94 && d[1] < 8) { to('paw'); Sound.rhino(0.4 + 0.6 * near); if (near > 0.3) Game.sfx('ブルルッ…', 1.3); return; }
      const w = flat < 9 && e.cool > 0 ? face + 2.2 : flat > 25 ? this.way(e, face) : face; turn(3.4, w);      // 近すぎる時は、少し離れて助走をつける
      if (flat > 18 || flat < 9) this.stride(e, e.yaw, Math.min(RHINO.runMax, RHINO.run + Level.n * RHINO.runUp) * (e.wet ? 0.6 : 1), dt);
    } else if (e.state === 'paw') {                       // 頭を下げ、前足で地面をかく。最後の少しは向きを変えない
      const T = this.windup();
      if (e.t < T - 0.2) turn(9);
      if (Math.floor(e.t * 5) !== Math.floor((e.t - dt) * 5)) { Game.dust([e.p[0] + f[0] * 1.5, e.p[1], e.p[2] + f[1] * 1.5], 6, 8); Sound.thud(0.25 * near); }
      if (e.t > T) { e.struck = false; to('charge'); Sound.whoosh(near); Sound.rhino(near); if (near > 0.2) Game.sfx('ドドドドドッ!!', 1.8); }
    } else if (e.state === 'charge') {                    // 猪突猛進。ほとんど曲がれない
      if (ahead > 0) turn(RHINO.turn);
      const sp = Math.min(RHINO.chargeMax, RHINO.charge + Level.n * RHINO.chargeUp) * Math.min(1, 0.4 + e.t * 2) * (e.wet ? 0.6 : 1);
      const side = d[0] * f[1] - d[2] * f[0], fore = d[0] * f[0] + d[2] * f[1];
      if (!e.struck && Math.abs(side) < 1.7 && fore > -1.5 && fore < 4.4 && d[1] > -2 && d[1] < 2.6) { e.struck = true; Game.hurt(L.damage * KINDS.rhino.damage, [f[0] * 28, 16, f[1] * 28]); if (Game.inv > 0) Game.sfx('ドカァッ!!', 1.7); }
      for (const o of Enemies.list) if (o !== e && Enemies.alive(o) && o.kind !== 'boss' && o.kind !== 'rhino' && !Enemies.giant(o) && Math.abs(o.p[1] - e.p[1]) < 3 && Math.hypot(o.p[0] - e.p[0] - f[0] * 2.5, o.p[2] - e.p[2] - f[1] * 2.5) < 2.4 + 0.4 * o.s) { o.rammed = true; Enemies.hit(o, [f[0] * 32, 20, f[1] * 32], 3); if (Enemies.alive(o)) o.rammed = false; }      // ほかの敵もはね飛ばす
      Props.blast(e.p[0] + f[0] * 2.5, e.p[1] + 1, e.p[2] + f[1] * 2.5, 3.2, 20);
      const nose = this.wall(e.p[0] + f[0] * 3.8, e.p[1], e.p[2] + f[1] * 3.8, 0.5), ok = !nose && this.stride(e, e.yaw, sp, dt);
      if (!ok && (nose || Math.max(Math.abs(e.p[0]), Math.abs(e.p[2])) < ISLAND - 8)) this.crash(e, f, near);
      else if (!ok || e.t > RHINO.time || (ahead < 0 && flat > 16)) { e.slide = ok ? sp : 0; to('skid'); }
    } else if (e.state === 'skid') {                      // 通りすぎたら、足をふんばって止まる
      e.slide = damp(e.slide || 0, 0, 5, dt); if (e.slide > 1) { this.stride(e, e.yaw, e.slide, dt); Game.dust(e.p, 1, 5); }
      if (e.t > 0.75) { e.cool = 0.2 + Math.random() * 0.7; to('chase'); }
    } else if (e.state === 'dizzy') { if (e.t > RHINO.stun) { e.cool = 0.6; to('chase'); Sound.rhino(0.6 * near); } } else to('chase');
  },

  // 壁に激突して目を回す
  crash(e, f, near) {
    e.state = 'dizzy'; e.t = 0; e.squash = 0.6;
    found: for (const y of [2.5, 1.5]) for (const n of [3, 4, 5]) if (Wreck.smash([e.p[0] + f[0] * n, e.p[1] + y, e.p[2] + f[1] * n], [f[0], 0, f[1]], 0.4)) break found;
    Sound.thud(near); Game.addShake(0.5 * near); if (near > 0.2) { Game.sfx('ゴチーン!!', 1.8); Level.tell('rhino', '<b>チャンス</b>目を回したサイの<b>背中に飛び乗ると、操縦できる！</b> 攻撃も2倍効く'); }
  },

  // 主人公との接触。背中は踏める。突進していなければ、押されるだけ
  touch(e) {
    const P = Player, c = Math.cos(e.yaw), s = Math.sin(e.yaw), x = P.p[0] - e.p[0], z = P.p[2] - e.p[2], lx = x * c - z * s, lz = x * s + z * c, feet = P.p[1] - P.hh - e.p[1] - (e.bob || 0), n = V.norm([-x, 0, -z]);
    if (e.air || (Game.inv > 0.35 && P.dashT <= 0 && !P.slamming)) return;
    if (e.state === 'dizzy' && e.t > 0.15 && !P.slamming && P.dashT <= 0 && !Game.dead && Ride.kind !== 'rhino' && Math.abs(lx) < 2 && lz > -4 && lz < 3.4 && P.v[1] < 0 && !P.grounded && feet > 1 && feet < 5) { Ride.tame(e); return; }      // 飛び乗る
    if (Math.abs(lx) < 1.7 && lz > -4 && lz < 2.9 && P.v[1] < -3 && feet > 1.4 && feet < 4.6) {
      const slam = P.slamming; if (Enemies.hit(e, [n[0] * 20, 16, n[2] * 20], slam ? 3 : 1)) { P.bounce(slam ? 28 : 22); Game.inv = Math.max(Game.inv, 0.4); Game.onStomp(); }
      return;
    }
    if (feet > 3.4 || feet < -2) return;
    if (P.dashT > 0 && Math.abs(lx) < 2.2 && lz > -4.4 && lz < 3.2) { if (Enemies.hit(e, [n[0] * 20, 12, n[2] * 20], 2)) { P.shove([-n[0] * 16, 14, -n[2] * 16]); P.bounce(14); Game.inv = Math.max(Game.inv, 0.35); } return; }
    if (e.state === 'charge') return;
    for (const i of [-1.6, 1.2]) {
      const a = x - s * i, b = z - c * i, l = Math.hypot(a, b);
      if (l > 1.8 || l < 0.01) continue;
      const m = Math.min(0.3, 1.8 - l), solids = P.near(1); P.moveAxis(0, a / l * m, solids); P.moveAxis(2, b / l * m, solids);
    }
  },
};

Object.assign(Looks, {
  // サイ：樽のような体、よろいのような皮のひだ、低い頭に大小2本の角、短く太い脚
  rhino(e, { part, seg, fly, body, mat, dizzy, t }) {
    const s = e.state, run = s === 'charge' || (s === 'ridden' && e.fast), low = run ? 1 : s === 'ridden' ? 0.8 : s === 'paw' ? clamp(e.t * 4, 0, 1) : 0, dark = mat ? body : RHINO_DARK, pale = mat ? body : RHINO_PALE, horn = mat ? body : RHINO_HORN;
    const X = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], breathe = Math.sin(t * 3 + e.step) * 0.01, by = run ? Math.sin(e.step * 2) * 0.04 : 0;
    part(0, -0.08 + by, 0.12, 0.37, 0.33 + breathe, 0.55, body, mat); part(0, 0.04 + by, 0.62, 0.32, 0.29, 0.2, body, mat); part(0, 0.08 + by, -0.36, 0.34, 0.32, 0.24, body, mat);      // 胴、しり、肩
    part(0, 0.36 + by, -0.32, 0.24, 0.1, 0.24, body, mat, X(0.15)); part(0, -0.38 + by, 0.12, 0.28, 0.06, 0.5, pale, mat);                                       // 肩のこぶ、おなか
    for (const [z, w, h] of [[-0.12, 0.39, 0.34], [0.42, 0.385, 0.33]]) part(0, -0.04 + by, z, w, h, 0.03, dark, mat);                                              // 皮のひだ
    for (const i of [-1, 1]) for (const [y, z] of [[0.1, -0.4], [-0.08, -0.32], [0.08, 0.62], [-0.08, 0.55]]) part(i * 0.345, y + by, z, 0.02, 0.05, 0.05, dark, mat);      // 皮のいぼ
    // 頭：突進の時は低く下げて、角を前へ突き出す
    const sway = dizzy ? Math.sin(t * 6) * 0.12 : s === 'paw' ? Math.sin(t * 14) * 0.03 : 0, hy = 0.06 - low * 0.26 + by, at = (y, z) => [sway, hy + y, -0.78 + z];
    seg([0, 0.08 + by, -0.5], at(0, 0), 0.23, body, mat);
    part(sway, hy, -0.86, 0.2, 0.2, 0.24, body, mat); part(sway, hy - 0.05, -1.14, 0.15, 0.15, 0.16, body, mat); part(sway, hy - 0.13, -1.26, 0.13, 0.07, 0.06, pale, mat);
    const up = 1 - low * 0.55, fw = 0.12 + low * 0.38, base = at(0.08, -0.42), mid = [sway, base[1] + 0.3 * up, base[2] - fw * 0.5], tip = [sway, base[1] + 0.62 * up, base[2] - fw * 0.75];
    seg(base, mid, 0.075, horn, mat); seg(mid, tip, 0.04, horn, mat); part(sway, base[1], base[2], 0.1, 0.04, 0.1, dark, mat);                                       // 大きい角
    seg(at(0.17, -0.16), at(0.42, -0.24), 0.045, horn, mat);                                                                                                         // 小さい角
    for (const i of [-1, 1]) {
      part(sway + i * 0.19, hy + 0.07, -0.98, 0.025, low ? 0.03 : 0.035, 0.04, low ? C.vermilion : C.navy, low ? 5 : mat);                                            // 目。怒ると赤い
      part(sway + i * 0.15, hy + 0.27, -0.72, 0.05, 0.1, 0.03, body, mat, [0, 0, Math.sin(-i * 0.15), Math.cos(0.15)]); part(sway + i * 0.08, hy - 0.07, -1.31, 0.025, 0.025, 0.01, dark, mat);      // 耳、鼻の穴
      if (low && !fly) { const k = (t * 2.4 + (i > 0 ? 0.5 : 0)) % 1; part(sway + i * (0.1 + k * 0.3), hy - 0.08 + k * 0.12, -1.34 - k * (run ? 0 : 0.25) + (run ? k * 0.5 : 0), 0.05 + k * 0.05, 0.05 + k * 0.05, 0.05 + k * 0.05, C.white, 0); }      // 鼻息
    }
    seg([0, 0.15 + by, 0.8], [Math.sin(t * 5) * 0.12, run ? 0.3 : -0.15, 0.98], 0.03, dark, mat);                                                                     // しっぽ
    // 太い脚。走る時は前後の脚を大きく振る。構える時は右の前足で地面をかく
    for (const [z, k] of [[-0.36, 0], [0.55, 1]]) for (const i of [-1, 1]) {
      const ph = e.step + (run ? k * 2.4 + (i > 0 ? 0.5 : 0) : (i > 0 ? Math.PI : 0) + k * Math.PI), dig = s === 'paw' && !k && i > 0;
      const st = fly ? Math.sin(t * 9 + k * 2 + i) * 0.2 : dig ? -0.1 + Math.sin(e.t * 15) * 0.18 : s === 'skid' ? -0.2 : Math.sin(ph) * (run ? 0.3 : 0.12), lift = fly ? 0.1 : dig ? Math.max(0, Math.cos(e.t * 15)) * 0.15 : s === 'skid' ? 0 : Math.max(0, Math.cos(ph)) * (run ? 0.16 : 0.06);
      const hip = [i * 0.24, -0.2 + by, z], ft = [i * 0.25, -0.74 + lift, z + st];
      seg(hip, ft, 0.115, body, mat); part(ft[0], ft[1] - 0.05, ft[2] - 0.02, 0.13, 0.06, 0.14, dark, mat);
      for (const j of [-1, 0, 1]) part(ft[0] + j * 0.08, ft[1] - 0.07, ft[2] - 0.16, 0.03, 0.035, 0.02, pale, mat);                                                    // ひづめ
    }
  },
});
