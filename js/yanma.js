'use strict';
// 巨大トンボ。広げた羽は約15m。空をゆっくり回ってから、急降下して主人公をつかまえる
//   つかまると、空高くへ運ばれて落とされる。運ばれる間にボタンを連打すると、振りほどける
//   落とされても、地面に着く前にジャンプ（空気を蹴る）、ダッシュ、急降下のどれかを使えば助かる。何もしないと大きなダメージ
//   よけると、勢いあまって低い所でふらつく。その間はダメージが2倍
const YANMA = {
  from: 4, size: 4.2,                              // 出始めるレベル、大きさ
  high: 21, ring: 34,                              // 空を回る高さと、輪の半径 m
  aim: 1.0, dive: 0.75, reach: 3.4,                // ねらう時間、急降下の時間（秒）、つかまえる距離 m
  lift: 26, up: 58, free: 7,                       // 運ぶ速さ m/s、運ぶ高さ m、振りほどくのに要るボタンの回数
  stun: 0.8, tired: 2.4, hurt: 2.4,                // 落とされて動けない時間、ふらつく時間、地面に落ちた時のダメージ（体当たりの何倍か）
};
const YANMA_BODY = [0.09, 0.10, 0.12], YANMA_BAND = [0.98, 0.80, 0.10], YANMA_EYE = [0.10, 0.62, 0.42], YANMA_WING = [0.78, 0.90, 0.93], YANMA_VEIN = [0.20, 0.17, 0.16];
Object.assign(KINDS, { yanma: { color: YANMA_BODY, size: () => YANMA.size, speed: 1, windup: 1, damage: YANMA.hurt } });

