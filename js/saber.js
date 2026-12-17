'use strict';
// ライトセーバー。押すたびに振る。近くの敵を斬り、飛んでくる弾ははね返し、爆弾は斬り落とす。
// 空のコースでは使えない（空は逃げるだけ）。ここの SABER の数字を変えると手触りが変わる。
const SABER = {
  reach: 4.3,                     // 届く距離 m
  swing: 0.26,                    // ひと振りの時間（秒）。振り終わるまで次は振れない
  damage: 3,                      // ふつうの敵はひと振りで倒れる。大きい敵やボスは何回か
  lit: 3,                         // 振ったあと、刃が出ている時間（秒）。出ている間は弾をはね返す
  guard: 2.4,                     // 弾をはね返す距離 m
};
const SABER_COLOR = [0.42, 1.0, 0.55], SABER_CORE = [0.92, 1.0, 0.94], HILT = [0.62, 0.64, 0.70];

const Saber = {
  t: 9, lit: 0, side: 1, hum: 0, grow: 0,

  reset() { this.t = 9; this.lit = 0; this.grow = 0; },
  on() { return this.lit > 0 && !Course.on(); },
  // 振っている途中なら 0〜1、そうでなければ -1
  k() { return this.t < SABER.swing ? this.t / SABER.swing : -1; },

  // ボタンの処理（120Hz）
  input(dt, input) {
    this.t += dt;
    if (Course.on() || Game.dead) { this.lit = 0; this.grow = 0; return; }
    const was = this.lit > 0;
    this.lit -= dt; this.grow = clamp(this.grow + (this.lit > 0 ? dt * 7 : -dt * 5), 0, 1);
    if (was && this.lit <= 0) Sound.tone(0.12, 420, 90, 0.25, 'sawtooth');      // 刃をしまう
    if (this.lit > 0 && (this.hum -= dt) <= 0) { this.hum = 0.3; Sound.tone(0.035, 98, 101, 0.34, 'sawtooth'); }
    if (input.saberPressed && this.t >= SABER.swing) this.swing();
  },

  swing() {
    const P = Player;
    if (this.lit <= 0) { this.grow = 0.35; Sound.tone(0.18, 90, 520, 0.22, 'sawtooth'); }      // 刃が出る
    this.t = 0; this.lit = SABER.lit; this.side = -this.side;
    Sound.burst(0.45, 600, 2600, 0.2); Sound.tone(0.08, 180, 330, 0.2, 'sawtooth');
    if (!P.grounded && P.v[1] < 3) P.v[1] = Math.max(P.v[1], 3);      // 空中で振ると、少しだけ浮く
    // 届く敵。一人称では前にいる敵だけ、鳥瞰ではいちばん近い敵の方を向いて振る
    const f = [-Math.sin(P.yaw), -Math.cos(P.yaw)];
    const near = Enemies.list.filter((e) => Enemies.alive(e)).map((e) => {
      const c = Enemies.center(e), d = [c[0] - P.p[0], c[1] - P.p[1], c[2] - P.p[2]];
      return { e, d, l: Math.hypot(d[0], d[2]) - 0.6 * (e.s - 1) - 0.4 };
    }).filter((h) => h.l < SABER.reach && Math.abs(h.d[1]) < 2.4 + h.e.s * 0.8).sort((a, b) => a.l - b.l);
    if (View.bird && near.length) View.face = Math.atan2(-near[0].d[0], -near[0].d[2]);
    const face = View.bird && near.length ? [-Math.sin(View.face), -Math.cos(View.face)] : f;
    let n = 0;
    for (const h of near) {
      const u = V.norm([h.d[0], 0, h.d[2]]);
      if (h.l > 1 && u[0] * face[0] + u[2] * face[1] < -0.15) continue;      // 後ろの敵には届かない（体のすぐそばは別）
      if (Enemies.hit(h.e, [u[0] * 26, 14, u[2] * 26], SABER.damage)) {
        n++; const c = Enemies.center(h.e);
        Game.dust(c, 10, 9, SABER_COLOR); Game.dust(c, 6, 6, C.yellow);
      }
      if (n >= 4) break;
    }
    // 爆弾や岩も、刃の届く所なら斬り落とす
    for (const a of Attacks.list) if (Math.hypot(a.p[0] - P.p[0], a.p[1] - P.p[1], a.p[2] - P.p[2]) < SABER.reach) { a.done = true; Game.dust(a.p, 10, 8, SABER_COLOR); Sound.pop(0.6); n++; }
    Attacks.list = Attacks.list.filter((a) => !a.done);
    if (n) { Sound.blade(0.9); Sound.thud(0.4); Game.stop = 0.05; Game.addShake(0.22); Game.sfx(n > 1 ? 'ズババッ!!' : 'ズバッ!!', 1.3 + n * 0.1); }
    else Game.sfx('ブォン', 0.8);
  },

  // 刃が出ている間は、近くに来た弾をはね返す。はね返った弾は敵に当たる（60Hz）
  step(dt) {
    if (!this.on()) return;
    const P = Player;
    for (const s of Shots.list) {
      if (s.mine || s.t > 5) continue;
      if (Math.hypot(s.p[0] - P.p[0], s.p[1] - P.p[1], s.p[2] - P.p[2]) > SABER.guard) continue;
      let to = null, best = 0.3;      // 撃ってきた方向にいる敵へ返す
      const back = V.norm(s.v.map((x) => -x));
      for (const e of Enemies.list) {
        if (!Enemies.alive(e)) continue;
        const c = Enemies.center(e), d = [c[0] - s.p[0], c[1] - s.p[1], c[2] - s.p[2]], l = V.len(d);
        if (l > 90 || l < 1) continue;
        const k = V.dot(d, back) / l; if (k > best) { best = k; to = c; }
      }
      const sp = Math.max(30, V.len(s.v) * 1.4), d = to ? V.norm([to[0] - s.p[0], to[1] - s.p[1], to[2] - s.p[2]]) : V.norm(s.v.map((x) => -x));
      s.v = d.map((x) => x * sp); s.mine = true; s.t = 0;
      this.t = Math.min(this.t, SABER.swing * 0.5); this.side = -this.side;      // はね返す時も、刃を振る
      Sound.clank(); Game.dust(s.p, 8, 7, SABER_COLOR); Game.sfx('カキン!!', 1.1);
    }
  },

  // ---- 描く ----
  // 刃は +y の向きの細長い箱。d の向きへ回す回転
  toward(d) {
    const c = clamp(d[1], -1, 1), ax = [d[2], 0, -d[0]], l = Math.hypot(ax[0], ax[2]);
    if (l < 1e-5) return c > 0 ? [0, 0, 0, 1] : [1, 0, 0, 0];
    const a = Math.acos(c) / 2, s = Math.sin(a) / l;
    return [ax[0] * s, 0, ax[2] * s, Math.cos(a)];
  },
  blade(h, d, len, q0, w) {      // h: 柄の位置、d: 刃の向き（どちらも世界の座標）
    const q = Q.mul(q0, this.toward(d)), L = len * this.grow;
    const at = (o) => [h[0] + d[0] * o, h[1] + d[1] * o, h[2] + d[2] * o];
    Render.push(...at(-0.06), w * 0.8, 0.2, w * 0.8, HILT, 0, q);
    if (L < 0.05) return;
    Render.push(...at(0.15 + L / 2), w * 0.55, L / 2, w * 0.55, SABER_CORE, MAT.FLAT, q);
    Render.push(...at(0.15 + L / 2), w, L / 2 + w * 0.5, w * 0.35, SABER_COLOR, MAT.FLAT, q);
  },
  draw(cam) {
    if (!this.on() && this.grow <= 0) return;
    if (Course.on() || Game.dead) return;
    const P = Player, k = this.k(), e = k < 0 ? 0 : 1 - (1 - k) * (1 - k), s = this.side;
    if (View.bird) {      // 体の右手から。振ると、右から前を通って左へ、横に払う
      const B = VIEW.body, q0 = Q.yaw(View.face), base = [P.p[0], P.p[1] - P.hh + 0.9 * B, P.p[2]];
      const put = (v) => { const o = Q.rot(q0, v.map((x) => x * B)); return [base[0] + o[0], base[1] + o[1], base[2] + o[2]]; };
      const dir = (th, up) => Q.rot(q0, V.norm([-Math.sin(th), up, -Math.cos(th)]));
      if (k < 0) { this.blade(put([0.42, 0.2, -0.25]), Q.rot(q0, V.norm([0.25, 1, -0.55])), 2.1 * B, [0, 0, 0, 1], 0.11 * B); return; }
      for (let i = 3; i >= 0; i--) {      // 振った跡
        const kk = Math.max(0, e - i * 0.12), th = s * lerp(-1.7, 1.7, kk);
        const hand = put([s * lerp(0.42, -0.3, kk), 0.25, -0.35]);
        if (i === 0) this.blade(hand, dir(th, 0.12), 2.1 * B, [0, 0, 0, 1], 0.11 * B);
        else { const d = dir(th, 0.12), L = 2.1 * B * this.grow, m = 0.15 + L / 2; Render.push(hand[0] + d[0] * m, hand[1] + d[1] * m, hand[2] + d[2] * m, 0.09 * B * (1 - i * 0.2), L / 2, 0.02, SABER_COLOR, MAT.FLAT, Q.mul([0, 0, 0, 1], this.toward(d))); }
      }
      return;
    }
    // 一人称：画面の右下に柄。振ると、右上から左下へ斜めに斬る
    const q = Q.mul(Q.yaw(P.yaw), [Math.sin(P.pitch / 2), 0, 0, Math.cos(P.pitch / 2)]);
    const world = (v) => { const o = Q.rot(q, v); return [cam.eye[0] + o[0], cam.eye[1] + o[1], cam.eye[2] + o[2]]; };
    const look = (v) => Q.rot(q, V.norm(v));
    if (k < 0) { this.blade(world([0.62, -0.62, -1.1]), look([0.18, 1, -0.5]), 1.5, [0, 0, 0, 1], 0.045); return; }
    for (let i = 3; i >= 0; i--) {
      const kk = Math.max(0, e - i * 0.1), ph = lerp(-0.5, 2.4, kk);
      const hand = world([s * lerp(0.6, -0.15, kk), lerp(-0.45, -0.72, kk), -1.05]), d = look([-s * Math.sin(ph), Math.cos(ph), -0.9]);
      if (i === 0) this.blade(hand, d, 1.5, [0, 0, 0, 1], 0.045);
      else { const L = 1.5 * this.grow, m = 0.15 + L / 2; Render.push(hand[0] + d[0] * m, hand[1] + d[1] * m, hand[2] + d[2] * m, 0.03 * (1 - i * 0.2), L / 2, 0.012, SABER_COLOR, MAT.FLAT, this.toward(d)); }
    }
  },
};
