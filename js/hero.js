'use strict';
// 鳥瞰で見える主人公。ふつうの若者。短い髪、パーカー、ジーンズ、スニーカー。
// 座標は腰が y=0、足もとが y=-0.88、前が -z。VIEW.body を掛けて描く。手と足の先の位置を決めると、ひじとひざは自動で曲がる
const HERO = { hip: 0.0, leg: 0.365, shoulder: [0.142, 0.422], arm: 0.245 };
const DENIM = [0.30, 0.41, 0.60], MILK = [0.98, 0.95, 0.89], IRIS = [0.24, 0.14, 0.10], LIP = [0.88, 0.44, 0.40], FACE = [1.0, 0.84, 0.70];

const Hero = {
  // a から b へ、長さ l の骨 2 本。bend の方へ曲がる関節の位置を返す
  joint(a, b, l, bend) {
    const d = b.map((x, i) => x - a[i]), n = V.len(d) || 1e-4, u = d.map((x) => x / n), h = Math.sqrt(Math.max(0, l * l - n * n / 4)), k = V.dot(bend, u), w = V.norm(bend.map((x, i) => x - u[i] * k));
    return a.map((x, i) => (x + b[i]) / 2 + w[i] * h);
  },

  draw(p, t) {
    const P = Player, k = VIEW.body, H = HERO, q = Q.yaw(View.face), run = clamp(Math.hypot(P.v[0], P.v[2]) / 9, 0, 1), air = !P.grounded, kind = Ride.kind, bike = kind === 'bike' || kind === 'rhino', board = kind === 'board';
    if (Game.inv > 0 && !Game.dead && !Surge.on && Math.sin(t * 40) > 0.3) return;             // 攻撃を受けた直後は点滅
    const fly = View.spread(), dash = P.dashT > 0 && !kind, swim = Sea.in && !Sea.float, lean = Game.dead ? 1.5 : swim ? 1.35 - clamp(P.v[1] * 0.03, -0.5, 0.6) : fly > 0 ? lerp(run * 0.22, 1.3, fly) : dash ? 1.1 : P.slamming ? 0 : run * (kind ? 0.32 : 0.24), lq = [-Math.sin(lean / 2), 0, 0, Math.cos(lean / 2)], qq = Q.mul(q, lq);
    const ph = Game.bob * 1.3, stride = air || kind ? 0 : run, low = 0.12 + (board ? 0.13 : 0) + P.charge * 0.16 + (stride ? Math.abs(Math.sin(ph)) * 0.03 * run : 0);
    const base = [p[0], p[1] - P.hh + 0.9 * k - P.charge * 0.08 + (kind ? (Ride.stats().seat || Ride.stats().lift) + (kind === 'bike' ? 0.15 : 0.1) : 0) - River.sink - (kind === 'bike' ? 0.34 : kind === 'rhino' ? 0.2 : 0), p[2]];
    const at = (v) => { const o = Q.rot(qq, v); return [base[0] + o[0] * k, base[1] + o[1] * k, base[2] + o[2] * k]; };
    const part = (x, y, z, a, b, c, col, m = 0, r = null) => Render.push(...at([x, y - low, z]), a * k, b * k, c * k, col, m, r ? Q.mul(qq, r) : qq);
    const ball = (x, y, z, a, b, c, col, m = 10, r = null) => Render.ball(...at([x, y - low, z]), a * k, b * k, c * k, col, m, r ? Q.mul(qq, r) : qq);
    const cap = (a, b, w, w2, col, d = 1) => { const v = b.map((x, i) => x - a[i]), l = V.len(v) || 1e-4; Render.ball(...at(a.map((x, i) => (x + b[i]) / 2)), w * k, (l / 2 + w) * k, w * d * k, col, 11, Q.mul(qq, Saber.toward(v.map((x) => x / l))), w2 / w); };      // a の太さ w から、b の太さ w2 へ
    const up = (y1, y2, w, w2, col, d, z = 0) => cap([0, y1 - low, z], [0, y2 - low, z], w, w2, col, d), wear = ACCENT.map((x) => lerp(x, 1, 0.16)), wear2 = ACCENT.map((x) => lerp(x, 1, 0.32));
    const tilt = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], side = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)], mix = (a, b, f) => a.map((x, i) => lerp(x, b[i], f));

    // 胴。ゆったりしたパーカー。色は着せ替えで変わる
    up(-0.01, 0.10, 0.122, 0.118, DENIM, 0.82);
    up(0.20, 0.375, 0.150, 0.158, wear, 0.76); ball(0, 0.095, 0, 0.146, 0.034, 0.114, wear2);      // 胸と、すそ
    ball(0, 0.20, -0.088, 0.080, 0.045, 0.038, mix(wear, wear2, 0.4));      // おなかのポケット
    ball(0, 0.475, 0.075, 0.118, 0.075, 0.075, wear2); ball(0, 0.510, 0.0, 0.092, 0.034, 0.088, wear2);      // 首のうしろのフードと、えり
    for (const s of [-1, 1]) cap([s * 0.032, 0.475 - low, -0.092], [s * 0.038, 0.37 - low, -0.122], 0.006, 0.006, MILK);      // フードのひも

    // 頭。短い髪の、やさしい顔
    const nod = tilt(lean * 0.72 * (Game.dead ? 0 : 1)), hd = [0, 0.730, -0.012], head = (v) => { const o = Q.rot(nod, v); return [hd[0] + o[0], hd[1] + o[1], hd[2] + o[2]]; };      // 前かがみでも、顔は前を向く
    const on = (x, y, z, a, b, c, col, m = 10, r = null) => ball(...head([x, y, z]), a, b, c, col, m, r ? Q.mul(nod, r) : nod), blink = Math.sin(t * 1.7) > 0.985 ? 0.12 : 1, sway = Math.sin(ph * 2) * 0.05 * run;
    up(0.49, 0.62, 0.050, 0.048, FACE, 1);      // 首
    on(0, 0.012, -0.008, 0.138, 0.150, 0.142, FACE); on(0, -0.068, -0.030, 0.104, 0.092, 0.106, FACE);      // 頭と、あご
    on(0, 0.060, 0.030, 0.155, 0.134, 0.150, HAIR); on(0, -0.012, 0.062, 0.136, 0.112, 0.110, HAIR);      // 髪。頭の上と、うしろ
    for (const [x, y, z, a] of [[-0.085, 0.118, -0.082, 0.75], [-0.028, 0.128, -0.106, 0.55], [0.036, 0.126, -0.104, 0.28], [0.092, 0.108, -0.080, -0.35]]) on(x, y - 0.018, z, 0.058, 0.034, 0.046, HAIR, 10, side(a + sway));      // 流した前がみ
    for (const [x, y, z, a] of [[-0.06, 0.182, 0.02, 0.5], [0.03, 0.190, 0.045, -0.3], [0.09, 0.160, 0.05, -0.8], [0, 0.120, 0.150, 0], [-0.08, 0.05, 0.142, 0.4], [0.08, 0.05, 0.142, -0.4]]) on(x, y, z, 0.042, 0.032, 0.046, HAIR, 10, side(a + sway));      // 毛先のはね
    for (const s of [-1, 1]) {
      on(s * 0.139, -0.022, 0.008, 0.017, 0.033, 0.024, FACE); on(s * 0.130, 0.030, -0.030, 0.020, 0.046, 0.036, HAIR);      // 耳と、もみあげ
      on(s * 0.054, -0.012, -0.137, 0.027, 0.027 * blink, 0.010, C.white, 5); on(s * 0.052, -0.012, -0.144, 0.018, 0.026 * blink, 0.008, IRIS, 5); if (blink === 1) on(s * 0.052 - 0.005, -0.005, -0.152, 0.007, 0.008, 0.003, C.white, 5);      // 目
      on(s * 0.055, 0.015 - (1 - blink) * 0.022, -0.139, 0.030, 0.0045, 0.009, HAIR, 5, side(s * -0.10)); on(s * 0.056, 0.046, -0.136, 0.027, 0.006, 0.010, HAIR, 5, side(s * -0.03));      // まつげと、まゆ
      on(s * 0.078, -0.054, -0.112, 0.022, 0.013, 0.010, mix(FACE, CHEEK, 0.5), 5);      // ほお
      on(s * 0.013, -0.091, -0.133, 0.017, 0.0045, 0.006, LIP, 5, side(s * 0.28));      // ほほえんだ口
    }
    on(0, -0.045, -0.146, 0.013, 0.015, 0.014, FACE);      // 鼻

    // 足。走る時は、ひざを上げて大きく踏み出す
    for (const s of [-1, 1]) {
      const a = ph + (s > 0 ? 0 : Math.PI), hip = [s * 0.088, H.hip - low, 0]; let foot = [s * 0.13, -0.80, s * 0.05 * (1 - stride)], bend = [s * 0.12, 0, -1], toe = 0;
      if (stride) { foot = mix(foot, [s * 0.09, -0.79 + Math.max(0, Math.cos(a)) * 0.34, -Math.sin(a) * 0.50 + 0.06], stride); toe = -Math.max(0, Math.cos(a)) * 0.7 * stride; }
      if (air && !kind) foot = s > 0 ? [0.11, -0.42, -0.20] : [-0.11, -0.72, 0.34], toe = s > 0 ? 0 : -0.7;      // 片ひざを上げて跳ぶ
      if (P.slamming) foot = s > 0 ? [0.09, -0.82, 0] : [-0.12, -0.40, -0.16];
      if (Sea.in) foot = [s * 0.10, -0.80, Math.sin(t * 10) * s * 0.17], toe = -1.0;      // ばた足
      if (dash) foot = [s * 0.10, -0.80 + (s < 0 ? 0.12 : 0), 0.12], toe = -0.9;
      if (fly > 0.05) { const w = Math.sin(t * 6 + s) * 0.05; foot = mix(foot, [s * (0.56 + w), -0.60, 0.06], fly); bend = [s, 0, -0.6]; toe = lerp(toe, -0.5, fly); }      // 大の字
      if (board) foot = [s * 0.16, -0.80, s * 0.27], bend = [s, 0, -0.5]; if (bike) foot = [s * 0.30, -0.34, 0.26], bend = [s * 0.45, 0.1, -1], toe = -0.4;
      if (Game.dead) foot = [s * 0.2, -0.78, 0.05];
      const knee = this.joint(hip, foot, H.leg, bend);
      cap(hip, knee, 0.084, 0.066, DENIM); cap(knee, mix(knee, foot, 0.90), 0.066, 0.056, DENIM); cap(mix(knee, foot, 0.88), foot, 0.040, 0.040, MILK);      // もも、すね、くつ下
      const r = tilt(toe), shoe = (v, a, b, c, col) => { const o = Q.rot(r, v); Render.ball(...at(foot.map((x, i) => x + o[i])), a * k, b * k, c * k, col, 10, Q.mul(qq, r)); };
      shoe([0, -0.064, -0.040], 0.060, 0.018, 0.122, MILK); shoe([0, -0.034, -0.034], 0.055, 0.042, 0.112, wear); shoe([0, -0.040, -0.115], 0.047, 0.028, 0.040, MILK);      // スニーカー
    }

    // 腕
    const beam = Beam.on || Beam.charging, unlean = (v) => Q.rot([-lq[0], 0, 0, lq[3]], v);
    for (const s of [-1, 1]) {
      const sh = [s * H.shoulder[0], H.shoulder[1] - low, 0], a = ph + (s > 0 ? Math.PI : 0); let hand = [s * 0.255, 0.06 - low, -0.07], bend = [s * 0.5, -0.2, 1];
      if (stride) hand = mix(hand, [s * 0.27, 0.20 - low + Math.max(0, Math.sin(a)) * 0.16, -Math.sin(a) * 0.34 - 0.06], stride);
      if (air && !kind) hand = s > 0 ? [0.52, 0.22, 0.24] : [-0.42, 0.50, -0.30];
      if (P.slamming) hand = s > 0 ? [0.30, 0.02, -0.14] : [-0.50, 0.86, 0.10];
      if (Sea.in) { const c = t * 5 + (s > 0 ? Math.PI : 0); hand = [s * (0.22 + Math.max(0, Math.sin(c)) * 0.22), 0.42 + Math.cos(c) * 0.42, -0.10 - Math.max(0, Math.sin(c)) * 0.22]; }      // 水をかく
      if (dash) hand = [s * 0.36, 0.04, 0.22];
      if (fly > 0.05) { hand = mix(hand, [s * 0.74, 0.74 + Math.sin(t * 7 + s * 2) * 0.05, 0.05], fly); bend = [s, -0.6, 0.2]; }
      if (board) hand = [s * 0.62, 0.34 + s * 0.08, s * 0.14], bend = [0, -1, 0.3]; if (bike) hand = [s * 0.24, 0.22, -0.48], bend = [s, -0.4, 0.2];
      if (Game.dead) hand = [s * 0.55, 0.2, 0];
      if (beam) hand = [s * 0.075, 0.30 - low, -0.52], bend = [s, -0.5, 0.2];
      else if (s > 0 && Saber.on()) {                                         // 右手はセーバーの柄（js/saber.js の刃の位置）に合わせる
        const c = Saber.k(), e = c < 0 ? 0 : 1 - (1 - c) * (1 - c); hand = unlean(c < 0 ? [0.42, 0.2, -0.25] : Saber.mode === 'thrust' ? [0.3, 0.3, -0.6 - e * 0.6] : [Saber.side * lerp(0.42, -0.3, e), 0.25, -0.35]); bend = [1, -0.6, 0.4];
      }
      const el = this.joint(sh, hand, H.arm, bend);
      cap(sh, el, 0.060, 0.050, wear); cap(el, mix(el, hand, 0.78), 0.050, 0.044, wear); cap(mix(el, hand, 0.74), mix(el, hand, 0.80), 0.047, 0.044, wear2);      // そでと、そで口
      const f = V.norm(hand.map((x, i) => x - el[i])), grip = beam || bike || (s > 0 && Saber.on()), inn = [-s * 0.024, 0.0, -0.020], tip = hand.map((x, i) => x + f[i] * (grip ? 0.020 : 0.058));
      cap(mix(el, hand, 0.80), hand, 0.029, 0.029, FACE); cap(hand, tip, grip ? 0.042 : 0.036, grip ? 0.040 : 0.026, FACE, 0.8); cap(hand.map((x, i) => x + inn[i] * 0.6), hand.map((x, i) => x + inn[i] * 1.5 + f[i] * 0.026), 0.015, 0.012, FACE);      // 手首、手、親指
    }
  },
};