const Yanma = {
  prey: null, limp: 0, tug: 0, drop: false,
  hp: () => 7 + Math.floor(Math.max(0, Level.n - 4) / 2),
  reset() { this.prey = null; this.limp = 0; this.tug = 0; this.drop = false; },
  // 上に屋根などがなく、つかまえてよい時か
  open() { const P = Player; return !(Game.dead || Game.trip > 0 || Ride.kind || Course.on() || Sea.in || Sea.zone || Surge.on || Ult.t >= 0 || Demon.clash || this.limp > 0) && World.floorBelow(P.p[0], 300, P.p[2], 0.8) <= P.p[1] - P.hh + 1; },

  place(e) {
    const P = Player.p, a = Math.random() * 6.283, r = 80, hp = e.kind === 'yanma' && e.state !== 'gone' && e.hp > 0 ? e.hp : 0;
    Object.assign(e, Enemies.make(P[0] - Math.sin(a) * r, P[1] + 40, P[2] - Math.cos(a) * r, 'yanma'), { air: true, ang: a, pitch: 0, roll: 0, vel: [0, 0, 0], cool: 5 }); if (hp) e.hp = hp; return true;
  },

  // 行きたい所へ、なめらかに飛ぶ
  fly(e, to, sp, dt, face) {
    const d = to.map((x, i) => x - e.p[i]), l = V.len(d) || 1, k = Math.min(1, l / 10) * sp, was = e.yaw;
    e.vel = e.vel.map((v, i) => damp(v, d[i] / l * k, 3.2, dt)); for (let i = 0; i < 3; i++) e.p[i] += e.vel[i] * dt;
    e.p[1] = Math.max(e.p[1], World.floorBelow(e.p[0], 300, e.p[2], 1) - 1.2);
    const y = face ?? Math.atan2(-e.vel[0], -e.vel[2]), t = Math.atan2(Math.sin(y - e.yaw), Math.cos(y - e.yaw)); e.yaw += t * (1 - Math.exp(-4 * dt));
    e.roll = damp(e.roll, clamp((e.yaw - was) / dt * 0.35, -0.6, 0.6), 5, dt); e.pitch = damp(e.pitch, clamp(-Math.hypot(e.vel[0], e.vel[2]) * 0.012, -0.3, 0), 5, dt);
  },

  think(e, dt) {
    const P = Player, Y = YANMA, feet = P.p[1] - P.hh, mid = Enemies.center(e), d = P.p.map((x, i) => x - mid[i]), l = V.len(d), near = clamp(1 - l / 90, 0, 1), face = Math.atan2(-d[0], -d[2]), to = (s) => { e.state = s; e.t = 0; };
    if (l > 230) { this.place(e); return; }
    // 羽音
    if ((e.hum = (e.hum || 0) - dt) < 0) { e.hum = 0.09; Sound.burst(0.05 * near * near, 240, 190, 0.1, 'bandpass'); }
    if (e.state === 'walk' || e.state === 'chase') {       // 空を回る
      e.state = 'walk'; e.ang += dt * 0.55; this.fly(e, [P.p[0] - Math.sin(e.ang) * Y.ring, Math.max(feet, World.floorBelow(P.p[0], 300, P.p[2])) * 0.5 + feet * 0.5 + Y.high, P.p[2] - Math.cos(e.ang) * Y.ring], 24, dt);
      if (e.cool <= 0 && l < 75 && Enemies.calm <= 0 && this.open()) { to('aim'); e.alert = 0.8; Sound.mantis(0.7); Game.sfx('ブゥゥン…!!', 1.7); Level.tell('yanma', '<b>巨大トンボ</b>つかまると、空から落とされる！ 赤い輪が出たら、横へ逃げろ'); }
    } else if (e.state === 'aim') {                         // 空中で止まって、ねらう
      e.vel = e.vel.map((v) => damp(v, 0, 5, dt)); for (let i = 0; i < 3; i++) e.p[i] += e.vel[i] * dt; const t = Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)); e.yaw += t * (1 - Math.exp(-7 * dt)); e.pitch = damp(e.pitch, -0.55, 4, dt); e.roll = damp(e.roll, 0, 5, dt);
      const w = 0.25; e.mark = { p: [P.p[0] + P.v[0] * w, 0, P.p[2] + P.v[2] * w], r: Y.reach + 0.6, T: Y.aim }; e.mark.p[1] = World.floorBelow(e.mark.p[0], P.p[1] + 1, e.mark.p[2]);
      if (!this.open()) { e.mark = null; e.cool = 2; to('walk'); return; }
      if (e.t > Y.aim) { const v = V.len(P.v) > 34 ? 0.35 : 0.6; e.from = e.p.slice(); e.to = [P.p[0] + P.v[0] * Y.dive * v, 0, P.p[2] + P.v[2] * Y.dive * v]; e.to[1] = Math.max(World.floorBelow(e.to[0], P.p[1] + 1, e.to[2]), P.grounded ? -99 : feet - 1) - 0.85 * e.s + 2.6; e.mark.p = [e.to[0], World.floorBelow(e.to[0], P.p[1] + 1, e.to[2]), e.to[2]]; e.mark.T = Y.aim + Y.dive; e.state = 'dive'; e.t = 0; Sound.whoosh(1); Game.sfx('ギュオオッ!!', 1.7); }
    } else if (e.state === 'dive') {                        // 急降下
      const k = clamp(e.t / Y.dive, 0, 1), q = k * k * (3 - 2 * k), was = e.p; e.p = [lerp(e.from[0], e.to[0], q), lerp(e.from[1], e.to[1], Math.sin(k * Math.PI / 2)), lerp(e.from[2], e.to[2], q)]; e.vel = e.p.map((x, i) => (x - was[i]) / dt); e.yaw = Math.atan2(e.from[0] - e.to[0], e.from[2] - e.to[2]); e.pitch = lerp(-0.55, 0.15, k);
      if (k > 0.55 && l < Y.reach + 0.4 && this.open()) { if (P.dashT > 0 || P.slamming || Game.inv > 0) { if (P.dashT > 0 || P.slamming) { Enemies.hit(e, [d[0], 10, d[2]], 2); e.mark = null; this.miss(e); } } else { this.grab(e); return; } }
      if (k >= 1) this.miss(e);
    } else if (e.state === 'tired') {                       // 勢いあまって、低い所でふらつく。ここが隙
      const y = World.floorBelow(e.p[0], e.p[1] + 3, e.p[2]) - 0.85 * e.s + 2.6 + Math.sin(e.t * 5) * 0.5; e.vel = e.vel.map((v) => v * Math.exp(-3 * dt)); e.p[0] += e.vel[0] * dt; e.p[2] += e.vel[2] * dt; e.p[1] = damp(e.p[1], y, 5, dt); e.roll = Math.sin(e.t * 7) * 0.35; e.pitch = damp(e.pitch, 0.1, 5, dt);
      if (Math.random() < dt * 10) Game.dust([e.p[0], y, e.p[2]], 1, 5); if (e.t > Y.tired) { e.cool = Math.max(3.5, 7 - Level.n * 0.2); to('walk'); }
    } else if (e.state === 'carry') this.carry(e, dt);
    else to('walk');
  },
  miss(e) { e.mark = null; e.state = 'tired'; e.t = 0; const g = [e.p[0], World.floorBelow(e.p[0], e.p[1] + 4, e.p[2]), e.p[2]]; Game.dust(g, 24, 13); Sound.thud(0.6); Game.addShake(0.25 * Enemies.near(e)); Level.tell('yanmaMiss', '<b>チャンス</b>トンボがふらついている！ 今なら2倍効く'); },

  grab(e) {
    const P = Player; this.prey = e; this.tug = 0; e.mark = null; e.state = 'carry'; e.t = 0; e.base = P.p[1]; e.hop = P.p.slice(); e.vel = [e.vel[0] * 0.2, 0, e.vel[2] * 0.2]; Object.assign(P, { charging: false, charge: 0, dashT: 0, slamming: false, wall: null, grounded: false }); P.setV([0, 0, 0]);
    Game.addShake(0.6); Sound.hurt(); Sound.whoosh(1); Game.dust(Game.feet(), 26, 12); Game.sfx('ガシィッ!!', 2);
  },
  // 6本の脚でつかんだまま、空高くへ
  carry(e, dt) {
    const P = Player, Y = YANMA; if (this.prey !== e) { e.state = 'walk'; e.t = 0; return; }
    e.vel = [damp(e.vel[0], 0, 4, dt), damp(e.vel[1], Y.lift * Math.min(1, e.t * 2.2), 5, dt), damp(e.vel[2], 0, 4, dt)]; e.pitch = damp(e.pitch, 0.25, 4, dt); e.roll = Math.sin(e.t * 11) * 0.10 * (1 + this.tug * 0.3); e.hop[1] += e.vel[1] * dt; const k = Math.exp(-9 * dt);
    const at = [e.hop[0], e.hop[1] - 0.85 * e.s + 3.3, e.hop[2]]; if (e.t < dt * 2.5) e.off = e.p.map((x, i) => x - at[i]); e.off = e.off.map((x) => x * k); e.p = at.map((x, i) => x + e.off[i]);
    if (this.tug >= Y.free) { this.loose(e, true); return; }
    if (e.hop[1] - e.base > Y.up || Game.trip > 0) this.loose(e, false);
  },
  // 放す。free は、自分で振りほどいた時
  loose(e, free) {
    const P = Player; this.prey = null; P.p = e.hop.slice(); P.was = P.p.slice(); P.fallFrom = P.p[1]; P.airTime = 0.3; P.canDouble = true; P.dashes = TUNE.dashes; P.grounded = false; Sound.whoosh(1);
    if (free) { P.setV([0, 10, 0]); Game.inv = Math.max(Game.inv, 0.6); Game.sfx('振りほどいた!!', 1.8); Enemies.alive(e) && (e.inv = 0, Enemies.hit(e, [0, 10, 0], 2)); if (Enemies.alive(e)) { e.state = 'tired'; e.t = 0; e.cool = 5; } Game.stop = 0.08; return; }
    P.setV([0, -6, 0]); this.limp = YANMA.stun; this.drop = true; Game.sfx('ポイッ!!', 1.6); e.state = 'walk'; e.t = 0; e.cool = Math.max(6, 11 - Level.n * 0.3); e.vel = [0, 14, 0];
    Level.tell('yanmaDrop', Touch.on ? '<b>落とされた！</b>地面に着く前に「ジャンプ」を押せ' : '<b>落とされた！</b>地面に着く前にスペースを押せ');
  },
  // 落とされたまま地面に着いた。着地は、ふつうに終わらせない（Game.onLand から呼ぶ）
  crash(slam) {
    if (!this.drop) return false; this.drop = false; this.limp = 0; if (slam) return false; const G = Game, f = G.feet();
    G.dip = 0.75; G.crack(f, 6); G.dust(f, 40, 14); G.addShake(0.8); Sound.thud(1); G.inv = 0; G.hurt(Level.c.damage * YANMA.hurt, [0, 7, 0]); G.sfx('ビターン!!', 1.9); return true;
  },
  // 主人公の1歩。つかまっている間と、落とされた直後は、自分では動けない
  hold(input, dt) {
    const e = this.prey, P = Player; if (e && (e.state !== 'carry' || !Enemies.list.includes(e) || Game.dead)) { this.prey = null; P.setV([0, 6, 0]); P.fallFrom = P.p[1]; P.airTime = 0.3; P.canDouble = true; Game.inv = Math.max(Game.inv, 0.5); }
    if (this.prey) {
      if (input.jumpPressed || input.dashPressed || input.hitPressed || input.beamPressed || input.saberPressed) { this.tug++; Game.addShake(0.25); Sound.clank(); Game.dust(P.p, 5, 6, YANMA_BAND); }
      P.was = P.p.slice(); P.p = e.hop.slice(); P.setV([0, e.vel[1], 0]); P.fallFrom = P.p[1]; P.airTime = 0.3; P.grounded = false; if (!View.bird) P.pitch = damp(P.pitch, -0.6, 1.6, dt); return true;
    }
    this.limp -= dt; return false;
  },
};
{
  const wrap = (o, k, f) => { const was = o[k]; o[k] = function (...a) { return f.call(this, was.bind(this), ...a); }; };
  wrap(Player, 'reset', (was) => { was(); Yanma.reset(); });
  wrap(Player, 'step', function (was, dt, input) {
    if (Yanma.hold(input, dt)) return;
    if (Yanma.drop) {      // 落とされた後。はじめは体がしびれて動けない
      const s = Yanma.limp > 0; if (s) { was(dt, { ...input, f: 0, r: 0, jump: false, jumpPressed: false, dashPressed: false, hitPressed: false }); if (!this.grounded) return; }
      else { const j = this.canDouble, n = this.dashes, g = this.grounded; was(dt, input); if (!g && !this.grounded && (this.canDouble !== j || this.dashes !== n || this.slamming || this.dashT > 0)) { Yanma.drop = false; this.fallFrom = this.p[1]; Game.sfx('立て直した!!', 1.4); Sound.heal(); } if (!this.grounded) return; }
      Yanma.drop = false; Yanma.limp = 0; return;
    }
    was(dt, input);
  });
  wrap(Enemies, 'make', function (was, x, y, z, kind) { const e = was(x, y, z, kind); if (kind === 'yanma') e.hp = e.max = Yanma.hp(); return e; });
  wrap(Enemies, 'place', function (was, e, fall, kind = this.pick(e), ...r) { return kind === 'yanma' ? Yanma.place(e) : was(e, fall, kind, ...r); });
  wrap(Level, 'rule', (was, n) => { const r = was(n); if (!r.boss && n >= YANMA.from && World.sceneFor(n) !== 'sky') r.kinds = { yanma: 1, ...r.kinds }; return r; });
}
Object.assign(Yanma, {
  fell(e, v) {
    if (this.prey === e) this.prey = null; const l = Math.hypot(v[0], v[2]) || 1; e.v = [v[0] / l * 26, 44, v[2] / l * 26]; e.w = [3.2, 2.4, 2.8]; Level.c.kinds.yanma = 0;
    const y = World.floorBelow(e.p[0], e.p[1] + 1, e.p[2]); for (let i = 0; i < 2; i++) Items.add([e.p[0] + i * 3 - 1.5, y, e.p[2]]);
    Game.dust(e.p, 36, 18, YANMA_BAND); Game.addShake(0.8); Sound.ko(1); Game.sfx('ドッゴォォン!!', 2.2); Game.banner('撃破!!', '巨大トンボを撃ち落とした！');
  },
});

