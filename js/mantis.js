'use strict';
// 巨大カマキリ。立ち上がると高さ約12m。
//   近くでは、2本の鎌を振り上げてから、前の地面ごと斬りつける（赤い輪の中が危ない）
//   離れると、低く構えてから大きく跳び、狙った場所へ鎌を突き立てる
//   跳びつきをよけると、鎌が地面に刺さって少しの間抜けない。その間はダメージが2倍
//   街では Level 5 から2匹同時に出る
//   背中や頭は踏める
const MANTIS = {
  size: 5.6,                                       // 大きさ
  run: 13, runUp: 0.7, runMax: 21,                 // 歩く速さ m/s、1レベルごとの増え方、上限
  leap: 1.0,                                       // 跳びつきの時間（秒）
  stuck: 1.8,                                      // 鎌が地面に刺さって動けない秒数
};
const MANTIS_BLADE = [0.30, 0.62, 0.24], MANTIS_DARK = [0.24, 0.50, 0.20], MANTIS_EYE = [0.74, 0.95, 0.42], MANTIS_WING = [0.62, 0.86, 0.48];
Object.assign(KINDS, {
  mantis: { color: [0.46, 0.80, 0.32], size: () => MANTIS.size, speed: 1, windup: 1, damage: 2.2 },
});

