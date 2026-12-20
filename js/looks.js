'use strict';
// 敵の体つき。種類ごとに、遠くの影だけでも見分けられる形にする。
// 座標は体の中心が 0、足もとが y = -0.85、前が -z。大きさ e.s を掛けて描く。
//   part(x, y, z, 半幅, 半高, 半奥, 色)  箱    seg([x,y,z], [x,y,z], 太さ, 色)  2点をつなぐ棒
const Looks = {
  // 紫の小さいロボ：四角い体
  small(e, { part, sw, fly, angry, body, mat }) {
    part(0, 0.12, 0, 0.56, 0.52, 0.46, body, mat);
    part(0, 0.7, 0, 0.05, 0.12, 0.05, C.navy); part(0, 0.9, 0, 0.12, 0.12, 0.12, angry ? C.vermilion : C.yellow);
    for (const i of [-1, 1]) {
      part(i * 0.24, 0.28, -0.47, 0.17, fly ? 0.06 : 0.17, 0.03, C.white); if (!fly) part(i * 0.19, 0.25, -0.51, 0.07, 0.09, 0.02, C.navy);
      if (angry && !fly) part(i * 0.24, 0.47, -0.5, 0.2, 0.05, 0.04, C.navy);
      part(i * 0.27, -0.62, i * sw, 0.17, 0.23, 0.2, C.navy); part(i * 0.68, 0.02 + (angry ? 0.14 : 0), -0.1 - i * sw, 0.11, 0.2, 0.14, C.navy);
    }
    part(0, -0.14, -0.47, angry ? 0.3 : 0.16, fly ? 0.14 : 0.07, 0.03, angry ? C.white : C.navy);
  },

  // デカいロボ：ゴリラのように肩と腕が大きく、頭が小さい
  big(e, { part, seg, sw, fly, body, mat }) {
    part(0, 0.22, 0.05, 0.72, 0.4, 0.46, body, mat); part(0, -0.25, 0.08, 0.42, 0.16, 0.34, C.navy); part(0, 0.2, -0.42, 0.36, 0.22, 0.06, C.metal);
    part(0, 0.66, -0.34, 0.24, 0.2, 0.24, body, mat); part(0, 0.5, -0.6, 0.2, 0.07, 0.04, C.white);
    const up = e.state === 'throw';
    for (const i of [-1, 1]) {
      part(i * 0.11, 0.72, -0.59, 0.07, fly ? 0.02 : 0.06, 0.03, C.yellow, 5); part(i * 0.12, 0.83, -0.58, 0.12, 0.04, 0.06, C.navy);
      part(i * 0.84, 0.46, 0, 0.26, 0.26, 0.34, C.navy);
      const h = up ? [i * 0.55, 1.15, -0.1] : [i * 1.02, -0.5, -0.18 - i * sw * 1.4];
      seg([i * 0.9, 0.35, 0], h, 0.15, body, mat); part(...h, 0.25, 0.25, 0.27, C.metal);
      part(i * 0.33, -0.62, 0.1 + i * sw, 0.2, 0.23, 0.25, C.navy);
    }
    if (up) part(0, 1.45, -0.1, 0.34, 0.3, 0.34, C.metal);
  },

  // 撃つロボ：3本足の砲台。長い砲身と、光る一つ目
  gun(e, { part, seg, sw, fly, body, mat, aim }) {
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + Math.PI / 2, w = k === 0 ? 0 : sw * (k === 1 ? 1 : -1), x = Math.cos(a), z = Math.sin(a); seg([x * 0.15, 0, z * 0.15], [x * 0.55, 0.12, z * 0.55], 0.06, C.metal); seg([x * 0.55, 0.12, z * 0.55], [x * 0.75, -0.83, z * 0.75 + w], 0.05, C.navy); }
    part(0, 0.22, 0.05, 0.3, 0.24, 0.34, body, mat); part(0, 0.22, 0.42, 0.2, 0.3, 0.12, C.vermilion);
    part(0, 0.15, -0.72, 0.09, 0.09, 0.48, C.metal); part(0, 0.15, -1.14, 0.14, 0.14, 0.1, C.navy);
    part(0, 0.58, -0.06, 0.17, 0.13, 0.17, C.navy); part(0, 0.58, -0.24, 0.1, fly ? 0.03 : 0.08, 0.03, C.vermilion, 5);
    if (aim) part(0, 0.15, -1.28, 0.06 + aim * 0.16, 0.06 + aim * 0.16, 0.06 + aim * 0.16, C.yellow, 5);
  },

  // 爆弾ロボ：丸い爆弾に短い足
  bomb(e, { part, sw, fly, body, mat }) {
    for (const [a, b, c] of [[0.6, 0.32, 0.32], [0.32, 0.6, 0.32], [0.32, 0.32, 0.6], [0.48, 0.48, 0.48], [0.54, 0.44, 0.3], [0.3, 0.44, 0.54]]) part(0, 0.08, 0, a, b, c, body, mat);
    part(0, 0.72, 0, 0.17, 0.1, 0.17, C.navy); part(0.06, 0.9, 0, 0.04, 0.14, 0.04, C.white); part(0.1, 1.07, 0, 0.1, 0.1, 0.1, Math.sin(Game.time * 25) > 0 ? C.yellow : C.vermilion, 5);
    for (const i of [-1, 1]) { part(i * 0.19, 0.2, -0.6, 0.12, fly ? 0.04 : 0.12, 0.04, C.white); if (!fly) part(i * 0.15, 0.18, -0.64, 0.05, 0.06, 0.02, C.navy); part(i * 0.2, 0.37, -0.6, 0.15, 0.04, 0.06, C.navy); part(i * 0.22, -0.68, i * sw * 1.5, 0.12, 0.17, 0.18, C.navy); }
  },

  // 跳ねるロボ：バッタのような、長く折れた足
  jump(e, { part, seg, sw, fly, body, mat }) {
    const air = e.state === 'leap' || fly, low = e.state === 'crouch' ? 0.25 : 0;
    part(0, 0.35 - low, -0.05, 0.3, 0.22, 0.5, body, mat); part(0, 0.36 - low, 0.5, 0.18, 0.14, 0.24, C.navy); part(0, 0.2 - low, -0.55, 0.14, 0.05, 0.04, C.navy);
    for (const i of [-1, 1]) {
      part(i * 0.24, 0.63 - low, -0.36, 0.15, 0.15, 0.15, C.white); if (!fly) part(i * 0.24, 0.64 - low, -0.51, 0.06, 0.08, 0.02, C.navy);
      const hip = [i * 0.32, 0.3 - low, 0.2], knee = air ? [i * 0.45, -0.1, 0.7] : [i * 0.6, 0.95 - low * 1.5, 0.55], foot = air ? [i * 0.45, -0.75, 1.1] : [i * 0.58, -0.8, -0.05 + i * sw];
      seg(hip, knee, 0.12, body, mat); seg(knee, foot, 0.06, C.metal); part(foot[0], foot[1], foot[2] - 0.1, 0.12, 0.05, 0.24, C.navy);
      seg([i * 0.25, 0.2 - low, -0.4], [i * 0.36, air ? 0 : -0.8, -0.6], 0.05, C.metal);
    }
  },

  // 飛ぶロボ：平たい機体に、左右2つのプロペラ
  fly(e, { part, fly, body, mat, aim }) {
    part(0, 0.1, 0, 0.42, 0.2, 0.5, body, mat); part(0, 0.3, 0.1, 0.26, 0.1, 0.3, C.navy); part(0, 0.2, 0.75, 0.06, 0.06, 0.3, C.navy); part(0, 0.36, 1, 0.04, 0.22, 0.12, body, mat);
    part(0, 0.1, -0.5, 0.24, fly ? 0.04 : 0.13, 0.04, C.navy); part(0, 0.1, -0.54, 0.1, fly ? 0.02 : 0.09, 0.03, C.vermilion, 5);
    for (const i of [-1, 1]) {
      part(i * 0.72, 0.12, 0, 0.34, 0.05, 0.1, C.metal); part(i * 1.05, 0.2, 0, 0.1, 0.16, 0.1, C.navy);
      const a = Game.time * 24 * i + e.step; part(i * 1.05, 0.4, 0, 0.62, 0.025, 0.07, C.white, 0, Q.yaw(a));
      part(i * 0.2, -0.22, 0, 0.04, 0.16, 0.04, C.navy);
    }
    if (aim || e.cool < 0.8) { const k = 0.2 + aim * 0.08; part(0, -0.5, 0, k, k, k, C.navy); }
  },

  // 盾ロボ：大盾と長い槍を構えた騎士
  shield(e, { part, seg, sw, fly, body, mat, dizzy }) {
    part(0, 0.15, 0.05, 0.34, 0.36, 0.24, body, mat); part(0, 0.66, 0, 0.21, 0.22, 0.22, C.metal); part(0, 0.68, -0.22, 0.17, 0.045, 0.03, fly ? C.navy : C.yellow, 5); part(0, 0.98, 0.1, 0.05, 0.16, 0.26, C.vermilion);
    for (const i of [-1, 1]) { part(i * 0.44, 0.4, 0.05, 0.15, 0.14, 0.2, C.metal); seg([i * 0.18, -0.2, 0.05], [i * 0.22, -0.82, 0.05 + i * sw], 0.1, C.navy); }
    const z = e.state === 'rush' ? -0.5 : 0, y = e.state === 'ready' ? 0.25 : 0;                                  // 槍
    if (!fly) { seg([0.6, y, 0.7 + z], [0.6, y - 0.05, -1.3 + z], 0.045, C.wood); part(0.6, y - 0.05, -1.45 + z, 0.07, 0.07, 0.24, C.white); seg([0.44, 0.35, 0], [0.6, y, 0], 0.07, C.navy); }
    if (e.guard) {
      const x = dizzy ? -0.75 : -0.08, h = dizzy ? -0.2 : 0, d = dizzy ? -0.2 : -0.62;
      part(x, h, d, 0.52, 0.72, 0.07, e.flash > 0 ? C.white : C.metal); part(x, h, d - 0.08, 0.36, 0.09, 0.03, C.yellow); part(x, h, d - 0.08, 0.09, 0.5, 0.03, C.yellow);
    }
  },

  // サイボーグ：黒く細長い体、白い仮面、赤く光る目、腕の先は刃
  cyborg(e, { part, seg, fly, mat, t }) {
    const s = e.state, run = s === 'burst' && !e.glide, still = s === 'chase', down = s === 'tired', white = e.flash > 0, col = white ? C.white : BLACK;
    const k = down ? 0.5 : run ? 0.42 : e.glide && (still || s === 'burst') ? 0.12 + 0.16 * e.glide : s === 'cut' ? 0.3 : s === 'slash' || s === 'crouch' ? 0.22 : 0.1, lean = -k, low = down ? 0.3 : s === 'slash' || s === 'crouch' ? 0.16 : 0;                  // 前かがみの深さ
    const hip = [0, 0.06 - low, 0.04], neck = [0, 0.8 - low - k * 0.35, lean], tw = still ? (Math.sin(t * 1.7 + e.step) > 0.93 ? 0.12 : 0) : 0;                    // 時々、首がカクッと傾く
    seg(hip, [0, 0.42 - low, lean * 0.35], 0.07, col, mat); seg([0, 0.4 - low, lean * 0.35], neck, 0.15, col, mat); part(0, neck[1] - 0.12, neck[2] + 0.03, 0.27, 0.08, 0.11, col, mat);
    part(0, neck[1] - 0.2, neck[2] - 0.13, 0.05, 0.1, 0.03, BLOOD, 5); for (let i = 0; i < 3; i++) part(0, 0.3 - low + i * 0.14, lean * (0.3 + i * 0.2) + 0.17, 0.03, 0.04, 0.05, BLOOD, 5);   // 胸と背骨の光
    const hd = [tw, neck[1] + 0.22, neck[2] - 0.06];
    part(...hd, 0.11, 0.17, 0.14, col, mat); part(hd[0], hd[1] + 0.01, hd[2] - 0.14, 0.1, 0.15, 0.03, BONE); part(hd[0], hd[1] - 0.1, hd[2] - 0.17, 0.05, 0.015, 0.02, BLACK);
    if (s === 'aim') { const g = 0.03 + 0.07 * clamp(e.t / 0.6, 0, 1) + Math.sin(t * 40) * 0.012; part(hd[0], hd[1] + 0.04, hd[2] - 0.24, g, g, g, BLOOD, 5); }      // ビームを溜める赤い光
    for (const i of [-1, 1]) {
      part(hd[0] + i * 0.05, hd[1] + 0.04, hd[2] - 0.18, 0.036, fly || down ? 0.008 : s === 'slash' || s === 'aim' ? 0.04 : 0.018, 0.02, BLOOD, 5);
      const sh = [i * 0.28, neck[1] - 0.1, neck[2]], st = Math.sin(e.step + (i > 0 ? Math.PI : 0)), cut = s === 'cut' ? clamp(e.t / 0.16, 0, 1) : 0;
      let el, ha, tip;                                                                                            // ひじ、手首、刃の先
      if (run) { el = [i * 0.4, sh[1] - 0.1, sh[2] + 0.36]; ha = [i * 0.42, sh[1] - 0.12, sh[2] + 0.75]; tip = [i * 0.5, sh[1] + 0.1, sh[2] + 1.45]; }
      else if (s === 'slash') { el = [i * 0.5, sh[1] + 0.25, sh[2] + 0.1]; ha = [i * 0.42, sh[1] + 0.62, sh[2] + 0.1]; tip = [i * 0.2, sh[1] + 1.25, sh[2] - 0.15]; }
      else if (s === 'cut') { el = [i * (0.5 - cut * 0.3), sh[1] + 0.2 - cut * 0.3, sh[2] - 0.3]; ha = [i * (0.45 - cut * 0.5), sh[1] + 0.4 - cut * 0.8, sh[2] - 0.6]; tip = [i * (0.4 - cut * 1.1), sh[1] + 0.8 - cut * 1.6, sh[2] - 1.1]; }
      else { const b = (e.glide ? 0 : Math.sin(t * 2 + i) * 0.02), g = (e.glide || 0) * 0.35; el = [i * 0.42, sh[1] - 0.4 + b, sh[2] + 0.1]; ha = [i * 0.4, sh[1] - 0.78 + b, sh[2] - 0.12 + g]; tip = [i * 0.38, Math.max(-0.8, sh[1] - 1.42), sh[2] - 0.42 + g * 2.6]; }
      seg(sh, el, 0.045, col, mat); seg(el, ha, 0.04, C.metal); seg(ha, tip, 0.026, white ? C.white : BONE, 0, 0.075); part(...el, 0.06, 0.06, 0.06, BLOOD, 5);
      const hx = i * 0.12, kn = run ? [hx, -0.28, -0.3 * st - 0.1] : [i * 0.16, -0.36 - low * 0.4, -0.2 - low], ft = run ? [hx, -0.6 + Math.max(0, st) * 0.3, 0.62 * -st + 0.15] : [i * 0.17, -0.8, 0.06 + (s === 'cut' ? i * 0.3 : 0)];
      if (e.glide && (still || s === 'burst')) { kn[0] = i * 0.1; kn[1] = -0.34; kn[2] = 0.02; ft[0] = i * 0.09; ft[1] = -0.74; ft[2] = 0.12 + e.glide * 0.2; }                 // 滑る時は、足をそろえて動かさない
      seg([hx, hip[1], hip[2]], kn, 0.06, col, mat); seg(kn, ft, 0.04, C.metal); part(ft[0], ft[1], ft[2] - 0.08, 0.05, 0.04, 0.14, col, mat);
    }
  },
};
