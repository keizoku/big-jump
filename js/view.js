'use strict';
// 視点。一人称と、ななめ上から見下ろす鳥瞰の2つ。酔いを抑える設定もここ。
const VIEW = {
  tilt: 0.76,                     // 鳥瞰：見下ろす角度（ラジアン）
  dist: 46, distTall: 62,         // 鳥瞰：主人公までの距離 m。横長の画面 / 縦長の画面
  ahead: 9,                       // 鳥瞰：向いている方へ、画面の中心をずらす m（前を広く見せる）
  rise: 0.3,                      // 鳥瞰：高く跳ぶほどカメラを引く割合
  fov: 50,
  body: 1.85,                     // 鳥瞰での主人公の大きさ
  tunnel: 0.85,                   // 酔い止め：速い時に画面の端を暗くする強さ（0〜1）
};

const SECTION = [0.50, 0.53, 0.66];   // 切り口の色

const View = {
  bird: false, calm: true, face: 0, focus: null, zoom: 36, tunnel: 0, lastYaw: 0, spin: 0, idle: 0, squash: 0,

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
    this.squash = Math.max(0, this.squash - dt * 4);
    this.idle = to || !P.grounded || Game.dead ? 0 : this.idle + dt;
    if (this.idle > 1.2) { const a = P.yaw + Math.PI * 0.85; this.face += Math.atan2(Math.sin(a - this.face), Math.cos(a - this.face)) * (1 - Math.exp(-3 * dt)); }      // しばらく止まると、こちらを振り向く

    // カメラは主人公をなめらかに追い、高く跳ぶと引く
    const high = P.p[1] - P.hh - World.floorBelow(P.p[0], P.p[1], P.p[2]);
    const at = P.p.slice(), boss = Boss.alive() && Boss.e.p;                       // ボス戦では、ボスも画面に入るように寄せて引く
    const sp = Math.hypot(P.v[0], P.v[2]);
    let far = 1 + clamp((sp - 12) / 60, 0, 1) * 0.3;                                // 速いほど引いて、進む先を広く見せる
    for (const i of [0, 2]) at[i] += P.v[i] * (0.11 + Math.min(0.2, 9 / Math.max(sp, 1) * 0.5));
    at[0] -= Math.sin(P.yaw) * VIEW.ahead; at[2] -= Math.cos(P.yaw) * VIEW.ahead;      // 前を広く
    const L = Course.on() && !P.grounded && Course.land;      // 空のコースで落ちている時は、着地する場所も画面に入るように下を見る
    if (L) { const k = Math.min(0.5, 22 / Math.max(P.p[1] - L.p[1], 1)); for (const i of [0, 1, 2]) at[i] += (L.p[i] - P.p[i]) * Math.min(k, 0.5); far = Math.max(far, 1.15); }
    if (boss) { const d = [boss[0] - at[0], boss[2] - at[2]], l = Math.hypot(...d) || 1, k = Math.min(12, l * 0.4) / l; at[0] += d[0] * k; at[2] += d[1] * k; far = Math.max(far, 1.35); }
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
  spread() { const P = Player; return P.grounded || Ride.kind || Game.dead || P.slamming ? 0 : clamp((-P.v[1] - 7) / 9, 0, 1); },
  body(p, t) {
    const P = Player, k = VIEW.body, q = Q.yaw(this.face), run = clamp(Math.hypot(P.v[0], P.v[2]) / 9, 0, 1), air = !P.grounded;
    const fly = this.spread(), lean = Game.dead ? 1.5 : fly > 0 ? lerp(run * 0.18, 1.3, fly) : P.dashT > 0 ? 1.1 : P.slamming ? 0 : run * (Ride.kind ? 0.32 : 0.18), qq = Q.mul(q, [-Math.sin(lean / 2), 0, 0, Math.cos(lean / 2)]), sw = Ride.kind ? 0.22 : air ? 0.25 : Math.sin(Game.bob * 1.3) * 0.38 * run;
    const base = [p[0], p[1] - P.hh + 0.9 * k - P.charge * 0.35 + (Ride.kind ? Ride.stats().lift + (Ride.kind === 'bike' ? 0.15 : 0.1) : 0) - River.sink * 1.0, p[2]], bike = Ride.kind === 'bike';
    // 手足。肩や腰（px, py）からぶら下がる長さ len の棒を、前後の軸のまわりに ang だけ開く
    const limb = (px, py, ang, len, a, d, col) => { const q2 = Q.mul(qq, [0, 0, Math.sin(ang / 2), Math.cos(ang / 2)]), o = Q.rot(qq, [(px + len * Math.sin(ang)) * k, (py - len * Math.cos(ang)) * k, 0]); Render.push(base[0] + o[0], base[1] + o[1], base[2] + o[2], a * k, len * k, d * k, col, 0, q2); };
    const part = (x, y, z, a, b, d, col, m = 0) => { const o = Q.rot(qq, [x * k, y * k, z * k]); Render.push(base[0] + o[0], base[1] + o[1], base[2] + o[2], a * k, b * k, d * k, col, m, qq); };
    if (Game.inv > 0 && !Game.dead && Math.sin(t * 40) > 0.3) return;             // 攻撃を受けた直後は点滅
    // 三頭身。角を落とした丸い頭、大きくてつやのある目、ほっぺ。色の変わるニット帽と、ぽんぽん
    const sq = this.squash, sx = 1 + sq * 0.22, sy = 1 - sq * 0.3;      // 着地すると、むぎゅっとつぶれる
    const P2 = (x, y, z, a, b, d, col, m = 0) => part(x * sx, y * sy, z, a * sx, b * sy, d, col, m);
    const hop = air ? 0 : Math.abs(Math.sin(Game.bob * 1.3)) * 0.05 * run, hc = 0.5 + hop, tilt = air ? 0 : Math.sin(Game.bob * 1.3) * 0.02 * run;
    P2(tilt, hc, 0, 0.32, 0.24, 0.25, SKIN); P2(tilt, hc, 0, 0.28, 0.29, 0.25, SKIN); P2(tilt, hc, 0, 0.28, 0.24, 0.29, SKIN);
    for (const s of [-1, 1]) {
      const ex = tilt + s * 0.13;
      P2(ex, hc - 0.03, -0.292, 0.055, 0.085, 0.01, C.navy);
      P2(ex + 0.018, hc + 0.02, -0.304, 0.022, 0.026, 0.004, [1, 1, 1], 5); P2(ex - 0.02, hc - 0.075, -0.304, 0.011, 0.011, 0.004, [1, 1, 1], 5);      // 目の光
      P2(tilt + s * 0.225, hc - 0.115, -0.292, 0.05, 0.025, 0.01, CHEEK);      // ほっぺ
    }
    P2(tilt, hc - 0.135, -0.292, 0.028, 0.012, 0.01, C.navy);      // 口
    P2(tilt, hc + 0.02, 0.255, 0.29, 0.24, 0.05, HAIR); for (const s of [-1, 1]) P2(tilt + s * 0.305, hc + 0.04, 0.03, 0.03, 0.2, 0.24, HAIR);      // 髪（後ろと横）
    P2(tilt, hc + 0.185, -0.29, 0.29, 0.045, 0.02, HAIR); for (const [x, h] of [[-0.17, 0.05], [0.03, 0.04], [0.19, 0.055]]) P2(tilt + x, hc + 0.14 - h / 2, -0.295, 0.07, h, 0.015, HAIR);      // 前髪
    P2(tilt, hc + 0.3, 0.01, 0.31, 0.08, 0.3, ACCENT); P2(tilt, hc + 0.225, 0.01, 0.325, 0.035, 0.315, C.white);      // ニット帽と、白いふち
    P2(tilt, hc + 0.43, 0.01, 0.07, 0.065, 0.07, C.white);      // ぽんぽん
    // 小さな体：赤い服、紺の半ズボン、背中のちびロケット（空中では噴き出し口が光る）
    P2(0, 0.0, 0, 0.17, 0.17, 0.13, C.vermilion); P2(0, -0.22, 0, 0.2, 0.06, 0.15, C.vermilion); P2(0, 0.04, -0.132, 0.025, 0.025, 0.005, C.yellow); P2(0, -0.08, -0.132, 0.025, 0.025, 0.005, C.yellow);
    P2(0, -0.32, 0, 0.18, 0.06, 0.13, C.navy);
    P2(0, 0.0, 0.17, 0.09, 0.11, 0.05, C.white); for (const s of [-1, 1]) P2(s * 0.045, -0.13, 0.18, 0.03, 0.03, 0.03, air ? VISOR : C.metal, air ? 5 : 0);
    // 手足。大の字では、手足の先に手袋とくつ
    const tip = (px, py, ang, len) => [px + 2 * len * Math.sin(ang), py - 2 * len * Math.cos(ang)];
    if (bike) for (const x of [-0.09, 0.09]) { P2(x, -0.4, -0.13, 0.055, 0.06, 0.15, SKIN); P2(x, -0.42, -0.3, 0.075, 0.06, 0.06, C.navy); }      // バイクではまたがる
    else if (fly > 0.05) for (const s of [-1, 1]) { const a = s * fly * (0.7 + Math.sin(t * 6 + s) * 0.08), [x, y] = tip(s * 0.08, -0.38, a, 0.19); limb(s * 0.08, -0.38, a, 0.19, 0.05, 0.05, SKIN); part(x, y, 0, 0.08, 0.06, 0.11, C.navy); }      // 大の字の脚
    else for (const s of [-1, 1]) { const z = s * sw * 0.55; P2(s * 0.085, -0.55, z, 0.05, 0.18, 0.05, SKIN); P2(s * 0.09, -0.8, z - 0.04, 0.09, 0.06, 0.14, C.navy); P2(s * 0.09, -0.866, z - 0.04, 0.092, 0.012, 0.142, C.white); }      // 細い脚と、大きなくつ
    const arm = (s, z) => { P2(s * 0.22, 0.06, z, 0.06, 0.08, 0.06, C.vermilion); P2(s * 0.225, -0.09, z, 0.04, 0.08, 0.04, SKIN); P2(s * 0.23, -0.2, z, 0.065, 0.065, 0.065, C.white); };      // そで、腕、丸い手袋
    if (Saber.on()) { P2(0.17, 0.04, -0.12, 0.06, 0.06, 0.1, C.vermilion); P2(0.17, 0.04, -0.27, 0.065, 0.065, 0.065, C.white); arm(-1, -sw * 0.6); }      // セーバーを握る
    else if (fly > 0.05 && !Beam.on && !Beam.charging) for (const s of [-1, 1]) { const a = s * fly * (1.95 + Math.sin(t * 7 + s * 2) * 0.1), [x, y] = tip(s * 0.2, 0.12, a, 0.17); limb(s * 0.2, 0.12, a, 0.17, 0.05, 0.05, C.vermilion); part(x, y, 0, 0.065, 0.065, 0.065, C.white); }      // 大の字の腕
    else if (Beam.on || Beam.charging) for (const x of [-0.11, 0.11]) { P2(x, 0.04, -0.16, 0.05, 0.05, 0.13, C.vermilion); P2(x, 0.04, -0.33, 0.065, 0.065, 0.065, C.white); }
    else { arm(-1, -sw * 0.75); arm(1, sw * 0.75); }
    const h = p[1] - P.hh - World.floorBelow(p[0], p[1] - P.hh, p[2]);
    if (air && h > 2) Render.push(p[0], p[1] - P.hh - h / 2, p[2], 0.05, h / 2, 0.05, C.vermilion, 5, [0, 0, 0, 1]);      // 真下に着地点までの線
  },
};
