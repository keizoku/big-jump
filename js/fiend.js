'use strict';
// 大魔王の姿（動きは demon.js）。冷たい機械の王。表情はなく、白い面に赤い光の線が1本だけある
//   彫刻のように彫り出した形を、つやのない濃い紺で塗り、漫画の輪郭線をつけて描く。光るのは赤だけ
//   第1形態：背に赤い輪と刃を負って、静かに立つ
//   第2形態：面が左右に割れ、奥の赤い目が見える。腕が4本、輪が2つになる
//   第3形態：主人公と同じ背丈。よろいを捨てた細い体に、面から腹まで赤い線が通る
const FIEND = { navy: [0.085, 0.095, 0.215], deep: [0.045, 0.040, 0.095], white: [0.84, 0.84, 0.90], black: [0.02, 0.02, 0.03], red: [1, 0.16, 0.10] };
const FM = { matte: 12, glow: 5 };

// ---- 彫る道具。形を「表面までの距離」で表して、表面の網にする ----
const Sculpt = {
  egg: (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d), a2 = a / r[0], b2 = b / r[1], d2 = d / r[2], m = Math.sqrt(a2 * a2 + b2 * b2 + d2 * d2); return m < 1e-6 ? -Math.min(r[0], r[1], r[2]) : k * (k - 1) / m; },
  rod: (x, y, z, a, b, r, r2) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], t = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1); return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t, z - a[2] - uz * t) - r - (r2 - r) * t; },
  // ops：['egg', 中心, 半径, なじませ方, けずるか]、['rod', 端, 端, 太さ, 太さ, なじませ方, けずるか]。sym なら左右対称
  field(ops, sym) {
    return (x, y, z) => {
      if (sym) x = Math.abs(x); let d = 1e3;
      for (const o of ops) {
        const rod = o[0] === 'rod', v = rod ? this.rod(x, y, z, o[1], o[2], o[3], o[4]) : this.egg(x, y, z, o[1], o[2]), k = (rod ? o[5] : o[3]) || 0.02, cut = rod ? o[6] : o[4];
        if (cut) { const h = Math.max(k - Math.abs(d + v), 0) / k; d = Math.max(d, -v) + h * h * k / 4; } else { const h = Math.max(k - Math.abs(d - v), 0) / k; d = Math.min(d, v) - h * h * k / 4; }
      }
      return d;
    };
  },
  // 距離から、表面の網を作る
  carve(f, lo, hi, s, col, mat) {
    const B = 4, n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / s / B) * B + 1), N = n[0] * n[1] * n[2], g = new Float32Array(N).fill(9), id = new Int32Array(N).fill(-1), at = (i, j, k) => i + n[0] * (j + n[1] * k), v = [], ix = [];
    for (let k = 0; k < n[2] - 1; k += B) for (let j = 0; j < n[1] - 1; j += B) for (let i = 0; i < n[0] - 1; i += B) {
      if (Math.abs(f(lo[0] + (i + 2) * s, lo[1] + (j + 2) * s, lo[2] + (k + 2) * s)) > s * B * 1.5) continue;      // 表面から遠い所は、調べない
      for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) { const q = at(i + a, j + b, k + c); if (g[q] === 9) g[q] = f(lo[0] + (i + a) * s, lo[1] + (j + b) * s, lo[2] + (k + c) * s); }
    }
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      let m = 0, x = 0, y = 0, z = 0, c = 0, bad = false; const G = [];
      for (let q = 0; q < 8; q++) { const w = g[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (w === 9) { bad = true; break; } G.push(w); if (w < 0) m |= 1 << q; }
      if (bad || m === 0 || m === 255) continue;
      for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) { const r = q | b; if ((G[q] < 0) !== (G[r] < 0)) { const t = G[q] / (G[q] - G[r]); x += (q & 1) + (b === 1 ? t : 0); y += (q >> 1 & 1) + (b === 2 ? t : 0); z += (q >> 2) + (b === 4 ? t : 0); c++; } }
      const p = [lo[0] + (i + x / c) * s, lo[1] + (j + y / c) * s, lo[2] + (k + z / c) * s], h = s * 0.5, N0 = V.norm([0, 1, 2].map((a) => { const u = p.slice(), w = p.slice(); u[a] += h; w[a] -= h; return f(...u) - f(...w); }));
      id[at(i, j, k)] = v.length / 11; v.push(...p, ...N0, ...(typeof col === 'function' ? col(p, N0) : col), mat, 0);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ix.push(a, c, b, a, d, c); else ix.push(a, b, c, a, c, d); };
    for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
      const o = g[at(i, j, k)]; if (o === 9) continue; const X = g[at(i + 1, j, k)], Y = g[at(i, j + 1, k)], Z = g[at(i, j, k + 1)];
      if (X !== 9 && (o < 0) !== (X < 0)) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], o >= 0);
      if (Y !== 9 && (o < 0) !== (Y < 0)) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], o >= 0);
      if (Z !== 9 && (o < 0) !== (Z < 0)) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], o >= 0);
    }
    return { v, ix };
  },
  // 曲がった棒（刃、指、管）。r(t) は [幅, 厚み]
  tube(pts, r, n, m, col, mat) {
    const v = [], ix = [], at = (t) => { let p = pts.map((q) => q.slice()); while (p.length > 1) p = p.slice(1).map((q, i) => q.map((x, k) => lerp(p[i][k], x, t))); return p[0]; };
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = at(t), d = V.norm(at(Math.min(1, t + 0.01)).map((x, k) => x - at(Math.max(0, t - 0.01))[k])), a = V.norm(V.cross(d, Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])), b = V.cross(d, a), w = r(t), c = typeof col === 'function' ? col(t) : col;
      for (let j = 0; j < m; j++) { const q = j / m * 6.2832, x = Math.cos(q), y = Math.sin(q), N = V.norm(a.map((k, l) => k * x / Math.max(w[0], 1e-3) + b[l] * y / Math.max(w[1], 1e-3))); v.push(...p.map((k, l) => k + a[l] * x * w[0] + b[l] * y * w[1]), ...N, ...c, mat, 0); if (i < n) { const A = i * m + j, B = i * m + (j + 1) % m; ix.push(A, B, A + m, B, B + m, A + m); } }
    }
    return { v, ix };
  },
  join(...l) { const v = [], ix = []; for (const m of l) { const o = v.length / 11; for (const x of m.v) v.push(x); for (const x of m.ix) ix.push(x + o); } return { v, ix }; },
  flip(m) { const v = m.v.slice(), ix = []; for (let i = 0; i < v.length; i += 11) { v[i] *= -1; v[i + 3] *= -1; } for (let i = 0; i < m.ix.length; i += 3) ix.push(m.ix[i], m.ix[i + 2], m.ix[i + 1]); return { v, ix }; },
  // 角を落とした、先細りの板。hx、hz は [下, 上] の半分の幅、ch は角の落とし方。左右対称
  slab(x, y, z, c, hx, hy, hz, ch) {
    x = Math.abs(x - c[0]); const q = y - c[1], t = clamp(q / hy * 0.5 + 0.5, 0, 1), X = x - lerp(hx[0], hx[1], t), Z = Math.abs(z - c[2]) - lerp(hz[0], hz[1], t), Y = Math.abs(q) - hy;
    return Math.max(X, Y, Z, (X + Z + ch) * 0.707, (X + Y + ch) * 0.707, (Z + Y + ch) * 0.707);
  },
  stretch(m, k) { const v = m.v.slice(); for (let i = 0; i < v.length; i += 11) { const n = V.norm([0, 1, 2].map((a) => v[i + 3 + a] / k[a])); for (let a = 0; a < 3; a++) { v[i + a] *= k[a]; v[i + 3 + a] = n[a]; } } return { v, ix: m.ix }; },
};

