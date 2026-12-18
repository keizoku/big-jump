'use strict';
// 空のコース。空に浮かぶ長い丸太を跳び降りながら敵から逃げ、あちこちにあるドアのどれかに飛び込めば次へ進む。
// 敵に触られたら、その場で終わり。戦う道具はなく、逃げるだけ。
// 地面はなく、空はどこまでも続く。どこへ跳んでも、落ちた先には必ず丸太がある（足りなければ、その場に現れて受け止める）
const COURSE = {
  push: 8, up: 7,                 // 殴られた時に飛ばされる強さ
  depth: 260, more: 14,           // ゴールまでの深さ m（レベルごとに more ずつ深くなる）。大穴の分は別
  hole: 620,                      // コースの途中の大穴の深さ m。飛び込むと 9 秒ほど落ちる
  wait: 1.9, most: 2.4, far: 55, farthest: 80,      // 落ち始めて wait 秒（または far m）たっても丸太に届きそうになければ白い床を出す。most 秒（または farthest m）で必ず出す
  ahead: 0.7,                     // その丸太は、何秒先に着く所に出すか
  chase: 70,
  magnet: 11,                     // コインを吸い寄せる距離 m
  pad: 5,                         // ドアの足場の大きさ（半分の幅 m）。乗れば入れる
  apeLeap: 32,                    // ゴリラが跳びかかってくる距離 m
};
const DOOR = [1.0, 0.86, 0.36], DOOR_IN = [0.55, 0.92, 1.0];      // ドアの枠と、光る扉
const FLOOR = [0.97, 0.97, 0.94], FLOOR_RIM = [0.62, 0.78, 0.92];      // 落ちた時に現れる白い床
const PAD = [0.80, 0.93, 1.0], PAD_GOLD = [1.0, 0.90, 0.55];      // ドアの前の広い足場
const COIN = [1.0, 0.80, 0.18], HOOP = [1.0, 0.36, 0.58], GOLD = [1.0, 0.70, 0.10], GOLD_IN = [1.0, 0.94, 0.55], CRACK = [0.86, 0.76, 0.60];      // コイン、輪、金のドア、崩れる丸太
const APE = [0.24, 0.22, 0.27], APE_FACE = [0.56, 0.48, 0.50];      // ゴリラ
const WOOD = [[0.66, 0.45, 0.28], [0.58, 0.39, 0.25], [0.72, 0.52, 0.32]], RING = [0.95, 0.80, 0.55], MOSS = [0.50, 0.68, 0.36];

