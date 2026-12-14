'use strict';
// レベル、Level 0 の練習、回復アイテム、敵の弾。難しさは Level.rule の式を変えると調整できる。
const NEWS = {                    // そのレベルから出る敵の紹介
  2: '撃つロボと、走ってきて爆発するロボ！',
  3: 'サイボーグが来る… 目を離すな',
  4: '跳ねるロボと、空から爆弾を落とすロボ！',
  6: '盾のロボ！ 溜めビームで盾を割ろう',
};


const Level = {
  bossT: 0, winT: 0, low: 0, n: 0, got: 0, step: 0, moved: 0, wait: 0, tip: 0, c: null,

  rule(n) {
    if (n === 0) return { count: 3, quota: Infinity, passive: true, chase: 0, sight: 0, windup: 1, gap: 9, damage: 0, kinds: {}, bigHp: 3, respawn: Infinity };
    const from = (lv, max) => n < lv ? 0 : Math.min(max, 1 + Math.floor((n - lv) / 4));
    const boss = n % BOSS.every === 0;
    return {
      boss,                                            // 巨大ロボの出るレベル
      count: boss ? 3 : Math.min(12, 4 + n),                 // 周りにいる敵の数
      quota: Math.min(30, 5 + n * 2),                                // 次のレベルまでに倒す数
      chase: Math.min(14, 5.5 + n * 0.9),              // 追いかける速さ
      sight: Math.min(90, 40 + n * 8),                 // 気づく距離
      windup: Math.max(0.22, 0.55 - n * 0.05),         // たいあたりの溜め
      gap: Math.max(0.25, 1.3 - n * 0.18),             // 次の敵が仕掛けるまでの間
      damage: Math.min(24, 9 + n),                     // たいあたりのダメージ（デカいロボは2倍）
      kinds: boss ? { bomb: 1, jump: 1, gun: 1 } : {   // 種類ごとの数 from(出始めるレベル, 上限)。残りは紫のロボ
        cyborg: from(3, 2), shield: from(6, 2), fly: from(4, 2), jump: from(4, 2), bomb: from(2, 2), gun: from(2, 2), big: from(1, 2),
      },
      bigHp: 3 + Math.floor(Math.max(0, n - 4) / 3),
      respawn: Math.max(3, 6 - n * 0.3),             // 倒してから補充されるまで（秒）
    };
  },

  set(n) { this.n = n; this.c = this.rule(n); this.got = 0; this.step = 0; this.moved = 0; this.wait = 0; this.bossT = this.c.boss ? 1.8 : 0; this.winT = 0; },

  STEPS: [
    { text: ['左側をなぞって走ろう。右側をなぞると見回せる', 'W A S D で走ろう。マウスか ← → で見回せる'] },
    { text: ['「ジャンプ」を長押しして、離すと大ジャンプ！', 'スペースを長押しして、離すと大ジャンプ！'], on: 'jump' },
    { text: ['「ビーム」を押そう。赤い枠のロボに飛んでいく', '左クリックでビーム。赤い枠のロボに飛んでいく'], on: 'kill', foe: 'small' },
    { text: ['デカいロボは3発。「ビーム」を長押しで溜めると2発ぶん！', 'デカいロボは3発。左クリックを長押しで溜めると2発ぶん！'], on: 'big', foe: 'big' },
    { text: ['ビームはエネルギーを使う。青い光の柱の電池を取ろう', 'ビームはエネルギーを使う。青い光の柱の電池を取ろう'], on: 'cell' },
    { text: ['高く跳んで、空中で「急降下」！', '高く跳んで、空中で右クリックか F で急降下！'], on: 'slam' },
  ],
  guide() { return Boss.alive() && Boss.e.state === 'tired' ? '<b>チャンス</b>胸のコアを撃て！ 2倍効く' : this.n ? (this.low > 0 ? '<b>残りわずか</b>青い光の柱の電池で、ビームを補充しよう' : this.tip > 0 ? '<b>回復</b>救急箱は撃つか近づくと取れる' : null) : `<b>${this.step + 1}/${this.STEPS.length}</b>${this.STEPS[this.step].text[Touch.on ? 0 : 1]}`; },

  event(name) { if (this.n === 0 && this.STEPS[this.step].on === name) this.next(); },
  next() {
    if (++this.step < this.STEPS.length) { if (this.STEPS[this.step].on === 'cell') Cells.energy = 20; this.wait = 0.6; Sound.good(); return; }
    this.step = 0; store.set('learned', '1'); this.up();
  },

  killed(e) {
    if (e.kind === 'big') this.event('big');
    if (Beam.on) this.event('kill');
    if (this.c.boss) { if (e.kind === 'boss') this.winT = 2.6; return; }
    if (this.n && ++this.got >= this.c.quota) this.up();
  },

  up() {
    this.set(this.n + 1);
    if (this.n > +store.get('bestLevel', 0)) store.set('bestLevel', this.n);
    Enemies.fit(); Game.heal(30); Cells.add(40); Sound.levelUp();
    Game.banner('LEVEL ' + this.n, this.n === 1 ? `ここから本番！ デカいロボに注意。${this.c.quota}体倒そう` : this.c.boss ? Boss.name() + 'が来る！ 倒せば次のレベルへ' : NEWS[this.n] || '敵がさらに強くなった！');
  },

  tick(dt) {
    if (this.bossT > 0 && (this.bossT -= dt) <= 0) Boss.enter();
    if (this.winT > 0 && !Game.dead && (this.winT -= dt) <= 0) { this.up(); return; }
    if (this.n) {                                       // 初めて必要になった時に、救急箱の取り方を出す
      this.tip -= dt; this.low -= dt;
      if (!this.warned && Cells.energy <= CELL.low) { this.warned = true; this.low = 6; }
      if (!this.tipped && Game.hp < 100 && Items.list.length) { this.tipped = true; this.tip = 5; }
      return;
    }
    const s = this.STEPS[this.step];
    if (this.step === 0) { if (Player.grounded) this.moved += Math.hypot(Player.v[0], Player.v[2]) * dt; if (this.moved > 14) this.next(); return; }
    this.wait -= dt;
    if (s.foe && this.wait <= 0) {                      // 練習相手がいなければ、目の前に降らせる
      this.wait = 2.5;
      if (!Enemies.list.some((e) => Enemies.alive(e) && e.kind === s.foe && Math.hypot(e.p[0] - Player.p[0], e.p[2] - Player.p[2]) < 40 && (e.air || Math.abs(e.p[1] - Player.p[1]) < 30))) Enemies.drop(s.foe);
    }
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
  add(from) {                                           // レベルが上がると弾が速くなり、動く先を読んで撃つ
    const P = Player.p, sp = Math.min(34, 17 + Level.n * 1.8), k = Math.random() * Math.min(1, 0.25 + Level.n * 0.1), t = Math.hypot(P[0] - from[0], P[1] - from[1], P[2] - from[2]) / sp;
    const d = V.norm([P[0] + Player.v[0] * t * k - from[0], P[1] - from[1], P[2] + Player.v[2] * t * k - from[2]]);
    this.list.push({ p: from.slice(), v: d.map((x) => x * sp), t: 0 });
  },
  step(dt) {
    const P = Player, o = Beam.eye();
    for (const s of this.list) {
      s.t += dt;
      for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt;
      const x = s.p[0] - P.p[0], z = s.p[2] - P.p[2], y = Math.max(0, Math.abs(s.p[1] - P.p[1]) - P.hh);
      if (Math.hypot(x, y, z) < 0.75) { s.t = 99; Game.hurt(Level.c.damage, [s.v[0] * 0.35, 4, s.v[2] * 0.35]); continue; }
      const b = Beam.on && Beam.off(o, s.p);
      if (b && b.r < Beam.radius() + 0.5) { s.t = 99; Game.dust(s.p, 4, 5, C.yellow); continue; }
      if (World.pointHit(s.p)) { s.t = 99; Game.dust(s.p, 3, 4); }
    }
    this.list = this.list.filter((s) => s.t < 6);
  },
  draw(t) {
    for (const s of this.list) { const q = Q.yaw(t * 9 + s.t); Render.push(...s.p, 0.3, 0.3, 0.3, C.vermilion, 0, q); Render.push(...s.p, 0.14, 0.42, 0.14, C.yellow, 5, q); }
  },
};