Object.assign(Looks, {
  // 巨大トンボ：黒い体に黄色のしま、顔いっぱいの緑の目、細長いおなか、4枚の透きとおる羽、かかえこむ6本の脚
  yanma(e, { fly: ko, body, mat, t }) {
    const q0 = ko ? e.q : Q.mul(Q.mul(Q.yaw(e.yaw), [Math.sin((e.pitch || 0) / 2), 0, 0, Math.cos((e.pitch || 0) / 2)]), [0, 0, Math.sin((e.roll || 0) / 2), Math.cos((e.roll || 0) / 2)]), o = ko ? e.p : Enemies.center(e), s = e.s, { part, seg } = Enemies.rig(o, q0, s, 1);
    const ball = (x, y, z, a, b, c, col, m = 0, spin = null) => { const r = Q.rot(q0, [x * s, y * s, z * s]); Render.ball(o[0] + r[0], o[1] + r[1], o[2] + r[2], a * s, b * s, c * s, mat ? body : col, mat || m, spin ? Q.mul(q0, spin) : q0); };
    const hold = e.state === 'carry', arc = Math.sin(t * 3) * 0.04 + (hold ? -0.18 : 0), band = (k) => k;
    // 胸と、はすにかかる黄色い帯
    ball(0, 0.02, 0, 0.26, 0.29, 0.42, YANMA_BODY); for (const i of [-1, 1]) for (const z of [-0.12, 0.13]) ball(i * 0.17, 0.0, z, 0.105, 0.235, 0.055, YANMA_BAND, 0, [Math.sin(0.2), 0, 0, Math.cos(0.2)]);
    // 頭。左右の大きな目が、上でくっつく
    ball(0, 0.0, -0.50, 0.20, 0.17, 0.13, YANMA_BAND); for (const i of [-1, 1]) { ball(i * 0.15, 0.07, -0.54, 0.185, 0.185, 0.165, YANMA_EYE); ball(i * 0.20, 0.13, -0.65, 0.045, 0.04, 0.03, [0.75, 1, 0.85], 5); seg([i * 0.05, -0.14, -0.58], [i * 0.015, -0.22, -0.66], 0.025, YANMA_VEIN); }
    // 細長いおなか。節ごとに黄色いしま。先は少しふくらむ
    let p = [0, 0.0, 0.38]; for (let i = 0; i < 9; i++) { const w = [0.15, 0.115, 0.095, 0.09, 0.09, 0.092, 0.10, 0.105, 0.085][i], n = [0, p[1] + arc * (i / 9) - 0.004 * i, p[2] + 0.215], a = Math.atan2(p[1] - n[1], 0.215), sp = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]; ball(0, (p[1] + n[1]) / 2, (p[2] + n[2]) / 2, w, w, 0.145, YANMA_BODY, 0, sp); if (i < 8) ball(0, n[1] + 0.004, n[2] - 0.03, w * 1.04, w * 1.04, 0.032, YANMA_BAND, 0, sp); p = n; }
    for (const i of [-1, 1]) seg([i * 0.03, p[1], p[2]], [i * 0.08, p[1] + 0.02, p[2] + 0.16], 0.022, YANMA_BODY);
    // 4枚の羽。前と後ろが交互に、細かくふるえる。前のふちと、先の黒い点
    for (const [z, len, wd, ph, sweep] of [[-0.10, 1.72, 0.20, 0, -0.10], [0.16, 1.58, 0.26, 2.2, 0.16]]) for (const i of [-1, 1]) {
      const f = ko ? 0.5 : Math.sin(t * 46 + ph) * (e.state === 'tired' ? 0.34 : 0.22) + 0.10, cy = Math.cos(f), sy = Math.sin(f), at = (u, w) => [i * (0.12 + u * len * cy), 0.24 + u * len * sy, z + sweep * u + w], roll = [0, 0, Math.sin(i * f / 2), Math.cos(i * f / 2)], turn = Q.mul(roll, Q.yaw(i * -sweep / len));
      const m = at(0.54, wd * 0.42); ball(m[0], m[1], m[2], len * 0.50, 0.012, wd * 0.56, YANMA_WING, 0, turn);
      seg(at(0, 0), at(0.55, -wd * 0.13), 0.022, YANMA_VEIN); seg(at(0.55, -wd * 0.13), at(0.97, wd * 0.18), 0.018, YANMA_VEIN); seg(at(0.06, wd * 0.35), at(0.96, wd * 0.42), 0.009, YANMA_VEIN); for (const u of [0.32, 0.55, 0.76]) seg(at(u, -wd * 0.08), at(u + 0.05, wd * 0.88), 0.008, YANMA_VEIN); const c = at(0.85, wd * 0.10); part(c[0], c[1], c[2], 0.07, 0.018, 0.03, YANMA_BODY, 0, turn);
    }
    // 6本の脚。ふだんは体の下にたたみ、ねらう時は前へのばし、つかまえるとかかえこむ
    const out = e.state === 'aim' || e.state === 'dive' ? 1 : 0; for (const i of [-1, 1]) for (let j = 0; j < 3; j++) { const z = -0.22 + j * 0.14, k = hold ? [i * 0.34, -0.42, z * 0.9] : [i * (0.26 + out * 0.12), -0.34 - out * 0.06, z - 0.16 - out * 0.16], f = hold ? [i * 0.10, -0.66, z * 0.5] : [i * (0.13 + out * 0.10), -0.46 - out * 0.32, z - 0.05 - out * 0.32]; seg([i * 0.13, -0.18, z], k, 0.026, YANMA_BODY); seg(k, f, 0.02, YANMA_BODY); }
  },
});