const Mantis = {
  hp: () => 14 + Math.floor(Math.max(0, Level.n - 3) / 2),
  windup: () => Math.max(0.42, 0.68 - Level.n * 0.02),

  // 遠くに置く。fall なら空から降ってくる
  place(e, fall) {
    const P = Player.p, hp = e.kind === 'mantis' && e.state !== 'gone' && e.hp > 0 ? e.hp : 0;
    for (let n = 0; n < 90; n++) {
      const a = Math.random() * 6.283, r = 45 + Math.random() * 30, x = P[0] - Math.sin(a) * r, z = P[2] - Math.cos(a) * r, y = Dino.stand(x, z);
      if (y === null) continue;
      Object.assign(e, Enemies.make(x, y + (fall ? 60 : 0), z, 'mantis'), { air: fall, yaw: Math.atan2(x - P[0], z - P[2]) });
      if (hp) e.hp = hp;
      return true;
    }
    e.state = 'gone'; e.t = 1;
    return false;
  },

  // 1歩ぶん進む。カサカサと軽い足音
  stride(e, yaw, sp, dt) {
    const x = e.p[0] - Math.sin(yaw) * sp * dt, z = e.p[2] - Math.cos(yaw) * sp * dt, y = Dino.stand(x, z), was = Math.floor(e.step / Math.PI);
    if (y === null && Dino.stand(e.p[0], e.p[2]) !== null) return false;
    e.p = [x, damp(e.p[1], y ?? e.p[1], 8, dt), z]; e.step += sp * dt * 0.55;
    if (Math.floor(e.step / Math.PI) !== was) { const n = Enemies.near(e); Sound.step(0.6 * n); if (n > 0.3) Game.dust(e.p, 3, 4); }
    Dino.trample(e, 3.2);
    return true;
  },

  think(e, dt) {
    const P = Player, L = Level.c, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]), face = Math.atan2(-d[0], -d[2]);
    const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)], ahead = (d[0] * f[0] + d[2] * f[1]) / (flat || 1), dmg = L.damage * KINDS.mantis.damage, near = clamp(1 - flat / 100, 0, 1);
    const to = (s) => { e.state = s; e.t = 0; }, turn = (r, a = face) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    const aim = (T, lo, hi) => {                          // 狙う場所。体から lo〜hi m の範囲
      const c = Attacks.ahead(T, 0.5), x = c[0] - e.p[0], z = c[2] - e.p[2], l = Math.hypot(x, z) || 1, k = clamp(l, lo, hi) / l, q = [e.p[0] + x * k, 0, e.p[2] + z * k];
      q[1] = World.floorBelow(q[0], c[1] + 1, q[2]); return q;
    };
    const T = this.windup();
    if (flat > 150) { this.place(e, true); return; }
    if (e.air && e.state !== 'leap') {                    // 空から降ってくる
      const y = World.floorBelow(e.p[0], 3, e.p[2]);
      e.v[1] -= GRAVITY * dt; e.p[1] += e.v[1] * dt;
      if (e.p[1] > y) return;
      e.p[1] = y; e.v[1] = 0; e.air = false; e.squash = 0.5; Game.dust(e.p, 30, 14, MANTIS_WING); Sound.thud(0.8 * near); Game.addShake(0.4 * near); Game.sfx('ズザァッ!!', 1.6);
    }
    if (Game.dead && e.state !== 'leap') { e.mark = null; if (e.state !== 'walk') to('walk'); }

    if (e.state === 'walk') {
      if (!Game.dead && flat < Math.max(70, L.sight) && Enemies.calm <= 0) { to('threat'); Sound.mantis(0.5 + 0.5 * near); Game.sfx('キシャアアッ!!', 2); return; }
      turn(1, Dino.way(e, e.yaw)); this.stride(e, e.yaw, 4, dt);
    } else if (e.state === 'threat') {                    // 立ち上がって、鎌と羽を広げておどす
      turn(3); if (e.t > 1.3) { e.cool = 0.3; to('chase'); }
    } else if (e.state === 'chase') {
      if (e.cool <= 0 && flat < 12 && d[1] < 7) { e.mark = { p: aim(T, 6, 10), r: 5, T }; e.combo = Level.n >= 8 ? 2 : 1; to('raise'); Sound.mantis(0.4); return; }
      const busy = Enemies.list.some((o) => o !== e && o.kind === 'mantis' && (o.state === 'crouch' || o.state === 'leap'));      // 2匹いても、跳ぶのは1匹ずつ
      if (e.cool <= 0 && !busy && flat > 16 && flat < 45 && ahead > 0.85 && d[1] < 6) { e.mark = { p: aim(MANTIS.leap + 0.7, 0, 45), r: 5, T: 0.7 + MANTIS.leap }; to('crouch'); Sound.mantis(0.5 * near + 0.2); return; }
      turn(3.8, flat < 12 ? face : Dino.way(e, face));
      if (flat > 9) this.stride(e, e.yaw, Math.min(MANTIS.runMax, MANTIS.run + Level.n * MANTIS.runUp) * (flat > 35 ? 1.25 : 1), dt);
    } else if (e.state === 'raise') {                     // 鎌を振り上げる
      if (e.t < T * 0.6) { e.mark.p = aim(T - e.t, 6, 10); turn(8, Math.atan2(e.p[0] - e.mark.p[0], e.p[2] - e.mark.p[2])); }
      if (e.t >= T) {
        const m = e.mark, x = P.p[0] - m.p[0], z = P.p[2] - m.p[2], h = P.p[1] - P.hh - m.p[1]; e.mark = null; to('slash');
        Game.crack(m.p, 4.5); Game.dust(m.p, 20, 12); Sound.blade(1); Sound.thud(0.6 * near); Game.addShake(0.35 * near); Game.sfx('ズバァッ!!', 1.8); Props.blast(...m.p, 6, 14);
        if (Math.hypot(x, z) < m.r && h < 5 && h > -2) Game.hurt(dmg, [f[0] * 18, 12, f[1] * 18]);
      }
    } else if (e.state === 'slash') {                     // 振り下ろしたあと。続けてもう一度振ることもある
      if (e.t > 0.55) {
        if (e.combo > 0 && flat < 14) { e.combo--; e.mark = { p: aim(T * 0.8, 6, 10), r: 5, T: T * 0.8 }; e.state = 'raise'; e.t = T * 0.2; return; }
        e.cool = 0.4 + Math.random() * 0.5; to('chase');
      }
    } else if (e.state === 'crouch') {                    // 低く構えて、跳ぶ先を狙う
      turn(8, Math.atan2(e.p[0] - e.mark.p[0], e.p[2] - e.mark.p[2]));
      if (e.t < 0.45) e.mark.p = aim(MANTIS.leap + 0.7 - e.t, 0, 45);
      if (e.t > 0.7) { e.from = e.p.slice(); e.air = true; to('leap'); Sound.whoosh(1); Game.sfx('バッ!!', 1.4); }
    } else if (e.state === 'leap') {                      // 弧を描いて跳ぶ。羽ばたく
      const k = clamp(e.t / MANTIS.leap, 0, 1), m = e.mark;
      e.p = [lerp(e.from[0], m.p[0], k), lerp(e.from[1], m.p[1], k) + Math.sin(k * Math.PI) * 14, lerp(e.from[2], m.p[2], k)];
      if (k >= 1) {
        e.air = false; e.mark = null; e.squash = 0.5; to('stuck');
        Attacks.boom(m.p, m.r, dmg, { ground: false }); Game.crack(m.p, 7); Game.addShake(0.5 * near); Game.sfx('ザクゥッ!!', 2);
        Level.tell('mantis', '<b>チャンス</b>カマキリの鎌が地面に刺さった！ 今なら2倍効く');
      }
    } else if (e.state === 'stuck') {                     // 鎌が地面に刺さって抜けない。ここが隙
      if (Math.random() < dt * 4) Game.dust([e.p[0] - Math.sin(e.yaw) * 5, e.p[1], e.p[2] - Math.cos(e.yaw) * 5], 2, 4);
      if (e.t > MANTIS.stuck) { e.cool = 0.4 + Math.random() * 0.4; to('chase'); Sound.mantis(0.4 * near); }
    } else to('chase');
  },

  // 倒れた時。空の彼方へ吹っ飛ばす
  fell(e, v) {
    const l = Math.hypot(v[0], v[2]) || 1; e.v = [v[0] / l * 24, 60, v[2] / l * 24]; e.w = [2.8, 1.6, 2.2];
    Level.c.kinds.mantis = Math.max(0, Level.c.kinds.mantis - 1);      // 倒したカマキリは補充しない
    for (let i = 0; i < 2; i++) { const a = i * 3 + e.yaw, x = e.p[0] + Math.cos(a) * 3, z = e.p[2] + Math.sin(a) * 3; Items.add([x, World.floorBelow(x, 3, z), z]); }
    Game.dust(e.p, 36, 18, MANTIS_WING); Game.addShake(0.8); Sound.ko(1); Sound.mantis(0.6); Game.sfx('ドッゴォォン!!', 2.2); Game.banner('撃破!!', '巨大カマキリを吹っ飛ばした！');
  },

  // 主人公との接触。背中と頭は踏める。足には押される
  touch(e) {
    const P = Player, x = P.p[0] - e.p[0], z = P.p[2] - e.p[2], feet = P.p[1] - P.hh - e.p[1], l = Math.hypot(x, z), n = V.norm([-x, 0, -z]);
    if (e.state === 'leap' || (Game.inv > 0.35 && P.dashT <= 0 && !P.slamming)) return;
    const top = (e.state === 'threat' || e.state === 'raise' ? 1.7 : e.state === 'crouch' || e.state === 'stuck' ? 1.15 : 1.35) * e.s;
    if (l < 3.6 && P.v[1] < -3 && feet < top + 1 && feet > top - 4.5) {
      const slam = P.slamming; if (Enemies.hit(e, [n[0] * 20, 16, n[2] * 20], slam ? 3 : 1)) { P.bounce(slam ? 28 : 22); Game.inv = Math.max(Game.inv, 0.4); Game.onStomp(); }
      return;
    }
    if (P.dashT > 0 && feet < top && l < 4.2) { if (Enemies.hit(e, [n[0] * 20, 12, n[2] * 20], 2)) { P.shove([-n[0] * 16, 14, -n[2] * 16]); P.bounce(14); Game.inv = Math.max(Game.inv, 0.35); } return; }
    if (feet < 4 && l < 2.6 && l > 0.01) { const m = Math.min(0.3, 2.6 - l), solids = P.near(1); P.moveAxis(0, x / l * m, solids); P.moveAxis(2, z / l * m, solids); }
  },
};