const Fiend = {
  kit: null, was: 0, spin: 0,

  // 形を作る。一度だけ。大魔王のレベルが始まる時に済ませる
  build() {
    if (this.kit) return; const S = Sculpt, K = FIEND, k = this.kit = {}, M = FM.matte, up = (m) => Render.solid(m), un = Math.min, sl = (x, y, z, ...a) => S.slab(x, y, z, ...a);
    const both = (name, m) => { k[name + 1] = up(m); k[name + 0] = up(S.flip(m)); }, sym = (f) => (x, y, z) => f(Math.abs(x), y, z), cut = (f, lo, hi, c, col) => S.carve(f, lo, hi, c, col, M), pipe = (P, w, n = 4) => S.tube(P, () => [w, w], n, 8, K.deep, M);
    const cable = (P, w) => S.tube(P, (t) => { const r = w * (1 + 0.14 * Math.sin(t * 95)); return [r, r]; }, 40, 8, K.deep, M);
    // 面。目も口もない。黒いみぞの中に、赤い光が縦に1本
    const face = (x, y, z) => { x = Math.abs(x); return Math.max(S.egg(x, y, z, [0, 0.12, 0.06], [0.47, 0.86, 0.62]), (-z + 0.30 * x - 0.55) * 0.95); }, lo = [-0.6, -0.9, -0.75], hi = [0.6, 1.1, 0.6];
    const groove = (x, y, z) => Math.max(face(x, y, z) - 0.010, Math.abs(x) - 0.046, Math.abs(y - 0.08) - 0.56, z + 0.15), beam = (x, y, z) => Math.max(face(x, y, z) - 0.022, Math.abs(x) - 0.017, Math.abs(y - 0.08) - 0.49, z + 0.15);
    const hood = cut((x, y, z) => Math.max(S.egg(x, y, z, [0, 0.16, 0.14], [0.58, 0.98, 0.70]), -S.egg(x, y, z, [0, 0.08, -0.30], [0.50, 0.90, 0.75])), [-0.75, -1, -0.75], [0.75, 1.25, 0.95], 0.045, K.deep);
    const neck = S.join(pipe([[0, -0.5, 0.15], [0, -1.3, 0.15]], 0.23), ...[-1, 1].flatMap((s) => [cable([[s * 0.20, -0.42, 0.15], [s * 0.45, -0.80, 0.50], [s * 0.35, -1.30, 0.55]], 0.07), cable([[s * 0.16, -0.50, -0.05], [s * 0.34, -0.90, -0.30], [s * 0.42, -1.12, -0.35]], 0.055)]));
    k.head1 = up(S.join(cut(face, lo, hi, 0.032, K.white), cut(groove, [-0.08, -0.56, -0.64], [0.08, 0.72, -0.1], 0.016, K.black), hood, neck)); k.beam = up(S.carve(beam, [-0.04, -0.5, -0.64], [0.04, 0.66, -0.1], 0.010, K.red, FM.glow));
    // 割れた面と、奥の目
    both('half', cut((x, y, z) => Math.max(face(x, y, z), 0.012 - x + 0.035 * Math.sin(y * 17) * Math.sin(y * 7), -S.egg(x, y, z, [0, 0.12, 0.10], [0.36, 0.75, 0.50])), lo, hi, 0.032, K.white));
    k.head2 = up(S.join(hood, neck, cut((x, y, z) => S.egg(x, y, z, [0, 0.12, 0.12], [0.40, 0.72, 0.42]), [-0.5, -0.7, -0.4], [0.5, 0.95, 0.65], 0.05, K.black)));
    // 胴。大きな紺の板に、白い板を少しだけのせる
    const plates = sym((x, y, z) => Math.max(un(sl(x, y, z, [0.66, 6.98, -0.12], [0.44, 0.62], 0.62, [0.50, 0.72], 0.20), sl(x, y, z, [0.60, 7.78, 0.10], [0.62, 0.34], 0.20, [0.52, 0.34], 0.12), sl(x, y, z, [0, 4.72, 0], [0.62, 0.86], 0.34, [0.50, 0.62], 0.18),
      sl(x, y, z, [0.64, 4.05, -0.40], [0.13, 0.30], 0.52, [0.07, 0.11], 0.05), sl(x, y, z, [0.98, 4.10, 0.06], [0.06, 0.09], 0.50, [0.20, 0.40], 0.04)), -sl(x, y, z, [0, 6.95, -1.0], [0.035, 0.05], 0.80, [0.5, 0.5], 0)));
    const inlay = sym((x, y, z) => un(sl(x, y, z, [0.66, 7.50, -0.66], [0.46, 0.42], 0.055, [0.14, 0.05], 0.03), sl(x, y, z, [0.66, 6.45, -0.44], [0.26, 0.36], 0.05, [0.07, 0.16], 0.03), ...[0, 1, 2].map((i) => sl(x, y, z, [0, 6.10 - i * 0.44, -0.06], [0.54 - i * 0.03, 0.64 - i * 0.05], 0.16, [0.40, 0.48], 0.12))));
    const inner = cut(S.field([['egg', [0, 6.7, 0.05], [1.0, 1.0, 0.52]], ['rod', [0, 7.6, 0.1], [0, 4.6, 0.05], 0.42, 0.42, 0.2], ['rod', [0.3, 7.8, 0.1], [1.5, 7.45, 0.05], 0.24, 0.3, 0.1]], true), [-2, 4, -0.9], [2, 8.3, 0.9], 0.09, K.deep);
    const torso = S.join(cut(plates, [-1.6, 3.4, -1.15], [1.6, 8.2, 1.15], 0.055, K.navy), cut(inlay, [-1.3, 4.9, -1.0], [1.3, 7.7, 0.6], 0.036, K.white), inner, ...[-1, 1].map((s) => cable([[s * 0.62, 6.35, -0.35], [s * 0.95, 5.8, -0.2], [s * 0.72, 5.0, -0.35]], 0.07)));
    const stripe = (r, y0, y1, z) => S.carve((x, y, w) => S.egg(x, y, w, [0, (y0 + y1) / 2, z], [r, (y1 - y0) / 2, 0.07]), [-0.1, y0 - 0.05, z - 0.12], [0.1, y1 + 0.05, z + 0.12], 0.018, K.red, FM.glow);
    k.torso1 = up(torso); k.stripe = up(stripe(0.05, 6.33, 7.57, -0.54));
    const vent = S.join(...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => S.tube([[s * 0.34, 6.86 - i * 0.16, -0.84 + i * 0.05], [s * 0.66, 6.90 - i * 0.16, -0.86 + i * 0.05], [s * 0.98, 6.98 - i * 0.16, -0.82 + i * 0.05]], (t) => { const w = 0.030 * Math.sin(Math.PI * (0.06 + 0.88 * t)) + 0.004; return [w, w]; }, 10, 6, K.red, FM.glow))));
    k.torso2 = up(S.join(S.stretch(torso, [1.16, 1, 1.14]), S.stretch(vent, [1.16, 1, 1.15])));
    // 肩。丸く重い板
    const pad = cut((x, y, z) => un(sl(x, y + (x - 1.6) * 0.22, z, [1.72, 7.86, 0.02], [0.72, 0.40], 0.24, [0.66, 0.44], 0.16), sl(x, y, z, [1.92, 7.22, 0.02], [0.34, 0.46], 0.44, [0.44, 0.56], 0.14)), [0.8, 6.6, -0.85], [2.7, 8.5, 0.9], 0.055, K.navy);
    const fin = (P, w, h, c = K.navy) => S.tube(P, (t) => { const q = Math.sqrt(Math.min(1, t / 0.10)); return [q * h * Math.pow(1 - t, 0.7) * (0.7 + 0.9 * t) + 0.01, q * w * Math.pow(1 - t, 0.8) + 0.01]; }, 22, 4, c, M);
    both('pad', pad); both('spike', S.join(S.stretch(pad, [1.17, 1, 1.15]), fin([[1.9, 8.15, 0.05], [3.1, 8.3, 0.05], [3.7, 10.2, 0.4]], 0.62, 0.17), fin([[2.2, 7.85, 0.0], [3.3, 7.8, 0.0], [4.2, 9.0, 0.25]], 0.52, 0.15)));
    // 腕と手。付け根が原点で、上（+y）へのびる
    both('upper', S.join(cut((x, y, z) => sl(x, y, z, [0.06, 0.75, 0], [0.40, 0.30], 0.62, [0.42, 0.32], 0.16), [-0.6, -0.2, -0.6], [0.7, 1.6, 0.6], 0.055, K.navy), pipe([[0, -0.1, 0], [0, 2.0, 0]], 0.19), cut(S.field([['egg', [0, 1.72, 0], [0.26, 0.26, 0.26]]]), [-0.4, 1.3, -0.4], [0.4, 2.1, 0.4], 0.07, K.deep)));
    both('guard', S.join(cut((x, y, z) => sl(x, y, z, [0.05, 0.62, 0], [0.43, 0.36], 0.48, [0.41, 0.34], 0.15), [-0.6, -0.1, -0.6], [0.7, 1.3, 0.6], 0.055, K.navy), cut((x, y, z) => sl(x, y, z, [0.05, 1.36, 0], [0.33, 0.25], 0.22, [0.31, 0.24], 0.09), [-0.5, 1, -0.5], [0.6, 1.7, 0.5], 0.05, K.white), pipe([[0, -0.1, 0], [0, 1.85, 0]], 0.15)));
    const F = [-0.20, -0.07, 0.07, 0.19].map((x, i) => { const l = [0.9, 1.06, 1, 0.84][i]; return [[x, 0.40, 0], [x * 1.3, 0.40 + 0.36 * l, -0.03], [x * 1.5, 0.40 + 0.70 * l, -0.14], [x * 1.5, 0.40 + 1.02 * l, -0.36]]; }), T = [[-0.20, 0.12, -0.05], [-0.40, 0.32, -0.14], [-0.46, 0.56, -0.28], [-0.42, 0.78, -0.46]];
    const hand = (c) => S.join(cut((x, y, z) => sl(x, y, z, [0, 0.20, 0], [0.17, 0.27], 0.26, [0.10, 0.11], 0.06), [-0.4, -0.2, -0.25], [0.4, 0.6, 0.25], 0.045, c), ...[...F, T].flatMap((q) => [S.tube([q[0], q[1]], () => [0.062, 0.07], 3, 6, K.deep, M), S.tube([q[1], q[2]], () => [0.056, 0.062], 3, 6, c, M), S.tube([q[2], q[3]], (t) => [0.05 * (1 - t) + 0.004, 0.06 * (1 - t) + 0.004], 5, 4, c, M)]));
    both('hand', hand(K.white));
    // 足
    const leg = sym((x, y, z) => un(sl(x, y, z, [0.50, 3.45, 0], [0.30, 0.42], 0.86, [0.36, 0.44], 0.13), Math.max(sl(x, y, z, [0.56, 1.45, 0.06], [0.44, 0.34], 1.12, [0.46, 0.40], 0.10), (-z + 0.55 * Math.abs(x - 0.56) - 0.47) * 0.87),
      Math.max(sl(x, y, z, [0.58, 0.20, -0.20], [0.36, 0.22], 0.22, [0.95, 0.40], 0.06), (-z + 1.5 * Math.abs(x - 0.58) - 1.22) * 0.55), Math.max(sl(x, y, z, [0.54, 2.66, -0.24], [0.06, 0.26], 0.36, [0.20, 0.34], 0.04), (-z + 0.7 * Math.abs(x - 0.54) - 0.62) * 0.82)));
    const shin = sym((x, y, z) => Math.max(Math.abs(x - 0.56) - 0.045 - 0.03 * clamp(y - 0.9, 0, 1), Math.abs(y - 1.50) - 0.78, (-z + 0.55 * Math.abs(x - 0.56) - 0.50) * 0.87, z + 0.25));
    k.under = up(S.join(cut(leg, [-1.15, -0.1, -1.25], [1.15, 4.45, 0.75], 0.058, K.navy), cut(shin, [-0.72, 0.6, -0.6], [0.72, 2.4, -0.1], 0.036, K.white), ...[-1, 1].map((s) => pipe([[s * 0.44, 4.6, 0], [s * 0.57, 0.3, 0.1]], 0.19))));
    // 背の輪と、宙にうく刃
    const circle = (r, w, c, m) => S.join(...Array.from({ length: 48 }, (_, i) => { const a = i / 48 * 6.2832, b = (i + 1.02) / 48 * 6.2832; return S.tube([[Math.sin(a) * r, Math.cos(a) * r, 0], [Math.sin(b) * r, Math.cos(b) * r, 0]], () => [w, w], 1, 6, c, m); }));
    k.ring = up(S.join(circle(2.55, 0.10, K.deep, M), circle(2.38, 0.055, K.red, FM.glow)));
    k.blades = up(S.join(...Array.from({ length: 14 }, (_, i) => { const a = (i + 0.5) / 14 * 6.2832, c = Math.cos(a), s = Math.sin(a), r = i % 2 ? 3.5 : 4.3; return S.tube([[s * 2.78, c * 2.78, 0], [s * 3.15, c * 3.15, 0], [s * r, c * r, 0]], (t) => { const q = Math.min(1, t * 6); return [0.10 * (1 - t) * q + 0.004, 0.34 * (1 - t) * q + 0.004]; }, 12, 4, i % 2 ? K.navy : K.white, M); })));
    // 最終形態の、細い体
    const b3 = S.field([['egg', [0, 6.78, 0.02], [1.02, 0.86, 0.56]], ['egg', [0.46, 7.02, -0.30], [0.54, 0.40, 0.30], 0.05], ['egg', [0, 5.50, 0], [0.50, 1.0, 0.38], 0.22], ['egg', [0, 4.55, 0], [0.66, 0.46, 0.46], 0.16], ['rod', [0.2, 7.75, 0.12], [1.25, 7.35, 0.05], 0.24, 0.30, 0.16], ['rod', [0, 7.5, 0.1], [0, 8.5, 0.12], 0.25, 0.20, 0.12], ['rod', [0.10, 6.45, -0.72], [0.80, 6.72, -0.55], 0.03, 0.03, 0.05, 1], ['rod', [0.12, 5.9, -0.52], [0.62, 6.2, -0.35], 0.03, 0.03, 0.05, 1], ['rod', [0.10, 5.35, -0.50], [0.52, 5.55, -0.30], 0.03, 0.03, 0.05, 1]], true);
    const line3 = (x, y, z) => Math.max(b3(x, y, z) - 0.02, Math.abs(x) - 0.030 - 0.02 * Math.max(0, y - 6.6), Math.abs(y - 6.15) - 1.35, z + 0.1);
    k.body3 = up(S.join(cut(b3, [-1.9, 3.8, -1.0], [1.9, 8.8, 0.95], 0.065, K.navy), S.carve(line3, [-0.1, 4.7, -0.85], [0.1, 7.6, 0], 0.022, K.red, FM.glow), ...[-1, 1].flatMap((q) => [fin([[q * 0.72, 7.62, 0.02], [q * 1.55, 7.72, 0.02], [q * 2.15, 8.55, 0.25]], 0.44, 0.10), fin([[q * 1.00, 7.42, 0.0], [q * 1.72, 7.32, 0.0], [q * 2.25, 7.85, 0.18]], 0.36, 0.08, K.white)])));
    k.head3 = up(S.join(cut(face, lo, hi, 0.032, K.white), cut(groove, [-0.08, -0.56, -0.64], [0.08, 0.72, -0.1], 0.016, K.black), hood, pipe([[0, -0.4, 0.15], [0, -1.1, 0.15]], 0.20)));
    both('arm3a', cut(S.field([['rod', [0, 0, 0], [0, 1.75, 0], 0.25, 0.18], ['egg', [0.03, 0.10, 0], [0.40, 0.46, 0.38], 0.10], ['egg', [0, 0.95, -0.08], [0.23, 0.50, 0.24], 0.1]]), [-0.6, -0.5, -0.6], [0.6, 2.1, 0.6], 0.06, K.navy));
    both('arm3b', S.join(cut(S.field([['rod', [0, 0, 0], [0, 1.7, 0], 0.19, 0.13], ['egg', [0.04, 0.5, 0], [0.25, 0.55, 0.24], 0.1]]), [-0.5, -0.4, -0.5], [0.5, 2.0, 0.5], 0.06, K.navy), fin([[0.20, 1.55, 0.02], [0.42, 0.7, 0.12], [0.62, -0.75, 0.30]], 0.20, 0.06, K.white)));
    both('hand3', hand(K.white));
    both('leg3a', cut(S.field([['rod', [0, 0, 0], [0, 2.1, 0], 0.34, 0.20], ['egg', [0.04, 0.7, -0.05], [0.38, 0.85, 0.38], 0.15]]), [-0.7, -0.5, -0.7], [0.7, 2.5, 0.7], 0.07, K.navy));
    both('leg3b', S.join(cut(S.field([['rod', [0, 0, 0], [0, 2.0, 0], 0.21, 0.12], ['egg', [0, 0.60, 0.10], [0.23, 0.60, 0.24], 0.12]]), [-0.5, -0.4, -0.5], [0.5, 2.3, 0.6], 0.065, K.navy), fin([[0, 0.35, -0.12], [0, 1.4, -0.24], [0, 2.75, -0.42]], 0.13, 0.12, K.white)));
  },

  // 2つの向きから、回転を作る。y は棒の向き、z は「うしろ」に近い向き
  aim(y, back) {
    y = V.norm(y); let x = V.cross(y, back); if (V.len(x) < 1e-3) x = V.cross(y, [1, 0, 0.01]); x = V.norm(x); const z = V.cross(x, y), m = [x, y, z], t = m[0][0] + m[1][1] + m[2][2];
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
    if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (x[1] + y[0]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
    if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(x[1] + y[0]) / s, s / 4, (y[2] + z[1]) / s, (z[0] - x[2]) / s]; }
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (y[2] + z[1]) / s, s / 4, (x[1] - y[0]) / s];
  },
  // ひじ（ひざ）の位置。付け根 a から手首 b へ、pole の側へ曲げる
  bend(a, b, l, m, pole) {
    const d = b.map((x, i) => x - a[i]), L = clamp(V.len(d), 0.3, (l + m) * 0.995), u = V.norm(d), c = (l * l + L * L - m * m) / (2 * L), h = Math.sqrt(Math.max(0, l * l - c * c)), k = V.dot(pole, u), p = V.norm(pole.map((x, i) => x - u[i] * k));
    return [a.map((x, i) => x + u[i] * c + p[i] * h), a.map((x, i) => x + u[i] * L)];
  },

  draw(e, base, qb, S, o) {
    this.build(); const k = this.kit, K = FIEND, t = Game.time, F = o.F3 ? 3 : o.F2 ? 2 : 1, tired = o.tired, st = e.state, dt = clamp(t - this.was, 0, 0.1); if (!e.ghost) this.was = t;
    const tint = o.white ? [1, 1, 1, 1] : e.ghost ? [...RED_AURA, 1] : e.rage && F < 3 ? [0.9, 0.05, 0.05, 0.16] : null;
    const put = (m, p, q = null, s = 1) => { const r = Q.rot(qb, p.map((x) => x * S)); Render.put(m, [base[0] + r[0], base[1] + r[1], base[2] + r[2]], S * s, q ? Q.mul(qb, q) : qb, tint); };
    const glow = (p, r, col, q) => { const w = Q.rot(qb, p.map((x) => x * S)); Render.ball(base[0] + w[0], base[1] + w[1], base[2] + w[2], r[0] * S, r[1] * S, r[2] * S, o.white ? C.white : col, 5, q ? Q.mul(qb, q) : qb); };
    const breath = Math.sin(t * 1.9) * 0.03, zero = [0, 0, 0];
    // 頭。主人公を見下ろす。疲れるとうなだれ、光がちらつく
    const P = Player.p, hp = [0, (F === 3 ? 8.85 : 8.95) + breath, F === 2 ? -0.28 : -0.10], far = Math.max(2, Math.hypot(P[0] - base[0], P[2] - base[2])), nod = tired ? -0.45 : st === 'roar' || st === 'descend' || st === 'transform' ? 0.18 : clamp(Math.atan2(P[1] - base[1] - hp[1] * S, far), -0.45, 0.3), hq = [Math.sin(nod / 2), 0, 0, Math.cos(nod / 2)], on = (v) => { const r = Q.rot(hq, v); return r.map((x, i) => x + hp[i]); };
    const red = K.red, warn = o.eye === C.yellow && Boss.laser, lamp = warn ? C.yellow : red, blink = tired && Math.sin(t * 23) + Math.sin(t * 37) > 0.5; put(k['head' + F], hp, hq);
    if (F === 2) { const gap = 0.17 + Math.sin(t * 2.3) * 0.02 + (st === 'roar' ? 0.08 : 0); for (const i of [0, 1]) { const s = i ? 1 : -1, a = -s * (0.28 + gap * 0.5); put(k['half' + i], on([s * gap, 0, -0.02]), Q.mul(hq, [0, Math.sin(a / 2), 0, Math.cos(a / 2)])); } if (!blink) { const r = 0.155 + Math.sin(t * 5) * 0.01; glow(on([0, 0.14, -0.34]), [r, r, 0.10], lamp, hq); glow(on([0, 0.14, -0.43]), [0.05, 0.05, 0.04], C.white, hq); } }
    else if (!blink && !e.ghost) { const r = Q.rot(qb, hp.map((x) => x * S)); Render.put(k.beam, [base[0] + r[0], base[1] + r[1], base[2] + r[2]], S, Q.mul(qb, hq), o.white ? tint : [...lamp, 1]); }
    // 胴と、胸の赤い光。疲れると、弱点の胸が大きく光る
    if (F === 3) put(k.body3, zero); else { put(k['torso' + F], [0, breath, 0]); put(k.under, zero); if (F === 1) put(k.stripe, [0, breath, 0]); }
    if (tired) { const g = 0.30 + Math.sin(t * 14) * 0.08; glow([0, 6.98 + breath, F === 3 ? -0.62 : -0.80], [g, g * 1.9, 0.14], C.yellow); } else if (F === 2) { const g = 0.20 + Math.sin(t * 4) * 0.02; glow([0, 6.98 + breath, -0.72], [g * 0.6, g * 3, 0.10], red); }
    for (const i of [0, 1]) if (F < 3) put(k[(F === 1 ? 'pad' : 'spike') + i], zero);
    // 背の輪。攻める時ほど速く回る
    const busy = st === 'chase' || tired ? 0.25 : st === 'nova' || st === 'roar' || st === 'transform' ? 3 : 1.2, turn = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)], grow = st === 'transform' ? clamp(e.t / 2.4, 0.05, 1) : 1; if (!e.ghost) this.spin += dt * busy * (F === 2 ? 1.4 : 1);
    if (F === 1) { put(k.ring, [0, 8.5, 1.15]); put(k.blades, [0, 8.5, 1.15], turn(this.spin)); }
    if (F === 2) { put(k.ring, [0, 8.2, 1.35], turn(0), 1.35 * grow); put(k.blades, [0, 8.2, 1.35], turn(this.spin), 1.35 * grow); put(k.ring, [0, 8.2, 1.75], turn(0), 2.0 * grow); put(k.blades, [0, 8.2, 1.75], turn(-this.spin * 0.7), 1.95 * grow); }
    if (F === 3) put(k.ring, [0, 8.95, 0.62], turn(0), 0.42);
    // 腕
    const arm = (i, dir, at, names, w = 1) => {
      const s = i ? 1 : -1, reach = (F === 3 ? 3.35 : 3.3) * w * lerp(0.86, 0.985, clamp(-dir[2], 0, 1)); const wr = at.map((x, n) => x + dir[n] * reach), pole = [s * 0.9, -0.25, 0.75];
      const [el, end] = this.bend(at, wr, 1.75 * w, 1.72 * w, pole), fd = end.map((x, n) => x - el[n]), out = V.norm([s, 0.15, 0.2]), bq = this.aim(el.map((x, n) => x - at[n]), [0, 0.2, 1]), fq = this.aim(fd, V.cross(V.norm(fd), [-s * out[0], -s * out[1], -s * out[2]]).map((x) => -x));
      put(k[names[0] + i], at, bq, w); put(k[names[1] + i], el, fq, w);
      const u = V.norm(fd), lift = dir[2] < -0.5 ? 0.9 : 0.1, hd = V.norm([u[0], u[1] + lift, u[2]]), palm = dir[2] < -0.5 ? [0, 0.35, 1] : [-s * 0.3, 0.1, 1]; put(k[names[2] + i], end, this.aim(hd, palm), w * (F === 3 ? 1.0 : 1.12));
    };
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, d = e.arms[i];
      if (F === 1) arm(i, d, [s * 1.62, 7.45 + breath, 0.02], ['upper', 'guard', 'hand'], 1.06);
      if (F === 2) { arm(i, d, [s * 1.85, 7.45, 0.0], ['upper', 'guard', 'hand'], 1.25); arm(i, V.norm([d[0] * 0.6 + s * 0.8, d[1] * 0.5 - 0.35 + Math.sin(t * 2 + i) * 0.1, d[2] * 0.7 - 0.45]), [s * 1.25, 6.15, 0.05], ['upper', 'guard', 'hand'], 1.0); }
      if (F === 3) {
        arm(i, d, [s * 1.28, 7.25, 0.02], ['arm3a', 'arm3b', 'hand3']);
        const run = st === 'rush' && e.zoom, hip = [s * 0.42, 4.45, 0], ft = run ? [s * 0.5, 2.3 + i * 0.5, 2.7 - i * 0.5] : [s * 0.62, 0.55 + i * 0.25, 0.25 + i * 0.2], [kn, an] = this.bend(hip, ft, 2.1, 2.0, [s * 0.15, 0, -1]); put(k['leg3a' + i], hip, this.aim(kn.map((x, n) => x - hip[n]), [0, 0, 1])); put(k['leg3b' + i], kn, this.aim(an.map((x, n) => x - kn[n]), [0, 0.01, 1]));
      }
    }
  },
};
