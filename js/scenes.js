'use strict';
// 場所ごとの地形と色。river は [中心の x, 曲がりの幅, 曲がりの細かさ, 半分の幅]、lake は [x, z, 半径]
const SCENES = {
  city: { name: '街', id: 0, sky: [[0.99, 0.90, 0.74], [0.62, 0.85, 0.90], [0.16, 0.55, 0.80]], lit: [1, 1, 1], shade: [0.56, 0.60, 0.80], fog: 620 },
  forest: { name: '森', id: 1, sky: [[0.90, 0.95, 0.78], [0.58, 0.85, 0.80], [0.16, 0.56, 0.70]], lit: [1, 1.01, 0.94], shade: [0.46, 0.60, 0.66], fog: 330, river: [46, 22, 0.021, 10], lake: [-96, -88, 30] },
  canyon: { name: '渓谷', id: 2, sky: [[1.0, 0.82, 0.55], [0.97, 0.63, 0.48], [0.40, 0.38, 0.64]], lit: [1.04, 0.96, 0.86], shade: [0.60, 0.46, 0.62], fog: 520, river: [38, 12, 0.028, 14], lake: [0, 0, 0] },
  night: { name: '夜の街', id: 3, sky: [[0.40, 0.28, 0.55], [0.17, 0.18, 0.42], [0.05, 0.06, 0.20]], lit: [0.50, 0.55, 0.82], shade: [0.30, 0.33, 0.58], fog: 560 },
  sky: { name: '空のコース', id: 4, sky: [[1.0, 0.90, 0.76], [0.66, 0.86, 0.95], [0.20, 0.50, 0.84]], lit: [1.02, 1, 0.96], shade: [0.58, 0.62, 0.84], fog: 420 },      // js/course.js
  bounce: { name: 'トランポリン', id: 5, sky: [[1.0, 0.88, 0.92], [0.74, 0.82, 1.0], [0.42, 0.46, 0.92]], lit: [1.03, 1, 1], shade: [0.66, 0.58, 0.86], fog: 560 },      // 床がぜんぶトランポリン
};
const ROUTE = ['city', 'forest', 'canyon', 'night', 'bounce'];    // 2レベルごとに、この順で移る。ボス戦の次のレベルだけは空のコース
MAT.ROCK = 6; MAT.FALL = 7;
const GRASS = [0.45, 0.70, 0.36], BARK = [0.46, 0.31, 0.23], PINE = [0.20, 0.50, 0.36], ROCKS = [[0.88, 0.50, 0.32], [0.82, 0.43, 0.29], [0.92, 0.59, 0.38]];

