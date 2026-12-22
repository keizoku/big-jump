'use strict';
// レベル、回復アイテム、敵の弾。難しさは Level.rule の式を変えると調整できる。
// 恐竜のいる場所か
const wild = (n) => ['forest', 'canyon'].includes(World.sceneFor(n));
const DINO_NEWS = { 2: '恐竜ラプトルの群れ！ 低く構えたら飛びかかってくる', 3: 'サイボーグと恐竜の群れだ！', 4: '巨大ティラノサウルス！ 突進を岩にぶつけさせろ', 6: '猪突猛進のサイ！ 横へよけて、岩にぶつけさせろ' };
const NIGHT_NEWS = { 6: '狼の群れ！ 遠ぼえしたら一斉に襲ってくる', 7: '狼の群れと、盾のロボ！ 遠ぼえしたら一斉に襲ってくる' };
const NEWS = {                    // そのレベルから出る敵の紹介
  2: '撃つロボと、走ってきて爆発するロボ！',
  3: 'サイボーグが来る… 目を離すな',
  4: '猪突猛進のサイ！ 横へよけて、壁にぶつけさせろ',
  6: '盾のロボ！ 溜めビームで盾を割ろう',
  8: '街に巨大ティラノサウルスが現れた！',
};


const Level = {
  bossT: 0, winT: 0, low: 0, n: 1, got: 0, tip: 0, noteT: 0, note: '', seen: {}, c: null,

  rule(n) {
    const from = (lv, max) => n < lv ? 0 : Math.min(max, 1 + Math.floor((n - lv) / 4));
    const scene = World.sceneFor(n), boss = n % BOSS.every === 0 && scene !== 'sky', dino = wild(n);
    return {
      boss,                                            // 巨大ロボの出るレベル
      count: scene === 'sky' ? 0 : boss ? 3 : Math.min(12, 4 + n),                 // 周りにいる敵の数
      quota: Math.min(30, 5 + n * 2),                                // 次のレベルまでに倒す数
      chase: Math.min(14, 5.5 + n * 0.9),              // 追いかける速さ
      sight: Math.min(90, 40 + n * 8),                 // 気づく距離
      windup: Math.max(0.22, 0.55 - n * 0.05),         // たいあたりの溜め
      gap: Math.max(0.25, 1.3 - n * 0.18),             // 次の敵が仕掛けるまでの間
      damage: Math.min(24, 9 + n),                     // たいあたりのダメージ（デカいロボは2倍）
      kinds: boss ? (dino ? { raptor: 1, jump: 1, gun: 1 } : { bomb: 1, jump: 1, gun: 1 }) : {   // 種類ごとの数 from(出始めるレベル, 上限)。残りは紫のロボ
        ...(dino ? { rex: n < 4 ? 0 : 1, raptor: Math.min(n < 10 ? 3 : 4, n), mantis: n < 7 ? 0 : n < 12 ? 1 : 2 } : { rex: n < 10 ? 0 : 1, mantis: n < 3 ? 0 : n < 5 ? 1 : 2 }),   // 恐竜と巨大カマキリ
        rhino: n < (dino ? 6 : 4) ? 0 : n < 8 ? 1 : 2,
        wolf: scene === 'night' ? Math.min(4, 2 + Math.floor(n / 6)) : scene === 'forest' && n > 9 ? 2 : 0,
        cyborg: from(3, 2), shield: from(6, 2), fly: from(4, 2), jump: from(4, 2), bomb: from(2, 2), gun: from(2, 2), big: dino && n > 3 ? 0 : from(1, 2),
      },
      bigHp: 3 + Math.floor(Math.max(0, n - 4) / 3),
      respawn: Math.max(3, 6 - n * 0.3),             // 倒してから補充されるまで（秒）
    };
  },

  bestKey: () => ({ space: 'spaceBest', speeder: 'riderBest' })[World.choice] || 'bestLevel',      // 宇宙と森の疾走の波は、地上のレベルとは別に数える
  set(n) { this.n = n; this.c = this.rule(n); this.got = 0; this.bossT = this.c.boss ? 1.8 : 0; this.winT = 0; },

  guide() { if (Course.on()) return Course.guide() || (this.noteT > 0 ? this.note : ''); return Boss.alive() && Boss.e.state === 'tired' ? '<b>チャンス</b>胸のコアを撃て！ 2倍効く' : Enemies.list.some((e) => e.kind === 'rex' && e.state === 'dizzy') ? '<b>チャンス</b>ティラノが目を回した！ 2倍効く' : Math.max(Math.abs(Player.p[0]), Math.abs(Player.p[2])) > ISLAND + 25 ? '<b>海の上</b>敵は陸にいる。引き返そう' : this.low > 0 && Cells.energy <= CELL.low && !Cells.spare ? '<b>残りわずか</b>青い光の柱の電池で、ビームを補充しよう' : this.tip > 0 ? '<b>回復</b>救急箱は撃つか近づくと取れる' : this.noteT > 0 ? this.note : null; },
  // 初めてのことを、1度だけ説明する
  tell(k, text) { if (this.seen[k]) return; this.seen[k] = true; this.noteT = 5; this.note = text; },
  // 車や壁を初めて狙った時に、どうなるかを知らせる
  found(t) {
    const k = t.car ? 'car' : 'wall';
    if (this.seen[k] || this.noteT > 0) return;
    this.seen[k] = true; this.noteT = 4; this.note = t.car ? '<b>車</b>撃つと爆発して、まわりの敵を吹き飛ばす' : '<b>壁</b>撃つと瓦礫が崩れて、下の敵に当たる';
  },

  killed(e) {
    if (Course.on()) return;                           // 空のコースは、ドアに入ると次へ進む
    if (this.c.boss) { if (e.kind === 'boss') this.winT = 2.6; return; }
    if (++this.got >= this.c.quota) this.up();
  },

  up() {
    this.set(this.n + 1);
    const key = this.bestKey();
    if (this.n > +store.get(key, 0)) store.set(key, this.n);
    if (World.sceneFor(this.n) !== World.scene || Course.on()) Game.trip = 1; else Enemies.fit();
    Game.heal(30); Cells.add(40); Sound.levelUp();
    const sky = World.sceneFor(this.n) === 'sky', go = Game.trip > 0 ? SCENES[World.sceneFor(this.n)].name + 'へ！ ' : '';
    Game.banner('LEVEL ' + this.n, sky ? (Course.on() ? 'セーフ！ 次の空のコースへ。追っ手が増える' : '空のコースへ！ 敵に触られたら終わり。ドアに逃げ込め') : go + (this.c.boss ? Boss.name() + 'が来る！ 倒せば次のレベルへ' : (wild(this.n) && DINO_NEWS[this.n]) || (World.sceneFor(this.n) === 'night' && NIGHT_NEWS[this.n]) || NEWS[this.n] || '敵がさらに強くなった！'));
  },

  tick(dt) {
    if (this.bossT > 0 && (this.bossT -= dt) <= 0) Boss.enter();
    if (this.winT > 0 && !Game.dead && (this.winT -= dt) <= 0) { this.up(); return; }
    // 初めて必要になった時に、電池と救急箱の取り方を出す
    this.tip -= dt; this.noteT -= dt; this.low -= dt;
    if (!this.warned && Cells.energy <= CELL.low && !Cells.spare) { this.warned = true; this.low = 6; }
    if (!this.tipped && Game.hp < 100 && Items.list.length) { this.tipped = true; this.tip = 5; }
  },
};

