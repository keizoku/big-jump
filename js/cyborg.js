'use strict';
// サイボーグ。細身の強敵。足を動かさず、こちらを見つめたまま音もなく滑ってくる。目を離すと速くなる。
// 離れていると、目を光らせてビームを撃つ（セーバーではね返せる）か、しゃがんでから狙った場所へ跳びかかる（赤い輪）。ちょん押しのビームは横っ跳びでかわす（続けてはかわせない）。溜めビームと急降下はかわせない。斬った後は隙ができる。
const CYBORG = {
  speed: 11, unseen: 1.5,         // 滑る速さ m/s と、見られていない時の倍率
  slip: 48,                       // 横っ跳びの出だしの速さ m/s
  reach: 2.9,                     // 刃の届く距離 m
  dodge: 3,                       // 一度かわしてから、次にかわせるまで（秒）
  fear: 30,                       // この距離より近いと画面のふちが暗くなる m
};
const BLACK = [0.10, 0.10, 0.15], BONE = [0.93, 0.91, 0.86], BLOOD = [0.95, 0.10, 0.10];

const Cyborg = {
  dread: 0, beatT: 0,

  burst(e, yaw, time) { e.dir = yaw; e.bt = time; e.state = 'burst'; e.t = 0; Sound.burst(0.15 * Enemies.near(e), 900, 3200, 0.12); },

  // ゆるい弧を描いて滑る。刃が届く所では、まわりを回りながら隙をうかがう
  glide(e, face, flat, dt) {
    const c = View.bird ? { eye: Player.p, fwd: Player.look() } : Game.cam, seen = c && (e.p[0] - c.eye[0]) * c.fwd[0] + (e.p[2] - c.eye[2]) * c.fwd[2] > 0.5 * flat;
    const sp = (CYBORG.speed + Math.min(5, Level.n * 0.4)) * (seen ? 1 : CYBORG.unseen), wait = e.cool > 0 && flat < 10;
    if (!e.side) e.side = Math.random() < 0.5 ? -1 : 1;
    const a = wait ? face + e.side * (1.57 - clamp((flat - 6.5) * 0.3, -0.8, 0.8)) : face + Math.sin(Game.time * 1.1 + e.step) * clamp(flat / 30, 0, 0.6), v = e.gv || [0, 0], k = 1 - Math.exp(-3.5 * dt), f = wait ? 0.55 : 1;
    e.gv = [lerp(v[0], -Math.sin(a) * sp * f, k), lerp(v[1], -Math.cos(a) * sp * f, k)];
    if (!Enemies.walk(e, e.gv[0] * dt, e.gv[1] * dt)) { e.side = -e.side; e.gv = e.gv.map((x) => x * 0.9); }
  },

  think(e, d, flat, face, sees, dt) {
    const L = Level.c, turn = (r) => { e.yaw += Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)) * (1 - Math.exp(-r * dt)); }, to = (s) => { e.state = s; e.t = 0; };
    e.dodge = (e.dodge || 0) - dt;
    if (e.state === 'chase') {
      turn(16);
      if (Game.dead) return;
      if (!sees && flat > L.sight * 1.4) { to('walk'); return; }
      if (Math.abs(d[1]) > 2.5) { if (e.cool <= 0 && flat < 48) to('crouch'); else if (flat > 6) this.glide(e, face, flat, dt); return; }   // 高い所へも跳んで追う
      e.bcool = (e.bcool ?? 1.5 + Math.random() * 2) - dt;
      if (e.bcool <= 0 && sees && flat > 9 && flat < 38 && Math.abs(d[1]) < 12 && Enemies.calm <= 0 && Enemies.gunCalm <= 0) { e.bcool = 3.5 + Math.random() * 2.5; Enemies.gunCalm = 1.2; e.gv = [0, 0]; e.bn = 0; to('aim'); Sound.tone(0.16 + 0.3 * Enemies.near(e), 300, 1500, 0.55, 'sawtooth'); return; }      // 離れていると、目からビームを撃つ
      e.jcool = (e.jcool ?? 2 + Math.random() * 2) - dt;
      if (e.jcool <= 0 && flat > 12 && flat < 40 && Enemies.calm <= 0 && Enemies.skillCalm <= 0) { e.jcool = 4 + Math.random() * 3; Enemies.skillCalm = L.gap * 0.9; e.gv = [0, 0]; to('crouch'); Sound.blade(0.3 * Enemies.near(e)); return; }      // 離れていると、狙って跳びかかる
      if (flat < 7.5 && e.cool <= 0 && Enemies.calm <= 0) { Enemies.calm = L.gap; e.gv = [0, 0]; to('slash'); Sound.blade(0.4 + 0.6 * Enemies.near(e)); return; }
      this.glide(e, face, flat, dt);
    } else if (e.state === 'aim') {                     // 目を赤く光らせて構え、ビームを続けて撃つ
      turn(14);
      if (Game.dead) { to('chase'); return; }
      const wait = Math.max(0.45, 0.75 - Level.n * 0.02), n = Level.n >= 8 ? 4 : 3;
      if (e.t > wait + e.bn * 0.22) {
        if (e.bn < n) { Shots.add(this.eye(e), { beam: true }); Sound.shot(0.3 + 0.7 * Enemies.near(e)); e.bn++; }
        else if (e.t > wait + n * 0.22 + 0.35) { e.cool = 0.6; to('chase'); }
      }
    } else if (e.state === 'burst') {                   // 横や後ろへ、姿勢を変えずにスッとずれる
      turn(20);
      const sp = CYBORG.slip * (1 - 0.75 * e.t / e.bt), ok = Enemies.walk(e, -Math.sin(e.dir) * sp * dt, -Math.cos(e.dir) * sp * dt);
      if (!ok || e.t > e.bt) { e.gv = [0, 0]; to('chase'); }
    } else if (e.state === 'slash') {                   // 刃を振りかぶる
      turn(12);
      if (e.t > Math.max(0.32, L.windup * 1.1)) { e.struck = false; to('cut'); Sound.whoosh(0.9 * Enemies.near(e)); }
    } else if (e.state === 'cut') {                     // 踏み込んで斬る
      if (e.t < 0.24 && flat > 1.5) Enemies.walk(e, -Math.sin(e.yaw) * 27 * dt, -Math.cos(e.yaw) * 27 * dt);
      const f = [-Math.sin(e.yaw), -Math.cos(e.yaw)];
      if (!e.struck && e.t < 0.28 && flat < CYBORG.reach && Math.abs(d[1]) < 2.2 && (d[0] * f[0] + d[2] * f[1]) > 0) { e.struck = true; Game.hurt(L.damage * KINDS.cyborg.damage, [f[0] * 15, 8, f[1] * 15]); }
      if (e.t > 1) { e.cool = 1.3 + Math.random(); this.burst(e, face + Math.PI + e.side * 0.5, 0.24); }       // 隙のあと、跳びのく
    }
  },

  // 目の位置（ビームが出る所）
  eye(e) { const c = Enemies.center(e); return [c[0] - Math.sin(e.yaw) * 0.3 * e.s, c[1] + 0.72 * e.s, c[2] - Math.cos(e.yaw) * 0.3 * e.s]; },

  // ちょん押しのビームを撃たれた時。かわせたら true
  evade(e) {
    if (!Enemies.alive(e) || e.air || e.dodge > 0 || !['chase', 'burst', 'walk'].includes(e.state) || Enemies.near(e) > 0.93) return false;
    const f = Math.atan2(e.p[0] - Player.p[0], e.p[2] - Player.p[2]);
    e.side = -(e.side || 1); e.dodge = CYBORG.dodge; e.inv = 0.36; e.alert = 0;
    this.burst(e, f + e.side * 1.5, 0.22); Game.sfx('シュッ', 0.8);
    return true;
  },

  // 近くにいるほど画面のふちが暗くなり、低い鼓動が鳴る
  step(dt) {
    let near = 0;
    for (const e of Enemies.list) if (e.kind === 'cyborg' && Enemies.alive(e) && e.state !== 'walk') near = Math.max(near, clamp(1 - Math.hypot(e.p[0] - Player.p[0], e.p[1] - Player.p[1], e.p[2] - Player.p[2]) / CYBORG.fear, 0, 1));
    if (Boss.e && Boss.e.form3 && Boss.e.state !== 'dying') near = Math.max(near, 0.8);      // 大魔王の最終形態の間も、画面のふちが暗くなり鼓動が鳴る
    this.dread = damp(this.dread, Game.dead ? 0 : near, 4, dt);
    this.beatT -= dt;
    if (near > 0.1 && this.beatT <= 0 && !Game.dead) { this.beatT = lerp(1.1, 0.45, near); Sound.tone(0.12 + near * 0.3, 58, 38, 0.16); }
  },
};