Object.assign(World, {
  scene: 'city', choice: '',
  // そのレベルの場所。メニューで選んだ場所があれば、それに固定
  skyAt: (n) => n > 5 && n % 5 === 1,
  sceneFor(n) { return this.choice === 'daily' || this.choice === 'spiral' ? 'sky' : SCENES[this.choice] ? this.choice : this.skyAt(n) ? 'sky' : ROUTE[Math.floor(n / 2) % ROUTE.length]; },

  load(name) {
    this.scene = name; this.broken = false; this.boxes = []; this.spawns = []; this.grid = new Map();
    if (name === 'space' || name === 'speeder') { if (Render.gl) Render.load(); return; }      // 宇宙と森の疾走は、専用の描き方をする（js/space.js、js/speeder.js）
    this.boxes.push({ x: 0, y: -1, z: 0, hx: 3000, hy: 1, hz: 3000, color: [0.5, 0.5, 0.55], mat: MAT.GROUND });
    if (name === 'forest') this.forest(); else if (name === 'canyon') this.canyon(); else if (name === 'sky') Course.build(); else if (name === 'bounce') this.bounce(); else this.city(name === 'night');
    if (Render.gl) Render.load();
  },

  riverX(z) { const r = SCENES[this.scene].river; return r[0] + r[1] * Math.sin(z * r[2]); },
  // 水の上か。m は岸からの余裕
  water(x, z, m = 0) {
    if (this.scene === 'sky') return false;              // 空のコースに水はない
    if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND) return true;
    const S = SCENES[this.scene], r = S.river;
    if (!r) return false;
    const k = r[1] * r[2] * Math.cos(z * r[2]);
    return Math.abs(x - this.riverX(z)) / Math.sqrt(1 + k * k) < r[3] + m || Math.hypot(x - S.lake[0], z - S.lake[1]) < S.lake[2] + m;
  },

  // なだらかに盛り上がった丘。乗り物でも駆け上がれる
  mound(x, z, r, n, color) { for (let i = 0; i < n; i++) this.add(x, 0, z, r * (1 - i / (n + 1)), 0.5 * (i + 1), r * (1 - i / (n + 1)) * 0.85, color, MAT.SOFT); },
  // 川にかかる木の橋
  bridge(z, y, w = 2.2) {
    const x = this.riverX(z), L = SCENES[this.scene].river[3] + 5;
    this.add(x, y, z, L, 0.5, w, C.wood);
    for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) this.add(x + i * L / 2.1, y + 0.5, z + s * (w - 0.12), 0.1, 1, 0.1, BARK);
    if (y > 1) for (const s of [-1, 1]) this.add(x + s * L * 0.94, 0, z, 0.5, y, w * 0.8, BARK);
  },

  // トランポリンの世界。床はどこでも跳ねる（js/player.js、敵は js/enemies.js）。浮かぶ足場と、しま模様の塔、跳ねる城
  bounce() {
    const rnd = makeRng(23), R = (a, b) => a + (b - a) * rnd(), add = this.add.bind(this), taken = [[0, 10, 26], [0, -80, 40]];
    const CANDY = [[0.98, 0.52, 0.68], [0.48, 0.76, 0.98], [0.99, 0.84, 0.36], [0.52, 0.88, 0.66], [0.74, 0.60, 0.96]], MATTE = [0.20, 0.22, 0.36];
    const col = () => CANDY[Math.floor(rnd() * CANDY.length)];
    const clear = (x, z, m) => taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + m);
    const pad = (x, y, z, s, c = col()) => { add(x, y, z, s, 0.8, s, c); add(x, y + 0.8, z, s - 0.7, 0.05, s - 0.7, MATTE, MAT.PLAIN, false); };      // 縁どりのあるトランポリンの足場
    // 正面の跳ねる城。段々に高くなり、てっぺんは 90m
    const cx = 0, cz = -80;
    for (let i = 0; i < 7; i++) { const s = 26 - i * 3.4, y = i * 13; add(cx, y, cz, s, 12, s, CANDY[i % 5]); add(cx, y + 12, cz, s - 1, 0.05, s - 1, MATTE, MAT.PLAIN, false); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(cx + a * s, y + 12, cz + b * s, 1.4, 3, 1.4, CANDY[(i + 2) % 5]); }
    add(cx, 91, cz, 0.6, 14, 0.6, C.white); add(cx + 3, 101, cz, 3, 2, 0.1, C.vermilion, MAT.PLAIN, false);
    // しま模様の塔。上に足場
    for (let n = 0, tries = 0; n < 14 && tries < 300; tries++) {
      const x = R(-250, 250), z = R(-250, 250), w = R(3, 6), h = R(22, 72);
      if (!clear(x, z, 14)) continue;
      n++; taken.push([x, z, 10]);
      const a = col(), b = C.white; for (let y = 0, k = 0; y < h; y += 4, k++) add(x, y, z, w, Math.min(4, h - y), w, k % 2 ? b : a);
      pad(x, h, z, w + 4, a);
    }
    // 空に浮かぶ足場。跳ねて登っていける
    for (let n = 0, tries = 0; n < 80 && tries < 600; tries++) {
      const x = R(-260, 260), z = R(-260, 260), y = R(10, 110), s = R(4, 10);
      if (!clear(x, z, s) || Math.abs(x) + Math.abs(z) < 30) continue;
      n++; pad(x, y, z, s);
    }
    // 隠れられる、やわらかいブロック
    for (let n = 0, tries = 0; n < 110 && tries < 900; tries++) {
      const x = R(-270, 270), z = R(-270, 270), s = R(1.5, 4.5);
      if (!clear(x, z, s + 2) || Math.hypot(x, z) < 22) continue;
      n++; add(x, 0, z, s, R(2, 7), s * R(0.7, 1.4), col(), MAT.SOFT);
    }
    // 大きな輪（くぐれる飾り）
    for (let n = 0; n < 7; n++) {
      const x = R(-200, 200), z = R(-200, 200), r = R(8, 13), y = r + R(4, 30), yaw = rnd() * 3.14, c = col();
      if (!clear(x, z, r)) continue;
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; add(x + Math.cos(yaw) * Math.cos(a) * r, y + Math.sin(a) * r - 0.6, z + Math.sin(yaw) * Math.cos(a) * r, 0.6, 1.2, 0.6, c, MAT.PLAIN, false); }
    }
    for (let i = 0; i < 10; i++) this.spawns.push({ kind: 'crate', x: R(-30, 30), y: 0, z: R(-40, -20), s: R(0.5, 0.8), yaw: R(0, 3) });
    // 赤いマットは 3 倍跳ねる。青いマットは跳ねずに止まれる休憩所
    for (let n = 0, tries = 0; n < 34 && tries < 400; tries++) {
      const x = (Math.floor(R(-15, 15)) + 0.5) * 16, z = (Math.floor(R(-15, 15)) + 0.5) * 16, red = n % 5 < 3;
      if (!clear(x, z, 8) || Math.hypot(x, z) < 20) continue;
      n++; taken.push([x, z, 10]);
      add(x, 0, z, 7.6, 0.3, 7.6, red ? [0.98, 0.42, 0.40] : [0.55, 0.80, 1.0]).spring = red ? 'red' : 'blue';
      add(x, 0.3, z, 6.2, 0.04, 6.2, red ? [0.75, 0.10, 0.18] : [0.16, 0.36, 0.78], MAT.PLAIN, false);
    }
    Extras.build(rnd);
  },

  forest() {
    const rnd = makeRng(41), R = (a, b) => a + (b - a) * rnd(), add = this.add.bind(this), taken = [];
    const clear = (x, z, m) => Math.hypot(x, z) > 25 + m && !this.water(x, z, m + 2) && Math.abs(z - 22 * Math.sin(x * 0.02)) > 5 + m && taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + m);
    const green = (k) => { const c = k ? PINE : C.leaf, d = R(0.85, 1.15); return c.map((x) => x * d); };

    // 正面の世界樹（頂上 約130m）。枝の足場をつたって登れる
    const T = [0, -PITCH]; taken.push([...T, 17]);
    add(T[0], 0, T[1], 7, 118, 7, BARK, MAT.SOFT);
    for (const [x, z] of [[9, 3], [-9, -3], [3, -9], [-3, 9]]) add(T[0] + x, 0, T[1] + z, Math.abs(x) > 5 ? 3.5 : 2, 4, Math.abs(z) > 5 ? 3.5 : 2, BARK, MAT.SOFT);
    for (let i = 0; i < 14; i++) { const a = i * 1.57, y = 12 + i * 7.4; add(T[0] + Math.cos(a) * 12, y, T[1] + Math.sin(a) * 12, 5.5, 1, 5.5, i % 2 ? GRASS : C.leaf, MAT.SOFT); }
    for (const [x, y, z, s] of [[0, 112, 0, 22], [13, 106, 10, 13], [-14, 108, -7, 14], [4, 126, -5, 14], [-10, 104, 14, 12]]) add(T[0] + x, y, T[1] + z, s, s * 0.75, s, green(0), MAT.SOFT, y > 110);

    // 巨木。上に足場がある
    for (let n = 0, tries = 0; n < 16 && tries < 300; tries++) {
      const x = R(-235, 235), z = R(-235, 235), h = R(30, 62), w = R(1.8, 3);
      if (!clear(x, z, 12)) continue;
      n++; taken.push([x, z, 9]);
      add(x, 0, z, w, h, w, BARK, MAT.SOFT);
      add(x, h * 0.45, z, w + 4, 0.8, w + 4, C.wood);
      add(x, h - 4, z, w * 3.6, w * 3, w * 3.6, green(0), MAT.SOFT); add(x + 1, h - 4 + w * 3, z, w * 2.2, w * 2, w * 2.2, green(0), MAT.SOFT, false);
    }
    for (let n = 0, tries = 0; n < 12 && tries < 200; tries++) {   // 丘
      const x = R(-220, 220), z = R(-220, 220), r = R(9, 15);
      if (!clear(x, z, r)) continue;
      n++; taken.push([x, z, r * 0.7]); this.mound(x, z, r, 4, GRASS);
    }
    for (let i = -15; i <= 15; i++) for (let k = -15; k <= 15; k++) {   // 木立
      const x = i * 16 + R(-5.5, 5.5), z = k * 16 + R(-5.5, 5.5);
      if (rnd() < 0.12 || !clear(x, z, 2)) continue;
      const t = rnd();
      if (t < 0.55) {                                     // 針葉樹
        const h = R(11, 22), w = R(2.4, 3.6), c = green(1);
        add(x, 0, z, 0.45, h * 0.7, 0.45, BARK);
        for (let j = 0; j < 3; j++) add(x, h * (0.26 + j * 0.23), z, w * (1 - j * 0.27), h * 0.25, w * (1 - j * 0.27), c, MAT.SOFT, false);
      } else if (t < 0.9) {                                // 広葉樹
        const h = R(5, 9), s = R(2.6, 4), c = green(0);
        add(x, 0, z, 0.5, h, 0.5, BARK);
        add(x, h - 1, z, s, s * 1.4, s, c, MAT.SOFT, false); add(x + R(-1, 1), h - 1 + s * 1.4, z + R(-1, 1), s * 0.62, s * 0.9, s * 0.62, c, MAT.SOFT, false);
      } else if (t < 0.96) { const s = R(1, 2.2); add(x, 0, z, s, s * 1.2, s * 0.9, C.metal, MAT.SOFT); } else this.spawns.push({ kind: 'crate', x, y: 0, z, s: R(0.5, 0.8), yaw: R(0, 3) });
      if (rnd() < 0.3) { const a = R(0, 6.28), s = R(0.25, 0.5); add(x + Math.cos(a) * 3, 0, z + Math.sin(a) * 3, 0.12, s * 1.6, 0.12, C.white, MAT.SOFT, false); add(x + Math.cos(a) * 3, s * 1.6, z + Math.sin(a) * 3, s, s * 0.8, s, C.vermilion, MAT.SOFT, false); }   // きのこ
    }
    for (const z of [-150, 16, 120]) this.bridge(z, 0.1, 3);
    for (let r = 0; r < 3; r++) for (let n = 0; n < 3 - r; n++) this.spawns.push({ kind: 'crate', x: -9 + (n + r / 2) * 1.3, y: r * 1.2, z: -12, s: 0.6, yaw: 0 });
  },

  canyon() {
    const rnd = makeRng(77), R = (a, b) => a + (b - a) * rnd(), add = this.add.bind(this), pick = () => ROCKS[Math.floor(rnd() * 3)];
    const mesa = (x, z, hx, hz, h) => {
      const col = pick(), n = h > 45 ? 3 : 2; let y = 0;
      for (let i = 0; i < n; i++) { const t = h / n * (i ? 1 : 1.15); add(x, y, z, hx, t, hz, col, MAT.ROCK); y += t; hx *= R(0.68, 0.85); hz *= R(0.68, 0.85); x += R(-2, 2); z += R(-2, 2); }
      return y;
    };
    // 正面の巨大なアーチ
    for (const s of [-1, 1]) { add(s * 21, 0, -PITCH, 7, 46, 9, ROCKS[0], MAT.ROCK); add(s * 17, 46, -PITCH, 8, 12, 8, ROCKS[0], MAT.ROCK); }
    add(0, 54, -PITCH, 27, 11, 8, ROCKS[2], MAT.ROCK); add(-4, 65, -PITCH, 14, 9, 6, ROCKS[0], MAT.ROCK); add(0, 74, -PITCH, 4, 34, 4, ROCKS[1], MAT.ROCK);

    for (let i = -CITY; i <= CITY; i++) for (let k = -CITY; k <= CITY; k++) {
      const x = i * PITCH + R(-5, 5), z = k * PITCH + R(-5, 5);
      if ((i === 0 && (k === 0 || k === -1))) continue;
      const t = rnd(), room = !this.water(x, z, 17);
      if (t < 0.6 && room) {
        const w = R(10, 17), h = R(16, 46) + 46 * rnd() * rnd(); mesa(x, z, w, R(10, 17), h);
      } else if (t < 0.85) {                              // 岩の柱
        for (let n = 0; n < 5; n++) { const px = x + R(-19, 19), pz = z + R(-19, 19), w = R(1.6, 3.4); if (!this.water(px, pz, 6)) { const h = R(8, 34); add(px, 0, pz, w, h, w, pick(), MAT.ROCK); add(px, h, pz, w * 1.45, R(1.5, 3), w * 1.45, ROCKS[1], MAT.ROCK); } }
      } else if (!this.water(x, z, 16)) this.mound(x, z, R(11, 15), 5, [0.93, 0.70, 0.45]);
      for (let n = 0; n < 4; n++) {                       // サボテンと岩
        const s = rnd() < 0.5 ? -1 : 1, e = R(22, 28) * s, px = x + (n % 2 ? e : R(-26, 26)), pz = z + (n % 2 ? R(-26, 26) : e);
        if (this.water(px, pz, 3) || Math.hypot(px, pz) < 24 || this.query(px - 2, 0.5, pz - 2, px + 2, 5, pz + 2).length) continue;
        if (rnd() < 0.6) { const h = R(3, 5.5), g = [0.28, 0.56, 0.38]; add(px, 0, pz, 0.4, h, 0.4, g, MAT.SOFT); for (const d of [-1, 1]) { const y = h * R(0.35, 0.6); add(px + d * 0.8, y, pz, 0.5, 0.5, 0.28, g, MAT.SOFT, false); add(px + d * 1.1, y, pz, 0.28, h * 0.35, 0.28, g, MAT.SOFT, false); } }
        else if (rnd() < 0.5) this.spawns.push({ kind: 'crate', x: px, y: 0, z: pz, s: R(0.5, 0.8), yaw: R(0, 3) });
        else { const r = R(0.8, 1.8); add(px, 0, pz, r, r * 1.3, r, pick(), MAT.ROCK); }
      }
    }
    // 川をまたぐ高い橋と、滝の落ちる岩
    for (const [z, y] of [[-118, 18], [24, 0.1], [92, 26], [176, 14]]) this.bridge(z, y, 2.4);
    for (const z of [-200, 140]) {
      const x = this.riverX(z) + 26; add(x, 0, z, 9, 52, 13, ROCKS[0], MAT.ROCK); add(x + 4, 52, z, 7, 8, 12, ROCKS[2], MAT.ROCK);
      add(x - 9.3, 0, z, 0.5, 52, 5, [0.6, 0.9, 0.96], MAT.FALL, false); add(x - 4, 52, z, 5.8, 0.4, 5, [0.6, 0.9, 0.96], MAT.FALL, false);
    }
    for (let r = 0; r < 3; r++) for (let n = 0; n < 3; n++) this.spawns.push({ kind: 'crate', x: 8 + n * 1.25, y: r * 1.2, z: -9, s: 0.6, yaw: 0 });
  },

  // 夜の街の看板。ビルの壁で光る
  neon() {
    const rnd = makeRng(5), cols = [[1, 0.30, 0.55], [0.25, 0.90, 1], [1, 0.80, 0.25], [0.60, 0.45, 1], [0.35, 1, 0.65]];
    for (const b of this.boxes.slice()) {
      if (b.mat !== MAT.BUILDING || b.y0 > 0 || rnd() < 0.35) continue;
      const c = cols[Math.floor(rnd() * 5)], h = Math.min(b.y1 * 0.5, 7 + rnd() * 9), y = 4 + rnd() * Math.max(1, b.y1 - h - 6), s = rnd() < 0.5 ? -1 : 1;
      if (rnd() < 0.5) { this.add(b.x + (rnd() - 0.5) * b.hx, y, b.z + s * (b.hz + 0.7), 0.16, h, 0.7, c, MAT.FLAT, false); } else this.add(b.x + s * (b.hx + 0.7), y, b.z + (rnd() - 0.5) * b.hz, 0.7, h, 0.16, c, MAT.FLAT, false);
      if (rnd() < 0.4) for (const k of [-1, 1]) { this.add(b.x, b.y1 - 0.5, b.z + k * (b.hz + 0.05), b.hx, 0.4, 0.06, c, MAT.FLAT, false); this.add(b.x + k * (b.hx + 0.05), b.y1 - 0.5, b.z, 0.06, 0.4, b.hz, c, MAT.FLAT, false); }
    }
  },
});