// 回復アイテム（救急箱）。近づくか、ビームで撃つと取れる
const HEAL_COLOR = [0.30, 0.78, 0.46];
const Items = {
  list: [],
  add(p) { this.list.push({ item: true, s: 0.7, p: [p[0], p[1] + 1, p[2]], y: p[1] + 1, t: 0 }); if (this.list.length > 12) this.list.shift(); },
  take(i) {                                             // 触るか、ビームで撃つと回復
    if (i.t >= 99 || Game.hp >= 100 || Game.dead) return;
    i.t = 99; Game.heal(20); Sound.heal(); Game.dust(i.p, 10, 7, HEAL_COLOR);
  },
  step(dt) {
    for (const i of this.list) {
      i.t += dt;
      const d = [0, 1, 2].map((k) => Player.p[k] - i.p[k]), l = V.len(d);
      if (l < 9 && i.t > 0.4 && Game.hp < 100) { const s = Math.min(1, (16 + 14 * i.t) * dt / Math.max(l, 0.01)); for (let k = 0; k < 3; k++) i.p[k] += d[k] * s; }   // 近づくと吸い寄せる
      if (l < 1.5 && Game.hp < 100) this.take(i);
    }
    this.list = this.list.filter((i) => i.t < 25);
  },
  draw(t) {
    for (const i of this.list) {
      if (i.t > 21 && Math.sin(i.t * 18) > 0) continue;   // 消える前に点滅
      const q = Q.yaw(t * 2), y = i.p[1] + Math.sin(t * 3 + i.y) * 0.12;
      Render.push(i.p[0], y, i.p[2], 0.34, 0.34, 0.34, C.white, 0, q);
      for (const [a, b] of [[0.22, 0.08], [0.08, 0.22]]) { Render.push(i.p[0], y, i.p[2], a, b, 0.36, C.vermilion, 5, q); Render.push(i.p[0], y, i.p[2], 0.36, b, a, C.vermilion, 5, q); }
    }
  },
};

