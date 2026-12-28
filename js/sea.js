'use strict';
// 海。街と夜の街のまわりは崖で、その下に深い海がある。飛び込むと、敵が陸のロボから海の生き物に入れ替わる
//   shark : 群れでまわりを回り、口を開けてから噛みつく。水面の近くでは背びれが見える
//   orca  : 速い。鳴いてから一直線に突っ込む。水面の近くや空中にいると、下から跳び上がってくる
//   whale : とても大きい。口を開けて吸いこむ。のみこまれると、潮といっしょに空へ吹き上げられる。吸った後は隙ができる
const SEA = {
  level: -26, bed: -72,           // 水面と海底の高さ m（街の地面が 0）
  reach: 170,                     // 崖からこれより沖へは行けない m
  swim: 15, sprint: 23, rise: 17, // 泳ぐ速さ、全力、浮き上がる速さ m/s
  dash: 50, dashTime: 0.24, again: 0.9,   // ダッシュの速さと時間、1回ぶん戻るまでの秒数
  hop: 17,                        // 水面から短く跳んだ時の速さ
  fog: 74,                        // 水の中で見通せる距離の目安 m
};
KINDS.shark = { color: [0.40, 0.50, 0.60], size: () => 1.45 + Math.random() * 0.3, speed: 1, windup: 1, damage: 1 };
KINDS.orca = { color: [0.11, 0.13, 0.20], size: () => 2.5, speed: 1, windup: 1, damage: 1.5 };
KINDS.whale = { color: [0.30, 0.42, 0.62], size: () => 5, speed: 1, windup: 1, damage: 1.7 };
const PEARL = [0.94, 0.96, 0.97], GUM = [0.70, 0.20, 0.26], FOAM = [0.86, 0.96, 1.0], CORAL = [[0.95, 0.42, 0.42], [0.98, 0.66, 0.36], [0.92, 0.50, 0.74], [0.60, 0.46, 0.86], [0.98, 0.84, 0.46]], WEED = [[0.16, 0.46, 0.34], [0.26, 0.56, 0.32]];

