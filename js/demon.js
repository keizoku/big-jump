'use strict';
// 大魔王。Level 15、30… のボス。いちばん強い。地面から少し浮いて、すべるように迫ってくる。
//   nova : 宙に浮いて力をため、あたり一帯を吹き飛ばす。赤い輪の外へ逃げろ。建物も車も吹き飛ぶ
//   orbs : 手から光の玉を撃つ。ライトセーバーではね返すと、大魔王に当たる
//   rain : 両手を上げて、爆弾の雨を降らせる
//   laser: 目からビーム（巨大ロボと同じ）
//   warp : 消えて、横や後ろに現れる
//   tired: 大技の後は、胸の宝石が光って、ダメージ2倍
//   clash: 極太ビーム。溜めビームで受け止めると押し合いになり、ボタン連打で押し勝てば大ダメージ
// 体力が半分になると怒って、吹き飛ばしが大きく、速くなる。
// 3段階に変身する。体力がなくなるたびに、体力を満タンに戻して姿を変える。
//   第1形態：冠とマントの大魔王
//   第2形態（真の姿）：ひと回り大きくなって羽が生え、空を飛び回って急降下してくる
//   第3形態（最終形態）：さらに巨大に。マントも冠も捨て、体のひびが赤く光る。すべての技が速く強く、休みも短い。画面のふちが暗くなる
const DEMON = {
  hp: 0.65,                       // 同じレベルの巨大ロボの何倍の体力か（1つの形態あたり。最終形態は1.2倍）
  mid: 6, top: 11.5,              // 体の中心と、頭（角を除く）の高さ m
  glide: 8, glideRage: 12,        // 迫ってくる速さ m/s
  nova: 24, novaRage: 32,         // 吹き飛ばしの届く距離 m
  charge: 1.6, chargeRage: 1.15,  // 吹き飛ばすまでのため（秒）
  tired: 2.6,
  big: 1.35, huge: 1.7,           // 第2形態と最終形態の大きさ
  clash: 0.17,                    // 押し合いで、大魔王が押し返す強さ（1 秒あたり）
};
const ROBE = [0.17, 0.07, 0.16], ARMOR = [0.52, 0.10, 0.16], ARMOR_RAGE = [0.80, 0.13, 0.18], GILT = [0.95, 0.74, 0.26], ASH = [0.44, 0.38, 0.54];
const RED_AURA = [0.92, 0.10, 0.18], HORN = [0.93, 0.89, 0.78], CAPE = [0.10, 0.04, 0.10], CAPE_IN = [0.62, 0.08, 0.14], AURA = [0.62, 0.24, 0.86], DARK = [0.20, 0.04, 0.26];

