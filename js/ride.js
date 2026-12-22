'use strict';
// 乗り物。ホバーボードとスピーダーバイクは街や森に置いてあり、触ると乗れる。ここの数字で速さが変わる。
const RIDES = {
  board: { top: 30, boost: 42, cruise: 20, pull: 3.2, grip: 6, glide: 0.8, lift: 0.22 },   // 速さ / 全力 / 自動走行 m/s、加速、曲がり、手を離した時の減速
  bike: { top: 50, boost: 70, cruise: 36, pull: 2.4, grip: 5, glide: 0.5, lift: 0.4 },
  rhino: { top: 26, boost: 40, cruise: 24, pull: 2.2, grip: 2.8, glide: 0.9, lift: 3.1, seat: 2.2, time: 18 },      // 目を回したサイ。seat は鳥瞰で座る高さ、time は振り落とされるまでの秒数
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
    if (this.kind === 'rhino') { this.buck(false); return; }
    if (this.kind) { this.leave(); this.set(null); return; }
    const r = Enemies.list.find((e) => e.kind === 'rhino' && e.state === 'dizzy' && Math.hypot(e.p[0] - Player.p[0], e.p[1] + 1 - Player.p[1], e.p[2] - Player.p[2]) < 5.5);
    if (r) { this.tame(r); return; }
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

  // ---- サイに乗る ----
  rhino: null, left: 0, bump: 0,
  tame(e) {
    if (this.kind) this.leave();
    const P = Player; e.state = 'ridden'; e.t = 0; e.squash = 0.5; e.mark = null; this.rhino = e; this.left = RIDES.rhino.time; this.bump = 0; this.yaw = e.yaw;
    P.p[0] = e.p[0]; P.p[2] = e.p[2]; P.p[1] = e.p[1] + P.hh + 0.05; P.was = P.p.slice(); P.setV([0, -2, 0]); P.charging = false; P.charge = 0; P.dashT = 0; P.slamming = false; P.fallFrom = P.p[1];
    Game.inv = Math.max(Game.inv, 0.6); Sound.rhino(1); this.set('rhino'); Game.banner('サイに乗った！', '敵も車も壁も、突っ込んではね飛ばせ');
    Level.tell('mount', Touch.on ? '<b>サイに乗った！</b>スティックをいっぱいに倒すと全力で突進。「降りる」で降りる' : '<b>サイに乗った！</b>Shift を押しながら走ると全力で突進。Q で降りる');
  },
  // 降りる。thrown なら振り落とされる。サイは少しふらついてから、また敵に戻る
  buck(thrown) {
    const e = this.rhino, P = Player, b = [Math.sin(this.yaw), Math.cos(this.yaw)]; this.rhino = null;
    if (e && e.state === 'ridden') {
      if (Level.c.boss || !Enemies.list.includes(e)) { e.state = 'gone'; e.t = -8; Game.dust(e.p, 20, 9); }      // ボス戦では、そのまま走り去る
      else { e.p = [P.p[0], World.floorBelow(...P.p), P.p[2]]; e.state = 'skid'; e.t = -1.2; e.slide = 0; e.cool = 2; e.inv = 0.3; e.v = [0, 0, 0]; e.air = false; }
    }
    this.set(null); P.p[1] += RIDES.rhino.lift * 0.9;
    if (World.query(P.p[0] - P.hw, P.p[1] - P.hh, P.p[2] - P.hw, P.p[0] + P.hw, P.p[1] + P.hh, P.p[2] + P.hw).length) P.p[1] -= RIDES.rhino.lift * 0.9;
    P.was = P.p.slice(); P.shove([b[0] * 9, thrown ? 17 : 12, b[1] * 9]); P.fallFrom = P.p[1]; Game.inv = Math.max(Game.inv, 1.2);
    if (thrown) { Sound.rhino(1); Game.sfx('ブルルンッ!!', 1.8); Game.addShake(0.3); }
  },
  // 乗っている間。前にいるものを、みんなはね飛ばす。大きな壁には激突して跳ね返る
  charge(dt) {
    const e = this.rhino, P = Player, v = P.v, sp = Math.hypot(v[0], v[2]), was = Math.floor(e.step / Math.PI);
    this.left -= dt; this.bump -= dt;
    e.yaw = View.bird ? this.yaw : P.yaw; e.p = [P.p[0], P.p[1] - P.hh, P.p[2]]; e.fast = sp > 14; e.bob = 0;
    if (P.grounded) e.step += sp * dt * 0.6;
    if (Math.floor(e.step / Math.PI) !== was) { Sound.thud(0.25 * Math.min(1, sp / 25)); if (sp > 14) { Game.dust(e.p, 5, 6); Game.addShake(0.07); } }
    if (this.left <= 0) { this.buck(true); return; }
    if (sp < 3) return;
    const f = [v[0] / sp, v[2] / sp], nose = [e.p[0] + f[0] * 2.6, e.p[1] + 1, e.p[2] + f[1] * 2.6];
    if (sp > 12) {
      let n = 0;
      for (const o of Enemies.list) {
        if (o === e || !Enemies.alive(o) || Game.time < (o.ramAt || 0)) continue;
        const c = Enemies.center(o), wide = 2.2 + (o.kind === 'boss' ? 3.2 * (o.scale || 1) : Enemies.giant(o) ? 2 : 0.4 * o.s);
        if (Math.hypot(c[0] - nose[0], c[2] - nose[2]) > wide || c[1] - e.p[1] > (o.kind === 'boss' ? 30 : 6) || c[1] < e.p[1] - 2) continue;
        o.ramAt = Game.time + 0.8; o.inv = 0; if (Enemies.hit(o, [f[0] * 34, 22, f[1] * 34], sp > 28 ? 4 : 3)) n++;
      }
      if (n) { Game.sfx(n > 1 ? 'ドカドカァッ!!' : 'ドカァッ!!', 1.6 + n * 0.1); Sound.thud(0.9); Game.stop = 0.04; Game.addShake(0.3); Game.dust(nose, 14, 10); }
      Props.blast(...nose, 3.2, 22);
    }
    const wall = this.bump <= 0 && P.grounded && Rhino.wall(e.p[0] + f[0] * 3.3, e.p[1], e.p[2] + f[1] * 3.3, 0.5);
    if (!wall) return;
    if (sp > 16) {                                       // 激突。壁を壊して、少し跳ね返る。その分、サイも疲れる
      found: for (const y of [2.5, 1.5]) for (const n of [3, 4, 5]) if (Wreck.smash([e.p[0] + f[0] * n, e.p[1] + y, e.p[2] + f[1] * n], [f[0], 0, f[1]], 0.6)) break found;
      this.bump = 0.6; this.left -= 1.5; this.cruise = false; e.squash = 0.6; v[0] = -f[0] * 14; v[2] = -f[1] * 14;
      Sound.thud(1); Sound.ko(0.5); Game.addShake(0.5); Game.sfx('ドゴォッ!!', 1.8); Game.dust(nose, 20, 11);
    } else { v[0] = v[2] = 0; this.cruise = false; }
  },

  // 地上の走り。進む向きへなめらかに加速し、手を離しても進み続ける。進む向きと逆に入れるとブレーキ
  drive(dt, w, moving, input) {
    const v = Player.v, R = this.stats(), sp = Math.hypot(v[0], v[2]), dir = sp > 1 ? [v[0] / sp, 0, v[2] / sp] : null, back = !View.bird && input.f < -0.3;
    if (this.kind === 'rhino' && this.bump > 0.2) { v[1] = -2; return; }      // 壁に激突して、後ろへ跳ね返っている間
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
    if (this.kind === 'rhino') { this.charge(dt); return; }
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
    if (!this.kind || this.kind === 'rhino' || Game.dead) return;      // サイは js/enemies.js が描く
    const k = View.bird ? 1 : 0, o = [at[0], at[1] - Player.hh, at[2]], yaw = k ? this.yaw : Player.yaw;
    this[this.kind === 'bike' ? 'bike' : 'deck'](o, yaw, k || !View.calm ? this.lean : 0, t);
  },
};