const Course = {
  logs: [], goalY: 0, score: 0, coins: [], rings: [], falling: [], shaking: [], wind: [], airT: 0, growlT: 0, recT: 0, rec: '', head: 0, rush: 0, lastY: 0, wolfNear: null, drumT: 0, packs: [], calm: 0, time: 0, done: false, plog: null, netT: 0, nets: 0, freeT: 0, fromY: 0,

  on: () => World.scene === 'sky',
  // コースの難しさ。「おまかせ」の途中に挟まる時は、やさしめにする（レベル6で2、11で4…）
  // 今日のコース：日付で決まるので、その日はみんな同じコースになる
  daily: () => World.choice === 'daily',
  day() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); },
  seed(a, b) { return Level.n * a + b + (this.daily() ? this.day() * 7 : 0); },
  get n() { return World.choice === 'sky' || World.choice === 'spiral' || this.daily() ? Level.n : Math.max(1, Math.floor(Level.n / 5) * 2); },

  // ---- 丸太 ----
  // 上面の高さ y、x 向き(ax=0) か z 向き(ax=1) で、長さの半分 L
  log(x, y, z, ax, L, w = 0.9, color = WOOD[0], tag = '') {
    // 断面が八角形に見えるように、細くて高い芯と、太くて低い胴を重ねる。上に立てるのは芯の上
    const n0 = World.boxes.length, h = 1.7 * w, top = w * 0.68, X = (a) => ax ? a : L, Z = (a) => ax ? L : a, dark = color.map((c) => c * 0.86);
    const b = World.add(x, y - h, z, X(top), h, Z(top), color, MAT.SOFT);
    World.add(x, y - h * 0.84, z, X(w), h * 0.68, Z(w), dark, MAT.SOFT, false);
    for (const s of [-1, 1]) {                          // 切り口の年輪と、樹皮の帯
      const ex = ax ? 0 : s * (L + 0.02), ez = ax ? s * (L + 0.02) : 0, bx = ax ? 0 : s * L * 0.45, bz = ax ? s * L * 0.45 : 0;
      World.add(x + ex, y - h * 0.86, z + ez, ax ? w * 0.9 : 0.05, h * 0.72, ax ? 0.05 : w * 0.9, RING, MAT.FLAT, false);
      World.add(x + bx, y - h - 0.03, z + bz, ax ? top + 0.03 : 0.22, h + 0.06, ax ? 0.22 : top + 0.03, WOOD[1], MAT.SOFT, false);
      World.add(x + bx, y - h * 0.86, z + bz, ax ? w + 0.03 : 0.22, h * 0.72, ax ? 0.22 : w + 0.03, WOOD[1], MAT.SOFT, false);
    }
    const g = { b, x, y, z, ax, L, w: top, tag, boxes: World.boxes.slice(n0), crumble: color === CRACK }; this.logs.push(g); return g;
  },
  // 丸太の上で、点にいちばん近い所（端と縁から m 内側）
  onLog(g, x, z, m = 0.4) { return g.ax ? [clamp(x, g.x - g.w + m, g.x + g.w - m), clamp(z, g.z - g.L + m, g.z + g.L - m)] : [clamp(x, g.x - g.L + m, g.x + g.L - m), clamp(z, g.z - g.w + m, g.z + g.w - m)]; },
  under(x, y, z) {
    const on = (g) => Math.abs(y - g.y) < 0.35 && Math.abs(x - g.x) <= (g.ax ? g.w : g.L) + 0.3 && Math.abs(z - g.z) <= (g.ax ? g.L : g.w) + 0.3;
    const g = this.logs.find(on);
    if (g && g.tag === 'stair') { const b = this.logs.find((o) => o.tag === 'balcony' && on(o)); if (b) return b; }      // らせん階段：段と踊り場が重なる所では、踊り場（ドア）を先に
    return g;
  },

  build() {
    if (Spiral.on()) { Spiral.build(); return; }      // らせん階段のモード
    const n = this.n, rnd = makeRng(this.seed(97, 5)), R = (a, b) => a + (b - a) * rnd(), wood = () => WOOD[Math.floor(rnd() * 3)];
    World.boxes.length = 0; this.logs = []; this.nets = 0;      // 地面はない
    const D = COURSE.depth + Math.min(140, n * COURSE.more), goal = 1200, top = goal + D + COURSE.hole, path = [];
    this.goalY = goal;
    // スタートの筏
    for (let i = -3; i <= 3; i++) this.log(i * 1.5, top, 0, 1, 6, 0.95, wood(), 'start');
    // 丸太の道。少しずつ下りながら、向きを変えて進む
    let x = 0, y = top, z = -9, a = 0, ax = 0;
    this.hole = null;
    while (y > goal + 7) {
      a += R(-0.8, 0.8); a = clamp(a, -1.1, 1.1); const d = R(7, 11);
      if (!this.hole && y < goal + D / 2 + COURSE.hole) {      // 道の途中で、大穴に飛び込む
        this.edge = path[path.length - 1]; this.hole = { hi: y, lo: y - COURSE.hole, x, z }; y -= COURSE.hole; x += R(-5, 5); z -= 6; ax = 1 - ax;
        path.push(this.log(x, y, z, ax, 13, 1.15, wood(), 'path')); continue;
      }
      x += Math.sin(a) * d; z -= Math.cos(a) * d; y -= R(3.5, 6.5); ax = 1 - ax;
      x = clamp(x, -45, 45);
      path.push(this.log(x, y, z, ax, R(7, 13), R(0.95, 1.15), path.length > 5 && rnd() < 0.1 ? CRACK : wood(), 'path'));
    }
    // ゴールの筏と旗
    const gz = z - 16; this.raft = [x, goal, gz];
    for (let i = -5; i <= 5; i++) this.log(x + i * 1.6, goal, gz, 1, 9, 1, wood(), 'goal');
    // まわりにも丸太が浮かんでいる。ゴールより下にも、ずっと続く
    const at = (h) => path.reduce((b, g) => Math.abs(g.y - h) < Math.abs(b.y - h) ? g : b, path[0]);
    const H = this.hole;
    for (let h = top + 12; h > goal - 160; h -= 4.2) {
      if (h < H.hi - 8 && h > H.lo + 6) continue;      // 大穴の中には丸太がない
      const c = h < goal ? this.raft : at(h);
      for (let k = 0; k < 2; k++) {
        const px = c[0] ?? c.x, pz = c[2] ?? c.z, r = R(9, 46), t = R(0, Math.PI * 2), lx = px + Math.cos(t) * r, lz = pz + Math.sin(t) * r;
        if (Math.abs(h - goal) < 3 && Math.hypot(lx - x, lz - gz) < 16) continue;
        const g = this.log(lx, h, lz, rnd() < 0.5 ? 1 : 0, R(5, 12), R(0.9, 1.1), rnd() < 0.14 ? CRACK : rnd() < 0.15 ? MOSS : wood());
        if (rnd() < 0.2) World.add(g.x, g.y, g.z, 0.5, 0.4, 0.5, MOSS, MAT.SOFT, false);      // 苔のかたまり
      }
    }
    for (let h = H.hi - 30; h > H.lo + 30; h -= 14) {   // 大穴の中には、突き抜ける雲
      const t = R(0, Math.PI * 2), r = R(6, 70), cx = H.x + Math.cos(t) * r, cz = H.z + Math.sin(t) * r, w = R(7, 20);
      World.add(cx, h, cz, w, R(1.5, 3), w * 0.7, C.white, MAT.SOFT, false); World.add(cx + R(-4, 4), h + 1.5, cz + R(-3, 3), w * 0.6, R(2, 3.5), w * 0.45, C.white, MAT.SOFT, false);
    }
    for (let i = 0; i < 160; i++) {                     // 雲。上にも下にも
      const cy = R(goal - 220, top + 90), c = cy < goal ? { x: this.raft[0], z: this.raft[2] } : at(cy), t = R(0, Math.PI * 2), r = R(75, 280), cx = c.x + Math.cos(t) * r, cz = c.z + Math.sin(t) * r, w = R(6, 18);      // 道からは離す
      World.add(cx, cy, cz, w, R(1.5, 3.5), w * 0.6, C.white, MAT.SOFT, false); World.add(cx + R(-4, 4), cy + 1.5, cz + R(-3, 3), w * 0.55, R(2, 4), w * 0.4, C.white, MAT.SOFT, false);
    }
    this.top = top; this.path = path;
    this.deep = { y: goal - 165, done: new Set(), t: 0, cells: [] };      // ここから下は、落ちていくにつれて足していく
    // ドア。道の丸太、まわりの丸太、大穴の底、いちばん下の筏に、いくつもある
    this.doors = [];
    const free = this.logs.filter((g) => !g.tag && g.L > 6), pick = (l) => l.splice(Math.floor(rnd() * l.length), 1)[0];
    for (let i = 8; i < path.length; i += 3 + Math.floor(rnd() * 3)) if (path[i] !== this.edge && path[i].y < top - 120) this.door(path[i], R(-0.4, 0.4));      // 道の上には、数本ごとに（スタートのすぐ下にはない）
    this.door(path.find((g) => g.y < H.lo + 1), 0.45);
    const ups = free.filter((g) => g.y < top - 130 && (g.y > H.hi || g.y < H.lo) && g.y > goal), lows = free.filter((g) => g.y < goal - 20);
    for (let i = 0; i < 10 && ups.length; i++) this.door(pick(ups), R(-0.5, 0.5));
    this.door(this.logs.find((g) => g.tag === 'goal' && Math.abs(g.x - x) < 0.5) || this.logs.find((g) => g.tag === 'goal'), 0);
    for (let i = 0; i < 3 && lows.length; i++) this.door(pick(lows), 0);      // いちばん下より下にも
    // 金のドアは、道から遠い、行きにくい丸太に 2 つ
    const away = (g) => Math.min(...path.map((p) => Math.hypot(p.x - g.x, p.z - g.z) + Math.abs(p.y - g.y) * 0.5));
    const golds = free.filter((g) => !g.crumble && g.y > goal + 20 && g.y < top - 150 && (g.y > H.hi || g.y < H.lo) && !this.doors.some((d) => d.g === g)).map((g) => [g, away(g)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
    for (let i = 0; i < 2 && golds.length; i++) this.door(golds.splice(Math.floor(rnd() * golds.length), 1)[0][0], 0, true);
    // コイン。道の丸太から次の丸太へ、空中に並ぶ。まわりの丸太の横にも、縦に並ぶ
    this.coins = []; this.rings = [];
    const coin = (x, y, z) => this.coins.push({ x, y, z });
    for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; if (a === this.edge || rnd() < 0.3) continue; for (const k of [0.3, 0.5, 0.7]) coin(lerp(a.x, b.x, k), lerp(a.y, b.y, k) + 1.4 + Math.sin(k * Math.PI) * 1.5, lerp(a.z, b.z, k)); }
    for (const g of free) if (rnd() < 0.18) for (let c = 0; c < 4; c++) coin(g.x + (g.ax ? 0 : g.L + 2), g.y - 2 - c * 2.2, g.z + (g.ax ? g.L + 2 : 0));
    // 大穴には、くぐる輪が 6 つ。輪のまわりにはコインがらせんに並ぶ
    const after = path.find((g) => g.y < H.lo + 1) || path[path.length - 1], line = (y) => { const k = clamp((H.hi - y) / (H.hi - H.lo), 0, 1); return [lerp(H.x, after.x, k), lerp(H.z, after.z, k)]; };
    for (let i = 0; i < 6; i++) { const y = H.hi - 70 - i * (H.hi - H.lo - 150) / 5, [cx, cz] = line(y), t = R(0, Math.PI * 2); this.rings.push({ x: cx + Math.cos(t) * 4, y, z: cz + Math.sin(t) * 4, r: 3.6 }); }
    for (let y = H.hi - 30; y > H.lo + 40; y -= 6) { const [cx, cz] = line(y); coin(cx + Math.cos(y * 0.08) * 5, y, cz + Math.sin(y * 0.08) * 5); }
  },
  // ゴールより下は、空を 30m 四方・高さ 14m の升に分けて、近づいた升に丸太を 1 本ずつ置いていく。
  // どこへ流れていっても、まわりには丸太がある。ときどき、その丸太にドアも
  deepen(P) {
    const D = this.deep, S = 30, Hh = 14, ci = Math.floor(P.p[0] / S), ck = Math.floor(P.p[2] / S), top = Math.floor((Math.min(P.p[1] + 20, D.y)) / Hh);
    let made = 0;
    for (let j = top; j > (P.p[1] - 130) / Hh; j--) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const key = (ci + a) + ',' + (ck + b) + ',' + j;
      if (D.done.has(key)) continue; D.done.add(key); made++; const n0 = World.boxes.length;
      let h = ((ci + a) * 73856093 ^ (ck + b) * 19349663 ^ j * 83492791 ^ this.seed(13, 3) * 2654435761) >>> 0; const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
      const g = this.log((ci + a + 0.15 + r() * 0.7) * S, (j + r() * 0.8) * Hh, (ck + b + 0.15 + r() * 0.7) * S, r() < 0.5 ? 1 : 0, 5 + r() * 7, 0.9 + r() * 0.2, r() < 0.12 ? CRACK : r() < 0.15 ? MOSS : WOOD[Math.floor(r() * 3)]);
      if (r() < 0.06) this.door(g, 0, r() < 0.25);
      if (r() < 0.2) for (let c = 0; c < 4; c++) this.coins.push({ x: g.x + (g.ax ? 0 : g.L + 2), y: g.y - 2 - c * 2.2, z: g.z + (g.ax ? g.L + 2 : 0) });
      if (!g.crumble && r() < 0.08 && Enemies.list.filter((e) => e.kind === 'gorilla').length < 6) this.foe('gorilla', g, r() - 0.5);
      D.cells.push({ y: g.y, g, boxes: World.boxes.slice(n0) });
    }
    // ずっと上に置いてきた升は片付ける（もう戻れないので）
    const old = D.cells.filter((c) => c.y > P.p[1] + 260);
    if (old.length) {
      const gone = new Set(old.flatMap((c) => c.boxes)), logs = new Set(old.map((c) => c.g));
      this.unbox(gone); logs.forEach((g) => g.gone = true); this.coins = this.coins.filter((c) => c.y < P.p[1] + 260); Enemies.list = Enemies.list.filter((e) => !logs.has(e.log) && !(e.log && logs.has(e.log.parent)) && !(e.arc && logs.has(e.arc.to) && e.state === 'hop')); this.logs = this.logs.filter((g) => !logs.has(g) && !logs.has(g.parent)); this.doors = this.doors.filter((d) => !logs.has(d.g));
      D.cells = D.cells.filter((c) => c.y <= P.p[1] + 260); made++;
    }
    if (made) Render.load();
  },
  // 箱を、見た目からも当たり判定からも取り除く
  unbox(gone) {
    const S = World.CELL;
    for (const b of gone) if (b.solid) for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++) for (let k = Math.floor(b.z0 / S); k <= Math.floor(b.z1 / S); k++) { const c = World.grid.get(i * 4096 + k), m = c ? c.indexOf(b) : -1; if (m >= 0) c.splice(m, 1); }
    World.boxes = World.boxes.filter((b) => !gone.has(b));
  },
  // 丸太 g の上、長さの k 割の所にドアを立てる。丸太に沿って歩けば通り抜けられる向き
  door(g, k, gold = false, pad = true) {
    if (!g || g.crumble || this.doors.some((d) => d.g === g)) return;
    const FR = gold ? GOLD : DOOR, IN = gold ? GOLD_IN : DOOR_IN;
    const along = k * (g.L - 2), x = g.x + (g.ax ? 0 : along), z = g.z + (g.ax ? along : 0), w = Math.min(g.w, 1.6) + 0.25, X = (a, b) => g.ax ? a : b, Z = (a, b) => g.ax ? b : a;
    for (const s of [-1, 1]) World.add(x + X(s * w, 0), g.y, z + Z(s * w, 0), X(0.16, 0.16), 3, Z(0.16, 0.16), FR, MAT.PLAIN, false);
    World.add(x, g.y + 3, z, X(w + 0.2, 0.2), 0.35, Z(w + 0.2, 0.2), FR, MAT.PLAIN, false);
    World.add(x, g.y, z, X(w - 0.12, 0.04), 2.95, Z(w - 0.12, 0.04), IN, MAT.FLAT, false);
    World.add(x, g.y + 3.6, z, gold ? 0.22 : 0.12, gold ? 70 : 45, gold ? 0.22 : 0.12, FR, MAT.FLAT, false);      // 遠くからも見える光の柱。金のドアは太く高い
    const S = COURSE.pad;
    if (pad) { const b = World.add(x, g.y - 0.5, z, S, 0.5, S, gold ? PAD_GOLD : PAD, MAT.PLAIN);      // 乗りやすいように、ドアの足元に広い足場
    World.add(x, g.y - 0.8, z, S - 0.4, 0.3, S - 0.4, gold ? GOLD : DOOR, MAT.PLAIN, false);
    this.logs.push({ b, x, y: g.y, z, ax: 0, L: S, w: S, tag: 'pad', parent: g, boxes: [] }); }
    this.doors.push({ g, x, y: g.y, z, w, gold });
  },
  // 今の速さのまま落ちたら着く場所。丸太かドアの足場に着くなら、その場所と、ドアかどうか
  landing(P) {
    const p = P.p.slice(), v = P.v.slice(), dt = 1 / 20, top = p[1] - P.hh, path = [];
    const cand = this.logs.filter((g) => g.y < top + 0.2 && g.y > top - 700 && Math.abs(g.x - p[0]) < (Spiral.on() ? 70 : 300) && Math.abs(g.z - p[2]) < (Spiral.on() ? 70 : 300) && !g.gone);
    for (let t = 0; t < 14; t += dt) {
      const was = p[1] - P.hh, d = 1 - TUNE.drag * V.len(v) * dt;
      v[0] *= d; v[2] *= d; v[1] = v[1] * d - GRAVITY * dt;
      for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
      const feet = p[1] - P.hh; if (Math.round(t / dt) % 3 === 2) path.push(p.slice());
      let hit = null;
      for (const g of cand) if (g.y <= was + 0.05 && g.y > feet - 0.05 && Math.abs(p[0] - g.x) <= (g.ax ? g.w : g.L) + 0.3 && Math.abs(p[2] - g.z) <= (g.ax ? g.L : g.w) + 0.3 && (!hit || g.y > hit.y)) hit = g;
      if (hit) {
        const door = hit.tag === 'pad' ? this.doors.find((d) => d.g === hit.parent) : null;
        return { p: [p[0], hit.y, p[2]], g: hit, door, t, path };
      }
    }
    return null;
  },
  // いちばん近いドアまでの距離
  left() { const d = this.near(), P = Player; return d ? Math.hypot(d.x - P.p[0], d.y - P.p[1] + P.hh, d.z - P.p[2]) : 0; },
  // 行きやすいドア。上にあるドアは登りにくいので、遠いものとして選ぶ
  near() {
    const P = Player, feet = P.p[1] - P.hh; let best = null, m = 1e9;
    for (const d of this.doors) { const c = Math.hypot(d.x - P.p[0], d.z - P.p[2]) + Math.max(0, d.y - feet) * 4 + Math.max(0, feet - d.y) * 0.4; if (c < m) { m = c; best = d; } }
    return best;
  },

  // ---- はじめる ----
  begin() {
    const P = Player, n = this.n;
    Extras.startGhost();
    Object.assign(this, { calm: 1.5, done: false, time: 0, plog: null, netT: 0, freeT: 0, net: null, got: false, hunt: 0, score: 0, falling: [], shaking: [], airT: 0, growlT: 0, lastY: this.top + P.hh, ringN: 0, coinN: 0, wolfNear: null });
    for (const c of this.coins) { c.got = false; c.fly = undefined; } for (const g of this.rings) g.got = false;
    const best = +store.get(this.key(), 0); this.rec = best ? `このレベルのベスト <b>${best.toFixed(1)}</b>秒` : ''; this.recT = best ? 4 : 0;
    const head = this.head; this.head = 0;      // 前のレベルで輪を全部くぐったら、狼が遅れて来る
    P.p = [0, this.top + P.hh, 3.5]; P.was = P.p.slice(); P.v = [0, 0, 0]; P.yaw = 0; P.pitch = -0.3; P.grounded = true; P.fallFrom = P.p[1];
    Ride.kind = null; Enemies.list = [];
    if (Spiral.on()) { this.packs = []; this.hunt = 0; Spiral.begin(); return; }
    // 狼は上から追ってくる。最初の群れはスタートの筏から
    this.packs = [{ n: Math.min(4, 2 + (n >> 1)), wait: 7 + head, from: 'start' }, { n: Math.min(5, 2 + (n >> 1)), wait: 24 - n + head, from: 'above' }, { n: Math.min(5, 3 + (n >> 1)), wait: 44 - n * 2 + head, from: 'above' }];
    this.hunt = head;
    // 道の丸太の番人と、空を飛ぶロボ
    const rnd = makeRng(this.seed(31, 9));
    let apes = 0; const most = 6 + n;      // ゴリラは多すぎないように
    const ape = (g) => { if (apes < most) { apes++; this.foe('gorilla', g, rnd() - 0.5); } };
    this.path.forEach((g, i) => { if (i > 4 && rnd() < 0.16 + n * 0.045) { if (rnd() < 0.5) ape(g); else this.foe(n > 4 && rnd() < 0.3 ? 'big' : 'small', g, rnd() - 0.5); } });
    // ゴリラは、まわりの丸太でも待ちかまえる
    for (const g of this.logs) if (!g.tag && g.L > 6 && g.y < this.top - 60 && !this.doors.some((d) => d.g === g) && rnd() < 0.012 + n * 0.003) ape(g);
    for (let i = 0; i < Math.min(4, 1 + (n >> 1)); i++) { const g = this.path[Math.floor((i + 0.6) / (1.2 + (n >> 1)) * this.path.length)]; const e = this.foe('fly', g, 0); e.p[1] += 6; e.cool = 1 + i; }
  },
  foe(kind, g, k) {
    const [x, z] = this.onLog(g, g.x + (g.ax ? 0 : k * g.L), g.z + (g.ax ? k * g.L : 0), 0.8);
    const e = Enemies.make(x, g.y, z, kind);
    Object.assign(e, { course: true, log: g, state: 'chase', yaw: Math.PI, cool: 0.5 + Math.random(), t: 0, hopT: 0.5 });
    if (kind === 'big') { e.s = 1.7; e.hp = e.max = 3; } else if (kind === 'gorilla') { e.hp = e.max = 2; e.cool = 1.5 + Math.random() * 2; } else e.hp = e.max = 1;
    Enemies.list.push(e); return e;
  },

  // 敵に触られた。その場で終わり
  caught(e) {
    if (this.done || Game.dead) return;
    Game.hp = 0; Game.dead = true; Game.deadT = 0; Sound.over(); Game.addShake(0.6); Game.sfx(e.kind === 'wolf' ? 'ガブッ!!' : e.kind === 'gorilla' ? 'ガシッ!! ウホッ!!' : 'つかまった!!', 1.8); this.got = true;
  },
  key() { return (this.daily() ? 'day' + this.day() + '-' : Spiral.on() ? 'spiral' : 'sky') + Level.n; },
  // ごほうび
  bonus(pts, text) { this.score += pts; Game.sfx(text, 1.4); Sound.good(); },
  goal(d) {
    const t = this.time, key = this.key(), best = +store.get(key, 0), top = !best || t < best;
    if (top) { store.set(key, t.toFixed(1)); Extras.saveGhost(); }
    Extras.rec = `${this.daily() ? '今日の空' : '空のコース'} LEVEL ${Level.n} を ${t.toFixed(1)} 秒でクリア！ ★${this.score}` + (top ? '（自己ベスト）' : '');
    this.rec = `記録 <b>${t.toFixed(1)}</b>秒　★<b>${this.score}</b>` + (top ? '　<em>自己ベスト！</em>' : `　ベスト ${best.toFixed(1)}秒`); this.recT = 4;
    if (d && d.gold) { Level.set(Level.n + 1); Game.sfx('金のドア!! 2レベル進む', 2); }
    this.done = true; Game.dust(Game.feet(), 40, 16, C.yellow); Game.sfx('セーフ!!', 2.2); Sound.levelUp(); Enemies.list = Enemies.list.filter((e) => !Enemies.alive(e)); this.packs = []; Level.winT = 1.6; },

  // ---- 毎フレーム（60Hz） ----
  step(dt) {
    const P = Player; this.time += dt; this.calm -= dt; this.netT -= dt;
    this.plog = P.grounded ? this.under(P.p[0], P.p[1] - P.hh, P.p[2]) : null;
    if (this.plog === this.edge) Level.tell('hole', '<b>大穴だ！</b>思い切って飛び込め。ずっと下に、丸太の道の続きがある');
    if (!this.done && !Game.dead && this.plog && this.plog.tag === 'balcony') { const d = this.doors.find((d) => d.g === this.plog); if (d) this.goal(d); }      // らせん階段：ドアのある踊り場に乗れば、入れる
    if (!this.done && !Game.dead && this.plog && this.plog.tag === 'pad') { const d = this.doors.find((d) => d.g === this.plog.parent); if (d) this.goal(d); }      // ドアの足場に乗れば、入れる
    if (!this.done && !Game.dead) for (const d of this.doors) {      // ドアをくぐったら、次へ
      const a = d.g.ax ? P.p[2] - d.z : P.p[0] - d.x, c = d.g.ax ? P.p[0] - d.x : P.p[2] - d.z, h = P.p[1] - P.hh - d.y;
      if (h > -0.3 && h < 2.4 && ((Math.abs(a) < 0.6 && Math.abs(c) < d.w) || Math.hypot(a, c) < 1.7)) { this.goal(d); break; }
    }
    if (!this.done && !Game.dead) for (const e of Enemies.list) {      // 敵に触られたら終わり
      if (!Enemies.alive(e) || e.state === 'gone' || e.state === 'drop') continue;      // 落ちてくる途中では、まだつかまらない
      const c = Enemies.center(e), r = 0.45 + 0.42 * e.s;
      if (Math.hypot(c[0] - P.p[0], c[2] - P.p[2]) < r && Math.abs(c[1] - P.p[1]) < 0.9 + 0.5 * e.s) { this.caught(e); break; }
    }
    this.catch(P, dt);
    this.extras(P, dt);
    if (P.p[1] - this.deep.y < 140 && (this.deep.t -= dt) <= 0) { this.deep.t = 0.25; this.deepen(P); }
    if (Spiral.on()) { Spiral.update(dt); return; }
    // 遠く置いていかれた番人と狼は消える。狼は、そのぶん近くの上から新しく来るので、どこまでも追ってくる
    Enemies.list = Enemies.list.filter((e) => e.state !== 'gone' && !(Enemies.alive(e) && e.kind !== 'fly' && (e.state !== 'hop' || e.p[1] - P.p[1] > 200) && (e.kind === 'wolf' ? e.p[1] < P.p[1] - 30 || Math.hypot(e.p[0] - P.p[0], e.p[1] - P.p[1], e.p[2] - P.p[2]) > 140 : e.p[1] - P.p[1] > 70 || e.p[1] < P.p[1] - 160)));
    // 狼は、やられても、置いていっても、上から次々に来る
    const pack = Enemies.list.filter((e) => e.kind === 'wolf' && Enemies.alive(e)).length + this.packs.reduce((m, p) => m + Math.max(0, p.n), 0);
    if ((this.hunt -= dt) <= 0 && this.time > 8) { this.hunt = Math.max(3.5, 10 - this.n * 0.6); if (pack < Math.min(7, 3 + (this.n >> 1))) this.packs.push({ n: 1, wait: 0, from: 'above', quiet: true }); }
    if (this.done || Game.dead) return;
    for (const p of this.packs) {                       // 狼の群れ
      if (p.n <= 0 || (p.wait -= dt) > 0) continue;
      const g = p.from === 'start' ? this.logs[3] : this.logs.filter((g) => g.y > P.p[1] + 5 && g.y < P.p[1] + 30 && Math.hypot(g.x - P.p[0], g.z - P.p[2]) < 34 && g.tag !== 'net').sort(() => Math.random() - 0.5)[0];
      const fall = !g && p.from !== 'start';
      if (!g && !fall) { p.wait = 1; continue; }
      if (p.quiet) { if (p.n === 1) Sound.howl(0.5); } else if (p.n === p.first || !p.first) { p.first = p.n; Sound.howl(0.9); Game.sfx('アオォーン!!', 1.6); Level.tell('pack', '<b>狼だ！</b>上から追ってくる。追いつかれたら殴り落とせ'); }
      p.n--; p.wait = 1.1; p.first = -1;
      if (fall) { const t = Math.random() * 6.28, e = this.foe('wolf', this.logs[0], 0); e.p = [P.p[0] + Math.cos(t) * 14, P.p[1] + 28, P.p[2] + Math.sin(t) * 14]; e.v = [0, Math.min(-10, P.v[1] + 6), 0]; e.state = 'drop'; e.cool = 0.8; continue; }
      const e = this.foe('wolf', g, Math.random() - 0.5); e.cool = 0.8; e.hopT = 0.6; Game.dust([e.p[0], e.p[1] + 0.5, e.p[2]], 10, 5);
    }
  },
  // コイン、輪、ナイス着地、崩れる丸太、狼の気配、速さ
  extras(P, dt) {
    const y = P.p[1], y0 = this.lastY, lo = Math.min(y, y0) - 1.2, hi = Math.max(y, y0) + 1.2; this.lastY = y; this.recT -= dt;
    if (this.done || Game.dead) return;
    const M = COURSE.magnet;      // 近くを通れば、吸い寄せて取る
    for (const c of this.coins) if (!c.got && c.y > lo - M && c.y < hi + M && Math.abs(c.x - P.p[0]) < M && Math.abs(c.z - P.p[2]) < M && Math.hypot(c.x - P.p[0], c.z - P.p[2]) < M) { c.got = true; c.fly = 0; this.score += 10; this.coinN++; Sound.tone(0.09, 1320 + (this.coinN % 5) * 110, 1980, 0.12, 'triangle'); }
    for (const g of this.rings) if (!g.got && y0 >= g.y && y < g.y && Math.hypot(g.x - P.p[0], g.z - P.p[2]) < g.r) {
      g.got = true; this.ringN++; this.score += 30; Sound.notes([[880, 0], [1175, 0.07], [1568, 0.14]], 0.1, 0.2, 'triangle'); Game.dust(P.p, 14, 9, HOOP);
      if (this.ringN === this.rings.length) { this.head = 12; this.score += 100; Game.sfx('輪を全部くぐった!!', 2); Level.tell('rings', '<b>パーフェクト！</b>次のレベルは、狼が遅れて来る'); } else Game.sfx(`輪 ${this.ringN}/${this.rings.length}`, 1.4);
    }
    this.land = !P.grounded && P.v[1] < -2 ? this.landing(P) : null;      // このまま落ちたら、どこに着くか
    if (this.land && this.land.door && !this.aimed) { this.aimed = true; Sound.tone(0.08, 880, 1320, 0.12, 'triangle'); }
    if (!this.land || !this.land.door) this.aimed = false;
    if (!P.grounded) this.airT += dt;
    else { if (this.airT > 1.2 && this.plog && this.plog.tag !== 'net') this.bonus(20, 'ナイス着地!'); this.airT = 0; }
    // 崩れる丸太。乗ると、きしんで、少しして落ちる
    const g = this.plog;
    if (g && g.crumble && !g.shake) { g.shake = 0.001; this.shaking.push(g); Game.sfx('ミシッ', 1); Sound.crumble(0.25); Level.tell('crack', '<b>白っぽい丸太は崩れる</b>乗ったら、すぐ跳べ'); }
    for (const g of this.shaking) {
      g.shake += dt;
      if (Math.random() < dt * 12) Game.dust([g.x + (Math.random() - 0.5) * 2 * (g.ax ? g.w : g.L), g.y, g.z + (Math.random() - 0.5) * 2 * (g.ax ? g.L : g.w)], 2, 3, CRACK);
      if (g.shake > 1.1) this.crash(g);
    }
    this.shaking = this.shaking.filter((g) => !g.gone);
    for (const f of this.falling) f.t += dt;
    this.falling = this.falling.filter((f) => f.t < 4);
    // いちばん近い狼。近いほど、うなり声が大きく、速くなる
    let near = null;
    let ape = 99;
    for (const e of Enemies.list) if (e.kind === 'gorilla' && Enemies.alive(e)) ape = Math.min(ape, Math.hypot(e.p[0] - P.p[0], e.p[1] - P.p[1] + P.hh, e.p[2] - P.p[2]));
    if (ape < 26 && (this.drumT -= dt) <= 0) { const k = 1 - ape / 26; this.drumT = lerp(1.1, 0.38, k); Sound.tone(0.15 + k * 0.35, 66, 40, 0.16); }      // ゴリラが近いと、胸を打つ音
    for (const e of Enemies.list) if ((e.kind === 'wolf' || e.kind === 'gorilla') && Enemies.alive(e)) { const l = Math.hypot(e.p[0] - P.p[0], e.p[1] - P.p[1] + P.hh, e.p[2] - P.p[2]); if (!near || l < near.d) near = { e, d: l }; }
    this.wolfNear = near && near.d < 35 ? near : null;
    if (this.wolfNear && this.wolfNear.e.kind === 'wolf' && (this.growlT -= dt) <= 0) { const k = 1 - near.d / 35; Sound.growl(0.25 + k * 0.75); this.growlT = 0.5 + (1 - k) * 2.5; }
    this.rush = P.grounded ? 0 : clamp((-P.v[1] - 30) / 60, 0, 1);
  },
  // 崩れた丸太は落ちていく。上にいた狼も一緒に
  crash(g) {
    g.gone = true; this.unbox(new Set(g.boxes)); this.logs = this.logs.filter((o) => o !== g); this.doors = this.doors.filter((d) => d.g !== g);
    this.falling.push({ g, t: 0, spin: (Math.random() - 0.5) * 1.4 });
    for (const e of Enemies.list) if (e.log === g && Enemies.alive(e) && e.state !== 'hop' && e.state !== 'drop') e.inv = 0, Enemies.hit(e, [(Math.random() - 0.5) * 6, 3, (Math.random() - 0.5) * 6], 9);
    Sound.crumble(0.8); Game.sfx('バキバキッ!!', 1.4); Game.addShake(0.15); Render.load();
  },
  // しばらく落ちても丸太に届かなければ、落ちる先に白い床が現れ、落ちてくる所まで飛んできて受け止める。だから地面に激突することはない
  catch(P, dt) {
    const y = P.p[1] - P.hh;
    if (P.grounded) { this.freeT = 0; if (this.net) this.settle(); return; }
    if (P.v[1] > -1 && !this.net) { this.freeT = 0; return; }
    if (!this.freeT) this.fromY = y;
    this.freeT += dt; const fell = this.fromY - y;
    const fall = (h) => h < 0 ? 0 : (P.v[1] + Math.sqrt(P.v[1] * P.v[1] + 2 * GRAVITY * h)) / GRAVITY, at = (h) => [P.p[0] + P.v[0] * fall(h), P.p[2] + P.v[2] * fall(h)];
    if (this.net) {                                     // 床は、落ちてくる所の真下へ飛んでいく
      const n = this.net;
      if (y < n.y - 0.5) n.y = y - 8;                   // 下を通り抜けそうなら、先回りする
      const [tx, tz] = at(y - n.y), k = Math.min(1, COURSE.chase * dt / (Math.hypot(tx - n.x, tz - n.z) || 1));
      n.x += (tx - n.x) * k; n.z += (tz - n.z) * k; n.t += dt; this.place(n); return;
    }
    const H = this.hole;
    if (H && y < H.hi - 1 && y > H.lo + 25) { this.freeT = Math.min(this.freeT, COURSE.wait); this.fromY = y; return; }      // 大穴の中では、底まで落ちる
    if (this.freeT < COURSE.wait && fell < COURSE.far) return;
    const must = this.freeT >= COURSE.most || fell >= COURSE.farthest, depth = Math.min(32 + Math.max(0, -P.v[1] - 40) * 0.5, -P.v[1] * COURSE.ahead + GRAVITY * COURSE.ahead * COURSE.ahead / 2);
    for (const k of [0.25, 0.5, 0.75, 1, 1.3]) { const [x, z] = at(depth * k); if (!must && y - World.floorBelow(x, y, z, 0.5) < depth * 1.3) return; }      // 途中の丸太に届くなら、それでよい
    const [x, z] = at(depth);
    this.net = { x, y: y - depth, z, ax: 0, L: 7, W: 7, t: 0, b: { solid: true } }; this.place(this.net);
    this.nets++; Sound.tone(0.12, 520, 780, 0.25, 'triangle');
  },
  // 動く床の当たり判定を、いまの場所に置き直す（away なら取り除くだけ）
  place(n, away) {
    const b = n.b, S = World.CELL, cells = (f) => { for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++) for (let k = Math.floor(b.z0 / S); k <= Math.floor(b.z1 / S); k++) f(i * 4096 + k); };
    if (b.x0 !== undefined) cells((key) => { const c = World.grid.get(key), m = c ? c.indexOf(b) : -1; if (m >= 0) c.splice(m, 1); });
    if (away) return;
    const hx = n.ax ? n.W : n.L, hz = n.ax ? n.L : n.W;
    Object.assign(b, { x: n.x, y: n.y - 0.3, z: n.z, hx, hy: 0.3, hz, x0: n.x - hx, x1: n.x + hx, y0: n.y - 0.6, y1: n.y, z0: n.z - hz, z1: n.z + hz });
    cells((key) => { if (!World.grid.has(key)) World.grid.set(key, []); World.grid.get(key).push(b); });
  },
  // 着地したら、床はその場に浮かんだまま残る
  settle() {
    const n = this.net; this.place(n, true); this.net = null;
    const b = World.add(n.x, n.y - 0.6, n.z, n.L, 0.6, n.W, FLOOR, MAT.PLAIN); World.add(n.x, n.y - 0.95, n.z, n.L * 0.9, 0.35, n.W * 0.9, FLOOR_RIM, MAT.PLAIN, false);
    const g = { b, x: n.x, y: n.y, z: n.z, ax: 0, L: n.L, w: n.W, tag: 'net', boxes: [] }; this.logs.push(g);
    if (Spiral.on()) { Spiral.bridge(g); Render.load(); return; }      // らせん階段では、近くの階段まで短い階段をかける
    if (this.nets >= 2 && !this.doors.some((d) => Math.hypot(d.x - n.x, d.z - n.z) < 40 && Math.abs(d.y - n.y) < 30)) this.door(g, Math.random() < 0.5 ? 0.8 : -0.8, false, false);      // 近くにドアがなければ、白い床にもドアを
    Render.load();
  },
  // 丸太から出ないように動かす
  shift(e, x, z) { [e.p[0], e.p[2]] = this.onLog(e.log, e.p[0] + x, e.p[2] + z, 0.3 * e.s); e.p[1] = e.log.y; },

  think(e, dt) {
    const P = Player, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]) || 0.01, u = [d[0] / flat, d[2] / flat], n = this.n, to = (s) => { e.state = s; e.t = 0; };
    const turn = (r, a = Math.atan2(-d[0], -d[2])) => { e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    const wolf = e.kind === 'wolf', big = e.kind === 'big', WIND = wolf ? 'coil' : 'wind', LUNGE = wolf ? 'pounce' : 'lunge';
    if (e.kind === 'fly') { this.swoop(e, d, flat, turn, to, dt); return; }
    if (e.stair) { Spiral.think(e, dt); return; }
    const ape = e.kind === 'gorilla';
    if (ape && this.ape(e, d, flat, turn, to, dt)) return;
    if (e.state === 'drop') {                           // 追いかけて飛び降りる。少し遅れて落ちながら、横へ寄ってくる（真上には落ちず、少し離れた所へ）
      e.v[1] = Math.max(e.v[1] - GRAVITY * dt, ape ? -50 : P.grounded ? -70 : Math.min(-12, P.v[1] + 6));
      const m = Math.min(Math.max(0, flat - 3.5), (ape ? 3 : 13) * dt) / flat; e.v[0] = d[0] * m / dt; e.v[2] = d[2] * m / dt;
      const y0 = e.p[1]; e.p = [e.p[0] + e.v[0] * dt, e.p[1] + e.v[1] * dt, e.p[2] + e.v[2] * dt]; turn(8);
      const g = this.logs.find((g) => g.y <= y0 + 0.01 && g.y >= e.p[1] && Math.abs(e.p[0] - g.x) <= (g.ax ? g.w : g.L) && Math.abs(e.p[2] - g.z) <= (g.ax ? g.L : g.w));
      if (g) { e.log = g; e.p[1] = g.y; e.v = [0, 0, 0]; e.hopT = 0.3; e.cool = Math.max(e.cool, 0.25); to('chase'); Sound.step(0.5); Game.dust(e.p, 6, 5); }
      return;
    }
    if (e.state === 'hop') {                            // 丸太から丸太へ
      const a = e.arc; a.t += dt; const k = Math.min(1, a.t / a.T); e.p = [lerp(a.from[0], a.end[0], k), a.from[1] + a.vy * a.t - GRAVITY * a.t * a.t / 2, lerp(a.from[2], a.end[1], k)];
      if (k >= 1 && a.to.gone) { e.v = [0, -5, 0]; to('drop'); return; }
      if (k >= 1) {
        e.log = a.to; e.p[1] = a.to.y; e.hopT = Math.max(0.1, 0.45 - n * 0.04) + Math.random() * 0.25; e.cool = Math.max(e.cool, 0.35); to('chase');
        if (ape) {                                      // ドスン。地響き
          const l = Math.hypot(d[0], d[1], d[2]), k2 = clamp(1 - l / 30, 0, 1); e.cool = 1.3; Sound.thud(0.3 + k2 * 0.7); Game.addShake(0.1 + k2 * 0.35); Game.dust(e.p, 16, 9);
          if (l < 4.5 && !Game.dead && !this.done) { this.score += 10; Game.sfx('ギリギリ!', 1.3); }
        } else { Sound.step(0.5); Game.dust(e.p, 4, 4); }
      }
      return;
    }
    const here = this.plog === e.log;
    if (e.state === 'chase') {
      turn(10);
      if (!here) {
        if (!wolf || Game.dead || (e.hopT -= dt) > 0) return;
        if (!P.grounded) { if (d[1] < -4 && flat < 60 && P.v[1] < -4) { e.v = [0, 5, 0]; to('drop'); Sound.bark(0.5); } return; }      // 落ちていく後を追って、飛び降りる
        e.hopT = 0.3;
        const reach = (g) => { const [x, z] = this.onLog(g, P.p[0], P.p[2], 0.6), dy = g.y - e.p[1]; return Math.hypot(x - e.p[0], z - e.p[2]) < 24 && dy < 7 && dy > -34 ? [x, z] : null; };
        let to2 = this.plog && reach(this.plog) ? this.plog : null, dive = null;
        if (!to2) { let best = Math.hypot(flat, d[1]) - 4; for (const g of this.logs) { if (g === e.log || Math.abs(g.y - e.p[1]) > 34) continue; const c = reach(g); if (!c) continue; const l = Math.hypot(c[0] - P.p[0], g.y - P.p[1], c[1] - P.p[2]); if (l < best) { best = l; to2 = g; } } }
        if (!to2 && this.plog && this.plog.y < e.p[1] - 8 && Math.hypot(this.plog.x - e.p[0], this.plog.z - e.p[2]) < 100) {      // 遠くても、上からなら飛び降りてくる。少し離れた所に
          const away = V.norm([e.p[0] - P.p[0], 0, e.p[2] - P.p[2]]); to2 = this.plog; dive = this.onLog(to2, P.p[0] + away[0] * 5, P.p[2] + away[2] * 5, 0.6);
        }
        if (!to2) return;
        const end = dive || reach(to2), dy = Math.max(0, to2.y - e.p[1]) + 2.2, drop = to2.y - e.p[1];
        let vy = Math.sqrt(2 * GRAVITY * dy), T = vy / GRAVITY + Math.sqrt(2 * (dy - drop) / GRAVITY);
        const far = Math.hypot(end[0] - e.p[0], end[1] - e.p[2]);
        if (far / T > 16) { T = far / 16; vy = (drop + GRAVITY * T * T / 2) / T; }      // 横に速すぎないよう、高く跳ぶ
        e.arc = { vy, T, from: e.p.slice(), end, to: to2, t: 0 }; e.yaw = Math.atan2(e.p[0] - end[0], e.p[2] - end[1]); to('hop'); return;
      }
      const want = big ? 2.3 : ape ? 2.1 : 1.9, sp = (wolf ? 8.5 : big ? 3.4 : ape ? 5.2 : 4.6) + n * 0.25;
      if (flat > want) { e.step += sp * dt * (wolf ? 1.6 : 3.2); this.shift(e, u[0] * sp * dt, u[1] * sp * dt); }
      if (flat < want + 0.8 && e.cool <= 0 && this.calm <= 0) { to(WIND); this.calm = Math.max(0.5, 1.2 - n * 0.07); if (wolf) Sound.growl(0.7); }
    } else if (e.state === WIND) {                      // ため。この間に殴るか、離れる
      turn(10);
      if (e.t > Math.max(0.32, (big ? 0.85 : 0.6) - n * 0.03)) { e.struck = false; to(LUNGE); if (wolf) Sound.bark(0.8); else Sound.whoosh(0.6); }
    } else if (e.state === LUNGE) {
      const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)]; this.shift(e, f[0] * 12 * dt, f[1] * 12 * dt); e.lift = wolf ? Math.sin(clamp(e.t / 0.24, 0, 1) * Math.PI) * 0.6 : 0;
      if (!e.struck && here && flat < (big || ape ? 2 : 1.45) && Math.abs(d[1]) < 1.1) { e.struck = true; this.caught(e); }
      if (e.t > 0.24 && !e.struck && flat < 3.4 && !Game.dead) { this.score += 5; Game.sfx('あぶない!', 1.1); }      // かわした
      if (e.t > 0.24) { e.cool = 0.9 + Math.random() * 0.7; e.lift = 0; to('chase'); }
    } else to('chase');
  },

  // ゴリラ。別の丸太にいる時は、胸をたたいてから大きく跳びかかってくる。
  // 同じ丸太の上では、ためてから殴りかかる（ほかの番人と同じ）。扱ったら true
  ape(e, d, flat, turn, to, dt) {
    const P = Player, n = this.n;
    if (e.state === 'beat') {                           // 胸をたたく。この間に逃げるか、殴る
      turn(10); e.step += dt * 3;
      if (e.t > Math.max(0.5, 0.85 - n * 0.03) && !Game.dead) {
        const g = this.plog && P.grounded ? this.plog : e.aim, end = this.onLog(g, P.p[0], P.p[2], 0.6), dy = Math.max(0, g.y - e.p[1]) + 3, drop = g.y - e.p[1], far = Math.hypot(end[0] - e.p[0], end[1] - e.p[2]);
        let vy = Math.sqrt(2 * GRAVITY * dy), T = vy / GRAVITY + Math.sqrt(2 * (dy - drop) / GRAVITY);
        if (far / T > 20) { T = far / 20; vy = (drop + GRAVITY * T * T / 2) / T; }
        e.arc = { vy, T, from: e.p.slice(), end, to: g, t: 0 }; e.yaw = Math.atan2(e.p[0] - end[0], e.p[2] - end[1]); to('hop'); Sound.whoosh(0.8); Game.sfx('ウホーッ!!', 1.3);
      } else if (e.t > 1.4) to('chase');
      return true;
    }
    if (e.state !== 'chase' || (this.plog === e.log && P.grounded)) return false;
    if (Game.dead || this.done) return true;
    turn(6);
    if (e.cool > 0 || !P.grounded || !this.plog || this.calm > 0) return true;
    const g = this.plog, end = this.onLog(g, P.p[0], P.p[2], 0.6), dy = g.y - e.p[1], far = Math.hypot(end[0] - e.p[0], end[1] - e.p[2]);
    if (far < COURSE.apeLeap && dy < 12 && dy > -36) {
      e.aim = g; to('beat'); e.alert = 0.8; this.calm = 0.8;
      for (let i = 0; i < 4; i++) setTimeout(() => Sound.tone(0.3 * Enemies.near(e) + 0.1, 120, 70, 0.08), i * 120);
      Game.sfx('ウホッ ウホッ!!', 1.3); Level.tell('ape', '<b>ゴリラだ！</b>胸をたたいたら跳んでくる。すぐ動け');
    }
    return true;
  },

  // 空を飛ぶロボ。横にまわり、ねらいをつけて突っ込んでくる
  swoop(e, d, flat, turn, to, dt) {
    const P = Player, near = Math.hypot(flat, d[1]) < 45;
    if (e.state === 'dive') {
      const k = e.t / 0.75; for (let i = 0; i < 3; i++) e.p[i] = lerp(e.from[i], e.to[i], k);
      if (!e.struck && Math.hypot(d[0], d[2]) < 1.2 && d[1] < 0.8 && d[1] > -1.8) { e.struck = true; this.caught(e); }
      if (k >= 1) { e.cool = Math.max(1, 2.6 - this.n * 0.12) + Math.random(); to('chase'); }
      return;
    }
    if (!near) return;
    turn(8);
    const s = e.sideX || (e.sideX = Math.random() < 0.5 ? -1 : 1), w = [P.p[0] + s * 8, P.p[1] + 3 + Math.sin(this.time * 2 + e.step) * 0.5, P.p[2] + Math.sin(this.time + e.step) * 3];
    for (let i = 0; i < 3; i++) e.p[i] = damp(e.p[i], w[i], e.state === 'aim' ? 1 : 2, dt);
    if (e.state === 'aim') {
      if (e.t > Math.max(0.55, 1 - this.n * 0.04)) { const p = [P.p[0] + P.v[0] * 0.35, P.p[1] - 0.2, P.p[2] + P.v[2] * 0.35]; e.from = e.p.slice(); e.to = [0, 1, 2].map((i) => p[i] * 2 - e.p[i]); e.to[1] = p[1] - (e.p[1] - p[1]) * 0.3; e.struck = false; e.sideX = -s; to('dive'); Sound.whoosh(0.8); }
    } else if (P.grounded && e.cool <= 0 && this.calm <= 0 && !Game.dead) { this.calm = Math.max(0.9, 1.7 - this.n * 0.08); to('aim'); e.alert = 0.8; Sound.tone(0.15, 700, 1100, 0.2, 'square'); }
  },

  guide() {
    if (Spiral.on()) return Spiral.guide();
    if (Game.dead) return '';
    if (this.time < 6) return '<b>空のコース</b>敵に触られたら終わり！ 光の柱が立つドアに逃げ込め';
    if (this.time < 12) return '<b>落ちても大丈夫</b>どこへ落ちても、丸太か白い床が受け止める';
    if (this.time < 24 && this.time >= 18) return '<b>コインと金のドア</b>空中のコインを集めよう。太い光の柱の金のドアは、2レベル進む';
    if (this.time < 18) return '<b>逃げろ</b>戦う道具はない。いちばん近いドアの矢印をたどれ';
    return '';
  },

  // ---- 描く ----
  draw(at, t, cam) {
    const n = this.net, I = [0, 0, 0, 1]; t = Game.time;
    if (n) { Render.push(n.x, n.y - 0.3, n.z, n.L, 0.3, n.W, FLOOR, MAT.PLAIN, I); Render.push(n.x, n.y - 0.78, n.z, n.L * 0.9, 0.18, n.W * 0.9, FLOOR_RIM, MAT.PLAIN, I); }      // 飛んでくる白い床
    const P = Player, spin = Q.yaw(t * 3);
    if (this.land && !this.done) {      // 着地する場所の印。ドアの足場なら金色
      const L = this.land, col = L.door ? (L.door.gold ? GOLD : C.yellow) : C.white, r = L.door ? 3 : 2.4;
      for (let i = 0; i < 16; i++) { const a = t * 2 + i * Math.PI / 8; Render.push(L.p[0] + Math.cos(a) * r, L.p[1] + 0.12, L.p[2] + Math.sin(a) * r, 0.42, 0.07, 0.42, col, MAT.FLAT, Q.yaw(-a)); }
      L.path.forEach((q, i) => { if (i % 2 === Math.floor(t * 8) % 2 && Math.hypot(q[0] - P.p[0], q[1] - P.p[1], q[2] - P.p[2]) > 3) Render.push(q[0], q[1] - P.hh, q[2], 0.16, 0.16, 0.16, col, MAT.FLAT, I); });      // 落ちていく道すじ（点線）
      Render.push(L.p[0], L.p[1] + 0.1, L.p[2], 0.25, 0.05, 0.25, col, MAT.FLAT, I);
    }
    let shown = 0;
    for (const c of this.coins) if (c.got && c.fly !== undefined && c.fly < 0.25) { c.fly += 1 / 60; const k = c.fly / 0.25; Render.push(lerp(c.x, P.p[0], k), lerp(c.y, P.p[1], k), lerp(c.z, P.p[2], k), 0.62 * (1 - k * 0.6), 0.62 * (1 - k * 0.6), 0.14, COIN, MAT.FLAT, spin); }
    for (const c of this.coins) if (!c.got && Math.abs(c.y - P.p[1]) < 90 && Math.abs(c.x - P.p[0]) < 70 && Math.abs(c.z - P.p[2]) < 70 && shown++ < 220) Render.push(c.x, c.y, c.z, 0.62, 0.62, 0.14, COIN, MAT.FLAT, spin);
    for (const g of this.rings) if (!g.got && Math.abs(g.y - P.p[1]) < 160) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) Render.push(g.x + a * g.r, g.y, g.z + b * g.r, a ? 0.22 : g.r + 0.22, 0.22, b ? 0.22 : g.r + 0.22, HOOP, MAT.FLAT, I);
    for (const f of this.falling) {
      const g = f.g, q = Q.mul(Q.yaw(0), [Math.sin(f.spin * f.t / 2), 0, Math.sin(f.spin * f.t / 3), 1]), l = Math.hypot(...q), qq = q.map((v) => v / l), drop = GRAVITY * f.t * f.t / 2;
      for (const b of g.boxes) { const o = Q.rot(qq, [b.x - g.x, b.y - g.y, b.z - g.z]); Render.push(g.x + o[0], g.y + o[1] - drop, g.z + o[2], b.hx, b.hy, b.hz, b.color, b.mat, qq); }
    }
    if (this.rush > 0 && !Game.dead) {                  // 速く落ちるほど、風の線がたくさん下から流れてくる
      const m = Math.round(this.rush * 46), len = 0.8 + -P.v[1] * 0.025;
      for (let i = 0; i < m; i++) {
        let w = this.wind[i];
        if (!w || w[1] > P.p[1] + 25 || Math.abs(w[0] - P.p[0]) > 16 || Math.abs(w[2] - P.p[2]) > 16) { const a = Math.random() * 6.28, r = 2.5 + Math.random() * 12; w = this.wind[i] = [P.p[0] + Math.cos(a) * r, P.p[1] - 15 - Math.random() * 30, P.p[2] + Math.sin(a) * r]; }
        Render.push(w[0], w[1], w[2], 0.035, len, 0.035, C.white, MAT.FLAT, I);
      }
    }
    if (View.bird || Game.dead) return;
    const q = Q.mul(Q.yaw(Player.yaw), [Math.sin(Player.pitch / 2), 0, 0, Math.cos(Player.pitch / 2)]);      // 一人称の手
    const put = (x, y, z, a, b, c, col) => { const o = Q.rot(q, [x, y, z]); Render.push(cam.eye[0] + o[0], cam.eye[1] + o[1], cam.eye[2] + o[2], a, b, c, col, 0, q); };
    for (const s of [-1, 1]) {
      const b = Player.grounded ? Math.sin(Game.bob * 1.3 + s) * 0.02 : 0, o = View.spread();      // 落ちる時は大の字
      if (o > 0.05) { put(s * (1.02 + o * 0.7), -0.98 + o * 0.8, -1.5 + o * 0.1, 0.16, 0.15, 0.18, C.vermilion); put(s * (1.07 + o * 0.4), -1.05 + o * 0.55, -1.05 - o * 0.1, 0.1, 0.09, 0.3, C.white); continue; }
      put(s * 1.02, -0.98 + b, -1.5, 0.16, 0.15, 0.18, C.vermilion); put(s * 1.07, -1.05 + b, -1.05, 0.1, 0.09, 0.3, C.white);
    }
  },
};

