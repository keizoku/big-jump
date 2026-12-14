'use strict';
// 狼。夜の街と森に群れで出る。遠ぼえすると、しばらく全員の足が速くなる。
// まわりを囲み、うなってから飛びつき、すぐ離れてまた来る。空のコースでは追っ手になる（js/course.js）
const WOLF = {
  speed: 1.35, more: 3,           // 走る速さ：レベルの速さの何倍か + m/s
  hot: 6, hotSpeed: 1.3,          // 遠ぼえの後、足が速くなる秒数と倍率
  leap: 25, from: 8,              // 飛びつく速さ m/s と、その距離 m
};
KINDS.wolf = { color: [0.62, 0.68, 0.82], size: () => 1.25 + Math.random() * 0.2, speed: 1, windup: 1, damage: 0.8 };

const Wolf = {
  hot: 0, wait: 0,

  step(dt) { this.hot -= dt; this.wait -= dt; },
  think(e, d, flat, face, sees, dt) {
    const L = Level.c, to = (s) => { e.state = s; e.t = 0; }, f = [-Math.sin(e.yaw), -Math.cos(e.yaw)];
    const turn = (r, a = face) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    const run = (sp) => { e.step += sp * dt * 1.1; return Enemies.walk(e, -Math.sin(e.yaw) * sp * dt, -Math.cos(e.yaw) * sp * dt); };
    const sp = (L.chase * WOLF.speed + WOLF.more) * (this.hot > 0 ? WOLF.hotSpeed : 1);
    if (e.state !== 'pounce') e.lift = 0;
    if (!e.side) e.side = Math.random() < 0.5 ? -1 : 1;
    if (e.state === 'howl') {
      turn(5);
      if (e.t > 1.1) { this.hot = WOLF.hot; to('chase'); }
    } else if (e.state === 'chase') {
      if (!sees) { if (flat > L.sight * 1.4 || e.t > 4) { to('walk'); return; } } else e.t = 0;
      if (this.wait <= 0 && flat < 45 && !Game.dead) { this.wait = 14; to('howl'); Sound.howl(0.4 + 0.6 * Enemies.near(e)); if (Enemies.near(e) > 0.2) Game.sfx('アオォーン!!', 1.3); return; }
      if (flat < WOLF.from && flat > 1.5 && e.cool <= 0 && Enemies.calm <= 0 && Math.abs(d[1]) < 3 && !Game.dead) { to('coil'); Enemies.calm = L.gap * 0.7; Sound.growl(0.3 + 0.5 * Enemies.near(e)); return; }
      // 1頭ずつ違う向きから囲む
      const i = Enemies.list.indexOf(e) % 4, ring = flat < 14 ? 1.3 - clamp((flat - 7) * 0.2, -0.5, 1) : 0.15 + i * 0.16;
      turn(9, face + e.side * ring);
      if (!run(sp * (flat < 8 ? 0.8 : 1))) { e.stuck = (e.stuck || 0) + dt; if (e.stuck > 0.2) { e.side = -e.side; e.stuck = 0; } }
    } else if (e.state === 'coil') {
      turn(14);
      if (e.t > Math.max(0.3, L.windup)) { e.struck = false; to('pounce'); Sound.bark(0.3 + 0.6 * Enemies.near(e)); }
    } else if (e.state === 'pounce') {
      e.lift = Math.sin(clamp(e.t / 0.38, 0, 1) * Math.PI) * 0.9;
      Enemies.walk(e, f[0] * WOLF.leap * dt, f[1] * WOLF.leap * dt);
      if (!e.struck && flat < 1.6 && Math.abs(d[1] - e.lift) < 1.8) { e.struck = true; Game.hurt(L.damage * KINDS.wolf.damage, [f[0] * 10, 6, f[1] * 10]); Game.sfx('ガブッ!', 1); }
      if (e.t > 0.38) { e.away = face + Math.PI + e.side * 0.7; to('flee'); }
    } else if (e.state === 'flee') {                    // 噛んだら、いったん離れる
      turn(8, e.away); run(sp);
      if (e.t > 0.8) { e.cool = 0.5 + Math.random(); e.side = -e.side; to('chase'); }
    } else to('chase');
  },
};

// 低い姿勢の四つ足。とがった耳、長い鼻、太いしっぽ
Looks.wolf = function (e, { part, seg, fly, body, mat, t }) {
  const s = e.state, low = s === 'coil' ? 0.16 : 0, air = s === 'pounce' || s === 'hop' || fly, howl = s === 'howl' ? clamp(e.t * 5, 0, 1) * clamp((1.1 - e.t) * 6, 0, 1) : 0, open = s === 'coil' || s === 'pounce' || howl > 0.5 ? 0.09 : 0, PALE = mat ? body : [0.86, 0.88, 0.92];
  part(0, 0.02 - low, 0.12, 0.2, 0.2, 0.48, body, mat); part(0, 0.08 - low, -0.28, 0.27, 0.27, 0.26, body, mat); part(0, -0.12 - low, -0.22, 0.18, 0.12, 0.3, PALE, mat);      // 胴と、たてがみのある胸
  const h = [0, 0.36 - low * 1.6 + howl * 0.28, -0.72 + howl * 0.16], up = howl * 0.95, q = [Math.sin(up / 2), 0, 0, Math.cos(up / 2)], hd = (x, y, z, a, b, c, col, m = mat) => { const r = Q.rot(q, [x, y, z]); part(h[0] + r[0], h[1] + r[1], h[2] + r[2], a, b, c, col, m, q); };
  seg([0, 0.12 - low, -0.4], h, 0.16, body, mat);
  hd(0, 0, 0, 0.19, 0.17, 0.18, body); hd(0, -0.03, -0.3, 0.09, 0.075, 0.18, PALE); hd(0, 0.02, -0.48, 0.045, 0.035, 0.03, C.navy, 0); hd(0, -0.12 - open, -0.26, 0.07, 0.03, 0.16, body); if (open) hd(0, -0.11, -0.24, 0.055, 0.04, 0.12, MOUTH, 0);
  for (const i of [-1, 1]) {
    hd(i * 0.12, 0.25, 0.04, 0.06, 0.12, 0.04, body); hd(i * 0.1, 0.05, -0.185, 0.05, fly ? 0.01 : 0.028, 0.012, C.yellow, 5); hd(i * 0.06, -0.1, -0.42, 0.015, 0.045, 0.015, C.white, 0);
    for (const k of [-1, 1]) {                          // 前足と後ろ足。走ると前後がそろって伸び縮みする
      const ph = e.step + (k > 0 ? 2.4 : 0) + (i > 0 ? 0.5 : 0), st = air ? k * 0.55 : Math.sin(ph) * 0.34, lift = air ? 0.25 : Math.max(0, Math.cos(ph)) * 0.16, z = k * 0.4 + 0.02, kn = [i * 0.17, -0.4 - low * 0.3 + lift * 0.5, z + st * 0.5 + 0.07], ft = [i * 0.17, -0.8 + lift, z + st];
      seg([i * 0.17, -0.06 - low, z], kn, 0.085, body, mat); seg(kn, ft, 0.05, body, mat); part(ft[0], ft[1], ft[2] - 0.05, 0.07, 0.045, 0.1, C.navy);
    }
  }
  const w = Math.sin(t * 6 + e.step) * 0.1, t1 = [w, 0.18 - low, 0.85], t2 = [w * 2, 0.05 - low, 1.2]; seg([0, 0.1 - low, 0.55], t1, 0.09, body, mat); seg(t1, t2, 0.12, body, mat); part(...t2, 0.07, 0.07, 0.1, PALE, mat);
};