// 敵の弾。まっすぐ飛ぶ。ビームで消せる
const Shots = {
  list: [],
  add(from, { beam = false } = {}) {                    // レベルが上がると弾が速くなり、動く先を読んで撃つ。beam はサイボーグの細く速いビーム
    const P = Player.p, sp = beam ? Math.min(44, 28 + Level.n * 1.2) : Math.min(34, 17 + Level.n * 1.8), k = Math.random() * Math.min(1, 0.25 + Level.n * 0.1), t = Math.hypot(P[0] - from[0], P[1] - from[1], P[2] - from[2]) / sp;
    const d = V.norm([P[0] + Player.v[0] * t * k - from[0], P[1] - from[1], P[2] + Player.v[2] * t * k - from[2]]);
    this.list.push({ p: from.slice(), v: d.map((x) => x * sp), t: 0, beam, damage: Level.c.damage * (beam ? 1.2 : 1) });
  },
  step(dt) {
    const P = Player, o = Beam.eye();
    for (const s of this.list) {
      s.t += dt;
      for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt;
      const x = s.p[0] - P.p[0], z = s.p[2] - P.p[2], y = Math.max(0, Math.abs(s.p[1] - P.p[1]) - P.hh);
      if (s.mine) { for (const e of Enemies.list) { if (!Enemies.alive(e)) continue; const c = Enemies.center(e); if (Math.hypot(c[0] - s.p[0], c[1] - s.p[1], c[2] - s.p[2]) < 0.8 + 0.5 * e.s) { s.t = 99; e.inv = 0; Enemies.hit(e, s.v.map((v, i) => i === 1 ? 10 : v * 0.6), 2); Game.dust(s.p, 8, 6, C.yellow); break; } } if (World.pointHit(s.p)) s.t = 99; continue; }      // ライトセーバーではね返した弾は、敵に当たる
      if (Math.hypot(x, y, z) < 0.75) { s.t = 99; Game.hurt(s.damage ?? Level.c.damage, [s.v[0] * 0.35, 4, s.v[2] * 0.35]); continue; }
      const b = Beam.on && Beam.off(o, s.p);
      if (b && b.r < Beam.radius() + 0.5) { s.t = 99; Game.dust(s.p, 4, 5, C.yellow); continue; }
      if (World.pointHit(s.p)) { s.t = 99; Game.dust(s.p, 3, 4); }
    }
    this.list = this.list.filter((s) => s.t < 6);
  },
  draw(t) {
    for (const s of this.list) {
      if (s.beam) { const l = V.len(s.v) || 1, b = s.p.map((x, i) => x - s.v[i] / l * 2.6); Demon.ray(b, s.p, 0.16, s.mine ? SABER_COLOR : BLOOD); Demon.ray(b, s.p, 0.06, C.white); continue; }      // 赤く細長い光
      const q = Q.yaw(t * 9 + s.t); Render.push(...s.p, 0.3, 0.3, 0.3, C.vermilion, 0, q); Render.push(...s.p, 0.14, 0.42, 0.14, C.yellow, 5, q);
    }
  },
};
