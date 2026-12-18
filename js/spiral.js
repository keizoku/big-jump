'use strict';
// 空のらせん階段。空に浮かぶらせん階段を駆け下りて、狼から逃げる。
// 階段は途中で枝分かれして、となりのらせんへ続く。狼は階段を上からも下からも追ってくるので、
// 挟まれたら、下の段やとなりの階段へ跳び移って逃げる。階段の横に張り出した踊り場のドアに入れば次へ。
const SPIRAL = {
  R: 22,                          // らせんの半径 m（大きいほど、曲がりがゆるやか）
  gap: 1.9,                       // 段と段の間（横） m
  drop: 0.44,                     // 1 段で下がる高さ m（1 周でおよそ 32m）
  tread: 1.12,                    // 段の板の大きさ（半分） m。1 段は、内と外に 2 枚並べる（幅およそ 4.5m）
  depth: 170, more: 12,           // スタートからいちばん下までの高さ m（レベルごとに more ずつ深く）
  wolf: 10, wolfUp: 0.5, wolfMax: 15,      // 狼が階段を走る速さ m/s（レベルごとに wolfUp ずつ速く、wolfMax まで）
};
const STEP_A = [0.96, 0.93, 0.86], STEP_B = [0.88, 0.58, 0.44], STEP_FORK = [0.45, 0.85, 0.78], STEP_EDGE = [0.55, 0.42, 0.38], PILLAR = [0.93, 0.93, 0.97], BALCONY = [0.62, 0.86, 1.0];

