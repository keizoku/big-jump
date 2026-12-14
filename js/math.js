'use strict';
// 小さな数学ユーティリティ。座標は Y が上、単位はメートル。
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

function makeRng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 行列は列優先（WebGL と同じ並び）
const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  perspective(fovY, aspect, n, f) {
    const t = 1 / Math.tan(fovY / 2), o = new Float32Array(16);
    o[0] = t / aspect; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  },
  ortho(w, h, d) {
    const o = new Float32Array(16);
    o[0] = 1 / w; o[5] = 1 / h; o[10] = -1 / d; o[15] = 1;
    return o;
  },
  view(right, up, fwd, p) {
    const d = (a) => -(a[0] * p[0] + a[1] * p[1] + a[2] * p[2]);
    return new Float32Array([
      right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0,
      d(right), d(up), -d(fwd), 1]);
  },
};

const V = {
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

// 四元数 [x,y,z,w]
const Q = {
  yaw: (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)],
  rot(q, v) {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  },
  mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  // 上向きの棒を d の向きに倒す回転
  up(d) { const l = Math.hypot(...d) || 1, w = 1 + d[1] / l; if (w < 1e-4) return [1, 0, 0, 0]; const q = [d[2] / l, 0, -d[0] / l, w], n = Math.hypot(...q); return q.map((x) => x / n); },
  inv: (q) => [-q[0], -q[1], -q[2], q[3]],
  integrate(q, w, dt) {
    const [x, y, z, s] = q, h = dt / 2;
    const a = x + h * (w[0] * s + w[1] * z - w[2] * y);
    const b = y + h * (w[1] * s + w[2] * x - w[0] * z);
    const c = z + h * (w[2] * s + w[0] * y - w[1] * x);
    const d = s - h * (w[0] * x + w[1] * y + w[2] * z);
    const l = Math.hypot(a, b, c, d);
    q[0] = a / l; q[1] = b / l; q[2] = c / l; q[3] = d / l;
  },
};
