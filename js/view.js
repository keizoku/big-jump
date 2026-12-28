'use strict';
// 視点。一人称と、ななめ上から見下ろす鳥瞰の2つ。酔いを抑える設定もここ。
const VIEW = {
  tilt: 0.76,                     // 鳥瞰：見下ろす角度（ラジアン）
  dist: 36, distTall: 50,         // 鳥瞰：主人公までの距離 m。横長の画面 / 縦長の画面
  rise: 0.3,                      // 鳥瞰：高く跳ぶほどカメラを引く割合
  fov: 50,
  body: 1.7,                      // 鳥瞰での主人公の大きさ
  tunnel: 0.85,                   // 酔い止め：速い時に画面の端を暗くする強さ（0〜1）
};

const SECTION = [0.50, 0.53, 0.66];   // 切り口の色

const View = {
  bird: false, calm: true, face: 0, focus: null, zoom: 36, tunnel: 0, lastYaw: 0, spin: 0,

  reset() { this.face = Player.yaw; this.focus = null; this.tunnel = 0; this.lastYaw = Player.yaw; },
  set(bird) {
    this.bird = bird; this.focus = null; this.face = Player.yaw; Player.pitch = 0.03;
    store.set('view', bird ? 'bird' : 'first');
    document.body.classList.toggle('bird', bird);
    $('v1').setAttribute('aria-pressed', !bird); $('v2').setAttribute('aria-pressed', bird); $('eye').textContent = bird ? '一人称' : '鳥瞰';
  },

  update(dt) {
    const P = Player, turned = Math.atan2(Math.sin(P.yaw - this.lastYaw), Math.cos(P.yaw - this.lastYaw));
    this.lastYaw = P.yaw;
    this.spin = damp(this.spin, dt > 0 ? Math.abs(turned) / dt : 0, 10, dt);
    const want = this.bird || !this.calm ? 0 : Math.max(clamp((V.len(P.v) - 24) / 45, 0, 1), clamp((this.spin - 1.2) / 3, 0, 1) * 0.8);
    this.tunnel = damp(this.tunnel, want * VIEW.tunnel, want > this.tunnel ? 9 : 3, dt);
    if (!this.bird) return;

    // 体の向き：撃つ時は狙った敵、ふだんは進む方向
    const t = (Beam.on || Beam.charging) && Beam.live(Beam.target) && Beam.mid(Beam.target), w = P.wish(input);
    const to = t ? [t[0] - P.p[0], 0, t[2] - P.p[2]] : w[0] || w[2] ? w : Math.hypot(P.v[0], P.v[2]) > 5 ? [P.v[0], 0, P.v[2]] : null;
    if (to) { const a = Math.atan2(-to[0], -to[2]); this.face += Math.atan2(Math.sin(a - this.face), Math.cos(a - this.face)) * (1 - Math.exp(-16 * dt)); }

    // カメラは主人公をなめらかに追い、高く跳ぶと引く
    const high = Sea.in ? 0 : P.p[1] - P.hh - Sea.floor(P.p[0], P.p[1], P.p[2]);
    const at = P.p.slice(), boss = Boss.alive() && Boss.e.p;                       // ボス戦では、ボスも画面に入るように寄せて引く
    const sp = Math.hypot(P.v[0], P.v[2]);
    let far = 1 + clamp((sp - 12) / 60, 0, 1) * 0.3;                                // 速いほど引いて、進む先を広く見せる
    for (const i of [0, 2]) at[i] += P.v[i] * (0.11 + Math.min(0.2, 9 / Math.max(sp, 1) * 0.5));
    const L = Course.on() && !P.grounded && Course.land;      // 空のコースで落ちている時は、着地する場所も画面に入るように下を見る
    if (L) { const k = Math.min(0.5, 22 / Math.max(P.p[1] - L.p[1], 1)); for (const i of [0, 1, 2]) at[i] += (L.p[i] - P.p[i]) * Math.min(k, 0.5); far = Math.max(far, 1.15); }
    if (boss) { const d = [boss[0] - at[0], boss[2] - at[2]], l = Math.hypot(...d) || 1, k = Math.min(12, l * 0.4) / l; at[0] += d[0] * k; at[2] += d[1] * k; far = Math.max(far, 1.35 * clamp(Boss.e.scale || 1, 0.85, 1.6)); }
    const rex = Dino.big(), away = rex ? Math.hypot(rex.p[0] - at[0], rex.p[2] - at[2]) : 999;
    if (away < 70) { const k = Math.min(8, away * 0.3) / (away || 1); at[0] += (rex.p[0] - at[0]) * k; at[2] += (rex.p[2] - at[2]) * k; far = Math.max(far, 1.4); }   // 巨大ティラノが入るように引く
    this.zoom = damp(this.zoom, this.dist() * far + clamp(high, 0, 110) * VIEW.rise, 2.5, dt);
    if (!this.focus) { this.focus = at.slice(); this.zoom = this.dist() * far; }
    this.focus = this.focus.map((x, i) => damp(x, at[i], i === 1 ? 5 : 9, dt));
  },
  // 画面に敵が1体も映っていない時、いちばん近い敵を返す（方向を知らせるため）
  lost() {
    let best = null, m = Infinity;
    if (this.bird && !Game.dead) for (const e of Enemies.list) {
      if (!Enemies.alive(e)) continue;
      const s = Game.toScreen(Enemies.center(e)), d = Math.hypot(e.p[0] - Player.p[0], e.p[2] - Player.p[2]);
      if (s && Math.abs(s.x) < 0.95 && Math.abs(s.y) < 0.95) return null;
      if (d < m) { m = d; best = e; }
    }
    return best;
  },
  dist() { return (innerHeight < 500 ? 1.15 : 1) * lerp(VIEW.distTall, VIEW.dist, clamp((innerWidth / innerHeight - 0.5) / 0.7, 0, 1)); },

  camera() {
    const y = Player.yaw, f = this.focus || Player.p, c = Math.cos(VIEW.tilt), s = Math.sin(VIEW.tilt);
    const fwd = [-Math.sin(y) * c, -s, -Math.cos(y) * c], right = [Math.cos(y), 0, -Math.sin(y)], up = V.cross(right, fwd);
    return { eye: f.map((x, i) => x - fwd[i] * this.zoom + up[i] * this.zoom * (innerHeight < 500 ? 0.12 : 0.1)), right, up, fwd, fov: VIEW.fov };
  },

  // 透かした建物の切り口。どこに壁があるか分かるように、足元の高さで床を描く
  floors() {
    const [x, , z] = Player.p, y = Player.p[1] - Player.hh + 0.5, r = 45;
    for (const b of World.query(x - r, y, z - r, x + r, y + 0.2, z + r)) if ((b.mat === MAT.BUILDING || (b.mat === MAT.ROCK && b.hx > 2)) && b.y1 > y + 1)
      Render.push(b.x, y, b.z, b.hx - 0.05, 0.1, b.hz - 0.05, SECTION, 0, [0, 0, 0, 1]);
  },

  // 鳥瞰で見える主人公
  // 速く落ちている間は、大の字になる（0〜1）
  spread() { const P = Player; return P.grounded || Sea.in || Ride.kind || Game.dead || P.slamming ? 0 : clamp((-P.v[1] - 7) / 9, 0, 1); },
  body(p, t) {
    const P = Player, air = !P.grounded; Hero.draw(p, t);      // 姿は js/hero.js
    const h = p[1] - P.hh - Sea.floor(p[0], p[1] - P.hh, p[2]);
    if (air && !Sea.in && h > 2) Render.push(p[0], p[1] - P.hh - h / 2, p[2], 0.05, h / 2, 0.05, C.vermilion, 5, [0, 0, 0, 1]);      // 真下に着地点までの線
  },
};
