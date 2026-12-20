'use strict';
// 敵の投げ物（爆弾・岩）と爆発、落ちてくる場所を知らせる赤い輪
const Attacks = {
  list: [], waves: [],

  // from から to へ、T 秒で届く山なりに投げる
  lob(from, to, T, kind, r, damage, boss = false) {
    const v = [(to[0] - from[0]) / T, (to[1] - from[1]) / T + GRAVITY * T / 2, (to[2] - from[2]) / T];
    this.list.push({ p: from.slice(), v, to, T, t: 0, kind, r, damage, boss });
  },

  // 地面を広がる衝撃波。跳んでかわす
  wave(p, damage) { this.waves.push({ p: p.slice(), R: 5, max: p[1] > 3 ? 12 : 38, damage }); Sound.whoosh(1); },

  // 主人公が t 秒後にいそうな足もと。k は先読みの強さ（0〜1）
  ahead(t, k) {
    const P = Player, x = P.p[0] + P.v[0] * t * k, z = P.p[2] + P.v[2] * t * k;
    return [x, World.floorBelow(x, P.p[1] - P.hh + 1, z), z];
  },

  // 爆発。ground なら地面を伝う衝撃なので、跳んでいれば当たらない。foes なら敵も巻き込む
  boom(p, r, damage, { ground = false, foes = false } = {}) {
    const P = Player, d = [P.p[0] - p[0], P.p[1] - p[1], P.p[2] - p[2]], flat = Math.hypot(d[0], d[2]), near = clamp(1 - V.len(d) / 70, 0, 1);
    const f = World.floorBelow(p[0], p[1] + 1, p[2]);
    if (p[1] - f < 2) Game.crack([p[0], f, p[2]], r * 0.8);
    Game.dust(p, 14 + r * 2, 5 + r * 1.6); if (!ground) Game.dust(p, 10, 6 + r * 1.5, C.yellow);
    Sound.thud((ground ? 0.5 : 0.9) * near); Game.addShake(0.5 * near * near);
    if (near > 0.6) Game.sfx(ground ? 'ズシン!!' : 'ドッカーン!!', ground ? 1 : 1.3);
    Props.blast(...p, r * 1.2, 16);
    if (foes) { Enemies.blast(...p, r, 26, null, 2); Wreck.chain(p, WRECK.chain * r / WRECK.blast); }
    if (damage && (ground ? flat < r && Math.abs(P.p[1] - P.hh - p[1]) < 1.5 : V.len(d) < r + 0.5)) {
      const n = flat > 0.1 ? [d[0] / flat, d[2] / flat] : [1, 0];
      Game.hurt(damage, [n[0] * 13, 10, n[1] * 13]);
    }
  },

  step(dt) {
    const o = Beam.eye(), P = Player;
    for (const a of this.list) {
      a.t += dt; a.v[1] -= GRAVITY * dt;
      for (let i = 0; i < 3; i++) a.p[i] += a.v[i] * dt;
      const b = Beam.on && Beam.off(o, a.p);
      if (b && b.r < Beam.radius() + 0.7) { a.done = true; Game.dust(a.p, 8, 7, C.yellow); Sound.pop(0.6); continue; }   // ビームで撃ち落とせる
      const close = Math.hypot(a.p[0] - P.p[0], (a.p[1] - P.p[1]) * 0.7, a.p[2] - P.p[2]) < 0.9;
      if (close || a.t > a.T + 1.5 || (a.t > 0.25 && World.pointHit(a.p))) { a.done = true; Enemies.stray = true; this.boom(a.p, a.r, a.damage, { foes: a.kind === 'bomb' && !a.boss }); Enemies.stray = false; }      // 敵の弾の巻きぞえは、巨大な敵には効かない
    }
    this.list = this.list.filter((a) => !a.done);
    for (const w of this.waves) {
      w.R += 19 * dt;
      const x = P.p[0] - w.p[0], z = P.p[2] - w.p[2], l = Math.hypot(x, z) || 1, feet = P.p[1] - P.hh - w.p[1];
      if (Math.abs(l - w.R) < 0.8 && feet < 0.8 && feet > -1.5) Game.hurt(w.damage, [x / l * 12, 12, z / l * 12]);
    }
    this.waves = this.waves.filter((w) => w.R < w.max);
  },

  // 地面の赤い輪。内側の輪が外側まで広がった時に落ちてくる
  ring(p, r, k) {
    for (const [R, n, w] of [[r, 20, 0.11], [r * clamp(k, 0.05, 1), 12, 0.06]])
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.283;
        Render.push(p[0] + Math.cos(a) * R, p[1] + 0.07, p[2] + Math.sin(a) * R, w, 0.03, R * 3.14 / n * 0.72, C.vermilion, 5, Q.yaw(-a));
      }
  },

  draw(t) {
    for (const w of this.waves) {
      const n = Math.min(64, 16 + Math.floor(w.R * 1.6)), k = clamp((w.max - w.R) / 8, 0, 1);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283; Render.push(w.p[0] + Math.cos(a) * w.R, w.p[1] + 0.1, w.p[2] + Math.sin(a) * w.R, 0.35, (0.35 + 0.35 * (i & 1)) * k + 0.03, w.R * 3.14 / n * 0.8, i & 1 ? C.yellow : C.vermilion, 5, Q.yaw(-a)); }
    }
    for (const a of this.list) {
      const q = Q.yaw(a.t * 8);
      if (a.kind === 'bomb') { Render.push(...a.p, 0.34, 0.34, 0.34, C.navy, 0, q); Render.push(a.p[0], a.p[1] + 0.45, a.p[2], 0.1, 0.14, 0.1, Math.sin(a.t * 30) > 0 ? C.yellow : C.vermilion, 5, q); }
      else Render.push(...a.p, 0.6, 0.6, 0.6, C.metal, 0, q);
      this.ring(a.to, a.r, a.t / a.T);
    }
  },
};