const Sea = {
  in: false, zone: false, float: false, age: 0, dashR: 0, bubT: 0, bubbles: [], schools: [], spouts: [], label: '',

  reset() { Object.assign(this, { in: false, zone: false, float: false, age: 0, dashR: 0, bubbles: [], schools: [], spouts: [] }); },
  out: (x, z) => Math.max(Math.abs(x), Math.abs(z)),
  over(x, z) { return !!World.deep && this.out(x, z) > ISLAND; },
  // 足場の高さ。水の上から見る時は、海底ではなく水面
  floor(x, y, z) { const f = World.floorBelow(x, y, z); return this.over(x, z) && y >= SEA.level - 0.5 ? Math.max(f, SEA.level) : f; },

  // ---- 地形 ----
  build() {
    const add = World.add.bind(World), S = ISLAND, rnd = makeRng(808), R = (a, b) => a + (b - a) * rnd(), pick = (a) => a[Math.floor(rnd() * a.length)];
    add(0, SEA.bed, 0, S, -SEA.bed, S, [0.5, 0.5, 0.55], MAT.GROUND);                                           // 街をのせた岩。側面が崖になる
    World.boxes.push({ x: 0, y: SEA.level - 0.05, z: 0, hx: 3000, hy: 0.05, hz: 3000, color: [0.1, 0.5, 0.6], mat: MAT.GROUND });      // 水面
    World.boxes.push({ x: 0, y: SEA.bed - 1, z: 0, hx: 3000, hy: 1, hz: 3000, color: [0.8, 0.74, 0.56], mat: MAT.GROUND });            // 海底
    // 四方の崖それぞれに。u は崖に沿った位置、d は崖からの距離
    const at = (side, u, d) => side === 0 ? [u, S + d] : side === 1 ? [u, -S - d] : side === 2 ? [S + d, u] : [-S - d, u];
    for (let side = 0; side < 4; side++) {
      const along = side < 2, box = (u, y, d, a, h, b, col, mat, solid) => { const [x, z] = at(side, u, d); add(x, y, z, along ? a : b, h, along ? b : a, col, mat, solid); };
      for (const u of [-145, -29, 87, 203]) {                                                                    // 飛び込み台と、青い旗。道の突き当たりにある
        box(u, -0.7, 4.5, 2.6, 0.85, 4.5, C.yellow); box(u, 0.15, 8.7, 2.6, 0.12, 0.3, C.vermilion);
        for (const s of [-1, 1]) { box(u + s * 4.4, 0, -1.2, 0.16, 13, 0.16, C.white); box(u + s * 6.1, 8.6, -1.2, 1.6, 4, 0.1, s < 0 ? C.teal : C.white, MAT.PLAIN, false); }
      }
      for (let n = 0; n < 9; n++) box(R(-S, S), SEA.bed, R(2, 6), R(5, 13), R(8, 34), R(3, 7), pick(ROCKS), MAT.ROCK);      // 崖の根もとの岩
      for (let n = 0; n < 26; n++) {                                                                             // 海底の岩。大きい岩には段がある
        const u = R(-S - 60, S + 60), d = R(18, 150), w = R(2, 7), h = R(2, 13), c = pick([[0.44, 0.50, 0.58], [0.52, 0.50, 0.56], [0.40, 0.46, 0.50]]);
        box(u, SEA.bed, d, w, h, w * R(0.7, 1.2), c, MAT.ROCK); if (h > 7) box(u + R(-1, 1), SEA.bed + h, d, w * 0.62, h * 0.5, w * 0.6, c, MAT.ROCK);
      }
      for (let n = 0; n < 60; n++) {                                                                             // サンゴ
        const u = R(-S - 40, S + 40), d = R(6, 110), c = pick(CORAL), h = R(1, 3.4), w = R(0.25, 0.5);
        box(u, SEA.bed, d, w, h, w, c, MAT.SOFT, false);
        for (const s of [-1, 1]) { box(u + s * w * 2.6, SEA.bed + h * 0.45, d, w * 1.7, w * 1.2, w * 0.8, c, MAT.SOFT, false); box(u + s * w * 3.6, SEA.bed + h * 0.45, d, w * 0.75, h * R(0.4, 0.8), w * 0.75, c, MAT.SOFT, false); }
      }
      for (let n = 0; n < 34; n++) {                                                                             // 海草の林
        const u = R(-S - 20, S + 20), d = R(8, 90), c = pick(WEED);
        for (let k = 0; k < 3; k++) { const h = R(9, 24), x = u + R(-2.4, 2.4), z = d + R(-2.4, 2.4); box(x, SEA.bed, z, 0.16, h, 0.16, c, MAT.SOFT, false); for (let y = 2; y < h; y += 3.2) box(x + (y % 2 > 1 ? 0.6 : -0.6), SEA.bed + y, z, 0.6, 1.5, 0.08, c, MAT.SOFT, false); }
      }
      // 沈んだ船。1つの崖に1そう
      const u = R(-120, 120), d = 62, W = [0.42, 0.31, 0.25], y = SEA.bed;
      box(u, y, d, 15, 2, 4.4, W); for (const s of [-1, 1]) { box(u, y + 2, d + s * 4, 15, 4.5, 0.5, W); for (let k = -2; k <= 2; k++) box(u + k * 5.5, y + 6.5, d + s * 4, 0.35, 1.6, 0.6, W); }
      box(u + 11, y + 2, d, 4, 9, 4, W); box(u - 15.8, y + 1.5, d, 1.6, 6, 2.6, W); box(u - 20, y + 6.5, d, 4, 0.7, 0.5, W);
      box(u - 4, y + 2, d, 0.6, 24, 0.6, W); box(u - 4, y + 19, d, 0.4, 0.5, 7, W); box(u - 4, y + 12, d - 3, 0.12, 6.5, 3.2, [0.78, 0.76, 0.68], MAT.PLAIN, false);
    }
  },

  // ---- 泳ぐ（120Hz。js/player.js の動きの代わり）----
  // 水に入っていれば動かして true
  swim(P, dt, input) {
    if (!this.in) return false;
    const v = P.v, top = SEA.level, look = P.look(), w = P.wish(input), bird = View.bird;
    P.was = P.p.slice(); P.eye = damp(P.eye, 0, 12, dt);
    this.dashR += dt; if (P.dashes < TUNE.dashes && this.dashR > SEA.again) { P.dashes++; this.dashR = 0; }

    let d = bird ? w.slice() : [0, 0, 0];                                                       // 一人称では、見ている方へ泳ぐ。上も下も
    if (!bird && (input.f || input.r)) { const r = [Math.cos(P.yaw), 0, -Math.sin(P.yaw)]; d = V.norm(look.map((x, i) => x * input.f + r[i] * input.r)); }
    this.float = P.p[1] > top - 0.9 && v[1] < 12 && P.dashT <= 0;
    if (P.charging && !this.float) { P.charging = false; P.charge = 0; }
    if (this.float) {                                                                           // 水面。陸と同じように、ためて跳べる
      if (input.jump || input.jumpPressed) { P.charging = true; P.charge = Math.min(1, P.charge + dt / TUNE.chargeTime); }
      else if (P.charging) { const c = P.charge; P.jump(input); P.v[1] = Math.max(P.v[1], SEA.hop); this.leave(0.5 + c * 0.5); return false; }
    }
    if (input.dashPressed && P.dashes > 0) {
      let go = bird && (w[0] || w[2]) ? w : look; const e = bird && this.near(26);              // 鳥瞰では、近くの敵へ向かう
      if (e) go = V.norm(e.p.map((x, i) => x - P.p[i]));
      P.dashes--; this.dashR = 0; P.dashT = SEA.dashTime; P.dashDir = go.slice(); P.charging = false; P.charge = 0; Game.onDash(); this.puff(P.p, 14, 3);
    }
    if (P.dashT > 0) {
      P.dashT -= dt; for (let i = 0; i < 3; i++) v[i] = P.dashDir[i] * SEA.dash;
      if (P.dashT <= 0) for (let i = 0; i < 3; i++) v[i] *= 0.6;
    } else {
      const sp = (input.sprint ? SEA.sprint : SEA.swim) * Surge.pace(), to = d.map((x) => x * sp);
      if (input.hitPressed) { v[1] = Math.min(v[1], -27); this.float = false; Sound.whoosh(0.6); this.puff(P.p, 10, 3); }
      if (this.float) { if (to[1] > -5) to[1] = clamp((top - 0.35 - P.p[1]) * 6, -4, 9); }
      else if (input.jump) to[1] = SEA.rise;
      else if (bird) { const e = this.near(45); if (e) to[1] = clamp((e.p[1] - P.p[1]) * 1.4, -10, 10); }      // 鳥瞰では上下が分かりにくいので、敵の深さに自然に合わせる
      const far = this.out(P.p[0], P.p[2]) - ISLAND - SEA.reach;                                // 沖から押し戻す潮
      if (far > 0) { const i = Math.abs(P.p[0]) > Math.abs(P.p[2]) ? 0 : 2; to[i] = -Math.sign(P.p[i]) * (6 + far); Level.tell('tide', '<b>沖の潮</b>これより先へは行けない'); }
      const k = 1 - Math.exp(-3.4 * dt); for (let i = 0; i < 3; i++) v[i] += (to[i] - v[i]) * k;
    }

    const n = Math.max(1, Math.ceil(V.len(v) * dt / 0.3)), h = dt / n;
    for (let s = 0; s < n; s++) {
      const solids = P.near(1); P.moveFlat(0, v[0] * h, solids); P.moveFlat(2, v[2] * h, solids);
      if (P.moveAxis(1, v[1] * h, solids)) v[1] = 0;
    }
    Object.assign(P, { grounded: false, airTime: 0.3, fallFrom: P.p[1], canDouble: true, slamming: false, wall: null, wallStamina: TUNE.wallTime });
    if (P.p[1] > top - 0.2) { if (v[1] > 9) { this.leave(0.5); return true; } P.p[1] = top - 0.2; v[1] = Math.min(v[1], 0); }      // 勢いがあれば、そのまま空中へ
    if (!this.over(P.p[0], P.p[2])) this.leave(0);
    return true;
  },

  // 飛び込む
  enter(P) {
    const sp = -P.v[1], p = [P.p[0], SEA.level + 0.1, P.p[2]], k = clamp(sp / 60, 0.25, 1), slam = P.slamming, boss = !!Level.c.boss;
    if (Ride.kind === 'rhino') { if (Ride.rhino) { Ride.rhino.state = 'gone'; Ride.rhino.t = 0; } Ride.rhino = null; }
    if (Ride.kind) { Ride.kind = null; Ride.cruise = false; Ride.cool = 1.5; }                  // 乗り物は、しばらくして陸にまた現れる
    Sound.dive(k); Game.sfx(k > 0.6 ? 'ドッボォォン!!' : 'ザブーン!!', 1.2 + k); Game.dust(p, 30 + k * 50, 10 + k * 16, FOAM); Game.dust(p, 14, 7); Game.addShake(k * 0.5);
    this.spouts.push({ p, t: 0, r: 0.8 + k * 1.4, h: 5 + k * 13 }); this.puff(P.p, 24, 5);
    if (boss) {                                                                                 // ボス戦の間は、潮に押し戻される
      const i = Math.abs(P.p[0]) > Math.abs(P.p[2]) ? 0 : 2, back = [0, 47, 0]; back[i] = -Math.sign(P.p[i]) * 24;
      const c = [-145, -29, 87, 203].find((u) => Math.abs(P.p[2 - i] - u) < 4); if (c !== undefined) back[2 - i] = P.p[2 - i] < c ? -9 : 9;      // 飛び込み台の下なら、横へそらす
      P.shove(back); P.v = back.slice(); P.p[1] = SEA.level + 0.5; P.was = P.p.slice(); P.canDouble = true; P.dashes = TUNE.dashes; P.fallFrom = P.p[1]; this.spouts.push({ p, t: 0, r: 2, h: 40 });
      Game.sfx('ザッバァァン!!', 1.9); Level.noteT = 4; Level.note = '<b>ボスが待っている！</b>潮に押し戻された。海で戦えるのは、ボスのいないレベル'; return;
    }
    Object.assign(this, { in: true, dashR: 0 }); Object.assign(P, { slamming: false, dashT: 0, wall: null, charging: false, charge: 0, grounded: false });
    if (!this.zone) {                                                                           // 陸の敵はいなくなり、海の生き物が近づいてくる
      this.zone = true; let n = 0; Shots.list = []; Attacks.list = []; Attacks.waves = [];
      for (const e of Enemies.list) if (e.state !== 'fly') { e.state = 'gone'; e.mark = null; e.t = Level.c.respawn - 0.3 - n++ * 0.5; }
      for (const c of Cells.list) { c.p = null; c.t = CELL.again - 0.5; }
      Enemies.calm = 2; this.shoal();
    } else if (k > 0.4) Enemies.blast(...P.p, 5 + k * 7 + (slam ? 5 : 0), 24, null, slam ? 3 : 1);      // 高い所から飛び込んだ衝撃
    Level.tell('sea', (Touch.on ? '<b>海の中</b>' + (View.bird ? '「もぐる」で深く、' : '見ている方へ泳ぐ。') + '「ジャンプ」を押し続けると浮き上がる。水面でためて大ジャンプすれば陸へ戻れる' : '<b>海の中</b>' + (View.bird ? 'F で深く、' : '見ている方へ泳ぐ。') + 'スペースを押し続けると浮き上がる。水面でためて大ジャンプすれば陸へ戻れる'));
    if (Level.noteT > 0 && Level.note.startsWith('<b>海の中')) Level.noteT = Math.max(Level.noteT, 7);
  },
  leave(k) {
    this.in = this.float = false; const P = Player, p = [P.p[0], SEA.level + 0.1, P.p[2]]; Object.assign(P, { grounded: false, airTime: 0, canDouble: true, dashes: TUNE.dashes, fallFrom: P.p[1] });
    if (k) { Sound.splash(0.5 + k * 0.5); Game.dust(p, 16 + k * 26, 8 + k * 9, FOAM); this.spouts.push({ p, t: 0, r: 0.6 + k * 0.5, h: 4 + k * 5 }); }
  },
  // 陸に上がった
  land() {
    this.zone = false; let n = 0; for (const e of Enemies.list) if (e.sea) { e.state = 'gone'; e.sea = false; e.t = Level.c.respawn - 0.4 - n++ * 0.4; }
    for (const c of Cells.list) { c.p = null; c.t = CELL.again - 0.5; } Enemies.calm = Math.max(Enemies.calm, 1.5);
  },
  // いちばん近い海の敵
  near(max) { let b = null, m = max; for (const e of Enemies.list) if (e.sea && Enemies.alive(e)) { const l = Math.hypot(e.p[0] - Player.p[0], e.p[1] - Player.p[1], e.p[2] - Player.p[2]); if (l < m) { m = l; b = e; } } return b; },

  // ---- 60Hz ----
  step(dt) {
    if (!World.deep) return;
    const P = Player; this.age += dt;
    if (this.zone && P.grounded && P.p[1] > SEA.level + 8) this.land();
    if (this.age > 9 && Level.noteT <= 0 && !Level.c.boss) Level.tell('cliff', '<b>町のはしは崖</b>青い旗の飛び込み台から海へ飛び込むと、サメやシャチ、クジラと戦える');
    for (const s of this.spouts) s.t += dt; this.spouts = this.spouts.filter((s) => s.t < 1);
    for (const b of this.bubbles) { b.t += dt; b.p[0] += (b.v[0] + Math.sin(b.t * 5 + b.k) * 0.5) * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt; b.v[0] *= 0.96; b.v[2] *= 0.96; b.v[1] = damp(b.v[1], 4 + b.k % 2, 3, dt); }
    this.bubbles = this.bubbles.filter((b) => b.t < 2.6 && b.p[1] < SEA.level - 0.1);
    if (!this.in) return;
    if ((this.bubT -= dt * (1 + V.len(P.v) * 0.12)) < 0) { this.bubT = 0.5; this.puff([P.p[0], P.p[1] - 0.2, P.p[2]], 2, 1); }
    for (const s of this.schools) { s.a += dt * s.w; if (Math.hypot(s.c[0] - P.p[0], s.c[2] - P.p[2]) > 95) this.move(s); }
  },
  puff(p, n, sp) { for (let i = 0; i < n; i++) this.bubbles.push({ p: p.map((x) => x + (Math.random() - 0.5) * 1.2), v: [(Math.random() - 0.5) * sp * 2, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp * 2], s: 0.04 + Math.random() * 0.1, t: Math.random() * 0.6, k: Math.random() * 9 }); if (this.bubbles.length > 90) this.bubbles.splice(0, this.bubbles.length - 90); },
  // 小魚の群れ。見た目だけ
  shoal() { this.schools = [0, 1, 2, 3].map((i) => this.move({ i, a: i * 2, w: 0.35 + i * 0.09, col: [C.yellow, [0.98, 0.52, 0.30], [0.55, 0.85, 0.98], [0.95, 0.60, 0.80]][i] })); },
  move(s) { const p = this.spot(22, 50, 4) || [Player.p[0], SEA.bed + 14, Player.p[2]]; s.c = p; return s; },
  // 主人公のまわりの、水の中で空いた場所
  spot(near, far, r) {
    for (let n = 0; n < 50; n++) {
      const a = Math.random() * 6.283, l = near + Math.random() * (far - near), x = Player.p[0] + Math.cos(a) * l, z = Player.p[2] + Math.sin(a) * l, y = clamp(Player.p[1] + (Math.random() - 0.5) * 26, SEA.bed + r + 4, SEA.level - r - 1);
      if (this.out(x, z) < ISLAND + r + 2 || this.out(x, z) > ISLAND + SEA.reach + 20 || World.query(x - r, y - r, z - r, x + r, y + r, z + r).length) continue;
      return [x, y, z];
    }
    return null;
  },

  // ---- 敵 ----
  want(n) { return { shark: Math.min(5, 3 + Math.floor(n / 4)), whale: 1, orca: n < 5 ? 1 : 2 }; },
  spawn(e) {
    const W = this.want(Level.n), n = (k) => Enemies.list.filter((o) => o !== e && o.sea && Enemies.alive(o) && o.kind === k).length;
    const kind = ['whale', 'shark', 'orca'].sort((a, b) => n(a) / W[a] - n(b) / W[b] || (a === 'shark' ? -1 : 0)).find((k) => n(k) < W[k]), big = kind === 'whale', p = kind && this.spot(big ? 46 : 34, big ? 80 : 62, big ? 9 : 3);
    if (!p) { e.state = 'gone'; e.sea = false; e.t = kind ? Level.c.respawn - 1 : -2; return false; }
    Object.assign(e, Enemies.make(...p, kind)); const L = Level.n, hp = big ? 8 + Math.floor(L * 0.8) : kind === 'orca' ? 3 + Math.floor(L / 6) : L < 8 ? 1 : 2;
    Object.assign(e, { sea: true, hp, max: hp, state: 'circle', t: 0, d: V.norm([Player.p[0] - p[0], 0, Player.p[2] - p[2]]), sp: 8, side: Math.random() < 0.5 ? -1 : 1, open: 0, roll: 0, cool: 1 + Math.random() * 2, struck: false });
    if (big && Level.seen.sea) Level.tell('whale', '<b>クジラ</b>口を開けたら吸いこまれる。ダッシュで逃げろ。吸った後は隙だらけで、2倍効く');
    return true;
  },
  // 進む向きを to へなめらかに変えて、sp の速さで泳ぐ。崖、海底、岩、水面をよける
  go(e, to, sp, rate, dt, free = false) {
    const r = e.kind === 'whale' ? 5.5 : e.kind === 'orca' ? 2.4 : 1.2, k = 1 - Math.exp(-rate * dt), l = V.norm(to), q = e.d;
    e.d = V.norm(q.map((x, i) => x + (l[i] - x) * k + (i === 1 ? 0 : 1e-5))); e.sp = damp(e.sp, sp, 4, dt); e.step += e.sp * dt * (e.kind === 'whale' ? 0.28 : 0.75);
    const ahead = e.p.map((x, i) => x + e.d[i] * r * 1.8); if (!free && World.pointHit(ahead)) e.d = V.norm([e.d[0], e.d[1] + 2.5 * dt * 4, e.d[2]]);      // 岩は上へよける
    const turn = Math.atan2(q[0] * e.d[2] - q[2] * e.d[0], q[0] * e.d[0] + q[2] * e.d[2]) / Math.max(dt, 1e-4); e.roll = damp(e.roll, clamp(turn * 0.25, -0.6, 0.6), 4, dt);
    for (let i = 0; i < 3; i++) e.p[i] += (e.d[i] * e.sp + (e.kb ? e.kb[i] : 0)) * dt;
    if (e.kb) for (let i = 0; i < 3; i++) e.kb[i] *= Math.exp(-3 * dt);
    this.keep(e.p, r, free);
  },
  keep(p, r, free) {
    const i = Math.abs(p[0]) > Math.abs(p[2]) ? 0 : 2, s = Math.sign(p[i]) || 1; if (this.out(p[0], p[2]) < ISLAND + r) p[i] = s * (ISLAND + r);
    p[1] = Math.max(p[1], SEA.bed + r); if (!free) p[1] = Math.min(p[1], SEA.level - r * 0.62);
  },

  think(e, dt) {
    const P = Player, d = P.p.map((x, i) => x - e.p[i]), l = V.len(d) || 1, n = d.map((x) => x / l), to = (s) => { e.state = s; e.t = 0; }, L = Level.c, near = Enemies.near(e), wet = this.in || P.p[1] < SEA.level + 1, dead = Game.dead;
    if (Math.hypot(d[0], d[2]) > 125) { e.state = 'gone'; e.sea = false; e.t = L.respawn - 0.5; return; }
    e.yaw = Math.atan2(-e.d[0], -e.d[2]); e.pitch = Math.asin(clamp(e.d[1], -1, 1));
    const hit = (r, dmg, push, up, word) => { if (e.struck || dead || l > r) return false; e.struck = true; Game.hurt(L.damage * dmg, [e.d[0] * push, up, e.d[2] * push]); if (word) Game.sfx(word, 1.4); this.puff(P.p, 16, 5); return true; };
    this[e.kind](e, dt, { P, d, l, n, to, L, near, wet, dead, hit });
    if (Enemies.alive(e)) this.touch(e);
  },
  // まわりを回る。水面の外にいる時は、背びれを出して下で待つ
  ring(e, dt, R, sp, rate) {
    const P = Player, i = Enemies.list.indexOf(e), x = e.p[0] - P.p[0], z = e.p[2] - P.p[2], l = Math.hypot(x, z) || 1, a = Math.atan2(z, x) + e.side * (l > R * 1.6 ? 0.25 : 0.7), y = (this.in ? P.p[1] + Math.sin(Game.time * 0.5 + i * 2) * 5 : SEA.level) ;
    this.go(e, [P.p[0] + Math.cos(a) * R - e.p[0], y - e.p[1], P.p[2] + Math.sin(a) * R - e.p[2]], sp, rate, dt);
  },

  shark(e, dt, o) {
    const { l, n, to, L, near, wet, dead } = o, fast = 9 + L.chase * 0.55;
    e.open = damp(e.open, e.state === 'coil' || e.state === 'bite' ? 1 : 0, 9, dt);
    if (e.state === 'coil') { this.go(e, n, 3, 9, dt); if (e.t > Math.max(0.38, L.windup)) { e.struck = false; to('bite'); Sound.whoosh(0.6 * near); this.puff(e.p, 6, 2); } }
    else if (e.state === 'bite') { this.go(e, n, 24 + Math.min(8, Level.n), e.t < 0.25 ? 6 : 1.2, dt); if (o.hit(2.1, KINDS.shark.damage, 11, 3, 'ガブッ!!')) Sound.chomp(1); if (e.t > 0.85 || e.struck) { e.away = [-n[0] + n[2] * e.side, Math.random() - 0.5, -n[2] - n[0] * e.side]; to('away'); } }
    else if (e.state === 'away') { this.go(e, e.away || n, fast, 3, dt); if (e.t > 1.3) { e.cool = 0.8 + Math.random() * 1.5; e.side = -e.side; to('circle'); } }
    else {
      this.ring(e, dt, l > 34 ? 6 : 13 + (Enemies.list.indexOf(e) % 3) * 2.5, l > 30 ? fast + 7 : fast, 2.6);
      if (l < 22 && e.cool <= 0 && Enemies.calm <= 0 && wet && !dead) { Enemies.calm = L.gap; to('coil'); Sound.chomp(0.35 * near); }
    }
  },
  orca(e, dt, o) {
    const { P, d, l, n, to, L, near, wet, dead } = o, high = P.p[1] > SEA.level - 7;
    e.open = damp(e.open, e.state === 'ram' || e.state === 'breach' ? 0.8 : 0, 8, dt);
    if (e.state === 'call') { this.go(e, n, 4, 6, dt); if (e.t > 0.75) { e.struck = false; to('ram'); Sound.whoosh(0.9 * near); this.puff(e.p, 12, 4); } }
    else if (e.state === 'ram') { this.go(e, n, 33 + Math.min(9, Level.n), e.t < 0.3 ? 5 : 0.7, dt); if (Math.random() < dt * 30) this.puff(e.p, 1, 2); if (o.hit(3.2, KINDS.orca.damage, 20, 6, 'ドゴォッ!!')) Sound.thud(1); if (e.t > 1.35) { e.away = [e.d[0], 0, e.d[2]]; to('away'); } }
    else if (e.state === 'under') {                                                             // 真下へもぐりこむ。水面に印が出る
      const T = Math.max(0.9, 1.5 - Level.n * 0.03), at = e.mark ? e.mark.p : P.p; if (!e.mark) e.mark = { p: [P.p[0] + P.v[0] * 0.5, SEA.level + 0.05, P.p[2] + P.v[2] * 0.5], r: 4.5, T };
      this.go(e, [at[0] - e.p[0], SEA.level - 17 - e.p[1], at[2] - e.p[2]], 40, 9, dt); const c = Math.exp(-3 * dt); e.p[0] = lerp(at[0], e.p[0], c); e.p[2] = lerp(at[2], e.p[2], c);
      if (e.t > T) { e.mark = null; e.struck = false; e.vy = 38; e.d = [e.d[0] * 0.15, 1, e.d[2] * 0.15]; e.wetOut = false; to('breach'); Sound.orca(near); }
    } else if (e.state === 'breach') {                                                          // 水面から跳び上がる
      const y0 = e.p[1]; e.vy -= (e.p[1] > SEA.level ? 30 : 0) * dt; e.p[1] += e.vy * dt; e.d = V.norm([e.d[0] + Math.cos(e.yaw) * 0, clamp(e.vy / 24, -1, 1), e.d[2]].map((x, i) => i === 1 ? x : x + (i ? Math.cos(e.yaw) : Math.sin(e.yaw)) * -0.5 * dt)); e.step += dt * 6;
      if ((y0 - SEA.level) * (e.p[1] - SEA.level) < 0) this.crash(e.p, 1.6, near); this.keep(e.p, 2.4, true);
      if (o.hit(3.6, KINDS.orca.damage, 9, 17, 'ザッバァン!!')) Sound.thud(1); if (e.vy < 0 && e.p[1] < SEA.level - 4) { e.away = [e.d[0], -0.4, e.d[2]]; to('away'); }
    } else if (e.state === 'away') { this.go(e, e.away || n, 20, 2.2, dt); if (e.t > 1.7) { e.cool = 1.5 + Math.random() * 2; e.side = -e.side; to('circle'); } }
    else {
      this.ring(e, dt, 24, l > 40 ? 26 : 17, 2);
      if (e.cool <= 0 && Enemies.calm <= 0 && Enemies.skillCalm <= 0 && !dead && l < 48) {
        if (high && (wet || P.p[1] < SEA.level + 13)) { Enemies.skillCalm = L.gap + 2; Enemies.calm = L.gap; e.mark = null; to('under'); Sound.orca(near); Level.tell('orca', '<b>シャチ</b>水面の赤い輪から跳び上がってくる。横へよけろ'); }
        else if (wet && l > 9) { Enemies.skillCalm = L.gap + 1; Enemies.calm = L.gap; to('call'); Sound.orca(0.4 + 0.6 * near); }
      }
    }
  },
  mouth(e) { return e.p.map((x, i) => x + e.d[i] * 12.5 - (i === 1 ? 1.2 : 0)); },
  whale(e, dt, o) {
    const { P, d, l, n, to, L, near, dead } = o, m = this.mouth(e), g = m.map((x, i) => x - P.p[i]), ml = V.len(g) || 1;
    e.open = damp(e.open, e.state === 'inhale' ? 1 : e.state === 'tired' ? 0.55 : e.state === 'sing' ? 0.25 : 0, e.state === 'inhale' ? 3 : 2, dt);
    if (e.state === 'sing') { this.go(e, n, 2, 1.7, dt); if (e.t > 1.5) { to('inhale'); e.struck = false; Sound.suck(0.5 + 0.5 * near); Game.sfx('ゴォォォ…!!', 1.7); } }
    else if (e.state === 'inhale') {                                                            // 吸いこむ。横や後ろにいれば、引っぱられない
      this.go(e, n, 1.5, 0.8, dt); const front = V.dot(n, e.d), k = this.in && !dead && front > 0.45 ? clamp(1 - (ml - 8) / 38, 0, 1) : 0;
      if (k > 0) for (let i = 0; i < 3; i++) P.v[i] += g[i] / ml * (26 + 62 * k) * dt;
      for (let i = 0; i < 2; i++) if (Math.random() < 0.6) { const a = Math.random() * 6.28, r = 3 + Math.random() * 9, s = 12 + Math.random() * 18, x = Math.cos(a) * r, y = Math.sin(a) * r, u = V.norm(V.cross([0, 1, 0], e.d)), p = m.map((v, j) => v + e.d[j] * s + u[j] * x + (j === 1 ? y : 0)); this.bubbles.push({ p, v: m.map((v, j) => (v - p[j]) * 1.9), s: 0.14, t: 1.9, k: 1 }); }
      if (k > 0 && ml < 4.6 && Game.inv <= 0 && P.dashT <= 0) { this.gulp(e, L); to('tired'); return; }
      if (e.t > 2.8) { to('tired'); Sound.whale(0.4 * near); }
    } else if (e.state === 'tired') { this.go(e, l < 16 ? n.map((x) => -x) : e.d, l < 16 ? 3 : 1.5, 1, dt); if (e.t > 3.6) { e.cool = 3.5 + Math.random() * 2; to('circle'); } }
    else {
      if (l < 17) this.go(e, [-d[0] + n[2] * 20, -d[1], -d[2] - n[0] * 20], 9, 1.2, dt); else this.ring(e, dt, 30, l > 50 ? 15 : 8, 0.9);      // 近すぎると体で前が見えなくなるので、離れる
      if (e.t > 3 && Math.random() < dt * 0.12) Sound.whale(0.6 * near);
      if (e.cool <= 0 && Enemies.skillCalm <= 0 && this.in && !dead && l < 46 && l > 20) { Enemies.skillCalm = L.gap + 2.5; Enemies.calm = Math.max(Enemies.calm, 1.5); to('sing'); Sound.whale(0.5 + 0.5 * near); }
    }
  },
  // のみこまれて、潮といっしょに空へ吹き上げられる
  gulp(e, L) {
    const P = Player, x = e.p[0], z = e.p[2]; Sound.chomp(1); Game.hurt(L.damage * KINDS.whale.damage, [0, 0, 0]); if (Game.dead) return;
    P.p = [x, SEA.level + 1, z]; P.was = P.p.slice(); this.leave(1); P.v[0] = P.v[2] = 0; P.v[1] = 56; Game.inv = Math.max(Game.inv, 2); e.p[1] = Math.max(e.p[1], SEA.level - 9);
    this.spouts.push({ p: [x, SEA.level, z], t: 0, r: 2.2, h: 46 }); Game.dust([x, SEA.level, z], 60, 20, FOAM); Sound.dive(1); Game.sfx('プシャアァァッ!!', 2.2); Game.addShake(0.7);
    Level.tell('spout', '<b>潮吹き！</b>空へ吹き上げられた。このまま陸へ飛び移ってもいい');
  },
  crash(p, r, near) { const o = [p[0], SEA.level + 0.1, p[2]]; Sound.splash(near); Game.dust(o, 34, 14, FOAM); this.spouts.push({ p: o, t: 0, r, h: 9 }); this.puff([p[0], SEA.level - 2, p[2]], 14, 5); if (near > 0.6) Game.addShake(0.25); },

  // ダッシュの体当たり
  size: (e) => e.kind === 'whale' ? 6.4 : e.kind === 'orca' ? 2.9 : 1.9,
  touch(e) {
    const P = Player, r = this.size(e); if (P.dashT <= 0 && !P.slamming) return;
    const c = e.p, k = e.kind === 'whale' ? clamp(V.dot(P.p.map((x, i) => x - c[i]), e.d), -9, 10) : 0, q = c.map((x, i) => x + e.d[i] * k), d = q.map((x, i) => x - P.p[i]);
    if (V.len(d) > r + 0.6 || e.dashAt > Game.time) return;
    e.dashAt = Game.time + 0.35; const v = V.norm(P.v); if (Enemies.hit(e, [v[0] * 30, 8 + v[1] * 12, v[2] * 30], 2)) this.puff(q, 14, 6);
  },
  // やられた。くるくる回りながら沈む
  drift(e, dt) {
    const wet = e.p[1] < SEA.level, k = Math.exp(-(wet ? 1.8 : 0.1) * dt); for (let i = 0; i < 3; i++) { e.v[i] *= k; e.p[i] += e.v[i] * dt; } e.v[1] -= (wet ? 6 : 24) * dt; e.step += dt * 2;
    Q.integrate(e.q, e.w.map((x) => x * (e.kind === 'whale' ? 0.06 : 0.3)), dt); this.keep(e.p, 1, true); if (Math.random() < dt * 24) this.puff(e.p, 2, 2);
    if (e.t < (e.kind === 'whale' ? 2.4 : 1.3)) return;
    this.puff(e.p, 40, 7); Game.dust(e.p, 16, 8, FOAM); Sound.pop(Enemies.near(e)); e.state = 'gone'; e.sea = false; e.t = -Math.random() * 2;
  },

  // ---- 描く ----
  draw(t) {
    for (const s of this.spouts) {                                                              // 水柱
      const k = s.t, h = s.h * Math.sin(Math.min(1, k * 1.15 + 0.08) * Math.PI); if (h <= 0.1) continue;
      const tall = s.h > 25, R = s.r * (tall ? 0.7 : 1.5) + k * s.r * (tall ? 0.8 : 3), n = tall ? 6 : 10;                 // 高い潮は柱、ふつうは外へ開く王冠の形
      if (tall) Render.ball(s.p[0], s.p[1] + h / 2, s.p[2], s.r * 0.5 * (1 - k * 0.5), h / 2, s.r * 0.5 * (1 - k * 0.5), FOAM, 5, [0, 0, 0, 1]);
      for (let i = 0; i < n; i++) {
        const a = i * 6.283 / n + 0.3, l = h * (tall ? 0.3 + (i % 3) * 0.14 : 0.28 + (i % 3) * 0.09), lean = tall ? 0.12 : 0.55 + k * 0.35, w = s.r * (0.22 - k * 0.12), q = Q.mul(Q.yaw(a), tiltX(lean));
        const o = Q.rot(q, [0, l, 0]); Render.ball(s.p[0] + Math.sin(a) * R + o[0], s.p[1] + o[1], s.p[2] + Math.cos(a) * R + o[2], w, l, w, i % 2 ? C.white : FOAM, 5, q);
      }
    }
    if (!World.deep) return;
    for (const b of this.bubbles) { const s = b.s * (b.t > 2.2 ? (2.6 - b.t) / 0.4 : 1); Render.ball(...b.p, s, s, s, FOAM, 5, [0, 0, 0, 1]); }
    if (this.in) for (const s of this.schools) for (let i = 0; i < 13; i++) {
      const a = s.a + i * 0.16 + (i % 3) * 0.05, r = 7 + (i % 4) * 0.9, x = s.c[0] + Math.cos(a) * r, z = s.c[2] + Math.sin(a) * r, y = s.c[1] + Math.sin(i * 2.3 + t) * 1.6, g = -a - Math.PI + Math.sin(t * 12 + i) * 0.2, q = Q.yaw(g), b = Q.rot(q, [0, 0, 0.42]);
      Render.push(x, y, z, 0.09, 0.2, 0.34, s.col, 0, q); Render.push(x + b[0], y, z + b[2], 0.03, 0.2, 0.13, C.white, 0, q);
    }
  },
  beast(e) {
    if (e.mark) Attacks.ring(e.mark.p, e.mark.r, e.t / e.mark.T);
    const fly = e.state === 'fly', a = e.pitch || 0, q = fly ? e.q : Q.mul(Q.mul(Q.yaw(e.yaw), [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]), [0, 0, Math.sin(e.roll / 2), Math.cos(e.roll / 2)]), { part, seg } = Enemies.rig(e.p, q, e.s, 1), hot = e.flash > 0;
    const ball = (x, y, z, a, b, c, col, m = 9, spin = null) => { const o = Q.rot(q, [x * e.s, y * e.s, z * e.s]); Render.ball(e.p[0] + o[0], e.p[1] + o[1], e.p[2] + o[2], a * e.s, b * e.s, c * e.s, hot ? C.white : col, hot ? 5 : m, spin ? Q.mul(q, spin) : q); };
    Looks[e.kind](e, { part: (x, y, z, a, b, c, col, m = 0, s = null) => part(x, y, z, a, b, c, hot ? C.white : col, hot ? 5 : m, s), seg, ball, body: KINDS[e.kind].color, w: Math.sin(e.step), fly, o: fly ? 0.4 : e.open });
    if (e.state === 'tired') for (let k = 0; k < 4; k++) { const a = Game.time * 4 + k * 1.57; part(Math.cos(a) * 0.5, 1.15, -1.5 + Math.sin(a) * 0.5, 0.07, 0.07, 0.07, C.yellow, 5); }
    if (e.max > 1 && !fly) { const y = this.size(e) + 1, W = e.kind === 'whale' ? 0.5 : 0.36, r = Q.yaw(Player.yaw); for (let i = 0; i < e.max; i++) { const o = Q.rot(r, [(i - (e.max - 1) / 2) * W * 1.7, 0, 0]); Render.push(e.p[0] + o[0], e.p[1] + y, e.p[2] + o[2], W * 0.7, 0.16, 0.05, i < e.hp ? C.vermilion : C.navy, 5, r); } }      // 残りの体力
  },
};
const tiltX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], tiltZ = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)], tiltY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
Looks.shark = function (e, { part, ball, body, w, o, fly }) {
  const s = w * 0.12;
  ball(0, 0, 0, 0.36, 0.40, 1.15, body); ball(0, -0.09, -0.06, 0.32, 0.35, 1.08, PEARL); ball(s, 0.02, 1.0, 0.17, 0.21, 0.75, body);
  ball(0, 0.09, -1.0, 0.25, 0.17, 0.56, body);                                                  // とがった鼻先
  ball(0, -0.13 - o * 0.17, -0.9, 0.21, 0.09, 0.40, PEARL, 9, tiltX(-o * 0.35)); if (o > 0.1) ball(0, -0.08 - o * 0.06, -0.96, 0.18, 0.03 + o * 0.11, 0.34, GUM, 5);
  if (o > 0.1) for (let i = -2; i <= 2; i++) { const z = -1.26 + Math.abs(i) * 0.07; part(i * 0.065, -0.05, z, 0.022, 0.055, 0.016, C.white, 5, tiltZ(0.78)); part(i * 0.06, -0.11 - o * 0.15, z + 0.04, 0.02, 0.05, 0.016, C.white, 5, tiltZ(0.78)); }
  for (const i of [-1, 1]) {
    part(i * 0.225, 0.13, -0.98, 0.02, fly ? 0.012 : 0.045, 0.045, o > 0.4 ? C.vermilion : C.navy, 5); for (let k = 0; k < 3; k++) part(i * (0.335 - k * 0.008), 0, -0.5 + k * 0.1, 0.014, 0.13, 0.014, C.navy);      // 目と、えら
    part(i * 0.56, -0.2, -0.12, 0.36, 0.035, 0.17, body, 0, Q.mul(tiltZ(i * -0.35), tiltY(i * -0.5)));
  }
  part(0, 0.52, 0.06, 0.04, 0.34, 0.2, body, 0, tiltX(0.5)); part(0, 0.62, 0.17, 0.035, 0.22, 0.13, body, 0, tiltX(0.75));      // 背びれ
  part(s * 2.4, 0.32, 1.78, 0.035, 0.42, 0.14, body, 0, tiltX(0.6)); part(s * 2.4, -0.22, 1.72, 0.035, 0.28, 0.12, body, 0, tiltX(-0.7));      // 尾びれ
};
Looks.orca = function (e, { part, ball, body, w, o, fly }) {
  const s = w * 0.13;
  ball(0, 0, 0, 0.43, 0.46, 1.25, body); ball(0, -0.13, -0.10, 0.37, 0.38, 1.10, PEARL); ball(0, s * 0.5, 1.05, 0.20, 0.22, 0.75, body); ball(0, 0.05, -1.0, 0.33, 0.29, 0.52, body);
  ball(0, -0.19 - o * 0.15, -1.02, 0.25, 0.10, 0.42, PEARL, 9, tiltX(-o * 0.3)); if (o > 0.1) ball(0, -0.13 - o * 0.05, -1.08, 0.21, 0.03 + o * 0.10, 0.36, GUM, 5);
  if (o > 0.1) for (let i = -2; i <= 2; i++) part(i * 0.08, -0.12, -1.36 + Math.abs(i) * 0.06, 0.022, 0.05, 0.02, C.white, 5);
  for (const i of [-1, 1]) {
    ball(i * 0.345, 0.17, -0.80, 0.05, 0.09, 0.21, PEARL, 10, tiltX(0.25)); part(i * 0.315, 0.06, -1.08, 0.02, fly ? 0.01 : 0.035, 0.035, o > 0.4 ? C.vermilion : C.white, 5);      // 白いもようと、目
    ball(i * 0.36, -0.02, 0.62, 0.08, 0.13, 0.36, PEARL, 10); ball(i * 0.62, -0.26, -0.35, 0.36, 0.06, 0.22, body, 9, Q.mul(tiltZ(i * -0.4), tiltY(i * -0.4)));
    ball(i * 0.36, s * 1.9, 1.76, 0.38, 0.05, 0.17, body, 9, tiltY(i * -0.45));                 // 横に広い尾びれ
  }
  part(0, 0.70, 0.06, 0.045, 0.46, 0.17, body, 0, tiltX(0.25));
};
Looks.whale = function (e, { part, ball, body, w, o, fly }) {
  const s = w * 0.14, D = body.map((x) => x * 0.72);
  ball(0, 0.02, 0, 0.88, 0.80, 1.75, body); ball(0, -0.14, -0.2, 0.80, 0.70, 1.62, PEARL); ball(0, s * 0.35, 1.35, 0.46, 0.42, 1.0, body); ball(0, s * 0.9, 2.1, 0.22, 0.17, 0.6, body);
  ball(0, 0.18 + o * 0.12, -1.45, 0.72, 0.42, 1.10, body, 9, tiltX(o * 0.28));                  // 上あご
  ball(0, -0.26 - o * 0.42, -1.35, 0.74, 0.34, 1.12, PEARL, 9, tiltX(-o * 0.45));               // 大きくふくらむ下あご
  if (o > 0.08) { ball(0, -0.05 - o * 0.12, -1.42, 0.62, 0.06 + o * 0.40, 1.0, GUM, 5); for (let i = -4; i <= 4; i++) part(i * 0.13, 0.08 + o * 0.08, -2.26 + Math.abs(i) * 0.075, 0.03, 0.12 + o * 0.08, 0.03, [0.93, 0.88, 0.74]); }
  for (let i = -3; i <= 3; i++) part(i * 0.17, -0.80 + Math.abs(i) * 0.045 - o * 0.1, -0.55, 0.018, 0.03, 0.9, D);      // のどのすじ
  for (const i of [-1, 1]) {
    ball(i * 0.71, 0.0, -1.0, 0.05, fly ? 0.02 : 0.075, 0.09, C.white, 5); ball(i * 0.745, 0.0, -1.02, 0.03, fly ? 0.015 : 0.05, 0.06, C.navy, 5);
    ball(i * 1.15, -0.42, -0.35, 0.62, 0.07, 0.24, body, 9, Q.mul(tiltZ(i * (-0.45 + w * 0.12)), tiltY(i * -0.5))); ball(i * 0.52, s * 1.5, 2.62, 0.56, 0.06, 0.24, body, 9, tiltY(i * -0.42));
  }
  part(0, 0.86, 0.75, 0.05, 0.13, 0.2, body, 0, tiltX(0.5)); part(0, 0.60 + o * 0.1, -1.0, 0.12, 0.03, 0.09, D);      // 小さな背びれと、潮をふく穴
};

