'use strict';
// 街の生成と、動かない箱の当たり判定。
const PITCH = 58;          // 街区の間隔
const BLOCK = 22;          // 街区の半幅（残りが道路）
const CITY = 4;            // 中央から何街区ぶんあるか
const ISLAND = PITCH * CITY + BLOCK + 10; // この外側は海
const MAT = { PLAIN: 0, BUILDING: 1, GROUND: 2, SIGN: 3, SOFT: 4, FLAT: 5 };

const C = {
  walk: [0.80, 0.78, 0.72], vermilion: [0.93, 0.29, 0.18], yellow: [0.98, 0.77, 0.20],
  teal: [0.10, 0.56, 0.58], navy: [0.13, 0.17, 0.30], white: [0.96, 0.94, 0.89],
  leaf: [0.33, 0.64, 0.36], trunk: [0.45, 0.32, 0.24], wood: [0.85, 0.62, 0.36], metal: [0.62, 0.66, 0.70],
};
const WALLS = [[0.95, 0.92, 0.85], [0.87, 0.88, 0.88], [0.93, 0.84, 0.72], [0.78, 0.84, 0.86], [0.90, 0.78, 0.72], [0.98, 0.95, 0.90]];

const World = {
  boxes: [], spawns: [], grid: new Map(), CELL: 16, deep: false,      // deep：まわりが崖と深い海（js/sea.js）
  ground(x, z) { return this.deep && Math.max(Math.abs(x), Math.abs(z)) > ISLAND ? SEA.bed : 0; },      // いちばん下の地面の高さ

  // (cx, cz) を中心に、底面 y0 から高さ h の箱を置く
  add(cx, y0, cz, hx, h, hz, color, mat = MAT.PLAIN, solid = true) {
    const b = { x: cx, y: y0 + h / 2, z: cz, hx, hy: h / 2, hz, color, mat, solid };
    b.x0 = cx - hx; b.x1 = cx + hx; b.y0 = y0; b.y1 = y0 + h; b.z0 = cz - hz; b.z1 = cz + hz;
    this.boxes.push(b);
    if (solid) {
      const S = this.CELL;
      for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++)
        for (let k = Math.floor(b.z0 / S); k <= Math.floor(b.z1 / S); k++) {
          const key = i * 4096 + k;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key).push(b);
        }
    }
    return b;
  },

  // 箱を取り除く（撃って壊れた時）
  remove(b) {
    const S = this.CELL;
    for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++)
      for (let k = Math.floor(b.z0 / S); k <= Math.floor(b.z1 / S); k++) {
        const cell = this.grid.get(i * 4096 + k), n = cell ? cell.indexOf(b) : -1;
        if (n >= 0) cell.splice(n, 1);
      }
    this.broken = true;                                  // やりなおす時に、元の地形へ戻す
    Render.hide(this.boxes.indexOf(b));
  },

  // 範囲に重なる箱を集める
  query(x0, y0, z0, x1, y1, z1, out = []) {
    const S = this.CELL;
    out.length = 0;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++)
      for (let k = Math.floor(z0 / S); k <= Math.floor(z1 / S); k++) {
        const cell = this.grid.get(i * 4096 + k);
        if (!cell) continue;
        for (const b of cell)
          if (b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0 && b.z0 < z1 && b.z1 > z0 && !out.includes(b)) out.push(b);
      }
    return out;
  },

  // 点が埋まっている向きと深さ（なければ null）
  pointHit(p) {
    let best = null;
    const g = this.deep ? SEA.bed : 0;                      // 崖の中は、箱として下で調べる
    if (p[1] < g) best = { n: [0, 1, 0], d: g - p[1] };
    const cell = this.grid.get(Math.floor(p[0] / this.CELL) * 4096 + Math.floor(p[2] / this.CELL));
    if (cell) for (const b of cell) {
      if (p[0] <= b.x0 || p[0] >= b.x1 || p[1] <= b.y0 || p[1] >= b.y1 || p[2] <= b.z0 || p[2] >= b.z1) continue;
      const c = [[b.y1 - p[1], [0, 1, 0]], [p[0] - b.x0, [-1, 0, 0]], [b.x1 - p[0], [1, 0, 0]], [p[2] - b.z0, [0, 0, -1]], [b.z1 - p[2], [0, 0, 1]]];
      if (b.y0 > 0.5) c.push([p[1] - b.y0, [0, -1, 0]]);
      let m = c[0];
      for (const e of c) if (e[0] < m[0]) m = e;
      if (!best || m[0] > best.d) best = { n: m[1], d: m[0] };
    }
    return best;
  },

  // 真下の足場の高さ
  floorBelow(x, y, z, r = 0.3) {
    let best = this.ground(x, z);
    for (const b of this.query(x - r, best - 1, z - r, x + r, y + 0.1, z + r)) if (b.y1 <= y + 0.1 && b.y1 > best) best = b.y1;
    return best;
  },

  city(night) {
    const rnd = makeRng(night ? 90210 : 20261213), R = (a, b) => a + (b - a) * rnd(), pick = (a) => a[Math.floor(rnd() * a.length)];
    const add = this.add.bind(this), prop = (kind, x, y, z, s, yaw = 0) => this.spawns.push({ kind, x, y, z, s, yaw });
    const tops = {};

    const tree = (x, z) => {
      add(x, 0.2, z, 0.28, 3.2, 0.28, C.trunk);
      const s = R(1.5, 2.2);
      add(x, 2.9, z, s, s * 1.5, s, C.leaf, MAT.SOFT, false);
      add(x + R(-0.5, 0.5), 2.9 + s * 1.5, z + R(-0.5, 0.5), s * 0.62, s * 0.9, s * 0.62, C.leaf, MAT.SOFT, false);
    };

    const roofStuff = (x, y, z, hx, hz) => {
      const n = 1 + Math.floor(R(0, 3));
      for (let i = 0; i < n; i++) {
        const px = x + R(-0.6, 0.6) * hx, pz = z + R(-0.6, 0.6) * hz, t = rnd();
        if (t < 0.45) add(px, y, pz, R(0.8, 1.6), R(1, 1.7), R(0.8, 1.6), C.metal);
        else if (t < 0.65) { add(px, y, pz, 0.25, 2, 0.25, C.navy); add(px, y + 2, pz, 1.5, 2.6, 1.5, pick([C.teal, C.vermilion, C.white])); }
        else if (t < 0.8) add(px, y, pz, 0.13, R(7, 13), 0.13, C.vermilion);
        else for (let k = 0; k < 3; k++) prop('crate', px + k * 1.3, y, pz, R(0.4, 0.6));
      }
      if (rnd() < 0.3 && hx > 7) {
        const pz = z + (rnd() < 0.5 ? 1 : -1) * (hz - 0.8);
        add(x - hx * 0.45, y, pz, 0.2, 2, 0.2, C.navy); add(x + hx * 0.45, y, pz, 0.2, 2, 0.2, C.navy);
        add(x, y + 2, pz, hx * 0.7, R(4.5, 7), 0.35, pick([C.vermilion, C.yellow, C.teal]), MAT.SIGN);
      }
    };

    const tower = (x, z, hx, hz, h) => {
      const col = pick(WALLS);
      let y = 0, w = hx, d = hz;
      const tiers = h > 48 ? (rnd() < 0.5 ? 3 : 2) : 1;
      for (let t = 0; t < tiers; t++) {
        const th = t === tiers - 1 ? h - y : h * (t === 0 ? 0.5 : 0.28);
        add(x, y, z, w, th, d, col, MAT.BUILDING);
        y += th;
        if (t < tiers - 1) { w *= R(0.66, 0.82); d *= R(0.66, 0.82); }
      }
      roofStuff(x, y, z, w, d);
    };

    for (let i = -CITY; i <= CITY; i++) for (let k = -CITY; k <= CITY; k++) {
      const x = i * PITCH, z = k * PITCH, r = Math.hypot(i, k);
      add(x, 0, z, BLOCK, 0.2, BLOCK, C.walk);
      if (i === 0 && k === 0) continue;               // 中央広場
      if (i === 0 && k === -1) continue;              // シンボルタワー
      const tall = () => 14 + R(0, 34) + 70 * Math.exp(-r * r / 5) * rnd();
      const t = rnd();
      if (t < 0.14) {                                   // 公園
        for (let n = 0; n < 12; n++) tree(x + R(-18, 18), z + R(-18, 18));
        for (let n = 0; n < 5; n++) prop('crate', x + R(-15, 15), 0.2, z + R(-15, 15), R(0.4, 0.7));
      } else if (t < 0.42) {                            // 大きなビル
        const h = tall() + 8;
        tower(x, z, R(14, 18), R(14, 18), h);
        tops[i + ',' + k] = h;
      } else if (t < 0.68) {                            // 2棟並び
        const alongX = rnd() < 0.5;
        for (const s of [-1, 1]) alongX ? tower(x + s * 10.5, z, 7.5, R(12, 18), tall()) : tower(x, z + s * 10.5, R(12, 18), 7.5, tall());
      } else {                                          // 4棟
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(x + sx * 11, z + sz * 11, R(6, 8), R(6, 8), tall() * 0.8);
      }
      for (const s of [-1, 1]) if (rnd() < 0.7) tree(x + s * 20.3, z + R(-19, 19));
    }

    // 大きなビル同士をつなぐ空中通路
    for (let i = -CITY; i <= CITY; i++) for (let k = -CITY; k <= CITY; k++) {
      const a = tops[i + ',' + k];
      for (const [di, dk] of [[1, 0], [0, 1]]) {
        const b = tops[(i + di) + ',' + (k + dk)];
        if (!a || !b) continue;
        const y = Math.min(a, b) * 0.42;
        add((i + di / 2) * PITCH, y, (k + dk / 2) * PITCH, di ? 17 : 1.6, 0.9, dk ? 17 : 1.6, C.vermilion);
      }
    }

    // シンボルタワー（頂上 約215m）
    add(0, 0, -PITCH, 15, 68, 15, WALLS[5], MAT.BUILDING);
    add(0, 68, -PITCH, 11, 58, 11, WALLS[5], MAT.BUILDING);
    add(0, 126, -PITCH, 7, 48, 7, WALLS[5], MAT.BUILDING);
    add(0, 174, -PITCH, 4, 4, 4, C.vermilion);
    add(0, 178, -PITCH, 0.7, 36, 0.7, C.vermilion);
    add(0, 214, -PITCH, 2, 0.8, 2, C.yellow);

    // クレーン
    for (const [x, z, h, dir] of [[PITCH * 1.5, PITCH * 0.5, 74, 0], [-PITCH * 1.5, -PITCH * 1.5, 92, 1], [-PITCH * 2.5, PITCH * 1.5, 60, 0]]) {
      add(x, 0, z, 1, h, 1, C.yellow);
      add(x + (dir ? 0 : 12), h, z + (dir ? 12 : 0), dir ? 0.8 : 28, 1.4, dir ? 28 : 0.8, C.yellow);
      add(x - (dir ? 0 : 12), h - 2.5, z - (dir ? 12 : 0), 1.6, 2.5, 1.6, C.navy);
    }

    // 中央広場：木と、積んだ木箱
    for (const s of [-1, 1]) for (let n = 0; n < 4; n++) tree(s * 18, -15 + n * 10);
    for (let r = 0; r < 4; r++) for (let n = 0; n < 4 - r; n++) prop('crate', -8 + (n + r / 2) * 1.25, 0.2 + r * 1.2, -12, 0.6);
    for (let r = 0; r < 3; r++) for (let n = 0; n < 3; n++) prop('crate', 8 + n * 1.25, 0.2 + r * 1.2, -9, 0.6);

    // 路上の車
    for (let n = 0; n < 64; n++) {
      const road = (Math.floor(R(-CITY, CITY)) + 0.5) * PITCH, at = Math.round(R(-CITY, CITY)) * PITCH + R(-17, 17), side = (rnd() < 0.5 ? -1 : 1) * 4.6;
      const alongX = rnd() < 0.5, x = alongX ? at : road + side, z = alongX ? road + side : at;
      if (this.spawns.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      prop('car', x, 0, z, 1, alongX ? Math.PI / 2 : 0);
    }
    if (night) this.neon();
  },
};