const Spiral = {
  nodes: [], dist: null, distT: 0, from: -1, spawnT: 0, spirals: [], cur: -1, last: -1, pick: 0, pickT: 0, fork: '',

  on: () => World.choice === 'spiral',

  // 1 段。Course.logs に入れるので、乗っている段は Course.under で分かる
  step(x, y, z, color, tag = 'stair', half = SPIRAL.tread, out = null) {
    const n0 = World.boxes.length;
    let b = null;
    for (const s of out ? [-1, 1] : [0]) {      // out（外向き）があれば、内と外に 2 枚
      const bx = x + (out ? out[0] * s * half * 0.98 : 0), bz = z + (out ? out[1] * s * half * 0.98 : 0);
      const k = World.add(bx, y - 0.32, bz, half, 0.32, half, color, MAT.PLAIN); b = b || k;
      World.add(bx, y - 0.62, bz, half * 0.86, 0.3, half * 0.86, STEP_EDGE, MAT.PLAIN, false);
    }
    const r = out ? half * 2 : half;      // 乗っている段を見分ける広さ
    const g = { b, x, y, z, ax: 0, L: r, w: r, tag, boxes: World.boxes.slice(n0), id: this.nodes.length };
    Course.logs.push(g); this.nodes.push({ x, y, z, g, nb: [] });
    return g.id;
  },
  link(a, b) { if (a < 0 || b < 0 || a === b) return; this.nodes[a].nb.push(b); this.nodes[b].nb.push(a); },

  build() {
    const CO = Course, n = CO.n, rnd = makeRng(CO.seed(53, 11)), R = (a, b) => a + (b - a) * rnd(), S = SPIRAL;
    World.boxes.length = 0; CO.logs = []; CO.nets = 0; CO.coins = []; CO.rings = []; CO.doors = []; this.nodes = []; this.spirals = [];
    const D = S.depth + Math.min(150, n * S.more), goal = 1200, top = goal + D;
    CO.goalY = goal; CO.top = top; CO.hole = null; CO.edge = null; CO.path = []; CO.raft = [0, goal, 0];
    CO.deep = { y: -1e9, done: new Set(), t: 0, cells: [] };
    // スタートの踊り場
    const start = this.step(0, top, 0, STEP_A, 'start', 3.2);
    const balconies = [];
    // らせんを 1 本作る。(sx, sz) の段から、角度 a0 で、向き dir に回りながら下りる
    const coil = (cx, cz, a0, y0, dir, from, depth) => {
      const sp = { cx, cz, y0, y1: goal, dir }; this.spirals.push(sp);
      World.add(cx, goal - 30, cz, 1.1, y0 - goal + 34, 1.1, PILLAR, MAT.SOFT);      // まん中の柱
      const dA = S.gap / S.R; let prev = from, i = 0, a = a0, y = y0, nextBranch = Math.floor(R(26, 44)), nextDoor = Math.floor(R(60, 100));
      while (y > goal) {
        const x = cx + Math.cos(a) * S.R, z = cz + Math.sin(a) * S.R;
        const id = this.step(x, y, z, i % 2 ? STEP_B : STEP_A, 'stair', SPIRAL.tread, [Math.cos(a), Math.sin(a)]);
        this.link(prev, id); prev = id;
        if (depth > 0 && i < 5) this.nodes[id].guard = true;      // 橋から入ってすぐの段にも、手すり
        if (i % 6 === 3) CO.coins.push({ x, y: y + 1.5, z });
        // 踊り場とドア。外へ張り出す
        if (i === nextDoor) {
          nextDoor += Math.floor(R(80, 130));
          if (y < top - 75) {
            const bx = cx + Math.cos(a) * (S.R + 4.2), bz = cz + Math.sin(a) * (S.R + 4.2);
            const bid = this.step(bx, y, bz, BALCONY, 'balcony', 1.9); this.link(id, bid); balconies.push({ g: this.nodes[bid].g, depth, y });
          }
        }
        // 枝分かれ。外へまっすぐな階段（橋）が延びて、となりのらせんに、曲がり角なしでそのままつながる
        if (i === nextBranch && this.spirals.length + pending.length < 5 + Math.min(5, n) && y > goal + 50) {
          nextBranch += Math.floor(R(40, 70));
          const out = [Math.cos(a), Math.sin(a)], m = 12 + Math.floor(R(0, 3)), side = rnd() < 0.5 ? 1 : -1;
          const turn = [out[0] * Math.cos(0.3 * side) - out[1] * Math.sin(0.3 * side), out[0] * Math.sin(0.3 * side) + out[1] * Math.cos(0.3 * side)], at = (k) => 3.1 + S.gap * (k - 1);      // 枝の段は、本線の段と重ならないように、外へ離して始める
          const ex = x + turn[0] * at(m + 1), ez = z + turn[1] * at(m + 1), first = rnd() < 0.5 ? 1 : -1;
          for (const nd of [first, -first]) {      // 新しいらせんは、橋の向きのまま回り始める（中心は橋の横）
            const na = Math.atan2(-turn[0] * nd, turn[1] * nd), ncx = ex - Math.cos(na) * S.R, ncz = ez - Math.sin(na) * S.R;
            const ok = [...this.spirals.map((o) => [o.cx, o.cz]), ...pending].every((o) => Math.hypot(o[0] - ncx, o[1] - ncz) > S.R * 2 + 5) && Math.hypot(ncx, ncz) < 300;
            if (!ok) continue;
            let p = id, yy = y;
            for (let k = 1; k <= m; k++) { yy -= S.drop; const q = this.step(x + turn[0] * at(k), yy, z + turn[1] * at(k), k <= 2 ? STEP_FORK : k % 2 ? STEP_B : STEP_A, 'stair', SPIRAL.tread, [-turn[1], turn[0]]); this.link(p, q); this.nodes[q].guard = true; p = q; }
            pending.push([ncx, ncz, na, yy - S.drop, nd, p, depth + 1]);
            break;
          }
        }
        a += dA * dir; y -= S.drop; i++;
      }
      // いちばん下の踊り場には、必ずドア
      const lx = cx + Math.cos(a) * S.R, lz = cz + Math.sin(a) * S.R, last = this.step(lx, goal, lz, BALCONY, 'balcony', 2.6); this.link(prev, last); CO.door(this.nodes[last].g, 0, false, false);
    };
    const pending = [[S.R, -4.4, Math.PI, top - S.drop, 1, start, 0]];
    while (pending.length) coil(...pending.shift());
    // 分かれ道のまわり（前後 3 段）にも手すり
    this.nodes.forEach((o, i) => { if (o.nb.length < 3) return; let f = [i]; for (let r = 0; r <= 3; r++) { const nx = []; for (const j of f) { this.nodes[j].guard = true; for (const b of this.nodes[j].nb) if (!this.nodes[b].guard) nx.push(b); } f = nx; } });
    this.rails();
    // ドア：踊り場に。いちばん深い枝の 2 つは金のドア
    balconies.sort((a, b) => b.depth - a.depth);
    balconies.forEach((b, i) => CO.door(b.g, 0, i < 2 && b.depth > 0, false));
    // 雲
    for (let i = 0; i < 140; i++) {
      const cy = R(goal - 120, top + 60), t = R(0, Math.PI * 2), r = R(90, 300), cx = Math.cos(t) * r, cz = Math.sin(t) * r, w = R(6, 18);
      World.add(cx, cy, cz, w, R(1.5, 3.5), w * 0.6, C.white, MAT.SOFT, false); World.add(cx + R(-4, 4), cy + 1.5, cz + R(-3, 3), w * 0.55, R(2, 4), w * 0.4, C.white, MAT.SOFT, false);
    }
    // いちばん下には、すべてのらせんの下に広がる床。ここまで落ちたら、どれかのらせんの下の踊り場（ドア）へ歩いていける
    const xs = this.spirals.map((o) => o.cx), zs = this.spirals.map((o) => o.cz), pad = S.R + 30;
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
    World.add((x0 + x1) / 2, goal - 1.4, (z0 + z1) / 2, (x1 - x0) / 2, 1, (z1 - z0) / 2, [0.95, 0.96, 1.0], MAT.SOFT);
    World.add((x0 + x1) / 2, goal - 2.2, (z0 + z1) / 2, (x1 - x0) / 2 - 1, 0.4, (z1 - z0) / 2 - 1, FLOOR_RIM, MAT.SOFT, false);
  },

  // 進んでいる向き（来た段から今の段へ）。来た段がなければ、見ている向き
  heading(P) {
    const N = this.nodes, a = N[this.cur], b = N[this.last];
    if (a && b && a.nb.includes(this.last)) return V.norm([a.x - b.x, 0, a.z - b.z]);
    return [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)];
  },
  // 前へ進む先の段。分かれ道では、左右を押して選んだ方（選んでいなければ、まっすぐな方）
  ahead(id, fwd, pick, prev = id === this.cur ? this.last : -1) {
    const N = this.nodes, at = N[id], right = [-fwd[2], 0, fwd[0]], l = [];
    for (const b of at.nb) { if (b === prev) continue; const d = V.norm([N[b].x - at.x, 0, N[b].z - at.z]); if (V.dot(d, fwd) > -0.6) l.push({ b, d, side: V.dot(d, right), front: V.dot(d, fwd), balcony: N[b].g.tag === 'balcony' }); }
    if (!l.length) return null;
    if (pick) { const s = l.filter((c) => c.side * pick > 0.3); if (s.length) return s.sort((a, b) => b.side * pick - a.side * pick)[0]; }
    const main = l.filter((c) => !c.balcony); return (main.length ? main : l).sort((a, b) => b.front - a.front)[0];
  },
  // 手すり（見た目）。手すりのある段の、外の縁と内の縁に柱を立てる。枝へつながる側は空けておく
  rails() {
    const N = this.nodes, RAIL = [0.98, 0.82, 0.32];
    for (const o of N) {
      if (!o.guard || o.g.tag !== 'stair') continue;
      for (const b of o.nb) {      // 次の段への向きを使って、段の左右の縁に柱を 2 本ずつ
        if (b < o.g.id) continue;
        const q = N[b], t = V.norm([q.x - o.x, 0, q.z - o.z]), side = [-t[2], 0, t[0]];
        for (const s of [-1, 1]) {
          const ex = o.x + side[0] * s * 2.15, ez = o.z + side[2] * s * 2.15;
          if (N.some((r) => r !== o && r !== q && Math.abs(r.y - o.y) < 1.2 && Math.hypot(r.x - ex, r.z - ez) < 1.6)) continue;      // 枝や踊り場の入り口はふさがない
          for (const u of [-0.45, 0.45]) World.add(ex + t[0] * u, o.y + 0.45, ez + t[2] * u, 0.07, 0.45, 0.07, RAIL, MAT.PLAIN, false);
          World.add(ex, o.y + 0.95, ez, Math.abs(t[0]) * 0.55 + 0.07, 0.06, Math.abs(t[2]) * 0.55 + 0.07, RAIL, MAT.FLAT, false);
        }
      }
    }
  },
  // 手すりのある段の上にいるか（落ちそうな時に、もとの場所へ戻すため）
  guarded(p, hh) {
    const y = p[1] - hh;
    return this.nodes.some((o) => o.guard && Math.abs(o.y - y) < 0.6 && Math.abs(o.x - p[0]) < 3.4 && Math.abs(o.z - p[2]) < 3.4);
  },

  // 前へ進むと、階段に沿って走る。分かれ道は、左右を押すと（少し前からでも）そちらへ曲がる。
  // 後ろを押すと、階段を上る。階段から離れたい時は、跳ぶ（空中では、押した向きにそのまま動く）
  steer(P, w, input, dt) {
    if (!w[0] && !w[2]) return w;
    const g = Course.under(P.p[0], P.p[1] - P.hh, P.p[2]), N = this.nodes;
    if (!g || g.id === undefined || !N[g.id]) return w;
    if (g.id !== this.cur && !(g.id === this.last && input.f >= 0 && N[this.cur])) { if (this.pick && this.cur >= 0 && N[this.cur].nb.length > 2) { this.pick = 0; this.pickT = 0; } this.last = this.cur; this.cur = g.id; }      // 前へ進む間は、ひとつ前の段の板に足がかかっても戻らない。分かれ道を過ぎたら、選んだ向きは忘れる
    const at = N[g.id], dir = (o) => V.norm([o.x - P.p[0], 0, o.z - P.p[2]]);
    if (at.g.tag === 'balcony' && input.f >= 0) return dir(at);      // 踊り場に乗ったら、ドアへまっすぐ（階段へ引き返さない）
    let best = -1, bd = -2, turn = false;
    if (input.f < 0) { for (const b of at.nb) { const d = dir(N[b]), k = d[0] * w[0] + d[2] * w[2]; if (k > bd) { bd = k; best = b; } } }      // 後ろへ：押した向きにいちばん近い段へ
    else { const c = this.ahead(this.cur, this.heading(P), this.pick); best = c ? c.b : -1; turn = c && this.pick && c.side * this.pick > 0.3; if (best < 0) for (const b of at.nb) { const d = dir(N[b]), k = d[0] * w[0] + d[2] * w[2]; if (k > bd) { bd = k; best = b; } } }
    if (best < 0) return w;
    let prev = input.f < 0 ? g.id : this.cur, cur = best;      // その向きに、もう 1 段先
    if (!turn && input.f >= 0) {      // 次の段が分かれ道で、そちらを選んでいれば、そちらへ。曲がらない時だけ、もう 1 段先をめざして滑らかに
      const fwd = V.norm([N[cur].x - N[prev].x, 0, N[cur].z - N[prev].z]), c = this.ahead(cur, fwd, this.pick, prev);
      if (c && c.front > 0.85 && !(c.balcony && !(this.pick && c.side * this.pick > 0.3))) { prev = cur; cur = c.b; }      // 急な曲がり角の先は、めざさない（角を空中で横切って落ちないように）
    }
    const t = dir(N[cur]);
    if (input.f >= 0) { const sp = Math.hypot(P.v[0], P.v[2]); P.v[0] = t[0] * sp; P.v[2] = t[2] * sp; }      // 走る向きを、いつも階段の向きにそろえる（分かれ道や曲がり角でも、すぐ曲がる）
    if (input.f > 0) { const a = Math.atan2(-t[0], -t[2]); P.yaw += Math.atan2(Math.sin(a - P.yaw), Math.cos(a - P.yaw)) * (1 - Math.exp(-(View.bird ? 3 : 4) * dt)); }      // 前へ進む間は、見る向き（鳥瞰ではカメラ）も階段に合わせて回す
    return t;
  },

  // この先の分かれ道を知らせる文
  // この先 8 歩以内の分かれ道（{ k: 何歩先, s: 枝のある側 -1 左 / 1 右, door }）。なければ null
  fork(most = 8) {
    const P = Player, N = this.nodes;
    if (!P.grounded || this.cur < 0 || !N[this.cur]) return null;
    let id = this.cur, fwd = this.heading(P), prev = this.last;
    for (let k = 0; k <= most; k++) {
      const at = N[id], right = [-fwd[2], 0, fwd[0]], opts = at.nb.filter((b) => b !== prev).map((b) => ({ b, d: V.norm([N[b].x - at.x, 0, N[b].z - at.z]) })).filter((c) => V.dot(c.d, fwd) > -0.6);
      if (opts.length > 1) { const c = opts.find((c) => Math.abs(V.dot(c.d, right)) > 0.3); return c ? { k, s: Math.sign(V.dot(c.d, right)), door: N[c.b].g.tag === 'balcony' } : null; }
      if (!opts.length) return null;
      const nx = opts.sort((a, b) => V.dot(b.d, fwd) - V.dot(a.d, fwd))[0];
      prev = id; fwd = nx.d; id = nx.b;
    }
    return null;
  },
  // 階段（段・踊り場）の上に立っているか
  onStair() {
    const P = Player; if (!P.grounded) return false;
    const g = Course.under(P.p[0], P.p[1] - P.hh, P.p[2]);
    return !!(g && g.id !== undefined && this.nodes[g.id]);
  },
  // 左右を押した時：次の分かれ道で、そちらへ曲がると決める（分かれ道を過ぎるまでおぼえておく。反対を押せば反対に）
  choose(s) { this.pick = s; this.pickT = 1; },

  forkText() {
    const P = Player, N = this.nodes;
    if (!P.grounded || this.cur < 0 || !N[this.cur]) return '';
    let id = this.cur, fwd = this.heading(P), prev = this.last;
    for (let k = 0; k < 16; k++) {
      const at = N[id], right = [-fwd[2], 0, fwd[0]], opts = at.nb.filter((b) => b !== prev).map((b) => ({ b, d: V.norm([N[b].x - at.x, 0, N[b].z - at.z]) })).filter((c) => V.dot(c.d, fwd) > -0.6);
      if (opts.length > 1) {
        const side = opts.filter((c) => Math.abs(V.dot(c.d, right)) > 0.3).map((c) => ({ s: Math.sign(V.dot(c.d, right)), door: N[c.b].g.tag === 'balcony' }))[0];
        if (!side) return '';
        if (k > 8) return '';      // 数歩先まで来たら知らせる
        const left = side.s < 0, what = side.door ? 'ドア' : 'となりの階段', key = Touch.on ? (left ? 'スティックを左' : 'スティックを右') : (left ? '← キー' : '→ キー');
        if (this.pick === side.s) return `<em>${left ? '◀ 左へ曲がる！' : '右へ曲がる！ ▶'}</em>`;
        if (this.pick) return `まっすぐ進む（${key}で${what}へ）`;
        return left ? `◀ 左に${what}（${key}）` : `（${key}）右に${what} ▶`;
      }
      if (!opts.length) return '';
      const nx = opts.sort((a, b) => V.dot(b.d, fwd) - V.dot(a.d, fwd))[0];
      prev = id; fwd = nx.d; id = nx.b;
    }
    return '';
  },

  // 主人公のいる段（いなければ、近くの段）
  here() {
    const P = Player, g = Course.plog;
    if (g && g.id !== undefined) return g.id;
    return -1;
  },
  // 主人公の段から、階段をたどった段数
  measure() {
    const N = this.nodes.length; if (!this.dist || this.dist.length !== N) this.dist = new Int32Array(N);
    this.dist.fill(1e6); if (this.from < 0) return;
    const q = [this.from]; this.dist[this.from] = 0;
    for (let h = 0; h < q.length; h++) { const a = q[h], d = this.dist[a] + 1; for (const b of this.nodes[a].nb) if (this.dist[b] > d) { this.dist[b] = d; q.push(b); } }
  },

  begin() {
    const CO = Course, n = CO.n;
    this.from = 0; this.distT = 0; this.spawnT = 4; this.cur = this.last = -1; this.pick = 0; this.pickT = 0; this.measure();      // 最初の狼は、少ししてから上から来る。下から上ってくる狼は、もっと後から
  },
  // 狼を 1 頭、主人公から階段で far 段くらい離れた所に置く（below なら下、そうでなければ上）
  spawn(below, far = 30) {
    const P = Player, l = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const d = this.dist[i], o = this.nodes[i];
      if (d < far - 8 || d > far + 14 || o.g.tag === 'balcony' || o.g.tag === 'start') continue;
      if ((o.y < P.p[1] - 1) !== below || Math.hypot(o.x - P.p[0], o.y - P.p[1], o.z - P.p[2]) < 14) continue;
      l.push(i);
    }
    if (!l.length) return null;
    const id = l[Math.floor(Math.random() * l.length)], o = this.nodes[id];
    const e = Enemies.make(o.x, o.y, o.z, 'wolf');
    Object.assign(e, { course: true, stair: true, node: id, log: o.g, state: 'chase', yaw: 0, cool: 0.8, t: 0, hp: 1, max: 1 });
    Enemies.list.push(e); Game.dust([o.x, o.y + 0.5, o.z], 8, 5);
    return e;
  },

  // 60Hz
  update(dt) {
    const CO = Course, P = Player, n = CO.n;
    const h = this.here(); if (h >= 0 && h !== this.from) { this.from = h; this.distT = 0; }
    if ((this.distT -= dt) <= 0) { this.distT = 0.2; this.measure(); }
    // 離れすぎた狼は消して、近くに新しく出す。上からも下からも来る
    Enemies.list = Enemies.list.filter((e) => !(e.stair && e.state !== 'hop' && (this.dist[e.node] > 130 || Math.hypot(e.p[0] - P.p[0], e.p[1] - P.p[1], e.p[2] - P.p[2]) > 110)));
    if (CO.done || Game.dead) return;
    const wolves = Enemies.list.filter((e) => e.stair && Enemies.alive(e)).length, want = Math.min(8, 3 + (n >> 1) + Math.floor(CO.time / 40));
    if ((this.spawnT -= dt) <= 0 && wolves < want) {
      this.spawnT = Math.max(1.5, 4.5 - n * 0.25);
      const below = CO.time > Math.max(4, 8 - n * 0.4) && Enemies.list.filter((e) => e.stair && e.p[1] < P.p[1]).length <= wolves / 2;
      if (this.spawn(below, below ? 48 + Math.random() * 24 : 20 + Math.random() * 12)) { if (wolves === 0) Sound.howl(0.8); else Sound.howl(0.35); }
    }
  },

  think(e, dt) {
    const CO = Course, P = Player, n = CO.n, N = this.nodes;
    const d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]) || 0.01, to = (s) => { e.state = s; e.t = 0; };
    const face = (x, z, r = 12) => { const a = Math.atan2(e.p[0] - x, e.p[2] - z); e.yaw += Math.atan2(Math.sin(a - e.yaw), Math.cos(a - e.yaw)) * (1 - Math.exp(-r * dt)); };
    if (e.state === 'hop') {                            // 段から段へ跳ぶ
      const a = e.arc; a.t += dt; const k = Math.min(1, a.t / a.T);
      e.p = [lerp(a.from[0], a.end[0], k), a.from[1] + a.vy * a.t - GRAVITY * a.t * a.t / 2, lerp(a.from[2], a.end[2], k)];
      if (k >= 1) { e.node = a.node; e.log = N[a.node].g; e.p = a.end.slice(); e.cool = Math.max(e.cool, 0.3); to('chase'); Sound.step(0.5); Game.dust(e.p, 5, 4); }
      return;
    }
    if (e.state === 'coil') {                           // ため。この間に離れる
      face(P.p[0], P.p[2]);
      if (e.t > Math.max(0.3, 0.5 - n * 0.02)) { e.struck = false; to('pounce'); Sound.bark(0.8); }
      return;
    }
    if (e.state === 'pounce') {                         // とびかかる
      const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)], x = e.p[0] + f[0] * 12 * dt, z = e.p[2] + f[1] * 12 * dt, g = CO.under(x, e.p[1], z) || CO.under(x, e.p[1] - SPIRAL.drop, z);
      if (g) { e.p[0] = x; e.p[2] = z; e.p[1] = g.y; if (g.id !== undefined) { e.node = g.id; e.log = g; } }
      e.lift = Math.sin(clamp(e.t / 0.26, 0, 1) * Math.PI) * 0.6;
      if (e.t > 0.26) { if (flat < 3.2 && !Game.dead && !CO.done) { CO.score += 5; Game.sfx('あぶない!', 1.1); } e.cool = 0.8 + Math.random() * 0.6; e.lift = 0; to('chase'); }
      return;
    }
    if (Game.dead || CO.done) return;
    // 近くまで来たら、ためてから、とびかかる
    if (flat < 3 && Math.abs(d[1]) < 1.4 && e.cool <= 0 && P.grounded) { to('coil'); Sound.growl(0.6); return; }
    const sp = Math.min(SPIRAL.wolfMax, SPIRAL.wolf + n * SPIRAL.wolfUp), dist = this.dist, at = dist[e.node];
    // 階段でつながっていない（または遠回り）で、すぐ近くの段にいるなら、跳び移ってくる
    if (P.grounded && CO.plog && CO.plog.id !== undefined && (at > 40 || at >= 1e6) && e.cool <= 0) {
      const g = CO.plog, far = Math.hypot(g.x - e.p[0], g.z - e.p[2]);
      if (far < 16 && g.y - e.p[1] < 6 && g.y - e.p[1] > -26) {
        const away = V.norm([e.p[0] - P.p[0], 0, e.p[2] - P.p[2]]), end = [P.p[0] + away[0] * 2.5, g.y, P.p[2] + away[2] * 2.5], dy = Math.max(0, g.y - e.p[1]) + 2.5, drop = g.y - e.p[1];
        let vy = Math.sqrt(2 * GRAVITY * dy), T = vy / GRAVITY + Math.sqrt(2 * (dy - drop) / GRAVITY);
        if (far / T > 15) { T = far / 15; vy = (drop + GRAVITY * T * T / 2) / T; }
        e.arc = { vy, T, from: e.p.slice(), end, node: g.id, t: 0 }; e.yaw = Math.atan2(e.p[0] - end[0], e.p[2] - end[2]); to('hop'); Sound.bark(0.6); e.cool = 1.5;
        return;
      }
    }
    // 階段をたどって、主人公に近づく
    let next = -1;
    if (at > 0 && at < 1e6) { for (const b of N[e.node].nb) if (dist[b] < at && (next < 0 || dist[b] < dist[next])) next = b; }
    const goal = next >= 0 ? N[next] : at === 0 ? { x: P.p[0], y: N[e.node].y, z: P.p[2] } : null;
    if (!goal) return;
    const gx = goal.x - e.p[0], gz = goal.z - e.p[2], l = Math.hypot(gx, gz), mv = sp * dt;
    face(goal.x, goal.z);
    if (at === 0 && flat < 1.6) return;
    if (l <= mv) { e.p[0] = goal.x; e.p[2] = goal.z; e.p[1] = goal.y; if (next >= 0) { e.node = next; e.log = N[next].g; } }
    else { e.p[0] += gx / l * mv; e.p[2] += gz / l * mv; if (next >= 0) e.p[1] = lerp(e.p[1], goal.y, Math.min(1, mv / l)); }
    e.step += sp * dt * 1.6;
  },

  // 白い床で受け止めたら、近くの階段までの短い階段をかける
  bridge(g) {
    const S = SPIRAL; let best = -1, bl = 1e9;
    for (let i = 0; i < this.nodes.length; i++) {      // 床の外にあって、ゆるい階段でつなげる段（下りなら、なおよい）
      const o = this.nodes[i]; if (o.g === g || o.g.tag === 'balcony' || o.g.tag === 'net') continue;
      const h = Math.hypot(o.x - g.x, o.z - g.z), dy = o.y - g.y; if (h < g.L + 2.5 || h > 70) continue;
      const steps = (h - g.L - 1) / S.gap; if (Math.abs(dy) > steps * 0.5) continue;
      const l = h + (dy > 0 ? dy * 3 : 0); if (l < bl) { bl = l; best = i; }
    }
    g.id = this.nodes.length; this.nodes.push({ x: g.x, y: g.y, z: g.z, g, nb: [] });
    if (best < 0) return;
    const o = this.nodes[best], dx = o.x - g.x, dz = o.z - g.z, l = Math.hypot(dx, dz), u = [dx / (l || 1), dz / (l || 1)], s0 = Math.min(l, g.L + 1);
    const m = Math.max(1, Math.ceil((l - s0) / S.gap)), dy = (o.y - g.y) / (m + 1);
    let p = g.id;
    for (let k = 1; k <= m; k++) { const t = s0 + (l - s0) * (k - 1) / m; const q = this.step(g.x + u[0] * t, g.y + dy * k, g.z + u[1] * t, k % 2 ? STEP_B : STEP_A, 'stair', SPIRAL.tread, [-u[1], u[0]]); this.link(p, q); p = q; }
    this.link(p, best);
    this.measure();
  },

  guide() {
    const t = Course.time;
    if (Game.dead) return '';
    if (t < 6) return '<b>らせん階段</b>前へ進むだけで、階段に沿って駆け下りる。分かれ道は ← → で曲がる。狼に触られたら終わり！';
    if (t < 12) return '<b>ドアは踊り場に</b>階段の外に張り出した、光の柱が立つ青い踊り場に乗れば次へ';
    if (t < 18) return '<b>挟まれたら跳べ</b>下の段や、となりの階段へ跳び移って逃げろ。着地する所に輪が出る';
    return '';
  },
};
