'use strict';
// 乗り物。ホバーボードとスピーダーバイクは街や森に置いてあり、触ると乗れる。ここの数字で速さが変わる。
const RIDES = {
  board: { top: 30, boost: 42, cruise: 20, pull: 3.2, grip: 6, glide: 0.8, lift: 0.22 },   // 速さ / 全力 / 自動走行 m/s、加速、曲がり、手を離した時の減速
  bike: { top: 50, boost: 70, cruise: 36, pull: 2.4, grip: 5, glide: 0.5, lift: 0.4 },
};
const JET = [0.35, 0.85, 1.0];

const Ride = {
  kind: null, auto: true, cruise: false, yaw: 0, lean: 0, list: [], cool: 0, trail: 0,

  reset() { this.cruise = false; this.yaw = Player.yaw; this.lean = 0; this.cool = 0; this.list = ['board', 'bike', 'board', 'bike'].map((kind, i) => ({ i, kind, p: null, yaw: 0, t: 0 })); if (Course.on()) this.list = []; for (const b of this.list) this.place(b); },
  stats() { return RIDES[this.kind]; },

  // 置いてある乗り物。ボードとバイクを1台ずつ、いつも近くに置く
  place(b) {
    const P = Player.p, r = [[14, 26], [24, 42], [50, 100], [50, 100]][b.i];
    for (let n = 0; n < 60; n++) {
      const a = Math.random() * 6.283, d = r[0] + Math.random() * (r[1] - r[0]), x = P[0] + Math.cos(a) * d, z = P[2] + Math.sin(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 8 || World.water(x, z) || World.query(x - 2.5, 0.7, z - 2.5, x + 2.5, 4, z + 2.5).length) continue;
      if (Props.list.some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < 4) || this.list.some((o) => o !== b && o.p && Math.hypot(o.p[0] - x, o.p[2] - z) < 8)) continue;
      Object.assign(b, { p: [x, World.floorBelow(x, 3, z), z], yaw: Math.random() * 6.283, t: 0, left: false });
      return;
    }
    b.p = null; b.t = 0;
  },

  // 降りる（その場に置く）。歩いている時は、すぐそばの乗り物に乗る
  toggle() {
    if (Game.dead) return;
    if (this.kind) { this.leave(); this.set(null); return; }
    const b = this.list.find((o) => o.p && this.away(o) < 5);
    if (b) this.take(b);
  },
  away(b) { return Math.hypot(Player.p[0] - b.p[0], (Player.p[1] - Player.hh - b.p[1]) * 1.1, Player.p[2] - b.p[2]); },
  take(b) { if (this.kind) this.leave(); b.p = null; b.t = 0; this.yaw = b.yaw; this.set(b.kind); },
  leave() {                                             // left の間は、一度離れるまで勝手に乗らない
    const same = this.list.filter((o) => o.kind === this.kind), b = same.find((o) => !o.p) || same.sort((x, y) => this.away(y) - this.away(x))[0];
    Object.assign(b, { p: [Player.p[0], World.floorBelow(...Player.p), Player.p[2]], yaw: this.yaw, t: 0, left: true });
  },
  set(kind) { this.kind = kind; this.cool = 1.5; if (!kind) this.cruise = false; Game.onRide(kind); },

  // 地上の走り。進む向きへなめらかに加速し、手を離しても進み続ける。進む向きと逆に入れるとブレーキ
  drive(dt, w, moving, input) {
    const v = Player.v, R = this.stats(), sp = Math.hypot(v[0], v[2]), dir = sp > 1 ? [v[0] / sp, 0, v[2] / sp] : null, back = !View.bird && input.f < -0.3;
    let h = null, top = 0;
    if (moving) {
      if (dir && sp > 5 && V.dot(w, dir) < -0.6) { const k = Math.exp(-4.5 * dt); v[0] *= k; v[2] *= k; v[1] = -2; this.cruise = false; return; }
      h = w; top = back ? 9 : (input.sprint ? R.boost : R.top) * (Player.charging ? 0.85 : 1);
      this.cruise = this.auto && !back && sp > 8 && (View.bird || input.f > 0.3);
    } else if (this.cruise && sp > 2.5) { h = View.bird ? dir : [-Math.sin(Player.yaw), 0, -Math.cos(Player.yaw)]; top = R.cruise; } else this.cruise = false;
    if (!moving && Math.max(Math.abs(Player.p[0]), Math.abs(Player.p[2])) > ISLAND + 30) { h = null; this.cruise = false; }   // 沖へ流されないように、海では自動走行を止める
    v[1] = -2;
    if (!h) { const k = Math.exp(-(sp < 4 ? 5 : R.glide * 2) * dt); v[0] *= k; v[2] *= k; return; }
    const along = v[0] * h[0] + v[2] * h[2], side = [v[0] - h[0] * along, v[2] - h[2] * along], g = Math.exp(-R.grip * dt);
    const a = damp(along, top, along > top ? R.glide : R.pull, dt);
    v[0] = h[0] * a + side[0] * g; v[2] = h[2] * a + side[1] * g;
  },

  step(dt) {
    this.cool -= dt;
    for (const b of this.list) {
      b.t += dt;
      if (!b.p) { if (b.t > 4) this.place(b); continue; }
      const x = Player.p[0] - b.p[0], z = Player.p[2] - b.p[2], d = Math.hypot(x, z);
      if (d > 130) { this.place(b); continue; }
      if (b.left && d > 6) b.left = false;
      if (!b.left && this.cool <= 0 && !Game.dead && d < (b.kind === 'bike' ? 2.8 : 2.2) && Math.abs(Player.p[1] - Player.hh - b.p[1]) < 2.5 && (!this.kind || (this.kind === 'board' && b.kind === 'bike'))) this.take(b);
    }
    const v = Player.v, sp = Math.hypot(v[0], v[2]), was = this.yaw;
    if (sp > 2) { const a = Math.atan2(-v[0], -v[2]); this.yaw += Math.atan2(Math.sin(a - this.yaw), Math.cos(a - this.yaw)) * (1 - Math.exp(-10 * dt)); }
    this.lean = damp(this.lean, clamp(Math.atan2(Math.sin(this.yaw - was), Math.cos(this.yaw - was)) / dt * 0.22, -0.7, 0.7), 7, dt);
    // 走った跡：水の上ではしぶき、地面では光の粒
    this.trail -= dt * sp;
    if (this.trail < 0 && sp > 10 && Player.grounded) {
      this.trail = 2.4;
      const p = [Player.p[0] - v[0] / sp * 1.2, Player.p[1] - Player.hh, Player.p[2] - v[2] / sp * 1.2];
      if (p[1] < 0.1 && World.water(p[0], p[2])) Game.dust(p, 5, 4 + sp * 0.12, C.white); else if (this.kind) Game.dust(p, 1, 2, JET);
    }
  },

  // ---- 描く ----
  bike(o, yaw, lean, t) {
    const q = Q.mul(Q.yaw(yaw), [0, 0, Math.sin(lean / 2), Math.cos(lean / 2)]), y = o[1] + RIDES.bike.lift + Math.sin(t * 5 + yaw) * 0.05;
    const part = (x, h, z, a, b, c, col, m = 0) => { const r = Q.rot(q, [x, h, z]); Render.push(o[0] + r[0], y + r[1], o[2] + r[2], a, b, c, col, m, q); };
    part(0, 0.35, 0.1, 0.26, 0.2, 1.25, C.vermilion); part(0, 0.62, 0.55, 0.22, 0.09, 0.5, C.navy);            // 車体と座席
    part(0, 0.5, -1.05, 0.2, 0.2, 0.35, C.white); part(0, 0.42, -2.0, 0.09, 0.07, 0.75, C.metal);               // 先に伸びた機首
    part(0, 0.36, -2.75, 0.5, 0.05, 0.16, C.vermilion); part(0, 0.86, -0.95, 0.42, 0.05, 0.05, C.navy);         // 前の翼とハンドル
    for (const x of [-0.42, 0.42]) { part(x, 0.28, 0.85, 0.15, 0.16, 0.6, C.metal); part(x, 0.28, 1.5, 0.11, 0.12, 0.08, JET, 5); part(x * 1.2, 0.2, 0.3, 0.05, 0.22, 0.35, C.yellow); }
  },
  deck(o, yaw, lean, t) {
    const q = Q.mul(Q.yaw(yaw), [0, 0, Math.sin(lean / 2), Math.cos(lean / 2)]), y = o[1] + RIDES.board.lift + Math.sin(t * 6) * 0.03;
    const part = (x, h, z, a, b, c, col, m = 0) => { const r = Q.rot(q, [x, h, z]); Render.push(o[0] + r[0], y + r[1], o[2] + r[2], a, b, c, col, m, q); };
    part(0, 0, 0, 0.34, 0.06, 0.95, C.teal); part(0, 0.08, -1.05, 0.28, 0.06, 0.2, C.yellow); part(0, 0.08, 1.05, 0.28, 0.06, 0.2, C.yellow);
    part(0, -0.1, -0.6, 0.2, 0.05, 0.2, JET, 5); part(0, -0.1, 0.6, 0.2, 0.05, 0.2, JET, 5);
  },
  draw(at, t) {
    for (const b of this.list) if (b.p && Math.hypot(b.p[0] - at[0], b.p[2] - at[2]) < 160) {
      this[b.kind === 'bike' ? 'bike' : 'deck'](b.p, b.yaw, 0, t);
      if (!this.kind || (this.kind === 'board' && b.kind === 'bike')) Render.push(b.p[0], b.p[1] + (b.kind === 'bike' ? 3.2 : 2.4) + Math.sin(t * 4) * 0.25, b.p[2], 0.28, 0.28, 0.28, C.yellow, 5, Q.mul(Q.yaw(t * 2), [0.38, 0, 0, 0.92]));   // 乗れる印
    }
    if (!this.kind || Game.dead) return;
    const k = View.bird ? 1 : 0, o = [at[0], at[1] - Player.hh, at[2]], yaw = k ? this.yaw : Player.yaw;
    this[this.kind === 'bike' ? 'bike' : 'deck'](o, yaw, k || !View.calm ? this.lean : 0, t);
  },
};
