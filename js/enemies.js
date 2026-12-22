'use strict';
// 敵のロボ。強さはレベルごとに js/level.js で決める。
//   small : 1発で倒せる。近づいて体当たり
//   big   : 何発か必要。重い体当たりと、岩投げ
//   gun   : 離れた所から撃つ。レベルが上がると連射
//   bomb  : 走ってきて自爆。倒すと飛んだ先で爆発し、ほかの敵を巻き込む
//   jump  : 大ジャンプで踏みつける。屋上にも来る
//   fly   : 空から爆弾を落とす
//   cyborg: 細身で素早い強敵。一気に間合いを詰めて斬る
//   raptor, rex: 恐竜。js/dino.js
//   wolf  : 狼の群れ。js/wolf.js
//   shield: 盾で正面のビームを防ぎ、突進する。溜めビームで盾が割れる。突進の後は隙ができる
const FOE = {
  walk: 1.6,                      // うろつく速さ m/s
  rest: 2.5,                      // たいあたりの後の休み（秒）
  shove: 11,                      // たいあたりで押される強さ
  gunRange: 52,                   // 撃ってくる距離 m
};
const FOE_COLOR = [0.56, 0.34, 0.74];
const KINDS = {
  small: { color: FOE_COLOR, size: () => 0.9 + Math.random() * 0.35, speed: 1, windup: 1, damage: 1 },
  big: { color: [0.76, 0.20, 0.38], size: () => 2.2, speed: 0.72, windup: 1.6, damage: 2 },
  gun: { color: [0.22, 0.27, 0.42], size: () => 1.15, speed: 0.8, windup: 1, damage: 1 },
  bomb: { color: [0.96, 0.46, 0.12], size: () => 1, speed: 1.35, windup: 1, damage: 1.6 },
  jump: { color: [0.97, 0.76, 0.18], size: () => 1.15, speed: 0.9, windup: 1, damage: 1.3 },
  fly: { color: [0.93, 0.45, 0.62], size: () => 1.05, speed: 1, windup: 1, damage: 1.2 },
  shield: { color: [0.10, 0.56, 0.58], size: () => 1.35, speed: 0.7, windup: 1, damage: 1.5 },
  cyborg: { color: [0.10, 0.10, 0.15], size: () => 1.55, speed: 1, windup: 1, damage: 1.5 },        // 動きは js/cyborg.js
  boss: { color: [0.36, 0.27, 0.58], size: () => BOSS.size, speed: 1, windup: 1, damage: 2 },      // 動きは js/boss.js
};

