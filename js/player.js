'use strict';
// 主人公の動き。ここの TUNE の数字を変えると手触りが変わる。
const TUNE = {
  walk: 18, sprint: 32,           // 自分の足で走る速さ m/s
  hop: 10.5, megaJump: 52,        // ちょん跳び / 溜めきった時に上乗せされる上昇速度
  megaForward: 26, chargeTime: 0.9,
  doubleJump: 23,
  airAccel: 50, airSpeed: 25,     // 空中での舵の効き
  dash: 54, dashTime: 0.17, dashes: 2,
  slam: 95,
  wallRun: 20, wallTime: 2.6,
  drag: 0.0022,                   // 空気抵抗
};

const Player = {
  p: [0, 0, 0], v: [0, 0, 0], hw: 0.35, hh: 0.9,   // p は体の中心
  yaw: 0, pitch: 0, eye: 0,

  reset() {
    River.reset();
    Object.assign(this, {
      p: [0, 1.15, 14], v: [0, 0, 0], yaw: 0, pitch: 0.03, grounded: true, airTime: 0, fallFrom: 0,
      charging: false, charge: 0, canDouble: true, dashes: TUNE.dashes, dashT: 0, dashDir: null, slamming: false,
      wall: null, wallStamina: TUNE.wallTime, wallCool: 0, eye: 0, stepDist: 0, jumpGrace: 0, was: [0, 1.15, 14],
    });
  },

  // 体の中心。描く瞬間に合わせて前後のステップの間をとる（動きのカクつきを消す）
  at(k) { return this.p.map((x, i) => Math.abs(x - this.was[i]) > 2 ? x : lerp(this.was[i], x, k)); },
  look() { if (View.bird) return [-Math.sin(View.face), 0, -Math.cos(View.face)]; const c = Math.cos(this.pitch); return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c]; },
  wish(input) {
    const f = input.f, r = input.r, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const x = -s * f + c * r, z = -c * f - s * r, l = Math.hypot(x, z);
    return l > 0.01 ? [x / l, 0, z / l] : [0, 0, 0];
  },
  overlaps(b) {
    const [x, y, z] = this.p, w = this.hw, h = this.hh;
    return b.x0 < x + w && b.x1 > x - w && b.y0 < y + h && b.y1 > y - h && b.z0 < z + w && b.z1 > z - w;
  },

  // 周りの固い物（建物 + 止まっている木箱や車）
  near(m) {
    const [x, y, z] = this.p, w = this.hw + m, h = this.hh + m;
    const out = World.query(x - w, y - h, z - w, x + w, y + h, z + w, []);
    for (const b of Props.list)
      if (b.asleep && b.x0 < x + w && b.x1 > x - w && b.y0 < y + h && b.y1 > y - h && b.z0 < z + w && b.z1 > z - w) out.push(b);
    return out;
  },

  // 1軸ずつ動かし、ぶつかったら面で止める。止めた箱を返す
  moveAxis(i, d, solids) {
    if (!d) return null;
    const before = solids.filter((b) => this.overlaps(b));
    this.p[i] += d;
    const half = i === 1 ? this.hh : this.hw, lo = ['x0', 'y0', 'z0'][i], hi = ['x1', 'y1', 'z1'][i];
    let hit = null;
    for (const b of solids) {
      if (before.includes(b) || !this.overlaps(b)) continue;
      this.p[i] = d > 0 ? b[lo] - half - 0.001 : b[hi] + half + 0.001;
      hit = b;
    }
    if (i === 1 && this.p[1] < this.hh) { this.p[1] = this.hh; hit = hit || { ground: true }; }
    return hit;
  },

  moveFlat(i, d, solids) {
    const start = this.p.slice(), hit = this.moveAxis(i, d, solids);
    if (!hit) return null;
    if (hit.r && Math.abs(this.v[i]) > 7) {           // 勢いよく当たった木箱・車は吹っ飛ばす
      Props.kick(hit, [this.v[0] * 1.1, 4 + Math.abs(this.v[i]) * 0.25, this.v[2] * 1.1]);
      Game.onBump(Math.abs(this.v[i]), hit);
      this.p = start; this.p[i] += d;
      this.v[i] *= hit.car ? 0.8 : 0.94;
      return null;
    }
    // 細い木や柱は、勢いを落とさず横へかわす
    if (hit.y1 - hit.y0 > 1.5 && hit.hx < 1.3 && hit.hz < 1.3 && !hit.r && Math.abs(this.v[i]) > 4) {
      const j = 2 - i, c = j ? hit.z : hit.x, half = (j ? hit.hz : hit.hx) + this.hw + 0.02, off = this.p[j] - c, side = off < 0 ? -1 : 1;
      this.moveAxis(j, side * Math.min(Math.abs(d), Math.max(0, half - Math.abs(off))), solids);
      return null;
    }
    const step = hit.y1 - (this.p[1] - this.hh);
    if (step > 0 && step < (Ride.kind ? 1.1 : 0.65) && this.v[1] < 3) {   // 低い段差は登る
      const save = this.p.slice();
      this.p = start.slice();
      const up = this.moveAxis(1, step + 0.01, this.near(1));
      if (!up && !this.moveAxis(i, d, this.near(1))) { this.eye -= this.p[1] - start[1]; return null; }
      this.p = save;
    }
    this.v[i] = 0;
    return hit;
  },

  // 隣にある壁の法線
  findWall(w) {
    const [x, y, z] = this.p, g = 0.4, e = this.hw;
    let best = null, score = -2;
    for (const b of World.query(x - e - g, y - 0.3, z - e - g, x + e + g, y + 0.3, z + e + g)) {
      if (b.y1 - b.y0 < 2.5) continue;
      for (const [n, gap, ok] of [
        [[-1, 0, 0], b.x0 - x - e, z > b.z0 && z < b.z1], [[1, 0, 0], x - e - b.x1, z > b.z0 && z < b.z1],
        [[0, 0, -1], b.z0 - z - e, x > b.x0 && x < b.x1], [[0, 0, 1], z - e - b.z1, x > b.x0 && x < b.x1]]) {
        if (!ok || gap < -0.1 || gap > g) continue;
        const s = -V.dot(n, w);
        if (s > score) { score = s; best = n; }
      }
    }
    return best;
  },

  // step の途中でも効くよう、配列は差し替えずに中身を書き換える
  setV(v) { for (let i = 0; i < 3; i++) this.v[i] = v[i]; },

  // 敵を踏んだ時に跳ね返る。空中ジャンプとダッシュも戻る
  bounce(up) {
    this.v[1] = up;
    this.grounded = false; this.airTime = 0.2; this.fallFrom = this.p[1]; this.canDouble = true; this.dashes = TUNE.dashes;
  },
  // 敵に押された時
  shove(v) {
    this.setV(v);
    this.grounded = false; this.airTime = 0.2; this.dashT = 0; this.slamming = false; this.wall = null;
  },

  launchVelocity(c, input) {
    const w = this.wish(input), f = TUNE.megaForward * c, r = River.wet && River.flow(this.p[0], this.p[2]) || [0, 0];   // 川の中からは、流れの勢いも乗る
    return [this.v[0] + w[0] * f + r[0], TUNE.hop + TUNE.megaJump * Math.pow(c, 1.25), this.v[2] + w[2] * f + r[1]];
  },

  // 溜め中に見せる、予想の軌道
  predict(v) {
    const p = this.p.slice(), path = [], dt = 1 / 30;
    v = v.slice();
    for (let t = 0; t < 10; t += dt) {
      const d = 1 - TUNE.drag * V.len(v) * dt;
      v[0] *= d; v[2] *= d; v[1] = v[1] * d - GRAVITY * dt;
      for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
      path.push(p.slice());
      const hit = World.pointHit([p[0], p[1] - this.hh, p[2]]);
      if (hit) return { path, end: hit.n[1] > 0 ? [p[0], p[1] - this.hh + hit.d, p[2]] : null };
    }
    return { path, end: null };
  },

  step(dt, input) {
    let w = this.wish(input); if (Spiral.on() && this.grounded) w = Spiral.steer(this, w, input, dt);      // らせん階段では、階段に沿って走る
    const moving = w[0] || w[2], v = this.v;
    this.was = this.p.slice();
    this.wallCool -= dt; this.jumpGrace -= dt;
    this.eye = damp(this.eye, 0, 12, dt);

    // ---- ボタン ----
    const tramp = World.scene === 'bounce' && !Ride.kind && this.mat !== 'blue';      // トランポリンの世界では、いつも跳ねている。溜めジャンプの代わりに、押したまま着地すると高く跳ねる
    if (input.jumpPressed) {
      if (!tramp && (this.grounded || (this.airTime < 0.12 && this.jumpGrace <= 0))) this.charging = true;
      else if (!this.grounded) this.airJump(w);
    }
    if (this.grounded && input.jump && !this.charging && !tramp) this.charging = true;   // 押したまま着地しても溜まる
    if (this.charging) {
      if (input.jump) {
        this.charge = Math.min(1, this.charge + dt / TUNE.chargeTime);
        if (!this.grounded && this.airTime > 0.3) { this.charging = false; this.charge = 0; }
      } else this.jump(input);
    }
    if (input.dashPressed && !this.grounded && this.dashes > 0) {
      this.dashes--; this.dashT = TUNE.dashTime; const go = View.bird && moving ? w : this.look(); this.dashDir = go.slice(); this.slamming = false; this.wall = null; this.wallCool = 0.1;
      Game.onDash();
    }
    if (input.hitPressed) {
      if (!this.grounded && this.p[1] - this.hh - World.floorBelow(...this.p) > 2.5) {
        const l = this.look();
        this.slamming = true; this.dashT = 0; this.wall = null; this.wallCool = 0.3;
        this.dashDir = l[1] < -0.35 ? l : [0, -1, 0];
        this.fallFrom = Math.max(this.fallFrom, this.p[1]);
        Game.onSlamStart();
      }
    }

    // ---- 速度 ----
    if (this.dashT > 0) {
      this.dashT -= dt;
      for (let i = 0; i < 3; i++) v[i] = this.dashDir[i] * TUNE.dash;
      if (this.dashT <= 0) for (let i = 0; i < 3; i++) v[i] *= 0.72;
    } else if (this.slamming) {
      for (let i = 0; i < 3; i++) v[i] = this.dashDir[i] * TUNE.slam;
    } else if (this.grounded && Ride.kind) Ride.drive(dt, w, moving, input);
    else if (this.grounded) {
      const top = (input.sprint ? TUNE.sprint : TUNE.walk) * (this.charging ? 0.75 : 1);
      const dx = w[0] * top - v[0], dz = w[2] * top - v[2], d = Math.hypot(dx, dz);
      const fast = Math.hypot(v[0], v[2]) > top + 1, rate = (moving ? (fast ? 45 : 95) : 60) * dt;
      const k = d > rate ? rate / d : 1;
      v[0] += dx * k; v[2] += dz * k; v[1] = -2;
    } else {
      if (moving) {
        const along = v[0] * w[0] + v[2] * w[2], add = clamp(TUNE.airSpeed - along, 0, TUNE.airAccel * dt);
        v[0] += w[0] * add; v[2] += w[2] * add;
      }
      this.wallMove(dt, w, moving);
      if (!this.wall) v[1] -= GRAVITY * dt;
      const d = 1 - TUNE.drag * V.len(v) * dt;
      for (let i = 0; i < 3; i++) v[i] *= d;
    }

    // ---- 移動（速い時は細かく刻む） ----
    const wasGround = this.grounded, vyIn = v[1], slam = this.slamming, n = Math.max(1, Math.ceil(V.len(v) * dt / 0.3));
    this.grounded = false;
    let land = null;
    for (let s = 0; s < n; s++) {
      const solids = this.near(1), h = dt / n;
      const hx = this.moveFlat(0, v[0] * h, solids), hz = this.moveFlat(2, v[2] * h, solids);
      if (this.slamming && (hx || hz)) this.dashDir = [0, -1, 0];
      const hy = this.moveAxis(1, v[1] * h, solids);
      if (hy) {
        if (v[1] <= 0) { this.grounded = true; land = hy; }
        v[1] = 0;
        if (land) break;
      }
    }
    if (!this.grounded) { const top = Extras.onLift(this); if (top !== null) { this.p[1] = top + this.hh + 0.001; this.grounded = true; land = { spring: 'move' }; v[1] = 0; } }      // 動くマット
    if (!this.grounded && wasGround && v[1] <= 0.5 && Spiral.on()) {      // らせん階段では、段を下りても足が離れない（速く走っても、カーブの外へ飛び出さない）
      const f = World.floorBelow(this.p[0], this.p[1], this.p[2]), gap = this.p[1] - this.hh - f;
      if (gap > 0 && gap < 1.0) {      // 1 段とばしても、足は離れない
      this.p[1] = f + this.hh + 0.001; this.grounded = true; v[1] = 0; }
      else if (Spiral.guarded(this.was, this.hh)) { this.p = this.was.slice(); this.grounded = true; v[1] = 0; }      // 手すりのある段からは、跳ばない限り落ちない
    }
    if (this.grounded) this.mat = land && land.spring || null;
    River.carry(this, dt);
    this.p[0] = clamp(this.p[0], -900, 900); this.p[2] = clamp(this.p[2], -900, 900);

    if (this.grounded) {
      if (!wasGround) this.land(vyIn, land);
      this.airTime = 0; this.canDouble = true; this.dashes = TUNE.dashes; this.wall = null; this.wallStamina = TUNE.wallTime;
      this.fallFrom = this.p[1];
      const sp = Math.hypot(v[0], v[2]);
      this.stepDist += sp * dt;
      if (this.stepDist > 2.2 + sp * 0.1) { this.stepDist = 0; Game.onStep(sp); }
    } else {
      this.airTime += dt;
      this.fallFrom = Math.max(this.fallFrom, this.p[1]);
    }
    if (this.grounded && World.scene === 'bounce' && !Ride.kind && this.mat !== 'blue') {                     // 跳ね返る。押したままなら前より高く、離せばだんだん低く
      const vin = Math.max(0, -vyIn); let up = slam ? Math.max(52, vin * 0.6) : input.jump ? clamp(vin * 0.97 + 7, 17, 70) : Math.max(9.5, vin * 0.68);
      if (this.mat === 'red') { up = Math.min(95, Math.max(up, 22) * 1.75); Game.sfx('ビヨヨヨーン!!', 1.6); }      // 赤いマットは 3 倍跳ねる
      v[1] = up; this.grounded = false; this.airTime = 0; this.jumpGrace = 0.1; this.fallFrom = this.p[1];
      Game.onBounce(vin, up);
    }
    // 転がっている物を体で押しのける
    for (const b of Props.list) {
      if (b.asleep) continue;
      const d = [b.p[0] - this.p[0], (b.p[1] - this.p[1]) * 0.6, b.p[2] - this.p[2]], l = V.len(d), r = b.r + 0.4;
      if (l < r && l > 0.01) for (let i = 0; i < 3; i++) b.v[i] += d[i] / l * (r - l) * 60 * dt + v[i] * 2 * dt;
    }
  },

  jump(input) {
    const c = this.charge < 0.18 ? 0 : this.charge;
    this.setV(this.launchVelocity(c, input));
    this.charging = false; this.charge = 0; this.grounded = false; this.airTime = 0; this.jumpGrace = 0.15; this.fallFrom = this.p[1];
    Game.onJump(c);
  },

  airJump(w) {
    const n = this.wallCool <= 0.1 && this.findWall(w);
    if (n) {                                          // 壁キック
      const l = View.bird && (w[0] || w[2]) ? w : this.look();
      this.setV([n[0] * 17 + l[0] * 9, 25, n[2] * 17 + l[2] * 9]);
      this.wall = null; this.wallCool = 0.28; this.wallStamina = TUNE.wallTime; this.canDouble = true; this.slamming = false;
      this.dashes = TUNE.dashes;
      Game.onWallKick(n);
    } else if (this.canDouble) {                      // 空気を蹴る
      this.canDouble = false; this.slamming = false; this.dashT = 0;
      this.v[1] = Math.max(this.v[1] * 0.4, 0) + TUNE.doubleJump;
      this.v[0] = this.v[0] * 0.7 + w[0] * 9; this.v[2] = this.v[2] * 0.7 + w[2] * 9;
      Game.onDouble();
    }
  },

  wallMove(dt, w, moving) {
    const was = this.wall;
    this.wall = null;
    if (!moving || this.wallCool > 0 || this.wallStamina <= 0 || this.airTime < 0.1) return;
    const n = this.findWall(w);
    if (!n || V.dot(n, w) > 0.25) return;
    const l = View.bird ? w : this.look(), into = -V.dot(l, n);
    const d = V.norm([l[0] + n[0] * into, l[1] + Math.max(0, into) * 0.9, l[2] + n[2] * into]);
    if (!was) { this.wallSpeed = clamp(V.len(this.v), TUNE.wallRun, 45); Game.onWallStart(); }
    this.wall = n;
    this.wallStamina -= dt;
    this.wallSpeed = damp(this.wallSpeed, TUNE.wallRun, 0.8, dt);
    const k = 1 - Math.exp(-11 * dt);
    for (let i = 0; i < 3; i++) this.v[i] += (d[i] * this.wallSpeed - n[i] * 2 - this.v[i]) * k;
    this.stepDist += this.wallSpeed * dt;
    if (this.stepDist > 3.5) { this.stepDist = 0; Game.onStep(this.wallSpeed); }
  },

  land(vy, on) {
    const drop = this.fallFrom - this.p[1], slam = this.slamming;
    this.slamming = false; this.dashT = 0;
    if (on && on.r && vy < -12) Props.kick(on, [this.v[0] * 0.4, 5, this.v[2] * 0.4], 2);
    Game.onLand(-vy, drop, slam);
  },
};