const Demon = {
  clash: null, resume: 1,
  is: (n) => n % (BOSS.every * 3) === 0,

  enter(e, p) {
    e.demon = true; e.hp = e.max = Math.round(e.max * DEMON.hp);
    e.p = [p[0], p[1] + 34, p[2]]; e.v = [0, 0, 0]; e.to = p; e.state = 'descend'; e.t = 0; e.enter = true; e.mark = null;
    e.arms = [[-0.35, -1, 0.05], [0.35, -1, 0.05]]; e.fade = 1; e.lift = 1.5; e.whisper = 6; this.clash = null;
    const f = e.form = this.resume; this.resume = 1;      // やられた後のやり直しは、負けた時の姿から
    e.form2 = f > 1; e.form3 = f > 2; e.scale = f > 2 ? DEMON.huge : f > 1 ? DEMON.big : 1;
    if (e.form3) e.hp = e.max = Math.round(e.max * 1.2);
    Sound.roar(); Game.sfx('ゴゴゴゴ…', 1.6);
  },
  S: (e) => e.scale || 1,

  // 体力がなくなった。最終形態でなければ、変身して体力を満タンに戻す
  next(e) {
    e.form = (e.form || 1) + 1; e.form2 = true; e.form3 = e.form === 3; e.grow = this.S(e); e.from = null;
    if (e.form3) e.max = Math.round(e.max * 1.2);
    e.hp = 1; e.enter = true; e.rage = false; e.mark = null; e.big = null; Boss.laser = null; this.clash = null;
    Attacks.list = []; Attacks.waves = []; Shots.list = Shots.list.filter((s) => s.mine);
    Boss.to(e, 'transform'); Sound.roar(); Game.stop = 0.2; Game.slowT = 0.8; Game.addShake(0.8);
    if (e.form3) { Game.sfx('許さん…許さんぞ!!', 2.4); Sound.over(); }
    else { Game.sfx('…フフフ。よくぞここまで', 1.8); Level.tell('form2', '<b>大魔王が変身する！</b>体力が元に戻った。空を飛び回り、急降下してくる。赤い輪から離れろ'); }
  },
  hands(e) { const S = this.S(e), r = Q.rot(Q.yaw(e.yaw), [0, 7.2 * S, -4.6 * S]); return [e.p[0] + r[0], e.p[1] + r[1], e.p[2] + r[2]]; },
  eye(e) { const S = this.S(e), r = Q.rot(Q.yaw(e.yaw), [0, 8.85 * S, -0.8 * S]); return [e.p[0] + r[0], e.p[1] + r[1], e.p[2] + r[2]]; },
  ground(e) { return [e.p[0], World.floorBelow(e.p[0], e.p[1] + 2, e.p[2]), e.p[2]]; },

  // 浮かぶ高さへ寄せる。建物の上も、すべって越えていく
  hover(e, dt, extra = 0) {
    const P = Player, base = World.floorBelow(e.p[0], e.p[1] + 10, e.p[2]), want = Math.max(base, Math.min(P.p[1] - P.hh - 2, base + 30)) + e.lift + extra + Math.sin(Game.time * 1.7) * 0.35;
    e.p[1] = damp(e.p[1], want, 3, dt);
  },

  think(e, dt) {
    const P = Player, L = Level.c, rage = e.rage, d = [P.p[0] - e.p[0], P.p[1] - P.hh - e.p[1], P.p[2] - e.p[2]], flat = Math.hypot(d[0], d[2]), st = e.state;
    const arm = (l, r) => { e.want = [l, r]; };
    arm([-0.35, -1, 0.05], [0.35, -1, 0.05]);
    if (Game.dead) { Boss.laser = null; e.mark = null; this.clash = null; if (st !== 'descend') Boss.to(e, 'chase'); }
    if (st === 'transform') {                           // 体力を満タンに戻しながら、姿を変える
      const last = e.form === 3, T = last ? 3.8 : 2.6, k = clamp(e.t / T, 0, 1);
      arm(last && e.t < 1.6 ? [-0.5, -0.3, -0.6] : [-1, 0.5, 0], last && e.t < 1.6 ? [0.5, -0.3, -0.6] : [1, 0.5, 0]);
      e.scale = lerp(e.grow, last ? DEMON.huge : DEMON.big, k * k); e.hp = Math.max(1, Math.round(e.max * k)); Game.addShake(dt * (last ? 2.6 : 1.5)); this.hover(e, dt, 2);
      if (Math.random() < dt * (last ? 70 : 40)) Game.dust(Enemies.center(e), 3, 12 + k * 8, last && Math.random() < 0.6 ? RED_AURA : AURA);
      if (last && !e.said && e.t > 1.6) { e.said = true; Game.sfx('見せてやろう…最終形態を!!', 2.2); Sound.roar(); Game.stop = 0.1; }
      if (e.t > T) {
        e.enter = false; e.said = false; e.lift = 8; e.hp = e.max; this.blow(e, last ? 34 : 22, 0, true);
        Game.sfx(last ? '恐怖を教えてやろう!!' : 'これが真の姿だ!!', 2.4); Boss.to(e, 'roar');
        if (last) Level.tell('form3', '<b>大魔王の最終形態！</b>すべての技が速く、強い。休みも短い。これを倒せば終わりだ');
      }
      e.arms = e.arms.map((a, i) => V.norm(a.map((x, k) => damp(x, e.want[i][k], 10, dt))));
      return;
    }
    if (e.form3 && st === 'chase' && !Game.dead && (e.whisper -= dt) <= 0) { e.whisper = 7 + Math.random() * 5; Game.sfx(['逃げられんぞ…', 'もう終わりだ…', 'フフフ…', '震えるがいい…'][Math.floor(Math.random() * 4)], 1.3); Sound.tone(0.18, 70, 40, 0.8, 'sawtooth'); }

    if (st === 'descend') {                             // 黒い光の柱の中を、ゆっくり降りてくる
      e.p[1] = damp(e.p[1], e.to[1] + 1.5, 1.6, dt); arm([-1, 0.35, 0], [1, 0.35, 0]);
      if (Math.random() < dt * 30) Game.dust([e.p[0] + (Math.random() - 0.5) * 6, e.to[1], e.p[2] + (Math.random() - 0.5) * 6], 2, 8, AURA);
      if (e.t > 2.2) { e.enter = false; if (e.form2) e.lift = 8; this.blow(e, 14, 0, false); Game.sfx(e.form2 ? '何度来ても同じだ!!' : 'ひれ伏せ!!', 2); Boss.to(e, 'roar'); }
    } else if (st === 'roar') {
      Boss.turn(e, 4, dt); this.hover(e, dt); arm([-1, 0.4, 0], [1, 0.4, 0]); Game.addShake(0.6 * dt);
      if (e.t > 1.3) { e.cool = 0.6; Boss.to(e, 'chase'); }
    } else if (st === 'chase') {
      Boss.turn(e, 5, dt); this.hover(e, dt);
      if (flat > 13) { const sp = (e.form3 ? 21 : e.form2 ? 16 : rage ? DEMON.glideRage : DEMON.glide) * dt; e.p[0] += d[0] / flat * sp; e.p[2] += d[2] / flat * sp; e.step += dt * 2; }
      if (e.cool > 0 || Game.dead) return;
      let next;
      if (flat > 60) next = 'warp';
      else {
        const l = ['nova', 'orbs', 'rain', 'laser', 'warp', 'clash', flat < 26 ? 'nova' : 'orbs', ...(e.form2 ? ['dive', 'dive', 'clash'] : []), ...(e.form3 ? ['nova', 'orbs', 'dive', 'rain'] : [])].filter((s) => s !== e.last);
        next = l[Math.floor(Math.random() * l.length)];
      }
      if (next === 'laser' && !Boss.sees(e)) next = 'orbs';
      e.last = next; e.done = false; e.shots = 0; Boss.to(e, next);
      if (next === 'nova') { const R = e.form3 ? 36 : rage ? DEMON.novaRage : DEMON.nova; e.mark = { p: this.ground(e), r: R, T: e.form3 ? 1.0 : rage ? DEMON.chargeRage : DEMON.charge }; Sound.tone(0.3, 60, 240, e.mark.T, 'sawtooth'); Game.sfx('ハァァァッ…', 1.5); Level.tell('nova', '<b>大魔王が力をためている！</b>赤い輪の外へ逃げろ'); }
      if (next === 'laser') Sound.tone(0.2, 120, 900, 1.1, 'sawtooth');
      if (next === 'warp') { Sound.whoosh(0.8); Game.dust(Enemies.center(e), 20, 10, AURA); }
      if (next === 'clash') { Sound.tone(0.25, 80, 400, 1.3, 'sawtooth'); Game.sfx('受けてみよ…!!', 1.5); Level.tell('clash', Touch.on ? '<b>極太ビームが来る！</b>ビームを溜めて受け止め、連打で押し返せ。よけてもいい' : '<b>極太ビームが来る！</b>クリックか E で溜めて受け止め、連打で押し返せ。よけてもいい'); }
      if (next === 'dive') { const c = Attacks.ahead(1.5, 0.6); e.mark = { p: c, r: 11, T: 1.5 }; Sound.whoosh(1); Game.sfx('ゆくぞ!!', 1.4); }
    } else if (st === 'nova') {                          // 宙に上がって、ためて、吹き飛ばす
      arm([-0.3, 1, -0.15], [0.3, 1, -0.15]); this.hover(e, dt, clamp(e.t / e.mark.T, 0, 1) * 4);
      if (Math.random() < dt * 40) { const a = Math.random() * 6.28, r = e.mark.r * (0.4 + Math.random() * 0.6); Game.dust([e.p[0] + Math.cos(a) * r, e.mark.p[1] + 0.3, e.p[2] + Math.sin(a) * r], 1, 4, AURA); }
      Game.addShake(dt * 0.8 * clamp(e.t / e.mark.T, 0, 1));
      if (e.t >= e.mark.T) {
        const m = e.mark; e.mark = null;
        this.blow(e, m.r, L.damage * 2.2, true);
        if (rage || e.form3) Attacks.wave(m.p, L.damage);
        Boss.to(e, 'tired');
      }
    } else if (st === 'orbs') {                          // 片手を突き出して、光の玉を撃つ
      Boss.turn(e, 5, dt); this.hover(e, dt); arm([-0.35, -1, 0.05], [0.15, 0.15, -1]);
      const n = e.form3 ? 10 : rage ? 7 : 4, gap = e.form3 ? 0.12 : rage ? 0.17 : 0.24;
      if (e.t > (e.form3 ? 0.35 : 0.6) + e.shots * gap && e.shots < n) {
        const h = Q.rot(Q.yaw(e.yaw), [1.4 * this.S(e), 7.4 * this.S(e), -4.2 * this.S(e)]);
        Shots.add([e.p[0] + h[0], e.p[1] + h[1], e.p[2] + h[2]]); Sound.shot(0.9); Sound.tone(0.12, 300, 90, 0.2, 'sawtooth'); e.shots++;
        if (e.shots === 1) Level.tell('orbs', Touch.on ? '<b>光の玉</b>「セーバー」ではね返せば、大魔王に当たる' : '<b>光の玉</b>C でセーバーを振れば、はね返して大魔王に当てられる');
      }
      if (e.shots >= n && e.t > 1 + n * gap) Boss.rest(e);
    } else if (st === 'rain') {                          // 爆弾の雨
      Boss.turn(e, 3, dt); this.hover(e, dt, 2); arm([-0.7, 1, 0], [0.7, 1, 0]);
      const n = e.form3 ? 18 : rage ? 14 : 9;
      if (e.t > 0.7 + e.shots * 0.1 && e.shots < n) {
        const T = 1.5 + flat * 0.005, c = Attacks.ahead(T, 0.5), r = e.shots ? 3 + Math.random() * 12 : 0, a = Math.random() * 6.283, x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r;
        Attacks.lob([e.p[0], e.p[1] + 11, e.p[2]], [x, World.floorBelow(x, c[1] + 2, z), z], T, 'bomb', 3.6, L.damage, true); Sound.shot(0.6); e.shots++;
      }
      if (e.shots >= n && e.t > 1.2 + n * 0.1) Boss.rest(e);
    } else if (st === 'laser') { this.hover(e, dt); Boss.fire(e, dt, rage || e.form3); }
    else if (st === 'dive') {                           // 第2形態：舞い上がってから、赤い輪へ急降下
      arm([-0.8, 0.6, 0.3], [0.8, 0.6, 0.3]);
      const up = e.form3 ? 0.6 : 0.9;
      if (e.t < up) { this.hover(e, dt, 9); Boss.turn(e, 6, dt); }
      else {
        if (!e.from) { e.from = e.p.slice(); Sound.whoosh(1); Game.sfx('ズオッ!!', 1.4); }
        const k = clamp((e.t - up) / (e.form3 ? 0.42 : 0.55), 0, 1), m = e.mark ? e.mark.p : e.p; arm([-0.3, 0.3, -1], [0.3, 0.3, -1]);
        e.p = [lerp(e.from[0], m[0], k), lerp(e.from[1], m[1] + 0.5, k * k), lerp(e.from[2], m[2], k)];
        if (k >= 1) { e.from = null; e.mark = null; this.blow(e, e.form3 ? 15 : 12, L.damage * 1.6, false); Boss.to(e, 'tired'); e.t = e.form3 ? 1.6 : 1; }
      }
    } else if (st === 'clash') this.clashStep(e, dt, L);
    else if (st === 'warp') {                           // 消えて、主人公の横か後ろに現れる
      e.fade = clamp(1 - e.t / 0.4, 0, 1) + clamp((e.t - 0.6) / 0.3, 0, 1);
      if (!e.done && e.t > 0.45) {
        e.done = true; const a = P.yaw + Math.PI * (0.5 + Math.random()), r = 15 + Math.random() * 5, x = P.p[0] - Math.sin(a) * r, z = P.p[2] - Math.cos(a) * r;
        e.p = [x, World.floorBelow(x, P.p[1] + 8, z) + e.lift, z]; e.yaw = Math.atan2(x - P.p[0], z - P.p[2]);
        Game.dust(Enemies.center(e), 24, 10, AURA); Sound.whoosh(1); Game.sfx('シュンッ', 1.2);
      }
      if (e.t > 0.9) { e.fade = 1; e.cool = 0.35; Boss.to(e, 'chase'); }
    } else if (st === 'tired') {                         // 大技の後は、ひざをついて息を切らす。胸の宝石が光る
      e.p[1] = damp(e.p[1], World.floorBelow(e.p[0], e.p[1] + 2, e.p[2]) + 0.2, 4, dt); arm([-0.6, -0.8, -0.3], [0.6, -0.8, -0.3]);
      if (Math.random() < dt * 8) Game.dust([e.p[0], e.p[1] + 10, e.p[2]], 2, 5);
      if (e.t > (e.form3 ? 1.7 : DEMON.tired)) Boss.rest(e);
    }
    e.arms = e.arms.map((a, i) => V.norm(a.map((x, k) => damp(x, e.want[i][k], 10, dt))));
  },

  // 極太ビーム。溜めビームで受け止めれば押し合い、そうでなければ撃ち抜く。よけることもできる
  clashStep(e, dt, L) {
    const P = Player, c = this.clash, H = this.hands(e);
    e.want = [[-0.15, 0.15, -1], [0.15, 0.15, -1]];
    if (c) {      // 押し合い
      c.t += dt; c.k -= (DEMON.clash + (e.rage ? 0.05 : 0) + (e.form2 ? 0.06 : 0) + (e.form3 ? 0.05 : 0)) * dt; Game.addShake(dt * 0.6);
      if ((c.say -= dt) <= 0) { c.say = 0.7; Game.sfx('連打!!', 1.5); }
      if (c.k >= 1) {
        this.clash = null; e.inv = 0; Game.sfx('押し勝った!!', 2.2); Sound.explode(1); Game.dust(H, 40, 16, BEAM_COLOR); Game.addShake(0.8);
        Boss.hit(e, Math.round(e.max * 0.15), true); if (Enemies.alive(e)) { Boss.to(e, 'tired'); }
      } else if (c.k <= 0 || c.t > 7) {
        this.clash = null; const d = V.norm([P.p[0] - e.p[0], 0, P.p[2] - e.p[2]]);
        Game.hurt(L.damage * (c.k <= 0 ? 2.5 : 1), [d[0] * 30, 16, d[2] * 30]); Sound.explode(1); Game.sfx(c.k <= 0 ? '押し負けた…!!' : 'ドカーン!!', 1.8); Boss.rest(e);
      }
      return;
    }
    if (e.big) {      // 撃ち抜く極太ビーム
      const b = e.big; b.t += dt; b.o = H;
      const w = [P.p[0] - b.o[0], P.p[1] - b.o[1], P.p[2] - b.o[2]], s = V.dot(w, b.d);
      if (!b.hit && s > 0 && s < b.len && V.len(w.map((x, i) => x - b.d[i] * s)) < 2.6 && Game.inv <= 0) { b.hit = true; Game.hurt(L.damage * 2, [b.d[0] * 30, 12, b.d[2] * 30]); }
      if (Math.random() < dt * 30) { const q = b.o.map((x, i) => x + b.d[i] * b.len); Game.dust(q, 4, 10, AURA); Props.blast(...q, 4, 14); }
      if (b.t > 0.9) { e.big = null; Boss.to(e, 'tired'); }
      return;
    }
    Boss.turn(e, e.t < 1 ? 6 : 1.5, dt); this.hover(e, dt);
    if (e.t < 1.3) return;
    if ((Beam.charging && Beam.charge > 0.25) || Beam.on) {      // 受け止めた
      this.clash = { e, k: 0.5, t: 0, say: 0 }; Beam.reset(); Game.sfx('ぶつかった!! 連打!!', 2); Sound.beam(1, 1); Game.stop = 0.12; Game.addShake(0.5);
      Level.tell('mash', Touch.on ? '<b>押し合い！</b>ビームのボタンを連打して押し返せ' : '<b>押し合い！</b>クリックか E を連打して押し返せ');
      return;
    }
    const d = V.norm([P.p[0] - H[0], P.p[1] - H[1], P.p[2] - H[2]]);
    e.big = { o: H, d, len: Beam.cast(H, d, 160), t: 0, hit: false }; Sound.beam(1, 0.9); Game.sfx('ズオオオッ!!', 1.8); Game.addShake(0.4);
  },
  // 押し合い中に、ボタンを押した
  push() { if (this.clash) { this.clash.k += 0.055; Sound.tone(0.06, 500, 700, 0.05, 'square'); } },
  // 2 点を結ぶ光の柱
  ray(a, b, w, col) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = V.len(d); if (l < 0.1) return; const u = d.map((x) => x / l); Render.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, l / 2, w, col, MAT.FLAT, Saber.toward(u)); },

  // あたり一帯を吹き飛ばす。主人公、ほかの敵、車、建物の壁まで
  blow(e, R, damage, big) {
    const P = Player, g = this.ground(e), o = [e.p[0], e.p[1] + DEMON.mid, e.p[2]];
    const d = [P.p[0] - o[0], P.p[1] - o[1], P.p[2] - o[2]], l = V.len(d), flat = Math.hypot(d[0], d[2]) || 1;
    if (damage && l < R) Game.hurt(damage, [d[0] / flat * 38, 22, d[2] / flat * 38]);
    else if (l < R * 1.5) P.shove([d[0] / flat * 16, 8, d[2] / flat * 16]);      // 届かなくても、風で押される
    Enemies.blast(o[0], o[1], o[2], R, 34, null, 9, new Set([e]));
    Props.blast(...g, R, 40); Wreck.chain(g, R);
    let n = 0;
    for (let k = 0; k < 20 && n < (big ? 9 : 3); k++) {      // まわりの壁を吹き飛ばす
      const a = k / 20 * 6.283, dir = [Math.cos(a), 0, Math.sin(a)];
      for (const h of [2, 7]) {
        const from = [o[0], g[1] + h, o[2]], s = Beam.cast(from, dir, R);
        if (s < R - 0.5 && Wreck.smash([from[0] + dir[0] * s, from[1], from[2] + dir[2] * s], dir, 1)) { n++; break; }
      }
    }
    Game.crack(g, R * 0.6); Game.dust(g, 70, R * 0.9); Game.dust(o, 40, R * 0.7, AURA); Game.dust(o, 20, R * 0.5, C.yellow);
    Sound.explode(1); Sound.ko(0.8); Game.addShake(1); Game.stop = big ? 0.15 : 0.05;
    Game.sfx(big ? 'ドゴォォォォン!!' : 'ズオオッ!!', big ? 2.4 : 1.8);
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; Game.dust([g[0] + Math.cos(a) * R * 0.95, g[1] + 0.3, g[2] + Math.sin(a) * R * 0.95], 2, 6); }
  },

  // ---- 描く ----
  draw(e) {
    const fly = e.state === 'fly', t = Game.time, dying = e.state === 'dying', tired = e.state === 'tired';
    if (e.mark) Attacks.ring(e.mark.p, e.mark.r, e.t / e.mark.T);
    if (e.state === 'descend') for (let i = 0; i < 6; i++) { const a = t * 3 + i * 1.05; Render.push(e.p[0] + Math.cos(a) * 2.5, e.to[1] + 20, e.p[2] + Math.sin(a) * 2.5, 0.3, 20, 0.3, DARK, MAT.FLAT, [0, 0, 0, 1]); }
    const fade = e.fade ?? 1; if (fade < 0.05 || (fade < 1 && Math.sin(t * 60) > 0)) return;      // 消える時はちらつく
    const jit = dying ? Math.sin(t * 70) * 0.25 : 0, sink = tired ? 1.1 : 0, sq = fade, S = this.S(e);
    const q = fly ? e.q : Q.yaw(e.yaw), base = fly ? [e.p[0], e.p[1] - DEMON.mid * S, e.p[2]] : [e.p[0] + jit, e.p[1] - sink, e.p[2]];
    const lean = tired ? [Math.sin(0.25), 0, 0, Math.cos(0.25)] : [0, 0, 0, 1], qb = Q.mul(q, lean);
    const white = e.flash > 0 || (dying && Math.sin(e.t * 40) > 0), mat = white ? 5 : 0, tint = (c) => white ? C.white : c;
    const part = (x, y, z, a, b, c, col, m = mat, spin = null) => { const r = Q.rot(qb, [x * S, y * S * sq, z * S]); Render.push(base[0] + r[0], base[1] + r[1], base[2] + r[2], a * S, b * S * sq, c * S, tint(col), m, spin || qb); };
    // 衣と鎧
    const F3 = e.form3 && e.state !== 'transform' || (e.form === 3 && e.state === 'transform' && e.t > 1.6), au = e.form3 ? RED_AURA : AURA, glow = 0.7 + Math.sin(t * 6) * 0.3;
    part(0, 2.2, 0, 1.9, 2.2, 1.4, F3 ? DARK : ROBE); part(0, 0.15, 0, 1.98, 0.15, 1.46, F3 ? DARK : GILT);
    part(0, 4.6, 0, 1.75, 0.3, 1.3, F3 ? DARK : GILT); part(0, 6.1, 0, 1.8, 1.3, 1.2, e.form2 ? DARK : e.rage ? ARMOR_RAGE : ARMOR);
    const gem = tired ? 0.45 + Math.sin(t * 14) * 0.08 : 0.4;
    part(0, 6.4, -1.25, gem, gem, 0.12, tired ? C.yellow : CAPE_IN, tired ? 5 : mat); if (tired) part(0, 6.4, -1.4, gem * 0.5, gem * 0.5, 0.06, C.vermilion, 5);
    if (F3) for (const [x, y, h, a] of [[-0.9, 6.2, 0.9, 0.4], [0.6, 5.8, 1.1, -0.3], [0.1, 3.0, 1.4, 0.2], [-1.0, 2.0, 1.0, -0.5], [1.1, 2.6, 0.9, 0.5], [0.2, 6.9, 0.5, 0]]) { const cq = Q.mul(qb, [0, 0, Math.sin(a / 2), Math.cos(a / 2)]); part(x, y, -1.24, 0.07, h, 0.04, C.vermilion, 5, cq); part(x, y, 1.24, 0.07, h, 0.04, C.vermilion, 5, cq); }      // 体のひびが赤く光る
    for (const i of [-1, 1]) { part(i * 2.3, 7.4, 0, 0.8, 0.55, 0.9, F3 ? DARK : GILT); part(i * 2.6, 8.2, 0, 0.15, 0.4, 0.15, HORN); part(i * 2.2, 8.0, 0.35, 0.12, 0.3, 0.12, HORN); }
    // 首と頭
    part(0, 7.7, 0, 0.5, 0.4, 0.5, ASH); part(0, 8.7, 0, 0.75, 0.85, 0.75, ASH);
    part(0, 9.05, -0.76, 0.72, 0.12, 0.07, ROBE);
    const eyes = Boss.laser && e === Boss.e ? C.yellow : e.rage ? C.vermilion : C.yellow;
    for (const i of [-1, 1]) part(i * 0.33, 8.85, -0.78, 0.2, tired ? 0.04 : 0.09, 0.05, tired ? C.navy : F3 ? C.vermilion : eyes, tired ? 0 : 5);
    if (F3) for (const i of [-1, 1]) part(i * 0.26, 9.25, -0.78, 0.13, tired ? 0.03 : 0.06 * glow + 0.02, 0.05, C.vermilion, 5);      // 最終形態は、目が4つ
    part(0, 8.2, -0.78, 0.36, 0.06, 0.04, C.navy); for (const i of [-1, 1]) part(i * 0.2, 8.1, -0.8, 0.05, 0.1, 0.03, C.white);
    if (!F3) part(0, 9.55, 0, 0.82, 0.12, 0.82, GILT); if (!F3) for (let k = -2; k <= 2; k++) part(k * 0.32, 9.75, -0.8, 0.07, 0.18 - Math.abs(k) * 0.03, 0.05, GILT);      // 冠
    for (const i of [-1, 1]) { part(i * 1.05, 9.7, 0, 0.3, 0.25, 0.25, HORN); part(i * 1.45, 10.15, 0.05, 0.22, 0.35, 0.2, HORN); part(i * 1.62, 10.8, 0.1, 0.15, 0.4, 0.15, HORN); part(i * 1.55, 11.35, 0.12, 0.08, 0.2, 0.08, HORN); if (F3) { part(i * 1.4, 11.9, 0.1, 0.07, 0.45, 0.07, HORN); part(i * 1.2, 12.5, 0.05, 0.05, 0.3, 0.05, C.vermilion, 5); } }      // 曲がった角。最終形態はさらに伸びる
    // マントと高い襟
    const flap = Math.sin(t * 2.3) * 0.12 + (fly ? 0 : clamp(e.step % 1, 0, 0.1)), cq = Q.mul(qb, [Math.sin(-0.12 - flap / 2), 0, 0, Math.cos(-0.12 - flap / 2)]);
    if (!F3) { part(0, 4.4, 1.45, 2.3, 3.3, 0.1, CAPE, mat, cq); part(0, 4.5, 1.32, 2.1, 3.1, 0.06, CAPE_IN, mat, cq);
    part(0, 8.7, 0.95, 1.35, 0.95, 0.1, CAPE_IN);
    for (const i of [-1, 1]) part(i * 1.25, 8.9, 0.4, 0.1, 0.9, 0.6, CAPE_IN); }
    // 第2形態の羽。背中から、はばたく
    if (e.form2 || e.state === 'transform') {
      const g = e.form2 ? 1 : clamp(e.t / 2.4, 0, 1), fl = Math.sin(t * (e.state === 'dive' ? 9 : 4)) * 0.35;
      for (const s of [-1, 1]) {
        const a = s * (0.45 + fl), wq = [0, 0, Math.sin(a / 2), Math.cos(a / 2)], sp = Q.mul(qb, wq), at = (v) => { const o = Q.rot(wq, v); return [s * 1.0 + o[0], 7.6 + o[1], 1.1 + o[2]]; };
        for (const [v, sz, col] of [[[s * 3.2 * g, 0.9, 0], [3.2 * g, 0.12, 0.12], HORN], [[s * 3.0 * g, -0.4, 0], [3.0 * g, 1.3, 0.05], F3 ? CAPE_IN : DARK], [[s * 1.8 * g, -1.9, 0], [1.6 * g, 0.4, 0.05], F3 ? CAPE_IN : DARK], [[s * 6.3 * g, 1.1, 0], [0.12, 0.45, 0.12], HORN]]) { const p = at(v); part(p[0], p[1], p[2], sz[0], sz[1], sz[2], col, mat, sp); }
      }
    }
    // 腕。肩から e.arms の向きへ
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, dir = e.arms[i], tq = Q.mul(qb, Saber.toward(dir)), sh = [s * 2.35, 7.0, 0];
      const at = (k) => [sh[0] + dir[0] * k, sh[1] + dir[1] * k, sh[2] + dir[2] * k];
      const seg = (k, a, b, c, col, m) => { const p = at(k); part(p[0], p[1], p[2], a, b, c, col, m ?? mat, tq); };
      seg(1.1, 0.55, 1.1, 0.55, ROBE); seg(3.1, 0.5, 0.95, 0.5, e.rage ? ARMOR_RAGE : ARMOR); seg(3.6, 0.6, 0.35, 0.6, GILT); seg(4.4, 0.42, 0.45, 0.35, ASH);
      for (const c of [-1, 0, 1]) { const p = at(4.95); const r = Q.rot(tq, [c * 0.2, 0, 0]); part(p[0] + r[0], p[1] + r[1], p[2] + r[2], 0.06, 0.25, 0.06, HORN, mat, tq); }      // 爪
    }
    // 闇のオーラ。ためている時は大きく、頭の上に黒い玉
    const ch = e.state === 'nova' && e.mark ? clamp(e.t / e.mark.T, 0, 1) : 0, R = 2.8 + ch * 2.5;
    if (e.state === 'clash' && !this.clash && !e.big) { const k = clamp(e.t / 1.3, 0, 1) * 0.9 + Math.sin(t * 30) * 0.06, h = this.hands(e); Render.push(...h, k, k, k, AURA, 5, Q.yaw(t * 6)); Render.push(...h, k * 0.5, k * 0.5, k * 0.5, C.white, 5, Q.yaw(-t * 8)); }      // 手の先にためる光
    if (e.big) { const b = e.big, end = b.o.map((x, i) => x + b.d[i] * b.len), w = 1.6 * clamp(Math.min(b.t / 0.1, (0.9 - b.t) / 0.2), 0, 1) + Math.sin(t * 50) * 0.1; this.ray(b.o, end, w, AURA); this.ray(b.o, end, w * 0.45, C.white); }
    if (this.clash && this.clash.e === e) {      // 押し合い：ふたつのビームがぶつかる
      const P = Player, l = P.look(), o = View.bird ? 0.9 : 3.5, hand = [P.p[0] + l[0] * o, P.p[1] + (View.bird ? 0.35 : -0.55) + l[1] * o, P.p[2] + l[2] * o], D = this.hands(e), k = clamp(this.clash.k, 0, 1), M = hand.map((x, i) => lerp(x, D[i], k)), p = 0.08 * Math.sin(t * 60);
      const bw = View.bird ? 0.45 : 0.3; this.ray(hand, M, bw + p, BEAM_COLOR); this.ray(hand, M, bw * 0.4, C.white); this.ray(D, M, 0.9 + p, AURA); this.ray(D, M, 0.35, C.white);
      const b = 1.4 + Math.sin(t * 40) * 0.3; Render.push(...M, b, b, b, C.yellow, 5, Q.yaw(t * 9)); Render.push(...M, b * 1.3, b * 0.3, b * 0.3, C.white, 5, Q.yaw(-t * 7));
      if (Math.random() < 0.5) Game.dust(M, 2, 12, Math.random() < 0.5 ? BEAM_COLOR : AURA);
    }
    if (!white) for (let k = 0; k < 12; k++) { const a = t * (1.6 + ch * 4) + k * 0.524, y = 1 + ((k * 0.83 + t * (0.6 + ch * 2)) % 10); part(Math.cos(a) * R, y, Math.sin(a) * R, 0.16 + ch * 0.12, 0.16 + ch * 0.12, 0.16 + ch * 0.12, au, 5, Q.yaw(a)); }
    if (ch > 0) {
      const k = 0.3 + ch * 1.1 + Math.sin(t * 30) * 0.06, y = 13 + ch;      // とげとげの黒い玉
      for (let j = 0; j < 3; j++) { const sp = Q.mul(Q.yaw(t * (4 + j) + j), [Math.sin(0.4 + j * 0.5), 0, 0, Math.cos(0.4 + j * 0.5)]); part(0, y, 0, k * 1.5, k * 0.28, k * 0.28, AURA, 5, sp); part(0, y, 0, k * 0.28, k * 1.5, k * 0.28, AURA, 5, sp); }
      part(0, y, 0, k * 0.7, k * 0.7, k * 0.7, DARK, 5, Q.yaw(t * 3)); part(0, y, 0, k * 0.35, k * 0.35, k * 0.35, C.yellow, 5, Q.yaw(-t * 6));
    }
    if (tired) for (let k = 0; k < 4; k++) { const a = t * 4 + k * 1.57; part(Math.cos(a) * 1.4, 11.8, Math.sin(a) * 1.4, 0.22, 0.22, 0.22, C.yellow, 5); }
    Boss.drawLaser(e, t);
  },
};