const Enemies = {
  list: [], kills: 0, calm: 0, gunCalm: 0, skillCalm: 0, combo: 0, comboT: 0,

  spawn() {
    this.kills = 0; this.combo = 0; this.comboT = 0; this.list = [];
    this.stage();
  },
  // いまのレベルの敵を並べ直す。撃破数はそのまま
  stage() {
    this.calm = 2.5; this.gunCalm = 3; this.skillCalm = 3; Boss.reset(); Wolf.hot = 0; Wolf.wait = 4;
    if (Course.on()) { Course.begin(); return; }
    if (Level.c.boss) { this.list = []; this.fit(); return; }                            // ボス戦は1対1で始まり、後から手下が来る
    this.list = [[-5, 0], [1, -4], [7, 1]].map(([x, z]) => this.make(x, 0.2, z));   // 最初の3体は目の前に
    while (this.list.length < Level.c.count) { const e = this.make(0, 0, 0); this.list.push(e); this.place(e, false); }
  },
  // レベルが上がって数が増えた分は、空から降らせる
  fit() {
    if (Level.c.boss) { Boss.clear(); while (this.list.length < Level.c.count) { const e = this.make(0, 0, 0); e.state = 'gone'; this.list.push(e); } this.list.forEach((e, i) => { if (e.state === 'gone') e.t = -10 - i * 2; }); return; }
    while (this.list.length < Level.c.count) { const e = this.make(0, 0, 0); e.state = 'gone'; e.t = Level.c.respawn - 1 - Math.random() * 2; this.list.push(e); }
  },

  // 次に出す種類。レベルごとの数に足りないものを選ぶ
  pick(me) {
    const n = (k) => this.list.filter((e) => e !== me && this.alive(e) && e.kind === k).length;
    return Object.keys(Level.c.kinds).find((k) => n(k) < Level.c.kinds[k]) || 'small';
  },

  // p は足もと。state: walk(うろつく) chase wind(溜め) lunge(突進) fly(吹っ飛び中) gone(補充待ち)
  make(x, y, z, kind = 'small') {
    const hp = kind === 'boss' ? BOSS.hp + (Level.n - BOSS.every) * BOSS.hpUp : kind === 'big' ? Level.c.bigHp : kind === 'rex' ? Dino.hp() : kind === 'mantis' ? Mantis.hp() : kind === 'rhino' ? Rhino.hp() : kind === 'raptor' ? (Level.n < 8 ? 1 : 2) : kind === 'cyborg' ? (Level.n < 7 ? 2 : 3) : 1;
    return { kind, hp, max: hp, inv: 0, flash: 0, guard: kind === 'shield', mark: null, push: [0, 0], p: [x, y, z], v: [0, 0, 0], yaw: Math.random() * 6.283, s: KINDS[kind].size(), state: 'walk', t: Math.random() * 2, air: false, step: Math.random() * 6, squash: 0, cool: 0, alert: 0, hits: 0, q: null, w: null, rammed: false };
  },

  // 主人公の近くの、平らで空いた場所に置く。fall なら空から降ってくる
  place(e, fall, kind = this.pick(e), range = [Math.max(20, 34 - Level.n * 2), Math.max(48, 90 - Level.n * 7)], yaw = null) {
    if (kind === 'rex') return Dino.place(e, fall);
    if (kind === 'mantis') return Mantis.place(e, fall);
    if (kind === 'rhino') return Rhino.place(e, fall);
    const P = Player.p, w = kind === 'big' ? 2.6 : 1.6, pv = Player.v, fast = yaw === null && Math.hypot(pv[0], pv[2]) > 20;   // 飛ばしている時は、行く手に出す
    for (let n = 0; n < 60; n++) {
      const a = fast && n < 40 ? Math.atan2(-pv[0], -pv[2]) + (Math.random() - 0.5) * 2 : yaw === null || n > 40 ? Math.random() * 6.283 : yaw + (Math.random() - 0.5) * 1.2, d = range[0] + Math.random() * (range[1] - range[0]), x = P[0] - Math.sin(a) * d, z = P[2] - Math.cos(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > ISLAND - 8) continue;
      const y = World.floorBelow(x, 300, z, 0.8);
      if (yaw !== null ? Math.abs(y - P[1]) > 12 && n < 50 : n < 40 && (n % 3 === 0 && kind !== 'raptor' && kind !== 'wolf') !== (y > 3)) continue;   // 3体に1体は屋上
      if ([[w, 0], [-w, 0], [0, w], [0, -w]].some(([i, k]) => Math.abs(World.floorBelow(x + i, 300, z + k, 0.3) - y) > 0.3)) continue;
      Object.assign(e, this.make(x, y + (fall ? 45 : kind === 'fly' ? 12 : 0), z, kind), { air: fall || kind === 'fly' });
      if (this.blocked(e, x, y, z)) continue;
      return true;
    }
    e.state = 'gone'; e.t = 1;
    return false;
  },

  blocked(e, x, y, z) {
    const r = 0.5 * e.s, h = 1.5 * e.s;
    return World.query(x - r, y + 0.5, z - r, x + r, y + h, z + r).some((b) => b.hx > 1.2 || b.hz > 1.2) ||   // 細い木は気にせず進む
      Props.list.some((b) => b.asleep && b.x0 < x + r && b.x1 > x - r && b.z0 < z + r && b.z1 > z - r && b.y0 < y + h && b.y1 > y + 0.1);
  },

  // 壁にぶつからず、屋上から落ちないように1歩動く。進めなければ false
  walk(e, dx, dz) {
    const stuck = this.blocked(e, ...e.p);
    let ok = true;
    for (const [i, d] of [[0, dx], [2, dz]]) {
      if (!d) continue;
      const p = e.p.slice(); p[i] += d;
      const edge = Math.max(Math.abs(p[0]), Math.abs(p[2])) > ISLAND - 3;
      if ((!stuck && this.blocked(e, ...p)) || edge || World.floorBelow(p[0], p[1] + 0.4, p[2]) < e.p[1] - 0.7) ok = false;
      else e.p = p;
    }
    return ok;
  },

  center(e) { return [e.p[0], e.p[1] + (e.kind === 'boss' ? Boss.mid(e) : 0.85 * e.s + (e.lift || 0) + (e.bob || 0)), e.p[2]]; },
  giant(e) { return e.kind === 'rex' || e.kind === 'mantis'; },      // ティラノと巨大カマキリ
  alive(e) { return e.state !== 'fly' && e.state !== 'ridden' && e.state !== 'gone' && e.state !== 'dying'; },

  // ---- やっつける ----
  // 当てる。体力が残れば後ずさり、なくなれば吹っ飛ぶ。当たったら true
  hit(e, v, damage = 1, beam = false) {
    if (!this.alive(e) || e.inv > 0 || (this.stray && (this.giant(e) || e.kind === 'rhino'))) return false;
    if (e.kind === 'boss') return Boss.hit(e, Math.min(damage, 2), beam);
    if (e.guard && beam && e.state !== 'dizzy' && -Math.sin(e.yaw) * v[0] - Math.cos(e.yaw) * v[2] < -0.3 * Math.hypot(v[0], v[2])) {   // 正面のビームは盾で防ぐ
      e.inv = 0.3; e.flash = 0.1;
      if (damage > 1) { e.guard = false; e.state = 'dizzy'; e.t = 0; }                  // 溜めビームなら盾が割れ、しばらくふらつく
      Game.onGuard(e, damage > 1);
      return true;
    }
    if (((e.kind === 'rex' || e.kind === 'rhino') && e.state === 'dizzy') || (e.kind === 'mantis' && e.state === 'stuck')) { damage *= 2; Game.sfx('効いてる!!', 1.3); }
    e.hp -= damage;
    if (e.hp <= 0) { this.ko(e, v); return true; }
    const l = Math.hypot(v[0], v[2]) || 1;
    e.inv = 0.25; e.flash = 0.18; e.push = this.giant(e) ? [0, 0] : [v[0] / l * 9, v[2] / l * 9]; e.cool = Math.max(e.cool, 0.5);
    if (!this.giant(e) && ['wind', 'lunge', 'walk', 'slash', 'burst'].includes(e.state)) { e.state = 'chase'; e.t = 0; }
    Game.onFoeHit(e);
    return true;
  },

  ko(e, v) {
    if (!this.alive(e)) return;
    if ((e.kind === 'big' || e.kind === 'rhino' || this.giant(e) || Math.random() < (e.kind === 'cyborg' ? 0.4 : 0.08))) Items.add(e.p);
    if (!Beam.on && this.near(e) > 0.5) Cells.add(CELL.body);                  // 体を使って倒すと、エネルギーが少し戻る
    e.p = this.center(e);                               // ここからは体の中心で扱う
    e.state = 'fly'; e.mark = null; e.t = 0; e.hits = 0; e.alert = 0; e.v = v.slice(); e.q = Q.yaw(e.yaw);
    if (e.kind === 'bomb') {                            // 爆弾ロボは、飛ばした先にいる敵へ向かう
      let best = 45, to = null;
      const l = Math.hypot(v[0], v[2]) || 1;
      for (const o of this.list) {
        if (!this.alive(o)) continue;
        const c = this.center(o), x = c[0] - e.p[0], z = c[2] - e.p[2], d = Math.hypot(x, z);
        if (d < best && d > 3 && (x * v[0] + z * v[2]) / (d * l) > 0.4) { best = d; to = c; }
      }
      if (to) { const T = 0.35 + best / 45; e.v = [(to[0] - e.p[0]) / T, (to[1] - e.p[1]) / T + GRAVITY * 0.4 * T, (to[2] - e.p[2]) / T]; }
    }
    e.w = [0, 1, 2].map(() => (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 9));
    if (e.rammed) return;                               // サイがはね飛ばした敵は、自分の手柄にならない
    this.kills++; if (e.kind !== 'boss') Ult.add(this.giant(e) ? ULT.giant : e.kind === 'big' || e.kind === 'rhino' ? ULT.big : ULT.kill);
    this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 1.5;
    Game.onKo(e, this.combo);
    if (e.kind === 'rex') Dino.fell(e, v);
    if (e.kind === 'mantis') Mantis.fell(e, v);
    Level.killed(e);
  },

  // 衝撃波に入った敵を吹っ飛ばす。dir を渡すと前方向き（狙いは甘め）
  blast(x, y, z, radius, power, dir, damage = 1, done = null) {
    let hits = 0;
    for (const e of this.list) {
      if (!this.alive(e) || (done && done.has(e))) continue;
      const c = this.center(e), d = [c[0] - x, c[1] - y, c[2] - z], l = V.len(d);
      if (l > radius + (e.s - 1) * 0.8) continue;
      const n = V.norm(d);
      if (dir && l > 2.5 && V.dot(n, dir) < 0.2) continue;
      const f = Math.max(22, power * 1.3), out = dir ? V.norm([dir[0] + n[0] * 0.35, Math.max(dir[1], 0), dir[2] + n[2] * 0.35]) : V.norm([n[0], 0, n[2]]);
      if (this.hit(e, [out[0] * f, 13 + Math.random() * 7 + out[1] * f, out[2] * f], damage)) { hits++; if (done) done.add(e); }
    }
    return hits;
  },

  // ---- 進める ----
  step(dt) {
    this.calm -= dt; this.skillCalm -= dt; this.gunCalm -= dt; this.comboT -= dt;
    for (const e of this.list) {
      e.t += dt; e.cool -= dt; e.alert -= dt; e.inv -= dt; e.flash -= dt; e.squash = damp(e.squash, 0, 9, dt);
      if (e.state === 'gone') { if (e.t > Level.c.respawn && (!Level.c.boss || (Boss.alive() && this.list.filter((o) => this.alive(o)).length <= Level.c.count))) this.place(e, true); }
      else if (e.state === 'ridden') { if (Ride.rhino !== e) { e.state = 'gone'; e.t = 0; } }      // 主人公が乗っているサイは、js/ride.js が動かす
      else if (e.state === 'dying') Boss.dying(e, dt);
      else if (e.state === 'fly') this.fly(e, dt);
      else if (e.course) Course.think(e, dt);
      else if (e.kind === 'boss') { Boss.think(e, dt); if (this.alive(e)) Boss.touch(e); }
      else if (e.kind === 'rex') { Dino.rex(e, dt); if (this.alive(e)) Dino.touch(e); }
      else if (e.kind === 'mantis') { Mantis.think(e, dt); if (this.alive(e)) Mantis.touch(e); }
      else if (e.kind === 'rhino') { Rhino.think(e, dt); if (this.alive(e)) Rhino.touch(e); }
      else {
        if (Math.abs(e.push[0]) + Math.abs(e.push[1]) > 0.2) { this.walk(e, e.push[0] * dt, e.push[1] * dt); const k = Math.exp(-5 * dt); e.push[0] *= k; e.push[1] *= k; }
        this.think(e, dt); if (this.alive(e)) this.touch(e); }
      if (World.scene === 'bounce') this.bounce(e, dt); else e.bob = 0;
    }
    this.crowd(); Cyborg.step(dt); Wolf.step(dt);
  },

  fly(e, dt) {
    e.v[1] -= GRAVITY * 0.8 * dt;
    for (let i = 0; i < 3; i++) e.p[i] += e.v[i] * dt;
    Q.integrate(e.q, e.w, dt);
    for (const o of this.list) {                        // 吹っ飛んだ敵が別の敵に当たると巻き込む
      if (!this.alive(o) || (e.rammed && o.kind === 'rhino')) continue;      // サイがはね飛ばした敵は、サイには当たらない
      const c = this.center(o);
      if (Math.hypot(c[0] - e.p[0], c[1] - e.p[1], c[2] - e.p[2]) < 0.85 * (e.s + o.s) + (e.kind === 'bomb' ? 1 : 0) && (e.kind !== 'bomb' || !(e.hits = 2))) { o.rammed = e.rammed; this.hit(o, [e.v[0] * 0.8, 14, e.v[2] * 0.8]); if (this.alive(o)) o.rammed = false; if (o.kind === 'boss') e.hits = 2; }
    }
    const hit = World.pointHit([e.p[0], e.p[1] - 0.4, e.p[2]]);
    if (hit) {
      const vn = V.dot(e.v, hit.n);
      for (let i = 0; i < 3; i++) { e.p[i] += hit.n[i] * hit.d; if (vn < 0) e.v[i] = (e.v[i] - hit.n[i] * vn * 1.6) * 0.75; }
      e.hits++;
      Sound.thud(0.2 * this.near(e));
      if (World.scene === 'bounce' && hit.n[1] > 0.5 && e.kind !== 'bomb' && e.hits < 4) { e.v[1] = Math.max(Math.abs(e.v[1]) * 1.1, 24); e.w = e.w.map((w) => w * 1.3); if (this.near(e) > 0.2) { Sound.tone(0.12, 200, 520, 0.2, 'sine'); Game.sfx('ボヨーン', 0.9); } }      // トランポリンでは、倒した敵も跳ねて飛んでいく
    }
    if (e.hits >= (World.scene === 'bounce' && e.kind !== 'bomb' ? 4 : e.kind === 'bomb' ? 1 : 2) || e.t > (World.scene === 'bounce' ? 3.5 : 2.2)) {
      if (e.kind === 'bomb') Attacks.boom(e.p, 6, 0, { foes: true });                   // 倒した爆弾ロボは飛んだ先で爆発
      Game.onPoof(e.p, !e.hits && e.p[1] > 12, this.near(e), KINDS[e.kind].color);
      e.state = 'gone'; e.t = Level.c.boss ? -6 - Math.random() * 6 : -Math.random() * 2;   // ボス戦の手下は、ゆっくり補充
    }
  },

  near(e) { return clamp(1 - Math.hypot(e.p[0] - Player.p[0], e.p[1] - Player.p[1], e.p[2] - Player.p[2]) / 70, 0, 1); },

  think(e, dt) {
    const d = [Player.p[0] - e.p[0], Player.p[1] - Player.hh - e.p[1], Player.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]);
    const L = Level.c, K = KINDS[e.kind], gun = e.kind === 'gun', near = 1.5 + Math.max(0, e.s - 1.25) * 0.9;
    if (flat > 115) { this.place(e, true); return; }                     // 遠く離れたら近くに出し直す
    if (e.kind === 'fly') { this.hover(e, d, flat, dt); return; }
    if (e.state === 'leap') { this.leap(e, dt); return; }

    const floor = World.floorBelow(e.p[0], e.p[1] + 0.4, e.p[2]);
    if (e.air || e.p[1] > floor + 0.5) {
      e.air = true;
      e.v[1] = Math.max(e.v[1] - GRAVITY * dt, -34); e.p[1] += e.v[1] * dt;
      if (e.p[1] > floor) return;
      if (e.v[1] < -15) { e.squash = 1; if (flat < 60) { Game.dust([e.p[0], floor, e.p[2]], 8 * e.s, 5 * e.s); Sound.thud(0.35 * e.s * this.near(e)); if (e.s > 2) Game.addShake(0.3 * this.near(e)); } }
      e.air = false; e.v[1] = 0;
    }
    e.p[1] = floor;

    const face = Math.atan2(-d[0], -d[2]), sees = !Game.dead && (gun ? flat < FOE.gunRange + 10 : flat < L.sight && Math.abs(d[1]) < (e.kind === 'jump' || e.kind === 'cyborg' ? 60 : e.kind === 'big' || e.kind === 'wolf' || Dino.is(e) ? 25 : 5));
    const skill = e.cool <= 0 && this.skillCalm <= 0;
    const turn = (to, rate) => { e.yaw += Math.atan2(Math.sin(to - e.yaw), Math.cos(to - e.yaw)) * (1 - Math.exp(-rate * dt)); };
    const go = (sp) => { e.step += sp * dt * 3.2; return this.walk(e, -Math.sin(e.yaw) * sp * dt, -Math.cos(e.yaw) * sp * dt); };
    const to = (s) => { e.state = s; e.t = 0; };

    if (e.state === 'walk') {
      if (sees && this.calm <= 0) { to('chase'); e.alert = 0.8; if (e.kind === 'cyborg') { Sound.screech(0.3 + 0.7 * this.near(e)); e.cool = 0.5; } else if (e.kind === 'raptor') { Sound.raptor(0.3 + 0.7 * this.near(e)); e.cool = 0.6; } else if (e.kind === 'wolf') { Sound.bark(0.2 + 0.5 * this.near(e)); e.cool = 0.6; } else Sound.tone(0.06 * this.near(e), 500, 900, 0.12, 'square'); return; }
      if (e.t > 3) { e.t = -Math.random() * 2; e.aim = Math.random() * 6.283; }
      if (e.t > 0) { turn(e.aim ?? e.yaw, 4); if (!go(FOE.walk)) { e.aim = e.yaw + 2 + Math.random() * 2; } }
    } else if (e.kind === 'cyborg' && e.state !== 'crouch') { Cyborg.think(e, d, flat, face, sees, dt);
    } else if (Dino.is(e)) { Dino.think(e, d, flat, face, sees, dt);
    } else if (e.kind === 'wolf') { Wolf.think(e, d, flat, face, sees, dt);
    } else if (e.state === 'chase') {
      if (!sees && (flat > L.sight * 1.4 || e.t > 4)) { to('walk'); return; }
      if (sees) e.t = 0;
      turn(face, 6);
      if (e.kind === 'bomb') {
        if (flat > 2.6) go(Math.max(7.5, L.chase * K.speed)); else if (Math.abs(d[1]) < 4) to('fuse');
      } else if (e.kind === 'jump' && skill && flat > 5 && flat < 42 && Math.abs(d[1]) < 60) { to('crouch'); this.skillCalm = L.gap * 0.9;
      } else if (e.kind === 'shield' && skill && flat > 5 && flat < 20 && Math.abs(d[1]) < 2.5) { to('ready'); this.skillCalm = L.gap * 0.9;
      } else if (e.kind === 'big' && skill && flat > 9 && flat < 34 && d[1] < 25) { to('throw'); this.skillCalm = L.gap * 0.9;
      } else if (gun) {
        const far = Math.hypot(flat, d[1]);
        if (far > FOE.gunRange * 0.8) go(L.chase * K.speed);
        if (far < FOE.gunRange && e.cool <= 0 && this.gunCalm <= 0) {
          const c = this.muzzle(e), a = [Player.p[0] - c[0], Player.p[1] - c[1], Player.p[2] - c[2]], l = V.len(a);
          if (Beam.cast(c, V.norm(a), l) >= l - 1) { to('aim'); this.gunCalm = L.gap * 0.8; } else e.cool = 0.5;
        }
      } else if (flat > near + 0.7) go(L.chase * K.speed);
      else if (e.cool <= 0 && this.calm <= 0 && Math.abs(d[1]) < near) { to('wind'); this.calm = L.gap; }   // 順番に1体ずつ来る
    } else if (e.state === 'aim') {                     // 狙いをつけて撃つ
      turn(face, 8);
      if (e.t > 0.9 + (e.shots || 0) * 0.22) {
        Shots.add(this.muzzle(e)); Sound.shot(0.3 + 0.7 * this.near(e)); e.shots = (e.shots || 0) + 1;
        if (e.shots >= Math.min(4, 1 + Math.floor(Level.n / 3))) { e.shots = 0; e.cool = 2.2 + Math.random(); to('chase'); }   // Level 3 から連射
      }
    } else if (e.state === 'fuse') {                    // 自爆：点滅して、少し後に爆発
      turn(face, 8); go(1.5);
      if (e.t > 0.75) { e.state = 'gone'; e.t = 0; this.stray = true; Attacks.boom(this.center(e), 4.6, L.damage * K.damage, { foes: true }); this.stray = false; }      // 自爆の巻きぞえ。巨大な敵には効かない
    } else if (e.state === 'throw') {                   // 岩投げ
      turn(face, 8);
      if (e.t > 0.8) {
        const T = 1 + flat * 0.018, from = [e.p[0], e.p[1] + 2 * e.s, e.p[2]];
        Attacks.lob(from, Attacks.ahead(T, 0.5), T, 'rock', 3, L.damage * 1.3); Sound.whoosh(0.8 * this.near(e)); e.cool = 3 + Math.random() * 2; to('chase');
      }
    } else if (e.state === 'crouch') {                  // 踏みつけ：しゃがんで、狙った所へ跳ぶ
      turn(face, 8); e.squash = Math.max(e.squash, clamp(e.t * 2, 0, 1) * 0.8);
      const cy = e.kind === 'cyborg';                   // サイボーグは構えが短く、低く速く跳ぶ
      if (e.t > (cy ? 0.45 : 0.6)) {
        const T = (1.35 + flat * 0.012 + Math.max(0, d[1]) * 0.03) * (cy ? 0.75 : 1), c = Attacks.ahead(T, 0.45);
        let p = null;                                   // 物があれば、すぐ隣に降りる
        for (let k = 0; k < 9 && !p; k++) { const a = k * 2.4, r = k ? 2 + k * 0.3 : 0, x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r, y = World.floorBelow(x, c[1] + 2, z); if (Math.abs(y - c[1]) < 2.5 && !this.blocked(e, x, y, z)) p = [x, y, z]; }
        if (!p) { e.cool = 1; to('chase'); return; }
        e.v = [(p[0] - e.p[0]) / T, (p[1] - e.p[1]) / T + GRAVITY * T / 2, (p[2] - e.p[2]) / T];
        e.mark = { p, r: 4.2, T }; e.squash = 0; to('leap'); Sound.whoosh(0.7 * this.near(e));
      }
    } else if (e.state === 'ready') {                   // 突進の構え
      if (e.t < 0.45) turn(face, 9);
      if (e.t > 0.75) { e.struck = false; to('rush'); Sound.whoosh(0.8 * this.near(e)); }
    } else if (e.state === 'rush') {                    // まっすぐ突進。止まると隙ができる
      const ok = go(21);
      if (!e.struck && flat < 1.9 && Math.abs(d[1]) < 1.9) { e.struck = true; Game.hurt(L.damage * K.damage, [-Math.sin(e.yaw) * 19, 9, -Math.cos(e.yaw) * 19]); }
      if (!ok) { Sound.thud(0.6 * this.near(e)); Game.dust(this.center(e), 8, 5); }
      if (!ok || e.t > 1.05) to('dizzy');
    } else if (e.state === 'dizzy') {
      if (e.t > 1.7) { e.cool = 1.2; to('chase'); }
    } else if (e.state === 'wind') {
      turn(face, 8);
      if (e.t > L.windup * K.windup) to('lunge');
    } else if (e.state === 'lunge') {
      go(12 + Math.min(6, Level.n * 0.8));
      if (flat < near && Math.abs(d[1]) < near) {
        const n = V.norm([d[0], 0, d[2]]);
        const f = FOE.shove * (e.kind === 'big' ? 1.7 : 1);
        Game.hurt(L.damage * K.damage, [n[0] * f, e.kind === 'big' ? 10 : 7, n[2] * f]);
        this.calm = L.gap; e.cool = FOE.rest; to('chase');
      } else if (e.t > 0.3) { e.cool = FOE.rest; to('chase'); }
    }
  },

  // 跳んでいる間。着地で地面に衝撃が走る
  leap(e, dt) {
    e.v[1] -= GRAVITY * dt;
    for (let i = 0; i < 3; i++) e.p[i] += e.v[i] * dt;
    if (e.t < e.mark.T) return;
    const m = e.mark;
    const cy = e.kind === 'cyborg';
    e.p = m.p.slice(); e.v = [0, 0, 0]; e.mark = null; e.squash = 1; e.state = 'chase'; e.t = 0; e.cool = cy ? 0.5 : 1.8 + Math.random() * 1.2;      // サイボーグは着地からすぐ斬りにくる
    Attacks.boom(m.p, m.r * (cy ? 0.8 : 1), Level.c.damage * KINDS[cy ? 'cyborg' : 'jump'].damage, { ground: true });
    if (cy) Game.sfx('ザンッ!!', 1.3);
  },

  // 飛ぶロボ。主人公の斜め上を回りながら爆弾を落とす
  hover(e, d, flat, dt) {
    const L = Level.c, t = Game.time * 0.5 + e.step, aim = e.state === 'aim';
    const to = [Player.p[0] + Math.cos(t) * 12, Math.max(Player.p[1] + 8, World.floorBelow(e.p[0], e.p[1], e.p[2]) + 5) + Math.sin(t * 3) * 1.2, Player.p[2] + Math.sin(t) * 12];
    const w = [to[0] - e.p[0], to[1] - e.p[1], to[2] - e.p[2]], l = V.len(w), sp = Math.min(l * 1.5, aim ? 2 : 11 + Level.n * 0.4);
    for (let i = 0; i < 3; i++) e.v[i] = damp(e.v[i], l > 0.01 ? w[i] / l * sp : 0, 3, dt);
    const p = e.p.map((x, i) => x + e.v[i] * dt);
    if (this.blocked(e, ...p)) { e.p[1] += 9 * dt; e.v[0] *= 0.9; e.v[2] *= 0.9; } else e.p = p;      // 建物に当たったら上へよける
    e.yaw += Math.atan2(Math.sin(Math.atan2(-d[0], -d[2]) - e.yaw), Math.cos(Math.atan2(-d[0], -d[2]) - e.yaw)) * (1 - Math.exp(-6 * dt));
    if (e.state === 'walk') e.state = 'chase';
    if (aim && e.t > 0.6) {
      const T = 1.15, from = [e.p[0], e.p[1] - 0.3, e.p[2]];
      Attacks.lob(from, Attacks.ahead(T, 0.5), T, 'bomb', 3.6, L.damage * KINDS.fly.damage); Sound.shot(0.5 * this.near(e));
      e.state = 'chase'; e.t = 0; e.cool = 2.6 + Math.random() * 1.5;
    } else if (!aim && e.cool <= 0 && this.skillCalm <= 0 && flat < 20 && d[1] < 0 && !Game.dead) { e.state = 'aim'; e.t = 0; this.skillCalm = L.gap * 0.9; }
  },

  // トランポリンの世界では、敵も跳ねている。大きい敵は低く、重く
  bounce(e, dt) {
    if (!this.alive(e) || e.course || ['boss', 'rex', 'mantis', 'fly'].includes(e.kind) || e.air || e.state === 'leap' || e.state === 'charge' || e.state === 'paw') { e.bob = Math.max(0, (e.bob || 0) - 30 * dt); e.bv = 0; return; }
    e.bv = (e.bv || 0) - GRAVITY * dt; e.bob = (e.bob || 0) + e.bv * dt;
    if (e.bob <= 0) {
      e.bob = 0; e.bv = (e.s > 2 ? 7 : 9.5) + Math.random() * 6; e.squash = Math.max(e.squash, 0.5);
      const n = this.near(e); if (n > 0.3 && Math.random() < 0.5) Sound.tone(0.05 * n, 120 + 200 / e.s, 220 + 300 / e.s, 0.12, 'sine');
    }
  },
  muzzle(e) { return [e.p[0] - Math.sin(e.yaw) * 0.8 * e.s, e.p[1] + 1.0 * e.s + (e.bob || 0), e.p[2] - Math.cos(e.yaw) * 0.8 * e.s]; },

  // 主人公や飛んできた物との接触
  touch(e) {
    const P = Player, c = this.center(e), d = [c[0] - P.p[0], c[1] - P.p[1], c[2] - P.p[2]], flat = Math.hypot(d[0], d[2]), h = 0.85 * e.s + P.hh;
    const sp = V.len(P.v), reach = 0.5 * e.s + P.hw;
    const blown = Game.inv > 0.35 && P.dashT <= 0 && !P.slamming;                    // 攻撃で飛ばされている間は、こちらから当たった扱いにしない
    if (!blown && flat < reach + 0.45 && Math.abs(d[1]) < h + 0.15) {
      const n = flat > 0.01 ? [d[0] / flat, 0, d[2] / flat] : [1, 0, 0];
      if (e.state === 'leap' && P.p[1] < c[1]) return;                             // 跳んでくる相手は下からは触れない
      if (!P.grounded && P.v[1] < -3 && P.p[1] - P.hh > c[1] - 0.35 * e.s) {    // 踏みつけ
        const dir = P.slamming || P.dashT > 0, drop = P.fallFrom - P.p[1];      // 高い所から落ちてくるほど強い
        if (drop >= 50 && !Course.on()) { Extras.meteor([P.p[0], P.p[1] - P.hh, P.p[2]], drop); return; }
        this.hit(e, [n[0] * 20, 16, n[2] * 20], (P.slamming ? 2 : 1) + (drop > 20 ? 2 : drop > 8 ? 1 : 0));
        if (!dir) { P.bounce(18); Game.onStomp(); }
        return;
      }
      if (sp > (Ride.kind ? 15 : 22) && (P.v[0] * n[0] + P.v[2] * n[2] > 8 || P.dashT > 0)) {       // 体当たり（全力疾走・ダッシュ）
        const l = V.norm(P.v), f = clamp(sp, 24, 55);
        this.hit(e, [l[0] * f, 12 + Math.max(0, l[1]) * f, l[2] * f]);
        return;
      }
      if (flat < reach && e.state !== 'lunge' && e.state !== 'rush' && e.state !== 'cut' && e.kind !== 'fly') this.walk(e, n[0] * (reach - flat), n[2] * (reach - flat));   // ゆっくりなら押しのけるだけ
    }
    for (const b of Props.list) {                       // 飛んできた木箱や車
      if (b.asleep || V.len(b.v) < 7) continue;
      const rr = b.r + 0.75 * e.s;
      if (Math.abs(b.p[0] - c[0]) < rr && Math.hypot(b.p[0] - c[0], b.p[1] - c[1], b.p[2] - c[2]) < rr) { this.hit(e, [b.v[0] * 1.1, 13, b.v[2] * 1.1]); return; }
    }
  },

  // 敵どうしが重ならないように
  crowd() {
    const l = this.list.filter((e) => this.alive(e) && !e.air && e.state !== 'leap');
    for (let i = 0; i < l.length; i++) for (let k = i + 1; k < l.length; k++) {
      const a = l[i], b = l[k]; if (a.kind === 'boss' || b.kind === 'boss') continue;
      const x = b.p[0] - a.p[0], z = b.p[2] - a.p[2], d = Math.hypot(x, z), r = this.giant(a) && this.giant(b) ? 7 : this.giant(a) || this.giant(b) ? 4 : 0.65 * (a.s + b.s);
      if (d >= r || d < 0.01 || Math.abs(a.p[1] - b.p[1]) > 1.5) continue;
      const m = (r - d) * 0.15 / d;
      if (!this.giant(a)) this.walk(a, -x * m, -z * m);
      if (!this.giant(b)) this.walk(b, x * m, z * m);
      if (this.giant(a) && this.giant(b) && d < 7) for (const [e, k] of [[a, -1], [b, 1]]) { const y = Dino.stand(e.p[0] + k * x / d * 0.15, e.p[2] + k * z / d * 0.15); if (y !== null) { e.p[0] += k * x / d * 0.15; e.p[2] += k * z / d * 0.15; } }      // 巨大な敵どうしは、重ならないように離れる
    }
  },

  // ---- 描く ----
  // 体の部品を置く道具。o は体の中心、q は向き、s は大きさ、sq は縦のつぶれ
  rig(o, q, s, sq) {
    const part = (x, y, z, a, b, c, col, mat = 0, spin = null) => { const r = Q.rot(q, [x * s, y * s * sq, z * s]); Render.push(o[0] + r[0], o[1] + r[1], o[2] + r[2], a * s, b * s * sq, c * s, col, mat, spin ? Q.mul(q, spin) : q); };
    const seg = (a, b, w, col, mat = 0, depth = w) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; part((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, Math.hypot(...d) / 2 + w * 0.5, depth, col, mat, Q.up(d)); };
    return { part, seg };
  },
  draw() {
    for (const e of this.list) {
      if (e.state === 'gone') continue;
      if (e.state === 'ridden') { const at = Player.at(clamp(Game.acc * 120, 0, 1)); const k = View.bird ? 0 : 1.5; e.yaw = View.bird ? Ride.yaw : Player.yaw; e.p = [at[0] + Math.sin(e.yaw) * k, at[1] - Player.hh, at[2] + Math.cos(e.yaw) * k]; }      // 一人称では肩の上に座り、頭と角が見えるように
      if (e.kind === 'boss') { Boss.draw(e); continue; }
      if (e.mark) Attacks.ring(e.mark.p, e.mark.r, e.t / e.mark.T);
      const fuse = e.state === 'fuse' ? clamp(e.t / 0.75, 0, 1) : 0, s = e.s * (1 + fuse * 0.35), fly = e.state === 'fly', time = Game.time, dizzy = e.state === 'dizzy', thin = e.kind === 'cyborg';
      const wind = e.state === 'wind' ? clamp(e.t / (Level.c.windup * KINDS[e.kind].windup), 0, 1) : 0, aim = e.state === 'aim' ? clamp(e.t / 0.9, 0, 1) : 0, angry = e.state !== 'walk';
      const tilt = fly || thin || this.giant(e) ? 0 : wind * 0.35 - (e.state === 'lunge' || e.state === 'rush' ? 0.4 : 0) + (dizzy ? Math.sin(time * 9) * 0.15 : 0), sw = fly ? 0.25 : Math.sin(e.step) * 0.22;
      const sq = 1 - e.squash * (thin ? 0.2 : 0.45) - wind * 0.15, hop = fly || thin ? 0 : Math.abs(Math.sin(e.step)) * (this.giant(e) ? 0.03 : 0.06);
      const ty = Q.yaw(e.yaw), q = fly ? e.q : Q.mul(ty, [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)]);          // 向き × 前後の傾き
      const o = fly ? e.p : [e.p[0], e.p[1] + (0.85 * sq + hop) * s + (e.lift || 0) + (e.bob || 0) - (e.sink || 0), e.p[2]];
      const { part, seg } = this.rig(o, q, s, sq);
      if (thin) { const g = e.state === 'burst' ? 1 : e.state === 'chase' ? clamp(Math.hypot(...(e.gv || [0, 0])) / 14, 0.05, 1) : 0.05; e.glide = fly ? 0 : lerp(e.glide || 0.05, g, 0.15); }
      const white = e.flash > 0 || (fuse && Math.sin(e.t * 45) > 0);
      Looks[e.kind](e, { part, seg, sw, fly, angry, aim, dizzy, t: time, body: white ? C.white : KINDS[e.kind].color, mat: e.flash > 0 ? 5 : 0 });
      if (thin && !fly) {                                                                      // 赤い目の残像
        const eye = Q.rot(q, [0, 0.95 * s, -0.4 * s]).map((x, i) => x + o[i]), tr = e.trail = e.trail || [];
        tr.push(eye); if (tr.length > 9) tr.shift();
        for (let i = 1; i < tr.length; i++) { const a = tr[i - 1], b = tr[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = V.len(d); if (l > 0.15 && l < 4) Render.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0.012 * i, l / 2, 0.012 * i, BLOOD, 5, Q.up(d)); }
      }
      if (dizzy) for (let k = 0; k < 3; k++) { const a = time * 5 + k * 2.1; part(Math.cos(a) * 0.6, 1.25, Math.sin(a) * 0.6, 0.09, 0.09, 0.09, C.yellow, 5); }
      if (e.max > 1 && !fly && e.state !== 'ridden' && !this.giant(e) && !(thin && e.hp === e.max)) for (let i = 0; i < e.max; i++) {                               // 残りの体力
        const r = Q.rot(Q.yaw(Player.yaw), [(i - (e.max - 1) / 2) * 0.62, 0, 0]);
        Render.push(o[0] + r[0], e.p[1] + (thin ? 2.35 : 2.15) * s, o[2] + r[2], 0.25, 0.12, 0.05, i < e.hp ? C.vermilion : C.navy, 0, Q.yaw(Player.yaw));
      }
      if (e.alert > 0) { const y = e.p[1] + 2.5 * s, k = Math.min(1, (0.8 - e.alert) * 8); for (const [h, c] of [[0.42, 0.28], [-0.18, 0.1]]) Render.push(e.p[0], y + h, e.p[2], 0.11 * k, c * k, 0.11 * k, C.yellow, 0, ty); }   // 「!」
    }
  },
};
