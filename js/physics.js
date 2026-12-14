'use strict';
// 動く物（木箱・車）の剛体物理。角8点で地形と接触し、回転しながら転がる。
const GRAVITY = 24;

const Props = {
  list: [],

  spawn() {
    const rnd = makeRng(7);
    this.list = World.spawns.map((s) => {
      const car = s.kind === 'car', h = car ? [0.95, 0.7, 2.1] : [s.s, s.s, s.s], m = car ? 6 : 8 * s.s ** 3;
      const b = {
        car, h, p: [s.x, s.y + h[1], s.z], q: Q.yaw(s.yaw), v: [0, 0, 0], w: [0, 0, 0], im: 1 / m,
        ii: [3 / (m * (h[1] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[1] ** 2))],
        r: car ? 1.35 : s.s * 1.05, asleep: true, still: 0,
        color: car ? [C.vermilion, C.yellow, C.teal, C.white, C.navy][Math.floor(rnd() * 5)] : C.wood,
      };
      this.bounds(b);
      return b;
    });
  },

  bounds(b) {
    const X = Q.rot(b.q, [b.h[0], 0, 0]), Y = Q.rot(b.q, [0, b.h[1], 0]), Z = Q.rot(b.q, [0, 0, b.h[2]]);
    const e = [0, 1, 2].map((i) => Math.abs(X[i]) + Math.abs(Y[i]) + Math.abs(Z[i]));
    b.x0 = b.p[0] - e[0]; b.x1 = b.p[0] + e[0]; b.y0 = b.p[1] - e[1]; b.y1 = b.p[1] + e[1]; b.z0 = b.p[2] - e[2]; b.z1 = b.p[2] + e[2];
  },

  wake(b) {
    const queue = [b];
    while (queue.length) {                 // 積まれた箱が宙に残らないよう、隣も起こす
      const a = queue.pop();
      a.still = 0;
      if (!a.asleep) continue;
      a.asleep = false;
      for (const o of this.list)
        if (o.asleep && Math.hypot(o.p[0] - a.p[0], o.p[1] - a.p[1], o.p[2] - a.p[2]) < a.r + o.r + 0.4) queue.push(o);
    }
  },

  kick(b, dv, spin = 1) {
    this.wake(b);
    for (let i = 0; i < 3; i++) { b.v[i] += dv[i]; b.w[i] += (Math.random() - 0.5) * spin * V.len(dv) * 0.5; }
  },

  // 衝撃波。dir を渡すと前方向き
  blast(x, y, z, radius, power, dir) {
    let hits = 0;
    for (const b of this.list) {
      const d = [b.p[0] - x, b.p[1] - y, b.p[2] - z], l = V.len(d);
      if (l > radius) continue;
      const n = V.norm(d);
      if (dir && V.dot(n, dir) < 0.3 && l > 2) continue;
      const f = power * (1 - 0.65 * l / radius) * (b.car ? 0.65 : 1);
      this.kick(b, dir ? [dir[0] * f, Math.max(dir[1] * f, 0) + f * 0.35, dir[2] * f] : [n[0] * f * 0.8, f * 0.8, n[2] * f * 0.8]);
      hits++;
    }
    return hits;
  },

  step(dt) {
    for (const b of this.list) if (!b.asleep) this.move(b, dt);
    for (const a of this.list) {
      if (a.asleep) continue;
      for (const b of this.list) {
        if (a === b || (!b.asleep && this.list.indexOf(b) < this.list.indexOf(a))) continue;
        const d = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], rr = a.r + b.r, l = V.len(d);
        if (l >= rr || l < 1e-4) continue;
        const n = [d[0] / l, d[1] / l, d[2] / l], vn = (b.v[0] - a.v[0]) * n[0] + (b.v[1] - a.v[1]) * n[1] + (b.v[2] - a.v[2]) * n[2];
        if (b.asleep && vn > -2) continue;
        this.wake(b);
        const im = a.im + b.im, j = vn < 0 ? -1.2 * vn / im : 0, push = (rr - l) * 0.2 / im;
        for (let i = 0; i < 3; i++) {
          a.v[i] -= n[i] * j * a.im; b.v[i] += n[i] * j * b.im;
          a.p[i] -= n[i] * push * a.im; b.p[i] += n[i] * push * b.im;
        }
      }
    }
  },

  move(b, dt) {
    River.push(b, dt);
    b.v[1] -= GRAVITY * dt;
    const drag = Math.exp(-0.06 * dt), ad = Math.exp(-0.5 * dt);
    for (let i = 0; i < 3; i++) { b.v[i] = clamp(b.v[i] * drag, -90, 90); b.w[i] = clamp(b.w[i] * ad, -25, 25); b.p[i] += b.v[i] * dt; }
    Q.integrate(b.q, b.w, dt);

    let fix = [0, 0, 0], touched = false;
    for (let c = 0; c < 8; c++) {
      const a = Q.rot(b.q, [c & 1 ? b.h[0] : -b.h[0], c & 2 ? b.h[1] : -b.h[1], c & 4 ? b.h[2] : -b.h[2]]);
      const hit = World.pointHit([b.p[0] + a[0], b.p[1] + a[1], b.p[2] + a[2]]);
      if (!hit) continue;
      touched = true;
      const n = hit.n;
      for (let i = 0; i < 3; i++) if (Math.abs(n[i] * hit.d) > Math.abs(fix[i])) fix[i] = n[i] * hit.d;
      const vel = this.velAt(b, a), vn = V.dot(vel, n);
      if (vn >= 0) continue;
      const jn = -(1 + (vn < -2 ? 0.3 : 0)) * vn / this.invMassAt(b, a, n);
      this.impulse(b, a, n, jn);
      const v2 = this.velAt(b, a), k = V.dot(v2, n), t = [v2[0] - k * n[0], v2[1] - k * n[1], v2[2] - k * n[2]], tl = V.len(t);
      if (tl > 1e-4) {
        const td = [t[0] / tl, t[1] / tl, t[2] / tl];
        this.impulse(b, a, td, -Math.min(tl / this.invMassAt(b, a, td), jn * 0.55));
      }
    }
    for (let i = 0; i < 3; i++) if (Math.abs(fix[i]) > 0.005) b.p[i] += fix[i] * 0.4;

    const energy = V.dot(b.v, b.v) + V.dot(b.w, b.w);
    b.still = touched && energy < 0.5 ? b.still + dt : 0;
    if (touched && energy < 2) { const s = Math.exp(-4 * dt); for (let i = 0; i < 3; i++) { b.w[i] *= s; b.v[i] *= s; } }
    if (b.still > 0.5) {
      this.bounds(b);
      if (!Player.overlaps(b)) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }
    }
  },

  velAt(b, a) { const c = V.cross(b.w, a); return [b.v[0] + c[0], b.v[1] + c[1], b.v[2] + c[2]]; },
  angular(b, t) { const l = Q.rot(Q.inv(b.q), t); return Q.rot(b.q, [l[0] * b.ii[0], l[1] * b.ii[1], l[2] * b.ii[2]]); },
  invMassAt(b, a, n) { return b.im + V.dot(V.cross(this.angular(b, V.cross(a, n)), a), n); },
  impulse(b, a, n, j) {
    const w = this.angular(b, V.cross(a, n));
    for (let i = 0; i < 3; i++) { b.v[i] += n[i] * j * b.im; b.w[i] += w[i] * j; }
  },
};