Object.assign(Looks, {
  // 巨大カマキリ：三角の頭に大きな目、長い首（前胸）、2本の鎌、4本の細い脚、反り上がったおなかと、たたんだ羽
  mantis(e, { part, seg, fly, body, mat, dizzy, t }) {
    const s = e.state, T = Mantis.windup(), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const dark = mat ? body : MANTIS_DARK, wing = mat ? body : MANTIS_WING;
    const up = s === 'threat' ? ease(e.t / 0.4) : s === 'raise' ? ease(e.t / (T * 0.7)) : 0;          // 鎌を振り上げる
    const down = s === 'slash' ? 1 - ease((e.t - 0.25) / 0.3) : s === 'stuck' ? 1 : 0;                 // 振り下ろした
    const low = s === 'crouch' ? ease(e.t / 0.5) * 0.25 : s === 'stuck' ? 0.18 : 0, rear = s === 'threat' ? ease(e.t / 0.4) * 0.15 : up * 0.08;
    const flap = s === 'leap' || s === 'threat' || fly, sway = Math.sin(t * 1.3 + e.step * 0.2) * 0.03;
    const hip = [0, -0.05 - low, 0.25], ch = [0, 0.12 - low * 0.6 + rear * 0.6, -0.12], nk = [sway, 0.62 - low + rear + (dizzy ? Math.sin(t * 3) * 0.05 : 0), -0.42 - down * 0.25 + up * 0.08];
    // おなか：上に反って、しまが入る。羽をたたむ（跳ぶ時とおどす時は広げる）
    const a1 = [0, 0.06 - low * 0.5, 0.75], a2 = [0, 0.3 - low * 0.3, 1.2];
    seg(hip, a1, 0.2, body); seg(a1, a2, 0.15, body);
    for (let i = 0; i < 4; i++) { const k = 0.2 + i * 0.22, p = [0, lerp(hip[1], a2[1], k) - 0.02, lerp(hip[2], a2[2], k)]; part(p[0], p[1], p[2], 0.205 - i * 0.03, 0.17 - i * 0.03, 0.025, dark); }
    if (flap) for (const i of [-1, 1]) { const w = Math.sin(t * 38) * 0.25 + 0.75; part(i * 0.55 * w, 0.32, 0.55, 0.5 * w, 0.02, 0.32, wing, mat || 0, [0, 0, Math.sin(i * 0.25), Math.cos(0.25)]); }
    else for (const i of [-1, 1]) part(i * 0.09, 0.2 - low * 0.4, 0.7, 0.13, 0.03, 0.5, wing);
    seg(hip, ch, 0.17, body);                                                                           // 胸
    seg(ch, nk, 0.085, body); part(nk[0], nk[1] - 0.08, nk[2] + 0.05, 0.1, 0.05, 0.07, dark);          // 長い首
    // 頭：三角に近い形。大きな黄色い目と、ひげ
    const hd = [nk[0], nk[1] + 0.12, nk[2] - 0.08];
    part(hd[0], hd[1], hd[2], 0.2, 0.07, 0.07, body); part(hd[0], hd[1] - 0.09, hd[2] - 0.02, 0.1, 0.06, 0.06, body); part(hd[0], hd[1] - 0.16, hd[2] - 0.03, 0.045, 0.04, 0.05, dark);
    for (const i of [-1, 1]) {
      part(hd[0] + i * 0.2, hd[1] + 0.04, hd[2], 0.07, 0.08, 0.075, MANTIS_EYE, mat ? 5 : 0); part(hd[0] + i * 0.215, hd[1] + 0.03, hd[2] - 0.07, 0.022, 0.03, 0.01, MANTIS_DARK);
      seg([hd[0] + i * 0.06, hd[1] + 0.06, hd[2] - 0.04], [hd[0] + i * (0.3 + sway), hd[1] + 0.5, hd[2] - 0.35], 0.012, dark); seg([hd[0] + i * (0.3 + sway), hd[1] + 0.5, hd[2] - 0.35], [hd[0] + i * 0.45, hd[1] + 0.6, hd[2] - 0.1], 0.01, dark);
    }
    // 鎌の腕：関節が2つ。肩から「付け根」、ひじから「とげのある太い腕」、手首から「鎌」。
    // ふだんは鎌を腕にたたんで胸の前に。振り上げると鎌を開いて高く。振り下ろすと前の地面へ深く刺す
    for (const i of [-1, 1]) {
      const sh = [i * 0.12, nk[1] - 0.12, nk[2] + 0.04], mix = (a, b, c) => [0, 1, 2].map((k) => lerp(lerp(a[k], b[k], up), c[k], down)), add = (a, b) => a.map((x, k) => x + b[k]);
      const j1 = mix(add(sh, [i * 0.07, -0.5, -0.42]), add(sh, [i * 0.3, 0.42, -0.55]), add(sh, [i * 0.15, -0.38, -0.78]));      // 付け根は長め                  // ひじ
      const j2 = mix(add(j1, [i * 0.03, 0.5, -0.36]), add(j1, [i * 0.22, 0.62, -0.08]), [i * 0.25, -0.12 - low, -1.7]);                         // 手首
      const tip = mix(add(j2, [i * -0.02, -0.66, 0.26]), add(j2, [i * 0.04, -0.6, -0.34]), [i * 0.2, -0.84, -1.45]);                          // 鎌の先。いつも下向き。たたむと腕に沿い、開くと前下へ。振り下ろすと手前へ閉じて挟む
      seg(sh, j1, 0.045, body); seg(j1, j2, 0.045, body);                                                                               // 細い付け根と腕
      for (const P of [j1, j2]) part(P[0], P[1], P[2], 0.05, 0.05, 0.05, dark);                                                             // 関節
      // 鎌は刀のように：平たい銀の刃が先へ細くなり、内側のふちが白く光る
      const m = V.norm([tip[0] - j2[0], tip[1] - j2[1], tip[2] - j2[2]]), side = V.norm(V.cross(m, [1, 0, 0])), at = (a, o) => a.map((x, k) => x + side[k] * o);
      for (const o of [0, 0.03, 0.06]) seg(at(j2, o), at(tip, o * 0.15), 0.018, MANTIS_BLADE, mat ? 5 : 0);
      seg(at(j2, 0.085), at(tip, 0.012), 0.01, MANTIS_WING);
    }
    // 4本の細い脚。歩くと交互に動く
    for (const [j, z0, z1] of [[0, -0.05, -0.35], [1, 0.25, 0.5]]) for (const i of [-1, 1]) {
      const ph = e.step + (i > 0 ? Math.PI : 0) + j * Math.PI, st = fly ? 0 : Math.sin(ph) * 0.18, lift = fly ? 0.2 : Math.max(0, Math.cos(ph)) * 0.12;
      const kn = [i * 0.55, 0.12 - low * 0.5 + lift, z0 + (z1 - z0) * 0.5 + st], ft = [i * 0.78, -0.83 + lift + (fly ? 0.3 : 0), z1 + st * 1.4];
      seg([i * 0.1, hip[1] + (j ? 0 : 0.05), j ? hip[2] : ch[2] + 0.1], kn, 0.04, body); seg(kn, ft, 0.03, dark);
    }
  },
});