// ゴリラ。大きな胸と長い腕、小さな頭。ふだんは拳をついて歩く
KINDS.gorilla = { color: APE, size: () => 1.5 + Math.random() * 0.15, speed: 1, windup: 1, damage: 1 };
Looks.gorilla = function (e, { part, seg, sw, fly, angry, body, mat, t }) {
  const s = e.state, beat = s === 'beat', up = s === 'hop' || s === 'drop' || fly, wind = s === 'wind', hit = s === 'lunge', D = body === APE ? [0.17, 0.15, 0.19] : body;
  part(0, 0.12, 0.08, 0.6, 0.5, 0.42, body, mat); part(0, 0.1, -0.33, 0.38, 0.34, 0.06, APE_FACE, mat);      // 大きな胸
  part(0, -0.36, 0.1, 0.42, 0.2, 0.34, body, mat);
  const hy = beat ? 0.72 : 0.68, open = beat || hit ? 0.07 : 0.02;
  part(0, hy, -0.2, 0.25, 0.24, 0.25, body, mat); part(0, hy - 0.06, -0.44, 0.17, 0.15, 0.04, APE_FACE, mat); part(0, hy + 0.1, -0.45, 0.22, 0.05, 0.06, D);
  for (const i of [-1, 1]) part(i * 0.08, hy + 0.01, -0.49, 0.04, 0.03, 0.01, angry ? C.vermilion : C.white, 5);
  part(0, hy - 0.14, -0.49, 0.08, open, 0.01, C.navy);
  for (const i of [-1, 1]) {
    const sh = [i * 0.68, 0.42, 0], k = Math.sin(t * 22 + (i > 0 ? Math.PI : 0));
    const hand = beat ? [i * 0.26, 0.2 + k * 0.12, -0.55 - Math.max(0, k) * 0.1] : up ? [i * 1.1, 1.25, 0] : hit ? [i * 0.35, 0.35, -1.25] : wind ? [i * 0.95, 0.95, 0.2] : [i * 0.88, -0.78, -0.25 - i * sw * 1.3];
    const el = [(sh[0] + hand[0]) / 2 + i * 0.18, (sh[1] + hand[1]) / 2, (sh[2] + hand[2]) / 2 + 0.08];
    part(...sh, 0.25, 0.22, 0.27, body, mat); seg(sh, el, 0.17, body, mat); seg(el, hand, 0.15, body, mat); part(...hand, 0.19, 0.15, 0.21, D);
    const kn = [i * 0.3, -0.62, 0.02 + i * sw * 0.4], ft = [i * 0.32, -0.83, -0.05 + (up ? 0.1 : i * sw)];
    seg([i * 0.28, -0.4, 0.12], kn, 0.17, body, mat); part(...ft, 0.16, 0.06, 0.24, D);
  }
};
