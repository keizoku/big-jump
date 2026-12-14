'use strict';
// ビームのエネルギーと、それを補充する電池。電池は青い光の柱が目印で、触ると取れる。街のどこか近くに、いつも数個ある。
const CELL = {
  max: 100, tap: 4, charged: 14,  // 満タン / 使う量：ちょん押し / 溜めきり
  gain: 60,                       // 電池1個で増える量
  body: 10,                       // 踏みつけ・急降下・体当たりで倒した時に増える量
  low: 30,                        // これ以下になると、いちばん近い電池の場所を画面に出す
  stock: 5,                       // 予備として持てる数。エネルギーがなくなると自動で使う
  pull: 18,                       // この距離まで近づくと、飛んでくる m
  count: 4, again: 5,             // 近くにある数と、取ってから次が出るまで（秒）
};
const CELL_COLOR = [0.20, 0.72, 0.98];

const Cells = {
  list: [], energy: CELL.max, spare: 0,

  reset() { this.energy = CELL.max; this.spare = 0; this.list = Array.from({ length: CELL.count }, (_, i) => ({ i, p: null, t: 0 })); if (Course.on()) this.list = []; for (const c of this.list) this.place(c); },
  add(n) { const was = this.energy; this.energy = Math.min(CELL.max, this.energy + n); return this.energy - was; },
  cost(c) { return c ? lerp(CELL.tap, CELL.charged, c) : CELL.tap; },
  limit() { return clamp((this.energy - CELL.tap) / (CELL.charged - CELL.tap), 0, 1); },   // 今の残りで溜められる上限

  // 1個めはいつも近くの地面。ほかは少し遠くで、半分は屋上
  place(c) {
    const P = Player.p, roof = c.i % 2 === 1, r = c.i === 0 ? [14, 30] : [28, 68];
    for (let n = 0; n < 60; n++) {
      const a = Math.random() * 6.283, d = r[0] + Math.random() * (r[1] - r[0]) + n * 0.4, x = P[0] + Math.cos(a) * d, z = P[2] + Math.sin(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 5) continue;
      const y = World.floorBelow(x, 300, z, 1);
      if (roof && n < 40 ? y < 6 || y > 48 || [[1, 1], [-1, -1], [1, -1], [-1, 1]].some(([i, k]) => World.floorBelow(x + i * 1.5, 300, z + k * 1.5, 0.2) !== y) : y > 1) continue;
      if (this.list.some((o) => o !== c && o.p && Math.hypot(o.p[0] - x, o.p[2] - z) < 18)) continue;
      c.p = [x, y + 1.2, z]; c.t = 0; c.fly = 0;
      return;
    }
    c.p = null; c.t = CELL.again - 1;
  },
  nearest() {
    let best = null, m = Infinity;
    for (const c of this.list) if (c.p) { const d = Math.hypot(c.p[0] - Player.p[0], (c.p[1] - Player.p[1]) * 1.5, c.p[2] - Player.p[2]); if (d < m) { m = d; best = c; } }
    return best;
  },

  // 電池を取る。入りきらない時は予備にまわす。予備にしたら true
  take() {
    if (this.energy + CELL.gain > CELL.max && this.spare < CELL.stock) { this.spare++; return true; }
    this.add(CELL.gain); return false;
  },

  step(dt) {
    if (this.energy < CELL.charged && this.spare > 0 && !Game.dead) { this.spare--; this.add(CELL.gain); Game.onSpare(); }
    for (const c of this.list) {
      c.t += dt;
      if (!c.p) { if (c.t > CELL.again) this.place(c); continue; }
      const d = [0, 1, 2].map((k) => Player.p[k] - c.p[k]), l = V.len(d);
      if (Math.hypot(d[0], d[2]) > 110) { this.place(c); continue; }
      if (Game.dead || (this.energy >= CELL.max && this.spare >= CELL.stock)) { c.fly = 0; continue; }
      // 近づくと、乗り物より速く飛んでくる
      if (l < CELL.pull || c.fly) { c.fly = (c.fly || 0) + dt; const s = Math.min(1, (V.len(Player.v) + 14 + 70 * c.fly) * dt / Math.max(l, 0.01)); for (let k = 0; k < 3; k++) c.p[k] += d[k] * s; }
      if (l < 1.8) { Game.onCell(this.take(), c.p); c.p = null; c.t = 0; }
    }
  },

  draw(t) {
    const need = this.energy <= CELL.low;
    for (const c of this.list) {
      if (!c.p) continue;
      const q = Q.yaw(t * 2 + c.i), y = c.p[1] + Math.sin(t * 3 + c.i) * 0.12, [x, , z] = c.p, w = (need ? 0.2 + Math.sin(t * 6) * 0.06 : 0.07);
      Render.push(x, y, z, 0.32, 0.5, 0.32, C.navy, 0, q); Render.push(x, y, z, 0.35, 0.3, 0.35, CELL_COLOR, 5, q); Render.push(x, y + 0.58, z, 0.14, 0.1, 0.14, C.yellow, 0, q);
      Render.push(x, y + 13, z, w, 12, w, CELL_COLOR, 5, q);
    }
  },
};