// ---- ほかの仕組みへのつなぎ ----
{
  const wrap = (o, k, f) => { const was = o[k]; o[k] = function (...a) { return f.call(this, was.bind(this), ...a); }; };
  wrap(Player, 'reset', (was) => { was(); Sea.reset(); });
  wrap(Player, 'step', function (was, dt, input) {
    if (Sea.swim(this, dt, input)) return;
    was(dt, input); if (!Sea.in && this.v[1] < 0 && this.p[1] < SEA.level - 0.4 && Sea.over(this.p[0], this.p[2])) Sea.enter(this);
  });
  wrap(Enemies, 'place', (was, e, ...a) => Sea.zone && !Level.c.boss ? Sea.spawn(e) : was(e, ...a));
  wrap(Cells, 'place', function (was, c) { if (!Sea.zone) { was(c); return; } const p = Sea.spot(c.i ? 26 : 14, c.i ? 56 : 28, 1.5); c.p = p; c.t = p ? 0 : CELL.again - 1; c.fly = 0; });
  wrap(Extras, 'kill', (was) => { if (!Sea.in) was(); });
  wrap(Props, 'move', (was, b, dt) => {                                                         // 海に落ちた車や瓦礫は、ゆっくり沈む。木箱は浮く
    if (World.deep && b.p[1] < SEA.level && Sea.over(b.p[0], b.p[2])) {
      if (!b.wet) { b.wet = true; if (b.v[1] < -8) Sea.crash(b.p, 0.8, clamp(1 - Math.hypot(b.p[0] - Player.p[0], b.p[2] - Player.p[2]) / 90, 0, 1)); }
      const k = Math.exp(-1.8 * dt); for (let i = 0; i < 3; i++) { b.v[i] *= k; b.w[i] *= k; } b.v[1] += GRAVITY * (b.car || b.volley ? 0.75 : 1 + clamp((SEA.level - b.p[1]) * 0.5, 0, 0.5)) * dt;
    } else b.wet = false;
    was(b, dt);
  });
}
Object.assign(Sound, {
  // 水の中では、音がこもる
  muffle(on) { if (this.ctx && this.wet && on !== this.wetOn) { this.wetOn = on; this.wet.frequency.setTargetAtTime(on ? 1300 : 20000, this.ctx.currentTime, on ? 0.05 : 0.12); } },
  dive(p) { this.tone(0.6 * p, 120, 34, 0.5); this.burst(0.9 * p, 3200, 240, 0.9, 'lowpass'); this.burst(0.35 * p, 6000, 1600, 0.5); for (let i = 0; i < 7; i++) setTimeout(() => this.tone(0.09, 260 + Math.random() * 300, 620 + Math.random() * 400, 0.09), 260 + i * 80); },
  chomp(p) { this.burst(0.5 * p, 900, 200, 0.12, 'lowpass'); setTimeout(() => { this.tone(0.3 * p, 190, 60, 0.12, 'square'); this.burst(0.6 * p, 1800, 400, 0.08); }, 90); },
  orca(p) { this.tone(0.16 * p, 700, 1150, 0.22, 'triangle'); setTimeout(() => this.tone(0.18 * p, 1200, 560, 0.42, 'triangle'), 200); for (let i = 0; i < 5; i++) setTimeout(() => this.burst(0.2 * p, 1200, 900, 0.02), i * 45); },
  whale(p) { this.tone(0.42 * p, 92, 150, 1.1, 'triangle'); this.tone(0.2 * p, 184, 290, 1.1); setTimeout(() => { this.tone(0.4 * p, 150, 66, 1.6, 'triangle'); this.tone(0.18 * p, 300, 130, 1.5); }, 950); },
  suck(p) { this.burst(0.7 * p, 160, 900, 2.6, 'lowpass'); this.tone(0.3 * p, 48, 92, 2.6, 'sawtooth'); },
});
