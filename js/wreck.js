'use strict';
// 壊れる物。車は撃つと爆発し、ビルや岩を撃つと瓦礫が降って敵に当たる。数字を変えると派手さが変わる。
const WRECK = {
  blast: 8,                       // 車の爆発が届く距離 m
  chain: 9,                       // この距離にある車へ誘爆する m
  reach: 14,                      // 瓦礫が飛んでいく距離 m
  max: 44,                        // 同時に出る瓦礫の数
  life: 5,                        // 瓦礫が残る秒数
};
const SOOT = [0.20, 0.19, 0.22];

const Wreck = {
  list: [], scars: [], fires: [], smoke: [],
  spot: { spot: true, s: 1.5, p: null, box: null, n: null },           // ビームが狙う壁の場所

  reset() { this.list = []; this.scars = []; this.fires = []; this.smoke = []; this.spot.p = null; },

  // ---- 車 ----
  // 火をつける。wait 秒後に爆発
  light(b, wait = 0) { if (b.car && !b.burnt && b.fuse === undefined) b.fuse = wait; },
  chain(p, r) { for (const b of Props.list) if (b.car && Math.hypot(b.p[0] - p[0], b.p[1] - p[1], b.p[2] - p[2]) < r) this.light(b, 0.14 + Math.random() * 0.16); },
  explode(b) {
    const p = b.p.slice(), P = Player, d = [P.p[0] - p[0], P.p[2] - p[2]], l = Math.hypot(...d) || 1, near = clamp(1 - l / 90, 0, 1);
    b.burnt = true; b.age = 0; b.color = SOOT;
    Attacks.boom(p, WRECK.blast, 0, { foes: true });                    // 敵を吹き飛ばし、近くの車にも火がつく
    Props.kick(b, [(Math.random() - 0.5) * 8, 9, (Math.random() - 0.5) * 8], 1.5);
    this.fires.push({ p, t: 0 });
    for (let i = 0; i < 9; i++) this.smoke.push({ p: [p[0] + (Math.random() - 0.5) * 3, p[1] + Math.random() * 2, p[2] + (Math.random() - 0.5) * 3], v: [(Math.random() - 0.5) * 5, 3 + Math.random() * 6, (Math.random() - 0.5) * 5], t: 0, life: 0.9 + Math.random() * 0.9, s: 0.6 + Math.random() * 0.9, hot: i < 4 });
    Game.dust(p, 14, 17, C.vermilion); Sound.explode(0.25 + near * 0.75);
    if (near > 0.3) Game.addShake(0.5 * near);
    if (l < 6 && !Game.dead && Math.abs(P.p[1] - p[1]) < 5) P.shove([d[0] / l * 13, 13, d[1] / l * 13]);   // 近くにいると爆風で飛ばされる。痛くはない
  },

  // ---- ビルと岩 ----
  // まるごと砕ける物か（細い岩の柱、転がっている岩、看板）
  fragile(b) {
    const w = Math.max(b.hx, b.hz);
    return b.solid && (b.mat === MAT.SIGN || (b.mat === MAT.ROCK && (w <= 3.6 || (w <= 5.2 && b.hy <= 1.6))) || (b.mat === MAT.SOFT && b.color === C.metal));
  },
  wall(b) { return b.solid && (b.mat === MAT.BUILDING || b.mat === MAT.ROCK); },
  // 点 p のすぐそばにある、壊せる箱
  boxAt(p) {
    const r = 0.6;
    return World.query(p[0] - r, p[1] - r, p[2] - r, p[0] + r, p[1] + r, p[2] + r).find((b) => this.fragile(b) || this.wall(b)) || null;
  },
  // 箱のどの面に当たったか
  face(b, p) {
    const c = [[Math.abs(p[0] - b.x0), [-1, 0, 0]], [Math.abs(p[0] - b.x1), [1, 0, 0]], [Math.abs(p[2] - b.z0), [0, 0, -1]], [Math.abs(p[2] - b.z1), [0, 0, 1]], [Math.abs(p[1] - b.y1), [0, 1, 0]]];
    return c.sort((x, y) => x[0] - y[0])[0][1];
  },

  // ビームが p に当たった。壊せる物なら瓦礫を出して true
  smash(p, d, c) {
    const b = this.boxAt(p);
    if (!b) return false;
    const volley = new Set();                                          // ひとかたまりの瓦礫は、同じ敵に1度だけ当たる
    if (this.fragile(b)) this.shatter(b, d, volley);
    else {
      const n = this.face(b, p), r = 1.7 + c * 1.5, k = Math.round(8 + c * 6), made = [];
      for (let i = 0; i < k; i++) {
        const s = 0.5 + Math.random() * 0.6 + c * 0.4, a = (Math.random() - 0.5) * 2 * r, up = (Math.random() - 0.3) * 1.8 * r;
        const at = [p[0] + n[0] * (s + 0.5) + n[2] * a, Math.max(World.ground(p[0], p[2]) + 0.2 + s, p[1] + up), p[2] + n[2] * (s + 0.5) + n[0] * a];
        made.push(this.chunk(at, [s, s * (0.6 + Math.random() * 0.5), s * (0.7 + Math.random() * 0.5)], i % 3 || b.mat === MAT.ROCK ? b.color : C.metal, [n[0] * (3 + Math.random() * 6) + n[2] * a * 2, 3 + Math.random() * 4, n[2] * (3 + Math.random() * 6) + n[0] * a * 2], volley));
      }
      this.home(made);
      this.scars.push({ p: [p[0], p[1], p[2]], n, r, b, seed: Math.random() * 9 });
      if (this.scars.length > 24) this.scars.shift();
    }
    const near = clamp(1 - Math.hypot(p[0] - Player.p[0], p[1] - Player.p[1], p[2] - Player.p[2]) / 130, 0.15, 1);
    Game.dust(p, 14 + c * 14, 8 + c * 6, b.mat === MAT.ROCK ? b.color : C.white);
    Sound.crumble(near); Game.addShake(0.25 * near); Game.sfx('ガラガラッ!!', 1.1 + c * 0.4);
    return true;
  },

  // 箱をまるごと砕く。上に載っていた岩もいっしょに落ちる
  shatter(b, d, volley) {
    World.remove(b);
    const n = clamp(Math.round(b.hy / Math.max(1, Math.min(b.hx, 2)) * 1.3 + 2), 4, 9), made = [];
    for (let i = 0; i < n; i++) {
      const s = clamp(Math.max(b.hx, b.hz) * 0.55, 0.35, 1.5), h = clamp(b.hy / n, 0.3, 1.6);
      made.push(this.chunk([b.x + (Math.random() - 0.5) * b.hx, b.y0 + (i + 0.5) / n * (b.y1 - b.y0), b.z + (Math.random() - 0.5) * b.hz], [Math.min(s, Math.max(b.hx, 0.3)), h, Math.min(s, Math.max(b.hz, 0.3))], b.color,
        [d[0] * (5 + Math.random() * 7) + (Math.random() - 0.5) * 5, 2 + Math.random() * 5, d[2] * (5 + Math.random() * 7) + (Math.random() - 0.5) * 5], volley));
    }
    this.home(made);
    for (const o of World.query(b.x0, b.y1 - 0.2, b.z0, b.x1, b.y1 + 0.4, b.z1)) if (o !== b && o.y0 > b.y1 - 0.3 && this.fragile(o)) this.shatter(o, d, volley);
    for (const o of Props.list) if (o.asleep && o.p[0] > b.x0 - 2 && o.p[0] < b.x1 + 2 && o.p[2] > b.z0 - 2 && o.p[2] < b.z1 + 2) Props.wake(o);
  },

  chunk(p, h, color, v, volley) {
    const m = 8 * h[0] * h[1] * h[2] * 2;
    const b = { p, h, color, v, q: Q.yaw(Math.random() * 6.28), w: [0, 1, 2].map(() => (Math.random() - 0.5) * 9), im: 1 / m,
      ii: [3 / (m * (h[1] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[1] ** 2))], r: Math.max(...h), asleep: false, still: 0, t: 0, volley };
    this.list.push(b);
    if (this.list.length > WRECK.max) this.list.shift();
    return b;
  },

  // 瓦礫のいくつかを、下にいる敵の所へ落ちるように飛ばす
  home(made) {
    const foes = [];
    for (const e of Enemies.list) {
      if (!Enemies.alive(e)) continue;
      const c = Enemies.center(e), d = Math.min(...made.map((b) => Math.hypot(c[0] - b.p[0], c[2] - b.p[2])));
      if (d < WRECK.reach + (e.kind === 'boss' ? 6 : 0) && c[1] < Math.max(...made.map((b) => b.p[1])) + 4) foes.push({ c, d });
    }
    foes.sort((a, b) => a.d - b.d);
    const n = Math.min(made.length, foes.length * 2);
    for (let i = 0; i < n; i++) {
      const b = made[made.length - 1 - i], { c } = foes[i % foes.length], drop = b.p[1] - c[1], up = drop > 4 ? 2 : 9;
      const T = (up + Math.sqrt(Math.max(0, up * up + 2 * GRAVITY * Math.max(drop, -1)))) / GRAVITY;
      b.v = [clamp((c[0] - b.p[0]) / T, -26, 26), up, clamp((c[2] - b.p[2]) / T, -26, 26)];
    }
  },

  // ---- 自動で狙う ----
  // p のまわり r にいる敵の手ごわさ。1体だけの弱い敵なら 1
  crowd(p, r, down = 99) {
    let n = 0;
    for (const e of Enemies.list) if (Enemies.alive(e) && Math.hypot(e.p[0] - p[0], e.p[2] - p[2]) < r && e.p[1] < p[1] + 4 && e.p[1] > p[1] - down) n += e.kind === 'boss' ? 3 : Math.min(2, e.hp) + (e.guard ? 1 : 0);
    return n;
  },
  cars() { return Props.list.filter((b) => b.car && !b.burnt && b.fuse === undefined); },
  fresh(p) { return !this.scars.some((s) => Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) < 6); },
  mark(b, p) { const s = this.spot; s.box = b; s.p = p; return s; },
  // 一人称：見上げている壁の下に敵がいれば、その壁を狙う
  looking(o, f, len) {
    if (len >= BEAM.lockRange) return null;
    const p = o.map((x, i) => x + f[i] * len), b = this.boxAt(p);
    if (!b) return null;
    const easy = this.fragile(b);
    if (p[1] - World.floorBelow(p[0] - f[0] * 2, p[1], p[2] - f[2] * 2) < (easy ? -1 : 5) || !this.crowd(p, WRECK.reach - 2, 60)) return null;
    return this.mark(b, p);
  },
  // 鳥瞰：手ごわい敵や、かたまった敵のそばの壁をさがす
  above(o) {
    for (const e of Enemies.list) {
      if (!Enemies.alive(e) || e.kind === 'fly' || Math.hypot(e.p[0] - o[0], e.p[2] - o[2]) > 60) continue;
      const y = e.p[1] + 9, r = 8;
      if (this.crowd([e.p[0], y, e.p[2]], 7, 12) < 2) continue;
      for (const b of World.query(e.p[0] - r, y - 1, e.p[2] - r, e.p[0] + r, y + 1, e.p[2] + r)) {
        if (!this.wall(b)) continue;
        const p = [clamp(e.p[0], b.x0, b.x1), Math.min(y, b.y1 - 1), clamp(e.p[2], b.z0, b.z1)], d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], l = V.len(d);
        if (!this.fresh(p) || l < 6 || Beam.cast(o, V.norm(d), l) < l - 1.2) continue;
        return this.mark(b, p);
      }
    }
    return null;
  },

  // ---- 進める ----
  step(dt) {
    let gone = false;
    for (const b of Props.list) {
      if (b.fuse !== undefined && !b.burnt && (b.fuse -= dt) <= 0) this.explode(b);
      if (b.burnt && (b.age += dt) > 9) { b.gone = gone = true; Game.dust(b.p, 10, 5, SOOT); }
      else if (b.burnt && b.age < 5 && Math.random() < dt * 7) this.smoke.push({ p: b.p.slice(), v: [0.6, 3, 0], t: 0, life: 1.2, s: 0.5, hot: Math.random() < 0.4 });
    }
    if (gone) Props.list = Props.list.filter((b) => !b.gone);
    for (const b of this.list) {
      b.t += dt;
      if (b.asleep) continue;
      const was = b.v[1];
      Props.move(b, dt);
      const landed = was < -7 && b.v[1] > was + 5;                       // 落ちた瞬間は、少し広めに当たる
      if (landed) { const k = clamp(1 - Math.hypot(b.p[0] - Player.p[0], b.p[2] - Player.p[2]) / 70, 0, 1); Sound.thud(0.35 * k); Game.dust([b.p[0], b.p[1] - b.h[1], b.p[2]], 4, 5); }
      if (!landed && V.len(b.v) < 5) continue;
      for (const e of Enemies.list) {
        if (!Enemies.alive(e) || b.volley.has(e) || Enemies.giant(e) || (e.kind === 'rhino' && e.state === 'dizzy')) continue;      // 巨大な敵には、がれきは効かない。サイも、自分で崩したがれきでは倒れない
        const c = Enemies.center(e), rr = b.r + (e.kind === 'boss' ? 3 : 0.3 + 0.8 * e.s) + (landed ? 1.3 : 0);
        if (Math.abs(b.p[0] - c[0]) > rr || Math.hypot(b.p[0] - c[0], b.p[1] - c[1], b.p[2] - c[2]) > rr) continue;
        const a = landed ? Math.atan2(c[0] - b.p[0], c[2] - b.p[2]) : Math.atan2(b.v[0], b.v[2]);
        if (Enemies.hit(e, [Math.sin(a) * 20, 13, Math.cos(a) * 20], 2)) b.volley.add(e);
      }
    }
    this.list = this.list.filter((b) => b.t < WRECK.life);
    for (const f of this.fires) f.t += dt;
    this.fires = this.fires.filter((f) => f.t < 0.4);
    for (const s of this.smoke) { s.t += dt; for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt; s.v[1] *= Math.exp(-dt); }
    this.smoke = this.smoke.filter((s) => s.t < s.life);
    if (this.smoke.length > 90) this.smoke.splice(0, this.smoke.length - 90);
  },

  // ---- 描く ----
  draw(t) {
    for (const b of this.list) { const k = clamp((WRECK.life - b.t) / 0.5, 0, 1); Render.push(...b.p, b.h[0] * k, b.h[1] * k, b.h[2] * k, b.color, 0, b.q); }
    for (const f of this.fires) {                                       // 爆発。とがった火花と、白・黄・赤の火の玉のかたまり
      const k = f.t / 0.4, s = WRECK.blast * 0.5 * Math.sin(Math.min(1, k * 1.1 + 0.3) * Math.PI * 0.93), o = [f.p[0], f.p[1] + 1 + k * 2, f.p[2]], e = Game.cam.eye, to = V.norm([e[0] - o[0], e[1] - o[1], e[2] - o[2]]);
      for (let i = 0; i < 12; i++) {                                    // 火花
        const a = i * 2.4 + f.p[0], y = ((i * 0.37) % 1) * 1.1 - 0.1, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * r, y, Math.sin(a) * r], l = s * (0.9 + (i % 3) * 0.35), c = s * 0.9 + k * 4;
        Render.push(o[0] + d[0] * c, o[1] + d[1] * c, o[2] + d[2] * c, 0.22 * (1 - k), l * 0.5, 0.22 * (1 - k), i & 1 ? C.yellow : C.white, 5, Q.up(d));
      }
      for (let i = 0; i < 16; i++) {                                    // 火の玉。明るい色ほど手前で小さい
        const z = i < 8 ? 0 : i < 13 ? 1 : 2, a = i * 2.4, y = Math.sin(i * 1.7) * 0.5, r = s * [0.62, 0.36, 0.14][z], g = s * [0, 0.55, 0.95][z], w = s * [0.42, 0.34, 0.27][z] * (0.8 + (i % 3) * 0.15);
        Render.push(o[0] + Math.cos(a) * r + to[0] * g, o[1] + y * r + to[1] * g, o[2] + Math.sin(a) * r + to[2] * g, w, w, w, [C.vermilion, C.yellow, C.white][z], 5, Q.mul(Q.yaw(a + t * 2), [0.38, 0, 0, 0.92]));
      }
    }
    for (const s of this.smoke) { const k = s.t / s.life, r = s.s * (0.6 + k) * (1 - k ** 3); Render.push(...s.p, r, r, r, s.hot && k < 0.35 ? C.yellow : s.hot && k < 0.6 ? C.vermilion : SOOT, s.hot && k < 0.6 ? 5 : 0, Q.yaw(s.s * 20 + t)); }
    for (const s of this.scars) {                                       // 壁にあいた穴
      const q = [0, 0, 0, 1], top = s.n[1] > 0.5;
      for (let i = 0; i < 5; i++) {
        const a = i ? Math.sin(s.seed + i * 2.4) * s.r * 0.8 : 0, u = i ? Math.cos(s.seed + i * 1.9) * s.r * 0.8 : 0, w = s.r * (i ? 0.45 : 0.85), h = s.r * (i ? 0.4 : 0.75), th = 0.05 + i * 0.004;
        if (top) Render.push(s.p[0] + a, s.b.y1, s.p[2] + u, w, th, h, SOOT, 0, q);
        else Render.push(s.n[0] ? (s.n[0] < 0 ? s.b.x0 : s.b.x1) : s.p[0] + a, s.p[1] + u, s.n[2] ? (s.n[2] < 0 ? s.b.z0 : s.b.z1) : s.p[2] + a, s.n[0] ? th : w, h, s.n[0] ? w : th, SOOT, 0, q);
      }
    }
  },
};
