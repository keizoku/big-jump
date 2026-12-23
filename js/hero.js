'use strict';
// 鳥瞰で見える主人公。すらりと長い手足、丈の短い赤いジャケット、流れるような形のヘルメットと風防。
// 座標は腰が y=0、足もとが y=-0.88、前が -z。VIEW.body を掛けて描く。手と足の先の位置を決めると、ひじとひざは自動で曲がる
const HERO = { hip: 0.02, leg: 0.43, shoulder: [0.27, 0.50], arm: 0.29 };
const SUIT = [0.13, 0.15, 0.24], SUIT2 = [0.23, 0.27, 0.40], VISOR_DARK = [0.05, 0.08, 0.15];

const Hero = {
  // a から b へ、長さ l の骨 2 本。bend の方へ曲がる関節の位置を返す
  joint(a, b, l, bend) {
    const d = b.map((x, i) => x - a[i]), n = V.len(d) || 1e-4, u = d.map((x) => x / n), h = Math.sqrt(Math.max(0, l * l - n * n / 4)), k = V.dot(bend, u), w = V.norm(bend.map((x, i) => x - u[i] * k));
    return a.map((x, i) => (x + b[i]) / 2 + w[i] * h);
  },

  draw(p, t) {
    const P = Player, k = VIEW.body, H = HERO, q = Q.yaw(View.face), run = clamp(Math.hypot(P.v[0], P.v[2]) / 9, 0, 1), air = !P.grounded, kind = Ride.kind, bike = kind === 'bike' || kind === 'rhino', board = kind === 'board';
    if (Game.inv > 0 && !Game.dead && Math.sin(t * 40) > 0.3) return;             // 攻撃を受けた直後は点滅
    const fly = View.spread(), dash = P.dashT > 0 && !kind, lean = Game.dead ? 1.5 : fly > 0 ? lerp(run * 0.22, 1.3, fly) : dash ? 1.1 : P.slamming ? 0 : run * (kind ? 0.32 : 0.24), lq = [-Math.sin(lean / 2), 0, 0, Math.cos(lean / 2)], qq = Q.mul(q, lq);
    const ph = Game.bob * 1.3, stride = air || kind ? 0 : run, low = (board ? 0.13 : 0) + P.charge * 0.16 + (stride ? Math.abs(Math.sin(ph)) * 0.03 * run : 0);
    const base = [p[0], p[1] - P.hh + 0.9 * k - P.charge * 0.08 + (kind ? (Ride.stats().seat || Ride.stats().lift) + (kind === 'bike' ? 0.15 : 0.1) : 0) - River.sink - (kind === 'bike' ? 0.34 : kind === 'rhino' ? 0.2 : 0), p[2]];
    const at = (v) => { const o = Q.rot(qq, v); return [base[0] + o[0] * k, base[1] + o[1] * k, base[2] + o[2] * k]; };
    const part = (x, y, z, a, b, c, col, m = 0, r = null) => Render.push(...at([x, y - low, z]), a * k, b * k, c * k, col, m, r ? Q.mul(qq, r) : qq);
    const ball = (x, y, z, a, b, c, col, m = 9, r = null) => Render.ball(...at([x, y - low, z]), a * k, b * k, c * k, col, m, r ? Q.mul(qq, r) : qq);
    const seg = (a, b, w, col, d = w) => { const v = b.map((x, i) => x - a[i]), l = V.len(v) || 1e-4; Render.push(...at(a.map((x, i) => (x + b[i]) / 2)), w * k, (l / 2 + w * 0.3) * k, d * k, col, 0, Q.mul(qq, Saber.toward(v.map((x) => x / l)))); };
    const tilt = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], side = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)], mix = (a, b, f) => a.map((x, i) => lerp(x, b[i], f));

    // 胴。広い肩から、細い腰へ
    part(0, 0.03, 0, 0.145, 0.07, 0.10, SUIT); part(0, 0.105, 0, 0.155, 0.026, 0.112, C.yellow); part(0, 0.105, -0.115, 0.04, 0.034, 0.012, C.white);      // 腰とベルト
    part(0, 0.20, 0, 0.145, 0.09, 0.095, SUIT2);
    part(0, 0.31, 0, 0.185, 0.07, 0.12, C.vermilion); part(0, 0.445, 0, 0.235, 0.10, 0.135, C.vermilion);
    part(0, 0.40, -0.128, 0.05, 0.13, 0.014, SUIT); for (const s of [-1, 1]) part(s * 0.075, 0.41, -0.136, 0.018, 0.135, 0.012, C.white, 0, side(s * 0.16));      // 前のえり
    for (const s of [-1, 1]) part(s * 0.075, 0.42, 0.14, 0.095, 0.026, 0.01, C.white, 0, side(s * -0.55));      // 背中の、V の字のしるし
    part(0, 0.32, 0.128, 0.03, 0.045, 0.012, ACCENT); part(0, 0.565, 0.035, 0.105, 0.045, 0.095, C.vermilion);      // 立てたえり

    // 頭。顔の上半分は風防。ヘルメットは後ろへ流れる形で、色は着せ替えで変わる
    const nod = tilt(lean * 0.72 * (Game.dead ? 0 : 1)), hd = [0, 0.77, -0.015], head = (v) => { const o = Q.rot(nod, v); return [hd[0] + o[0], hd[1] + o[1], hd[2] + o[2]]; };      // 前かがみでも、顔は前を向く
    part(0, 0.62, 0, 0.06, 0.06, 0.06, SKIN); ball(...head([0, -0.02, -0.02]), 0.120, 0.150, 0.132, SKIN, 9, nod); part(...head([0.012, -0.092, -0.128]), 0.032, 0.006, 0.006, SUIT, 5, nod);
    ball(...head([0, 0.055, 0.03]), 0.158, 0.135, 0.195, ACCENT, 9, nod); ball(...head([0, 0.035, 0.12]), 0.12, 0.10, 0.16, ACCENT, 9, nod);
    ball(...head([0, 0.02, -0.075]), 0.142, 0.056, 0.105, VISOR_DARK, 9, nod); part(...head([0, 0.034, -0.181]), 0.075, 0.007, 0.006, VISOR, 5, nod);
    ball(...head([0, 0.075, 0.035]), 0.034, 0.128, 0.19, C.white, 9, nod); for (const s of [-1, 1]) part(...head([s * 0.152, 0.02, 0.045]), 0.018, 0.04, 0.05, C.white, 0, nod);

    // 足。走る時は、ひざを上げて大きく踏み出す
    for (const s of [-1, 1]) {
      const a = ph + (s > 0 ? 0 : Math.PI), hip = [s * 0.088, H.hip - low, 0]; let foot = [s * 0.13, -0.80, s * 0.05 * (1 - stride)], bend = [s * 0.12, 0, -1], toe = 0;
      if (stride) { foot = mix(foot, [s * 0.09, -0.79 + Math.max(0, Math.cos(a)) * 0.34, -Math.sin(a) * 0.50 + 0.06], stride); toe = -Math.max(0, Math.cos(a)) * 0.7 * stride; }
      if (air && !kind) foot = s > 0 ? [0.11, -0.42, -0.20] : [-0.11, -0.72, 0.34], toe = s > 0 ? 0 : -0.7;      // 片ひざを上げて跳ぶ
      if (P.slamming) foot = s > 0 ? [0.09, -0.82, 0] : [-0.12, -0.40, -0.16];
      if (dash) foot = [s * 0.10, -0.80 + (s < 0 ? 0.12 : 0), 0.12], toe = -0.9;
      if (fly > 0.05) { const w = Math.sin(t * 6 + s) * 0.05; foot = mix(foot, [s * (0.56 + w), -0.60, 0.06], fly); bend = [s, 0, -0.6]; toe = lerp(toe, -0.5, fly); }      // 大の字
      if (board) foot = [s * 0.16, -0.80, s * 0.27], bend = [s, 0, -0.5]; if (bike) foot = [s * 0.30, -0.34, 0.26], bend = [s * 0.45, 0.1, -1], toe = -0.4;
      if (Game.dead) foot = [s * 0.2, -0.78, 0.05];
      const knee = this.joint(hip, foot, H.leg, bend), mid = mix(knee, foot, 0.42);
      seg(hip, knee, 0.082, SUIT, 0.092); seg(knee, foot, 0.058, SUIT, 0.066); seg(mid, foot, 0.076, C.white, 0.082);      // もも、すね、ブーツ
      const r = tilt(toe), o = Q.rot(r, [0, -0.045, -0.055]); Render.push(...at(foot.map((x, i) => x + o[i])), 0.072 * k, 0.042 * k, 0.145 * k, C.white, 0, Q.mul(qq, r)); const o2 = Q.rot(r, [0, -0.082, -0.055]); Render.push(...at(foot.map((x, i) => x + o2[i])), 0.076 * k, 0.014 * k, 0.15 * k, ACCENT, 0, Q.mul(qq, r));
      Render.push(...at([knee[0] + bend[0] * 0.05, knee[1], knee[2] - 0.07]), 0.05 * k, 0.06 * k, 0.022 * k, C.white, 0, qq);      // ひざ当て
    }

    // 腕
    const beam = Beam.on || Beam.charging, unlean = (v) => Q.rot([-lq[0], 0, 0, lq[3]], v);
    for (const s of [-1, 1]) {
      const sh = [s * H.shoulder[0], H.shoulder[1] - low, 0], a = ph + (s > 0 ? Math.PI : 0); let hand = [s * 0.37, 0.0 - low, -0.07], bend = [s * 0.5, -0.2, 1];
      if (stride) hand = mix(hand, [s * 0.27, 0.20 - low + Math.max(0, Math.sin(a)) * 0.16, -Math.sin(a) * 0.34 - 0.06], stride);
      if (air && !kind) hand = s > 0 ? [0.52, 0.22, 0.24] : [-0.42, 0.50, -0.30];
      if (P.slamming) hand = s > 0 ? [0.30, 0.02, -0.14] : [-0.50, 0.86, 0.10];
      if (dash) hand = [s * 0.36, 0.04, 0.22];
      if (fly > 0.05) { hand = mix(hand, [s * 0.74, 0.74 + Math.sin(t * 7 + s * 2) * 0.05, 0.05], fly); bend = [s, -0.6, 0.2]; }
      if (board) hand = [s * 0.62, 0.34 + s * 0.08, s * 0.14], bend = [0, -1, 0.3]; if (bike) hand = [s * 0.24, 0.22, -0.48], bend = [s, -0.4, 0.2];
      if (Game.dead) hand = [s * 0.55, 0.2, 0];
      if (beam) hand = [s * 0.075, 0.30 - low, -0.52], bend = [s, -0.5, 0.2];
      else if (s > 0 && Saber.on()) {                                         // 右手はセーバーの柄（js/saber.js の刃の位置）に合わせる
        const c = Saber.k(), e = c < 0 ? 0 : 1 - (1 - c) * (1 - c); hand = unlean(c < 0 ? [0.42, 0.2, -0.25] : Saber.mode === 'thrust' ? [0.3, 0.3, -0.6 - e * 0.6] : [Saber.side * lerp(0.42, -0.3, e), 0.25, -0.35]); bend = [1, -0.6, 0.4];
      }
      const el = this.joint(sh, hand, H.arm, bend), wr = mix(el, hand, 0.55);
      ball(sh[0] + s * 0.02, sh[1] + low + 0.005, 0, 0.098, 0.092, 0.108, C.vermilion, 9); seg(sh, el, 0.064, C.vermilion); part(sh[0] + s * 0.085, sh[1] + low + 0.02, 0, 0.016, 0.045, 0.06, C.white);
      seg(el, hand, 0.052, SUIT); seg(wr, hand, 0.064, C.white); Render.push(...at(hand), 0.062 * k, 0.062 * k, 0.066 * k, SUIT, 0, qq);      // 前腕、白い手甲、こぶし
    }
  },
};
